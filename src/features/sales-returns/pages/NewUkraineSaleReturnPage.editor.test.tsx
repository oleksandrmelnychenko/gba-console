import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { NewUkraineSaleReturnPage } from './NewUkraineSaleReturnPage'

vi.mock('../../../shared/api/apiClient', () => ({ apiRequest: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true, session: { user: { Id: 7 } } }),
}))

const vendorCode = '12342820 NR'
const reason = 'Товар прибув пізніше заявленого терміну'
const storage = {
  Id: 3018,
  NetUid: '1fc3ba20-df8c-4665-99c6-d7ffc91a9949',
  Name: 'Автопарк Конкорд',
  Organization: { NetUid: '6c9c4ba7-8556-4887-a721-2e12e26ccb47', Name: 'ТОВ «АМГ «КОНКОРД»' },
}

it.each([
  { invoice: '00000043341', available: 80, orderItemId: 'screenshot-item' },
  { invoice: 'КОк00003154', available: 50, orderItemId: '653fc49e-f215-4b70-850d-e5d0707cbbbd' },
])('keeps the three inputs directly below their labels when adding 15 units from $invoice', async ({ invoice, available, orderItemId }) => {
  const vatWarning = `ПОВЕРНЕННЯ НА ПДВ СКЛАД МОЖЛИВЕ В КІЛЬКОСТІ: ${available}`
  vi.mocked(apiRequest).mockImplementation(async (path) => {
    if (path === '/sales/all/returns/search') return [{
      SaleNumber: { Value: invoice },
      ClientAgreement: { Agreement: { Organization: storage.Organization } },
      Order: { OrderItems: [{
        NetUid: orderItemId,
        Product: { VendorCode: vendorCode, Name: 'Болт-шпилька з квадратною головкою' },
        Qty: available,
        ReturnedQty: 0,
        HasCompleteReturnMovement: true,
      }] },
    }]
    if (path === '/sales/returns/vat') return vatWarning
    if (path === '/storages/all/returns/filtered') return [storage]
    return []
  })

  render(<MemoryRouter><MantineProvider><I18nProvider><NewUkraineSaleReturnPage /></I18nProvider></MantineProvider></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Створити' }))
  fireEvent.change(await screen.findByLabelText('Артикул'), { target: { value: vendorCode } })
  const row = within((await screen.findByText(invoice)).closest('tr')!)
  fireEvent.click(row.getByText('Додати').closest('button')!)
  const editor = within(await screen.findByRole('dialog', { name: 'Позиція повернення' }))
  await editor.findByText(vatWarning)
  const qty = editor.getByLabelText<HTMLInputElement>('Кількість')
  const reasonInput = editor.getByLabelText<HTMLInputElement>('Причина')
  const storageInput = editor.getByLabelText<HTMLInputElement>('Склад повернення')
  fireEvent.change(qty, { target: { value: '15' } })
  fireEvent.click(reasonInput)
  fireEvent.click(await screen.findByText(reason, { exact: true }))
  await waitFor(() => expect(storageInput.value).toBe(`${storage.Name} (${storage.Organization.Name})`))

  for (const field of [qty, reasonInput, storageInput]) {
    expect(field.labels?.[0].nextElementSibling?.contains(field)).toBe(true)
  }
  const hint = editor.getByText(`Доступно до повернення: ${available}`)
  expect(qty.getAttribute('aria-describedby')?.split(/\s+/)).toContain(hint.id)
  expect(qty.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  fireEvent.click(editor.getByRole('button', { name: 'Додати' }))
  expect(await row.findByText('15')).toBeTruthy()
  expect(row.getByText(reason, { exact: false })).toBeTruthy()
})
