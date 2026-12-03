import { sanitizeInvoicePaymentDeliveryProtocols } from '../invoicePaymentProtocolPayload'
import { getInvoiceAmountBreakdown, getPackingListAmountBreakdown } from '../orderAmountBreakdown'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { isExcelFile } from '../excelFiles'
import { getSupplyInvoiceItemsForDirectOrder } from '../api/supplyUkraineOrdersApi'
import type {
  DirectSupplyOrder,
  PackingList,
  PackingListDocumentParseConfiguration,
  PackingListPackageOrderItem,
  SupplyInformationDeliveryProtocol,
  SupplyInformationDeliveryProtocolKey,
  SupplyInvoice,
  SupplyInvoiceOrderItem,
  SupplyOrderDocumentParseConfiguration,
  SupplyOrderInvoiceTotals,
  SupplyOrderItem,
  SupplyOrderPaymentDeliveryProtocolKey,
  User,
} from '../types'
import type {
  InvoiceEditorState,
  InvoiceUploadForm,
  NumberFieldValue,
  PackListEditorState,
  PackListUploadForm,
} from '../pages/SupplyUkraineDirectOrderInvoicesModals'
import type { InvoiceMetadataForm } from '../invoiceMetadataPayload'

export type QuantityBalanceRow = {
  actualQty: number
  difference: number
  expectedQty: number
  isError: boolean
  key: string
}

export type InvoiceBalanceRow = QuantityBalanceRow & {
  orderItem: SupplyOrderItem
}

export type PackListBalanceRow = QuantityBalanceRow & {
  invoiceItem: SupplyInvoiceOrderItem
}

export type PageState = {
  deleteInvoiceCandidate: SupplyInvoice | null
  deletePackListCandidate: PackingList | null
  error: string | null
  activeTab: string
  invoiceDetailsByNetId: Record<string, SupplyInvoice>
  invoiceEditor: InvoiceEditorState | null
  invoiceRefreshSeq: number
  invoiceUploadOpen: boolean
  informationProtocolKeys: SupplyInformationDeliveryProtocolKey[]
  isInvoiceLoading: boolean
  isLoading: boolean
  isProtocolDictionariesLoading: boolean
  isSaving: boolean
  order: DirectSupplyOrder | null
  orderItems: SupplyOrderItem[]
  packListEditor: PackListEditorState | null
  packListUploadOpen: boolean
  paymentProtocolKeys: SupplyOrderPaymentDeliveryProtocolKey[]
  responsibleUsers: User[]
  selectedInvoiceNetId: string | null
  selectedPackListNetId: string | null
  totals: SupplyOrderInvoiceTotals
}

export type PageStateAction = Partial<PageState> | ((state: PageState) => Partial<PageState>)

export const INITIAL_PAGE_STATE: PageState = {
  activeTab: 'products',
  deleteInvoiceCandidate: null,
  deletePackListCandidate: null,
  error: null,
  invoiceDetailsByNetId: {},
  invoiceEditor: null,
  invoiceRefreshSeq: 0,
  invoiceUploadOpen: false,
  informationProtocolKeys: [],
  isInvoiceLoading: false,
  isLoading: true,
  isProtocolDictionariesLoading: false,
  isSaving: false,
  order: null,
  orderItems: [],
  packListEditor: null,
  packListUploadOpen: false,
  paymentProtocolKeys: [],
  responsibleUsers: [],
  selectedInvoiceNetId: null,
  selectedPackListNetId: null,
  totals: {},
}

export const PERMISSION_ADD_INVOICE = PermissionKeys.OrdersUkraine.Invoice.Upload
export const PERMISSION_EDIT_INVOICE = PermissionKeys.OrdersUkraine.LogisticWay.EditInvoice
export const PERMISSION_ADD_PACK_LIST = PermissionKeys.OrdersUkraine.PackList.Upload
export const PERMISSION_REMOVE_INVOICE = PermissionKeys.OrdersUkraine.Invoice.Delete
export const PERMISSION_REMOVE_PACK_LIST = PermissionKeys.OrdersUkraine.PackList.Delete
export const PERMISSION_OPEN_INVOICES = PermissionKeys.OrdersUkraine.Order.OpenProducts

const dateFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short' })
const numberFormatter = new Intl.NumberFormat('uk-UA')
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function pageStateReducer(state: PageState, action: PageStateAction): PageState {
  const patch = typeof action === 'function' ? action(state) : action

  return { ...state, ...patch }
}

export async function loadInvoiceDetails(order: DirectSupplyOrder | null): Promise<Record<string, SupplyInvoice>> {
  const invoices = order?.SupplyInvoices || []
  const details = await Promise.all(
    invoices.map(async (invoice) => {
      if (!invoice.NetUid) {
        return invoice
      }

      return await getSupplyInvoiceItemsForDirectOrder(invoice.NetUid) || invoice
    }),
  )

  return details.reduce<Record<string, SupplyInvoice>>((result, invoice) => {
    if (invoice.NetUid) {
      result[invoice.NetUid] = invoice
    }

    return result
  }, {})
}

export function getSelectedInvoice(
  selectedInvoiceNetId: string | null,
  invoiceDetailsByNetId: Record<string, SupplyInvoice>,
  invoices: SupplyInvoice[],
): SupplyInvoice | null {
  if (!selectedInvoiceNetId) {
    return null
  }

  return invoiceDetailsByNetId[selectedInvoiceNetId]
    || invoices.find((invoice) => invoice.NetUid === selectedInvoiceNetId)
    || null
}

export function getValidPackListNetId(
  currentPackListNetId: string | null,
  invoice: SupplyInvoice | null,
): string | null {
  if (!invoice) {
    return null
  }

  if (currentPackListNetId && invoice.PackingLists?.some((packList) => packList.NetUid === currentPackListNetId)) {
    return currentPackListNetId
  }

  return invoice.PackingLists?.[0]?.NetUid || null
}

export function buildInvoiceBalanceRows(orderItems: SupplyOrderItem[], invoices: SupplyInvoice[]): InvoiceBalanceRow[] {
  const invoiceItems = invoices.flatMap((invoice) => invoice.SupplyInvoiceOrderItems || [])

  return orderItems.map((orderItem) => {
    const expectedQty = orderItem.Qty || 0
    const actualQty = invoiceItems.reduce(
      (total, invoiceItem) => total + (isInvoiceItemForOrderItem(invoiceItem, orderItem) ? invoiceItem.Qty || 0 : 0),
      0,
    )
    const difference = roundQuantity(expectedQty - actualQty)

    return {
      actualQty: roundQuantity(actualQty),
      difference,
      expectedQty: roundQuantity(expectedQty),
      isError: !isZeroQuantity(difference),
      key: getSupplyOrderItemKey(orderItem),
      orderItem,
    }
  })
}

export function buildPackListBalanceRows(invoice: SupplyInvoice): PackListBalanceRow[] {
  const packListItems = (invoice.PackingLists || []).flatMap((packList) => packList.PackingListPackageOrderItems || [])

  return (invoice.SupplyInvoiceOrderItems || []).map((invoiceItem) => {
    const expectedQty = invoiceItem.Qty || 0
    const actualQty = packListItems.reduce(
      (total, packListItem) => total + (isPackListItemForInvoiceItem(packListItem, invoiceItem) ? packListItem.Qty || 0 : 0),
      0,
    )
    const difference = roundQuantity(expectedQty - actualQty)

    return {
      actualQty: roundQuantity(actualQty),
      difference,
      expectedQty: roundQuantity(expectedQty),
      invoiceItem,
      isError: !isZeroQuantity(difference),
      key: getSupplyInvoiceItemKey(invoiceItem),
    }
  })
}

export function createInvoiceProtocolsPayload(invoice: SupplyInvoice): SupplyInvoice {
  return {
    ...stripEntityGraph(invoice),
    InformationDeliveryProtocols: sanitizeInformationDeliveryProtocols(invoice),
    InvoiceDocuments: invoice.InvoiceDocuments || [],
    PackingLists: invoice.PackingLists || [],
    PaymentDeliveryProtocols: sanitizeInvoicePaymentDeliveryProtocols(invoice),
    SupplyInvoiceDeliveryDocuments: invoice.SupplyInvoiceDeliveryDocuments || [],
    SupplyInvoiceOrderItems: invoice.SupplyInvoiceOrderItems || [],
    SupplyOrder: null,
  }
}

function sanitizeInformationDeliveryProtocols(invoice: SupplyInvoice): SupplyInformationDeliveryProtocol[] {
  return (invoice.InformationDeliveryProtocols || []).map((protocol) => {
    const key = protocol.SupplyInformationDeliveryProtocolKey || null
    const user = protocol.User || null

    return {
      ...stripEntityGraph(protocol),
      Created: protocol.Created || invoice.DateFrom || new Date().toISOString(),
      SupplyInformationDeliveryProtocolKey: key,
      SupplyInformationDeliveryProtocolKeyId: protocol.SupplyInformationDeliveryProtocolKeyId || key?.Id,
      SupplyInvoiceId: protocol.SupplyInvoiceId || invoice.Id,
      User: user,
      UserId: protocol.UserId || user?.Id,
      Value: protocol.Value || '0',
    }
  })
}

export function createPackListMetadataDraft(
  source: PackingList | null | undefined,
  form: {
    comment: string
    dateFrom: string
    documents: PackingList['InvoiceDocuments']
    invNo: string
    markNumber: string
    no: string
    plNo: string
    refNo: string
  },
): PackingList {
  return {
    ...(source || {}),
    Comment: form.comment.trim(),
    FromDate: normalizeDateTimeInput(form.dateFrom),
    InvNo: form.invNo.trim(),
    InvoiceDocuments: form.documents,
    MarkNumber: form.markNumber.trim(),
    No: form.no.trim(),
    PackingListBoxes: source?.PackingListBoxes || [],
    PackingListPackageOrderItems: source?.PackingListPackageOrderItems || [],
    PackingListPallets: source?.PackingListPallets || [],
    PlNo: form.plNo.trim(),
    RefNo: form.refNo.trim(),
  }
}

export function upsertPackListMetadata(invoice: SupplyInvoice, packList: PackingList): SupplyInvoice {
  const packLists = invoice.PackingLists || []
  const index = packLists.findIndex((item) => isSameEntity(item, packList))
  const nextPackLists = [...packLists]

  if (index >= 0) {
    nextPackLists[index] = {
      ...nextPackLists[index],
      ...packList,
    }
  } else {
    nextPackLists.push(packList)
  }

  return {
    ...invoice,
    PackingLists: nextPackLists,
  }
}

export function findSavedPackList(invoice: SupplyInvoice, draft: PackingList): PackingList | null {
  const packLists = invoice.PackingLists || []

  return (
    packLists.find((packList) => isSameEntity(packList, draft))
    || findUniquePackListByField(packLists, 'InvNo', draft.InvNo)
    || findUniquePackListByField(packLists, 'No', draft.No)
    || null
  )
}

function findUniquePackListByField(
  packLists: PackingList[],
  field: 'InvNo' | 'No',
  value?: string | null,
): PackingList | null {
  if (!value) {
    return null
  }

  const matches = packLists.filter((packList) => packList[field] === value)
  return matches.length === 1 ? matches[0] : null
}

export function toSupplyInvoiceItemsPayload(invoice: SupplyInvoice): SupplyInvoice {
  return {
    ...stripEntityGraph(invoice),
    PackingLists: [],
    SupplyInvoiceDeliveryDocuments: invoice.SupplyInvoiceDeliveryDocuments || [],
    SupplyInvoiceOrderItems: sanitizeSupplyInvoiceOrderItems(invoice),
    SupplyOrder: null,
  }
}

function sanitizeSupplyInvoiceOrderItems(invoice: SupplyInvoice): SupplyInvoiceOrderItem[] {
  const sanitizedItems: SupplyInvoiceOrderItem[] = []

  for (const [index, item] of (invoice.SupplyInvoiceOrderItems || []).entries()) {
    if (!item.SupplyOrderItem) {
      continue
    }

    const product = getInvoiceItemProduct(item)
    const supplyOrderItem = item.SupplyOrderItem ? stripEntityGraph(item.SupplyOrderItem) : null

    sanitizedItems.push({
      ...stripEntityGraph(item),
      PackingListPackageOrderItems: [],
      Product: product || null,
      ProductId: item.ProductId || product?.Id,
      ProductIsImported: item.ProductIsImported ?? true,
      Qty: item.Qty || 0,
      RowNumber: item.RowNumber || index + 1,
      SupplyInvoice: null,
      SupplyInvoiceId: item.SupplyInvoiceId || invoice.Id,
      SupplyOrderItem: supplyOrderItem,
      SupplyOrderItemId: item.SupplyOrderItemId || supplyOrderItem?.Id,
      TotalAmount: item.TotalAmount,
      UnitPrice: item.UnitPrice ?? item.SupplyOrderItem?.UnitPrice,
    })
  }

  return sanitizedItems
}

export function toPackingListsPayload(invoice: SupplyInvoice): SupplyInvoice {
  return {
    ...stripEntityGraph(invoice),
    PackingLists: (invoice.PackingLists || []).map((packList) => ({
      ...stripEntityGraph(packList),
      DynamicProductPlacementColumns: packList.DynamicProductPlacementColumns || [],
      InvoiceDocuments: packList.InvoiceDocuments || [],
      MergedPackingLists: [],
      PackingListBoxes: sanitizePackingListPackages(packList.PackingListBoxes),
      PackingListPackageOrderItems: sanitizePackListItems(packList.PackingListPackageOrderItems || []),
      PackingListPackages: sanitizePackingListPackages(packList.PackingListPackages),
      PackingListPallets: sanitizePackingListPackages(packList.PackingListPallets),
    })),
    SupplyInvoiceDeliveryDocuments: invoice.SupplyInvoiceDeliveryDocuments || [],
    SupplyInvoiceOrderItems: [],
    SupplyOrder: null,
  }
}

function sanitizePackingListPackages(packages: PackingList['PackingListPackages']): PackingList['PackingListPackages'] {
  return (packages || []).map((itemPackage) => ({
    ...stripEntityGraph(itemPackage),
    PackingListPackageOrderItems: sanitizePackListItems(itemPackage.PackingListPackageOrderItems || []),
  }))
}

function sanitizePackListItems(items: PackingListPackageOrderItem[]): PackingListPackageOrderItem[] {
  const sanitizedItems: PackingListPackageOrderItem[] = []

  for (const item of items) {
    if (!item.SupplyInvoiceOrderItem) {
      continue
    }

    sanitizedItems.push({
      ...stripEntityGraph(item),
      PackingList: null,
      PackingListPackageOrderItemSupplyServices: item.PackingListPackageOrderItemSupplyServices || [],
      Qty: item.Qty || 0,
      SupplyInvoiceOrderItem: item.SupplyInvoiceOrderItem
        ? sanitizeSupplyInvoiceOrderItemReference(item.SupplyInvoiceOrderItem)
        : null,
      SupplyInvoiceOrderItemId: item.SupplyInvoiceOrderItemId || item.SupplyInvoiceOrderItem?.Id,
    })
  }

  return sanitizedItems
}

function sanitizeSupplyInvoiceOrderItemReference(item: SupplyInvoiceOrderItem): SupplyInvoiceOrderItem {
  return {
    ...stripEntityGraph(item),
    PackingListPackageOrderItems: [],
    Product: getInvoiceItemProduct(item) || null,
    SupplyInvoice: null,
    SupplyOrderItem: item.SupplyOrderItem ? stripEntityGraph(item.SupplyOrderItem) : null,
  }
}

export function mergeInvoiceDetails(
  current: Record<string, SupplyInvoice>,
  invoices: Array<SupplyInvoice | null>,
): Record<string, SupplyInvoice> {
  return invoices.reduce<Record<string, SupplyInvoice>>((result, invoice) => {
    if (invoice?.NetUid) {
      result[invoice.NetUid] = invoice
    }

    return result
  }, { ...current })
}

function stripEntityGraph<T extends object>(entity: T): T {
  const result = { ...entity } as Record<string, unknown>

  delete result.SupplyOrder
  delete result.SupplyInvoice
  delete result.PackingList
  delete result.PackingListPackage

  return result as T
}

function isInvoiceItemForOrderItem(invoiceItem: SupplyInvoiceOrderItem, orderItem: SupplyOrderItem): boolean {
  const invoiceOrderKey = getInvoiceOrderItemOrderKey(invoiceItem)
  const orderKey = getSupplyOrderItemKey(orderItem)

  if (invoiceOrderKey && orderKey && invoiceOrderKey === orderKey) {
    return true
  }

  return getProductKey(getInvoiceItemProduct(invoiceItem)) === getProductKey(orderItem.Product)
}

function isPackListItemForInvoiceItem(
  packListItem: PackingListPackageOrderItem,
  invoiceItem: SupplyInvoiceOrderItem,
): boolean {
  const packListInvoiceKey = getPackingListInvoiceItemKey(packListItem)
  const invoiceKey = getSupplyInvoiceItemKey(invoiceItem)

  if (packListInvoiceKey && invoiceKey && packListInvoiceKey === invoiceKey) {
    return true
  }

  return getProductKey(packListItem.SupplyInvoiceOrderItem?.Product) === getProductKey(getInvoiceItemProduct(invoiceItem))
}

export function getInvoiceOrderItemOrderKey(item: SupplyInvoiceOrderItem): string {
  if (item.SupplyOrderItem?.NetUid) {
    return `order-net-${item.SupplyOrderItem.NetUid}`
  }

  if (item.SupplyOrderItem?.Id) {
    return `order-id-${item.SupplyOrderItem.Id}`
  }

  if (item.SupplyOrderItemId) {
    return `order-id-${item.SupplyOrderItemId}`
  }

  return getProductKey(getInvoiceItemProduct(item))
}

export function getSupplyOrderItemKey(item: SupplyOrderItem): string {
  if (item.NetUid) {
    return `order-net-${item.NetUid}`
  }

  if (item.Id) {
    return `order-id-${item.Id}`
  }

  return getProductKey(item.Product)
}

function getSupplyInvoiceItemKey(item: SupplyInvoiceOrderItem): string {
  if (item.NetUid) {
    return `invoice-net-${item.NetUid}`
  }

  if (item.Id) {
    return `invoice-id-${item.Id}`
  }

  return getProductKey(getInvoiceItemProduct(item))
}

export function getPackingListInvoiceItemKey(item: PackingListPackageOrderItem): string {
  if (item.SupplyInvoiceOrderItem?.NetUid) {
    return `invoice-net-${item.SupplyInvoiceOrderItem.NetUid}`
  }

  if (item.SupplyInvoiceOrderItem?.Id) {
    return `invoice-id-${item.SupplyInvoiceOrderItem.Id}`
  }

  if (item.SupplyInvoiceOrderItemId) {
    return `invoice-id-${item.SupplyInvoiceOrderItemId}`
  }

  return getProductKey(item.SupplyInvoiceOrderItem?.Product)
}

export function getInvoiceOrderItemRowId(item: SupplyInvoiceOrderItem, index: number): string {
  return item.NetUid || getInvoiceOrderItemOrderKey(item) || `invoice-row-${index}`
}

export function getPackListOrderItemRowId(item: PackingListPackageOrderItem, index: number): string {
  return item.NetUid || getPackingListInvoiceItemKey(item) || `pack-list-row-${index}`
}

export function getInvoiceItemProduct(item: SupplyInvoiceOrderItem) {
  return item.Product || item.SupplyOrderItem?.Product || null
}

function getProductKey(product: SupplyOrderItem['Product']): string {
  if (product?.NetUid) {
    return `product-net-${product.NetUid}`
  }

  if (product?.Id) {
    return `product-id-${product.Id}`
  }

  if (product?.VendorCode) {
    return `product-code-${product.VendorCode}`
  }

  return ''
}

export function upsertInvoice(invoices: SupplyInvoice[], invoice: SupplyInvoice): SupplyInvoice[] {
  return upsertEntity(invoices, invoice)
}

export function upsertPackList(packLists: PackingList[], packList: PackingList): PackingList[] {
  return upsertEntity(packLists, packList)
}

function upsertEntity<T extends { Id?: number; NetUid?: string }>(items: T[], nextItem: T): T[] {
  const index = items.findIndex((item) => isSameEntity(item, nextItem))

  if (index < 0) {
    return [...items, nextItem]
  }

  const nextItems = [...items]
  nextItems[index] = { ...nextItems[index], ...nextItem }

  return nextItems
}

export function mergeSupplyInvoiceData(current: SupplyInvoice, incoming: SupplyInvoice): SupplyInvoice {
  return {
    ...current,
    ...incoming,
    InformationDeliveryProtocols: keepFilledArray(incoming.InformationDeliveryProtocols, current.InformationDeliveryProtocols),
    InvoiceDocuments: keepFilledArray(incoming.InvoiceDocuments, current.InvoiceDocuments),
    PackingLists: keepFilledArray(incoming.PackingLists, current.PackingLists),
    PaymentDeliveryProtocols: keepFilledArray(incoming.PaymentDeliveryProtocols, current.PaymentDeliveryProtocols),
    SupplyInvoiceDeliveryDocuments: keepFilledArray(
      incoming.SupplyInvoiceDeliveryDocuments,
      current.SupplyInvoiceDeliveryDocuments,
    ),
    SupplyInvoiceOrderItems: keepFilledArray(incoming.SupplyInvoiceOrderItems, current.SupplyInvoiceOrderItems),
  }
}

function keepFilledArray<T>(incoming: T[] | undefined, current: T[] | undefined): T[] {
  return incoming?.length ? incoming : current || incoming || []
}

function isSameEntity(left: { Id?: number; NetUid?: string }, right: { Id?: number; NetUid?: string }): boolean {
  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  if (left.Id && right.Id) {
    return left.Id === right.Id
  }

  return left === right
}

function toAmountNumber(value: NumberFieldValue): number {
  const numberValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(numberValue) && numberValue > 0 ? numberValue : 0
}

export function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000
}

export function isZeroQuantity(value: number): boolean {
  return Math.abs(value) < 0.0005
}

export function sumRows<T extends QuantityBalanceRow, K extends 'actualQty' | 'expectedQty'>(
  rows: T[],
  key: K,
): number {
  return roundQuantity(rows.reduce((total, row) => total + row[key], 0))
}

export function countPackingListItems(invoice: SupplyInvoice): number {
  return (invoice.PackingLists || []).reduce(
    (total, packList) => total + (packList.PackingListPackageOrderItems?.length || 0),
    0,
  )
}

export function sumPackingListQty(invoice: SupplyInvoice): number {
  return (invoice.PackingLists || []).reduce(
    (total, packList) => total + (packList.PackingListPackageOrderItems || []).reduce(
      (packListTotal, item) => packListTotal + (item.Qty || 0),
      0,
    ),
    0,
  )
}

export function getInvoiceCurrencyCode(
  invoice: SupplyInvoice | null | undefined,
  order: DirectSupplyOrder | null | undefined,
): string {
  const currencyCode = invoice?.SupplyOrganizationAgreement?.Currency?.Code
    || invoice?.SupplyOrganizationAgreement?.Currency?.Name
    || invoice?.SupplyOrder?.ClientAgreement?.Agreement?.Currency?.Code
    || invoice?.SupplyOrder?.ClientAgreement?.Agreement?.Currency?.Name
    || getOrderCurrencyCode(order)

  if (currencyCode) {
    return currencyCode
  }

  for (const mergedInvoice of invoice?.MergedSupplyInvoices || []) {
    const mergedCurrencyCode = getInvoiceCurrencyCode(mergedInvoice, order)

    if (mergedCurrencyCode) {
      return mergedCurrencyCode
    }
  }

  return ''
}

export function getOrderCurrencyCode(order: DirectSupplyOrder | null | undefined): string {
  return order?.ClientAgreement?.Agreement?.Currency?.Code
    || order?.ClientAgreement?.Agreement?.Currency?.Name
    || ''
}

export function getInvoiceDisplayAmounts(invoice: SupplyInvoice): ReturnType<typeof getInvoiceAmountBreakdown> {
  const own = getInvoiceAmountBreakdown(invoice)
  const merged = invoice.MergedSupplyInvoices || []

  if (!merged.length) {
    const net = own.net ?? getSupplyInvoiceAmount(invoice)

    return {
      net,
      vat: own.vat,
      withVat: own.withVat ?? addOptionalAmounts(net, own.vat),
    }
  }

  const mergedAmounts = merged.map(getInvoiceDisplayAmounts)
  const net = own.net ?? sumOptionalAmounts(mergedAmounts.map((amounts) => amounts.net))
  const vat = own.vat ?? sumOptionalAmounts(mergedAmounts.map((amounts) => amounts.vat))

  return {
    net,
    vat,
    withVat:
      own.withVat
      ?? sumOptionalAmounts(mergedAmounts.map((amounts) => amounts.withVat))
      ?? addOptionalAmounts(net, vat),
  }
}

export function getPackingListDisplayAmounts(packList: PackingList): ReturnType<typeof getPackingListAmountBreakdown> {
  const own = getPackingListAmountBreakdown(packList)
  const net = own.net ?? getPackingListAmount(packList)

  return {
    net,
    vat: own.vat,
    withVat: own.withVat ?? addOptionalAmounts(net, own.vat),
  }
}

function addOptionalAmounts(left: number | undefined, right: number | undefined): number | undefined {
  return left === undefined && right === undefined ? undefined : (left ?? 0) + (right ?? 0)
}

function sumOptionalAmounts(values: Array<number | undefined>): number | undefined {
  const definedValues = values.filter((value): value is number => value !== undefined)

  return definedValues.length ? definedValues.reduce((total, value) => total + value, 0) : undefined
}

function getSupplyInvoiceAmount(invoice: SupplyInvoice | null | undefined): number | undefined {
  const invoiceRecord = invoice as (SupplyInvoice & {
    TotalAmount?: number | string
    TotalValue?: number | string
  }) | null | undefined
  const amount =
    readFiniteNumber(invoiceRecord?.TotalNetPrice)
    ?? readFiniteNumber(invoiceRecord?.NetPrice)
    ?? readFiniteNumber(invoiceRecord?.TotalAmount)
    ?? readFiniteNumber(invoiceRecord?.TotalValue)
    ?? readFiniteNumber(invoiceRecord?.TotalValueWithVat)

  if (typeof amount === 'number') {
    return amount
  }

  const mergedAmount = (invoice?.MergedSupplyInvoices || []).reduce(
    (total, mergedInvoice) => total + (getSupplyInvoiceAmount(mergedInvoice) || 0),
    0,
  )

  return invoice?.MergedSupplyInvoices?.length ? mergedAmount : undefined
}

export function getPackListItemAmount(item: PackingListPackageOrderItem): number {
  const direct = readFiniteNumber(item.TotalNetPrice) ?? readFiniteNumber(item.TotalGrossPrice)

  if (typeof direct === 'number' && direct !== 0) {
    return direct
  }

  // A 2nd packing list's items store UnitPrice=0 on the row; derive Qty*UnitPrice from the invoice
  // item (or its order item) so the per-item «Сума» and the pack-list total agree and aren't 0.
  const unitPrice =
    item.UnitPrice
    || item.SupplyInvoiceOrderItem?.UnitPrice
    || item.SupplyInvoiceOrderItem?.SupplyOrderItem?.UnitPrice
    || 0

  return unitPrice * (item.Qty || 0)
}

function getPackingListAmount(packList: PackingList | null | undefined): number | undefined {
  const direct = readFiniteNumber(packList?.TotalNetPrice) ?? readFiniteNumber(packList?.TotalGrossPrice)

  if (typeof direct === 'number' && direct !== 0) {
    return direct
  }

  // The backend populates the pack-list-level total for some pack lists but not
  // others (then Сума read 0). Fall back to summing each item's effective amount
  // so every pack list shows a sum.
  const summed = (packList?.PackingListPackageOrderItems || []).reduce(
    (total, item) => total + getPackListItemAmount(item),
    0,
  )

  return summed !== 0 ? summed : direct
}

export function toInvoiceParseConfiguration(form: InvoiceUploadForm): SupplyOrderDocumentParseConfiguration | null {
  if (!hasRequiredNumbers(form) || form.startRow > form.endRow) {
    return null
  }

  if (form.withTotalAmount && !form.totalAmountColumnNumber) {
    return null
  }

  if (!form.withTotalAmount && !form.unitPriceColumnNumber) {
    return null
  }

  return {
    EndRow: form.endRow,
    GrossWeightColumnNumber: 0,
    IsWeightPerUnit: false,
    NetWeightColumnNumber: 0,
    ProductIsImported: form.productIsImported,
    QtyColumnNumber: form.qtyColumnNumber,
    StartRow: form.startRow,
    TotalAmountColumnNumber: form.withTotalAmount ? Number(form.totalAmountColumnNumber) : 0,
    UnitPriceColumnNumber: form.withTotalAmount ? 0 : Number(form.unitPriceColumnNumber),
    VendorCodeColumnNumber: form.vendorCodeColumnNumber,
    WithGrossWeight: false,
    WithNetWeight: false,
    WithTotalAmount: form.withTotalAmount,
  }
}

export function toPackListParseConfiguration(form: PackListUploadForm): PackingListDocumentParseConfiguration | null {
  if (
    !form.vendorCodeColumnNumber
    || !form.qtyColumnNumber
    || !form.startRow
    || !form.endRow
    || !form.unitPriceColumnNumber
    || !form.netWeightColumnNumber
    || !form.grossWeightColumnNumber
    || form.startRow > form.endRow
  ) {
    return null
  }

  return {
    EndRow: Number(form.endRow),
    GrossWeightColumnNumber: Number(form.grossWeightColumnNumber),
    IsWeightPerUnit: form.isWeightPerUnit,
    NetWeightColumnNumber: Number(form.netWeightColumnNumber),
    QtyColumnNumber: Number(form.qtyColumnNumber),
    StartRow: Number(form.startRow),
    TotalAmountColumnNumber: 0,
    UnitPriceColumnNumber: Number(form.unitPriceColumnNumber),
    VendorCodeColumnNumber: Number(form.vendorCodeColumnNumber),
    WithGrossWeight: true,
    WithNetWeight: true,
    WithTotalAmount: false,
  }
}

export function getInvoiceUploadValidationMessage(form: InvoiceUploadForm): string | null {
  if (!form.file || !isExcelFile(form.file)) {
    return 'Оберіть Excel файл'
  }

  if (!form.number.trim()) {
    return 'Вкажіть номер інвойсу'
  }

  if (!hasRequiredNumbers(form)) {
    return 'Заповніть обовʼязкові колонки імпорту'
  }

  if (form.startRow > form.endRow) {
    return 'Кінцевий рядок не може бути меншим за початковий'
  }

  if (form.withTotalAmount && !form.totalAmountColumnNumber) {
    return 'Вкажіть колонку суми'
  }

  if (!form.withTotalAmount && !form.unitPriceColumnNumber) {
    return 'Вкажіть колонку ціни'
  }

  if (hasDuplicatePositiveNumbers([
    form.vendorCodeColumnNumber,
    form.qtyColumnNumber,
    form.withTotalAmount ? form.totalAmountColumnNumber : form.unitPriceColumnNumber,
  ])) {
    return 'Одна колонка не може використовуватись для кількох значень'
  }

  return null
}

export function getInvoiceMetadataValidationMessage(form: InvoiceMetadataForm, invoice: SupplyInvoice): string | null {
  if (!form.number.trim()) {
    return 'Вкажіть номер інвойсу'
  }

  if (!form.dateFrom) {
    return 'Вкажіть дату інвойсу'
  }

  const deliveryAmount = toAmountNumber(form.deliveryAmount)
  const discountAmount = toAmountNumber(form.discountAmount)
  const invoiceNetPrice = getSupplyInvoiceAmount(invoice) || 0

  if (discountAmount > invoiceNetPrice + deliveryAmount) {
    return 'Некоректна сума знижки'
  }

  return null
}

export function getPackListUploadValidationMessage(form: PackListUploadForm): string | null {
  if (!form.file || !isExcelFile(form.file)) {
    return 'Оберіть Excel файл'
  }

  if (!form.number.trim()) {
    return 'Вкажіть номер пак листа'
  }

  if (
    !form.vendorCodeColumnNumber
    || !form.qtyColumnNumber
    || !form.startRow
    || !form.endRow
    || !form.unitPriceColumnNumber
    || !form.netWeightColumnNumber
    || !form.grossWeightColumnNumber
  ) {
    return 'Заповніть обовʼязкові колонки імпорту'
  }

  if (form.startRow > form.endRow) {
    return 'Кінцевий рядок не може бути меншим за початковий'
  }

  if (hasDuplicatePositiveNumbers([
    form.vendorCodeColumnNumber,
    form.qtyColumnNumber,
    form.unitPriceColumnNumber,
    form.netWeightColumnNumber,
    form.grossWeightColumnNumber,
  ])) {
    return 'Одна колонка не може використовуватись для кількох значень'
  }

  return null
}

function hasDuplicatePositiveNumbers(values: NumberFieldValue[]): boolean {
  const numbers = new Set<number>()

  for (const value of values) {
    const numberValue = typeof value === 'number' ? value : Number(value)

    if (!Number.isFinite(numberValue) || numberValue <= 0) {
      continue
    }

    if (numbers.has(numberValue)) {
      return true
    }

    numbers.add(numberValue)
  }

  return false
}

function hasRequiredNumbers(form: InvoiceUploadForm): form is InvoiceUploadForm & {
  endRow: number
  qtyColumnNumber: number
  startRow: number
  vendorCodeColumnNumber: number
} {
  return Boolean(form.vendorCodeColumnNumber && form.qtyColumnNumber && form.startRow && form.endRow)
}

export function normalizeDateTimeInput(value: string): string {
  return value.length === 16 ? `${value}:00` : value
}

export function getOrderNumber(order: DirectSupplyOrder | null): string {
  return order?.SupplyOrderNumber?.Number ? `№ ${order.SupplyOrderNumber.Number}` : ''
}

/* Empty values render blank (§5/§7.2) — never a dash. */
export function formatDate(value?: Date | string | null): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateFormatter.format(date)
}

export function formatNumber(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? numberFormatter.format(value) : ''
}

export function formatMoney(value?: number, currencyCode?: string | null): string {
  const amount = typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''

  return amount && currencyCode ? `${amount} ${currencyCode}` : amount
}

export function getOrderItemTotal(item: SupplyOrderItem): number | undefined {
  if (typeof item.TotalAmount === 'number') {
    return item.TotalAmount
  }

  if (typeof item.TotalPrice === 'number') {
    return item.TotalPrice
  }

  if (typeof item.UnitPrice === 'number' && typeof item.Qty === 'number') {
    return item.UnitPrice * item.Qty
  }

  return undefined
}

function readFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsedValue = Number(value.replace(/\s/g, '').replace(',', '.'))

    return Number.isFinite(parsedValue) ? parsedValue : undefined
  }

  return undefined
}
