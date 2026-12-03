import { translate } from '../../../shared/i18n/translate'
import {
  confirmSalesUkraineSaleAuditHistory,
  getSalesUkraineSaleAuditInvoiceDocument,
  getSalesUkraineSaleAuditShiftedDocument,
} from '../../../shared/sale-audit/saleAuditApi'
import {
  addSalesUkraineConsignmentNoteSetting,
  getSalesUkraineConsignmentNoteSettings,
  printSalesUkraineConsignmentNoteDocument,
  removeSalesUkraineConsignmentNoteSetting,
  updateSalesUkraineConsignmentNoteSetting,
} from '../api/salesUkraineApi'
import { reuseSaleSnapshot } from '../saleSnapshot'
import {
  getSaleLifecycleStatusKey,
  getStatusTypeKey,
  isDiscountEditableSaleLifecycle,
  isPackingAcceptanceSaleLifecycle,
  isStatusType,
} from '../saleStatus'
import type { SalesUkraineSale, SalesUkraineStatusFilter } from '../types'

export const SALES_UKRAINE_AUDIT_DOCUMENT_API = {
  confirm: confirmSalesUkraineSaleAuditHistory,
  getInvoice: getSalesUkraineSaleAuditInvoiceDocument,
  getShifted: getSalesUkraineSaleAuditShiftedDocument,
}

export const SALES_UKRAINE_CONSIGNMENT_NOTE_API = {
  add: addSalesUkraineConsignmentNoteSetting,
  getAll: getSalesUkraineConsignmentNoteSettings,
  print: printSalesUkraineConsignmentNoteDocument,
  remove: removeSalesUkraineConsignmentNoteSetting,
  update: updateSalesUkraineConsignmentNoteSetting,
}

// Column order matches the `.sales-grid-head` / `.sales-grid-row` cells 1:1.
// Fluid by default (minmax + fr) so the grid fills the width; each column can be
// dragged to a fixed px width via its header handle (useGridColumnResize).
// Data columns are sized to their content so the client column (1fr) absorbs
// all remaining width and shows the full name. Any column can still be dragged.
export const SALES_GRID_DEFAULT_COLUMNS = [
  'minmax(280px, 1fr)',
  '120px',
  '118px',
  '90px',
  '54px',
  '78px',
  '118px',
  '104px',
  '150px',
]

export const SALES_GRID_HEAD_LABELS = [
  'Продаж / клієнт',
  'Сума',
  'Дод. сума',
  'ПДВ',
  'Поз.',
  'Знижка',
  'Перевізник',
  'Документи',
  'Статус',
]

export const SALES_PAGE_SIZE_OPTIONS = ['20', '40', '60', '100']

export type FloatingMenuAnchor = {
  left: number
  top: number
}

export type SaleDocumentsMenuState = {
  anchor: FloatingMenuAnchor
  opened: boolean
  sale: SalesUkraineSale
}

export type SaleRowActionsMenuState = {
  anchor: FloatingMenuAnchor
  sale: SalesUkraineSale
}

export type FilterDraft = {
  clientId: string
  forEcommerce: boolean
  from: string
  onlyMine: boolean
  organisationIds: string[]
  status: SalesUkraineStatusFilter
  to: string
  value: string
}

export type ConfirmState = {
  color?: string
  confirmLabel: string
  message: string
  onConfirm: () => Promise<void>
  title: string
}

export const STATUS_VALUES = [
  'all',
  'New',
  'Packaging',
  'InvoiceChanged',
  'TransporterChanged',
  'OrderClosed',
] as const

export const STATUS_OPTIONS: Array<{ label: string; value: SalesUkraineStatusFilter }> = [
  { value: 'all', label: 'Усі' },
  { value: 'New', label: 'Нові' },
  { value: 'Packaging', label: 'Пакування' },
  { value: 'InvoiceChanged', label: 'Змінено рахунок' },
  { value: 'TransporterChanged', label: 'Змінено перевізника' },
  { value: 'OrderClosed', label: 'Закриті' },
]

const STATUS_COLORS: Record<string, string> = {
  Await: 'yellow',
  InvoiceChanged: 'blue',
  New: 'orange', // Рахунок
  OrderClosed: 'gray',
  Packaged: 'green', // Накладна
  Packaging: 'green', // Накладна
  Received: 'teal',
  Shipping: 'cyan',
  TransporterChanged: 'blue',
}

const STATUS_LABELS: Record<string, string> = {
  Await: 'Очікування',
  InvoiceChanged: 'Редаговані накладні',
  New: 'Рахунок',
  OrderClosed: 'Закриті рахунки',
  Packaged: 'Накладна',
  Packaging: 'Накладна',
  Received: 'Отримано',
  Shipping: 'Відправлено',
  TransporterChanged: 'Історія змін перевізника',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  0: 'Неоплачено',
  1: 'Оплачено',
  2: 'Оплачено',
  3: 'Оплачено частково',
  4: 'Повернення',
}

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})
const compactPercentFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
})

// Module-level formatters: toLocale* built a fresh Intl.DateTimeFormat per call
// per row per render (the same pattern amountFormatter already follows).
const rowDateFormatter = new Intl.DateTimeFormat('uk-UA')
const rowTimeFormatter = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' })

export const SALES_FILTER_COMBOBOX_PROPS = {
  classNames: {
    dropdown: 'sales-filter-dropdown',
    option: 'sales-filter-dropdown-option',
    options: 'sales-filter-dropdown-options',
  },
  position: 'bottom-start' as const,
  width: 'max-content',
}

export const SALES_FILTER_SCROLL_AREA_PROPS = {
  offsetScrollbars: false as const,
}

export function getSaleActionAvailability(
  sale: SalesUkraineSale,
  {
    canEditSale,
    canOpenDeliveryDetails = true,
    canPrintConsignmentNote = true,
    canUnlock,
    canViewAudit = true,
    canWillNotShip,
    canExportBeforePacking,
  }: {
    canEditSale: boolean
    canOpenDeliveryDetails?: boolean
    canPrintConsignmentNote?: boolean
    canUnlock: boolean
    canViewAudit?: boolean
    canWillNotShip: boolean
    canExportBeforePacking: boolean
  },
) {
  const positions = getOrderItemCount(sale)
  const lifecycleStatusKey = getSaleStatusKey(sale)
  const unpaid = isUnpaidSale(sale)
  const packingAcceptanceLifecycleEligible = isPackingAcceptanceSaleLifecycle(
    sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name,
  )
  const isPackaging = lifecycleStatusKey === 'Packaging' || lifecycleStatusKey === 'Packaged'
  const isBlockedFromPacking = !sale.IsImported && !sale.IsAcceptedToPacking
  // A strictly NotPaid sale that has already been received hides edit-act,
  // print, audit, and delivery actions. PartialPaid stays available.
  const hideEditActActions = lifecycleStatusKey === 'Received' && unpaid
  const hidePrintBlock =
    lifecycleStatusKey !== 'New'
    && isBlockedFromPacking
    && !canExportBeforePacking
  const showEdit = canEditSale && (sale.InputSaleMerges?.length ?? 0) === 0

  return {
    bangClickable: Boolean(sale.ChangedToInvoice) && canWillNotShip,
    hideEditActActions,
    hidePrintBlock,
    lifecycleStatusKey,
    positions,
    showBang: packingAcceptanceLifecycleEligible && isBlockedFromPacking,
    showEdit,
    showEditShift: showEdit && positions > 0 && !hideEditActActions,
    showOpenDeliveryDetails: canOpenDeliveryDetails && !hideEditActActions,
    showTtn: canPrintConsignmentNote && Boolean(sale.TransporterId) && isPackaging && !hidePrintBlock,
    showUnlock: canUnlock && Boolean(sale.IsLocked),
    showViewAudit: canViewAudit && !hideEditActActions,
    showWillNotShip:
      packingAcceptanceLifecycleEligible
      && canWillNotShip
      && isBlockedFromPacking,
    unpaid,
  }
}

export function hasAvailableSaleActions(
  sale: SalesUkraineSale,
  permissions: Parameters<typeof getSaleActionAvailability>[1],
) {
  const availability = getSaleActionAvailability(sale, permissions)

  return availability.showEdit
    || availability.showEditShift
    || availability.showOpenDeliveryDetails
    || availability.showTtn
    || availability.showUnlock
    || availability.showViewAudit
    || availability.showWillNotShip
}

export function getFloatingMenuAnchor(target: HTMLElement): FloatingMenuAnchor {
  const rect = target.getBoundingClientRect()

  return {
    left: rect.right,
    top: rect.bottom + 2,
  }
}

export function getTotalRows(sales: SalesUkraineSale[]): number {
  for (const sale of sales) {
    const total = getNumber(sale.TotalRowsQty)

    if (total) {
      return total
    }
  }

  return sales.length
}

export function getSaleDate(sale: SalesUkraineSale): Date | null {
  return parseDate(sale.ChangedToInvoice || sale.Updated || sale.Created || sale.FromDate)
}

function getSaleClientName(sale: SalesUkraineSale): string {
  const client = sale.ClientAgreement?.Client

  return (
    client?.FullName?.trim()
    || [client?.LastName, client?.FirstName, client?.MiddleName].filter(Boolean).join(' ').trim()
    || client?.MobileNumber?.trim()
    || ''
  )
}

export function getSaleClientDisplayName(sale: SalesUkraineSale): string {
  const baseName = getSaleClientName(sale)
  const root = sale.ClientAgreement?.Client?.RootClient

  if (!root) {
    return baseName
  }

  const rootName = root.FullName?.trim() || [root.LastName, root.FirstName].filter(Boolean).join(' ').trim()

  return rootName ? `${rootName} (${baseName})` : baseName
}

export function getRetailClientLine(sale: SalesUkraineSale): string {
  const retail = sale.RetailClient

  if (!retail) {
    return ''
  }

  return [retail.PhoneNumber?.trim(), retail.Name?.trim() || retail.FullName?.trim()].filter(Boolean).join(' - ')
}

export function getSaleUserName(sale: SalesUkraineSale): string {
  const user = sale.UpdateUser || sale.User
  // Always render a consistent «Прізвище Ім'я»: the backend FullName arrives in
  // mixed orders (sometimes Ім'я-По-батькові-Прізвище), so build it from the
  // structured fields and drop the patronymic. FullName/Name/abbr are fallbacks
  // only when surname+name are unavailable.
  const surnameFirst = [user?.LastName, user?.FirstName].filter(Boolean).join(' ').trim()

  return (
    surnameFirst
    || user?.FullName?.trim()
    || user?.Name?.trim()
    || user?.Abbreviation?.trim()
    || ''
  )
}

export function getSaleStatusKey(sale: SalesUkraineSale): string {
  return getSaleLifecycleStatusKey(sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name)
}

export function resolveRealtimeSale(payload: unknown): { NetUid?: string; SaleNumber?: { Value?: string } } | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const record = payload as { Sale?: unknown }
  const sale = record.Sale && typeof record.Sale === 'object' ? record.Sale : payload

  return sale as { NetUid?: string; SaleNumber?: { Value?: string } }
}

export function getSaleStatusLabel(sale: SalesUkraineSale): string {
  const statusKey = getSaleStatusKey(sale)
  const label = translate(STATUS_LABELS[statusKey] || sale.BaseLifeCycleStatus?.Name || displayValue(statusKey))

  return sale.IsVatSale ? `(${translate('ПДВ')}) ${label}` : label
}

export function getPaymentStatusLabel(sale: SalesUkraineSale): string {
  const key = getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)

  return translate(PAYMENT_STATUS_LABELS[key] || sale.BaseSalePaymentStatus?.Name || '')
}

function isUnpaidSale(sale: SalesUkraineSale): boolean {
  return isStatusType(sale.BaseSalePaymentStatus?.SalePaymentStatusType, 0)
}

export function getPaymentStatusColor(sale: SalesUkraineSale): string | undefined {
  switch (getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)) {
    case '0':
      return 'red'
    case '1':
      return 'green'
    case '2':
      return 'green'
    case '3':
      return 'orange'
    case '4':
      return 'blue'
    default:
      return undefined
  }
}

export function getSaleStatusPillClass(sale: SalesUkraineSale): string {
  return getPillClassFromColor(STATUS_COLORS[getSaleStatusKey(sale)])
}

function getPillClassFromColor(color?: string): string {
  switch (color) {
    case 'green':
    case 'teal':
      return 'is-green'
    case 'orange':
      return 'is-orange'
    case 'yellow':
      return 'is-yellow'
    case 'red':
      return 'is-red'
    case 'gray':
      return 'is-gray'
    default:
      return ''
  }
}

export function getRetailPaymentSuffix(sale: SalesUkraineSale): string {
  if (!sale.RetailClient) {
    return ''
  }

  return sale.IsFullPayment ? ' (ПО)' : ' (ЧО)'
}

export function getSaleCurrencyCode(sale: SalesUkraineSale): string {
  return sale.ClientAgreement?.Agreement?.Currency?.Code || ''
}

export function isNonVatEurAgreement(sale: SalesUkraineSale): boolean {
  return !sale.ClientAgreement?.Agreement?.WithVATAccounting && getSaleCurrencyCode(sale) === 'EUR'
}

export function getSecondaryAmount(sale: SalesUkraineSale): number | null {
  return isNonVatEurAgreement(sale) ? getNumber(sale.TotalAmountEurToUah) : getNumber(sale.TotalAmount)
}

export function getSecondaryAmountCode(sale: SalesUkraineSale): string {
  return isNonVatEurAgreement(sale) ? 'UAH' : 'EUR'
}

export function isNewOrPackagingStatus(sale: SalesUkraineSale): boolean {
  return isDiscountEditableSaleLifecycle(sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name)
}

export function getOrderItemCount(sale: SalesUkraineSale): number {
  return sale.Order?.OrderItems?.length || getNumber(sale.TotalPositions) || 0
}

function needsSaleDetails(sale: SalesUkraineSale): boolean {
  return sale.HasDetails === false
}

export function replaceSaleInList(sales: SalesUkraineSale[], nextSale: SalesUkraineSale): SalesUkraineSale[] {
  return sales.map((sale) => (isSameSale(sale, nextSale) ? reuseSaleSnapshot(sale, nextSale) : sale))
}

export function mergeExpandedSaleDetails(
  next: SalesUkraineSale[],
  previous: SalesUkraineSale[],
  expandedKeys: Set<string>,
): { sales: SalesUkraineSale[]; rehydrate: string[] } {
  const rehydrate: string[] = []

  const sales = next.map((sale) => {
    const key = String(sale.NetUid || sale.Id || '')

    if (!key || !expandedKeys.has(key) || !needsSaleDetails(sale)) {
      return sale
    }

    const prior = previous.find((item) => isSameSale(item, sale))

    if (!prior || needsSaleDetails(prior)) {
      return sale
    }

    if (sale.NetUid) {
      rehydrate.push(sale.NetUid)
    }

    return { ...sale, HasDetails: true, Order: prior.Order }
  })

  return { rehydrate, sales }
}

export function isSameSale(left: SalesUkraineSale, right: SalesUkraineSale): boolean {
  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  return Boolean(left.Id && right.Id && left.Id === right.Id)
}

export function getSaleTransporterName(sale: SalesUkraineSale): string {
  return (
    sale.Transporter?.Name
    || sale.Transporter?.Title
    || sale.UpdateDataCarrier?.[0]?.Transporter?.Name
    || sale.UpdateDataCarrier?.[0]?.Transporter?.Title
    || ''
  )
}

export function getTransporterImageUrl(sale: SalesUkraineSale): string {
  if (isSelfCheckoutTransporter(sale.Transporter) || isSelfCheckoutTransporter(sale.UpdateDataCarrier?.[0]?.Transporter)) {
    return ''
  }

  return sale.Transporter?.ImageUrl?.trim() || sale.UpdateDataCarrier?.[0]?.Transporter?.ImageUrl?.trim() || ''
}

function isSelfCheckoutTransporter(transporter: { CssClass?: string | null } | null | undefined): boolean {
  return transporter?.CssClass === 'self_checkout_item_class'
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value !== 'string' || !value) {
    return null
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    const dateOnly = new Date(year, month - 1, day)

    return Number.isNaN(dateOnly.getTime()) ? null : dateOnly
  }

  const parsed = new Date(value)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function formatDate(value: Date | null): string {
  return value ? rowDateFormatter.format(value) : ''
}

export function formatTime(value: Date | null): string {
  return value ? rowTimeFormatter.format(value) : ''
}

export function formatAmount(value: number | null): string {
  return typeof value === 'number' ? amountFormatter.format(value) : displayValue(value)
}

export function formatCompactPercent(value: number): string {
  return `${compactPercentFormatter.format(value)}%`
}

export function getBaseDiscountTooltip({
  averageBaseDiscount,
  partialAverageBaseDiscount,
  partialUniformBaseDiscount,
  t,
}: {
  averageBaseDiscount: number | null
  partialAverageBaseDiscount: number | null
  partialUniformBaseDiscount: number | null
  t: (value: string) => string
}): string {
  if (partialUniformBaseDiscount != null || partialAverageBaseDiscount != null) {
    return partialAverageBaseDiscount != null
      ? t('Середня базова знижка для частини позицій')
      : t('Базова знижка для частини позицій')
  }

  return averageBaseDiscount != null ? t('Середня базова знижка') : t('Базова знижка')
}

export function getNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value === 'string') {
    const parsed = Number(value)

    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

export function displayValue(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  if (typeof value === 'string') {
    return value.trim() || ''
  }

  return ''
}
