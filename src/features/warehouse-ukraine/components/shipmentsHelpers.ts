import { translate } from '../../../shared/i18n/translate'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { getShipmentSaleKey } from '../shipmentManualSelection'
import { getShipmentQtyPlacesEditKey } from '../shipmentQtyPlaces'
import type {
  ShipmentList,
  ShipmentListItem,
  ShipmentSale,
} from '../shipmentTypes'

export const TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['clientName'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const ALL_SHIPMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['number'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const EDIT_SHIPMENT_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['client', 'saleNumber'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const MANUAL_SHIPMENT_SALES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['select', 'saleNumber'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const ALL_TRANSPORTERS_VALUE = '__all_transporters__'
export const SHIPMENTS_TAB_ALL = 'all'
export const SHIPMENTS_TAB_AUTO = 'auto'
export const SHIPMENT_CARRY_OUT_SELECTOR = '[data-shipment-carry-out="true"]'
export const DEFAULT_SHIPMENT_LOOKBACK_DAYS = 7
export const DEFAULT_ALL_SHIPMENTS_LIMIT = 20
export const ALL_SHIPMENTS_PAGE_SIZE_OPTIONS = ['20', '50', '100']

export type FilterDraft = {
  from: string
  to: string
}

export type ShipmentListUpdateRequest = {
  shipmentList: ShipmentList
  window?: { from: string; to: string }
}

export type ActiveModal =
  | { kind: 'recipient'; item: ShipmentListItem }
  | { kind: 'address'; item: ShipmentListItem }
  | { kind: 'comment'; item: ShipmentListItem }
  | null

export type WarehouseShipmentPermissions = {
  canCarryOut: boolean
  canCreate: boolean
  canEdit: boolean
  canPrintInvoice: boolean
  canPrintShipment: boolean
}

export function getRowId(item: ShipmentListItem, index: number): string {
  return getShipmentQtyPlacesEditKey(item, index)
}

export function isShipmentCarryOutTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(SHIPMENT_CARRY_OUT_SELECTOR))
}

export function getShipmentListRowId(item: ShipmentList, index: number): string {
  return String(item.NetUid || item.Id || index)
}

export function sumQtyPlaces(items: ShipmentListItem[]): number {
  return items.reduce(
    (total, item) =>
      total +
      (typeof item.QtyPlaces === 'number' && Number.isFinite(item.QtyPlaces) ? item.QtyPlaces : 0),
    0,
  )
}

export function getShipmentListTransporterName(shipmentList: ShipmentList): string {
  return (
    shipmentList.Transporter?.Name ||
    shipmentList.ShipmentListItems[0]?.Sale.Transporter?.Name ||
    ''
  )
}

export function getShipmentListTransporterNetId(shipmentList: ShipmentList | null): string {
  return (
    shipmentList?.Transporter?.NetUid ||
    shipmentList?.ShipmentListItems[0]?.Sale.Transporter?.NetUid ||
    ''
  )
}

export function getManualSaleRowId(sale: ShipmentSale, index: number): string {
  return getShipmentSaleKey(sale) || String(index)
}

export function hasEditingMarker(shipmentList: ShipmentList): boolean {
  return shipmentList.ShipmentListItems.some(
    (item) =>
      Boolean(item.Sale.HistoryInvoiceEdit?.length) || Boolean(item.Sale.UpdateDataCarrier?.length),
  )
}

export function hasCarrierUpdateMarker(shipmentList: ShipmentList): boolean {
  return shipmentList.ShipmentListItems.some(
    (item) => Boolean(item.Sale.UpdateDataCarrier?.length) || Boolean(item.IsChangeTransporter),
  )
}

export function isRecipientAddressReadOnly(item: ShipmentListItem): boolean {
  // Legacy gated recipient/address editing only on an existing WarehousesShipment (independent-save
  // model); IsDirty (pending qty edit) must not block it.
  return Boolean(item.Sale.WarehousesShipment)
}

export function getChangedTransporterDecoration(
  item: ShipmentListItem,
): 'line-through' | undefined {
  return item.IsChangeTransporter ? 'line-through' : undefined
}

export function cloneShipmentList(shipmentList: ShipmentList): ShipmentList {
  return {
    ...shipmentList,
    ShipmentListItems: shipmentList.ShipmentListItems.map((item) => ({
      ...item,
      Sale: {
        ...item.Sale,
        DeliveryRecipient: item.Sale.DeliveryRecipient
          ? { ...item.Sale.DeliveryRecipient }
          : item.Sale.DeliveryRecipient,
        DeliveryRecipientAddress: item.Sale.DeliveryRecipientAddress
          ? { ...item.Sale.DeliveryRecipientAddress }
          : item.Sale.DeliveryRecipientAddress,
        WarehousesShipment: item.Sale.WarehousesShipment
          ? { ...item.Sale.WarehousesShipment }
          : item.Sale.WarehousesShipment,
      },
    })),
  }
}

function getShipmentItemKey(item: ShipmentListItem, index = -1): string {
  return (
    item.NetUid ||
    (typeof item.Id === 'number' ? String(item.Id) : '') ||
    item.Sale.NetUid ||
    (index >= 0 ? String(index) : '')
  )
}

function getShipmentComparableState(shipmentList: ShipmentList | null) {
  if (!shipmentList) {
    return null
  }

  return {
    Comment: shipmentList.Comment || '',
    FromDate: shipmentList.FromDate || '',
    ShipmentListItems: shipmentList.ShipmentListItems.map((item, index) => ({
      key: getShipmentItemKey(item, index),
      IsDirty: Boolean(item.IsDirty),
      QtyPlaces: item.QtyPlaces ?? null,
      Sale: {
        Comment: item.Sale.Comment || '',
        DeliveryRecipient: item.Sale.DeliveryRecipient || null,
        DeliveryRecipientAddress: item.Sale.DeliveryRecipientAddress || null,
        ShippingAmount: item.Sale.ShippingAmount ?? null,
        TTN: item.Sale.TTN || '',
        WarehousesShipmentComment: item.Sale.WarehousesShipment?.Comment || '',
      },
    })),
  }
}

export function hasShipmentListChanges(
  original: ShipmentList | null,
  draft: ShipmentList | null,
): boolean {
  if (!original || !draft) {
    return false
  }

  return (
    JSON.stringify(getShipmentComparableState(original)) !==
    JSON.stringify(getShipmentComparableState(draft))
  )
}

function isSameShipmentItem(left: ShipmentListItem, right: ShipmentListItem): boolean {
  const leftKey = getShipmentItemKey(left)
  const rightKey = getShipmentItemKey(right)

  return Boolean(leftKey && rightKey && leftKey === rightKey) || left === right
}

export function updateShipmentListItem(
  shipmentList: ShipmentList,
  item: ShipmentListItem,
  updater: (currentItem: ShipmentListItem) => ShipmentListItem,
): ShipmentList {
  return {
    ...shipmentList,
    ShipmentListItems: shipmentList.ShipmentListItems.map((currentItem) =>
      isSameShipmentItem(currentItem, item) ? updater(currentItem) : currentItem,
    ),
  }
}

export function toDateTimeLocalValue(value: Date | string | undefined): string {
  if (!value) {
    return ''
  }

  if (typeof value === 'string') {
    const match = value.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/)

    // Only take the raw prefix for a naive (timezone-less) local value that came from the input; a
    // Z/offset-bearing instant from the server must be converted to browser-local below, otherwise
    // the field shows UTC as if it were local and jumps after each save round-trip.
    if (match && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(value)) {
      return match[1]
    }
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)

  return localDate.toISOString().slice(0, 16)
}

export function parseOptionalNumber(value: string): number | undefined {
  if (value.trim() === '') {
    return undefined
  }

  const parsed = Number(value)

  return Number.isFinite(parsed) ? parsed : undefined
}

export function toTransporterOptions(items: Array<{ Name?: string; NetUid?: string }>) {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    if (item.NetUid) {
      options.push({ value: item.NetUid, label: item.Name || '' })
    }

    return options
  }, [])
}

export function getFilterError(from: string, to: string): string | null {
  if (!from || !to) {
    return translate('Вкажіть дату початку та дату завершення')
  }

  if (from > to) {
    return translate('Дата початку не може бути пізнішою за дату завершення')
  }

  return null
}

export function getClientName(sale: ShipmentSale): string {
  const client = sale.ClientAgreement?.Client

  if (!client) {
    return ''
  }

  const regionCode = client.RegionCode?.Value ? `${client.RegionCode.Value} ` : ''

  return client.FullName ? `${regionCode}${client.FullName}` : ''
}

export function getResponsible(sale: ShipmentSale): string {
  const shipmentUser = sale.WarehousesShipment?.User

  if (shipmentUser?.Id && shipmentUser.Id > 0) {
    return shipmentUser.LastName || ''
  }

  if (sale.UpdateUser?.Id && sale.UpdateUser.Id > 0) {
    return sale.UpdateUser.LastName || ''
  }

  if (sale.User?.Id && sale.User.Id > 0) {
    return sale.User.LastName || ''
  }

  return ''
}

function joinParts(parts: string[]): string {
  return parts.filter(Boolean).join(', ')
}

export function getRecipientInfo(sale: ShipmentSale, t: (key: string) => string): string {
  const shipment = sale.WarehousesShipment

  if (shipment) {
    return joinParts([
      shipment.FullName ? `${t("Повне ім'я")}: ${shipment.FullName}` : '',
      shipment.MobilePhone ? `${t('Мобільний телефон')}: ${shipment.MobilePhone}` : '',
    ])
  }

  const recipient = sale.DeliveryRecipient

  if (!recipient) {
    return ''
  }

  return joinParts([
    recipient.FullName ? `${t("Повне ім'я")}: ${recipient.FullName}` : '',
    recipient.MobilePhone ? `${t('Мобільний телефон')}: ${recipient.MobilePhone}` : '',
  ])
}

export function getAddressInfo(sale: ShipmentSale, t: (key: string) => string): string {
  const shipment = sale.WarehousesShipment

  if (shipment) {
    return joinParts([
      shipment.City ? `${t('Місто')}: ${shipment.City}` : '',
      shipment.Department ? `${t('Відділення')}: ${shipment.Department}` : '',
    ])
  }

  const address = sale.DeliveryRecipientAddress

  if (!address) {
    return ''
  }

  return joinParts([
    address.City ? `${t('Місто')}: ${address.City}` : '',
    address.Department ? `${t('Відділення')}: ${address.Department}` : '',
    address.Value ? `${t('Адреса')}: ${address.Value}` : '',
  ])
}

export function getTtnNumber(sale: ShipmentSale): string {
  return sale.WarehousesShipment?.TTN || sale.CustomersOwnTtn?.Number || ''
}

export function getTtnPath(sale: ShipmentSale): string {
  return sale.WarehousesShipment?.TtnPDFPath || sale.CustomersOwnTtn?.TtnPDFPath || ''
}

export function getCashOnDelivery(sale: ShipmentSale): boolean {
  return Boolean(sale.WarehousesShipment?.IsCashOnDelivery || sale.IsCashOnDelivery)
}

export function getCashOnDeliveryAmount(sale: ShipmentSale): number | undefined {
  return sale.WarehousesShipment
    ? sale.WarehousesShipment.CashOnDeliveryAmount
    : sale.CashOnDeliveryAmount
}

export function buildIndexMap(items: ShipmentListItem[]): Map<ShipmentListItem, number> {
  return items.reduce((indexMap, item, index) => {
    indexMap.set(item, index + 1)

    return indexMap
  }, new Map<ShipmentListItem, number>())
}
