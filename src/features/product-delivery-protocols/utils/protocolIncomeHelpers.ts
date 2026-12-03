import { formatLocalDate, formatLocalInputDateTime } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import type { ExportDocument } from '../../../shared/documents/exportDocument'
import type { DirectSupplyOrder } from '../../supply-ukraine-orders/types'
import { getProductIncomePlacementState } from '../productIncomePlacementState'
import type {
  DynamicProductPlacement,
  DynamicProductPlacementColumn,
  DynamicProductPlacementRow,
  IncomeGridRow,
  IncomePackingList,
  IncomeProductIncome,
  IncomeProtocol,
  IncomeSupplyInvoice,
  PackingListPackageOrderItem,
} from '../productIncomeTypes'
import { getLatestProductSpecificationFromList } from '../productSpecificationLatest'

export const DEFAULT_VAT_PERCENT = 23
export const PRODUCT_INCOME_QTY_COLUMN_WIDTH = 88

const dateFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short' })
const incomeNumberFormatters = new Map([
  ['2:2', new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })],
  ['3:0', new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3, minimumFractionDigits: 0 })],
  ['3:3', new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3, minimumFractionDigits: 3 })],
])

export type DrawerState = {
  item: PackingListPackageOrderItem
  row: DynamicProductPlacementRow
  columnId: string
  // Placement capacity for THIS column: item qty minus already-placed qty and
  // minus the qty pending in the other dynamic columns. The row qty is derived
  // from the placements sum (legacy contract), so the cap can't be row.Qty.
  maxQty: number
}

export type PendingDirtyAction =
  | { type: 'invoice'; netId: string | null }
  | { type: 'navigate'; path: string }
  | { type: 'pack-list'; netId: string }
  | { type: 'reload' }

export type ProductIncomeSource = 'delivery-protocol' | 'direct-supply-order'

export type ProductIncomePermissions = {
  capitalize: string
  downloadDocument: string
  editPlacement: string
  open: string
  post: string
  updateReadiness: string
}

const DELIVERY_PROTOCOL_INCOME_PERMISSIONS: ProductIncomePermissions = {
  capitalize: PermissionKeys.ProductDeliveryProtocols.ProductIncome.Capitalize,
  downloadDocument: PermissionKeys.ProductDeliveryProtocols.ProductIncome.DownloadDocument,
  editPlacement: PermissionKeys.ProductDeliveryProtocols.ProductIncome.EditPlacement,
  open: PermissionKeys.ProductDeliveryProtocols.ProductIncome.Open,
  post: PermissionKeys.ProductDeliveryProtocols.ProductIncome.Post,
  updateReadiness: PermissionKeys.ProductDeliveryProtocols.ProductIncome.UpdateReadiness,
}

const DIRECT_SUPPLY_ORDER_INCOME_PERMISSIONS: ProductIncomePermissions = {
  capitalize: PermissionKeys.OrdersUkraine.ProductIncome.Capitalize,
  downloadDocument: PermissionKeys.OrdersUkraine.Order.DownloadDocuments,
  editPlacement: PermissionKeys.OrdersUkraine.ProductIncome.Add,
  open: PermissionKeys.OrdersUkraine.Order.OpenProductIncome,
  post: PermissionKeys.OrdersUkraine.ProductIncome.Post,
  updateReadiness: PermissionKeys.OrdersUkraine.ProductIncome.Add,
}

export function getProductIncomePermissions(source: ProductIncomeSource): ProductIncomePermissions {
  return source === 'delivery-protocol'
    ? DELIVERY_PROTOCOL_INCOME_PERMISSIONS
    : DIRECT_SUPPLY_ORDER_INCOME_PERMISSIONS
}

export type DownloadState = {
  document: ExportDocument | null
  error: string | null
  isLoading: boolean
  opened: boolean
}

export const CLOSED_DOWNLOAD_STATE: DownloadState = {
  document: null,
  error: null,
  isLoading: false,
  opened: false,
}

export function formatDate(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}

export function formatIncomeNumber(
  value: number,
  fractionDigits: 2 | 3 = 2,
  minimumFractionDigits: 0 | 2 | 3 = fractionDigits,
): string {
  const formatter = incomeNumberFormatters.get(`${fractionDigits}:${minimumFractionDigits}`)

  if (!formatter) {
    throw new Error(`Unsupported income number format: ${fractionDigits}:${minimumFractionDigits}`)
  }

  return formatter.format(value)
}

export function formatIncomeQty(value: number): string {
  return formatIncomeNumber(value, 3, 0)
}

export function getIncomeUserName(user?: IncomeProductIncome['User']): string {
  return [user?.LastName, user?.FirstName, user?.MiddleName].filter(Boolean).join(' ') || user?.Name || '-'
}

export function columnKey(column: DynamicProductPlacementColumn): string {
  return column.NetUid || String(column.Id || '')
}

export function sumPlacements(placements: DynamicProductPlacement[]): number {
  return placements.reduce((total, placement) => total + (placement.Qty || 0), 0)
}

function sumAppliedPlacements(placements: DynamicProductPlacement[]): number {
  return placements.reduce((total, placement) => total + (placement.IsApplied ? placement.Qty || 0 : 0), 0)
}

export function splitPlacements(placements: DynamicProductPlacement[]) {
  return placements.reduce<{
    appliedPlacements: DynamicProductPlacement[]
    appliedQty: number
    draftPlacement?: DynamicProductPlacement
  }>(
    (result, placement) => {
      if (placement.IsApplied) {
        result.appliedPlacements.push(placement)
        result.appliedQty += placement.Qty || 0
      } else if (!result.draftPlacement) {
        result.draftPlacement = placement
      }

      return result
    },
    { appliedPlacements: [], appliedQty: 0 },
  )
}

export function sumPendingRowQty(row?: DynamicProductPlacementRow): number {
  if (!row) {
    return 0
  }

  return Math.max((row.Qty || 0) - sumAppliedPlacements(row.DynamicProductPlacements), 0)
}

export function findRowForItem(
  column: DynamicProductPlacementColumn,
  item: PackingListPackageOrderItem,
): DynamicProductPlacementRow | undefined {
  return column.DynamicProductPlacementRows.find((row) => row.PackingListPackageOrderItemId === item.Id)
}

export function buildGridRows(packingList: IncomePackingList): IncomeGridRow[] {
  return packingList.PackingListPackageOrderItems.map((item, index) => {
    const rowsByColumn = new Map<string, DynamicProductPlacementRow>()

    packingList.DynamicProductPlacementColumns.forEach((column) => {
      const existing = findRowForItem(column, item)

      rowsByColumn.set(
        columnKey(column),
        existing || {
          Qty: 0,
          PackingListPackageOrderItemId: item.Id,
          DynamicProductPlacementColumnId: column.Id,
          DynamicProductPlacements: [],
        },
      )
    })

    return { index: index + 1, item, rowsByColumn }
  })
}

export function columnHasAppliedPlacements(column: DynamicProductPlacementColumn): boolean {
  return column.DynamicProductPlacementRows.some((row) =>
    row.DynamicProductPlacements.some((placement) => placement.IsApplied),
  )
}

export function lastSpecificationProp(item: PackingListPackageOrderItem, key: 'SpecificationCode'): string {
  return getLastProductSpecification(item)?.[key] || ''
}

export function lastSpecificationNumberProp(
  item: PackingListPackageOrderItem,
  key: 'CustomsValue' | 'DutyPercent',
): number | undefined {
  return getLastProductSpecification(item)?.[key]
}

function getLastProductSpecification(item: PackingListPackageOrderItem) {
  const specifications = item.SupplyInvoiceOrderItem?.Product?.ProductSpecifications || []

  return getLatestProductSpecificationFromList(specifications)
}

export function normalizeProtocolIncomeSource(protocol: unknown): IncomeProtocol {
  const payload = protocol && typeof protocol === 'object' ? (protocol as Partial<IncomeProtocol>) : {}

  return {
    ...(payload as IncomeProtocol),
    SupplyInvoices: Array.isArray(payload.SupplyInvoices) ? payload.SupplyInvoices : [],
  }
}

export function normalizeDirectSupplyOrderIncomeSource(order: DirectSupplyOrder | null): IncomeProtocol {
  if (!order) {
    return { SupplyInvoices: [] }
  }

  return {
    ...(order as unknown as IncomeProtocol),
    DeliveryProductProtocolNumber: null,
    FromDate: order.DateFrom,
    Organization: order.Organization as IncomeProtocol['Organization'],
    SupplyInvoices: Array.isArray(order.SupplyInvoices)
      ? (order.SupplyInvoices as unknown as IncomeSupplyInvoice[])
      : [],
    SupplyOrderNumber: order.SupplyOrderNumber || null,
  }
}

export function getIncomeSourceNumber(source: ProductIncomeSource, protocol?: IncomeProtocol | null): string {
  if (source === 'direct-supply-order') {
    return protocol?.SupplyOrderNumber?.Number || protocol?.Number || ''
  }

  return protocol?.DeliveryProductProtocolNumber?.Number || ''
}

export function isPlacementLocked(invoice: IncomeSupplyInvoice | null, packingList: IncomePackingList | null): boolean {
  return getProductIncomePlacementState(invoice, packingList) === 'received'
}

export function toIso(value: string): string {
  return formatLocalInputDateTime(value)
}

export function isValidDateInputValue(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(`${value}T00:00:00`)

  return !Number.isNaN(date.getTime()) && formatLocalDate(date) === value
}
