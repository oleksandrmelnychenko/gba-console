import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { NewUkraineSaleReturnPage } from './NewUkraineSaleReturnPage'

vi.mock('../../../shared/api/apiClient', () => ({ apiRequest: vi.fn() }))
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: () => true,
    session: { userNetUid: 'user-1' },
    user: { id: 1, netUid: 'user-1' },
  }),
}))
vi.mock('../../products/components/ProductCardModal', () => ({ ProductCardModal: () => null }))
vi.mock('../../sales-ukraine/persistentSalesMutation', () => ({
  usePersistentSalesMutation: () => vi.fn(),
  SalesPendingMutationRecoveredError: class extends Error {},
}))

const apiMock = vi.mocked(apiRequest)
let childReady: boolean | undefined
let childQuantities: { AvailableQty?: number; ImportedReturnedQty?: number; Qty: number; ReturnedQty: number }
let childSale: { IsAcceptedToPacking?: boolean; IsImported?: boolean; IsVatSale?: boolean }

beforeEach(() => {
  vi.clearAllMocks()
  childReady = false
  childSale = {}
  childQuantities = { Qty: 1, ReturnedQty: 0 }
  apiMock.mockImplementation(async (path) => {
    if (path === '/sales/all/returns/search') return [
      ['1176741e-9e17-45fb-9ac9-7ac61c1111d5', 'КНо00002560', 'aa43cf38-f8c1-4b9d-807e-cfe8cff78b3e', true],
      ['2f2fa9ff-2ba6-4ea8-927f-e6a1247ed154', 'КНо00002561', '955b3ec2-0ee3-4dbe-a470-bc2238ec941f', childReady],
    ].map(([NetUid, number, itemNetUid, ready]) => ({
      NetUid,
      ...(number === 'КНо00002561' ? childSale : {}),
      SaleNumber: { Value: number },
      ClientAgreement: {
        Client: { NetUid: 'b14c6692-be12-445b-8964-b554b8a808a8', FullName: 'МЕЛЬНИК ЮРІЙ ВІТАЛІЙОВИЧ' },
        Agreement: { Organization: { NetUid: 'adaef157-991d-418a-a205-786d2358c830' }, Currency: { Code: 'UAH' } },
      },
      Order: { OrderItems: [{
        NetUid: itemNetUid,
        ...(number === 'КНо00002561' ? childQuantities : { Qty: 1, ReturnedQty: 0 }),
        HasCompleteReturnMovement: ready,
        TotalAmountLocal: 3552.824,
        Product: { NetUid: 'b49814ee-f717-4749-bae6-43f46f016c80', VendorCode: 'SEM8059', Name: 'Тяга стабілізатора' },
      }] },
    }))
    if (path === '/sales/returns/vat') return ''
    return []
  })
})

async function search() {
  render(<MemoryRouter><MantineProvider><I18nProvider><NewUkraineSaleReturnPage /></I18nProvider></MantineProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Створити' }))
  fireEvent.change(await screen.findByLabelText('Артикул'), { target: { value: 'SEM8059' } })
  await screen.findByText('КНо00002561')
  const results = screen.getByRole('region', { name: 'Продажі для повернення' })
  return within(results)
}

it('shows both split invoices with one SEM8059 each and blocks the unposted child', async () => {
  const results = await search()
  expect(results.getAllByText('SEM8059')).toHaveLength(2)
  expect(results.getByText('КНо00002560')).toBeTruthy()
  expect(results.getByText('КНо00002561')).toBeTruthy()
  expect(results.getAllByText('1', { exact: true })).toHaveLength(2)
  expect(results.getByText('Складське проведення не завершено')).toBeTruthy()
  const buttons = results.getAllByText('Додати', { exact: true }).map((label) => label.closest('button')!)
  expect(buttons.map((button) => (button as HTMLButtonElement).disabled)).toEqual([false, true])
  expect(results.getAllByRole('checkbox', { hidden: true }).map((box) => (box as HTMLInputElement).disabled)).toEqual([false, true])
  fireEvent.click(buttons[1])
  expect(screen.queryByText('Позиція повернення')).toBeNull()
  fireEvent.click(buttons[0])
  expect(await screen.findByText('Позиція повернення')).toBeTruthy()
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/sales/returns/vat', {
    query: { netId: 'aa43cf38-f8c1-4b9d-807e-cfe8cff78b3e' },
  }))
  expect(apiMock).toHaveBeenCalledWith('/sales/all/returns/search', expect.objectContaining({
    query: expect.objectContaining({ value: 'SEM8059', includeUnavailable: true }),
  }))
})

it('allows the child invoice once its own reversible stock movement is complete', async () => {
  childReady = true
  const results = await search()
  expect(results.queryByText('Складське проведення не завершено')).toBeNull()
  const buttons = results.getAllByText('Додати', { exact: true }).map((label) => label.closest('button')!)
  expect(buttons.every((button) => !(button as HTMLButtonElement).disabled)).toBe(true)
  fireEvent.click(buttons[1])
  expect(await screen.findByText('Позиція повернення')).toBeTruthy()
  await waitFor(() => expect(apiMock).toHaveBeenCalledWith('/sales/returns/vat', {
    query: { netId: '955b3ec2-0ee3-4dbe-a470-bc2238ec941f' },
  }))
})

it('does not interpret missing stock readiness as permission to return', async () => {
  childReady = undefined
  const results = await search()
  expect(results.getByText('Складську готовність не підтверджено')).toBeTruthy()
  expect((results.getAllByText('Додати', { exact: true }).map((label) => label.closest('button')!)[1] as HTMLButtonElement).disabled).toBe(true)
})

it.each([
  { name: 'native non-VAT invoice not released for shipment', sale: { IsAcceptedToPacking: false, IsImported: false, IsVatSale: false },
    label: 'Не допущено до відвантаження', hint: /Накладна КНо00002561, кількість у накладній 1\. Розблокуйте продаж для відвантаження в розділі «Продажі» або проведіть оплату накладної\. Повернення доступне після складського списання цієї позиції\.$/ },
  { name: 'released but stock write-off incomplete', sale: { IsAcceptedToPacking: true, IsImported: false },
    label: 'Складське проведення не завершено', hint: /Накладна КНо00002561, кількість у накладній 1\. Складське списання цієї позиції ще не проведено повністю/ },
  { name: 'imported from 1C without a complete write-off', sale: { IsAcceptedToPacking: true, IsImported: true },
    label: 'Немає складського списання', hint: /Накладна КНо00002561, кількість у накладній 1\. Накладну імпортовано з 1С/ },
])('explains an unavailable row: $name', async ({ sale, label, hint }) => {
  childSale = sale
  const results = await search()
  const status = results.getByText(label)
  expect(results.getByText('КНо00002561')).toBeTruthy()
  fireEvent.mouseEnter(status)
  expect(await screen.findByText(hint)).toBeTruthy()
  expect((results.getAllByText('Додати', { exact: true }).map((item) => item.closest('button')!)[1] as HTMLButtonElement).disabled).toBe(true)
})

it('shows both returned units on an exhausted imported invoice', async () => {
  childQuantities = { Qty: 0, ReturnedQty: 2 }
  childSale = { IsImported: true }
  const results = await search()
  const row = results.getByText('КНо00002561').closest('tr')!
  expect(row.querySelector('[data-column-id="soldQty"]')?.textContent).toBe('2')
  expect(row.querySelector('[data-column-id="returnedQty"]')?.textContent).toBe('2')
  const status = within(row).getByText('Повністю повернено')
  fireEvent.mouseEnter(status)
  expect(await screen.findByText(/кількість у накладній 2.*Залишок до повернення — 0/)).toBeTruthy()
  expect(within(row).getByText('Додати').closest('button')!).toHaveProperty('disabled', true)
})

it('shows Повністю повернено when an imported 1C invoice reports ImportedReturnedQty exhausting Qty', async () => {
  childQuantities = { ImportedReturnedQty: 2, Qty: 2, ReturnedQty: 0 }
  childSale = { IsAcceptedToPacking: false, IsImported: true, IsVatSale: false }
  const results = await search()
  const row = results.getByText('КНо00002561').closest('tr')!
  const status = within(row).getByText('Повністю повернено')
  fireEvent.mouseEnter(status)
  expect(await screen.findByText(/кількість у накладній 2.*Залишок до повернення — 0/)).toBeTruthy()
  expect(within(row).getByText('Додати').closest('button')!).toHaveProperty('disabled', true)
})

it('keeps the remaining quantity available after a partial return', async () => {
  childQuantities = { Qty: 3, ReturnedQty: 2 }
  childReady = true
  const results = await search()
  const row = results.getByText('КНо00002561').closest('tr')!
  expect(row.querySelector('[data-column-id="soldQty"]')?.textContent).toBe('5')
  expect(row.querySelector('[data-column-id="returnedQty"]')?.textContent).toBe('2')
  fireEvent.click(within(row).getByText('Додати').closest('button')!)
  const qty = await screen.findByLabelText('Кількість')
  expect(screen.getByText('Доступно до повернення: 3')).toBeTruthy()
  const editor = within(qty.closest('[role="dialog"]')!)
  fireEvent.change(qty, { target: { value: '4' } })
  fireEvent.click(editor.getByRole('button', { name: 'Додати' }))
  expect(await editor.findByText('Кількість повернення не може перевищувати кількість у продажу')).toBeTruthy()
  fireEvent.change(qty, { target: { value: '3' } })
  fireEvent.click(editor.getByRole('button', { name: 'Додати' }))
  expect(await editor.findByText('Оберіть причину повернення')).toBeTruthy()
})
