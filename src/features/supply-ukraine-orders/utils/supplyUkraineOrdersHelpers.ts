import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import {
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
} from '../../../shared/routing/useUrlQuerySync'
import { SUPPLY_ORDER_INCOME_STATUS_LABEL } from '../../../shared/supplyOrderIncomeStatus'
import { getSupplyUkraineOrderDisplayNumber, normalizeDisplayNumber } from '../../../shared/supplyUkraineOrderNumbers'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { readAllOrdersUkraineFilter } from '../allOrdersUkraineFilter'
import {
  getDirectOrderAmountBreakdown,
  getInvoiceAmountBreakdown,
  getToUkraineOrderAmountBreakdown,
} from '../orderAmountBreakdown'
import { getDirectOrderStorages } from '../directOrderStorageCopies'
import { buildSupplierDisplayNames, getSupplierBaseName, getSupplierKey } from '../supplierDisplayName'
import type {
  Currency,
  DirectSupplyOrder,
  ProductDeliveryExpense,
  SupplyInvoice,
  SupplyOrderPrintDocument,
  SupplyOrderUkraine,
  SupplyServiceConsumableProduct,
  SupplyServiceOrganization,
  SupplyServiceOrganizationAgreement,
  SupplyUkraineOrderKind,
  SupplyUkraineOrderRow,
  SupplyUkraineOrdersFilter,
} from '../types'

export const DEFAULT_PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE
export const SUPPLY_ORGANIZATION_SEARCH_DEBOUNCE_MS = 300
export const ORDERS_TABLE_MIN_WIDTH = 1460
export const ORDER_INVOICES_TABLE_MIN_WIDTH = 1160

export const ORDERS_TABLE_DEFAULT_LAYOUT: DataTableDefaultLayout = {
  columnOrder: ['order', 'netPrice', 'vatAmount', 'grossPrice', 'qty', 'additionalPercent', 'organization', 'responsible', 'isPlaced', 'kind'],
  columnSizing: {
    additionalPercent: 96,
    grossPrice: 148,
    isPlaced: 96,
    kind: 112,
    netPrice: 148,
    order: 540,
    organization: 260,
    qty: 86,
    responsible: 158,
    vatAmount: 136,
  },
  columnVisibility: {
    additionalPercent: false,
    responsible: false,
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const ORDER_INVOICES_TABLE_DEFAULT_LAYOUT: DataTableDefaultLayout = {
  columnOrder: ['invoice', 'invoiceDate', 'qty', 'netPrice', 'vatAmount', 'grossPrice', 'isPlaced'],
  columnSizing: {
    grossPrice: 148,
    invoice: 360,
    invoiceDate: 154,
    isPlaced: 132,
    netPrice: 148,
    qty: 110,
    vatAmount: 136,
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export const TYPE_OPTIONS: Array<{ label: string, value: SupplyUkraineOrderKind }> = [
  { label: 'Всі', value: 'all' },
  { label: 'Поставки в Україну', value: 'toUkraine' },
  { label: 'Замовлення Україна', value: 'direct' },
]

export const PERMISSION_CREATE_TO_UKRAINE = PermissionKeys.OrdersUkraine.Order.OpenArrival
export const PERMISSION_CREATE_DIRECT = PermissionKeys.OrdersUkraine.Order.OpenOrder
export const PERMISSION_PRINT = PermissionKeys.OrdersUkraine.Order.DownloadDocuments
export const PERMISSION_TO_UKRAINE_PLACEMENT = PermissionKeys.OrdersUkraine.Order.OpenPlacement
export const PERMISSION_TO_UKRAINE_VIEW = PermissionKeys.OrdersUkraine.Order.OpenOverview
export const PERMISSION_TO_UKRAINE_PROTOCOLS = PermissionKeys.OrdersUkraine.Order.CreatePaymentTask
export const PERMISSION_TO_UKRAINE_OFFICIAL_COSTS = PermissionKeys.OrdersUkraine.Order.AddDeliveryCosts
export const PERMISSION_DIRECT_INVOICES = PermissionKeys.OrdersUkraine.Order.OpenProducts
export const PERMISSION_DIRECT_SPECIFICATIONS = PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes
export const PERMISSION_DIRECT_LOGISTICS = PermissionKeys.OrdersUkraine.Order.OpenLogisticWay
export const PERMISSION_DIRECT_PRODUCT_INCOME = PermissionKeys.OrdersUkraine.Order.OpenProductIncome

export type OrdersState = {
  directOrders: DirectSupplyOrder[]
  directTotal: number
  error: string | null
  isLoading: boolean
  toUkraineOrders: SupplyOrderUkraine[]
  toUkraineTotal: number
}

export type OrdersAction =
  | { type: 'loading' }
  | {
    directOrders: DirectSupplyOrder[]
    directTotal: number
    toUkraineOrders: SupplyOrderUkraine[]
    toUkraineTotal: number
    type: 'loaded'
  }
  | { error: string; type: 'failed' }

export type CurrenciesState = {
  error: string | null
  items: Currency[]
}

export type CurrenciesAction =
  | { currencies: Currency[]; type: 'loaded' }
  | { error: string; type: 'failed' }

export type OrderActionsPermissions = {
  canOpenDirectInvoices: boolean
  canOpenDirectLogistics: boolean
  canOpenDirectProductIncome: boolean
  canOpenDirectSpecifications: boolean
  canOpenToUkraineOfficialCosts: boolean
  canOpenToUkrainePlacement: boolean
  canOpenToUkraineProtocols: boolean
  canOpenToUkraineView: boolean
}

export type OrdersUiState = {
  activeFilters: SupplyUkraineOrdersFilter
  downloadDocument: SupplyOrderPrintDocument | null
  downloadError: string | null
  downloadOpened: boolean
  filterDraft: SupplyUkraineOrdersFilter
  isDownloading: boolean
  officialCostsRow: SupplyUkraineOrderRow | null
  page: number
  pageSize: number
  selectedRow: SupplyUkraineOrderRow | null
}

export type OrdersUiAction =
  | { patch: Partial<SupplyUkraineOrdersFilter>; type: 'patchFilterDraft' }
  | { filters: SupplyUkraineOrdersFilter; type: 'setActiveFilters' }
  | { filters: SupplyUkraineOrdersFilter; type: 'resetFilters' }
  | { page: number; type: 'setPage' }
  | { pageSize: number; type: 'setPageSize' }
  | { row: SupplyUkraineOrderRow | null; type: 'setSelectedRow' }
  | { row: SupplyUkraineOrderRow | null; type: 'setOfficialCostsRow' }
  | { type: 'openDownload' }
  | { document: SupplyOrderPrintDocument | null; type: 'setDownloadDocument' }
  | { error: string | null; type: 'setDownloadError' }
  | { isDownloading: boolean; type: 'setDownloading' }
  | { type: 'closeDownload' }

export type OrderMetaTagTone = 'blue' | 'cyan' | 'teal' | 'neutral' | 'orange' | 'red' | 'yellow'

export type OrderMetaItem = {
  label: string
  strong?: boolean
  tag?: boolean
  tagTone?: OrderMetaTagTone
  value: string
}

export type OfficialCostsForm = {
  accountingGrossAmount: number | ''
  accountingVatPercent: number | ''
  actDocuments: File[]
  consumableProductKey: string
  fromDate: string
  grossAmount: number | ''
  invoiceNumber: string
  serviceAgreementKey: string
  serviceOrganizationKey: string
  vatPercent: number | ''
}

export type OfficialCostsState = {
  error: string | null
  form: OfficialCostsForm
  isLoading: boolean
  isSaving: boolean
  organizations: SupplyServiceOrganization[]
  products: SupplyServiceConsumableProduct[]
}

export type OfficialCostsAction =
  | { type: 'loadStart' }
  | {
    organizations: SupplyServiceOrganization[]
    products: SupplyServiceConsumableProduct[]
    type: 'loadSuccess'
  }
  | { error: string; type: 'loadFailure' }
  | { patch: Partial<OfficialCostsForm>; type: 'patchForm' }
  | { error: string | null; type: 'setError' }
  | { organizations: SupplyServiceOrganization[]; type: 'setOrganizations' }
  | { isSaving: boolean; type: 'setSaving' }

export const initialOrdersState: OrdersState = {
  directOrders: [],
  directTotal: 0,
  error: null,
  isLoading: true,
  toUkraineOrders: [],
  toUkraineTotal: 0,
}

export const initialCurrenciesState: CurrenciesState = {
  error: null,
  items: [],
}

export function ordersReducer(state: OrdersState, action: OrdersAction): OrdersState {
  switch (action.type) {
    case 'loading':
      return { ...state, error: null, isLoading: true }
    case 'loaded':
      return {
        directOrders: action.directOrders,
        directTotal: action.directTotal,
        error: null,
        isLoading: false,
        toUkraineOrders: action.toUkraineOrders,
        toUkraineTotal: action.toUkraineTotal,
      }
    case 'failed':
      return {
        directOrders: [],
        directTotal: 0,
        error: action.error,
        isLoading: false,
        toUkraineOrders: [],
        toUkraineTotal: 0,
      }
  }
}

export function currenciesReducer(_state: CurrenciesState, action: CurrenciesAction): CurrenciesState {
  switch (action.type) {
    case 'loaded':
      return { error: null, items: action.currencies }
    case 'failed':
      return { error: action.error, items: [] }
  }
}

export function createInitialOrdersUiState({
  defaultFilters,
  initialSearchParams,
}: {
  defaultFilters: SupplyUkraineOrdersFilter
  initialSearchParams: URLSearchParams
}): OrdersUiState {
  const savedFilters = readAllOrdersUkraineFilter(defaultFilters)
  const initialFilters: SupplyUkraineOrdersFilter = {
    currencyId: initialSearchParams.get('currency') ?? savedFilters.currencyId,
    from: readUrlDateParam(initialSearchParams, 'from', savedFilters.from),
    search: initialSearchParams.get('q') ?? (savedFilters.search ?? ''),
    supplier: initialSearchParams.get('supplier') ?? savedFilters.supplier,
    to: readUrlDateParam(initialSearchParams, 'to', savedFilters.to),
    type: readUrlEnumParam(
      initialSearchParams,
      'type',
      ['all', 'toUkraine', 'direct'] as const,
      savedFilters.type,
    ),
  }

  return {
    activeFilters: initialFilters,
    downloadDocument: null,
    downloadError: null,
    downloadOpened: false,
    filterDraft: initialFilters,
    isDownloading: false,
    officialCostsRow: null,
    page: readUrlPositiveIntParam(initialSearchParams, 'page', 1),
    pageSize: DEFAULT_PAGE_SIZE,
    selectedRow: null,
  }
}

export function ordersUiReducer(state: OrdersUiState, action: OrdersUiAction): OrdersUiState {
  switch (action.type) {
    case 'patchFilterDraft':
      return { ...state, filterDraft: { ...state.filterDraft, ...action.patch } }
    case 'setActiveFilters':
      return {
        ...state,
        activeFilters: action.filters,
        page: 1,
      }
    case 'resetFilters':
      return {
        ...state,
        activeFilters: action.filters,
        filterDraft: action.filters,
        page: 1,
      }
    case 'setPage':
      return { ...state, page: action.page }
    case 'setPageSize':
      return { ...state, page: 1, pageSize: action.pageSize }
    case 'setSelectedRow':
      return { ...state, selectedRow: action.row }
    case 'setOfficialCostsRow':
      return { ...state, officialCostsRow: action.row }
    case 'openDownload':
      return {
        ...state,
        downloadDocument: null,
        downloadError: null,
        downloadOpened: true,
        isDownloading: true,
      }
    case 'setDownloadDocument':
      return { ...state, downloadDocument: action.document }
    case 'setDownloadError':
      return { ...state, downloadError: action.error }
    case 'setDownloading':
      return { ...state, isDownloading: action.isDownloading }
    case 'closeDownload':
      return {
        ...state,
        downloadDocument: null,
        downloadError: null,
        downloadOpened: false,
        isDownloading: false,
      }
  }
}

export function getSupplyOrderRosterRowId(row: SupplyUkraineOrderRow, index: number): string {
  return String(row.netUid || `${row.kind}-${row.number || ''}-${index}`)
}

export function getStorageTagTone(storage: string): OrderMetaTagTone {
  const normalizedStorage = storage.trim().toLocaleUpperCase('uk-UA')

  if (/БРАК|ДЕФЕКТ/u.test(normalizedStorage)) {
    return 'red'
  }

  if (/УЦІН/u.test(normalizedStorage)) {
    return 'yellow'
  }

  if (/ВІТРИН/u.test(normalizedStorage)) {
    return 'blue'
  }

  if (/ТМЦ|(?:^|[^А-ЯІЇЄA-Z])ОЗ(?:[^А-ЯІЇЄA-Z]|$)/u.test(normalizedStorage)) {
    return 'orange'
  }

  return 'teal'
}

export function createInitialOfficialCostsState(expense: ProductDeliveryExpense | null): OfficialCostsState {
  return {
    error: null,
    form: createOfficialCostsForm(expense),
    isLoading: true,
    isSaving: false,
    organizations: [],
    products: [],
  }
}

export function officialCostsReducer(state: OfficialCostsState, action: OfficialCostsAction): OfficialCostsState {
  switch (action.type) {
    case 'loadStart':
      return { ...state, error: null, isLoading: true }
    case 'loadSuccess':
      return {
        ...state,
        error: null,
        isLoading: false,
        organizations: action.organizations,
        products: action.products,
      }
    case 'loadFailure':
      return { ...state, error: action.error, isLoading: false }
    case 'patchForm':
      return { ...state, form: { ...state.form, ...action.patch } }
    case 'setError':
      return { ...state, error: action.error }
    case 'setOrganizations':
      return { ...state, organizations: action.organizations }
    case 'setSaving':
      return { ...state, isSaving: action.isSaving }
  }
}

export function buildRows(
  toUkraineOrders: SupplyOrderUkraine[],
  directOrders: DirectSupplyOrder[],
  sliceStart = 0,
  pageSize = Number.POSITIVE_INFINITY,
  indexOffset = 0,
): SupplyUkraineOrderRow[] {
  const supplierNames = buildSupplierDisplayNames([
    ...toUkraineOrders.map((order) => order.Supplier),
    ...directOrders.map((order) => order.Client),
  ])
  const baseRows = [
    ...toUkraineOrders.map((order) => ({ ...mapToUkraineOrderRow(order), supplier: resolveSupplierName(order.Supplier, supplierNames) })),
    ...directOrders.map((order) => ({ ...mapDirectOrderRow(order), supplier: resolveSupplierName(order.Client, supplierNames) })),
  ].sort(compareRows)

  return baseRows
    .slice(sliceStart, sliceStart + pageSize)
    .map((row, index) => ({ ...row, index: indexOffset + index + 1 }))
}

function mapToUkraineOrderRow(order: SupplyOrderUkraine): SupplyUkraineOrderRow {
  const amounts = getToUkraineOrderAmountBreakdown(order)

  return {
    additionalPercent: positiveNumber(order.AdditionalPercent),
    agreement: order.ClientAgreement?.Agreement?.Name,
    createdDate: order.Created,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    grossPrice: amounts.withVat,
    index: 0,
    invoiceDate: order.InvDate,
    invoiceNumber: order.InvNumber,
    isPlaced: Boolean(order.IsPlaced),
    kind: 'toUkraine',
    netUid: order.NetUid,
    netPrice: amounts.net,
    number: getToUkraineOrderDisplayNumber(order),
    order,
    orderDate: order.FromDate,
    organization: order.Organization?.Name,
    qty: positiveNumber(order.TotalQty),
    responsible: getEntityName(order.Responsible),
    supplier: getEntityName(order.Supplier),
    vatAmount: amounts.vat,
  }
}

function mapDirectOrderRow(order: DirectSupplyOrder): SupplyUkraineOrderRow {
  const amounts = getDirectOrderAmountBreakdown(order)

  return {
    additionalPercent: positiveNumber(order.AdditionalPercent),
    agreement: order.ClientAgreement?.Agreement?.Name,
    createdDate: order.Created,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    directOrder: order,
    grossPrice: amounts.withVat,
    index: 0,
    isPlaced: Boolean(order.IsFullyPlaced || order.IsPlaced),
    kind: 'direct',
    netUid: order.NetUid,
    netPrice: amounts.net,
    number: getDirectOrderDisplayNumber(order),
    orderDate: order.DateFrom,
    organization: order.Organization?.Name,
    qty: positiveNumber(order.TotalQuantity),
    responsible: getEntityName(order.Responsible),
    source: order.ImportedForAmg === true ? 'AMG' : order.ImportedForAmg === false ? 'Fenix' : undefined,
    storage: order.ImportedStorageName,
    storages: getDirectOrderStorages(order),
    supplier: getEntityName(order.Client),
    vatAmount: amounts.vat,
  }
}

export function mapInvoiceRow(order: DirectSupplyOrder, invoice: SupplyInvoice, index: number): SupplyUkraineOrderRow {
  const amounts = getInvoiceAmountBreakdown(invoice)

  return {
    agreement: order.ClientAgreement?.Agreement?.Name,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    directOrder: order,
    grossPrice: amounts.withVat,
    index,
    invoice,
    invoiceDate: invoice.DateFrom,
    invoiceNumber: invoice.Number,
    isPlaced: Boolean(invoice.IsFullyPlaced),
    kind: 'invoice',
    netUid: invoice.NetUid || `${order.NetUid || ''}-${invoice.Number || index}`,
    netPrice: amounts.net,
    number: getDirectOrderDisplayNumber(order),
    orderDate: order.DateFrom,
    organization: order.Organization?.Name,
    qty: positiveNumber(invoice.TotalQuantity),
    responsible: getEntityName(order.Responsible),
    source: order.ImportedForAmg === true ? 'AMG' : order.ImportedForAmg === false ? 'Fenix' : undefined,
    storage: invoice.ImportedStorageName || order.ImportedStorageName,
    supplier: getEntityName(order.Client),
    vatAmount: amounts.vat,
  }
}

function resolveSupplierName(
  supplier: Parameters<typeof getSupplierKey>[0],
  names: Map<string, string>,
): string {
  const key = getSupplierKey(supplier)

  return (key && names.get(key)) || getSupplierBaseName(supplier)
}

function compareRows(left: SupplyUkraineOrderRow, right: SupplyUkraineOrderRow): number {
  return toTimestamp(right.orderDate) - toTimestamp(left.orderDate)
}

export function getFilterError(filters: SupplyUkraineOrdersFilter): string | null {
  if (!filters.from || !filters.to) {
    return 'Вкажіть період'
  }

  if (new Date(filters.from).getTime() > new Date(filters.to).getTime()) {
    return 'Дата початку не може бути пізніше дати завершення'
  }

  return null
}

function getDirectOrderDisplayNumber(order: DirectSupplyOrder): string | undefined {
  const orderNumber = normalizeDisplayNumber(order.SupplyOrderNumber?.Number)
  const proFormNumber = normalizeDisplayNumber(order.SupplyProForm?.Number)
  const invoiceNumber = normalizeDisplayNumber(order.SupplyInvoices?.find((invoice) => normalizeDisplayNumber(invoice.Number))?.Number)

  return orderNumber || proFormNumber || invoiceNumber
}

function getToUkraineOrderDisplayNumber(order: SupplyOrderUkraine): string | undefined {
  return getSupplyUkraineOrderDisplayNumber(order)
}

export function buildPrintColumns(t: (key: string) => string) {
  return [
    { Number: 1, ColumnName: 'Number', TableName: 'SupplyOrderModel', Translate: t('Номер') },
    { Number: 2, ColumnName: 'Created', TableName: 'SupplyOrderModel', Translate: t('Створено') },
    { Number: 3, ColumnName: 'FromDate', TableName: 'SupplyOrderModel', Translate: t('Від') },
    { Number: 4, ColumnName: 'InvNumber', TableName: 'SupplyOrderModel', Translate: t('Номер інвойсу') },
    { Number: 5, ColumnName: 'InvDate', TableName: 'SupplyOrderModel', Translate: t('Дата інвойсу') },
    { Number: 6, ColumnName: 'TotalPrice', TableName: 'SupplyOrderModel', Translate: t('Сума') },
    { Number: 7, ColumnName: 'Supplier', TableName: 'SupplyOrderModel', Translate: t('Постачальник') },
    { Number: 8, ColumnName: 'Agreement', TableName: 'SupplyOrderModel', Translate: t('Договір') },
    { Number: 9, ColumnName: 'Currency', TableName: 'SupplyOrderModel', Translate: t('Валюта') },
    { Number: 10, ColumnName: 'Qty', TableName: 'SupplyOrderModel', Translate: t('Кількість') },
    { Number: 11, ColumnName: 'AdditionalPrice', TableName: 'SupplyOrderModel', Translate: t('Додатковий відсоток') },
    { Number: 12, ColumnName: 'Organization', TableName: 'SupplyOrderModel', Translate: t('Організація') },
    { Number: 13, ColumnName: 'Placed', TableName: 'SupplyOrderModel', Translate: t(SUPPLY_ORDER_INCOME_STATUS_LABEL) },
    { Number: 14, ColumnName: 'Responsible', TableName: 'SupplyOrderModel', Translate: t('Відповідальний') },
    { Number: 15, ColumnName: 'Storage', TableName: 'SupplyOrderModel', Translate: t('Склад') },
  ]
}

function createOfficialCostsForm(expense: ProductDeliveryExpense | null): OfficialCostsForm {
  return {
    accountingGrossAmount: expense?.AccountingGrossAmount ?? '',
    accountingVatPercent: expense?.AccountingVatPercent ?? '',
    actDocuments: [],
    consumableProductKey: getEntityKey(expense?.ConsumableProduct),
    fromDate: toDateTimeInput(expense?.FromDate),
    grossAmount: expense?.GrossAmount ?? '',
    invoiceNumber: expense?.InvoiceNumber || '',
    serviceAgreementKey: getEntityKey(expense?.SupplyOrganizationAgreement),
    serviceOrganizationKey: getEntityKey(expense?.SupplyOrganization),
    vatPercent: expense?.VatPercent ?? '',
  }
}

export function addSelectedOrganization(
  organizations: SupplyServiceOrganization[],
  selectedOrganization: SupplyServiceOrganization | null,
): SupplyServiceOrganization[] {
  if (!selectedOrganization || organizations.some((organization) => getEntityKey(organization) === getEntityKey(selectedOrganization))) {
    return organizations
  }

  return [selectedOrganization, ...organizations]
}

export function addSelectedProduct(
  products: SupplyServiceConsumableProduct[],
  selectedProduct: SupplyServiceConsumableProduct | null,
): SupplyServiceConsumableProduct[] {
  if (!selectedProduct || products.some((product) => getEntityKey(product) === getEntityKey(selectedProduct))) {
    return products
  }

  return [selectedProduct, ...products]
}

export function getOfficialCostsActionLabel(order: SupplyOrderUkraine, t: (key: string) => string): string {
  const accountingGrossAmount = order.DeliveryExpenses?.[0]?.AccountingGrossAmount

  return typeof accountingGrossAmount === 'number' && Number.isFinite(accountingGrossAmount)
    ? `${t('Офіційні витрати доставки')} (${formatMoney(accountingGrossAmount)})`
    : t('Додати офіційні витрати доставки')
}

export function getServiceAgreementLabel(agreement: SupplyServiceOrganizationAgreement): string {
  const currencyCode = agreement.Currency?.Code || agreement.Currency?.Name

  return [agreement.Name || agreement.Number, currencyCode].filter(Boolean).join(' - ') || String(agreement.Id || agreement.NetUid || '')
}

export function toSelectOptions<T extends { Id?: number; NetUid?: string }>(
  items: T[],
  getLabel: (item: T) => string,
): Array<{ label: string; value: string }> {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    const value = getEntityKey(item)

    if (!value) {
      return options
    }

    options.push({
      label: getLabel(item),
      value,
    })

    return options
  }, [])
}

export function getEntityKey(entity?: { Id?: number; NetUid?: string } | null): string {
  return entity?.NetUid || (entity?.Id ? String(entity.Id) : '')
}

function toDateTimeInput(value?: Date | string): string {
  const date = value ? new Date(value) : new Date()

  if (Number.isNaN(date.getTime())) {
    return toDateTimeInput(new Date())
  }

  const datePart = formatLocalDate(date)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${datePart}T${hours}:${minutes}`
}

export function normalizeDateTimeInput(value: string): string {
  return value.length === 16 ? `${value}:00` : value
}

export function toNonNegativeNumber(value: number | string): number | '' {
  const numberValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : ''
}

function getEntityName(entity?: { FullName?: string, LastName?: string, Name?: string } | null): string {
  return entity?.FullName || entity?.Name || entity?.LastName || ''
}

export function displayTableValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  return String(value)
}

export function nativeTitle(value: string): string | undefined {
  return value ? value : undefined
}

function formatDateTime(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

function formatCompactDateTime(value?: Date | string): string {
  return formatDateTime(value).replace(', ', ' ')
}

export function formatCompactDateTimeCell(value?: Date | string): string {
  const formatted = formatCompactDateTime(value)

  return formatted === '-' ? '' : formatted
}

export function formatAmountCell(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : ''
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '-'
}

export function formatMoneyCell(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''
}

function positiveNumber(value?: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

export function toTimestamp(value?: Date | string): number {
  if (!value) {
    return 0
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}
