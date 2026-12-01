import { formatLocalDate, formatLocalDateTime } from '../../../shared/date/dateTime'
import { translate } from '../../../shared/i18n/translate'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import {
  EMPTY_SPECIFICATION_VALUE,
  readAvailabilityStorageId,
} from '../resalesFlowHelpers'
import type {
  CreatedResaleAvailabilityWithTotals,
  GroupingResaleAvailability,
  ReSale,
  ResaleAgreement,
  ResaleAvailabilityItemModel,
  ResaleBackendWarning,
  ResaleClient,
  ResaleClientAgreement,
  ResaleConsignmentNoteSetting,
  ResalePaymentStatus,
  ResaleProductGroup,
  ResaleProductLocation,
  ResaleStorage,
  UpdatedResaleItemModel,
  UpdatedResaleModel,
} from '../types'

export const PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE
export const DEFAULT_RESALES_LOOKBACK_DAYS = 3

export const RESALES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['number'],
    right: ['actions'],
  },
  columnVisibility: { agreement: false, comment: false, currency: false, amountLocal: false, payment: false },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const AVAILABILITIES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['select'] },
  columnVisibility: { created: false, specification: false, group: false, measure: false },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const PROCESS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const PROCESS_CONFIRM_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const DETAIL_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
  },
  columnVisibility: { measure: false, specification: false, locations: false, vat: false, profit: false, profitability: false },
  density: 'compact',
} satisfies DataTableDefaultLayout

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})
export const percentFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export type ResalesListState = {
  isLoading: boolean
  items: ReSale[]
  total?: number
}

export type ProcessState = {
  data: CreatedResaleAvailabilityWithTotals | null
  fromStorageId?: number
  id: number
  opened: boolean
}

export type DetailInfo = {
  client: ResaleClient | null
  clientAgreement: ResaleClientAgreement | null
  comment: string
}

export type ProcessDrawerState = {
  activeProcessData: CreatedResaleAvailabilityWithTotals | null
  client: ResaleClient | null
  clientAgreement: ResaleClientAgreement | null
  comment: string
  isDirty: boolean
  rows: ResaleAvailabilityItemModel[]
  warning: ResaleBackendWarning | null
}

export type ConsignmentNoteDrawerState = {
  error: string | null
  isEdited: boolean
  savedSetting: ResaleConsignmentNoteSetting
  selectedSettingKey: string | null
  setting: ResaleConsignmentNoteSetting
}

export type NewResaleRouteState = {
  backgroundLocation?: unknown
  returnPath?: string
}

export type ResalesRouteState = {
  mutated?: boolean
}

export type ResaleAvailabilityWithTotalsTotals = {
  totalQty: number
  totalValueWithVat: number
  totalWithExtraValue: number
}

export function getEmptyAvailabilityTotals(): ResaleAvailabilityWithTotalsTotals {
  return {
    totalQty: 0,
    totalValueWithVat: 0,
    totalWithExtraValue: 0,
  }
}

export function buildProductGroupOptions(productGroups: ResaleProductGroup[]): { label: string; value: string }[] {
  const options: { label: string; value: string }[] = []

  function addGroups(groups: ResaleProductGroup[], prefix = '') {
    groups.forEach((group) => {
      if (typeof group.Id === 'number') {
        options.push({
          label: `${prefix}${group.Name || translate('Без назви')}`,
          value: String(group.Id),
        })
      }

      const subGroups = (group.SubProductGroups || []).flatMap((item) =>
        item.SubProductGroup ? [item.SubProductGroup] : [],
      )

      addGroups(subGroups, `${prefix}${group.Name || translate('Група')} / `)
    })
  }

  addGroups(productGroups)

  return options
}

export function buildStorageOptions(storages: ResaleStorage[]): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (typeof storage.Id === 'number') {
      options.push({
        label: storage.Name || translate('Без назви'),
        value: String(storage.Id),
      })
    }

    return options
  }, [])
}

export function buildGenerateStorageOptions(storages: ResaleStorage[]): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (storage.NetUid) {
      options.push({
        label: storage.Name || translate('Без назви'),
        value: storage.NetUid,
      })
    }

    return options
  }, [])
}

export function buildSpecificationOptions(codes: string[], t: (value: string) => string): { label: string; value: string }[] {
  const options = new Map<string, string>()

  codes.forEach((code) => {
    const value = code || EMPTY_SPECIFICATION_VALUE

    if (!options.has(value)) {
      options.set(value, code || t('Порожній код'))
    }
  })

  if (!options.has(EMPTY_SPECIFICATION_VALUE)) {
    options.set(EMPTY_SPECIFICATION_VALUE, t('Порожній код'))
  }

  return Array.from(options.entries()).map(([value, label]) => ({ label, value }))
}

export function buildSpecificationSelection(codes: string[]): string[] {
  const selectedCodes = codes.map((code) => code || EMPTY_SPECIFICATION_VALUE)

  if (!selectedCodes.includes(EMPTY_SPECIFICATION_VALUE)) {
    selectedCodes.push(EMPTY_SPECIFICATION_VALUE)
  }

  return Array.from(new Set(selectedCodes))
}

export function collectProductGroupIds(productGroups: ResaleProductGroup[]): string[] {
  return buildProductGroupOptions(productGroups).map((option) => option.value)
}

export function collectStorageIds(storages: ResaleStorage[]): string[] {
  return buildStorageOptions(storages).map((option) => option.value)
}

export function getAvailabilityKey(row: GroupingResaleAvailability): string {
  return `${row.ProductId}-${readAvailabilityStorageId(row) || 0}-${row.SpecificationCode || ''}`
}

export function getAvailabilityProductNetId(row: GroupingResaleAvailability): string | null {
  return row.ConsignmentItems?.find((item) => item.Product?.NetUid)?.Product?.NetUid || null
}

export function createProcessDrawerState(processData: CreatedResaleAvailabilityWithTotals | null): ProcessDrawerState {
  return {
    activeProcessData: processData,
    client: null,
    clientAgreement: null,
    comment: '',
    isDirty: false,
    rows: processData?.ReSaleAvailabilityItemModels || [],
    warning: null,
  }
}

type ResaleItemOldValue = ResaleAvailabilityItemModel['OldValue']

export function getResaleOldValue(row: {
  Amount: number
  OldValue?: ResaleItemOldValue
  QtyToReSale: number
  SalePrice: number
}): ResaleItemOldValue {
  return row.OldValue || {
    Amount: row.Amount,
    QtyToReSale: row.QtyToReSale,
    SalePrice: row.SalePrice,
  }
}

export function applyResaleItemPatch(
  row: ResaleAvailabilityItemModel,
  patch: Partial<ResaleAvailabilityItemModel>,
): ResaleAvailabilityItemModel {
  return {
    ...row,
    ...patch,
    OldValue: getResaleOldValue(row),
  }
}

export function mapResaleAvailabilityItemForCreate(item: ResaleAvailabilityItemModel): ResaleAvailabilityItemModel {
  return {
    ...item,
    OldValue: {
      Amount: 0,
      QtyToReSale: 0,
      SalePrice: 0,
    },
  }
}

export function getProcessTotals(data: CreatedResaleAvailabilityWithTotals | null, rows: ResaleAvailabilityItemModel[]) {
  return {
    qty: data?.Qty ?? rows.reduce((total, row) => total + (row.QtyToReSale || 0), 0),
    value: data?.Value ?? rows.reduce((total, row) => total + (row.Amount || 0), 0),
    vat: data?.Vat ?? rows.reduce((total, row) => total + (row.Vat || 0), 0),
    weight: data?.Weight ?? rows.reduce((total, row) => total + (row.Weight || 0), 0),
  }
}

export function getDetailTotals(model: UpdatedResaleModel | null, rows: UpdatedResaleItemModel[]) {
  return {
    amount: model?.TotalAmount ?? rows.reduce((total, row) => total + (row.Amount || 0), 0),
    qty: model?.TotalQty ?? rows.reduce((total, row) => total + (row.QtyToReSale || 0), 0),
    vat: model?.TotalVat ?? rows.reduce((total, row) => total + (row.Vat || 0), 0),
    weight: model?.TotalWeight ?? 0,
  }
}

export function buildClientOptions(clients: ResaleClient[]): { label: string; value: string }[] {
  return clients.reduce<Array<{ label: string; value: string }>>((options, client) => {
    const value = client.NetUid || (typeof client.Id === 'number' ? String(client.Id) : '')

    if (value) {
      options.push({
        label: getClientName(client) || translate('Без назви'),
        value,
      })
    }

    return options
  }, [])
}

export function mergeClients(clients: ResaleClient[]): ResaleClient[] {
  const seen = new Set<string>()

  return clients.filter((client) => {
    const key = client.NetUid || String(client.Id || '')

    if (!key || seen.has(key)) {
      return false
    }

    seen.add(key)
    return true
  })
}

export function findClient(clients: ResaleClient[], value: string | null): ResaleClient | null {
  if (!value) {
    return null
  }

  return clients.find((client) => client.NetUid === value || String(client.Id) === value) || null
}

export function buildClientAgreementOptions(
  client: ResaleClient | null,
  organization?: { Id?: number } | null,
  requireForReSale = true,
): { label: string; value: string }[] {
  return buildClientAgreementOptionsFromList(client?.ClientAgreements || [], organization, requireForReSale)
}

export function buildClientAgreementOptionsFromList(
  clientAgreements: ResaleClientAgreement[],
  organization?: { Id?: number } | null,
  requireForReSale = true,
): { label: string; value: string }[] {
  return clientAgreements
    .filter((clientAgreement) => {
      const agreement = clientAgreement.Agreement

      if (requireForReSale && (
        clientAgreement.Deleted === true
        || agreement?.Deleted === true
        || agreement?.IsActive !== true
        || agreement?.ForReSale !== true
      )) {
        return false
      }

      return !organization?.Id || agreement?.OrganizationId === organization.Id
    })
    .reduce<Array<{ label: string; value: string }>>((options, clientAgreement) => {
      const value = clientAgreement.NetUid || (typeof clientAgreement.Id === 'number' ? String(clientAgreement.Id) : '')

      if (value) {
        options.push({
          label: `${getAgreementName(clientAgreement.Agreement) || translate('Угода')} (${clientAgreement.Agreement?.Currency?.Code || 'UAH'})`,
          value,
        })
      }

      return options
    }, [])
}

export function findClientAgreement(client: ResaleClient | null, value: string | null): ResaleClientAgreement | null {
  return findClientAgreementInList(client?.ClientAgreements || [], value)
}

export function findClientAgreementInList(
  clientAgreements: ResaleClientAgreement[],
  value: string | null,
): ResaleClientAgreement | null {
  if (!value) {
    return null
  }

  return clientAgreements.find((agreement) => agreement.NetUid === value || String(agreement.Id) === value) || null
}

export function getResaleStatusLabel(resale: ReSale): string {
  if (isResaleCompleted(resale)) {
    return translate('Завершено')
  }

  if (isResaleInvoice(resale)) {
    return translate('Інвойс')
  }

  return translate('Чернетка')
}

export function getResaleStatusColor(resale: ReSale): string {
  if (isResaleCompleted(resale)) {
    return 'teal'
  }

  if (isResaleInvoice(resale)) {
    return 'green'
  }

  return 'blue'
}

export function isResaleCompleted(resale?: ReSale | null): boolean {
  return Boolean(resale?.IsCompleted)
}

export function isResaleInvoice(resale?: ReSale | null): boolean {
  return Boolean(resale?.ChangedToInvoice)
}

export function getClientName(client?: ResaleClient | null): string | undefined {
  return client?.Name || client?.FullName || client?.LastName
}

export function getAgreementName(agreement?: ResaleAgreement | null): string | undefined {
  return agreement?.Name || agreement?.FullName
}

export function displayPaymentStatus(status?: ResalePaymentStatus | null): string {
  const statusValue = normalizeNumericStatus(status?.SalePaymentStatusType)

  if (statusValue === null) {
    return status?.Name || status?.Value || ''
  }

  const statusMap: Record<number, string> = {
    0: translate('Не оплачено'),
    1: translate('Оплачено'),
    2: translate('Оплачено'),
    3: translate('Частково оплачено'),
    4: translate('Повернення'),
  }

  return statusMap[statusValue] || status?.Name || status?.Value || ''
}

export function getPaymentStatusColor(status?: ResalePaymentStatus | null): string {
  const statusValue = normalizeNumericStatus(status?.SalePaymentStatusType)

  if (statusValue === 0) {
    return 'red'
  }

  if (statusValue === 3) {
    return 'orange'
  }

  if (statusValue === 1 || statusValue === 2) {
    return 'green'
  }

  return 'gray'
}

function normalizeNumericStatus(status?: number | string): number | null {
  if (typeof status === 'number') {
    return Number.isFinite(status) ? status : null
  }

  if (typeof status !== 'string' || status.trim() === '') {
    return null
  }

  const parsedStatus = Number(status)

  return Number.isFinite(parsedStatus) ? parsedStatus : null
}

export function buildDefaultConsignmentNoteSetting(resale: ReSale | null): ResaleConsignmentNoteSetting {
  return {
    BrandAndNumberCar: '',
    CarGrossWeight: 0,
    CarHeight: 0,
    CarLabel: '',
    CarLength: 0,
    CarNetWeight: 0,
    Carrier: '',
    CarWidth: 0,
    Customer: '',
    Driver: '',
    Id: 0,
    LoadingPoint: getConsignmentLoadingPoint(resale),
    Name: '',
    Number: buildConsignmentNoteNumber(resale?.SaleNumber?.Value),
    TrailerGrossWeight: 0,
    TrailerHeight: 0,
    TrailerLabel: '',
    TrailerLength: 0,
    TrailerNetWeight: 0,
    TrailerNumber: '',
    TrailerWidth: 0,
    TypeTransportation: '',
    UnloadingPoint: '',
  }
}

export function createConsignmentNoteDrawerState(defaultSetting: ResaleConsignmentNoteSetting): ConsignmentNoteDrawerState {
  return {
    error: null,
    isEdited: false,
    savedSetting: defaultSetting,
    selectedSettingKey: null,
    setting: defaultSetting,
  }
}

function buildConsignmentNoteNumber(saleNumber?: string): string {
  const numberPart = saleNumber?.replace(/[^0-9]/g, '')

  return numberPart ? `P${Number.parseInt(numberPart, 10)}` : 'P'
}

function getConsignmentLoadingPoint(resale: ReSale | null): string {
  return resale?.ClientAgreement?.Agreement?.Organization?.Address || resale?.Organization?.Address || ''
}

export function getConsignmentNoteDate(resale: ReSale | null): string | undefined {
  if (typeof resale?.ChangedToInvoice === 'string') {
    return resale.ChangedToInvoice
  }

  return resale?.Created
}

export function applyConsignmentDocumentDefaults(
  setting: ResaleConsignmentNoteSetting,
  defaults: ResaleConsignmentNoteSetting,
): ResaleConsignmentNoteSetting {
  return {
    ...defaults,
    ...setting,
    LoadingPoint: setting.LoadingPoint?.trim() ? setting.LoadingPoint : defaults.LoadingPoint,
    Number: defaults.Number,
  }
}

export function buildConsignmentTemplatePayload(
  setting: ResaleConsignmentNoteSetting,
  defaults: ResaleConsignmentNoteSetting,
  savedSetting?: ResaleConsignmentNoteSetting,
): ResaleConsignmentNoteSetting {
  const payload = { ...setting }

  restoreTemplateField(payload, savedSetting, defaults, 'LoadingPoint')
  restoreTemplateField(payload, savedSetting, defaults, 'Number')

  return payload
}

function restoreTemplateField(
  payload: ResaleConsignmentNoteSetting,
  savedSetting: ResaleConsignmentNoteSetting | undefined,
  defaults: ResaleConsignmentNoteSetting,
  field: 'LoadingPoint' | 'Number',
) {
  if (payload[field] !== defaults[field]) {
    return
  }

  const savedValue = savedSetting?.[field]
  payload[field] = savedValue && savedValue !== defaults[field] ? savedValue : ''
}

export function buildConsignmentSettingOptions(settings: ResaleConsignmentNoteSetting[]): { label: string; value: string }[] {
  return settings.reduce<Array<{ label: string; value: string }>>((options, setting) => {
    const value = getConsignmentSettingKey(setting)

    if (value) {
      options.push({
        label: setting.Name || translate('Без назви'),
        value,
      })
    }

    return options
  }, [])
}

export function getConsignmentSettingKey(setting: ResaleConsignmentNoteSetting): string {
  return setting.NetUid || (typeof setting.Id === 'number' && setting.Id > 0 ? String(setting.Id) : '')
}

export function findConsignmentSettingByKey(
  settings: ResaleConsignmentNoteSetting[],
  key: string | null,
): ResaleConsignmentNoteSetting | undefined {
  return key ? settings.find((setting) => getConsignmentSettingKey(setting) === key) : undefined
}

export function findMatchingConsignmentSetting(
  settings: ResaleConsignmentNoteSetting[],
  source: ResaleConsignmentNoteSetting,
): ResaleConsignmentNoteSetting | undefined {
  const sourceKey = getConsignmentSettingKey(source)

  if (sourceKey) {
    return settings.find((setting) => getConsignmentSettingKey(setting) === sourceKey)
  }

  return settings.find((setting) => setting.Name === source.Name && setting.Number === source.Number)
}

export function getConsignmentValidationError(
  setting: ResaleConsignmentNoteSetting,
  t: (value: string) => string,
): string | null {
  if (!setting.Name) {
    return t('Вкажіть назву')
  }

  if (!setting.BrandAndNumberCar) {
    return t('Вкажіть марку і номер авто')
  }

  if (!setting.Driver) {
    return t('Вкажіть водія')
  }

  if (!setting.LoadingPoint) {
    return t('Вкажіть пункт завантаження')
  }

  if (!setting.UnloadingPoint) {
    return t('Вкажіть пункт розвантаження')
  }

  return null
}

export function getUpdatedRowProduct(row: UpdatedResaleItemModel) {
  return row.ReSaleItems?.[0]?.ReSaleAvailability?.Product
}

export function getUpdatedRowVendorCode(row: UpdatedResaleItemModel): string | undefined {
  return getUpdatedRowProduct(row)?.VendorCode
}

export function getUpdatedRowProductName(row: UpdatedResaleItemModel): string | undefined {
  const product = getUpdatedRowProduct(row)

  return product?.NameUA || product?.Name
}

export function getUpdatedRowMeasureUnit(row: UpdatedResaleItemModel): string | undefined {
  return getUpdatedRowProduct(row)?.MeasureUnit?.Name
}

export function getUpdatedRowProductLocations(row: UpdatedResaleItemModel): ResaleProductLocation[] {
  const locations: ResaleProductLocation[] = []
  const seen = new Set<string>()

  row.ReSaleItems?.forEach((item) => {
    item.ReSaleAvailability?.ProductLocations?.forEach((location, index) => {
      const key = getResaleProductLocationKey(location, index)

      if (!seen.has(key)) {
        seen.add(key)
        locations.push(location)
      }
    })
  })

  return locations
}

export function getResaleProductLocationKey(location: ResaleProductLocation, index: number): string {
  const placement = location.ProductPlacement

  return String(
    location.NetUid
      || location.Id
      || location.ProductPlacementId
      || `${placement?.StorageNumber || ''}-${placement?.RowNumber || ''}-${placement?.CellNumber || ''}-${location.Qty || 0}-${index}`,
  )
}

export function formatResaleProductLocations(locations: ResaleProductLocation[]): string {
  return locations.map(formatResaleProductLocation).join(', ')
}

export function formatResaleProductLocation(location: ResaleProductLocation): string {
  const placement = location.ProductPlacement
  const address = [
    placement?.StorageNumber,
    placement?.RowNumber,
    placement?.CellNumber,
  ].filter(Boolean).join('-')
  const qty = typeof location.Qty === 'number' ? ` x ${formatAmount(location.Qty)}` : ''

  return `${address || ''}${qty}`
}

export function readTotal(items: ReSale[]): number | undefined {
  const first = items[0] as ReSale & { TotalRowsQty?: number; TotalRowQty?: number }

  return first?.TotalRowsQty ?? first?.TotalRowQty
}

export function getDateInputValue(date: Date): string {
  return formatLocalDate(date)
}

export function getDateTimeInputValue(date: Date): string {
  return formatLocalDateTime(date).slice(0, 16)
}

export function shiftDateInput(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  return getDateInputValue(date)
}

export function shiftDateTimeInput(days: number, boundary?: 'start' | 'end'): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  if (boundary === 'start') {
    date.setHours(0, 0, 0, 0)
  } else if (boundary === 'end') {
    date.setHours(23, 59, 59, 999)
  }

  return getDateTimeInputValue(date)
}

export function formatDateTime(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

export function formatAmount(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ''
  }

  return amountFormatter.format(value)
}

export function getResaleUahAmount(resale: {
  ClientAgreement?: ResaleClientAgreement | null
  TotalAmount?: number
  TotalAmountLocal?: number
  TotalAmountEurToUah?: number
}): number | undefined {
  const currencyCode = resale.ClientAgreement?.Agreement?.Currency?.Code

  if (currencyCode === 'UAH' || !resale.ClientAgreement) {
    if (
      typeof resale.TotalAmountLocal === 'number' &&
      Number.isFinite(resale.TotalAmountLocal) &&
      resale.TotalAmountLocal > 0
    ) {
      return resale.TotalAmountLocal
    }

    if (typeof resale.TotalAmount === 'number' && Number.isFinite(resale.TotalAmount)) {
      return resale.TotalAmount
    }

    if (typeof resale.TotalAmountLocal === 'number' && Number.isFinite(resale.TotalAmountLocal)) {
      return resale.TotalAmountLocal
    }
  }

  if (
    typeof resale.TotalAmountEurToUah === 'number' &&
    Number.isFinite(resale.TotalAmountEurToUah) &&
    (resale.TotalAmountEurToUah > 0 || resale.TotalAmount === 0)
  ) {
    return resale.TotalAmountEurToUah
  }

  return undefined
}

export function formatMoney(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ''
  }

  return moneyFormatter.format(value)
}

export function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value || ''
}

export function toNumber(value: number | string): number {
  const parsedValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(parsedValue) ? parsedValue : 0
}
