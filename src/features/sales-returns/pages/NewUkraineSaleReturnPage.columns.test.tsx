import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { apiRequest } from '../../../shared/api/apiClient'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { SalesReturnOrderItem } from '../types'
import { NewUkraineSaleReturnPage } from './NewUkraineSaleReturnPage'

vi.mock('../../../shared/api/apiClient', () => ({ apiRequest: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true, session: { user: { Id: 7 } } }),
}))

const source = { Id: 3024, Name: 'СКЛАД -3' }
const destination = { Id: 3022, Name: 'СКЛАД -2' }
const organization = { Id: 10569, NetUid: '6c9c4ba7-8556-4887-a721-2e12e26ccb47', Name: 'ТОВ «АМГ «КОНКОРД»' }
const cases: Array<{
  invoice: string
  code: string
  region: string
  qty: number
  total: number
  vat: number
  unit: string
  partVat: string
  amount?: string
  returnStorage?: typeof source
  extra?: Partial<SalesReturnOrderItem>
}> = [
  { invoice: 'КИн00000334', code: 'SABO890681', region: 'BXM20202', qty: 2, total: 5399.50, vat: 899.92, unit: '2 699,75', partVat: '449,96' },
  { invoice: 'КАв00000946', code: 'SEM13748', region: 'BCK02802', qty: 1, total: 489.90, vat: 81.65, unit: '489,90', partVat: '81,65', returnStorage: source },
  {
    invoice: 'INV-PARTIAL', code: 'PARTIAL', region: 'BXM20202', qty: 1, total: 5399.50, vat: 899.92,
    unit: '56,72 EUR · за накладною', amount: 'Після збереження', partVat: 'Після збереження',
    extra: { ReturnedQty: 1, PricePerItem: 56.715 },
  },
  {
    invoice: 'INV-GROUP', code: 'GROUP', region: 'BXM20202', qty: 2, total: 120, vat: 20,
    unit: '1,00 / 2,00 EUR · за накладною', amount: 'Після збереження', partVat: 'Після збереження',
    extra: { PricePerItem: 1, OrderItemsGroupByProduct: [{ PricePerItem: 2 }] },
  },
]
const headers = ['Артикул', 'Товар', 'Кількість', 'Ціна', 'Причина', 'Склад', 'Сума', 'ПДВ']
const reason = 'Невідповідність очікуваній якості'

function renderPage() {
  render(<MemoryRouter><MantineProvider><I18nProvider><NewUkraineSaleReturnPage /></I18nProvider></MantineProvider></MemoryRouter>)
}

function cell(row: HTMLElement, id: string) {
  return row.querySelector(`td[data-column-id="${id}"]`)?.textContent?.replace(/\s/g, ' ')
}

function expectHeaders(row: HTMLElement) {
  const columns = [...row.closest('table')!.querySelectorAll('thead th')].map(th => th.textContent?.trim())
  expect(columns.filter(Boolean)).toEqual(headers)
}

it.each(cases)('shows the invoice context and previews the selected return quantity for $invoice', async ({ invoice, code, region, qty, total, vat, unit, partVat, amount, returnStorage = destination, extra }) => {
  vi.mocked(apiRequest).mockImplementation(async path => {
    if (path === '/organizations/all') return [organization]
    if (path === '/storages/all/returns') return [destination, source]
    if (path === '/sales/all/returns/search') return [{
      SaleNumber: { Value: invoice }, RegistrarStorageId: source.Id, IsVatSale: true,
      ClientAgreement: { Client: { Id: 1, RegionCode: { Value: region } }, Agreement: { Organization: organization, Currency: { Code: 'UAH' } } },
      Order: { OrderItems: [{
        Id: 10, NetUid: 'item', Product: { VendorCode: code, Name: 'Деталь' },
        HasCompleteReturnMovement: true, Qty: qty, ReturnedQty: 0, TotalAmountLocal: total, TotalVat: vat, ...extra,
      }] },
    }]
    if (path === '/storages/all/returns/filtered') return [returnStorage]
    if (path === '/sales/returns/vat') return ''
    return []
  })
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Створити' }))
  fireEvent.change(await screen.findByLabelText('Артикул'), { target: { value: code } })
  const saleRow = (await screen.findByText(invoice)).closest('tr')!
  const sourceHeaders = within(saleRow.closest('table')!.tHead!)
  for (const header of ['Код по регіону', 'Склад', 'Організація']) {
    expect(sourceHeaders.getByText(header, { exact: true })).toBeTruthy()
  }
  expect(cell(saleRow, 'regionCode')).toBe(region)
  expect(cell(saleRow, 'storage')).toBe(source.Name)
  expect(cell(saleRow, 'organization')).toBe(organization.Name)
  fireEvent.click(within(saleRow).getByText('Додати'))
  const editor = within(await screen.findByRole('dialog', { name: 'Позиція повернення' }))
  fireEvent.click(editor.getByLabelText('Причина'))
  fireEvent.click(await screen.findByText(reason, { exact: true }))
  await waitFor(() => expect(editor.getByLabelText('Склад повернення')).toHaveProperty('value', returnStorage.Name))
  fireEvent.click(editor.getByRole('button', { name: 'Додати' }))
  fireEvent.click(screen.getByRole('button', { name: 'Перегляд (1)' }))
  const review = within(await screen.findByRole('dialog', { name: 'Перегляд повернення' }))
  const line = review.getByText(code).closest('tr')!
  expectHeaders(line)
  expect(cell(line, 'qty')).toBe('1')
  expect(cell(line, 'price')).toContain(unit)
  expect(cell(line, 'amount')).toBe(amount ?? unit + 'UAH')
  expect(cell(line, 'vatAmount')).toBe(partVat)
  expect(cell(line, 'status')).toBe(reason)
  expect(cell(line, 'storage')).toBe(returnStorage.Name)
  fireEvent.click(within(line).getByLabelText('Видалити'))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Перегляд повернення' })).toBeNull())
})

it.each([
  { number: '00000000437', currency: 'EUR', lines: [
    { code: 'A046RH-WS', qty: 1, total: 27.33, price: '27,33', amount: '27,33' },
  ] },
  { number: '00000000433', currency: 'UAH', lines: [
    { code: '76128CNT', qty: 14, total: 845.04, price: '60,36', amount: '845,04' },
    { code: '23300854-1 NR', qty: 2, total: 136.73, price: '68,37', amount: '136,73' },
  ] },
  { number: 'MISSING-AMOUNT', currency: 'EUR', lines: [
    { code: 'UNKNOWN', qty: 1, total: undefined, price: '—', amount: '—' },
    { code: 'FREE', qty: 1, total: 0, price: '0,00', amount: '0,00' },
  ] },
])('opens registered return $number and shows its posted unit price per line', async ({ number, currency, lines }) => {
  vi.mocked(apiRequest).mockImplementation(async path => path === '/sales/returns/all/filtered' ? [{
    Number: number, Currency: { Code: currency },
    SaleReturnItems: lines.map(({ code, qty, total }, index) => ({
      Id: index + 1, Qty: qty, AmountLocal: total, SaleReturnItemStatus: 6, Storage: { Name: 'СКЛАД -1' },
      OrderItem: { Product: { VendorCode: code } },
    })),
  }] : [])
  renderPage()
  fireEvent.click(await screen.findByText(number))
  const detail = within(await screen.findByRole('dialog', { name: 'Повернення' }))
  const table = detail.getByText(lines[0].code).closest('table')!
  expect(table.querySelectorAll('tbody tr')).toHaveLength(lines.length)
  for (const { code, qty, total, price, amount } of lines) {
    const row = detail.getByText(code).closest('tr')!
    expectHeaders(row)
    expect(cell(row, 'qty')).toBe(String(qty))
    expect(cell(row, 'price')).toBe(total == null ? price : price + currency)
    expect(cell(row, 'amount')).toBe(total == null ? amount : amount + currency)
    expect(cell(row, 'status')).toBe('Брак')
    expect(cell(row, 'storage')).toBe('СКЛАД -1')
  }
})
