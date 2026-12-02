import { formatLocalDate, formatLocalInputDateTime } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import type { AccountingCashFlowHeadItem } from '../../accounting-cash-flow/types'
import {
  TaskStatusValue,
  type AccountingTypeValue,
  type AvailablePaymentAccountingCashFlow,
  type AvailablePaymentDocument,
  type AvailablePaymentMovement,
  type AvailablePaymentOrderSummary,
  type AvailablePaymentRegister,
  type AvailablePaymentTaskModel,
  type AvailablePaymentTaskRow,
  type AvailablePaymentsOrganization,
  type GroupedPaymentTask,
  type SupplyPaymentTask,
} from '../types'

export const COMPACT_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

export const SEARCH_DEBOUNCE_MS = 300

const dateFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short' })
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' })

export type AvailablePaymentsDetailDrawerProps = {
  filesByTaskId: Record<string, File[]>
  group: GroupedPaymentTask | null
  markedModels: AvailablePaymentTaskModel[]
  markedTaskIds: string[]
  outcomeRequest: {
    key: number
    models: AvailablePaymentTaskModel[]
  } | null
  typePaymentTask: AccountingTypeValue
  onChanged: () => void
  onClearMarked: () => void
  onClose: () => void
  onFilesChanged: (taskId: string, files: File[]) => void
  onTaskUpdated: (taskId: string, task: SupplyPaymentTask) => void
  onToggleMarked: (model: AvailablePaymentTaskModel) => void
}

export type OutcomeFormState = {
  amount: number
  comment: string
  customNumber: string
  date: string
  exchangeRate: number
  isAccounting: boolean
  isManagementAccounting: boolean
  movementSearch: string
  movementValue: string
  organizationValue: string
  paymentPurpose: string
  registerValue: string
  selectedCurrencyValue: string
  time: string
  vatRate: number
}

export type CashFlowState = {
  data: AvailablePaymentAccountingCashFlow | null
  error: string | null
  isLoading: boolean
}

export type CashFlowFilters = {
  from: string
  to: string
}

export type OutcomeOpenOptions = {
  requireDocuments?: boolean
}

export type TaskDetailTab = 'cash-flow' | 'invoice' | 'payment' | 'transfer'

export type AvailablePaymentCashFlowTableItem = {
  id: string
  CurrentBalance?: number
  CurrentValue?: number
  FromDate?: string
  IsCreditValue?: boolean
  Name?: string
  Number?: string
  OrganizationName?: string
  Type?: number
  source: AccountingCashFlowHeadItem
}

export type AvailablePaymentCashFlowSummary = {
  beforeInAmount?: number
  beforeOutAmount?: number
  beforeBalance?: number
  afterInAmount?: number
  afterOutAmount?: number
  closingBalance?: number
}

export type DataRecord = Record<string, unknown>

export function getTaskDetailTabs(
  model: AvailablePaymentTaskModel,
  canOpenCashFlow = true,
  canUsePayment = true,
): TaskDetailTab[] {
  const tabs: TaskDetailTab[] =
    model.serviceAgreementNetId && canOpenCashFlow
      ? ['invoice', 'cash-flow']
      : ['invoice']

  if (model.task.TaskStatus === TaskStatusValue.Done) {
    return [...tabs, 'transfer']
  }

  if (model.isUnsupported) {
    return tabs
  }

  return canUsePayment ? [...tabs, 'payment'] : tabs
}

export function resolveTaskDetailTab(
  model: AvailablePaymentTaskModel,
  tab?: string | null,
  canOpenCashFlow = true,
  canUsePayment = true,
): TaskDetailTab {
  const tabs = getTaskDetailTabs(model, canOpenCashFlow, canUsePayment)

  return tabs.includes(tab as TaskDetailTab) ? tab as TaskDetailTab : 'invoice'
}

export function getTaskDetailTabLabel(tab: TaskDetailTab, t: (key: string) => string): string {
  if (tab === 'cash-flow') {
    return t('Рух коштів')
  }

  if (tab === 'payment') {
    return t('Оплата')
  }

  if (tab === 'transfer') {
    return t('Переказ')
  }

  return t('Рахунок')
}

export function getTransferOrderTypeLabel(order: AvailablePaymentOrderSummary, t: (key: string) => string): string {
  const registerType = order.PaymentCurrencyRegister?.PaymentRegister?.Type ?? order.PaymentRegister?.Type

  if (registerType === 0) {
    return t('Видатковий касовий ордер')
  }

  if (registerType === 2) {
    return t('Видатковий банківський ордер')
  }

  return t('Видатковий картковий ордер')
}

export function getCashFlowStatusClassName(color: string): string {
  if (color === 'green') {
    return 'is-green'
  }

  if (color === 'red') {
    return 'is-red'
  }

  if (color === 'yellow' || color === 'orange') {
    return 'is-orange'
  }

  return 'is-gray'
}

export function cashFlowSummaryBalanceClassName(value?: number): string {
  return [
    'available-payment-cash-flow-table__summary-value',
    typeof value === 'number' && value < 0 ? 'is-negative' : '',
  ].filter(Boolean).join(' ')
}

export function toCashFlowTableItem(row: DataRecord, index: number): AvailablePaymentCashFlowTableItem {
  const number = stringOrUndefined(readUnknown(row, ['Number', 'CustomNumber']))
  const name = stringOrUndefined(readUnknown(row, ['Name', 'Type', 'OperationTypeName']))

  return {
    id: `${number || name || 'cash-flow'}-${index}`,
    CurrentBalance: readUnknownNumber(row, ['CurrentBalance']),
    CurrentValue: readUnknownNumber(row, ['CurrentValue', 'Amount', 'Total', 'GrossPrice']),
    FromDate: readUnknownDateString(row, ['FromDate', 'Date', 'Created']),
    IsCreditValue: readUnknown(row, ['IsCreditValue']) === true,
    Name: name,
    Number: number,
    OrganizationName: stringOrUndefined(readUnknown(row, ['OrganizationName'])),
    Type: readUnknownNumber(row, ['Type']),
    source: row as AccountingCashFlowHeadItem,
  }
}

export function extractCashFlowSummary(
  data: AvailablePaymentAccountingCashFlow | null,
  items: AvailablePaymentCashFlowTableItem[],
): AvailablePaymentCashFlowSummary {
  const record = asRecord(data)

  return {
    afterInAmount: record ? readUnknownNumber(record, ['AfterRangeInAmount']) : undefined,
    afterOutAmount: record ? readUnknownNumber(record, ['AfterRangeOutAmount']) : undefined,
    beforeBalance: record ? readUnknownNumber(record, ['BeforeRangeBalance']) : undefined,
    beforeInAmount: record ? readUnknownNumber(record, ['BeforeRangeInAmount']) : undefined,
    beforeOutAmount: record ? readUnknownNumber(record, ['BeforeRangeOutAmount']) : undefined,
    closingBalance: items.at(-1)?.CurrentBalance,
  }
}

export function getDocumentKey(document: AvailablePaymentDocument, index: number): string {
  return String(
    document.NetUid ||
      document.Id ||
      document.FileName ||
      getDocumentUrl(document) ||
      document.Name ||
      `document-${index}`,
  )
}

export function getDocumentUrl(document: AvailablePaymentDocument): string | undefined {
  return (
    document.DocumentUrl ||
    document.DocumentURL ||
    document.PdfDocumentURL ||
    document.PdfDocumentUrl ||
    document.URL ||
    document.Url ||
    document.url
  )
}

export function mergeLocalFiles(currentFiles: File[], nextFiles: File[]): File[] {
  const filesByKey = new Map(currentFiles.map((file) => [getLocalFileKey(file), file]))

  nextFiles.forEach((file) => filesByKey.set(getLocalFileKey(file), file))

  return Array.from(filesByKey.values())
}

export function getLocalFileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
}

export function buildTaskWithDocumentChanges(
  model: AvailablePaymentTaskModel,
  files: File[],
): SupplyPaymentTask {
  return {
    ...model.task,
    SupplyPaymentTaskDocuments: [
      ...(model.task.SupplyPaymentTaskDocuments || []),
      ...files.map((file) => ({
        ContentType: file.type,
        FileName: file.name,
      })),
    ],
  }
}

export function uniqueOutcomeModels(models: AvailablePaymentTaskModel[]): AvailablePaymentTaskModel[] {
  const modelsByTaskKey = new Map<string, AvailablePaymentTaskModel>()

  for (const model of models) {
    const taskKey = getOutcomeTaskKey(model)

    if (!modelsByTaskKey.has(taskKey)) {
      modelsByTaskKey.set(taskKey, model)
    }
  }

  return Array.from(modelsByTaskKey.values())
}

function getOutcomeTaskKey(model: AvailablePaymentTaskModel): string {
  return String(model.task.NetUid || model.task.Id || model.id)
}

export function getInvoiceRowKey(model: AvailablePaymentTaskModel, row: AvailablePaymentTaskRow, rowIndex: number): string {
  return `${model.id}-${rowIndex}-${row.number || row.name || ''}-${row.serviceNumber || ''}`
}

export function getAvailableOrganizations(
  models: AvailablePaymentTaskModel[],
  registers: AvailablePaymentRegister[],
): AvailablePaymentsOrganization[] {
  const modelOrganizations = models
    .map((model) => model.organization)
    .filter((organization): organization is AvailablePaymentsOrganization => Boolean(organization))
  const organizations = modelOrganizations.length > 0
    ? modelOrganizations
    : registers
        .map((register) => register.Organization)
        .filter((organization): organization is AvailablePaymentsOrganization => Boolean(organization))
  const seen = new Set<string>()

  return organizations.filter((organization) => {
    const value = getEntityValue(organization)

    if (!value || seen.has(value)) {
      return false
    }

    seen.add(value)
    return true
  })
}

export function selectOutcomeDefaults(
  current: OutcomeFormState,
  models: AvailablePaymentTaskModel[],
  registers: AvailablePaymentRegister[],
): OutcomeFormState {
  const organizations = getAvailableOrganizations(models, registers)
  const organization = organizations.find((item) => getEntityValue(item) === current.organizationValue) || organizations[0] || null
  const register = selectDefaultRegister(registers, organization)
  const currencyRegister = register?.PaymentCurrencyRegisters?.[0] || null

  return {
    ...current,
    organizationValue: organization ? getEntityValue(organization) : '',
    registerValue: register ? getEntityValue(register) : '',
    selectedCurrencyValue: currencyRegister ? getEntityValue(currencyRegister) : '',
  }
}

export function selectDefaultRegister(
  registers: AvailablePaymentRegister[],
  organization: AvailablePaymentsOrganization | null,
): AvailablePaymentRegister | null {
  const filtered = registers.filter((register) => isRegisterForOrganization(register, organization))

  return filtered.find((register) => register.IsMain) || filtered[0] || null
}

export function isRegisterForOrganization(
  register: AvailablePaymentRegister,
  organization: AvailablePaymentsOrganization | null,
): boolean {
  if (!organization) {
    return true
  }

  if (typeof register.OrganizationId === 'number' && typeof organization.Id === 'number') {
    return register.OrganizationId === organization.Id
  }

  if (register.Organization) {
    return getEntityValue(register.Organization) === getEntityValue(organization)
  }

  return false
}

export function createInitialOutcomeForm(models: AvailablePaymentTaskModel[] = []): OutcomeFormState {
  const now = new Date()
  const uniqueModels = uniqueOutcomeModels(models)

  return {
    amount: uniqueModels.reduce((total, model) => total + getModelPaymentAmount(model), 0),
    comment: '',
    customNumber: '',
    date: formatLocalDate(now),
    exchangeRate: 0,
    isAccounting: false,
    isManagementAccounting: false,
    movementSearch: '',
    movementValue: '',
    organizationValue: uniqueModels[0]?.organization ? getEntityValue(uniqueModels[0].organization) : '',
    paymentPurpose: '',
    registerValue: '',
    selectedCurrencyValue: '',
    time: toTimeValue(now),
    vatRate: 0,
  }
}

export function getModelPaymentAmount(model: AvailablePaymentTaskModel): number {
  return model.paymentAmount ?? model.grossPrice ?? 0
}

export function calculateVatAmount(amount: number, vatRate: number): number {
  if (!vatRate || vatRate <= 0) {
    return 0
  }

  return Math.round((amount * vatRate / (100 + vatRate)) * 100) / 100
}

export function extractCashFlowRows(data: AvailablePaymentAccountingCashFlow | null): DataRecord[] {
  if (!data) {
    return []
  }

  const collection = Array.isArray(data.Collection)
    ? data.Collection
    : Array.isArray(data.Items)
      ? data.Items
      : Array.isArray(data.Data)
        ? data.Data
        : Array.isArray(data.AccountingCashFlowHeadItems)
          ? data.AccountingCashFlowHeadItems
          : []

  return collection.map(asRecord).filter((row): row is DataRecord => Boolean(row))
}

function asRecord(value: unknown): DataRecord | null {
  return value && typeof value === 'object' ? (value as DataRecord) : null
}

function readUnknown(record: DataRecord, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== null && typeof record[key] !== 'undefined') {
      return record[key]
    }
  }

  return undefined
}

function readUnknownNumber(record: DataRecord, keys: string[]): number | undefined {
  return readFiniteNumber(readUnknown(record, keys))
}

function readUnknownDate(record: DataRecord, keys: string[]): Date | string | undefined {
  const value = readUnknown(record, keys)

  return value instanceof Date || typeof value === 'string' ? value : undefined
}

function readUnknownDateString(record: DataRecord, keys: string[]): string | undefined {
  const value = readUnknownDate(record, keys)

  if (value instanceof Date) {
    return value.toISOString()
  }

  return value
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined
}

export function readFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }

  if (typeof value === 'string' && value.trim()) {
    const normalized = Number(value.replace(/\s/g, '').replace(',', '.'))

    return Number.isFinite(normalized) ? normalized : undefined
  }

  return undefined
}

export function getEntityValue(entity?: { Id?: number; NetUid?: string } | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

export function getPaymentMovementLabel(movement?: AvailablePaymentMovement | null): string {
  return movement?.OperationName || movement?.Name || getEntityValue(movement)
}

export function findPaymentMovementByLabel(
  movements: AvailablePaymentMovement[],
  label: string,
): AvailablePaymentMovement | null {
  const normalizedLabel = normalizeSearchLabel(label)

  if (!normalizedLabel) {
    return null
  }

  return movements.find((movement) => normalizeSearchLabel(getPaymentMovementLabel(movement)) === normalizedLabel) || null
}

export function includeEntity<T extends { Id?: number; NetUid?: string }>(entities: T[], entity: T | null): T[] {
  if (!entity) {
    return entities
  }

  const value = getEntityValue(entity)

  if (!value || entities.some((item) => getEntityValue(item) === value)) {
    return entities
  }

  return [entity, ...entities]
}

function normalizeSearchLabel(value: string): string {
  return value.trim().toLocaleLowerCase('uk-UA')
}

export function toQueryDate(value: string): string {
  return formatLocalInputDateTime(value)
}

function getDateShiftedByDays(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  return formatLocalDate(date)
}

export function createDefaultCashFlowFilters(): CashFlowFilters {
  return {
    from: getDateShiftedByDays(-30),
    to: formatLocalDate(new Date()),
  }
}

export function getDateRangeError(fromDate: string, toDate: string): string | null {
  if (!fromDate || !toDate) {
    return 'Вкажіть період'
  }

  if (fromDate > toDate) {
    return 'Дата початку не може бути пізніше дати завершення'
  }

  return null
}

export function toIsoDateTime(dateValue: string, timeValue: string): string {
  return formatLocalInputDateTime(dateValue, timeValue)
}

function toTimeValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}

export function toNumber(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value.replace(',', '.'))

  return Number.isFinite(parsed) ? parsed : 0
}

export function formatDate(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}

export function formatDateTime(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateTimeFormatter.format(date)
}

export function formatAmount(value?: number): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '-'
  }

  return value.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function displayValue(value: unknown): string {
  if (value === null || typeof value === 'undefined' || value === '') {
    return '-'
  }

  return String(value)
}
