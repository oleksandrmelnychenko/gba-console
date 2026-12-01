import { translate } from '../../../shared/i18n/translate'
import { reuseSaleSnapshot } from '../../sales-ukraine/saleSnapshot'
import type { SalesUkraineSale } from '../../sales-ukraine/types'
import type {
  SalesOnlineShopOrderItem,
  SalesOnlineShopSale,
  SalesOnlineShopStatusFilter,
} from '../types'

export function asUkraineSale(sale: SalesOnlineShopSale): SalesUkraineSale {
  return sale as unknown as SalesUkraineSale
}

export type SalesOnlineShopSaleWithDelivery = SalesOnlineShopSale & {
  CustomersOwnTtn?: { Number?: string } | null
  DeliveryRecipient?: { FullName?: string; MobilePhone?: string } | null
  DeliveryRecipientAddress?: { City?: string; Department?: string; Value?: string } | null
}

type SalesOnlineShopClientWithRoot = NonNullable<SalesOnlineShopSale['ClientAgreement']>['Client'] & {
  RootClient?: {
    FirstName?: string
    FullName?: string
    LastName?: string
  }
}

export const STATUS_OPTIONS: Array<{ label: string; value: SalesOnlineShopStatusFilter }> = [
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
  New: 'green',
  OrderClosed: 'gray',
  Packaged: 'orange',
  Packaging: 'orange',
  Received: 'teal',
  Shipping: 'cyan',
  TransporterChanged: 'blue',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  0: 'Неоплаченно',
  1: 'Оплачено',
  2: 'Оплачено',
  3: 'Оплачено частково',
  'unknown-retail-payment': 'Статус оплати невідомий',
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
  TransporterChanged: 'Редаговані перевізники',
}

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const rowDateFormatter = new Intl.DateTimeFormat('uk-UA')
const rowTimeFormatter = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' })

export function getTotalRows(sales: SalesOnlineShopSale[]): number {
  for (const sale of sales) {
    const total = getNumber(sale.TotalRowsQty)

    if (total) {
      return total
    }
  }

  return sales.length
}

export function getSaleDate(sale: SalesOnlineShopSale): Date | null {
  return parseDate(sale.ChangedToInvoice || sale.Updated || sale.Created || sale.FromDate)
}

export function getSaleClientName(sale: SalesOnlineShopSale): string {
  const client = sale.ClientAgreement?.Client

  return (
    client?.FullName?.trim()
    || [client?.LastName, client?.FirstName, client?.MiddleName].filter(Boolean).join(' ').trim()
    || client?.MobileNumber?.trim()
    || ''
  )
}

export function getSaleClientDisplayName(sale: SalesOnlineShopSale): string {
  const baseName = getSaleClientName(sale)
  const root = (sale.ClientAgreement?.Client as SalesOnlineShopClientWithRoot | undefined)?.RootClient
  const rootName =
    root?.FullName?.trim()
    || [root?.LastName, root?.FirstName].filter(Boolean).join(' ').trim()

  return [rootName, baseName].filter(Boolean).join(' / ') || baseName
}

export function getRetailClientDetails(sale: SalesOnlineShopSale): { name: string; phone: string } {
  const retailClient = sale.RetailClient
  const phone = (retailClient?.PhoneNumber || retailClient?.Phone || '').trim()
  const name =
    retailClient?.Name
    || retailClient?.FullName
    || [retailClient?.LastName, retailClient?.FirstName].filter(Boolean).join(' ').trim()

  return { name: name.trim(), phone }
}

export function getRetailClientLine(sale: SalesOnlineShopSale): string {
  const { name, phone } = getRetailClientDetails(sale)

  return [phone, name].filter(Boolean).join(' - ')
}

export function getSaleUserName(sale: SalesOnlineShopSale): string {
  const user = sale.UpdateUser || sale.User
  const surnameFirst = [user?.LastName, user?.FirstName].filter(Boolean).join(' ').trim()

  return (
    surnameFirst
    || user?.FullName?.trim()
    || user?.Name?.trim()
    || user?.Abbreviation?.trim()
    || ''
  )
}

export function getSaleStatusKey(sale: SalesOnlineShopSale): string {
  const status = sale.BaseLifeCycleStatus?.SaleLifeCycleType

  if (typeof status === 'number') {
    return lifecycleStatusFromNumber(status)
  }

  return String(status || sale.BaseLifeCycleStatus?.Name || '')
}

export function resolveRealtimeSale(payload: unknown): { NetUid?: string; SaleNumber?: { Value?: string } } | null {
  if (!payload || typeof payload !== 'object') {
    return null
  }

  const record = payload as { Sale?: unknown }
  const sale = record.Sale && typeof record.Sale === 'object' ? record.Sale : payload

  return sale as { NetUid?: string; SaleNumber?: { Value?: string } }
}

export function getSaleStatusLabel(sale: SalesOnlineShopSale): string {
  const statusKey = getSaleStatusKey(sale)

  return translate(STATUS_LABELS[statusKey] || sale.BaseLifeCycleStatus?.Name || displayValue(statusKey))
}

export function getPaymentStatusLabel(sale: SalesOnlineShopSale): string {
  const key = getPaymentStatusKey(sale)

  return translate(PAYMENT_STATUS_LABELS[key] || sale.BaseSalePaymentStatus?.Name || '')
}

export function isUnpaidSale(sale: SalesOnlineShopSale): boolean {
  return getPaymentStatusKey(sale) === '0'
}

export function getPaymentStatusKey(sale: SalesOnlineShopSale): string {
  const accountingStatus = getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)
  const receiptPaid = getNumber(sale.RetailPaidAmountUah)
  const accountingPaid = getNumber(sale.RetailAccountingPaidAmountUah)

  if (!sale.RetailClient) {
    return accountingStatus
  }

  if ((receiptPaid != null && receiptPaid < 0) || (accountingPaid != null && accountingPaid < 0)) {
    return 'unknown-retail-payment'
  }

  if (['1', '2', '4'].includes(accountingStatus)) {
    return accountingStatus
  }

  const paid = (receiptPaid ?? 0) + (accountingPaid ?? 0)

  if (paid <= 0) {
    return accountingStatus
  }

  const totalUah = getSaleCurrencyCode(sale) === 'UAH'
    ? getNumber(sale.TotalAmountLocal)
    : getNumber(sale.TotalAmountEurToUah)

  if (totalUah == null || totalUah <= 0) {
    return 'unknown-retail-payment'
  }

  return Math.round(paid * 100) >= Math.round(totalUah * 100) ? '1' : '3'
}

export function getPaymentStatusColor(sale: SalesOnlineShopSale): string | undefined {
  switch (getPaymentStatusKey(sale)) {
    case '0':
      return 'red'
    case '1':
      return 'green'
    case '3':
      return 'orange'
    default:
      return undefined
  }
}

function getPaymentStatusTone(sale: SalesOnlineShopSale): string {
  switch (getPaymentStatusKey(sale)) {
    case '0':
      return 'danger'
    case '1':
    case '2':
      return 'success'
    case '3':
      return 'warning'
    case '4':
      return 'info'
    default:
      return 'neutral'
  }
}

export function getSaleStatusPillClass(sale: SalesOnlineShopSale): string {
  return getPillClassFromColor(STATUS_COLORS[getSaleStatusKey(sale)])
}

export function getPaymentStatusPillClass(sale: SalesOnlineShopSale): string {
  return getPillClassFromTone(getPaymentStatusTone(sale))
}

function getPillClassFromTone(tone: string): string {
  switch (tone) {
    case 'danger':
      return 'is-red'
    case 'success':
      return 'is-green'
    case 'warning':
      return 'is-orange'
    case 'info':
      return ''
    default:
      return 'is-gray'
  }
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

export function getRetailPaymentSuffix(sale: SalesOnlineShopSale): string {
  if (!sale.RetailClient) {
    return ''
  }

  return sale.IsFullPayment ? ' (ПО)' : ' (ЧО)'
}

export function getSaleCurrencyCode(sale: SalesOnlineShopSale): string {
  return sale.ClientAgreement?.Agreement?.Currency?.Code || ''
}

function isNonVatEurAgreement(sale: SalesOnlineShopSale): boolean {
  return !sale.ClientAgreement?.Agreement?.WithVATAccounting && getSaleCurrencyCode(sale) === 'EUR'
}

export function getSecondaryAmount(sale: SalesOnlineShopSale): number | null {
  return isNonVatEurAgreement(sale) ? getNumber(sale.TotalAmountEurToUah) : getNumber(sale.TotalAmount)
}

export function getSecondaryAmountCode(sale: SalesOnlineShopSale): string {
  return isNonVatEurAgreement(sale) ? 'UAH' : 'EUR'
}

export function getSaleUahRate(sale: SalesOnlineShopSale): number | null {
  const currencyCode = getSaleCurrencyCode(sale)

  if (currencyCode === 'UAH') {
    return null
  }

  const primaryAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const uahAmount = getNumber(sale.TotalAmountEurToUah)

  return primaryAmount && uahAmount ? uahAmount / primaryAmount : null
}

export function getOrderItemUahAmount(
  item: SalesOnlineShopOrderItem,
  primaryAmount: number | null,
  uahRate?: number | null,
): number | null {
  const directAmount = getNumber(item.TotalAmountEurToUah)

  if (directAmount != null && (directAmount > 0 || primaryAmount === 0)) {
    return directAmount
  }

  return primaryAmount != null && uahRate ? primaryAmount * uahRate : null
}

export function isNewOrPackagingStatus(sale: SalesOnlineShopSale): boolean {
  const status = sale.BaseLifeCycleStatus?.SaleLifeCycleType

  return isStatusType(status, 0) || isStatusType(status, 1)
}

function getStatusTypeKey(value: number | string | null | undefined): string {
  return value === null || typeof value === 'undefined' ? '' : String(value)
}

function isStatusType(value: number | string | null | undefined, expected: number): boolean {
  return getStatusTypeKey(value) === String(expected)
}

export function getOrderItemCount(sale: SalesOnlineShopSale): number {
  return sale.Order?.OrderItems?.length || getNumber(sale.TotalPositions) || 0
}

export function needsSaleDetails(sale: SalesOnlineShopSale): boolean {
  return sale.HasDetails === false || !Array.isArray(sale.Order?.OrderItems)
}

export function mergeExpandedSaleDetails(
  next: SalesOnlineShopSale[],
  previous: SalesOnlineShopSale[],
  expandedKeys: Set<string>,
): { sales: SalesOnlineShopSale[]; rehydrate: string[] } {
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

export function replaceSaleInList(sales: SalesOnlineShopSale[], nextSale: SalesOnlineShopSale): SalesOnlineShopSale[] {
  return sales.map((sale) =>
    isSameSale(sale, nextSale)
      ? (reuseSaleSnapshot(
          sale as unknown as SalesUkraineSale,
          nextSale as unknown as SalesUkraineSale,
        ) as unknown as SalesOnlineShopSale)
      : sale,
  )
}

function isSameSale(left: SalesOnlineShopSale, right: SalesOnlineShopSale): boolean {
  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  return Boolean(left.Id && right.Id && left.Id === right.Id)
}

export function getOrderItemProductName(item: SalesOnlineShopOrderItem): string {
  return item.Product?.NameUA || item.Product?.Name || ''
}

export function getOrderItemProductCode(item: SalesOnlineShopOrderItem): string {
  return item.Product?.VendorCode || item.Product?.Articul || item.Product?.MainOriginalNumber || ''
}

export function getSaleTransporterName(sale: SalesOnlineShopSale): string {
  return sale.Transporter?.Name || sale.Transporter?.Title || ''
}

export function getSaleDeliveryAddress(sale: SalesOnlineShopSale): string {
  const address = (sale as SalesOnlineShopSaleWithDelivery).DeliveryRecipientAddress

  return [address?.City, address?.Department, address?.Value].filter(Boolean).join(', ')
}

function lifecycleStatusFromNumber(status: number): string {
  switch (status) {
    case 0:
      return 'New'
    case 1:
      return 'Packaging'
    case 2:
      return 'Packaged'
    case 3:
      return 'Shipping'
    case 4:
      return 'Received'
    case 5:
      return 'Await'
    case 100:
      return 'OrderClosed'
    case 101:
      return 'TransporterChanged'
    case 102:
      return 'InvoiceChanged'
    default:
      return String(status)
  }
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
    return value.trim()
  }

  return ''
}
