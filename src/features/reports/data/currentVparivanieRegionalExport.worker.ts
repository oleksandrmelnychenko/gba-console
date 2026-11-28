import { currentRegionalCsv, currentRegionalSheets } from './currentVparivanieRegionalExport'
import type { CurrentVparivanieRegionalResult } from './currentVparivanieRegional'

export type RegionalExportWorkerRequest = {
  id: number
  format: 'csv' | 'xlsx'
  result: CurrentVparivanieRegionalResult
}

export type RegionalExportWorkerResponse =
  | { id: number; ok: true; buffer: ArrayBuffer; mimeType: string }
  | { id: number; ok: false; message: string }

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<RegionalExportWorkerRequest>) => void) | null
  postMessage: (message: RegionalExportWorkerResponse, transfer?: Transferable[]) => void
}

workerScope.onmessage = async (event: MessageEvent<RegionalExportWorkerRequest>) => {
  const { id, format, result } = event.data
  try {
    if (format === 'csv') {
      const text = currentRegionalCsv(result)
      const encoded = new TextEncoder().encode(text)
      const buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength)
      workerScope.postMessage({ id, ok: true, buffer, mimeType: 'text/csv;charset=utf-8' }, [buffer])
      return
    }

    const XLSX = await import('xlsx')
    const sheets = currentRegionalSheets(result)
    const book = XLSX.utils.book_new()
    for (const [name, rows] of Object.entries({ 'Звіт': sheets.matrix, 'Про звіт': sheets.about })) {
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name)
    }
    const rawBuffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
    workerScope.postMessage(
      {
        id,
        ok: true,
        buffer: rawBuffer,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      [rawBuffer],
    )
  } catch (error) {
    workerScope.postMessage({
      id,
      ok: false,
      message: error instanceof Error ? error.message : 'Не вдалося сформувати файл.',
    })
  }
}
