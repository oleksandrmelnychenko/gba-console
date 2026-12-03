import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { NewUkraineSaleReturnPage } from './NewUkraineSaleReturnPage'

vi.mock('../../../shared/api/apiClient', () => ({ apiRequest: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true, session: { user: { Id: 7 } } }),
}))

const clientA = { Id: 636069, NetUid: '1c135c19-1be2-4854-ae08-346ec20d0ec3' }
const clientB = { Id: 635509, NetUid: 'f841238b-b6f2-40a0-8ebd-6bc969de251a' }
const organization = { Id: 10569, NetUid: '6c9c4ba7-8556-4887-a721-2e12e26ccb47' }
const storage = { Id: 3022, NetUid: '19b1a7a7-63b0-454a-9226-ccde5ba86bce', Name: 'СКЛАД -2' }
const vendorCode = '12342820 NR'
const sales = [
  { number: 'КОк00003154', client: clientA, id: 6833890, uid: '653fc49e-f215-4b70-850d-e5d0707cbbbd', qty: 50 },
  { number: 'КОк00000675', client: clientB, id: 6828080, uid: '6630a585-6cf6-4332-82b2-381f10848142', qty: 15 },
  { number: 'КСн00002096', client: clientB, id: 6823424, uid: 'e49e52a3-f6d2-43bc-9f87-73e2e0748a3d', qty: 10 },
].map(({ number, client, id, uid, qty }) => ({
  SaleNumber: { Value: number },
  ClientAgreement: { Client: client, Agreement: { Organization: organization } },
  Order: { OrderItems: [{
    Id: id, NetUid: uid, Qty: qty, ReturnedQty: 0, HasCompleteReturnMovement: true,
    Product: { NetUid: 'd98b4833-1f5f-499a-bcea-d2fd7845cbe6', VendorCode: vendorCode },
  }] },
}))

const api = vi.mocked(apiRequest)

beforeEach(() => {
  api.mockReset()
  api.mockImplementation(async (path) => {
    if (path === '/sales/all/returns/search') return sales
    if (path === '/storages/all/returns/filtered') return [storage]
    if (path === '/sales/returns/vat') return ''
    if (path === '/sales/returns/new') return { Id: 1 }
    return []
  })
})

async function openWorkspace() {
  render(<MemoryRouter><MantineProvider><I18nProvider><NewUkraineSaleReturnPage /></I18nProvider></MantineProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Створити' }))
  fireEvent.change(await screen.findByLabelText('Артикул'), { target: { value: vendorCode } })
  await screen.findByText('КОк00003154')
}

function invoice(number: string) {
  const results = screen.getByRole('region', { name: 'Продажі для повернення' })
  return within(within(results).getByText(number, { exact: true }).closest('tr')!)
}

async function addLine(number: string, qty: number, reason: string) {
  fireEvent.click(invoice(number).getByText('Додати').closest('button')!)
  const editor = within(await screen.findByRole('dialog', { name: 'Позиція повернення' }))
  fireEvent.change(editor.getByLabelText('Кількість'), { target: { value: String(qty) } })
  fireEvent.click(editor.getByLabelText('Причина'))
  fireEvent.click(await screen.findByText(reason, { exact: true }))
  await waitFor(() => expect(editor.getByLabelText('Склад повернення')).toHaveProperty('value', storage.Name))
  fireEvent.click(editor.getByRole('button', { name: 'Додати' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Позиція повернення' })).toBeNull())
}

it('blocks a second client before editing and releases the restriction when the last line is removed', async () => {
  await openWorkspace()
  await addLine('КОк00000675', 15, 'Товар прибув пізніше заявленого терміну')
  const otherClient = invoice('КОк00003154')
  expect(otherClient.getByText('Потрібен один клієнт')).toBeTruthy()
  expect(otherClient.getByRole('checkbox', { hidden: true })).toHaveProperty('disabled', true)
  const add = otherClient.getByText('Додати').closest('button')!
  expect(add.disabled).toBe(true)
  fireEvent.click(add)
  expect(screen.queryByText('Позиція повернення')).toBeNull()
  expect(screen.getByRole('button', { name: 'Перегляд (1)' })).toBeTruthy()
  fireEvent.click(invoice('КОк00000675').getByRole('checkbox', { hidden: true }))
  expect(otherClient.getByRole('checkbox', { hidden: true })).toHaveProperty('disabled', false)
  fireEvent.click(otherClient.getByRole('checkbox', { hidden: true }))
  expect(await screen.findByRole('dialog', { name: 'Позиція повернення' })).toBeTruthy()
})

it('keeps the selection scoped when a new search returns the same client in another organization', async () => {
  await openWorkspace()
  await addLine('КОк00000675', 15, 'Товар прибув пізніше заявленого терміну')
  api.mockResolvedValueOnce([{
    ...sales[1],
    SaleNumber: { Value: 'Інша накладна' },
    ClientAgreement: { Client: clientB, Agreement: { Organization: { Id: organization.Id + 1 } } },
    Order: { OrderItems: [{ ...sales[1].Order.OrderItems[0], NetUid: 'another-order-item' }] },
  }])
  fireEvent.change(screen.getByLabelText('Артикул'), { target: { value: 'інший артикул' } })
  await screen.findByText('Інша накладна')
  const otherOrganization = invoice('Інша накладна')
  expect(otherOrganization.getByText('Потрібна одна організація')).toBeTruthy()
  expect(otherOrganization.getByRole('checkbox', { hidden: true })).toHaveProperty('disabled', true)
  expect(otherOrganization.getByText('Додати').closest('button')).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Перегляд (1)' }))
  const review = within(await screen.findByRole('dialog', { name: 'Перегляд повернення' }))
  expect(review.getAllByText(vendorCode)).toHaveLength(1)
})

it('reviews compatible invoices and sends the selected client, item identities, quantities, reasons and warehouse once', async () => {
  await openWorkspace()
  await addLine('КОк00000675', 15, 'Товар прибув пізніше заявленого терміну')
  await addLine('КСн00002096', 10, 'Неправильний крос-код')
  fireEvent.click(screen.getByRole('button', { name: 'Перегляд (2)' }))
  const review = within(await screen.findByRole('dialog', { name: 'Перегляд повернення' }))
  expect(review.getAllByText(vendorCode)).toHaveLength(2)
  fireEvent.click(review.getByRole('button', { name: 'Зберегти' }))
  await waitFor(() => expect(api.mock.calls.filter(([path]) => path === '/sales/returns/new')).toEqual([
    ['/sales/returns/new', expect.objectContaining({
      method: 'POST',
      headers: { 'Idempotency-Key': expect.any(String) },
      body: { Client: clientB, SaleReturnItems: [
        { OrderItem: expect.objectContaining({ Id: 6828080, NetUid: '6630a585-6cf6-4332-82b2-381f10848142' }), Qty: 15, SaleReturnItemStatus: 0, Storage: storage },
        { OrderItem: expect.objectContaining({ Id: 6823424, NetUid: 'e49e52a3-f6d2-43bc-9f87-73e2e0748a3d' }), Qty: 10, SaleReturnItemStatus: 3, Storage: storage },
      ] },
    })],
  ]))
})

it('shows the dedicated sortable Дата column in the general returns table', async () => {
  api.mockImplementation(async (path) => {
    if (path === '/sales/returns/all/filtered') {
      return [
        {
          Id: 10,
          NetUid: 'return-10',
          Number: 'ПВ-00010',
          FromDate: '2026-10-27T11:23:36Z',
          TotalAmountLocal: 250,
          Client: { NetUid: 'client-1', FullName: 'ТОВ Тест' },
          ClientAgreement: { Agreement: { Name: 'Основний договір', Organization: { Name: 'ТОВ АМГ КОНКОРД' } } },
          Storage: storage,
          SaleReturnItems: [],
        },
      ]
    }
    return []
  })
  render(<MemoryRouter><MantineProvider><I18nProvider><NewUkraineSaleReturnPage /></I18nProvider></MantineProvider></MemoryRouter>)
  expect(await screen.findByText('ПВ-00010')).toBeTruthy()
  const table = screen.getByText('ПВ-00010').closest('table')!
  expect(Array.from(table.querySelectorAll('thead th')).some((th) => th.textContent?.includes('Дата'))).toBe(true)
  const row = screen.getByText('ПВ-00010').closest('tr')!
  expect(row.textContent).toContain('27.10.2026')
})
