import { formatLocalDate } from '../../../shared/date/dateTime'
import { translate } from '../../../shared/i18n/translate'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import type { MovementHistoryProduct } from '../../../shared/ui/product-movement-history/ProductMovementHistoryDrawers'
import type { ProductCapitalization } from '../../product-capitalizations/types'
import { getActiveProductIncomeItems } from '../productIncomeDocumentItems'
import {
  getItemProductCode,
  getItemProductName,
} from '../productIncomeDocumentRows'
import { getProductIncomeDocumentSourceLink } from '../productIncomeDocumentSourceLink'
import type {
  NamedEntity,
  ProductIncomeDocument,
  ProductIncomeInfo,
  ProductIncomeItem,
} from '../types'

export const FILTER_STORAGE_KEY = 'documentsFilters'
export const PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE

export const DOCUMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['fromDate', 'number', 'type'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const ITEMS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const REMAININGS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['storage', 'productCode', 'productName'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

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

export type DocumentsListState = {
  documents: ProductIncomeDocument[]
  isLoading: boolean
  total?: number
}

export type CapitalizationOverviewItem = NonNullable<
  ProductCapitalization['ProductCapitalizationItems']
>[number]

export type ActReconciliationOverviewRow = {
  amount?: number
  comment?: string
  key: string
  netWeight?: number
  productName?: string
  qty?: number
  unitPrice?: number
  vendorCode?: string
}

export function getPrimaryProductIncomeSourceLink(
  document: ProductIncomeDocument,
): string | null {
  const sourceLink = getProductIncomeDocumentSourceLink(document)

  return sourceLink && sourceLink !== '/sales/return/client' ? sourceLink : null
}

export function mergeProductIncomeInfo(
  document: ProductIncomeDocument,
  info: ProductIncomeInfo | null,
): ProductIncomeDocument {
  if (!info) {
    return document
  }

  return {
    ...document,
    ...info,
    ProductIncomeItems: info.ProductIncomeItems?.length
      ? info.ProductIncomeItems
      : document.ProductIncomeItems,
  }
}

export function getCapitalizationNetUid(document: ProductIncomeDocument): string | null {
  const items = getActiveProductIncomeItems(document)
  const capitalization = items
    .map((item) => item.ProductCapitalizationItem?.ProductCapitalization)
    .find((value) => value?.NetUid)

  return capitalization?.NetUid || null
}

export function getDeferredOverviewNote(
  document: ProductIncomeDocument,
  t: (key: string) => string,
): string | null {
  const items = getActiveProductIncomeItems(document)

  if (items.some((item) => item.SupplyOrderUkraineItem?.SupplyOrderUkraine)) {
    return t('Огляд прихідного інвойса в Україну доступний у модулі замовлень')
  }

  return null
}

export function getMovementHistoryProductFromNamedEntity(
  entity?: NamedEntity | null,
): MovementHistoryProduct {
  return {
    Name: entity?.Name,
    NameUA: entity?.NameUA,
    NetUid: entity?.NetUid,
    VendorCode: entity?.VendorCode || entity?.Code,
  }
}

export function getSaleReturnIncomeItemKey(item: ProductIncomeItem): string {
  const saleReturnItem = item.SaleReturnItem

  return String(
    item.NetUid ||
      item.Id ||
      saleReturnItem?.SaleReturn?.NetUid ||
      saleReturnItem?.OrderItem?.Product?.NetUid ||
      saleReturnItem?.OrderItem?.Product?.VendorCode ||
      getItemProductCode(item) ||
      getItemProductName(item) ||
      saleReturnItem?.Comment ||
      '',
  )
}

export function getActReconciliationOverviewRows(
  document: ProductIncomeDocument,
): ActReconciliationOverviewRow[] {
  return getActiveProductIncomeItems(document).reduce<ActReconciliationOverviewRow[]>(
    (rows, item, index) => {
      const reconciliationItem = item.ActReconciliationItem

      if (!reconciliationItem) {
        return rows
      }

      const product = reconciliationItem.Product || item.Product

      rows.push({
        amount: reconciliationItem.TotalAmount,
        comment: reconciliationItem.Comment || item.Comment,
        key: getActReconciliationIncomeItemKey(item, index),
        netWeight: reconciliationItem.NetWeight,
        productName: product?.NameUA || product?.Name,
        qty: item.Qty,
        unitPrice: reconciliationItem.UnitPrice,
        vendorCode: product?.VendorCode || product?.Code,
      })

      return rows
    },
    [],
  )
}

function getActReconciliationIncomeItemKey(item: ProductIncomeItem, index: number): string {
  const reconciliationItem = item.ActReconciliationItem

  return String(
    item.NetUid ||
      item.Id ||
      reconciliationItem?.Product?.NetUid ||
      reconciliationItem?.Product?.VendorCode ||
      item.Product?.NetUid ||
      item.Product?.VendorCode ||
      index,
  )
}

export function getItemComment(item: ProductIncomeItem): string | undefined {
  return (
    item.Comment ||
    item.SaleReturnItem?.Comment ||
    item.ActReconciliationItem?.Comment ||
    item.SupplyOrderUkraineItem?.SupplyOrderUkraine?.Comment ||
    item.PackingListPackageOrderItem?.PackingList?.SupplyInvoice?.Comment ||
    item.ProductCapitalizationItem?.ProductCapitalization?.Comment
  )
}

export function sumRows<TItem>(
  items: TItem[],
  selector: (item: TItem) => number | undefined,
): number | undefined {
  const total = items.reduce((sum, item) => sum + (selector(item) || 0), 0)

  return total || undefined
}

export function getEntityName(entity?: NamedEntity | null): string | undefined {
  return (
    entity?.FullName ||
    entity?.NameUA ||
    entity?.Name ||
    entity?.LastName ||
    entity?.Number ||
    entity?.VendorCode
  )
}

export function formatDateTime(value?: string): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

export function formatAmount(value?: number): string {
  if (!isFiniteNumber(value)) {
    return '—'
  }

  return amountFormatter.format(value)
}

export function formatMoney(value?: number): string {
  if (!isFiniteNumber(value)) {
    return '—'
  }

  return moneyFormatter.format(value)
}

export function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—'
  }

  return value || '—'
}

export function getFilterError(dateFrom: string, dateTo: string): string | null {
  if (!dateFrom || !dateTo) {
    return translate('Оберіть діапазон дат')
  }

  if (dateFrom > dateTo) {
    return translate('Дата “Від” не може бути більшою за дату “До”')
  }

  return null
}

export function readStoredFilters(): { from: string; to: string; value: string } {
  if (typeof window === 'undefined') {
    return getDefaultFilters()
  }

  const defaults = getDefaultFilters()
  const storedValue = window.localStorage.getItem(FILTER_STORAGE_KEY)

  if (!storedValue) {
    return defaults
  }

  try {
    const payload = JSON.parse(storedValue) as {
      From?: string
      To?: string
      filterValue?: string
    }

    return {
      from: normalizeStoredDate(payload.From) || defaults.from,
      to: normalizeStoredDate(payload.To) || defaults.to,
      value: payload.filterValue || '',
    }
  } catch {
    return defaults
  }
}

export function writeStoredFilters(filters: { from: string; to: string; value: string }) {
  window.localStorage.setItem(
    FILTER_STORAGE_KEY,
    JSON.stringify({
      From: filters.from,
      To: filters.to,
      filterValue: filters.value,
    }),
  )
}

function normalizeStoredDate(value?: string): string | null {
  if (!value) {
    return null
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null
  }

  return formatLocalDate(date)
}

export function getDefaultFilters(): { from: string; to: string; value: string } {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 14)

  return {
    from: formatLocalDate(from),
    to: formatLocalDate(to),
    value: '',
  }
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}
