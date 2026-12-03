import { ApiError } from '../../../shared/api/apiClient'
import type { TranslateFunction } from '../../../shared/i18n/types'
import type { ReportJobProgress } from '../api/reportsApi'
import { groupedSettlementPeriod as parseGroupedSettlementPeriod } from '../data/groupedSettlementPeriod'
import { supportsFullReportDateRange } from '../data/nativeReportProfiles'
import { REPORT_FILTER_FIELD_TYPES } from '../data/reportOptions'
import { REPORT_MIN_DATE } from '../data/reportSelectionLookups'
import type { ReportSelection } from '../types'
import { formatDate } from '../utils'

export const DATE_INPUT_DEBOUNCE_MS = 400

// What the finished run was asked for, kept because the response carries none of it back.
export type ReportRunOutcome = {
  periodSupported: boolean
  colGroupings: string[]
  fileName: string
  from: string
  hasDocument: boolean
  previewNeedsExport: boolean
  measures: string[]
  name: string
  title: string
  rowGroupings: string[]
  to: string
}

export type JobProgressStore = {
  get: () => ReportJobProgress | null
  set: (next: ReportJobProgress | null) => void
  subscribe: (listener: () => void) => () => void
}

export function shouldLoadDatasetDefaults(dataSource: number, periodSupported: boolean): boolean {
  return !periodSupported || supportsFullReportDateRange(dataSource) || dataSource === 35
}

export function reportLookupSourceWorld(dataSource: number, groupedSettlement: unknown): 1 | 2 | undefined {
  if (dataSource !== 41) return undefined
  const world = parseGroupedSettlementPeriod(groupedSettlement)?.SourceWorld
  return world === 'Fenix' ? 1 : world === 'Amg' ? 2 : undefined
}

export function getPeriodError(from: string, to: string, maxDate: string, t: TranslateFunction): string | null {
  if (!from || !to) {
    return t('Оберіть період')
  }

  if (!isSupportedReportDate(from, maxDate) || !isSupportedReportDate(to, maxDate)) {
    return t('Дата має бути в межах {min} – {max}', { max: formatDate(maxDate), min: formatDate(REPORT_MIN_DATE) })
  }

  if (from > to) {
    return t('Дата початку не може бути пізніше дати завершення')
  }

  return null
}

function isSupportedReportDate(value: string, maxDate: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= REPORT_MIN_DATE && value <= maxDate
}

export function isEmptyManufacturerRow(selection: ReportSelection): boolean {
  return selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.productManufacturer && selection.Values.length === 0
}

export function withoutEmptyManufacturerRows(
  selections: ReportSelection[],
  filterExpression: unknown,
): ReportSelection[] {
  return filterExpression == null && selections.some(isEmptyManufacturerRow)
    ? selections.filter((selection) => !isEmptyManufacturerRow(selection))
    : selections
}

export function isIncompleteSelection(selection: ReportSelection): boolean {
  return selection.IsChecked && Boolean(selection.SelectedField.Name) && selection.Values.length === 0
}

export function describeReportError(error: unknown, t: TranslateFunction): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return error.message
    }

    if (error.status === 401) {
      return t('Сесію завершено. Увійдіть повторно.')
    }

    if (error.status === 403) {
      return t('Недостатньо прав для формування звіту. Зверніться до адміністратора щодо доступу до конструктора звітів.')
    }

    if (error.status >= 500) {
      return t('Сервер звітів недоступний. Спробуйте ще раз пізніше.')
    }

    if (error.status === 409) {
      const payload = error.payload
      const authored =
        payload &&
        typeof payload === 'object' &&
        'Message' in payload &&
        typeof payload.Message === 'string' &&
        isAuthoredServerMessage(payload.Message)
      return authored
        ? error.message
        : t(
            'Сервер не підтвердив повноту даних для цього звіту. Звіт і файли не сформовано; після синхронізації потрібних даних повторіть запит.',
          )
    }

    if (isAuthoredServerMessage(error.message)) {
      return error.message
    }

    return t('Сервер не зміг сформувати звіт із такими параметрами. Спробуйте вужчий період або менше групувань.')
  }

  if (error instanceof Error && isAuthoredServerMessage(error.message)) return error.message
  return t('Не вдалося сформувати звіт')
}

function isAuthoredServerMessage(message: string): boolean {
  return /\p{Script=Cyrillic}/u.test(message || '')
}

export function describeReportRun(run: ReportRunOutcome, t: TranslateFunction): string {
  const parts = [
    run.periodSupported ? `${formatDate(run.from)} – ${formatDate(run.to)}` : t('Поточний стан на час читання даних'),
  ]

  if (run.rowGroupings.length) {
    parts.push(`${t('Рядки')}: ${run.rowGroupings.join(', ')}`)
  }

  if (run.colGroupings.length) {
    parts.push(`${t('Колонки')}: ${run.colGroupings.join(', ')}`)
  }

  if (run.measures.length) {
    parts.push(`${t('Показники')}: ${run.measures.join(', ')}`)
  }

  return parts.join(' · ')
}
