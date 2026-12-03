import { apiRequest } from '../../api/apiClient'
import { formatLocalDate } from '../../date/dateTime'
import { requireExportDocument, type ExportDocument } from '../../documents/exportDocument'
import type { DataTableDefaultLayout } from '../data-table/types'
import type { HistoricalSourceMovement } from './historicalSourceAnchors'
import {
  parseInformationalMovementPage,
  type InformationalMovement,
  type InformationalMovementQueue,
} from './informationalMovements'
import { physicalMovementResponse, type PhysicalCoverage } from './physicalCoverage'
import type { PhysicalQuantityException } from './physicalQuantityExceptions'
import type { ProductSourceHistoryRow } from './productSourceHistory'

export type MovementHistoryProduct = {
  Name?: string
  NameUA?: string
  NetUid?: string
  VendorCode?: string
}

export type ProductMovementHistoryTab =
  | 'movement'
  | 'income'
  | 'outcome'
  | 'historical-source'
  | 'informational'

type EntityFields = {
  Created?: Date | string
  Deleted?: boolean
  Id?: number
  NetUid?: string
  Updated?: Date | string
}

export type ProductMovement = Omit<EntityFields, 'Id' | 'NetUid'> &
  ProductSourceHistoryRow & {
    DocumentState?: string | null
    InformationalQty?: number | null
    AccountingPrice?: number
    ClientName?: string
    Comment?: string
    Discount?: number
    DocumentFromDate?: Date | string
    DocumentNumber?: string | number
    DocumentType?: string
    FromDate?: Date | string
    IncomeDocumentFromDate?: Date | string
    IncomeDocumentNumber?: string | number
    IncomeQty?: number | null
    IsEdited?: boolean
    MovementType?: string
    OrganizationName?: string
    OutcomeQty?: number | null
    Price?: number
    Responsible?: string
    SalePrice?: number | null
    StorageName?: string
    UserName?: string
  }

export type ProductIncomeMovement = Omit<EntityFields, 'Id' | 'NetUid'> &
  ProductSourceHistoryRow & {
    AccountingEurUnitPrice?: number
    AccountingGrossPrice?: number
    Currency?: string
    CustomsDeclarationDate?: Date | string
    ExchangeRate?: number
    FromInvoiceDate?: Date | string
    FromInvoiceNumber?: string | number
    GrossPrice?: number
    ImportedForAmg?: boolean | null
    ImportedSourceMetadataResolved?: boolean | null
    IncomeInvoiceDate?: Date | string
    IncomeInvoiceNumber?: string | number
    IncomeQty?: number | null
    IncomeToStorageDate?: Date | string
    IncomeToStorageNumber?: string | number
    IsHide?: boolean
    ManagementEurUnitPrice?: number
    NetPrice?: number
    OrganizationName?: string
    PriceDifference?: number
    RemainingQty?: number
    ReturnPrice?: number
    SourceDocumentId?: string | null
    SourceDocumentType?: number | null
    StorageName?: string
    SupplierName?: string
    TotalNetPrice?: number
    UnitPriceLocal?: number
    Weight?: number
  }

export type ProductOutcomeMovement = Omit<EntityFields, 'Id' | 'NetUid'> &
  ProductSourceHistoryRow & {
    DocumentState?: string | null
    InformationalQty?: number | null
    ClientName?: string
    DocumentNumber?: string | number
    DocumentTypeName?: string
    FromDate?: Date | string
    HasUpdateDataCarrier?: boolean
    OrganizationName?: string
    Price?: number
    Qty?: number | null
    ResponsibleName?: string
    StorageName?: string
  }

export type ProductStorageLocationHistory = EntityFields & {
  AdditionType?: number
  Placement?: string
  Product?: MovementHistoryProduct | null
  Qty?: number
  Storage?: {
    Name?: string
  } | null
  StorageLocationType?: number
  TotalRowsQty?: number
  User?: {
    FirstName?: string
    LastName?: string
  } | null
}

export type ProductMovementExportDocument = ExportDocument

export type ProductMovementExportState = {
  document: ProductMovementExportDocument
  key: string
}

export type ProductMovementParams = {
  from: string
  movementType: number
  productNetId: string
  to: string
  types: number[]
}

export type ProductIncomeOutcomeMovementParams = {
  from: string
  productNetId: string
  to: string
}

export type InformationalMovementParams = {
  from: string
  limit: number
  offset: number
  productNetId?: string
  queue: InformationalMovementQueue
  to: string
}

export type ProductStorageLocationHistoryParams = {
  from: string
  limit: number
  offset: number
  productNetId: string
  to: string
}

export type StorageLocationDrawerState = {
  dateFrom: string
  dateTo: string
  error: string | null
  isLoading: boolean
  loadedProductNetUid: string
  page: number
  pageSize: number
  rows: ProductStorageLocationHistory[]
}

export type StorageLocationDrawerAction =
  | { type: 'load-failed'; error: string; productNetUid: string }
  | { type: 'load-started' }
  | { type: 'load-succeeded'; productNetUid: string; rows: ProductStorageLocationHistory[] }
  | { type: 'next-page' }
  | { type: 'previous-page' }
  | { type: 'set-date-from'; value: string }
  | { type: 'set-date-to'; value: string }
  | { type: 'set-page-size'; value: number }

export type ProductMovementFilterState = {
  dateFrom: string
  dateTo: string
  movementType: string
  selectedTypes: number[]
}

export type ProductMovementFilterAction =
  | { type: 'set-date-range'; from: string; to: string }
  | { type: 'set-selected-types'; value: number[] }
  | { type: 'set-date-from'; value: string }
  | { type: 'set-date-to'; value: string }
  | { type: 'set-movement-type'; value: string }

export type MovementDateState = {
  dateFrom: string
  dateTo: string
}

export type MovementDateAction = { type: 'set-date-range'; from: string; to: string }

export type MovementRowsState<TRow> = {
  physicalCoverage: PhysicalCoverage[]
  physicalExceptions: PhysicalQuantityException[]
  error: string | null
  isLoading: boolean
  rows: TRow[]
}

export type MovementRowsAction<TRow> =
  | { type: 'clear-error' }
  | { type: 'load-failed'; error: string }
  | { type: 'load-started' }
  | {
      type: 'load-succeeded'
      rows: TRow[]
      physicalCoverage?: PhysicalCoverage[]
      physicalExceptions?: PhysicalQuantityException[]
    }
  | { type: 'set-error'; error: string }

export type ProductMovementExportModalState = {
  documentState: ProductMovementExportState | null
  exportingKey: string | null
}

export type ProductMovementExportModalAction =
  | { type: 'close-document' }
  | { type: 'export-finished' }
  | { type: 'export-started'; key: string }
  | { type: 'export-succeeded'; document: ProductMovementExportDocument; key: string }

export const MOVEMENT_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['incomeDocumentNumber', 'documentType'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const INCOME_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['storageName', 'incomeToStorageNumber'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const OUTCOME_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['fromDate', 'documentTypeName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const STORAGE_LOCATION_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['created', 'product'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const movementItemTypes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
export const movementItemTypeOptions: Array<{ label: string; value: number }> = [
  { label: 'Реалізація', value: 0 },
  { label: 'Повернення', value: 1 },
  { label: 'Акт редагування накладної', value: 2 },
  { label: 'Прихід товару', value: 3 },
  { label: 'Прихід на Україну', value: 4 },
  { label: 'Акт списання', value: 5 },
  { label: 'Повернення постачальнику', value: 6 },
  { label: 'Переміщення товару', value: 7 },
  { label: 'ВМД', value: 8 },
  { label: 'Tax Free', value: 9 },
  { label: 'Рух кошика', value: 10 },
  { label: 'Оприбуткування', value: 11 },
  { label: 'Акт редагування накладної (склад)', value: 12 },
]
export const movementTypeOptions = [
  { label: 'Загальний рух', value: '0' },
  { label: 'Бухгалтерський рух', value: '1' },
  { label: 'Управлінський рух', value: '2' },
]
export const pageSizeOptions = ['20', '40', '60', '100']
export const INFORMATIONAL_PAGE_SIZE = 200

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function createStorageLocationDrawerState(): StorageLocationDrawerState {
  return {
    dateFrom: getTodayDate(),
    dateTo: getTodayDate(),
    error: null,
    isLoading: false,
    loadedProductNetUid: '',
    page: 1,
    pageSize: 20,
    rows: [],
  }
}

export function storageLocationDrawerReducer(
  state: StorageLocationDrawerState,
  action: StorageLocationDrawerAction,
): StorageLocationDrawerState {
  switch (action.type) {
    case 'load-failed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
        loadedProductNetUid: action.productNetUid,
        rows: [],
      }
    case 'load-started':
      return {
        ...state,
        error: null,
        isLoading: true,
        rows: [],
      }
    case 'load-succeeded':
      return {
        ...state,
        isLoading: false,
        loadedProductNetUid: action.productNetUid,
        rows: action.rows,
      }
    case 'next-page':
      return {
        ...state,
        page: state.page + 1,
      }
    case 'previous-page':
      return {
        ...state,
        page: Math.max(1, state.page - 1),
      }
    case 'set-date-from':
      return {
        ...state,
        dateFrom: action.value,
        page: 1,
      }
    case 'set-date-to':
      return {
        ...state,
        dateTo: action.value,
        page: 1,
      }
    case 'set-page-size':
      return {
        ...state,
        page: 1,
        pageSize: action.value,
      }
  }
}

export function createProductMovementFilterState(): ProductMovementFilterState {
  return {
    dateFrom: getDateYearsAgo(1),
    dateTo: getTodayDate(),
    movementType: '0',
    selectedTypes: movementItemTypes,
  }
}

export function productMovementFilterReducer(
  state: ProductMovementFilterState,
  action: ProductMovementFilterAction,
): ProductMovementFilterState {
  switch (action.type) {
    case 'set-date-range':
      return { ...state, dateFrom: action.from, dateTo: action.to }
    case 'set-selected-types':
      return {
        ...state,
        selectedTypes: action.value,
      }
    case 'set-date-from':
      return {
        ...state,
        dateFrom: action.value,
      }
    case 'set-date-to':
      return {
        ...state,
        dateTo: action.value,
      }
    case 'set-movement-type':
      return {
        ...state,
        movementType: action.value,
      }
  }
}

export function createMovementDateState(): MovementDateState {
  return {
    dateFrom: getTodayDate(),
    dateTo: getTodayDate(),
  }
}

export function movementDateReducer(
  state: MovementDateState,
  action: MovementDateAction,
): MovementDateState {
  return { ...state, dateFrom: action.from, dateTo: action.to }
}

export function createMovementRowsState<TRow>(): MovementRowsState<TRow> {
  return {
    error: null,
    isLoading: false,
    rows: [],
    physicalCoverage: [],
    physicalExceptions: [],
  }
}

export function movementRowsReducer<TRow>(
  state: MovementRowsState<TRow>,
  action: MovementRowsAction<TRow>,
): MovementRowsState<TRow> {
  switch (action.type) {
    case 'clear-error':
      return {
        ...state,
        error: null,
      }
    case 'load-failed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
        rows: [],
        physicalCoverage: [],
        physicalExceptions: [],
      }
    case 'load-started':
      return {
        ...state,
        error: null,
        isLoading: true,
        rows: [],
        physicalCoverage: [],
        physicalExceptions: [],
      }
    case 'load-succeeded':
      return {
        ...state,
        isLoading: false,
        rows: action.rows,
        physicalCoverage: action.physicalCoverage ?? [],
        physicalExceptions: action.physicalExceptions ?? [],
      }
    case 'set-error':
      return {
        ...state,
        error: action.error,
      }
  }
}

export function createProductMovementExportModalState(): ProductMovementExportModalState {
  return {
    documentState: null,
    exportingKey: null,
  }
}

export function productMovementExportModalReducer(
  state: ProductMovementExportModalState,
  action: ProductMovementExportModalAction,
): ProductMovementExportModalState {
  switch (action.type) {
    case 'close-document':
      return {
        ...state,
        documentState: null,
        exportingKey: null,
      }
    case 'export-finished':
      return {
        ...state,
        exportingKey: null,
      }
    case 'export-started':
      return {
        ...state,
        documentState: null,
        exportingKey: action.key,
      }
    case 'export-succeeded':
      return {
        ...state,
        documentState: {
          document: action.document,
          key: action.key,
        },
      }
  }
}

export async function getProductMovements(
  params: ProductMovementParams,
  requestPath: string,
): Promise<{
  rows: ProductMovement[]
  physicalCoverage: PhysicalCoverage[]
  physicalExceptions: PhysicalQuantityException[]
}> {
  const result = await apiRequest<unknown>(requestPath, {
    responseMode: 'envelope',
    query: {
      from: params.from,
      movementType: params.movementType,
      productNetId: params.productNetId,
      to: params.to,
      types: params.types,
    },
    errorMessages: {
      default: 'Не вдалося завантажити рух товару',
      network: 'Сервер руху товару недоступний',
    },
  })

  const response = physicalMovementResponse(result)
  return {
    rows: normalizeArray(response.body) as ProductMovement[],
    physicalCoverage: response.coverage,
    physicalExceptions: response.exceptions,
  }
}

export async function getHistoricalSourceMovements(
  params: ProductIncomeOutcomeMovementParams,
  requestPath = '/consignments/info/movement/historical-source/filtered',
): Promise<HistoricalSourceMovement[]> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося завантажити архівні партії 1С',
      network: 'Сервер архівних партій 1С недоступний',
    },
  })

  return normalizeArray(result) as HistoricalSourceMovement[]
}

export async function getInformationalMovements(
  params: InformationalMovementParams,
  requestPath = '/consignments/info/movement/informational/filtered',
): Promise<InformationalMovement[]> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      from: params.from,
      limit: params.limit,
      offset: params.offset,
      ...(params.productNetId ? { productNetId: params.productNetId } : {}),
      queue: params.queue,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося завантажити контроль складських даних',
      network: 'Сервер контролю складських даних недоступний',
    },
  })

  return parseInformationalMovementPage(result, params)
}

export async function getProductIncomeMovements(
  params: ProductIncomeOutcomeMovementParams,
  requestPath: string,
): Promise<{
  rows: ProductIncomeMovement[]
  physicalCoverage: PhysicalCoverage[]
  physicalExceptions: PhysicalQuantityException[]
}> {
  const result = await apiRequest<unknown>(requestPath, {
    responseMode: 'envelope',
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося завантажити прихід товару',
      network: 'Сервер приходу недоступний',
    },
  })

  const response = physicalMovementResponse(result)
  return {
    rows: normalizeArray(response.body) as ProductIncomeMovement[],
    physicalCoverage: response.coverage,
    physicalExceptions: response.exceptions,
  }
}

export async function getProductOutcomeMovements(
  params: ProductIncomeOutcomeMovementParams,
  requestPath: string,
): Promise<{
  rows: ProductOutcomeMovement[]
  physicalCoverage: PhysicalCoverage[]
  physicalExceptions: PhysicalQuantityException[]
}> {
  const result = await apiRequest<unknown>(requestPath, {
    responseMode: 'envelope',
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося завантажити вихід товару',
      network: 'Сервер виходу недоступний',
    },
  })

  const response = physicalMovementResponse(result)
  return {
    rows: normalizeArray(response.body) as ProductOutcomeMovement[],
    physicalCoverage: response.coverage,
    physicalExceptions: response.exceptions,
  }
}

export async function getProductStorageLocationHistory(
  params: ProductStorageLocationHistoryParams,
  requestPath: string,
): Promise<ProductStorageLocationHistory[]> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      ProductNetId: params.productNetId,
      from: params.from,
      limit: params.limit,
      offset: params.offset,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося завантажити історію місця зберігання',
      network: 'Сервер історії недоступний',
    },
  })

  return normalizeArray(result) as ProductStorageLocationHistory[]
}

export async function exportProductMovementsDocument(
  params: ProductMovementParams,
  requestPath: string,
): Promise<ProductMovementExportDocument> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      from: params.from,
      movementType: params.movementType,
      productNetId: params.productNetId,
      to: params.to,
      types: params.types,
    },
    errorMessages: {
      default: 'Не вдалося сформувати документ руху товару',
      network: 'Сервер експорту руху товару недоступний',
    },
  })

  return requireExportDocument(result, 'Документ руху товару недоступний для завантаження')
}

export async function exportProductIncomeMovementsDocument(
  params: ProductIncomeOutcomeMovementParams,
  requestPath: string,
): Promise<ProductMovementExportDocument> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося сформувати документ приходу',
      network: 'Сервер експорту приходу недоступний',
    },
  })

  return requireExportDocument(result, 'Документ приходу недоступний для завантаження')
}

export async function exportProductOutcomeMovementsDocument(
  params: ProductIncomeOutcomeMovementParams,
  requestPath: string,
): Promise<ProductMovementExportDocument> {
  const result = await apiRequest<unknown>(requestPath, {
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
    errorMessages: {
      default: 'Не вдалося сформувати документ виходу',
      network: 'Сервер експорту виходу недоступний',
    },
  })

  return requireExportDocument(result, 'Документ виходу недоступний для завантаження')
}

function normalizeArray(result: unknown): unknown[] {
  if (Array.isArray(result)) {
    return result
  }

  if (!result || typeof result !== 'object') {
    return []
  }

  const payload = result as Record<string, unknown>

  return readArrayPayload(payload, ['Items', 'Collection', 'Data', 'Movements', 'History'])
}

function readArrayPayload(payload: Record<string, unknown>, keys: string[]): unknown[] {
  for (const key of keys) {
    if (Array.isArray(payload[key])) {
      return payload[key] as unknown[]
    }
  }

  return []
}

export function getProductTitle(product: MovementHistoryProduct): string {
  const code = product.VendorCode?.trim()
  const name = product.NameUA?.trim() || product.Name?.trim()

  return [code, name].filter(Boolean).join(' - ') || product.NetUid || ''
}

export function getTodayDate(): string {
  return formatLocalDate(new Date())
}

export function getDateYearsAgo(years: number): string {
  const date = new Date()
  date.setFullYear(date.getFullYear() - years)
  return formatLocalDate(date)
}

export function getDateRangeError(
  dateFrom: string,
  dateTo: string,
  t: (key: string) => string,
): string | null {
  if (!dateFrom || !dateTo) {
    return t('Оберіть діапазон дат')
  }

  if (dateFrom > dateTo) {
    return t('Дата “З” не може бути більшою за дату “По”')
  }

  return null
}

export function formatStorageLocationType(
  type: number | undefined,
  t: (key: string) => string,
): string {
  switch (type) {
    case 0:
      return t('Редагування')
    case 1:
      return t('Розміщення')
    case 2:
      return t('Замовлення постачання')
    case 3:
      return t('Переміщення')
    default:
      return '-'
  }
}

export function formatStorageLocationQty(row: ProductStorageLocationHistory): string {
  if (!isFiniteNumber(row.Qty)) {
    return '-'
  }

  const signedQty = row.AdditionType === 1 ? -Math.abs(row.Qty) : row.Qty

  return amountFormatter.format(signedQty)
}

export function formatDateTime(value?: Date | string | null): string {
  if (!value) {
    return '-'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

export function formatAmount(value?: number): string {
  if (!isFiniteNumber(value)) {
    return '-'
  }

  return amountFormatter.format(value)
}

export function formatMoney(value?: number): string {
  if (!isFiniteNumber(value)) {
    return '-'
  }

  return moneyFormatter.format(value)
}

export function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '-'
  }

  return value ? String(value) : '-'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function formatHistoricalDateRange(from: Date | string, to: Date | string): string {
  const formattedFrom = formatDateTime(from)
  const formattedTo = formatDateTime(to)

  return formattedFrom === formattedTo ? formattedFrom : `${formattedFrom} — ${formattedTo}`
}

export function getIncomeSourceLabel(
  row: {
    ImportedForAmg?: boolean | null
    PhysicalSource?: ProductSourceHistoryRow['PhysicalSource']
    SourceHistory?: ProductSourceHistoryRow['SourceHistory']
  },
  t: (value: string) => string,
): string {
  if (row.PhysicalSource) return t('Складський рух')
  if (row.SourceHistory) return `${t('Історія 1С')} · ${row.SourceHistory.SourceSystem}`

  if (row.ImportedForAmg === true) {
    return 'AMG'
  }

  if (row.ImportedForAmg === false) {
    return 'Fenix'
  }

  return t('Локальний запис')
}

export function getIncomeProjectionLabel(
  row: {
    IsHide?: boolean
    PhysicalSource?: ProductSourceHistoryRow['PhysicalSource']
    SourceHistory?: ProductSourceHistoryRow['SourceHistory']
  },
  t: (value: string) => string,
): string {
  if (row.PhysicalSource) return t('Впливає на склад')
  if (row.SourceHistory) {
    return row.SourceHistory.HasPhysicalMovement
      ? t('Історія документа')
      : t('Без складського руху')
  }

  if (row.IsHide === true) {
    return t('Впливає на склад')
  }

  if (row.IsHide === false) {
    return t('Історія документа')
  }

  return t('Тип не визначено')
}

export function getInformationalQueueColor(queue: InformationalMovementQueue): string {
  switch (queue) {
    case 'ActionRequired':
      return 'red'
    case 'BusinessPending':
      return 'yellow'
    case 'Technical':
      return 'blue'
  }
}

export function getInformationalQueueDescription(
  queue: InformationalMovementQueue,
  t: (key: string) => string,
): string {
  switch (queue) {
    case 'ActionRequired':
      return t(
        'Записи з ознаками відсутнього зв’язку з партією або рухом за наявними перевірками. Перевірте джерело документа перед виправленням.',
      )
    case 'BusinessPending':
      return t(
        'Незастосовані різниці звірки, які очікують дії користувача. Самі ці інформаційні рядки не змінюють наявність.',
      )
    case 'Technical':
      return t(
        'Це службові, тестові й аудитні записи. Вони не є рухом товару, не змінюють наявність і не потребують дії користувача.',
      )
  }
}

export function getInformationalQueueEmptyText(
  queue: InformationalMovementQueue,
  t: (key: string) => string,
): string {
  switch (queue) {
    case 'ActionRequired':
      return t('У черзі «Проблеми» за вибраний період записів не знайдено')
    case 'BusinessPending':
      return t('У черзі «Очікують дії» за вибраний період записів не знайдено')
    case 'Technical':
      return t('У черзі «Службові» за вибраний період записів не знайдено')
  }
}

export function getInformationalSeverityColor(
  severity: InformationalMovement['SeverityCode'],
): string {
  switch (severity) {
    case 'Error':
      return 'red'
    case 'Warning':
      return 'yellow'
    case 'Info':
      return 'blue'
  }
}

export function getInformationalStateLabel(
  row: InformationalMovement,
  t: (key: string) => string,
): string {
  switch (row.QueueCode) {
    case 'ActionRequired':
      return t('Потрібне виправлення')
    case 'BusinessPending':
      return t('Очікує дії')
    case 'Technical':
      return row.IsKnownFixture ? t('Тестовий запис') : t('Службовий запис')
  }
}

export function getInformationalReasonLabel(
  reasonCode: string,
  t: (key: string) => string,
): string {
  switch (reasonCode) {
    case 'AcceptanceTestFixture':
      return t('Службовий acceptance-тест')
    case 'NoPhysicalSource':
      return t('Немає фізичної партії або локації')
    case 'NoStockEffectExpected':
      return t('Складського руху не очікується')
    case 'PendingReconciliation':
      return t('Різницю ще не застосовано дією')
    case 'ZeroQuantity':
      return t('Нульова кількість джерела')
    case 'ZeroStockSyncShell':
      return t('Sync-shell без активного залишку')
    default:
      return reasonCode
  }
}

export function getMissingEvidenceLabel(evidenceCode: string, t: (key: string) => string): string {
  switch (evidenceCode) {
    case 'ActiveLocalLotOrIncomeMovement':
      return t('Активна локальна партія або прихідний рух')
    case 'ConcreteInventoryAction':
      return t('Конкретна складська дія')
    case 'ConsignmentItemOrReservedLot':
      return t('Партія або резерв фізичної партії')
    case 'LotReservationOrLocation':
      return t('Партія, резерв або складська локація')
    case 'NoneExpected':
      return t('Нічого — це аудит операції')
    case 'PositiveQuantity':
      return t('Додатна кількість')
    case 'SourceSaleMovement':
      return t('Фізичний рух проведеної накладної')
    default:
      return evidenceCode
  }
}
