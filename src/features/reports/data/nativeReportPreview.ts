import { readPhysicalQuantityExceptions, type PhysicalQuantityException } from '../../../shared/ui/product-movement-history/physicalQuantityExceptions'
import { readPhysicalCoverage, type PhysicalCoverage } from '../../../shared/ui/product-movement-history/physicalCoverage'
import { readConstructorPresentation, type ConstructorPresentation } from './constructorPresentation'
import { readResolvedPresentationCurrency, type ResolvedReportPresentationCurrency } from './reportPresentationCurrency'
import { isAnalysisRequest, readAnalysisMetadata, type CurrentVparivanieAnalysisMetadata, type CurrentVparivanieAnalysisRequest } from './currentVparivanieAnalysis'
import { isMovementSelection, readMovementCoverage, type CurrentVparivanieMovementCoverage, type CurrentVparivanieMovementSelection } from './currentVparivanieMovements'
import { readNumberPresentation, readValueSemantics, type ReportNumberPresentation, type ReportValueSemantics } from './reportNumberPresentation'
import { readWorkbookPreview, type WorkbookPreview } from './workbookPreview'
import { readSettlementCounterpartyAttributes, type SettlementCounterpartyAttributes } from './settlementSourceAttributes'
import { CURRENT_VPARIVANIE_PRODUCT_FIELDS, CURRENT_VPARIVANIE_FULL_NOTE } from './currentVparivanie'
import { validateCurrentVparivanieColumns } from './currentVparivanieColumns'
import { validateFinancialProductTimePreview } from './currentFinancialProductTimePreview'
import { validateFinancialDocumentPreview } from './currentFinancialDocumentPreview'
import { LEGACY_PREVIEW_COLUMNS, MAXIMUM_PREVIEW_PAGE_COLUMNS, MAXIMUM_RESULT_COLUMNS } from './reportWideColumns'

export type ReportQuantityPart = { Unit: string | null; Amount: string }
export type NativeReportPreviewScalar = { Kind: string; Value: string | null; Provenance: string; QuantityParts?: ReportQuantityPart[] }
export type CurrentVparivanieProduct = { RowSourceIndex: number } & Record<typeof CURRENT_VPARIVANIE_PRODUCT_FIELDS[number], string | null>
type CurrentVparivanieProducts = { Version: 1 | 2; ResultSha256: string; Rows: CurrentVparivanieProduct[] }
export type NativeReportPreviewAxis = { Ordinal: number; SourceIndex: number; Values: { Caption: string; Identity?: NativeReportPreviewScalar; Article?: string }[] }
export type NativeReportPreviewCell = { RowSourceIndex: number; ColumnSourceIndex: number; Value: NativeReportPreviewScalar }
type NativeReportPreviewGroupTotal = { Level: number; RowSourceIndex: number; RowCount: number; Values: NativeReportPreviewCell[] }
type NativeReportPreviewTotals = { State: 'materialized'; Values: NativeReportPreviewCell[]; Groups: NativeReportPreviewGroupTotal[] }
export type NativeReportPreviewFilter = { Field: string; Condition: string; Values: string[]; IgnoredReason: string | null }
export type NativeReportPreviewRequest = {
  presentationCurrency?: ResolvedReportPresentationCurrency
  DataSource: string
  currentVparivanieAnalysis?: CurrentVparivanieAnalysisRequest
  CurrentVparivanieMovements?: CurrentVparivanieMovementSelection
  ProfitReadMode?: 0 | 1
  SettlementReadMode?: 0 | 1
  CashReadMode?: 0 | 1
  IsCurrentSnapshot: boolean
  ObservationStartedAtUtc: string | null
  ObservationCompletedAtUtc: string | null
  HasPeriod: boolean
  PeriodFrom: string | null
  PeriodTo: string | null
  ComparisonPeriodFrom: string | null
  ComparisonPeriodTo: string | null
  RowGroupings: string[] | null
  ColumnGroupings: string[] | null
  Measures: string[] | null
  Filters: NativeReportPreviewFilter[] | null
  IgnoredFilters: NativeReportPreviewFilter[] | null
  Notes: string[] | null
  Warnings?: string[] | null
}
type NativeReportPreviewColumnWindow = { ColumnOffset: number; ColumnLimit: number; TotalColumns: number; ReturnedColumns: number; HasMoreColumns: boolean }
type NativeReportPreviewPage = { Offset: number; Limit: number; TotalVisibleRows: number; ReturnedRows: number; HasMore: boolean }
  & Partial<NativeReportPreviewColumnWindow>
export type NativeReportPreview = {
  PhysicalCoverage?: PhysicalCoverage[]
  PhysicalQuantityExceptions?: PhysicalQuantityException[]
  constructorPresentation?: ConstructorPresentation
  numberPresentation?: ReportNumberPresentation
  valueSemantics?: Array<{ columnSourceIndex: number; measureType: number | null; semantics: ReportValueSemantics }>
  ResultSession?: { ResultId: string; RequestSha256: string; ResultSha256: string; ExpiresAtUtc: string }
  Version: number
  ResultSha256: string
  RequestSha256?: string
  PresentationOnly: boolean
  Request: NativeReportPreviewRequest | null
  Page: NativeReportPreviewPage
  RowSchema: { Caption: string; ArticleCaption?: string }[]
  ColumnSchema: { Caption: string; Identity?: string; KeyKind?: string }[]
  Rows: NativeReportPreviewAxis[]
  Columns: NativeReportPreviewAxis[]
  Cells: NativeReportPreviewCell[]
  currentVparivanieAnalysis?: CurrentVparivanieAnalysisMetadata
  CurrentVparivanieProducts?: CurrentVparivanieProducts
  CurrentVparivanieMovements?: CurrentVparivanieMovementCoverage
  Totals?: NativeReportPreviewTotals
  SettlementCounterpartyAttributes?: SettlementCounterpartyAttributes
  WorkbookPresentation?: WorkbookPreview
}

const constructorPreviewSources: ReadonlySet<unknown> = new Set(['NativeSalesNet', 'NativeCustomerGroupComparison', 'NativePurchases', 'NativeStockPeriod', 'NativePriceComparison'])

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const boundedInteger = (value: unknown, max: number): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= max
const validQuantityParts = (parts: unknown) => Array.isArray(parts) && parts.length > 0
  && parts.every(part => record(part) && (part.Unit === null || typeof part.Unit === 'string' && part.Unit.trim() !== '')
    && typeof part.Amount === 'string' && /^-?\d{1,29}(?:\.\d{1,28})?$/.test(part.Amount))
  && new Set(parts.map(part => part.Unit)).size === parts.length
const scalar = (value: unknown): value is NativeReportPreviewScalar => record(value)
  && typeof value.Kind === 'string' && typeof value.Provenance === 'string'
  && (value.Value === null || typeof value.Value === 'string')
  && (value.QuantityParts == null || validQuantityParts(value.QuantityParts))

// Match NativeReportInlineProjector: one combined list budget, including
// filter entries and their values, and strict UTF-8 bytes for each string.
const maximumRequestItems = 4096
const maximumStringBytes = 65536
const utf8 = new TextEncoder()
function attributionText(value: unknown): string {
  if (typeof value !== 'string' || value.length > maximumStringBytes)
    throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++index)
      if (!(next >= 0xdc00 && next <= 0xdfff))
        throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
    }
  }
  if (utf8.encode(value).length > maximumStringBytes)
    throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
  return value
}

function readMode(value: Record<string, unknown>, name: string, error: string): 0 | 1 | undefined {
  const keys = Object.keys(value).filter(key => key.toLowerCase() === name.toLowerCase())
  const mode = keys.length ? value[keys[0]] : undefined
  if (keys.length > 1 || keys.some(key => key !== name && key !== name[0].toLowerCase() + name.slice(1))
    || mode != null && mode !== 0 && mode !== 1)
    throw new Error(error)
  return mode == null ? undefined : mode
}

function normalizeRequest(value: unknown): NativeReportPreviewRequest | null {
  if (value === undefined || value === null) return null
  if (!record(value) || typeof value.IsCurrentSnapshot !== 'boolean' || typeof value.HasPeriod !== 'boolean')
    throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
  if (value.CurrentVparivanieMovements != null && !isMovementSelection(value.CurrentVparivanieMovements))
    throw new Error('Сервер повернув некоректний вибір показників руху товару.')
  if (value.currentVparivanieAnalysis != null && !isAnalysisRequest(value.currentVparivanieAnalysis)) throw new Error('Непідтримуваний режим групування результату.')
  const currency = readResolvedPresentationCurrency(value.presentationCurrency)
  if (value.presentationCurrency != null && !currency) throw new Error('Сервер повернув некоректну валюту звіту.')
  const mode = readMode(value, 'ProfitReadMode', 'Сервер повернув некоректне джерело розрахунку прибутку.')
  const settlementMode = readMode(value, 'SettlementReadMode', 'Сервер повернув некоректне джерело розрахунку взаєморозрахунків.')
  const cashMode = readMode(value, 'CashReadMode', 'Сервер повернув некоректне джерело розрахунку коштів.')
  let items = 0
  const consume = (count: number) => {
    if (count > maximumRequestItems - items)
      throw new Error('Сервер перевищив межі опису розрахунку звіту.')
    items += count
  }
  const nullableText = (text: unknown) => text == null ? null : attributionText(text)
  const strings = (list: unknown): string[] | null => {
    if (list == null) return null
    if (!Array.isArray(list)) throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
    consume(list.length)
    return list.map(attributionText)
  }
  const filters = (list: unknown): NativeReportPreviewFilter[] | null => {
    if (list == null) return null
    if (!Array.isArray(list)) throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
    consume(list.length)
    return list.map(filter => {
      if (!record(filter) || !Array.isArray(filter.Values))
        throw new Error('Сервер повернув некоректний опис розрахунку звіту.')
      return { Field: attributionText(filter.Field), Condition: attributionText(filter.Condition),
        Values: strings(filter.Values)!, IgnoredReason: nullableText(filter.IgnoredReason) }
    })
  }
  return {
    ...(value.currentVparivanieAnalysis != null ? { currentVparivanieAnalysis: { version: 1 as const } } : {}),
    ...(value.CurrentVparivanieMovements != null ? { CurrentVparivanieMovements: value.CurrentVparivanieMovements as CurrentVparivanieMovementSelection } : {}),
    ...(currency ? { presentationCurrency: currency } : {}),
    ...(mode != null ? { ProfitReadMode: mode } : {}),
    ...(settlementMode != null ? { SettlementReadMode: settlementMode } : {}),
    ...(cashMode != null ? { CashReadMode: cashMode } : {}),
    DataSource: attributionText(value.DataSource), IsCurrentSnapshot: value.IsCurrentSnapshot,
    ObservationStartedAtUtc: nullableText(value.ObservationStartedAtUtc),
    ObservationCompletedAtUtc: nullableText(value.ObservationCompletedAtUtc), HasPeriod: value.HasPeriod,
    // These are server display strings (for example dd.MM.yyyy), not ISO dates.
    PeriodFrom: nullableText(value.PeriodFrom), PeriodTo: nullableText(value.PeriodTo),
    ComparisonPeriodFrom: nullableText(value.ComparisonPeriodFrom), ComparisonPeriodTo: nullableText(value.ComparisonPeriodTo),
    RowGroupings: strings(value.RowGroupings), ColumnGroupings: strings(value.ColumnGroupings),
    Measures: strings(value.Measures), Filters: filters(value.Filters), IgnoredFilters: filters(value.IgnoredFilters),
    Notes: strings(value.Notes),
    ...(Array.isArray(value.Warnings) && value.Warnings.length ? { Warnings: strings(value.Warnings) } : {}),
  }
}

export function normalizeNativeReportPreview(response: unknown, fullCurrentVparivanie = false): NativeReportPreview {
  const preview = record(response) ? response.Preview : undefined
  if (!record(preview) || preview.Version !== 1 || preview.PresentationOnly !== true
    || typeof preview.ResultSha256 !== 'string' || !/^[a-f\d]{64}$/i.test(preview.ResultSha256)
    || !record(preview.Page) || !boundedInteger(preview.Page.Offset, 500000)
    || !boundedInteger(preview.Page.Limit, 50) || preview.Page.Limit === 0
    || !boundedInteger(preview.Page.TotalVisibleRows, 500000)
    || !boundedInteger(preview.Page.ReturnedRows, 50)
    || typeof preview.Page.HasMore !== 'boolean'
    || !Array.isArray(preview.RowSchema) || preview.RowSchema.length > 64
    || !preview.RowSchema.every(item => record(item) && typeof item.Caption === 'string'
      && (item.ArticleCaption === undefined || typeof item.ArticleCaption === 'string'))
    || !Array.isArray(preview.ColumnSchema) || preview.ColumnSchema.length > 66
    || !preview.ColumnSchema.every(item => record(item) && typeof item.Caption === 'string')
    || !Array.isArray(preview.Rows) || preview.Rows.length > 50
    || !Array.isArray(preview.Columns) || preview.Columns.length > MAXIMUM_PREVIEW_PAGE_COLUMNS
    || !Array.isArray(preview.Cells) || preview.Cells.length > 12800)
    throw new Error('Сервер повернув некоректний попередній перегляд звіту.')
  const columnWindow = readColumnWindow(preview.Page, preview.Columns.length)
  const columnBound = columnWindow ? MAXIMUM_RESULT_COLUMNS : LEGACY_PREVIEW_COLUMNS

  if (preview.constructorPresentation != null && (!readConstructorPresentation(preview.constructorPresentation) || !record(preview.Request) || !constructorPreviewSources.has(preview.Request.DataSource))) throw new Error('Непідтримуване оформлення результату.')
  if (preview.numberPresentation != null && !readNumberPresentation(preview.numberPresentation)) throw new Error('Непідтримуваний формат чисел результату.')
  if (preview.valueSemantics !== undefined && (!Array.isArray(preview.valueSemantics) || preview.valueSemantics.some(item => !record(item) || !Number.isInteger(item.columnSourceIndex) || !readValueSemantics(item.semantics)
    || columnWindow && !((item.columnSourceIndex as number) >= columnWindow.ColumnOffset && (item.columnSourceIndex as number) < columnWindow.ColumnOffset + columnWindow.ReturnedColumns)))) throw new Error('Некоректні одиниці показників результату.')
  if (preview.numberPresentation != null && (!Array.isArray(preview.valueSemantics) || preview.Columns.some(column => !record(column) || !(preview.valueSemantics as Array<Record<string, unknown>>).some(item => item.columnSourceIndex === column.SourceIndex)))) throw new Error('Сервер не передав одиниці всіх показників.')
  const axis = (item: unknown, max: number): item is NativeReportPreviewAxis => record(item)
    && boundedInteger(item.Ordinal, max) && boundedInteger(item.SourceIndex, 500000)
    && Array.isArray(item.Values) && item.Values.length <= 66
    && item.Values.every(value => record(value) && typeof value.Caption === 'string'
      && (value.Article === undefined || typeof value.Article === 'string'))
  const page = preview.Page as NativeReportPreview['Page']
  if (!preview.Rows.every(item => axis(item, 500000)) || !preview.Columns.every(item => axis(item, columnBound))
    || page.ReturnedRows !== preview.Rows.length
    || preview.Rows.some((row, index) => row.Ordinal !== page.Offset + index)
    || preview.Columns.some((column, index) => columnWindow
      ? column.Ordinal !== columnWindow.ColumnOffset + index || column.SourceIndex !== column.Ordinal
      : column.Ordinal !== index))
    throw new Error('Сервер повернув некоректні осі попереднього перегляду.')

  const rowIds = new Set(preview.Rows.map(row => row.SourceIndex))
  const columnIds = new Set(preview.Columns.map(column => column.SourceIndex))
  const coordinates = new Set<string>()
  for (const cell of preview.Cells) {
    if (!record(cell) || !boundedInteger(cell.RowSourceIndex, 500000) || !boundedInteger(cell.ColumnSourceIndex, columnBound)
      || !rowIds.has(cell.RowSourceIndex) || !columnIds.has(cell.ColumnSourceIndex) || !scalar(cell.Value))
      throw new Error('Сервер повернув некоректні клітинки попереднього перегляду.')
    const coordinate = `${cell.RowSourceIndex}:${cell.ColumnSourceIndex}`
    if (coordinates.has(coordinate)) throw new Error('Сервер повернув повторні клітинки попереднього перегляду.')
    coordinates.add(coordinate)
  }
  const request = normalizeRequest(preview.Request)
  validateFinancialProductTimePreview({ ...preview, Request: request } as NativeReportPreview)
  validateFinancialDocumentPreview({ ...preview, Request: request } as NativeReportPreview)
  const attributes = readSettlementCounterpartyAttributes(preview.SettlementCounterpartyAttributes,
    preview.ResultSha256 as string, (preview.Rows as NativeReportPreviewAxis[]).map(row => row.SourceIndex))
  if (attributes && (request?.DataSource !== 'NativeSettlementPeriod'
    || (preview.RowSchema as { Identity?: string }[]).at(-1)?.Identity !== 'SettlementCounterparty'))
    throw new Error('Реквізити покупця не відповідають набору взаєморозрахунків.')
  const workbookAliases = Object.keys(preview).filter(key => key.toLowerCase() === 'workbookpresentation')
  if (workbookAliases.length > 1 || workbookAliases.some(key => key !== 'workbookPresentation'))
    throw new Error('Сервер повернув неоднозначні додаткові поля форми.')
  const workbook = readWorkbookPreview(preview.workbookPresentation, { ...preview, Request: request, SettlementCounterpartyAttributes: attributes } as NativeReportPreview)
  const analysis = readAnalysisMetadata(preview.currentVparivanieAnalysis, { ...preview, Request: request } as NativeReportPreview)
  if (!!analysis !== !!request?.currentVparivanieAnalysis || analysis && (request?.DataSource !== 'NativeCurrentVparivanie' || preview.CurrentVparivanieProducts != null))
    throw new Error('Сервер повернув іншу форму аналізу залишків і продажів.')
  const productDisplay = analysis ? undefined : normalizeCurrentVparivanieProducts(preview, request, fullCurrentVparivanie)
  const totals = normalizeTotals(preview.Totals, preview.Rows as NativeReportPreviewAxis[], columnIds, preview.RowSchema.length, columnBound)
  const movements = analysis ? undefined : readMovementCoverage({ ...preview, Request: request } as NativeReportPreview)
  return { ...preview, PhysicalQuantityExceptions: readPhysicalQuantityExceptions(preview.PhysicalQuantityExceptions), ...(preview.PhysicalCoverage != null ? { PhysicalCoverage: readPhysicalCoverage(preview.PhysicalCoverage) } : {}), Request: request, Totals: totals, ...(analysis ? { currentVparivanieAnalysis: analysis } : {}), ...(movements ? { CurrentVparivanieMovements: movements } : {}), ...(workbook ? { WorkbookPresentation: workbook } : {}), ...(productDisplay ? { CurrentVparivanieProducts: productDisplay } : {}), ...(attributes ? { SettlementCounterpartyAttributes: attributes } : {}) } as NativeReportPreview
}

function readColumnWindow(page: Record<string, unknown>, returned: number): NativeReportPreviewColumnWindow | null {
  const fields = ['ColumnOffset', 'ColumnLimit', 'TotalColumns', 'ReturnedColumns', 'HasMoreColumns'] as const
  const present = fields.filter(field => page[field] !== undefined)
  if (present.length === 0) return null
  const fail = () => { throw new Error('Сервер повернув некоректне вікно колонок попереднього перегляду.') }
  if (present.length !== fields.length) return fail()
  const { ColumnOffset: offset, ColumnLimit: limit, TotalColumns: total, ReturnedColumns: count, HasMoreColumns: more } = page
  if (!boundedInteger(total, MAXIMUM_RESULT_COLUMNS) || !boundedInteger(offset, total) || !boundedInteger(limit, MAXIMUM_PREVIEW_PAGE_COLUMNS)
    || limit === 0 && total !== 0 || !boundedInteger(count, limit) || count !== returned || typeof more !== 'boolean'
    || offset + count > total || offset === total && total !== 0 || more !== offset + count < total || more && count === 0)
    return fail()
  return { ColumnOffset: offset, ColumnLimit: limit, TotalColumns: total, ReturnedColumns: count, HasMoreColumns: more }
}

export function previewColumnWindow(preview: NativeReportPreview): NativeReportPreviewColumnWindow | null {
  const page = preview.Page
  return page.ColumnOffset === undefined || page.ColumnLimit === undefined || page.TotalColumns === undefined
    || page.ReturnedColumns === undefined || page.HasMoreColumns === undefined ? null
    : { ColumnOffset: page.ColumnOffset, ColumnLimit: page.ColumnLimit, TotalColumns: page.TotalColumns,
      ReturnedColumns: page.ReturnedColumns, HasMoreColumns: page.HasMoreColumns }
}

export const isPartialColumnWindow = (columns: NativeReportPreviewColumnWindow | null): boolean =>
  !!columns && (columns.ColumnOffset > 0 || columns.HasMoreColumns)

function normalizeTotals(value: unknown, rows: NativeReportPreviewAxis[], columnIds: ReadonlySet<number>,
  levels: number, columnBound: number): NativeReportPreviewTotals | undefined {
  if (!record(value) || value.State !== 'materialized') return undefined
  const fail = () => { throw new Error('Сервер повернув некоректні підсумки попереднього перегляду.') }
  const rowIds = new Set(rows.map(row => row.SourceIndex))
  const cells = (list: unknown, row: number): NativeReportPreviewCell[] => {
    if (!Array.isArray(list) || list.length > MAXIMUM_PREVIEW_PAGE_COLUMNS) return fail()
    const seen = new Set<number>()
    return list.map(cell => {
      if (!record(cell) || cell.RowSourceIndex !== row || !boundedInteger(cell.ColumnSourceIndex, columnBound)
        || !columnIds.has(cell.ColumnSourceIndex) || seen.has(cell.ColumnSourceIndex) || !scalar(cell.Value)) return fail()
      seen.add(cell.ColumnSourceIndex)
      return { RowSourceIndex: row, ColumnSourceIndex: cell.ColumnSourceIndex, Value: cell.Value }
    })
  }
  const groups = value.Groups ?? []
  if (!Array.isArray(groups) || groups.length > 50 * Math.max(levels, 1)) return fail()
  const seenGroups = new Set<string>()
  return { State: 'materialized', Values: cells(value.Values, -1), Groups: groups.map(group => {
    if (!record(group) || !boundedInteger(group.Level, Math.max(levels - 2, 0)) || !boundedInteger(group.RowSourceIndex, 500000)
      || !rowIds.has(group.RowSourceIndex) || !boundedInteger(group.RowCount, 500000) || group.RowCount === 0
      || seenGroups.has(`${group.Level}:${group.RowSourceIndex}`)) return fail()
    seenGroups.add(`${group.Level}:${group.RowSourceIndex}`)
    return { Level: group.Level, RowSourceIndex: group.RowSourceIndex, RowCount: group.RowCount, Values: cells(group.Values, group.RowSourceIndex) }
  }) }
}

const ONE_C_BLANK_ZERO_SOURCES = new Set(['NativeDayOrganizationGrossProfit', 'NativeSupplierGrossProfit', 'NativeCurrentVparivanie',
  'NativeCashPeriod', 'NativeSettlementPeriod', 'NativeSalesByResponsibles', 'NativeCustomerGroupComparison', 'NativeStockPeriod'])
const NEGATIVE_RED_SOURCES = new Set(['NativeSalesByResponsibles'])
export const previewNegativeRed = (dataSource: string | undefined): boolean => !!dataSource && NEGATIVE_RED_SOURCES.has(dataSource)

export function isNegativePreviewScalar(value: NativeReportPreviewScalar | undefined): boolean {
  return !!value && value.Value != null && ['decimal', 'signedInteger', 'float32', 'float64'].includes(value.Kind)
    && value.Value.trim().startsWith('-') && Number(value.Value) < 0
}
export const previewBlanksZero = (dataSource: string | undefined): boolean => !!dataSource && ONE_C_BLANK_ZERO_SOURCES.has(dataSource)

export function isZeroPreviewScalar(value: NativeReportPreviewScalar | undefined): boolean {
  if (!value || value.Value == null || !['decimal', 'signedInteger', 'unsignedInteger', 'float32', 'float64'].includes(value.Kind)) return false
  return Number(value.Value) === 0 && value.Value.trim() !== ''
}

function normalizeCurrentVparivanieProducts(preview: Record<string, unknown>, request: NativeReportPreviewRequest | null, full: boolean): CurrentVparivanieProducts | undefined {
  const value = preview.CurrentVparivanieProducts
  const current = request?.DataSource === 'NativeCurrentVparivanie'
  if (!current && value === undefined && !full) return undefined
  const fail = () => { throw new Error('Сервер повернув непідтверджені атрибути товарів матриці «Аналіз залишків і продажів».') }
  if (!current || !request.HasPeriod || request.IsCurrentSnapshot || !request.PeriodFrom || !request.PeriodTo
    || request.RowGroupings?.length !== 1 || request.ColumnGroupings?.length !== 2
    || request.Measures?.join(',') !== 'Результат'
    || !record(preview.Page) || !boundedInteger(preview.Page.TotalVisibleRows, full ? 500000 : 128)
    || !Array.isArray(preview.RowSchema) || preview.RowSchema.length !== 1 || preview.RowSchema[0]?.Identity !== 'Product'
    || !Array.isArray(preview.ColumnSchema) || preview.ColumnSchema.slice(0, 2).map(item => item.Identity).join(',') !== 'CurrentVparivanieGroup,CurrentVparivanieCounterparty'
    || !Array.isArray(preview.Columns) || new Set(preview.Columns.map(column => column.SourceIndex)).size !== preview.Columns.length
    || !record(value) || value.Version !== (full ? 2 : 1) || value.ResultSha256 !== preview.ResultSha256
    || !Array.isArray(value.Rows) || !Array.isArray(preview.Rows) || value.Rows.length !== preview.Rows.length) return fail()
  if (full && !request.Notes?.includes(CURRENT_VPARIVANIE_FULL_NOTE)) return fail()
  if (full && Number(preview.Page.TotalVisibleRows) * (7 + preview.Columns.length) > 1000000) return fail()
  validateCurrentVparivanieColumns(preview.ColumnSchema as NativeReportPreview['ColumnSchema'], preview.Columns as NativeReportPreviewAxis[])
  const rowIds = new Set((preview.Rows as NativeReportPreviewAxis[]).map(row => row.SourceIndex))
  const seen = new Set<number>()
  if (rowIds.size !== preview.Rows.length) return fail()
  const rows: CurrentVparivanieProduct[] = value.Rows.map(row => {
    if (!record(row) || !boundedInteger(row.RowSourceIndex, 500000) || !rowIds.has(row.RowSourceIndex) || seen.has(row.RowSourceIndex)
      || Object.keys(row).sort().join(',') !== ['RowSourceIndex', ...CURRENT_VPARIVANIE_PRODUCT_FIELDS].sort().join(',')) return fail()
    seen.add(row.RowSourceIndex)
    const display = Object.fromEntries(CURRENT_VPARIVANIE_PRODUCT_FIELDS.map(key => [key, row[key] === null ? null : attributionText(row[key])]))
    return { RowSourceIndex: row.RowSourceIndex, ...display } as CurrentVparivanieProduct
  })
  return { Version: full ? 2 : 1, ResultSha256: value.ResultSha256 as string, Rows: rows }
}

export function previewScalarText(value: NativeReportPreviewScalar | undefined): string {
  if (value === undefined) return '—'
  if (value.Kind === 'null') return '∅'
  return value.Value ?? '∅'
}

export function previewNumberText(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value)
  if (!match) return value
  return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0')}${match[3] ? `,${match[3]}` : ''}`
}

export function previewAmountText(value: string): string {
  const match = /^(-?\d+)(?:\.(\d*))?$/.exec(value)
  if (!match) return previewNumberText(value)
  const fraction = (match[2] ?? '').padEnd(2, '0')
  return previewNumberText(`${match[1]}.${fraction}`)
}

function previewCaptionName(caption: string): string {
  return caption.replace(/\s+\[(?:id=)?-?\d+\](?=,\s|$)/gi, '').replace(/\s+/g, ' ').trim()
}

const sharedAppearances = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>()

function appearances(sharedNames: ReadonlySet<string>): ReadonlySet<string> {
  let folded = sharedAppearances.get(sharedNames)
  if (!folded) {
    folded = new Set([...sharedNames].map(name => name.toLocaleUpperCase('uk')))
    sharedAppearances.set(sharedNames, folded)
  }
  return folded
}

export function previewCaptionText(caption: string, sharedNames?: ReadonlySet<string>): string {
  const name = previewCaptionName(caption)
  return sharedNames && appearances(sharedNames).has(name.toLocaleUpperCase('uk')) ? caption.replace(/\s+/g, ' ').trim() : name
}

export function previewSharedNames(captions: readonly string[]): ReadonlySet<string> {
  const byName = new Map<string, { name: string, all: Set<string> }>()
  for (const caption of captions) {
    const name = previewCaptionName(caption)
    const key = name.toLocaleUpperCase('uk')
    const entry = byName.get(key) ?? { name, all: new Set<string>() }
    entry.all.add(caption.replace(/\s+/g, ' ').trim())
    byName.set(key, entry)
  }
  return new Set([...byName.values()].filter(entry => entry.all.size > 1).map(entry => entry.name))
}

export function previewCellText(value: NativeReportPreviewScalar | undefined): string {
  const text = previewScalarText(value)
  return value?.Value != null && (value.Kind === 'decimal' || value.Kind === 'signedInteger') ? previewNumberText(text) : text
}
