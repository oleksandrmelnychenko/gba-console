import { currentVparivanieAnalysisCapability, currentVparivanieAnalysisScopeError, currentVparivanieAnalysisLayoutError, requestCurrentVparivanieAnalysis, withCurrentVparivanieAnalysisScope } from './currentVparivanieAnalysis'
import type { ReportDataset, ReportFilterCondition, ReportFilterNode, ReportRequestBody, ReportSelection } from '../types'
import { exactId } from './exactId'
import { movementSelection, movementSelectionError } from './currentVparivanieMovements'
import { originalMatrixScope } from './originalVparivanieScope'
import { filterTreeEntries, readFilterExpressionCapabilities, readReportFilterExpression, reportFilterExpressionError, requestFilterExpression } from './reportFilterExpression'

const CURRENT_VPARIVANIE_SOURCE = 39
const CURRENT_VPARIVANIE_UNASSIGNED_MANAGER = '00000000000000000000000000000000'
export const CURRENT_VPARIVANIE_FULL_NOTE = 'Повний вибраний набір: усі сторінки прочитано до кінця в одному SQL Snapshot GBA.'
export const CURRENT_VPARIVANIE_TITLE = 'Аналіз залишків і продажів'
export type CurrentVparivanieStockAnchor = 'CurrentRecordedFree' | 'PeriodEndFree'
export const isCurrentVparivanieStockAnchor = (value: unknown): value is CurrentVparivanieStockAnchor =>
  value === 'CurrentRecordedFree' || value === 'PeriodEndFree'
export const currentVparivanieStockLabel = (anchor: CurrentVparivanieStockAnchor): string =>
  anchor === 'PeriodEndFree' ? 'Вільний залишок на кінець періоду' : 'Поточна записана вільна кількість'
export const currentVparivanieStockSentence = (anchor: CurrentVparivanieStockAnchor): string =>
  anchor === 'PeriodEndFree' ? 'Залишки на кінець періоду.' : 'Залишки поточні.'
export const CURRENT_VPARIVANIE_PRODUCT_FIELDS = ['Article', 'Name', 'Description', 'Group', 'OE', 'Size', 'Top'] as const
export const CURRENT_VPARIVANIE_PRODUCT_CAPTIONS = ['Артикул', 'Наименование', 'Описание', 'Группа', 'OE', 'Размер', 'Топ'] as const

/** 1C prints matrix quantities with the «0» format: no padded decimals, significant fractional digits only. */
export function currentVparivanieQuantityText(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d*?)0*)?$/.exec(value.trim())
  if (!match) return value
  const whole = match[2].replace(/^0+(?=\d)/, ''), fraction = match[3] ?? ''
  const text = fraction ? `${whole}.${fraction}` : whole
  return match[1] && text !== '0' ? `-${text}` : text
}

export function currentVparivanieQuantityCell(value: string): number | string {
  const text = currentVparivanieQuantityText(value), number = Number(text)
  return Number.isFinite(number) && String(number) === text ? number : text
}
const CURRENT_VPARIVANIE_COUNTERPARTY_IDENTITY = 'NativeClientOrFenixSourceGroupV1'
export function currentVparivanieNotice(managerSupported = false): string {
  return `Залишки — вільний залишок GBA на кінець періоду: поточна доступність, резерви на цю мить і складські операції GBA після неї, як у «Рух товару». Залишок на дату раніше 01.01.2025 порожній. Продажі — за вибраний включний період Europe/Kyiv. Клієнт впливає лише на колонки контрагентів, склад — лише на залишки. ${managerSupported ? 'Основний менеджер покупця з картки клієнта GBA впливає лише на колонки контрагентів.' : 'Менеджер покупця поки недоступний.'} Невідомі кількості та підсумки різних одиниць залишаються NULL.`
}
export const CURRENT_VPARIVANIE_NOTICE = currentVparivanieNotice()
const invalid = 'Оберіть товари або одну групу товарів, період і показник «Результат». Доступні точні відбори клієнта та складів.'
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const same = (value: unknown, expected: readonly (string | number)[]) => Array.isArray(value)
  && value.length === expected.length && value.every((item, index) => item === expected[index])
const forbidden = new Set(['onec', 'comparison', 'xyz', 'revenuecomparison', 'buyersalesshare', 'returncomparison',
  'ratecomparison', 'margincomparison', 'paymentcomparison', 'pricetypesalescomparison', 'agreementpricecomparison',
  'valuationclientagreementid', 'ordering', 'topgroups', 'threshold', 'hidezero',
  'abcclassification', 'productclassification', 'sourceorganizations', 'sourcebuyersubtree', 'suppliersourceworld',
  'currentvparivanie', 'currentvparivanieproducts', 'returnsonly', 'discountmarkup', 'provideddiscounts', 'priceanalysis'])

export function currentVparivanieFilterConditions(field: number): ReportFilterCondition[] {
  if (field === 4) return [{ Type: 6, Name: 'У групі' }]
  if (field === 1 || field === 21) return [{ Type: 0, Name: 'Дорівнює' }, { Type: 2, Name: 'У списку' }]
  return [{ Type: 0, Name: 'Дорівнює' }]
}

export function isCurrentVparivanieCapability(value: unknown): boolean {
  return record(value)
    && (value.Version === 1 && value.StockAnchor === 'CurrentRecordedFree' && value.HistoricalStockSupported === false
      || value.Version === 2 && value.StockAnchor === 'PeriodEndFree' && value.HistoricalStockSupported === true)
    && value.PeriodCalendar === 'Europe/Kyiv' && value.MaximumProducts === 128 && value.MaximumFacts === 20000
    && value.MaximumWarehouses === 32 && same(value.ProductDisplayColumns, CURRENT_VPARIVANIE_PRODUCT_FIELDS)
    && same(value.FixedRowGroupings, [5]) && same(value.FixedColumnGroupings, [74, 75])
    && same(value.FixedMeasurements, [83]) && typeof value.ManagerFilterSupported === 'boolean'
    && (value.ManagerUnassignedFilterSupported === undefined || typeof value.ManagerUnassignedFilterSupported === 'boolean')
    && (value.ManagerUnassignedFilterSupported !== true || value.ManagerFilterSupported === true)
    && value.UnknownQuantity === 'null' && value.MixedUnits === 'null'
    && value.HistoricalXlsParityVerified === false
    && (value.RegionalV2Available === undefined || typeof value.RegionalV2Available === 'boolean')
    && (value.RegionalV2Day === undefined || value.RegionalV2Day === '2026-09-03')
    && (value.RegionalV2Available !== true || value.RegionalV2Day === '2026-09-03')
    && (value.CurrentRegionalAvailable === undefined || typeof value.CurrentRegionalAvailable === 'boolean')
    && (value.CurrentRegionalVersion === undefined || value.CurrentRegionalVersion === 3)
    && (value.CurrentRegionalAvailable !== true || value.CurrentRegionalVersion === 3)
    && (value.CounterpartyIdentity === undefined || value.CounterpartyIdentity === CURRENT_VPARIVANIE_COUNTERPARTY_IDENTITY)
}

/** Additive capability: the bounded version 1 declaration remains unchanged. */
export function currentVparivanieFullScopeAvailable(dataset: ReportDataset | null | undefined): boolean {
  const value = dataset?.currentVparivanie
  return !!dataset && isCurrentVparivanieDataset(dataset) && record(value)
    && value.FullScopeVersion === 1 && value.FullScopeContract === 'OneOurSnapshotCompleteSelectedScope'
    && value.FullScopeMaximumRows === 500000 && value.FullScopeMaximumSelectedProducts === 4096
    && value.FullScopeMaximumColumns === 256 && value.FullScopeMaximumAddressedCells === 1000000
}

export function currentVparivanieFullScope(data: ReportRequestBody): boolean {
  const entries = Object.entries(data).filter(([key]) => key.toLowerCase() === 'currentvparivaniefullscope')
  return entries.length === 1 && entries[0][1] === true
}

/** Physical movements need the complete selected product census, including movement-only products.
 * Preserve malformed aliases so validation refuses them instead of repairing an ambiguous request. */
export function withCurrentVparivanieMovementScope(data: ReportRequestBody): ReportRequestBody {
  data = withCurrentVparivanieAnalysisScope(data)
  if (data.dataSource !== CURRENT_VPARIVANIE_SOURCE) return data
  let selection
  try { selection = movementSelection(data) } catch { return data }
  if (!selection) return data
  const modes = Object.entries(data).filter(([key]) => key.toLowerCase() === 'currentvparivaniefullscope')
  if (modes.length && (modes.length !== 1 || modes[0][1] !== true
    || !['currentVparivanieFullScope', 'CurrentVparivanieFullScope'].includes(modes[0][0]))) return data
  const canonical = { ...data, currentVparivanieMovements: selection, currentVparivanieFullScope: true }
  delete canonical.CurrentVparivanieMovements
  delete canonical.CurrentVparivanieFullScope
  return canonical
}

/** Canonicalize the DTO alias; retain ambiguous or unknown aliases for explicit refusal. */
export function cloneCurrentVparivanieFullScope(data: Record<string, unknown>): Partial<ReportRequestBody> {
  const entries = Object.entries(data).filter(([key]) => key.toLowerCase() === 'currentvparivaniefullscope')
  return structuredClone(Object.fromEntries(data.DataSource === CURRENT_VPARIVANIE_SOURCE && entries.length === 1 && entries[0][0] === 'CurrentVparivanieFullScope'
    ? [['currentVparivanieFullScope', entries[0][1]]] : entries))
}

/** Exact reference syntax, including Users.EmptyRef; server capability separately gates empty-manager use. */
export function currentVparivanieManagerReference(raw: unknown): string | null {
  return record(raw) && typeof raw.Id === 'string' && /^[a-f\d]{32}$/i.test(raw.Id)
    && Object.keys(raw).filter(key => key.toLowerCase() === 'id').join(',') === 'Id'
    ? raw.Id.toUpperCase() : null
}

export function currentVparivanieManagerSupported(dataset: ReportDataset): boolean {
  return isCurrentVparivanieCapability(dataset.currentVparivanie)
    && record(dataset.currentVparivanie) && dataset.currentVparivanie.ManagerFilterSupported === true
    && dataset.Filters.some(field => field.Type === 60 && field.Selectable === true)
}

export function isCurrentVparivanieDataset(dataset: ReportDataset): boolean {
  if (currentVparivanieAnalysisCapability(dataset)) return dataset.DataSource === 39 && dataset.PeriodRequired === true
    && dataset.PeriodSupported === true && isCurrentVparivanieCapability(dataset.currentVparivanie)
    && [5, 74].every(type => dataset.Groupings.some(f => f.Type === type && f.Selectable !== false))
    && dataset.Measurements.length === 1 && dataset.Measurements[0].Type === 83
    && dataset.Filters.some(f => f.Type === 1) && dataset.Filters.some(f => f.Type === 4)
  return dataset.DataSource === CURRENT_VPARIVANIE_SOURCE && dataset.PeriodRequired === true && dataset.PeriodSupported === true
    && isCurrentVparivanieCapability(dataset.currentVparivanie)
    && dataset.Groupings.map(item => item.Type).join(',') === '5,74,75'
    && dataset.Measurements.map(item => item.Type).join(',') === '83'
    && dataset.Measurements[0].Name === 'Результат' && dataset.Measurements[0].Selectable !== false
    && dataset.Groupings.every(item => item.Selectable !== false)
    && ['1,4,5,21,60', '1,4,75,5,21,60'].includes(dataset.Filters.map(item => item.Type).join(','))
    && dataset.Filters.filter(item => item.Type !== 60).every(item => item.Selectable !== false)
    && (record(dataset.currentVparivanie) && dataset.currentVparivanie.ManagerFilterSupported === true
      ? dataset.Filters.find(item => item.Type === 60)?.Selectable === true
      : dataset.Filters.find(item => item.Type === 60)?.Selectable !== true)
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false
  const year = Number(value.slice(0, 4))
  if (year < 2000 || year > 7998) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Validate scope independently so unfinished workspace drafts remain editable. */
export function currentVparivanieScopeError(data: ReportRequestBody, dataset?: ReportDataset): string | null {
  data = withCurrentVparivanieMovementScope(data)
  const analysisError = currentVparivanieAnalysisScopeError(data, dataset)
  if (analysisError) return analysisError
  const movementError = movementSelectionError(data, dataset)
  if (movementError) return movementError
  const modes = Object.entries(data).filter(([key]) => key.toLowerCase() === 'currentvparivaniefullscope')
  if (modes.length && (modes.length !== 1 || modes[0][1] !== true || !['currentVparivanieFullScope', 'CurrentVparivanieFullScope'].includes(modes[0][0]) || data.dataSource !== CURRENT_VPARIVANIE_SOURCE))
    return 'Повний вибір доступний лише для поточної матриці «Аналіз залишків і продажів»; перемикач має бути явно увімкнений.'
  if (data.dataSource !== CURRENT_VPARIVANIE_SOURCE) return null
  if (currentVparivanieFullScope(data) && dataset && !currentVparivanieFullScopeAvailable(dataset))
    return 'Сервер поки не підтримує повний вибраний набір матриці «Аналіз залишків і продажів».'
  return null
}

function currentVparivanieFilterExpressionError(data: ReportRequestBody, dataset?: ReportDataset): string | null {
  if (Object.hasOwn(data, 'filterExpression') && Object.hasOwn(data, 'FilterExpression'))
    return 'Логіку умов задано двічі. Збережені поля не змінено; залиште одне поле логіки.'
  const raw = requestFilterExpression(data)
  if (raw == null) return null
  const tree = readReportFilterExpression(raw)
  if (!tree) return 'Невідома версія або некоректне дерево логіки умов. Оригінал не змінено; перевірте його або явно поверніться до всіх умов через І.'
  if (dataset && readFilterExpressionCapabilities(dataset)) {
    const structureError = reportFilterExpressionError(data, dataset)
    if (structureError) return structureError
  } else {
    const leaves = filterTreeEntries(tree).filter(entry => entry.node.Kind === 3)
    const referenced = new Set<number>()
    for (const { node } of leaves) {
      if (node.Kind === 3) {
        if (!data.selections[node.SelectionIndex]) return `Логіка умов посилається на відсутню умову №${node.SelectionIndex + 1}. Дерево не змінено.`
        referenced.add(node.SelectionIndex)
      }
    }
    const missing = data.selections.findIndex((selection, index) => selection?.IsChecked !== false && !referenced.has(index))
    if (missing >= 0) return `Увімкнену умову №${missing + 1} не включено до логіки. Явно додайте її до потрібної групи.`
  }
  const activeTree = (node: ReportFilterNode): ReportFilterNode | null => {
    if (node.Kind === 3) {
      const selection = data.selections[node.SelectionIndex]
      return selection && selection.IsChecked !== false ? node : null
    }
    const children = node.Children.flatMap(child => {
      const next = activeTree(child)
      return next ? [next] : []
    })
    return children.length ? { ...node, Children: children } : null
  }
  const root = activeTree(tree.Root)
  if (!root) return invalid
  const isAnchor = (selection: ReportSelection) =>
    [1, 4, 75].includes(selection.SelectedField.Type) && [0, 2, 3, 6].includes(selection.FilterCondition.Type)
  const foldAnchor = (node: ReportFilterNode): boolean =>
    node.Kind === 3 ? isAnchor(data.selections[node.SelectionIndex]!)
      : node.Kind === 1 ? node.Children.some(foldAnchor) : node.Children.length > 0 && node.Children.every(foldAnchor)
  if (!foldAnchor(root)) return 'Кожна гілка «АБО» має містити відбір товару або товарної групи.'
  const columns = ['Stock', 'Sales', 'Counterparty'] as const
  const captions = { Stock: 'Остатки, Прихід, Розхід', Sales: 'Продажи', Counterparty: 'Контрагенты' } as const
  const applies = (field: number, col: (typeof columns)[number]) =>
    [1, 2, 3, 4, 75].includes(field) ? true : field === 21 ? col === 'Stock' : col === 'Counterparty'
  for (const col of columns) {
    let violation: string | null = null
    const foldColumn = (node: ReportFilterNode): { constant: boolean; leaf: ReportSelection | null } => {
      if (node.Kind === 3) {
        const selection = data.selections[node.SelectionIndex]!
        return { constant: !applies(selection.SelectedField.Type, col), leaf: selection }
      }
      const values = node.Children.map(foldColumn)
      const any = values.some(item => item.constant), all = values.every(item => item.constant)
      if (node.Kind === 2 && any && !all && !violation) {
        const leaf = values.find(item => item.constant)?.leaf
        const fieldName = leaf?.SelectedField?.Name || String(leaf?.SelectedField?.Type ?? '')
        violation = `Умову «${fieldName}» не можна поєднати через «АБО» з умовами для колонки «${captions[col]}».`
      }
      const constant = node.Kind === 2 ? any : all
      return { constant, leaf: values.find(item => item.constant === constant)?.leaf ?? values[0]?.leaf ?? null }
    }
    foldColumn(root)
    if (violation) return violation
  }
  return null
}

/** Keeps native identities exact; no catalogue or Source request is made here. */
export function currentVparivanieConfigurationError(data: ReportRequestBody, dataset?: ReportDataset, purpose: 'current' | 'workspace' = 'current'): string | null {
  data = withCurrentVparivanieMovementScope(data)
  const scopeError = currentVparivanieScopeError(data, dataset)
  if (scopeError) return scopeError
  if (data.dataSource !== CURRENT_VPARIVANIE_SOURCE) return null
  const full = currentVparivanieFullScope(data)
  if (dataset && !isCurrentVparivanieDataset(dataset)) return 'Сервер не підтвердив поточну матрицю «Аналіз залишків і продажів».'
  if (!validDate(data.from) || !validDate(data.to) || data.from > data.to)
    return 'Оберіть коректний включний період продажів «Аналіз залишків і продажів».'
  if ((Date.parse(`${data.to}T00:00:00Z`) - Date.parse(`${data.from}T00:00:00Z`)) / 86400000 >= 366) {
    let originalScope = false
    if (purpose === 'workspace') {
      try { originalMatrixScope(data); originalScope = true } catch { /* Other saved current variants retain their ordinary bound. */ }
    }
    if (!originalScope) return 'Період продажів «Аналіз залишків і продажів» — не більше 366 днів. Зменште період.'
  }
  if (Object.entries(data).some(([key, value]) => forbidden.has(key.toLowerCase()) && value != null)) return invalid
  if (requestCurrentVparivanieAnalysis(data)) return currentVparivanieAnalysisLayoutError(data, dataset)
  const sorted = data.sorted
  if (!sorted || !Array.isArray(sorted.Row) || sorted.Row.map(item => item.type).join(',') !== '5'
    || !Array.isArray(sorted.Col) || sorted.Col.map(item => item.type).join(',') !== '74,75'
    || !Array.isArray(sorted.Measurements) || sorted.Measurements.map(item => item.Type).join(',') !== '83'
    || sorted.Measurements.some(item => item.IsChecked === false || (item.IsChecked != null && typeof item.IsChecked !== 'boolean')))
    return invalid
  const hasExpression = (Object.hasOwn(data, 'filterExpression') && data.filterExpression != null)
    || (Object.hasOwn(data, 'FilterExpression') && data.FilterExpression != null)
  if (!Array.isArray(data.selections) || data.selections.some(selection => !selection)) return invalid
  const activeSelections = hasExpression ? data.selections.filter(selection => selection.IsChecked !== false) : data.selections
  if ((hasExpression && data.selections.length > 16) || activeSelections.length < 1 || activeSelections.length > 5) return invalid
  const fields = new Set<number>()
  for (const selection of activeSelections) {
    const field = selection?.SelectedField?.Type
    if (field === 60 && dataset && !currentVparivanieManagerSupported(dataset))
      return 'Відбір за менеджером покупця поки недоступний: точний зв’язок із синхронізованими даними не підтверджено.'
    if (![1, 4, 75, 5, 21, 60].includes(field) || fields.has(field) || selection.IsChecked === false
      || (selection.IsChecked != null && typeof selection.IsChecked !== 'boolean') || !Array.isArray(selection.Values)) return invalid
    const condition = selection.FilterCondition?.Type
    const max = field === 1 ? (full ? 4096 : 128) : field === 21 ? 32 : 1
    if ((field === 4 ? condition !== 6 : field === 5 || field === 60 || field === 75 ? condition !== 0 : condition !== 0 && condition !== 2)
      || selection.Values.length < 1 || selection.Values.length > max
      || (condition === 0 && selection.Values.length !== 1)) return invalid
    const ids = selection.Values.map(item => field === 60 ? currentVparivanieManagerReference(item?.Data) : exactId(item?.Data))
    if (field === 60 && ids.includes(CURRENT_VPARIVANIE_UNASSIGNED_MANAGER) && dataset
      && (!record(dataset.currentVparivanie) || dataset.currentVparivanie.ManagerUnassignedFilterSupported !== true))
      return 'Сервер не підтвердив відбір покупців без основного менеджера.'
    if (ids.some(id => id === null) || new Set(ids).size !== ids.length
      || selection.Values.some(item => item.Value !== undefined && (!Number.isInteger(item.Value)
        || item.Value < -2147483648 || item.Value > 2147483647))
      || field === 60 && selection.Values.some(item => item.Value !== 0)) return invalid
    fields.add(field)
  }
  if (fields.has(4) && fields.has(75)) return 'Оберіть товарну групу або виробника — не обидва відбори разом.'
  if (!fields.has(1) && !fields.has(4) && !fields.has(75)) return invalid
  return currentVparivanieFilterExpressionError(data, dataset)
}
