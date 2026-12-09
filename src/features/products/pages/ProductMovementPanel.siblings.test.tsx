import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TableLayoutOwnerContext } from '../../../shared/ui/data-table/tableLayoutOwner'
import { writeDataTableLayout } from '../../../shared/ui/data-table/dataTableStorage'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { exportProductMovementsDocument, getProductMovements } from '../api/productsApi'
import type { Product, ProductMovement, ProductSiblingCard, ProductSiblingCardRef } from '../types'

vi.mock('../api/productsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/productsApi')>()

  return {
    ...actual,
    exportProductMovementsDocument: vi.fn(),
    getProductMovements: vi.fn(),
  }
})

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}))

import { ProductActionDrawer, ProductStockSummary } from './ProductDetailPage'

const currentNetId = '37d7acb3-ad54-4d86-8f94-d5c2aff6ad6a'
const siblingNetId = 'f43233de-1889-4a52-923e-fca071adcfa3'

const product: Product = {
  Id: 38060322,
  NameUA: 'Ступица колеса',
  NetUid: currentNetId,
  VendorCode: '0701000260-MG',
}

const fenixCardRef: ProductSiblingCardRef = {
  IsCurrent: true,
  ProductId: 38060322,
  ProductNetId: currentNetId,
  SourceAmgCode: 382707,
  SourceFenixCode: 382707,
  VendorCode: '0701000260-MG',
}

const amgCardRef: ProductSiblingCardRef = {
  IsCurrent: false,
  ProductId: 38286393,
  ProductNetId: siblingNetId,
  SourceAmgCode: 464929,
  SourceFenixCode: null,
  VendorCode: '0701000260-MG',
}

const siblingCards: ProductSiblingCard[] = [
  { ...fenixCardRef, Availabilities: [], SoldQty: 0, StockQty: 6 },
  { ...amgCardRef, Availabilities: [], SoldQty: 4, StockQty: 0 },
]

const getProductMovementsMock = vi.mocked(getProductMovements)

beforeEach(() => {
  vi.mocked(exportProductMovementsDocument).mockReset()
  getProductMovementsMock.mockReset().mockImplementation(async (params) => (params.includeSiblings
    ? [
        { Card: fenixCardRef, DocumentNumber: 'FX-IN', IncomeQty: 6, NetUid: 'movement-fenix' },
        { Card: amgCardRef, DocumentNumber: 'AMG-SALE', NetUid: 'movement-amg', OutcomeQty: 4 },
      ]
    : [{ DocumentNumber: 'FX-IN', IncomeQty: 6, NetUid: 'movement-fenix' }]) satisfies ProductMovement[])
})

function renderWithProviders(children: ReactNode) {
  return render(
    <MemoryRouter>
      <MantineProvider>
        <I18nProvider>
          <TableLayoutOwnerContext.Provider value="movement-operator">{children}</TableLayoutOwnerContext.Provider>
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

function renderMovementDrawer(cards?: ProductSiblingCard[], selectedProduct = product) {
  return renderWithProviders(
    <ProductActionDrawer
      activePanel="movement"
      product={selectedProduct}
      siblingCards={cards}
      onClose={vi.fn()}
      onProductSaved={vi.fn()}
      onReload={vi.fn()}
    />,
  )
}

function movementHeaders(): string[] {
  const table = document.querySelector('.product-movement-sheet table')

  return Array.from(table?.querySelectorAll('thead th') ?? []).map((header) => header.textContent?.trim() || '')
}

describe('product movement drawer with sibling cards', () => {
  it('labels archive movement and leaves GBA cost fields empty', async () => {
    getProductMovementsMock.mockResolvedValueOnce([{
      DocumentNumber: 'ARCHIVE-MOVE', IncomeQty: 2, Price: 999, AccountingPrice: 888,
      SourceHistory: {
        RowKey: 'Fenix:13228:doc:1', SourceSystem: 'Fenix', SourceDocumentType: 277,
        HasCurrentBalance: false, HasPhysicalMovement: true,
        SourceUnitPrice: 12.34, SourceCurrency: 'UAH',
      },
    }])
    renderMovementDrawer()
    await screen.findByText('ARCHIVE-MOVE')
    expect(screen.getByText('Історія 1С · Fenix')).toBeTruthy()
    expect(screen.getByText('12,34')).toBeTruthy()
    expect(screen.getByText('UAH')).toBeTruthy()
    const table = screen.getByText('ARCHIVE-MOVE').closest('table')!
    const headers = Array.from(table.querySelectorAll('thead th'))
    const cells = Array.from(screen.getByText('ARCHIVE-MOVE').closest('tr')!.querySelectorAll('td'))
    for (const heading of ['Собівартість', 'Облікова собівартість', 'Ціна продажу']) {
      const index = headers.findIndex((header) => header.textContent?.trim() === heading)
      expect(cells[index]?.textContent).toBe('—')
    }
  })

  it('shows the lot cost and the invoice sale price in their own columns', async () => {
    getProductMovementsMock.mockResolvedValueOnce([
      { DocumentNumber: '00000043342', OutcomeQty: 2, Price: 18.85, AccountingPrice: 18.85, SalePrice: 27.95, NetUid: 'movement-sale' },
      { DocumentNumber: 'RE42026000000001', IncomeQty: 10, Price: 18.85, AccountingPrice: 18.85, NetUid: 'movement-receipt' },
    ])
    renderMovementDrawer()
    await screen.findByText('00000043342')
    const headers = movementHeaders()
    const cellOf = (number: string, heading: string) =>
      screen.getByText(number).closest('tr')!.querySelectorAll('td')[headers.indexOf(heading)]?.textContent
    expect(headers.indexOf('Ціна продажу')).toBe(headers.indexOf('Облікова собівартість') + 1)
    expect(cellOf('00000043342', 'Собівартість')).toBe(cellOf('RE42026000000001', 'Собівартість'))
    expect(cellOf('00000043342', 'Ціна продажу')).toMatch(/^27,95/)
    expect(cellOf('RE42026000000001', 'Ціна продажу')).toBe('-')
  })

  it('reloads the movement with all sibling cards and names the card of each row', async () => {
    renderMovementDrawer(siblingCards)

    await screen.findByText('FX-IN')
    expect(getProductMovementsMock).toHaveBeenCalledTimes(1)
    expect(getProductMovementsMock.mock.calls[0][0]).not.toHaveProperty('includeSiblings')
    expect(movementHeaders()).not.toContain('Картка')

    const scope = screen.getByRole('radiogroup', { name: 'Картки' })
    fireEvent.click(within(scope).getByRole('radio', { name: 'Разом' }))

    await waitFor(() => expect(getProductMovementsMock).toHaveBeenLastCalledWith(expect.objectContaining({
      includeSiblings: true,
      productNetId: currentNetId,
    }), expect.any(AbortSignal), expect.any(Function)))
    await screen.findByText('AMG-SALE')

    expect(movementHeaders()).toContain('Картка')
    expect(screen.getByText('0701000260-MG · AMG 464929').closest('.product-sibling-card-cell')?.getAttribute('data-current')).toBeNull()
    expect(screen.getByText('0701000260-MG · AMG 382707 · Fenix 382707').closest('.product-sibling-card-cell')?.getAttribute('data-current')).toBe('true')
    expect((screen.getByRole('button', { name: 'Друк PDF' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it.each([
    ['without sibling cards', undefined],
    ['with only the current card', [siblingCards[0]]],
  ])('keeps the movement unchanged %s', async (_label, cards) => {
    renderMovementDrawer(cards)

    await screen.findByText('FX-IN')

    expect(screen.queryByRole('radiogroup', { name: 'Картки' })).toBeNull()
    expect(movementHeaders()).not.toContain('Картка')
    expect(getProductMovementsMock).toHaveBeenCalledTimes(1)
    expect(getProductMovementsMock.mock.calls[0][0]).toEqual({
      from: expect.any(String),
      movementType: 0,
      productNetId: currentNetId,
      to: expect.any(String),
      types: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    })
    expect((screen.getByRole('button', { name: 'Друк PDF' }) as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('product stock summary with sibling cards', () => {
  const stockProduct: Product = {
    ...product,
    ProductAvailabilities: [{ Amount: 6, ProductId: 38060322, Storage: { Id: 2968, Name: 'СКЛАД -3' }, StorageId: 2968 }],
  }

  it('adds the combined stock of all cards next to the warehouse total', () => {
    renderWithProviders(<ProductStockSummary combinedStockQty={6} product={stockProduct} reservation={{}} reservationError={null} />)

    expect((screen.getByText('Всього').parentElement as HTMLElement).textContent).toContain('6')
    expect((screen.getByText('Разом на складах').parentElement as HTMLElement).textContent).toContain('6')
  })

  it('does not show the combined stock without sibling cards', () => {
    renderWithProviders(<ProductStockSummary product={stockProduct} reservation={{}} reservationError={null} />)

    expect(screen.getByText('Всього')).toBeTruthy()
    expect(screen.queryByText('Разом на складах')).toBeNull()
  })
})


describe('product movement drawer audit regressions', () => {
  it('exports the visible movement columns in display order and applies the selected row height', async () => {
    getProductMovementsMock.mockResolvedValueOnce([{
      DocumentNumber: '00000029191', IncomeDocumentNumber: 'К0000000101', OutcomeQty: 2, IncomeQty: 0,
      AccountingPrice: 24.53, StorageName: 'СКЛАД -1', OrganizationName: 'Фенікс',
    }])
    vi.mocked(exportProductMovementsDocument).mockResolvedValue({
      DocumentURL: '/Data/Temp/movement.xlsx', PdfDocumentURL: '/Data/Temp/movement.pdf',
    })
    const netId = '86d63630-23bb-43fc-bc14-30310b33e85c'
    renderMovementDrawer(undefined, {
      Id: 39369276, NetUid: netId, VendorCode: '6170-02', Name: 'Комплект ремонтний напрямних супорта гальмівного',
    })
    await screen.findByText('00000029191')
    for (const setting of ['Скинути вигляд', 'Компактно', 'Ціна документа']) {
      fireEvent.click(screen.getByRole('button', { name: 'Колонки' }))
      fireEvent.click(await screen.findByText(setting, { selector: '.data-table-columns-dropdown .mantine-Menu-itemLabel' }))
      if (setting !== 'Ціна документа') {
        await waitFor(() => expect(document.querySelector('.data-table-columns-dropdown')).toBeNull())
      }
    }
    fireEvent.click(screen.getByRole('button', { name: 'Висота рядків' }))
    expect(movementHeaders()).not.toContain('Ціна документа')
    expect(movementHeaders().slice(0, 2)).toEqual(['Документ', 'Номер'])
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))
    const dialog = await screen.findByRole('dialog', { name: /Друк PDF/ })
    expect(await within(dialog).findByText('Excel')).toBeTruthy()
    expect(within(dialog).getByText('PDF')).toBeTruthy()
    const request = vi.mocked(exportProductMovementsDocument).mock.calls[0][0]
    expect(request.productNetId).toBe(netId)
    expect(request.layout?.density).toEqual('normal')
    const ids = request.layout!.columns.map(({ id }) => id)
    expect(ids.slice(0, 2)).toEqual(['document', 'number'])
    expect(ids).not.toContain('sourceDocumentPrice')
    expect(ids).toContain('incomeNumber')
    expect(ids).toHaveLength(movementHeaders().length)
    expect(request.layout!.columns.every(({ width }) => width > 0)).toBe(true)
  })

  it('uses the saved widths and pinned order when the movement drawer is reopened', async () => {
    writeDataTableLayout('user:movement-operator:product-movement', {
      version: 'product-movement-3',
      columnPinning: { left: ['incomeNumber', 'number'], right: ['document'] },
      columnSizing: { incomeNumber: 210, number: 180 },
      columnVisibility: { sourceDocumentVat: false },
    })
    vi.mocked(exportProductMovementsDocument).mockResolvedValue({ DocumentURL: '/Data/Temp/movement.xlsx' })
    renderMovementDrawer()
    await screen.findByText('FX-IN')
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))
    await screen.findByText('Excel')
    const layout = vi.mocked(exportProductMovementsDocument).mock.calls[0][0].layout!
    expect(layout.columns.slice(0, 2)).toEqual([{ id: 'incomeNumber', width: 210 }, { id: 'number', width: 180 }])
    expect(layout.columns.at(-1)?.id).toBe('document')
    expect(layout.columns.map(({ id }) => id)).not.toContain('sourceDocumentVat')
  })

  it('preserves separate FIFO rows of the same document without duplicate identities', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    getProductMovementsMock.mockResolvedValue([
      { DocumentNumber: 'SPLIT-SALE', StorageName: 'WAREHOUSE-A', OutcomeQty: 2 },
      { DocumentNumber: 'SPLIT-SALE', StorageName: 'WAREHOUSE-B', OutcomeQty: 3 },
    ])
    renderMovementDrawer()
    await screen.findByText('WAREHOUSE-A')
    await screen.findByText('WAREHOUSE-B')
    expect(error.mock.calls.filter((args) => args.some((arg) => String(arg).includes('same key')))).toEqual([])
  })

  it.each(['scope', 'unmount'] as const)('discards a pending export after %s changes', async (change) => {
    let resolveExport!: (document: { PdfDocumentURL: string }) => void
    vi.mocked(exportProductMovementsDocument).mockReturnValue(new Promise((resolve) => { resolveExport = resolve }))
    const view = renderMovementDrawer(siblingCards)
    await screen.findByText('FX-IN')
    fireEvent.click(screen.getByRole('button', { name: 'Друк PDF' }))
    await screen.findByRole('dialog', { name: /Друк PDF/ })
    if (change === 'scope') {
      fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Картки' })).getByRole('radio', { name: 'Разом' }))
    } else {
      view.unmount()
    }
    await act(async () => resolveExport({ PdfDocumentURL: 'https://example.com/stale.pdf' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Друк PDF/ })).toBeNull())
    expect(screen.queryByRole('link', { name: /PDF/ })).toBeNull()
  })
})
