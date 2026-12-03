import { formatLocalDate } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import {
  addOrUpdateSaleSad,
  addOrUpdateSaleTaxFreePackList,
  assembleCartSadDocument,
  assembleCartTaxFreeDocument,
} from '../api/basketSupplyUkraineOrderApi'
import type {
  BasketSale,
  BasketSupplyDocumentState,
  BasketSupplyWorkflowTab,
  CartItemsTotals,
  Sad,
  SadTypeValue,
  SupplyOrderUkraineCartItem,
  SupplyOrderUkraineCartItemPriority,
  TaxFreePackList,
} from '../types'
import { SAD_TYPES, SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY } from '../types'

export type CartFilterState = {
  availability: 'all' | 'reserved' | 'available'
  priority: 'all' | '1' | '2' | '3'
  search: string
}

export type CreatedDocumentState = {
  kind: 'TaxFree' | 'SAD'
  netUid?: string
  number?: string
  sadType?: SadTypeValue
}

export const BASKET_CART_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['select', 'priority', 'vendorCode'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const BASKET_DESTINATION_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['select', 'vendorCode'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const BASKET_SALES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['date', 'number'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const EMPTY_NET_UID = '00000000-0000-0000-0000-000000000000'

export const EMPTY_TOTALS: CartItemsTotals = {
  TotalEuroAmount: 0,
  TotalPlnAmount: 0,
  TotalQty: 0,
  TotalWeight: 0,
}

export const MONO_STYLE = { fontFamily: 'var(--font-mono)', letterSpacing: 0 } as const

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const qtyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})

const shortDateFormatter = new Intl.DateTimeFormat('uk-UA')
const shortDateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'medium',
})

export async function createTaxFreeDocument(
  documentState: BasketSupplyDocumentState,
  notSentTaxFreePackLists: TaxFreePackList[],
  documentItems: SupplyOrderUkraineCartItem[],
): Promise<CreatedDocumentState> {
  const selectExisting = documentState.isSelectExistingDocument && notSentTaxFreePackLists.length > 0
  const selectedPackList = selectExisting
    ? findDocumentByNetUid(notSentTaxFreePackLists, documentState.existingTaxFreeNetUid)
    : null

  if (selectExisting && !selectedPackList) {
    throw new Error('TaxFree pack list is not selected')
  }

  const result = await assembleCartTaxFreeDocument({
    existingDocumentNetUid: selectedPackList?.NetUid,
    items: toDocumentAssemblyItems(documentItems),
  })

  return {
    kind: 'TaxFree',
    netUid: result?.NetUid,
    number: result?.Number,
  }
}

export async function createSadDocument(
  documentState: BasketSupplyDocumentState,
  notSentSads: Sad[],
  documentItems: SupplyOrderUkraineCartItem[],
): Promise<CreatedDocumentState> {
  const selectExisting = documentState.isSelectExistingDocument && notSentSads.length > 0
  const selectedSad = selectExisting ? findDocumentByNetUid(notSentSads, documentState.existingSadNetUid) : null

  if (selectExisting && !selectedSad) {
    throw new Error('SAD is not selected')
  }

  const requestedSadType = (selectedSad?.SadType ?? documentState.sadType) as SadTypeValue
  const result = await assembleCartSadDocument({
    existingDocumentNetUid: selectedSad?.NetUid,
    items: toDocumentAssemblyItems(documentItems),
    sadType: requestedSadType,
  })
  const effectiveSadType = (result?.SadType ?? requestedSadType) as SadTypeValue

  return {
    kind: 'SAD',
    netUid: result?.NetUid,
    number: result?.Number,
    sadType: effectiveSadType,
  }
}

export async function createSaleTaxFreeDocument(
  documentState: BasketSupplyDocumentState,
  notSentTaxFreePackLists: TaxFreePackList[],
  sales: BasketSale[],
): Promise<CreatedDocumentState> {
  const selectExisting = documentState.isSelectExistingDocument && notSentTaxFreePackLists.length > 0
  const selectedPackList = selectExisting
    ? findDocumentByNetUid(notSentTaxFreePackLists, documentState.existingTaxFreeNetUid)
    : null

  if (selectExisting && !selectedPackList) {
    throw new Error('TaxFree pack list is not selected')
  }

  const packList: TaxFreePackList = selectedPackList
    ? {
        ...selectedPackList,
        Sales: [...(selectedPackList.Sales || []), ...sales],
      }
    : {
        Sales: sales,
      }

  const result = await addOrUpdateSaleTaxFreePackList(packList)

  return {
    kind: 'TaxFree',
    netUid: result?.NetUid,
    number: result?.Number,
  }
}

export async function createSaleSadDocument(
  documentState: BasketSupplyDocumentState,
  notSentSads: Sad[],
  sales: BasketSale[],
): Promise<CreatedDocumentState> {
  const selectExisting = documentState.isSelectExistingDocument && notSentSads.length > 0
  const selectedSad = selectExisting ? findDocumentByNetUid(notSentSads, documentState.existingSadNetUid) : null

  if (selectExisting && !selectedSad) {
    throw new Error('SAD is not selected')
  }

  const requestedSadType = (selectedSad?.SadType ?? documentState.sadType) as SadTypeValue
  const sad: Sad = selectedSad
    ? {
        ...selectedSad,
        SadType: requestedSadType,
        Sales: [...(selectedSad.Sales || []), ...sales],
      }
    : {
        SadType: requestedSadType,
        Sales: sales,
      }

  const result = await addOrUpdateSaleSad(sad)
  const effectiveSadType = (result?.SadType ?? requestedSadType) as SadTypeValue

  return {
    kind: 'SAD',
    netUid: result?.NetUid,
    number: result?.Number,
    sadType: effectiveSadType,
  }
}

export function getCreatedDocumentPath(document: CreatedDocumentState): string | null {
  if (!document.netUid) {
    return null
  }

  if (document.kind === 'TaxFree') {
    return `/tax-free/pack-list/edit/${document.netUid}`
  }

  if (document.sadType === SAD_TYPES.TIR) {
    return `/sad/edit/${document.netUid}/tir`
  }

  return `/sad/edit/${document.netUid}`
}

export function getCreatedSaleDocumentPath(document: CreatedDocumentState): string | null {
  if (!document.netUid) {
    return null
  }

  if (document.kind === 'TaxFree') {
    return `/tax-free/pack-list/edit/${document.netUid}`
  }

  if (document.sadType === SAD_TYPES.TIR) {
    return `/sad/edit/${document.netUid}/tir`
  }

  return `/sad/edit/${document.netUid}/sale`
}

export function countItems<TItem>(items: TItem[], matches: (item: TItem) => boolean) {
  return items.reduce((count, item) => (matches(item) ? count + 1 : count), 0)
}

export function collectSelectionKeys<TItem>(
  items: TItem[],
  selectedIds: ReadonlySet<string>,
  getKey: (item: TItem) => string,
  matches?: (item: TItem) => boolean,
) {
  const keys: string[] = []
  let hasUnselected = false

  items.forEach((item) => {
    if (matches && !matches(item)) {
      return
    }

    const key = getKey(item)

    keys.push(key)

    if (!selectedIds.has(key)) {
      hasUnselected = true
    }
  })

  return { hasUnselected, keys }
}

export function collectSelectedItems<TItem>(items: TItem[], selectedIds: ReadonlySet<string>, getKey: (item: TItem) => string) {
  const selectedItems: TItem[] = []
  const selectedKeySet = new Set<string>()

  items.forEach((item) => {
    const key = getKey(item)

    if (!selectedIds.has(key)) {
      return
    }

    selectedItems.push(item)
    selectedKeySet.add(key)
  })

  return { items: selectedItems, keySet: selectedKeySet }
}

export function mergeDestinationItems(
  currentItems: SupplyOrderUkraineCartItem[],
  itemsToAdd: SupplyOrderUkraineCartItem[],
): SupplyOrderUkraineCartItem[] {
  const nextItems = [...currentItems]

  itemsToAdd.forEach((item) => {
    const itemKey = getCartItemKey(item)
    const existingIndex = nextItems.findIndex((currentItem) => getCartItemKey(currentItem) === itemKey)

    if (existingIndex === -1) {
      nextItems.push({
        ...item,
        ChangedQty: item.ChangedQty || item.ReservedQty,
        IsSelected: false,
      })
    }
  })

  return nextItems
}

export function mergeBasketSales(currentSales: BasketSale[], salesToAdd: BasketSale[]): BasketSale[] {
  const nextSales = [...currentSales]

  salesToAdd.forEach((sale) => {
    const saleKey = getBasketSaleKey(sale)

    if (!nextSales.some((currentSale) => getBasketSaleKey(currentSale) === saleKey)) {
      nextSales.push({
        ...sale,
        IsSelected: false,
      })
    }
  })

  return nextSales
}

export function filterCartItems(items: SupplyOrderUkraineCartItem[], filters: CartFilterState) {
  const normalizedSearch = filters.search.trim().toLocaleLowerCase()

  return items.filter((item) => {
    const productName = item.Product?.Name?.toLocaleLowerCase() || ''
    const vendorCode = item.Product?.VendorCode?.toLocaleLowerCase() || ''
    const matchesSearch = !normalizedSearch || productName.includes(normalizedSearch) || vendorCode.includes(normalizedSearch)
    const matchesPriority = filters.priority === 'all' || String(item.ItemPriority || '') === filters.priority
    const matchesAvailability =
      filters.availability === 'all' ||
      (filters.availability === 'reserved' && toNumber(item.ReservedQty) > 0) ||
      (filters.availability === 'available' && toNumber(item.AvailableQty) > 0)

    return matchesSearch && matchesPriority && matchesAvailability
  })
}

export function toCartItemsForDocument(items: SupplyOrderUkraineCartItem[]) {
  return items.map((item) => ({
    ...item,
    IsSelected: false,
    UploadedQty: item.ChangedQty || item.ReservedQty,
  }))
}

export function toDocumentAssemblyItems(
  items: SupplyOrderUkraineCartItem[],
) {
  return items.map((item) => ({
    cartItemId: Number(item.Id),
    quantity: toNumber(
      item.UploadedQty || item.ChangedQty || item.ReservedQty,
    ),
  }))
}

export function sortCartItems(items: SupplyOrderUkraineCartItem[]) {
  return items.toSorted((left, right) => {
    const reservedDiff = toNumber(right.ReservedQty) - toNumber(left.ReservedQty)

    if (reservedDiff !== 0) {
      return reservedDiff
    }

    return toNumber(right.AvailableQty) - toNumber(left.AvailableQty)
  })
}

export function createInitialDocumentState(): BasketSupplyDocumentState {
  return {
    documentType: 'taxFree',
    existingSadNetUid: '',
    existingTaxFreeNetUid: '',
    isSelectExistingDocument: false,
    sadType: SAD_TYPES.Sad,
  }
}

export function canMoveCartItem(item: SupplyOrderUkraineCartItem) {
  return toNumber(item.ReservedQty) > 0
}

export function toggleSetValue(currentSet: Set<string>, value: string) {
  const nextSet = new Set(currentSet)

  if (nextSet.has(value)) {
    nextSet.delete(value)
  } else {
    nextSet.add(value)
  }

  return nextSet
}

export function findDocumentByNetUid<TDocument extends { Id?: number; NetUid?: string }>(
  documents: TDocument[],
  netUidOrId: string,
): TDocument | null {
  return documents.find((document) => document.NetUid === netUidOrId || String(document.Id || '') === netUidOrId) || null
}

export function getActiveTab(pathname: string): BasketSupplyWorkflowTab {
  if (pathname.endsWith('/sales')) {
    return 'sales'
  }

  if (pathname.endsWith('/recommendations')) {
    return 'cockpit'
  }

  if (pathname.endsWith('/dashboard')) {
    return 'dashboard'
  }

  if (pathname.endsWith('/cockpit')) {
    return 'cockpit'
  }

  if (pathname.endsWith('/budget-cart')) {
    return 'budget-cart'
  }

  return 'cart'
}

export function getTabPath(tab: BasketSupplyWorkflowTab) {
  if (tab === 'sales') {
    return '/basket-supply-ukraine-order/sales'
  }

  if (tab === 'recommendations') {
    return '/basket-supply-ukraine-order/recommendations'
  }

  if (tab === 'dashboard') {
    return '/basket-supply-ukraine-order/dashboard'
  }

  if (tab === 'cockpit') {
    return '/basket-supply-ukraine-order/cockpit'
  }

  if (tab === 'budget-cart') {
    return '/basket-supply-ukraine-order/budget-cart'
  }

  return '/basket-supply-ukraine-order'
}

export function getCartItemKey(item: SupplyOrderUkraineCartItem, fallbackIndex?: number) {
  const netUid = normalizeNetUid(item.NetUid)

  if (netUid) {
    return `net:${netUid}`
  }

  if (typeof item.Id === 'number' && item.Id > 0) {
    return `id:${item.Id}`
  }

  const productKey = [
    item.ProductId,
    normalizeNetUid(item.Product?.NetUid),
    item.Product?.Id,
    item.Product?.VendorCode,
  ].find((value) => value !== undefined && value !== null && String(value).trim() !== '')

  return [
    'cart-item',
    productKey || 'product',
    item.FromDate || 'no-date',
    item.UploadedQty ?? item.ChangedQty ?? item.TempQty ?? item.AvailableQty ?? 'no-qty',
    fallbackIndex ?? 'no-index',
  ].map((part) => String(part)).join(':')
}

export function normalizeNetUid(value?: string | null) {
  const normalized = value?.trim()

  if (!normalized || normalized === EMPTY_NET_UID) {
    return ''
  }

  return normalized
}

export function getBasketSaleKey(sale: BasketSale) {
  return sale.NetUid || String(sale.Id || sale.SaleNumber?.Value || '')
}

export function getBasketSaleClientId(sale?: BasketSale) {
  if (!sale?.ClientAgreement) {
    return ''
  }

  return String(sale.ClientAgreement.ClientId || sale.ClientAgreement.Client?.NetUid || sale.ClientAgreement.Client?.Id || '')
}

export function getPriorityLabel(priority: SupplyOrderUkraineCartItemPriority | undefined, t: (key: string) => string) {
  if (priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.High) {
    return t('Високий')
  }

  if (priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.TIR) {
    return t('TIR')
  }

  if (priority === SUPPLY_ORDER_UKRAINE_CART_ITEM_PRIORITY.Low) {
    return t('Низький')
  }

  return ''
}

export function formatDate(value: Date | string | undefined) {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return shortDateFormatter.format(date)
}

export function formatDateTime(value: Date | string | undefined) {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return shortDateTimeFormatter.format(date)
}

export function formatAmount(value: unknown) {
  return amountFormatter.format(toNumber(value))
}

export function formatQty(value: unknown) {
  return qtyFormatter.format(toNumber(value))
}

export function toNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : Number(value || 0)
}

export function toPositiveNumber(value: number | string): number | '' {
  const nextValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(nextValue) && nextValue > 0 ? nextValue : ''
}

export function toPositiveNumberOrZero(value: number | string): number | '' {
  const nextValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(nextValue) && nextValue >= 0 ? nextValue : ''
}

export function getDateShiftedByDays(days: number): string {
  const date = new Date()

  date.setDate(date.getDate() + days)

  return formatLocalDate(date)
}
