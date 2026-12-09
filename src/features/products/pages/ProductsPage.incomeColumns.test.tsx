import { unconfirmedBatch } from '../../../shared/ui/product-movement-history/physicalQuantityExceptions.test-fixtures'
import { partialPhysicalCoverage } from '../../../shared/ui/product-movement-history/physicalCoverage.test-fixtures'
// @ts-expect-error The app build excludes Node types; Vitest runs this test in Node.
import { readFileSync } from 'node:fs'
import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, readSession, saveSession } from '../../../shared/auth/session'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import {
  exportProductIncomeMovementsDocument,
  exportProductOutcomeMovementsDocument,
  getProductByNetId,
  getProductIncomeMovements,
  getProductOutcomeMovements,
  getProductReservationByNetId,
  getProducts,
} from '../api/productsApi'
import type { Product, ProductIncomeMovement, ProductOutcomeMovement } from '../types'

const productStyles = readFileSync('src/features/products/pages/products.css', 'utf8')
const tableStyles = readFileSync('src/shared/ui/data-table/data-table.css', 'utf8')

vi.mock('../api/productsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/productsApi')>()

  return {
    ...actual,
    exportProductIncomeMovementsDocument: vi.fn(),
    exportProductOutcomeMovementsDocument: vi.fn(),
    getProductByNetId: vi.fn(),
    getProductIncomeMovements: vi.fn(),
    getProductOutcomeMovements: vi.fn(),
    getProductReservationByNetId: vi.fn(),
    getProducts: vi.fn(),
  }
})

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => {
    const session = readSession()
    return { hasPermission: () => true, isAuthenticated: Boolean(session), session }
  },
}))

vi.mock('./ProductDetailPage', () => ({
  PRODUCT_BALANCES_PERMISSION: 'balances',
  PRODUCT_EDIT_PERMISSION: 'edit',
  PRODUCT_MOVEMENT_PERMISSION: 'movement',
  PRODUCT_WRITE_OFF_PERMISSION: 'writeoff',
  ProductActionDrawer: () => null,
  ProductImageViewerModal: () => null,
  ProductStockSummary: () => null,
}))

import { ProtectedRoute } from '../../auth/components/ProtectedRoute'
import { ProductsPage } from './ProductsPage'

const product = {
  Id: 42,
  NameUA: 'Тестовий товар',
  NetUid: 'product-42',
  VendorCode: 'TEST-42',
} as Product

const incomeMovement = {
  AccountingGrossPrice: 142.04,
  GrossPrice: 22.04,
  IncomeQty: 6,
  NetPrice: 3.06,
  TotalNetPrice: 18.36,
} satisfies ProductIncomeMovement

const getProductByNetIdMock = vi.mocked(getProductByNetId)
const getProductIncomeMovementsMock = vi.mocked(getProductIncomeMovements)
const getProductReservationByNetIdMock = vi.mocked(getProductReservationByNetId)
const getProductsMock = vi.mocked(getProducts)

beforeEach(() => {
  saveSession({ userNetUid: 'layout-operator-a' })
  vi.spyOn(window, 'open').mockReturnValue(null)
  vi.mocked(exportProductIncomeMovementsDocument).mockReset()
  vi.mocked(exportProductOutcomeMovementsDocument).mockReset()
  vi.mocked(getProductOutcomeMovements).mockReset().mockResolvedValue([])
  getProductByNetIdMock.mockReset()
  getProductIncomeMovementsMock.mockReset()
  getProductReservationByNetIdMock.mockReset()
  getProductsMock.mockReset()

  getProductByNetIdMock.mockResolvedValue(product)
  getProductIncomeMovementsMock.mockResolvedValue([incomeMovement])
  getProductReservationByNetIdMock.mockResolvedValue({})
  getProductsMock.mockResolvedValue([])
})

afterEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('ProductsPage income price columns', () => {
  it('shows both recorded unit weights under their own headings on receipts with stock', async () => {
    const netId = '863046c6-b98a-4050-b857-df6b3efdadde'
    getProductByNetIdMock.mockResolvedValue({ ...product, NetUid: netId, VendorCode: 'SEM9402', Weight: 9 })
    getProductIncomeMovementsMock.mockResolvedValueOnce([
      { IncomeToStorageNumber: 'К0000000359', GrossWeight: 4.654280246, NetWeight: 4.235, IncomeQty: 100, RemainingQty: 74 },
      { IncomeToStorageNumber: 'PARTIAL', GrossWeight: 1.125, NetWeight: null, Weight: 1.125, RemainingQty: 1 },
    ])
    await openIncomeTab(netId)
    const receipt = (await screen.findByText('К0000000359')).closest('tr')!
    const table = receipt.closest('table')!
    const headers = Array.from(table.querySelectorAll('thead th'))
    const column = (name: string) => headers.indexOf(within(table).getByText(name).closest('th')!)
    expect(within(table).queryByText('Вага')).toBeNull()
    expect(receipt.cells[column('Вага брутто')].textContent).toBe('4,654')
    expect(receipt.cells[column('Вага нетто')].textContent).toBe('4,235')
    expect(receipt.cells[column('Прихід')].textContent).toBe('100')
    expect(receipt.cells[column('Залишок')].textContent).toBe('74')
    const partial = within(table).getByText('PARTIAL').closest('tr')!
    expect(partial.cells[column('Вага брутто')].textContent).toBe('1,125')
    expect(partial.cells[column('Вага нетто')].textContent).toBe('')
    expect(getProductIncomeMovementsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ productNetId: netId, remainingOnly: true }), expect.any(Function))
  })

  it('shows archived source amounts separately and does not invent stock or EUR prices', async () => {
    await openIncomeTab()
    getProductIncomeMovementsMock.mockResolvedValueOnce([{
      ...incomeMovement, IncomeToStorageNumber: 'ARCHIVE-ONLY', RemainingQty: 0, GrossWeight: 3, NetWeight: 2,
      SourceHistory: {
        RowKey: 'Fenix:277:old:1', SourceSystem: 'Fenix', SourceDocumentType: 277,
        HasCurrentBalance: false, HasPhysicalMovement: false,
        SourceUnitPrice: 123.45, SourceAmount: 740.7, SourceCurrency: 'UAH',
      },
    }])
    selectAllReceipts()
    const table = (await screen.findByText('ARCHIVE-ONLY')).closest('table')!
    const headers = Array.from(table.querySelectorAll('thead th'))
    const cells = Array.from(screen.getByText('ARCHIVE-ONLY').closest('tr')!.querySelectorAll('td'))
    for (const heading of ['Залишок', 'Вага брутто', 'Вага нетто', 'Ціна нетто за одиницю, EUR', 'Сума нетто приходу, EUR', 'Управлінська собівартість приходу, EUR']) {
      const index = headers.findIndex((header) => header.textContent?.includes(heading))
      expect(cells[index]?.textContent).toBe('—')
    }
    expect(within(table).getByText('Історія 1С · Fenix · Без складського руху')).toBeTruthy()
    expect(within(table).getByText('123,45')).toBeTruthy()
    expect(within(table).getByText('UAH')).toBeTruthy()
  })

  it('keeps historical outcome price in its document currency', async () => {
    vi.mocked(getProductOutcomeMovements).mockResolvedValueOnce([{
      DocumentNumber: 'ARCHIVE-SALE', Qty: 2, Price: 999,
      SourceHistory: {
        RowKey: 'AMG:301:sale:1', SourceSystem: 'AMG', SourceDocumentType: 301,
        HasCurrentBalance: false, HasPhysicalMovement: true,
        SourceUnitPrice: 123.45, SourceCurrency: 'UAH',
      },
    }])
    await openIncomeTab()
    fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
    await screen.findByText('ARCHIVE-SALE')
    expect(screen.getByText('Історія 1С · AMG')).toBeTruthy()
    expect(screen.getByText('123,45')).toBeTruthy()
    expect(screen.queryByText('999,00')).toBeNull()
  })

  it('loads receipt history from the sync start when «Всі» is selected', async () => {
    await openDatedMovementTab('Прихід')

    expect(getProductIncomeMovementsMock).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2025-01-01' }), expect.any(Function))
  })

  it('shows an older receipt with stock on opening even when it predates the history period', async () => {
    getProductIncomeMovementsMock.mockResolvedValueOnce([{
      IncomeToStorageDate: '2021-08-01T10:00:00',
      IncomeToStorageNumber: 'IHR2021000000581',
      RemainingQty: 2,
    }])
    await openIncomeTab()
    const receipt = (await screen.findByText('IHR2021000000581')).closest('tr')!
    expect(receipt.querySelector('[data-column-id="remainingQty"]')?.textContent).toBe('2')
    expect(getProductIncomeMovementsMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ from: '2025-01-01', remainingOnly: true }), expect.any(Function))
  })

  it('opens 12853CNT income on «З залишками» and shows depleted receipts only after selecting «Всі»', async () => {
    const netId = '86b8ed53-5b49-4992-8b53-e074815da101'
    const stocked = { IncomeToStorageNumber: 'К0000000450', IncomeQty: 30, RemainingQty: 17 }
    const depleted = { IncomeToStorageNumber: 'К0000000334', IncomeQty: 10, RemainingQty: 0 }
    getProductByNetIdMock.mockResolvedValue({ ...product, NetUid: netId, VendorCode: '12853CNT' })
    getProductIncomeMovementsMock.mockImplementation(async ({ remainingOnly }) => remainingOnly ? [stocked] : [stocked, depleted])

    await openIncomeTab(netId)
    const scope = within(screen.getByRole('radiogroup', { name: 'Відбір' }))
    expect(scope.getByRole('radio', { name: 'З залишками', checked: true })).toBeTruthy()
    expect(getProductIncomeMovementsMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ productNetId: netId, remainingOnly: true }), expect.any(Function))
    const receipt = (await screen.findByText(stocked.IncomeToStorageNumber)).closest('tr')!
    expect(receipt.querySelector('[data-column-id="incomeQty"]')?.textContent).toBe('30')
    expect(receipt.querySelector('[data-column-id="remainingQty"]')?.textContent).toBe('17')
    expect(screen.queryByText(depleted.IncomeToStorageNumber)).toBeNull()
    const period = screen.getByRole('button', { name: /^Період:/, hidden: true }) as HTMLButtonElement
    expect(period.disabled).toBe(true)

    fireEvent.click(scope.getByRole('radio', { name: 'Всі' }))
    const depletedRow = (await screen.findByText(depleted.IncomeToStorageNumber)).closest('tr')!
    expect(depletedRow.querySelector('[data-column-id="remainingQty"]')?.textContent).toBe('0')
    expect(getProductIncomeMovementsMock.mock.lastCall?.[0]).not.toHaveProperty('remainingOnly')
    expect(period.disabled).toBe(false)

    fireEvent.click(scope.getByRole('radio', { name: 'З залишками' }))
    await waitFor(() => expect(screen.queryByText(depleted.IncomeToStorageNumber)).toBeNull())
    expect(screen.getByText(stocked.IncomeToStorageNumber)).toBeTruthy()
  })

  it('keeps the «Всі / З залишками» choice off the outcome tab', async () => {
    await openIncomeTab()
    fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
    await waitFor(() => expect(getProductOutcomeMovements).toHaveBeenCalled())
    const toolbar = document.querySelector('.product-movement-toolbar') as HTMLElement
    expect(within(toolbar).queryByText('З залишками')).toBeNull()
  })

  it('replaces the English and mixed-language headings with Ukrainian terms', async () => {
    await openIncomeTab()

    expect(screen.getByText('Ціна нетто за одиницю, EUR')).toBeTruthy()
    expect(screen.getByText('Сума нетто приходу, EUR')).toBeTruthy()
    expect(screen.getByText('Управлінська собівартість приходу, EUR')).toBeTruthy()
    expect(screen.getByText('Бухгалтерська собівартість приходу, EUR')).toBeTruthy()

    expect(screen.queryByText('Net')).toBeNull()
    expect(screen.queryByText('Total Net')).toBeNull()
    expect(screen.queryByText('Gross')).toBeNull()
    expect(screen.queryByText('Бух. Gross')).toBeNull()
  })

  it('keeps every displayed amount under its explained Ukrainian heading', async () => {
    await openIncomeTab()

    const firstHeading = screen.getByText('Ціна нетто за одиницю, EUR')
    const table = firstHeading.closest('table')
    const headers = Array.from(table?.querySelectorAll('thead th') ?? [])
    const dataRow = Array.from(table?.querySelectorAll('tbody tr') ?? [])
      .find((row) => row.textContent?.includes('3,06'))

    expect(table).toBeTruthy()
    expect(dataRow).toBeDefined()

    const cells = Array.from(dataRow?.querySelectorAll('td') ?? [])
    const expectedColumns = [
      ['Ціна нетто за одиницю, EUR', '3,06'],
      ['Сума нетто приходу, EUR', '18,36'],
      ['Управлінська собівартість приходу, EUR', '22,04'],
      ['Бухгалтерська собівартість приходу, EUR', '142,04'],
    ] as const

    for (const [heading, value] of expectedColumns) {
      const columnIndex = headers.findIndex((header) => header.textContent?.includes(heading))

      expect(columnIndex).toBeGreaterThanOrEqual(0)
      expect(cells[columnIndex]?.textContent).toContain(value)
    }
  })
})

describe('ProductsPage income receipt number', () => {
  it('shows the stored 1C receipt number when the AMG data is not resolved', async () => {
    getProductIncomeMovementsMock.mockResolvedValue([
      {
        ...incomeMovement,
        ExchangeRate: 0,
        ImportedSourceMetadataResolved: false,
        IncomeToStorageNumber: '00000000532',
        NetPrice: 6.79,
      },
      {
        ...incomeMovement,
        ExchangeRate: 0,
        ImportedSourceMetadataResolved: false,
        IncomeToStorageNumber: undefined,
        NetPrice: 7.01,
      },
    ])

    await openIncomeTab()

    const table = screen.getByText('Ціна нетто за одиницю, EUR').closest('table')
    const headers = Array.from(table?.querySelectorAll('thead th') ?? [])
    const numberColumn = headers.findIndex((header) => header.textContent?.includes('Номер приходу'))
    const rateColumn = headers.findIndex((header) => header.textContent?.includes('Курс'))
    const rows = Array.from(table?.querySelectorAll('tbody tr') ?? [])
    const storedRow = rows.find((row) => row.textContent?.includes('6,79'))
    const missingRow = rows.find((row) => row.textContent?.includes('7,01'))

    expect(numberColumn).toBeGreaterThanOrEqual(0)
    expect(storedRow?.querySelectorAll('td')[numberColumn]?.textContent).toBe('00000000532')
    expect(storedRow?.querySelectorAll('td')[rateColumn]?.textContent).toBe('')
    expect(missingRow?.querySelectorAll('td')[numberColumn]?.textContent).toBe('Дані AMG не визначені')
  })
})

describe('ProductsPage inline movement table width', () => {
  it('restores resized and reordered receipt columns on return and isolates the next operator', async () => {
    const netId = '86b8ed53-5b49-4992-8b53-e074815da101'
    const receipt = 'К0000000450'
    getProductByNetIdMock.mockResolvedValue({ ...product, NetUid: netId, VendorCode: '12853CNT' })
    getProductIncomeMovementsMock.mockResolvedValue([{
      IncomeToStorageNumber: receipt, StorageName: 'СКЛАД -3', IncomeQty: 30, RemainingQty: 17,
    }])
    const cell = (label: string) => within(screen.getByText(receipt).closest('table')!)
      .getByText(label, { selector: '.data-table-header-label' }).closest('th')!
    const resize = (delta: number) => {
      fireEvent.mouseDown(cell('Склад').querySelector('.data-table-resizer')!, { clientX: 100 })
      fireEvent.mouseMove(document, { clientX: 100 + delta })
      fireEvent.mouseUp(document, { clientX: 100 + delta })
    }
    const rect = HTMLElement.prototype.getBoundingClientRect
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this instanceof HTMLTableCellElement && this.tagName === 'TH'
        ? DOMRect.fromRect({ x: this.cellIndex * 180, width: 180, height: 32 })
        : rect.call(this)
    })
    window.localStorage.setItem('gba-data-table:product-income-movements:layout', JSON.stringify({
      version: 'product-income-movements-2', columnSizing: { storage: 320 },
    }))
    const first = await openIncomeTab(netId)
    await screen.findByText(receipt)
    const initialWidth = parseFloat(cell('Склад').style.width)
    const initialIndex = cell('Склад').cellIndex
    expect(initialWidth).toBe(110)
    resize(64)
    expect(cell('Склад').style.width).toBe(`${initialWidth + 64}px`)
    const handle = cell('Склад').querySelector('button')!
    fireEvent.keyDown(handle, { code: 'Space', key: ' ' })
    await waitFor(() => expect(cell('Склад').classList.contains('is-dragging')).toBe(true))
    await act(() => new Promise<void>(resolve => setTimeout(resolve, 0)))
    fireEvent.keyDown(document, { code: 'ArrowRight', key: 'ArrowRight' })
    fireEvent.keyDown(document, { code: 'Space', key: ' ' })
    const checkLayout = (width: number, index: number) => {
      expect(cell('Склад').style.width).toBe(`${width}px`)
      expect(cell('Склад').cellIndex).toBe(index)
      const row = screen.getByText(receipt).closest('tr')!
      expect(row.cells[index].textContent).toBe('СКЛАД -3')
      expect(row.cells[cell('Залишок').cellIndex].textContent).toBe('17')
    }
    checkLayout(initialWidth + 64, initialIndex + 1)
    fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
    fireEvent.click(screen.getByRole('button', { name: 'Прихід' }))
    await screen.findByText(receipt)
    checkLayout(initialWidth + 64, initialIndex + 1)
    first.unmount()
    clearSession()
    saveSession({ userNetUid: 'layout-operator-b' })
    const second = await openIncomeTab(netId)
    await screen.findByText(receipt)
    checkLayout(initialWidth, initialIndex)
    resize(28)
    checkLayout(initialWidth + 28, initialIndex)
    second.unmount()
    clearSession()
    saveSession({ userNetUid: 'layout-operator-a' })
    await openIncomeTab(netId)
    await screen.findByText(receipt)
    checkLayout(initialWidth + 64, initialIndex + 1)
  })

  it.each(['Прихід', 'Розхід'] as const)('keeps the %s table inside a bounded horizontal scroll area', async (tab) => {
    await openIncomeTab()
    if (tab === 'Розхід') {
      fireEvent.click(screen.getByRole('button', { name: tab }))
      await waitFor(() => expect(vi.mocked(getProductOutcomeMovements)).toHaveBeenCalled())
    }

    const table = document.querySelector('.product-inline-tab-pane .data-table-table')
    const scrollArea = table?.closest('.data-table-scroll') as HTMLElement | null
    const pane = table?.closest('.product-inline-tab-pane') as HTMLElement | null
    const movements = table?.closest('.product-inline-movements') as HTMLElement | null
    const body = table?.closest('.product-inline-movement-body') as HTMLElement | null

    expect(table).not.toBeNull()
    expect(scrollArea).not.toBeNull()
    expect(scrollArea?.style.maxHeight).toBe('360px')
    expect(pane).not.toBeNull()
    expect(movements).not.toBeNull()
    expect(body).not.toBeNull()
    expect(productStyles).toMatch(/\.product-inline-tab-pane\s*\{[^}]*min-width:\s*0\s*;/)
    expect(productStyles).toMatch(/\.product-inline-movements\s*\{[^}]*max-width:\s*100%\s*;/)
    expect(productStyles).toMatch(/\.product-inline-movement-body\s*\{[^}]*max-width:\s*100%\s*;/)
    expect(table?.textContent).toContain(tab === 'Прихід' ? 'Ціна нетто за одиницю, EUR' : 'Кількість')
    expect(scrollArea?.parentElement?.querySelector(':scope > .data-table-sticky-scrollbar')).not.toBeNull()
  })

  it('keeps saved narrow outcome columns readable without losing the saved order', async () => {
    const storageKey = 'gba-data-table:user:layout-operator-a:product-outcome-movements:layout'
    window.localStorage.setItem(storageKey, JSON.stringify({
      version: 'product-outcome-movements-1',
      columnOrder: ['documentNumber', 'client', 'responsible', 'price', 'qty', 'sourceHistory',
        'sourceDocumentPrice', 'sourceDocumentAmount', 'sourceDocumentVat', 'sourceDocumentCurrency',
        'date', 'documentType', 'storage', 'organization'],
      columnSizing: { documentNumber: 20, responsible: 20, price: 20, qty: 20 },
    }))
    try {
      await openIncomeTab()
      fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
      await waitFor(() => expect(getProductOutcomeMovements).toHaveBeenCalled())
      const table = document.querySelector('.product-inline-tab-pane .data-table-table')!
      const headers = Array.from(table.querySelectorAll('thead th'))
      const widths = Array.from(table.querySelectorAll('col')).map(col => Number.parseFloat(col.style.width))
      expect(headers.filter(header => !/^(Собівартість руху|ПДВ руху)/u.test(header.textContent ?? ''))[0].textContent).toContain('Номер')
      for (const [label, minimum] of [['Номер', 140], ['Відповідальний', 170], ['Ціна', 100], ['Кількість', 110]] as const) {
        const index = headers.findIndex(header => header.querySelector('.data-table-header-label')?.textContent === label)
        expect(index).toBeGreaterThanOrEqual(0)
        expect(widths[index]).toBeGreaterThanOrEqual(minimum)
      }
    } finally {
      window.localStorage.removeItem(storageKey)
    }
  })

  it.each([
    { viewportWidth: 1560, shouldScroll: true },
    { viewportWidth: 3000, shouldScroll: false },
  ])('renders the Розхід columns with horizontal overflow=$shouldScroll at $viewportWidth px', async ({ viewportWidth, shouldScroll }) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('data-table-scroll') ? viewportWidth : 0
    })
    vi.mocked(getProductOutcomeMovements).mockResolvedValue([{
      DocumentNumber: 'CH0000001',
      DocumentTypeName: 'Видаткова накладна',
      Price: 90.20,
      Qty: 1,
    }])

    await openIncomeTab()
    fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
    await screen.findByText('CH0000001')

    const scrollArea = document.querySelector('.product-inline-tab-pane .data-table-scroll') as HTMLElement
    const table = scrollArea.querySelector('table') as HTMLTableElement

    await waitFor(() => expect(table.style.width).not.toBe(''))
    expect(Number.parseInt(table.style.width, 10) > scrollArea.clientWidth).toBe(shouldScroll)
    expect(table.textContent).toContain('Кількість')

    expect(scrollArea.closest('.product-outcome-scroll-frame')).toBeNull()
    expect(scrollArea.closest('.product-inline-movement-body')?.classList.contains('is-outcome')).toBe(true)
    expect(table.querySelector('tbody tr td:last-child')?.textContent).toBe('1')
  })
})

describe('BUG-1276 product outcome bottom control', () => {
  const netId = '4dbbcd95-ac69-441e-9150-611d842bdef7'
  const movementRows: ProductOutcomeMovement[] = [
    { DocumentNumber: 'КОк00001761', FromDate: '2026-10-20T18:00:36.5666667', Price: 16.13924, Qty: 25 },
    { DocumentNumber: 'КОк00000635', FromDate: '2026-10-07T13:17:03', Price: 16.00857699805068, Qty: 1 },
    { DocumentNumber: 'КСн00003079', FromDate: '2026-09-30T11:09:17', Price: 16.39941860465116, Qty: 1 },
    { DocumentNumber: 'КСн00002327', FromDate: '2026-09-23T10:20:54', Price: 15.13998082454458, Qty: 1 },
    { DocumentNumber: 'КСн00002248', FromDate: '2026-09-22T15:03:17', Price: 15.53365292425695, Qty: 1 },
  ].map((row) => ({
    ...row,
    DocumentTypeName: 'Видаткова накладна',
    OrganizationName: 'ТОВ «АМГ «КОНКОРД»',
    StorageName: 'СКЛАД -3',
  }))

  it.each([1, 5])('keeps a larger control for %i visible rows and reaches the last quantity', async (rowCount) => {
    const positions = new WeakMap<Element, number>()
    const tableHeight = 34 + rowCount * 45 + 18
    const scrollWidth = (element: HTMLElement) => Number.parseFloat(element.querySelector('table')?.style.width || '1900')
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('data-table-scroll') ? 1610 : 1919
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('data-table-scroll') ? tableHeight - 18 : 950
    })
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('data-table-scroll') ? tableHeight : 950
    })
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('data-table-scroll') ? scrollWidth(this) : 1919
    })
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(function (this: Element) {
      return positions.get(this) ?? 0
    })
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation(function (this: Element, value: number) {
      const max = this.classList.contains('data-table-scroll') ? scrollWidth(this as HTMLElement) - 1610 : Infinity
      positions.set(this, Math.min(Math.max(0, value), max))
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains('data-table-scroll')) return new DOMRect(263, 400, 1610, tableHeight)
      if (this.classList.contains('data-table-sticky-scrollbar')) {
        return new DOMRect(Number.parseFloat(this.style.left) || 0, Number.parseFloat(this.style.top) || 0, 0, 0)
      }
      return new DOMRect(0, 0, 1919, 950)
    })
    getProductByNetIdMock.mockResolvedValue({ ...product, NetUid: netId, VendorCode: '0106040-VDN', NameUA: 'Патрубок компресора' })
    vi.mocked(getProductOutcomeMovements).mockResolvedValue(movementRows.slice(0, rowCount))

    await openIncomeTab(netId)
    fireEvent.click(screen.getByRole('button', { name: 'Розхід' }))
    openDatePicker()
    fireEvent.change(screen.getByLabelText('З'), { target: { value: '2026-09-20' } })
    fireEvent.change(screen.getByLabelText('По'), { target: { value: '2026-10-20' } })
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    await screen.findByText('КОк00001761')
    expect(getProductOutcomeMovements).toHaveBeenLastCalledWith({ from: '2026-09-20', to: '2026-10-20', productNetId: netId }, expect.any(Function))

    const scroll = document.querySelector<HTMLElement>('.product-inline-tab-pane .data-table-scroll')!
    const table = scroll.querySelector('table')!
    const bar = screen.getByRole('region', { name: 'Горизонтальна прокрутка таблиці' })
    await waitFor(() => expect(bar.dataset.visible).toBe('true'))
    expect(bar.style.height).toBe('18px')
    expect(scroll.parentElement?.dataset.stickyHorizontalScrollbar).toBe('true')
    expect(tableStyles).toMatch(/\.data-table\[data-sticky-horizontal-scrollbar\] > \.data-table-scroll\s*\{[^}]*scrollbar-width:\s*auto\s*;/)
    expect(tableStyles).toMatch(/\.data-table\[data-sticky-horizontal-scrollbar\] > \.data-table-scroll\s*\{[^}]*scrollbar-gutter:\s*auto\s*;/)
    expect(tableStyles).toMatch(/\.data-table-sticky-scrollbar::-webkit-scrollbar\s*\{[^}]*height:\s*18px\s*;/)
    expect(table.querySelectorAll('thead th')).toHaveLength(16)
    expect(within(table).getByRole('columnheader', { name: /Собівартість руху/ })).toBeTruthy()
    expect(within(table).getByRole('columnheader', { name: /ПДВ руху/ })).toBeTruthy()
    expect(table.querySelectorAll('tbody tr')).toHaveLength(rowCount)
    const firstRow = table.querySelector('tbody tr')!
    expect(firstRow.querySelector('td:nth-last-child(2)')?.textContent).toBe('16,14')
    expect(firstRow.querySelector('td:last-child')?.textContent).toBe('25')

    fireEvent.keyDown(bar, { key: 'End' })
    expect(scroll.scrollLeft).toBe(scroll.scrollWidth - scroll.clientWidth)
    expect(scroll.scrollLeft).toBeGreaterThan(0)
    const columnsWidth = Array.from(table.querySelectorAll('col')).reduce((sum, column) => sum + Number.parseFloat(column.style.width), 0)
    expect(columnsWidth - scroll.scrollLeft).toBe(scroll.clientWidth)
    expect(bar.scrollLeft).toBe(scroll.scrollLeft)
    fireEvent.keyDown(bar, { key: 'Home' })
    expect(scroll.scrollLeft).toBe(0)
    expect(bar.scrollLeft).toBe(0)
    expect(getProductByNetIdMock).toHaveBeenLastCalledWith(netId, expect.any(AbortSignal))
  })
})

describe('ProductsPage movement audit regressions', () => {
  it.each(['Прихід', 'Розхід'] as const)('preserves separate %s rows from one document without duplicate React identities', async (tab) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    getProductIncomeMovementsMock.mockResolvedValue([
      { ...incomeMovement, IncomeToStorageNumber: 'SAME-DOCUMENT', IncomeToStorageDate: '2026-07-13T09:00:00', StorageName: 'WAREHOUSE-A' },
      { ...incomeMovement, IncomeToStorageNumber: 'SAME-DOCUMENT', IncomeToStorageDate: '2026-07-13T09:00:00', StorageName: 'WAREHOUSE-B' },
    ])
    vi.mocked(getProductOutcomeMovements).mockResolvedValue([
      { DocumentNumber: 'SAME-DOCUMENT', FromDate: '2026-10-21T10:00:00', StorageName: 'WAREHOUSE-A', Qty: 7 },
      { DocumentNumber: 'SAME-DOCUMENT', FromDate: '2026-10-21T10:00:00', StorageName: 'WAREHOUSE-B', Qty: 18 },
    ])
    await openIncomeTab()
    if (tab === 'Розхід') fireEvent.click(screen.getByRole('button', { name: tab }))
    await screen.findByText('WAREHOUSE-A')
    await screen.findByText('WAREHOUSE-B')
    expect(error.mock.calls.filter((args) => args.some((arg) => String(arg).includes('same key')))).toEqual([])
  })

  it.each(['Прихід', 'Розхід'] as const)('does not request or export %s with an empty or reversed date interval', async (tab) => {
    await openDatedMovementTab(tab)
    await waitFor(() => expect(tab === 'Прихід' ? getProductIncomeMovementsMock : getProductOutcomeMovements).toHaveBeenCalled())
    const load = tab === 'Прихід' ? getProductIncomeMovementsMock : vi.mocked(getProductOutcomeMovements)
    load.mockClear()
    openDatePicker()
    const picker = within(screen.getByRole('dialog', { name: 'Період' }))
    fireEvent.change(picker.getByLabelText('З'), { target: { value: '' } })
    expect(picker.getByRole('alert').textContent).toBe('Вкажіть дату початку та дату завершення')
    expect(load).not.toHaveBeenCalled()
    expect((picker.getByRole('button', { name: 'Застосувати' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(picker.getByLabelText('З'), { target: { value: '2099-01-01' } })
    expect(picker.getByRole('alert').textContent).toBe('Дата «Від» має бути не пізніше дати «До»')
    expect(load).not.toHaveBeenCalled()
  })

  it.each(['Прихід', 'Розхід'] as const)('applies %s dates atomically, cancels drafts, and retains pre-2025 same-day history', async (tab) => {
    await openDatedMovementTab(tab)
    const load = tab === 'Прихід' ? getProductIncomeMovementsMock : vi.mocked(getProductOutcomeMovements)
    await waitFor(() => expect(load).toHaveBeenCalled())
    const original = load.mock.calls.at(-1)![0]
    load.mockClear()
    openDatePicker()
    fireEvent.change(screen.getByLabelText('З'), { target: { value: '2020-07-13' } })
    fireEvent.change(screen.getByLabelText('По'), { target: { value: '2020-07-13' } })
    expect(load).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Скасувати' }))
    expect(load).not.toHaveBeenCalled()
    openDatePicker()
    expect((screen.getByLabelText('З') as HTMLInputElement).value).toBe(original.from)
    expect((screen.getByLabelText('По') as HTMLInputElement).value).toBe(original.to)
    fireEvent.change(screen.getByLabelText('З'), { target: { value: '2020-07-13' } })
    fireEvent.change(screen.getByLabelText('По'), { target: { value: '2020-07-13' } })
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    await waitFor(() => expect(load).toHaveBeenCalledExactlyOnceWith({ productNetId: 'product-42', from: '2020-07-13', to: '2020-07-13' }, expect.any(Function)))
  })

  it('reloads a successful empty income response after synchronization without changing the dates', async () => {
    getProductIncomeMovementsMock.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { ...incomeMovement, IncomeToStorageNumber: 'AFTER-SYNC' },
    ])
    await openIncomeTab()
    const original = getProductIncomeMovementsMock.mock.calls[0][0]
    const refresh = within(document.querySelector('.product-movement-toolbar') as HTMLElement).getByRole('button', { name: 'Оновити' })
    await waitFor(() => expect((refresh as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(refresh)
    await screen.findByText('AFTER-SYNC')
    expect(getProductIncomeMovementsMock).toHaveBeenLastCalledWith(original, expect.any(Function))
  })

  it('discards an income export completed after its date interval changed', async () => {
    let resolveExport!: (document: { PdfDocumentURL: string }) => void
    vi.mocked(exportProductIncomeMovementsDocument).mockReturnValue(new Promise((resolve) => { resolveExport = resolve }))
    await openDatedMovementTab('Прихід')
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))
    await screen.findByRole('dialog', { name: /Друк PDF/ })
    openDatePicker()
    fireEvent.change(screen.getByLabelText('З'), { target: { value: '2026-07-13' } })
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    await act(async () => resolveExport({ PdfDocumentURL: 'https://example.com/stale.pdf' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Друк PDF/ })).toBeNull())
    expect(screen.queryByRole('link', { name: /PDF/ })).toBeNull()
  })
})

describe('ProductsPage movement exports', () => {
  it.each([
    ['Прихід', exportProductIncomeMovementsDocument],
    ['Розхід', exportProductOutcomeMovementsDocument],
  ] as const)('offers Excel and PDF in a modal for %s', async (tabLabel, exportDocument) => {
    vi.mocked(exportDocument).mockResolvedValue({
      DocumentURL: 'https://example.com/movement.xlsx',
      PdfDocumentURL: 'https://example.com/movement.pdf',
    })

    await openDatedMovementTab(tabLabel)
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))

    const dialog = await screen.findByRole('dialog', { name: /Друк PDF/ })
    expect(await within(dialog).findByRole('link', { name: /Excel/ })).toBeTruthy()
    expect(within(dialog).getByRole('link', { name: /PDF/ })).toBeTruthy()
    expect(exportDocument).toHaveBeenCalledWith(expect.objectContaining({ productNetId: 'product-42' }))
    expect(window.open).not.toHaveBeenCalled()
  })

  it('keeps the export modal loading when a movement refresh finishes', async () => {
    let resolveExport!: (document: { PdfDocumentURL: string }) => void
    let resolveRows!: (rows: ProductIncomeMovement[]) => void
    vi.mocked(exportProductIncomeMovementsDocument).mockReturnValue(new Promise((resolve) => {
      resolveExport = resolve
    }))

    await openDatedMovementTab('Прихід')
    getProductIncomeMovementsMock.mockReturnValueOnce(new Promise((resolve) => {
      resolveRows = resolve
    }))
    const toolbar = screen.getByRole('button', { name: 'Друк PDF' }).closest('.product-movement-toolbar') as HTMLElement
    openDatePicker()
    fireEvent.change(screen.getByLabelText('З'), { target: { value: '2026-08-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))
    await waitFor(() => expect(getProductIncomeMovementsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: '2026-08-01' }), expect.any(Function)))
    expect(within(toolbar).getByRole('button', { name: 'Колонки' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))

    await act(async () => resolveRows([incomeMovement]))
    const dialog = await screen.findByRole('dialog', { name: /Друк PDF/ })
    expect(within(dialog).getByText('Зачекайте, файл формується')).toBeTruthy()

    await act(async () => resolveExport({ PdfDocumentURL: 'https://example.com/movement.pdf' }))
    expect(await within(dialog).findByRole('link', { name: /PDF/ })).toBeTruthy()
    expect(window.open).not.toHaveBeenCalled()
  })
})

async function openIncomeTab(netId = product.NetUid!) {
  const view = render(
    <MemoryRouter initialEntries={[`/products?netId=${netId}`]}>
      <MantineProvider>
        <I18nProvider>
          <Routes>
            <Route element={<ProtectedRoute />}>
              <Route path="/products" element={<ProductsPage />} />
            </Route>
          </Routes>
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )

  fireEvent.click(await screen.findByRole('button', { name: 'Прихід' }))

  await screen.findByText('Ціна нетто за одиницю, EUR')
  return view
}

function selectAllReceipts() {
  const scope = within(screen.getByRole('radiogroup', { name: 'Відбір' }))
  fireEvent.click(scope.getByRole('radio', { name: 'Всі' }))
}

async function openDatedMovementTab(tab: 'Прихід' | 'Розхід') {
  await openIncomeTab()
  if (tab === 'Прихід') selectAllReceipts()
  else fireEvent.click(screen.getByRole('button', { name: tab }))
}

function openDatePicker() {
  const toolbar = document.querySelector('.product-movement-toolbar') as HTMLElement
  fireEvent.click(within(toolbar).getByRole('button', { name: /^Період:/, hidden: true }))
}


it.each(['Прихід', 'Розхід'] as const)('keeps partial physical coverage visible for empty inline %s', async tab => {
  getProductIncomeMovementsMock.mockImplementation(async (_params, onCoverage) => { onCoverage?.([partialPhysicalCoverage]); return [] })
  vi.mocked(getProductOutcomeMovements).mockImplementation(async (_params, onCoverage) => { onCoverage?.([partialPhysicalCoverage]); return [] })
  await openIncomeTab()
  if (tab === 'Розхід') fireEvent.click(screen.getByRole('button', { name: tab }))
  expect(await screen.findByText('Імпортована історія не покриває весь вибраний період')).toBeTruthy()
  expect(screen.getByText(/01.01.2025 — 02.11.2026/)).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/private-publication|private-receipt/)
})

it.each(['Прихід', 'Розхід'] as const)('keeps unconfirmed batch visible for empty inline %s', async tab => {
  getProductIncomeMovementsMock.mockImplementation(async (_params, onCoverage) => { onCoverage?.([], [unconfirmedBatch]); return [] })
  vi.mocked(getProductOutcomeMovements).mockImplementation(async (_params, onCoverage) => { onCoverage?.([], [unconfirmedBatch]); return [] })
  await openIncomeTab()
  if (tab === 'Розхід') fireEvent.click(screen.getByRole('button', { name: tab }))
  const warning = await screen.findByText('Партію не підтверджено')
  expect(warning.closest('[role="alert"]')?.textContent).toContain('ВО-00041')
})

it('renders Дата МД column from CustomsDeclarationDate in Прихід', async () => {
  getProductIncomeMovementsMock.mockResolvedValueOnce([{
    ...incomeMovement,
    IncomeToStorageNumber: 'К0000000433',
    IncomeToStorageDate: '2026-11-03T11:23:36Z',
    CustomsDeclarationDate: '2026-10-27T11:23:36Z',
  }])
  await openIncomeTab()
  await screen.findByText('К0000000433')
  const table = screen.getByText('К0000000433').closest('table')!
  expect(Array.from(table.querySelectorAll('thead th')).some((th) => th.textContent?.includes('Дата МД'))).toBe(true)
  const row = screen.getByText('К0000000433').closest('tr')!
  expect(row.textContent).toContain('27.10.2026')
})
