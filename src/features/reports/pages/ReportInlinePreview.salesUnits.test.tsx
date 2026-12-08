import { MantineProvider } from '@mantine/core'
import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { normalizeNativeReportPreview, type NativeReportPreviewScalar } from '../data/nativeReportPreview'
import type { SalesConstructorProfile } from '../data/salesConstructorProfiles'
import customers from '../data/customerGroups.quantity-server-fixture.json'
import purchases from '../data/purchaseWarehouse.server-fixture.json'
import stock from '../data/stockQuantityFilter.server-fixture.json'
import { ReportInlinePreview } from './ReportInlinePreview'
import { ReportPreviewPages } from './ReportPreviewPages'

const managers = ['Не вказано', 'Баранов Віталій']
const quantity = (...units: [string | null, string][]) => ({
  Kind: 'text', Value: units.map(([unit, amount]) => amount + ' ' + (unit ?? 'без одиниці')).join(' · '),
  Provenance: 'quantityBreakdown', QuantityParts: units.map(([Unit, Amount]) => ({ Unit, Amount })),
})
const decimal = (Value: string) => ({ Kind: 'decimal', Value, Provenance: 'producerCell' })
const cell = (RowSourceIndex: number, ColumnSourceIndex: number, Value: NativeReportPreviewScalar) =>
  ({ RowSourceIndex, ColumnSourceIndex, Value })

function showSales(
  lastQuantity: NativeReportPreviewScalar = { ...decimal('2'), QuantityParts: [{ Unit: 'шт', Amount: '2' }] },
  reportProfile: SalesConstructorProfile | null = 'sales',
) {
  const org = 'ТОВ «АМГ «КОНКОРД»'
  const first = quantity(['шт', '-49'], ['компл', '-4'], ['м', '-1'])
  const second = quantity(['шт', '117127'], ['компл', '12928'], ['л', '6594'], ['м', '5383'])
  const totals = (row: number) => [cell(row, 0, first), cell(row, 1, decimal('-364.31')),
    cell(row, 2, second), cell(row, 3, decimal('1019011.60'))]
  const preview = normalizeNativeReportPreview({ Preview: {
    Version: 1, ResultSha256: 'a'.repeat(64), PresentationOnly: true,
    Request: { DataSource: 'NativeSalesNet', HasPeriod: true, IsCurrentSnapshot: false, PeriodFrom: '01.06.2025', PeriodTo: '08.12.2026',
      RowGroupings: ['Організація', 'Провів документ'], ColumnGroupings: ['Ввів документ'], Measures: ['Кількість', 'Без ПДВ'], Filters: [], IgnoredFilters: [], Notes: [] },
    Page: { Offset: 0, Limit: 50, TotalVisibleRows: 3, ReturnedRows: 3, HasMore: false },
    RowSchema: [{ Caption: 'Організація' }, { Caption: 'Провів документ' }],
    ColumnSchema: [{ Caption: 'Ввів документ' }, { Caption: 'Група', Identity: '$measureGroup' }, { Caption: 'Показник', Identity: '$measure' }],
    Rows: [...managers, 'Грель Христина'].map((manager, i) => ({ Ordinal: i, SourceIndex: i, Values: [{ Caption: org }, { Caption: manager }] })),
    Columns: managers.flatMap((manager, i) => ['Кількість продажу', 'Вартість продажу, EUR'].map((group, j) => ({
      Ordinal: i * 2 + j, SourceIndex: i * 2 + j, Values: [{ Caption: manager }, { Caption: group }, { Caption: j ? 'Без ПДВ' : 'Кількість' }],
    }))),
    Cells: [cell(0, 0, quantity(['шт', '-51'], ['компл', '-4'], ['м', '-1'])), cell(0, 1, decimal('-370.34')),
      cell(1, 2, second), cell(1, 3, decimal('1019011.60')), cell(2, 0, lastQuantity), cell(2, 1, decimal('6.03'))],
    valueSemantics: [0, 2].map(columnSourceIndex => ({ columnSourceIndex, measureType: 0, semantics: {
      kind: 'quantity', currencyPolicy: 'notApplicable', unitPolicy: 'confirmedCompatibleUnit', aggregation: 'sumWithinCompatibleUnit',
      scalable: false, defaultDecimalPlaces: 3, defaultMinimumDecimalPlaces: 0,
    } })),
    Totals: { State: 'materialized', Values: totals(-1), Groups: [{ Level: 0, RowSourceIndex: 0, RowCount: 3, Values: totals(0) }] },
  } })
  render(<MantineProvider env="test"><I18nProvider><ReportPreviewPages initial={preview} request={{
    from: '2025-06-01', to: '2026-12-08', dataSource: 2, reportProfile: reportProfile ?? undefined, returnsOnly: reportProfile === null, selections: [],
    sorted: {
      Row: [{ type: 4, key: '4', label: 'Організація' }, { type: 20, key: '20', label: 'Провів документ' }],
      Col: [{ type: 19, key: '19', label: 'Ввів документ' }],
      Measurements: [
        { Name: 'SalesQuantity', Type: 0, IsChecked: true, parentName: 'SalesQuantity' },
        { Name: 'SalesValueWithoutVAT', Type: 2, IsChecked: true, parentName: 'SalesValue' },
      ],
    },
  }} /></I18nProvider></MantineProvider>)
  return screen.getByRole('table')
}

it('splits the sales result by unit within each manager and aligns organization and grand totals with detail rows', () => {
  const table = showSales()
  const headings = [...table.querySelectorAll<HTMLTableRowElement>('thead tr')]
  expect([...headings[0].cells].map(th => [th.textContent, th.colSpan])).toEqual([
    ['Організація / Провів документ', 1], [managers[0], 4], [managers[1], 5],
  ])
  expect([...headings[2].cells].map(th => th.textContent)).toEqual(['шт', 'компл', 'м', 'Без ПДВ', 'шт', 'компл', 'л', 'м', 'Без ПДВ'])
  const values = (row: Element) => within(row as HTMLElement).getAllByRole('cell').map(td => td.textContent?.replace(/\u00a0/g, ' '))
  const rows = table.querySelectorAll('tbody tr')
  expect(values(rows[0])).toEqual(['-49', '-4', '-1', '-364,31', '117 127', '12 928', '6 594', '5 383', '1 019 011,60'])
  expect(values(rows[1])).toEqual(['-51', '-4', '-1', '-370,34', '', '', '', '', ''])
  expect(values(rows[2])).toEqual(['', '', '', '', '117 127', '12 928', '6 594', '5 383', '1 019 011,60'])
  expect(values(rows[3])).toEqual(['2', '', '', '6,03', '', '', '', '', ''])
  expect(values(table.querySelector('tfoot tr')!)).toEqual(values(rows[0]))
})

it('preserves fractional and unitless amounts even when a unit caption contains the old text separator', () => {
  const table = showSales(quantity(['м · пог.', '0.00000001'], [null, '4.125']))
  const last = table.querySelector('tbody tr:last-child')!
  const cells = [...last.querySelectorAll('td')]
  const units = [...table.querySelectorAll<HTMLTableCellElement>('thead tr:last-child th')].map(th => th.textContent)
  expect(cells[units.indexOf('м · пог.')].textContent).toBe('0,00000001')
  expect(cells[units.indexOf('без одиниці')].textContent).toBe('4,125')
  expect(cells[units.indexOf('шт')].textContent).toBe('')
})

it('keeps an unattributed number in the general quantity column', () => {
  const table = showSales(decimal('2'))
  const last = table.querySelector('tbody tr:last-child')!
  const cells = [...last.querySelectorAll('td')]
  const units = [...table.querySelectorAll('thead tr:last-child th')].map(th => th.textContent)
  expect(cells[units.indexOf('шт')].textContent).toBe('')
  expect(cells[units.indexOf('Кількість')].textContent).toBe('2')
})

it.each(['grossProfit', null] as const)('splits quantities for the gross profit and returns reports (profile %s)', profile => {
  const table = showSales(quantity(['компл', '0.00000001']), profile)
  const headers = [...table.querySelectorAll('thead tr:last-child th')].map(th => th.textContent)
  expect(headers.filter(unit => unit === 'шт')).toHaveLength(2)
  expect(headers.filter(unit => unit === 'компл')).toHaveLength(2)
  const last = table.querySelector('tbody tr:last-child')!
  expect(within(last as HTMLElement).getByText('0,00000001')).toBeTruthy()
})

it.each([
  ['закупівлі', purchases.page0, 0],
  ['кількість набору клієнтів', customers.response, 0],
  ['відхилення кількості від еталона', customers.response, 1],
  ['кінцевий залишок', stock.page0, 9],
] as const)('splits the published measure in %s, retaining its heading and adjacent measures', (_, wire, columnIndex) => {
  const preview = normalizeNativeReportPreview(structuredClone(wire))
  const detail = preview.Cells.find(cell => cell.ColumnSourceIndex === columnIndex)!
  const total = preview.Totals!.Values.find(cell => cell.ColumnSourceIndex === columnIndex)!
  detail.Value = quantity(['шт', '10'], ['компл', '10'])
  total.Value = quantity(['шт', '41'], ['компл', '28'])
  const view = render(<MantineProvider env="test"><I18nProvider><ReportInlinePreview preview={preview} /></I18nProvider></MantineProvider>)
  const table = within(view.getByRole('table'))
  for (const unit of ['шт', 'компл']) {
    const header = table.getByRole('columnheader', { name: new RegExp(` / ${unit}$`) })
    expect(header.textContent).toBe(unit)
    if (columnIndex === 1) expect(header.getAttribute('aria-label')).toContain('Відхилення кількості, абс.')
  }
  const amounts = (selector: string) => [...view.container.querySelectorAll(selector)].map(td => td.textContent)
  const detailCells = amounts('tbody tr:last-child td')
  expect(detailCells).toHaveLength(preview.Columns.length + 2)
  expect(detailCells.slice(columnIndex, columnIndex + 3)).toEqual(['10', '10', ''])
  expect(amounts('tfoot td').slice(columnIndex, columnIndex + 3)).toEqual(['41', '28', ''])
})
