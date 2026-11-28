import { CURRENT_VPARIVANIE_PRODUCT_CAPTIONS, currentVparivanieQuantityCell, currentVparivanieQuantityText, currentVparivanieStockLabel,
  currentVparivanieStockSentence } from './currentVparivanie'
import type { CurrentVparivanieV2Cell } from './currentVparivanieV2'
import { currentVparivanieV2CellKey, currentVparivanieV2ColumnCaption,
  currentVparivanieV2Columns, type CurrentVparivanieV2PdfDefinition } from './currentVparivanieV2Export'
import type { CurrentVparivanieRegionalResult } from './currentVparivanieRegional'

export const CURRENT_REGIONAL_TITLE = 'Аналіз залишків і продажів: регіональна форма'
export const currentRegionalCellText = (cell?: CurrentVparivanieV2Cell) =>
  cell === undefined ? '' : cell.Quantity === null ? '∅' : currentVparivanieQuantityText(cell.Quantity)
const currentRegionalCellValue = (cell?: CurrentVparivanieV2Cell): string | number =>
  cell === undefined ? '' : cell.Quantity === null ? '∅' : currentVparivanieQuantityCell(cell.Quantity)
export function currentRegionalColumnCaption(key: string): string {
  const [kind, region] = JSON.parse(key) as [string, string | null]
  return kind === 'CounterpartyRegionCode' && region === ''
    ? 'Регіон / Без коду' : currentVparivanieV2ColumnCaption(key)
}

/** Quantities are numbers like the 1C workbook; a value a double cannot hold exactly stays exact text. */
export function currentRegionalSheets(result: CurrentVparivanieRegionalResult) {
  const columns = currentVparivanieV2Columns(result)
  const about: string[][] = [[CURRENT_REGIONAL_TITLE], ['Період продажів', `${result.From} — ${result.To}`],
    ['Залишки', currentVparivanieStockLabel(result.StockAnchor)], ['Товарів', String(result.ProductCount)],
    ['∅', 'Кількість невідома'],
    ...result.Request.Filters.map(filter => [filter.Field, filter.Condition, ...filter.Values])]
  const matrix: Array<Array<string | number>> = [[CURRENT_REGIONAL_TITLE], ['Період продажів', `${result.From} — ${result.To}`], [],
    [...CURRENT_VPARIVANIE_PRODUCT_CAPTIONS, ...columns.map(currentRegionalColumnCaption)],
    ...result.Rows.map(row => {
      const cells = new Map(row.Cells.map(cell => [currentVparivanieV2CellKey(cell), cell]))
      return [row.Article ?? '', row.Name ?? '', row.Description ?? '', row.Group ?? '',
        row.OE ?? '', row.Size ?? '', row.Top ?? '', ...columns.map(key => currentRegionalCellValue(cells.get(key)))]
    })]
  return { about, matrix }
}

export function currentRegionalCsv(result: CurrentVparivanieRegionalResult): string {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`
  const safeLabel = (value: string) => /^[\s\p{Cc}]*[=+\-@]/u.test(value) ? `'${value}` : value
  return '\ufeff' + currentRegionalSheets(result).matrix.map(row => row.map((value, index) =>
    quote(index <= 6 ? safeLabel(String(value)) : String(value))).join(',')).join('\r\n') + '\r\n'
}

export function currentRegionalPdfDefinition(result: CurrentVparivanieRegionalResult): CurrentVparivanieV2PdfDefinition {
  const columns = currentVparivanieV2Columns(result)
  const content: CurrentVparivanieV2PdfDefinition['content'] = [
    { text: CURRENT_REGIONAL_TITLE, style: 'title' },
    { text: `Період продажів: ${result.From} — ${result.To}. ${currentVparivanieStockSentence(result.StockAnchor)}`, margin: [0, 3, 0, 6] },
    ...result.Request.Filters.map(filter => ({ text: `${filter.Field} · ${filter.Condition}: ${filter.Values.join(', ')}` })),
    { text: 'н/д — кількість невідома.', margin: [0, 4, 0, 8] },
  ]
  const bands = columns.length ? Array.from({ length: Math.ceil(columns.length / 8) }, (_, index) =>
    columns.slice(index * 8, index * 8 + 8)) : [[]]
  for (const band of bands) {
    const body = [[...CURRENT_VPARIVANIE_PRODUCT_CAPTIONS, ...band.map(currentRegionalColumnCaption)],
      ...result.Rows.map(row => {
        const cells = new Map(row.Cells.map(cell => [currentVparivanieV2CellKey(cell), cell]))
        return [row.Article ?? '', row.Name ?? '', row.Description ?? '', row.Group ?? '', row.OE ?? '',
          row.Size ?? '', row.Top ?? '', ...band.map(key => {
            const cell = cells.get(key)
            // The bundled Roboto PDF font has no empty-set glyph.
            return cell?.Quantity === null ? 'н/д' : currentRegionalCellText(cell)
          })]
      })]
    content.push({ table: { headerRows: 1, widths: [70, 100, 120, 70, 60, 45, 35, ...band.map(() => 55)], body },
      layout: 'lightHorizontalLines' })
  }
  return { pageSize: 'A3', pageOrientation: 'landscape', pageMargins: [28, 38, 28, 32],
    defaultStyle: { font: 'Roboto', fontSize: 8 }, content,
    styles: { title: { bold: true, fontSize: 14 } },
    footer: (page, pages) => ({ text: `${CURRENT_REGIONAL_TITLE} · ${page}/${pages}`, fontSize: 7,
      alignment: 'right', margin: [28, 0, 28, 0] }) }
}

const WORKER_OFFLOAD_ROW_THRESHOLD = 200
let regionalWorkerRequestId = 0

function canOffloadRegionalExportToWorker(result: CurrentVparivanieRegionalResult): boolean {
  return typeof Worker !== 'undefined' && result.Rows.length > WORKER_OFFLOAD_ROW_THRESHOLD
}

function runRegionalExportInWorker(format: 'csv' | 'xlsx', result: CurrentVparivanieRegionalResult): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL('./currentVparivanieRegionalExport.worker.ts', import.meta.url),
      { type: 'module' },
    )
    const id = ++regionalWorkerRequestId
    const cleanup = () => {
      worker.onmessage = null
      worker.onerror = null
      worker.terminate()
    }
    worker.onmessage = (
      event: MessageEvent<
        | { id: number; ok: true; buffer: ArrayBuffer; mimeType: string }
        | { id: number; ok: false; message: string }
      >,
    ) => {
      if (event.data.id !== id) return
      cleanup()
      if (event.data.ok) {
        resolve(new Blob([event.data.buffer], { type: event.data.mimeType }))
      } else {
        reject(new Error(event.data.message))
      }
    }
    worker.onerror = (event) => {
      cleanup()
      reject(new Error(event.message || 'Не вдалося сформувати файл.'))
    }
    worker.postMessage({ id, format, result })
  })
}

export async function currentRegionalCsvBlob(result: CurrentVparivanieRegionalResult): Promise<Blob> {
  if (canOffloadRegionalExportToWorker(result)) {
    return runRegionalExportInWorker('csv', result)
  }
  return new Blob([currentRegionalCsv(result)], { type: 'text/csv;charset=utf-8' })
}

export async function currentRegionalXlsx(result: CurrentVparivanieRegionalResult): Promise<Blob> {
  if (canOffloadRegionalExportToWorker(result)) {
    return runRegionalExportInWorker('xlsx', result)
  }
  const XLSX = await import('xlsx')
  const sheets = currentRegionalSheets(result), book = XLSX.utils.book_new()
  for (const [name, rows] of Object.entries({ 'Звіт': sheets.matrix, 'Про звіт': sheets.about }))
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name)
  return new Blob([XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export async function currentRegionalPdf(result: CurrentVparivanieRegionalResult): Promise<Blob> {
  const [pdfMake, fonts] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')])
  pdfMake.default.addVirtualFileSystem(fonts.default)
  return pdfMake.default.createPdf(currentRegionalPdfDefinition(result)).getBlob()
}
