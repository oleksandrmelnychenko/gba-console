import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { MantineProvider } from '@mantine/core'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { normalizeNativeReportPreview } from '../data/nativeReportPreview'
import { ReportInlinePreview } from './ReportInlinePreview'

afterEach(cleanup)

const key = (Caption: string, Value: string | null = Caption, extra: Record<string, unknown> = {}) => ({
  Caption,
  Identity: { Kind: Value === null ? 'null' : 'text', Value, Provenance: 'rowAxisKey' },
  ...extra,
})

const amount = (Value: string) => ({ Kind: 'decimal', Value, Provenance: 'producerCell' })
const totalCell = (row: number, col: number, Value: string) => ({
  RowSourceIndex: row,
  ColumnSourceIndex: col,
  Value: { Kind: 'decimal', Value, Provenance: 'presentationTotal' },
})

it('renders Звіт по продажам in a hierarchical single tree column + Артикул with combined sale/return leaves and top group totals', () => {
  const preview = normalizeNativeReportPreview({
    Preview: {
      Version: 1,
      ResultSha256: 'e'.repeat(64),
      PresentationOnly: true,
      Request: {
        DataSource: 'NativeSalesNet',
        IsCurrentSnapshot: false,
        HasPeriod: true,
        PeriodFrom: '01.12.2026',
        PeriodTo: '02.12.2026',
        RowGroupings: ['Організація', 'Товар', 'Документ продажу', 'Повернення від клієнта'],
        ColumnGroupings: [],
        Measures: ['Кількість з урахуванням повернень', 'Продажі з ПДВ з урахуванням повернень'],
        Filters: [],
        IgnoredFilters: [],
        Notes: [],
      },
      Page: { Offset: 0, Limit: 50, TotalVisibleRows: 3, ReturnedRows: 3, HasMore: false },
      RowSchema: [
        { Caption: 'Організація', Identity: 'Organization' },
        { Caption: 'Товар', Identity: 'Product', ArticleCaption: 'Артикул' },
        { Caption: 'Документ продажу', Identity: 'SaleDocument' },
        { Caption: 'Повернення від клієнта', Identity: 'SaleReturnDocument' },
      ],
      ColumnSchema: [{ Caption: 'Показник' }],
      Rows: [
        {
          Ordinal: 0,
          SourceIndex: 0,
          Values: [
            key('ТОВ «АМГ «КОНКОРД»', '1'),
            key('Стойка стабілізатора', '100', { Article: '94000' }),
            key('Видаткова накладна КДк00000002 від 01.12.2026', '501'),
            key('Без повернення', null),
          ],
        },
        {
          Ordinal: 1,
          SourceIndex: 1,
          Values: [
            key('ТОВ «АМГ «КОНКОРД»', '1'),
            key('Стойка стабілізатора', '100', { Article: '94000' }),
            key('Видаткова накладна КДк00000002 від 01.12.2026', '501'),
            key('Повернення від клієнта К0000000703 від 02.12.2026', '601'),
          ],
        },
        {
          Ordinal: 2,
          SourceIndex: 2,
          Values: [
            key('Фенікс', '2'),
            key('Стойка стабілізатора', '100', { Article: '94000' }),
            key('Видаткова накладна Ф0000000010 від 02.12.2026', '502'),
            key('Без повернення', null),
          ],
        },
      ],
      Columns: [
        { Ordinal: 0, SourceIndex: 0, Values: [{ Caption: 'Кількість з урахуванням повернень' }] },
        { Ordinal: 1, SourceIndex: 1, Values: [{ Caption: 'Продажі з ПДВ з урахуванням повернень' }] },
      ],
      Cells: [
        { RowSourceIndex: 0, ColumnSourceIndex: 0, Value: amount('2') },
        { RowSourceIndex: 0, ColumnSourceIndex: 1, Value: amount('40.00') },
        { RowSourceIndex: 1, ColumnSourceIndex: 0, Value: amount('-1') },
        { RowSourceIndex: 1, ColumnSourceIndex: 1, Value: amount('-20.00') },
        { RowSourceIndex: 2, ColumnSourceIndex: 0, Value: amount('1') },
        { RowSourceIndex: 2, ColumnSourceIndex: 1, Value: amount('20.00') },
      ],
      Totals: {
        State: 'materialized',
        Values: [totalCell(-1, 0, '2'), totalCell(-1, 1, '40.00')],
        Groups: [
          { Level: 0, RowSourceIndex: 0, RowCount: 2, Values: [totalCell(0, 0, '1'), totalCell(0, 1, '20.00')] },
          { Level: 1, RowSourceIndex: 0, RowCount: 2, Values: [totalCell(0, 0, '1'), totalCell(0, 1, '20.00')] },
          { Level: 0, RowSourceIndex: 2, RowCount: 1, Values: [totalCell(2, 0, '1'), totalCell(2, 1, '20.00')] },
          { Level: 1, RowSourceIndex: 2, RowCount: 1, Values: [totalCell(2, 0, '1'), totalCell(2, 1, '20.00')] },
        ],
      },
    },
  })

  render(
    <MantineProvider env="test">
      <I18nProvider>
        <ReportInlinePreview preview={preview} previewReportProfile="sales" />
      </I18nProvider>
    </MantineProvider>,
  )

  const table = screen.getByRole('table')
  expect(within(table).getAllByRole('columnheader').map((node) => node.textContent)).toEqual([
    'Організація / Товар / Документ продажу',
    'Артикул',
    'Кількість з урахуванням повернень',
    'Продажі з ПДВ з урахуванням повернень',
  ])

  const bodyRows = within(table).getAllByRole('row').filter((row) => row.closest('tbody'))
  expect(bodyRows.map((row) => within(row).getAllByRole('rowheader').map((cell) => cell.textContent))).toEqual([
    ['ТОВ «АМГ «КОНКОРД»', ''],
    ['Стойка стабілізатора', '94000'],
    ['Видаткова накладна КДк00000002 від 01.12.2026', ''],
    ['Повернення від клієнта К0000000703 від 02.12.2026', ''],
    ['Фенікс', ''],
    ['Стойка стабілізатора', '94000'],
    ['Видаткова накладна Ф0000000010 від 02.12.2026', ''],
  ])

  expect(table.textContent).not.toContain('Підсумок:')
  expect(table.textContent).not.toContain('Без повернення')
  expect(table.textContent).not.toContain('шт')
})
