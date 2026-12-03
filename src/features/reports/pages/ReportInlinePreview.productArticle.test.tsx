import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { MantineProvider } from '@mantine/core'
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { normalizeNativeReportPreview } from '../data/nativeReportPreview'
import { ReportInlinePreview } from './ReportInlinePreview'

const request = {
  DataSource: 'NativeStockPeriod', IsCurrentSnapshot: false, ObservationStartedAtUtc: null, ObservationCompletedAtUtc: null,
  HasPeriod: true, PeriodFrom: '01.11.2026', PeriodTo: '17.11.2026', ComparisonPeriodFrom: null, ComparisonPeriodTo: null,
  RowGroupings: ['Склад', 'Товар', 'Документ надходження'], ColumnGroupings: [], Measures: ['Кількість'], Filters: [], IgnoredFilters: [], Notes: [],
}
const id = (value: string) => ({ Kind: 'signedInteger', Value: value, Provenance: 'rowAxisKey' })
const row = (index: number, product: string, productId: string, article: string, receipt: string) => ({
  Ordinal: index, SourceIndex: index, Values: [
    { Identity: id('2996'), Caption: 'Автопарк Конкорд' },
    { Identity: id(productId), Caption: product, Article: article },
    { Identity: id(String(900 + index)), Caption: receipt }],
})

function show(rows = [
  row(0, 'Фильтр масляный двигателя', '11', 'CE1059EX-SF', 'IHR2024000000037 від 22.02.2024'),
  row(1, 'Фильтр масляный двигателя', '12', 'CS1424-SF', 'IHR2025000000207 від 20.08.2025'),
  row(2, 'Фильтр топливный BOSCH', '13', '1457434294-BOSCH', '00000000042 від 14.10.2026'),
]) {
  const preview = normalizeNativeReportPreview({ Preview: {
    Version: 1, ResultSha256: 'b'.repeat(64), PresentationOnly: true, Request: request,
    Page: { Offset: 0, Limit: 50, TotalVisibleRows: rows.length, ReturnedRows: rows.length, HasMore: false },
    RowSchema: [{ Caption: 'Склад', Identity: 'StockWarehouse' }, { Caption: 'Товар', Identity: 'Product', ArticleCaption: 'Артикул' },
      { Caption: 'Документ надходження', Identity: 'PurchaseDocument' }],
    ColumnSchema: [{ Caption: 'Кількість' }], Rows: rows,
    Columns: [{ Ordinal: 0, SourceIndex: 0, Values: [{ Caption: 'Кількість' }] }],
    Cells: rows.map(item => ({ RowSourceIndex: item.SourceIndex, ColumnSourceIndex: 0, Value: { Kind: 'decimal', Value: '1', Provenance: 'producerCell' } })),
  } })
  return render(<MantineProvider env="test"><I18nProvider><ReportInlinePreview preview={preview} /></I18nProvider></MantineProvider>)
}

it('prints the product name in the tree column and its article in the article column', () => {
  show()
  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('columnheader').map(cell => cell.textContent))
    .toEqual(['Склад / Товар / Документ надходження', 'Артикул', 'Кількість'])
  const body = within(table).getAllByRole('row').filter(item => item.closest('tbody'))
  expect(body.map(item => within(item).getAllByRole('rowheader').map(cell => cell.textContent))).toEqual([
    ['Автопарк Конкорд', ''],
    ['Фильтр масляный двигателя', 'CE1059EX-SF'],
    ['IHR2024000000037 від 22.02.2024', ''],
    ['Фильтр масляный двигателя', 'CS1424-SF'],
    ['IHR2025000000207 від 20.08.2025', ''],
    ['Фильтр топливный BOSCH', '1457434294-BOSCH'],
    ['00000000042 від 14.10.2026', ''],
  ])
  expect(table.textContent).not.toContain('(CE1059EX-SF)')
  expect(table.textContent).not.toMatch(/\[\d+\]/)
})

it('keeps a same-named product with another article as its own group row', () => {
  show()
  const productGroups = within(screen.getByRole('table'))
    .getAllByRole('row')
    .filter(item => item.getAttribute('data-level') === '1')
  expect(productGroups).toHaveLength(3)
  expect(productGroups.map(item => within(item).getAllByRole('rowheader')[1].textContent))
    .toEqual(['CE1059EX-SF', 'CS1424-SF', '1457434294-BOSCH'])
})

it('rejects an article that is not text', () => {
  const invalid = { ...row(0, 'Фильтр', '11', 'A', 'Д'), Values: [{ Caption: 'Склад' }, { Caption: 'Фильтр', Article: 5 }, { Caption: 'Д' }] }
  expect(() => show([invalid as unknown as ReturnType<typeof row>]))
    .toThrow()
})
