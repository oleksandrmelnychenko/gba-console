import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import {
  formatProductStorageDateTimeInput,
  isValidProductStorageDateTimeInput,
} from '../dateTime'
import type {
  ProductStorageAvailability,
  ProductStorageAvailableConsignment,
  ProductStoragePlacement,
  ProductStorageProduct,
  ProductStorageStorage,
} from '../types'

export const PRODUCT_STORAGES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { right: ['actions'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const PREVIEW_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const pageSizeOptions = ['50', '100', '150']
export const PRODUCT_STORAGES_SEARCH_DEBOUNCE_MS = 200
export const PRODUCT_STORAGES_ACTION_PERMISSION =
  PermissionKeys.WarehouseAccounting.Storages.PositionAction.Management
export const PRODUCT_STORAGES_EXPORT_PERMISSION =
  PermissionKeys.WarehouseAccounting.Storages.Document.Export
export const PRODUCT_STORAGES_PREVIEW_PERMISSION =
  PermissionKeys.WarehouseAccounting.Storages.Preview.Open

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const dateFormatter = new Intl.DateTimeFormat('uk-UA')

export type ProductStorageActionMode = 'return' | 'transfer' | 'writeoff'
export type ProductStorageActionScope = 'group' | 'single'

export type ProductStorageActionRow = {
  availability: ProductStorageAvailability
  changedQty: number
}

export type ProductStorageActionModalState = {
  mode: ProductStorageActionMode
  rows: ProductStorageActionRow[]
  scope: ProductStorageActionScope
} | null

export type ProductStorageActionForm = {
  cellNumber: string
  comment: string
  consignmentId: string
  fromDate: string
  isManagement: boolean
  qty: number | ''
  reason: string
  rowNumber: string
  storageNumber: string
  toStorageNetUid: string
}

export type ReturnConsignmentsState = {
  error: string | null
  isLoading: boolean
  items: ProductStorageAvailableConsignment[]
}

export type AvailabilityListState = {
  items: ProductStorageAvailability[]
  total: number
}

export function createActionForm(qty?: number): ProductStorageActionForm {
  return {
    cellNumber: '',
    comment: '',
    consignmentId: '',
    fromDate: formatProductStorageDateTimeInput(new Date()),
    isManagement: false,
    qty: typeof qty === 'number' && Number.isFinite(qty) ? qty : '',
    reason: '',
    rowNumber: '',
    storageNumber: '',
    toStorageNetUid: '',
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

export function createActionRows(
  availabilities: ProductStorageAvailability[],
): ProductStorageActionRow[] {
  return availabilities.map((availability) => ({
    availability,
    changedQty: getQuantity(availability) || 0,
  }))
}

export function buildTransferItems(
  actionModal: NonNullable<ProductStorageActionModalState>,
  form: ProductStorageActionForm,
) {
  return actionModal.rows.map((row) => ({
    Product: getAvailabilityProduct(row.availability),
    Qty: getActionRowQty(actionModal, row, form),
    Reason: form.reason.trim(),
  }))
}

export function buildWriteOffItems(
  actionModal: NonNullable<ProductStorageActionModalState>,
  form: ProductStorageActionForm,
) {
  return actionModal.rows.map((row) => ({
    Product: getAvailabilityProduct(row.availability),
    Qty: getActionRowQty(actionModal, row, form),
    Reason: form.reason.trim(),
  }))
}

function getActionRowQty(
  actionModal: NonNullable<ProductStorageActionModalState>,
  row: ProductStorageActionRow,
  form: ProductStorageActionForm,
): number {
  if (actionModal.scope === 'single') {
    return Number(form.qty)
  }

  return row.changedQty
}

export function validateAction(
  actionModal: NonNullable<ProductStorageActionModalState>,
  form: ProductStorageActionForm,
  context: {
    fromStorage: ProductStorageStorage | null
    selectedConsignment: ProductStorageAvailableConsignment | null
    toStorageNetUid: string
    toStorageOptions: { label: string; value: string }[]
  },
): string | null {
  if (!context.fromStorage) {
    return 'Не вдалося визначити склад'
  }

  if (!form.fromDate) {
    return 'Вкажіть дату операції'
  }

  if (!isValidProductStorageDateTimeInput(form.fromDate)) {
    return 'Вкажіть коректну дату операції'
  }

  if (actionModal.scope === 'single') {
    const row = actionModal.rows[0]
    const qty = Number(form.qty)
    const availableQty = getQuantity(row?.availability)
    const maxQty =
      actionModal.mode === 'return'
        ? getReturnMaxQty(availableQty, context.selectedConsignment)
        : availableQty

    if (!Number.isFinite(qty) || qty <= 0) {
      return 'Кількість має бути більшою за 0'
    }

    if (typeof maxQty === 'number' && qty > maxQty) {
      return 'Кількість не може перевищувати доступний залишок'
    }
  } else if (!actionModal.rows.every(isValidActionRow)) {
    return 'Кількість має бути більшою за 0 і не перевищувати доступний залишок'
  }

  if (actionModal.mode === 'transfer') {
    if (
      !context.toStorageNetUid ||
      !context.toStorageOptions.some((option) => option.value === context.toStorageNetUid)
    ) {
      return 'Оберіть склад призначення'
    }
  }

  if (actionModal.mode === 'return') {
    if (!context.selectedConsignment) {
      return 'Оберіть прихід для повернення'
    }

    if (!context.selectedConsignment.ConsignmentItemId) {
      return 'Обрана партія не має ConsignmentItemId'
    }
  }

  return null
}

export function isValidActionRow(row: ProductStorageActionRow): boolean {
  const availableQty = getQuantity(row.availability)

  return row.changedQty > 0 && (typeof availableQty !== 'number' || row.changedQty <= availableQty)
}

export function getReturnMaxQty(
  availableQty: number | undefined,
  selectedConsignment: ProductStorageAvailableConsignment | null,
): number | undefined {
  const remainingQty = selectedConsignment?.RemainingQty

  if (typeof availableQty === 'number' && typeof remainingQty === 'number') {
    return Math.min(availableQty, remainingQty)
  }

  return typeof remainingQty === 'number' ? remainingQty : availableQty
}

export function sumActionRows(rows: ProductStorageActionRow[]): number {
  return rows.reduce(
    (total, row) => total + (Number.isFinite(row.changedQty) ? row.changedQty : 0),
    0,
  )
}

export function getActionModeOptions(scope: ProductStorageActionScope) {
  if (scope === 'group') {
    return [
      { label: 'Переміщення', value: 'transfer' },
      { label: 'Списання', value: 'writeoff' },
    ]
  }

  return [
    { label: 'Переміщення', value: 'transfer' },
    { label: 'Повернення постачальнику', value: 'return' },
    { label: 'Списання', value: 'writeoff' },
  ]
}

export function getActionTitle(actionModal: NonNullable<ProductStorageActionModalState>): string {
  if (actionModal.scope === 'group') {
    return 'Групова операція зі складом'
  }

  return 'Операція зі складською позицією'
}

export function getActionSubmitLabel(mode: ProductStorageActionMode): string {
  if (mode === 'transfer') {
    return 'Перемістити'
  }

  if (mode === 'writeoff') {
    return 'Списати'
  }

  return 'Повернути'
}

export function getActionSuccessMessage(mode: ProductStorageActionMode): string {
  if (mode === 'transfer') {
    return 'Переміщення створено'
  }

  if (mode === 'writeoff') {
    return 'Списання створено'
  }

  return 'Повернення створено'
}

export function toNumberInputValue(value: number | string): number | '' {
  return typeof value === 'number' && Number.isFinite(value) ? value : ''
}

export function buildStorageOptions(
  storages: ProductStorageStorage[],
): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (storage.NetUid) {
      options.push({
        label: storage.Organization?.Name
          ? `${storage.Name} (${storage.Organization.Name})`
          : storage.Name || translate('Без назви'),
        value: storage.NetUid,
      })
    }

    return options
  }, [])
}

export function buildToStorageOptions(
  storages: ProductStorageStorage[],
  fromStorage: ProductStorageStorage | null,
  actionOptions: {
    isManagement: boolean
    canUseManagementActions: boolean
    scope: ProductStorageActionScope
  },
): { label: string; value: string }[] {
  const canUseCrossOrganizationStorages =
    actionOptions.canUseManagementActions &&
    (actionOptions.scope === 'single' || actionOptions.isManagement)

  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (!storage.NetUid || isSameStorage(storage, fromStorage)) {
      return options
    }

    if (!canUseCrossOrganizationStorages && !isSameStorageOrganization(storage, fromStorage)) {
      return options
    }

    options.push({
      label: [
        storage.Name,
        storage.Organization?.Name ? `(${storage.Organization.Name})` : '',
      ]
        .filter(Boolean)
        .join(' '),
      value: storage.NetUid,
    })

    return options
  }, [])
}

function isSameStorage(
  firstStorage?: ProductStorageStorage | null,
  secondStorage?: ProductStorageStorage | null,
): boolean {
  if (!firstStorage || !secondStorage) {
    return false
  }

  if (firstStorage.NetUid && secondStorage.NetUid) {
    return firstStorage.NetUid === secondStorage.NetUid
  }

  return Boolean(firstStorage.Id && secondStorage.Id && firstStorage.Id === secondStorage.Id)
}

export function resolveStorage(
  selectedStorage: ProductStorageStorage | null,
  availability?: ProductStorageAvailability,
): ProductStorageStorage | null {
  const availabilityStorage = availability?.Storage || null

  if (!availabilityStorage) {
    return selectedStorage || null
  }

  if (!selectedStorage || !isSameStorage(selectedStorage, availabilityStorage)) {
    return availabilityStorage
  }

  return {
    ...selectedStorage,
    ...availabilityStorage,
    ForDefective: availabilityStorage.ForDefective ?? selectedStorage.ForDefective,
    Id: availabilityStorage.Id ?? selectedStorage.Id,
    Name: availabilityStorage.Name || selectedStorage.Name,
    NetUid: availabilityStorage.NetUid || selectedStorage.NetUid,
    Organization: availabilityStorage.Organization || selectedStorage.Organization,
    OrganizationId: availabilityStorage.OrganizationId ?? selectedStorage.OrganizationId,
  }
}

function isSameStorageOrganization(
  storage: ProductStorageStorage,
  fromStorage: ProductStorageStorage | null,
): boolean {
  const fromOrganizationKey = getStorageOrganizationKey(fromStorage)

  if (!fromOrganizationKey) {
    return true
  }

  return getStorageOrganizationKey(storage) === fromOrganizationKey
}

function getStorageOrganizationKey(storage?: ProductStorageStorage | null): string {
  if (!storage) {
    return ''
  }

  if (storage.Organization?.NetUid) {
    return storage.Organization.NetUid
  }

  const organizationId = storage.OrganizationId ?? storage.Organization?.Id

  return organizationId ? String(organizationId) : ''
}

export function getAvailabilityKey(availability?: ProductStorageAvailability): string {
  if (!availability) {
    return ''
  }

  if (availability.NetUid) {
    return availability.NetUid
  }

  return [
    availability.ProductNetUid || availability.Product?.NetUid || availability.ProductId,
    availability.StorageNetUid || availability.Storage?.NetUid || availability.StorageId,
    getProductCode(availability),
  ]
    .filter(Boolean)
    .join(':')
}

export function getProductNetUid(availability?: ProductStorageAvailability): string {
  return availability?.Product?.NetUid || availability?.ProductNetUid || ''
}

export function getStorageNetUid(availability?: ProductStorageAvailability): string {
  return availability?.Storage?.NetUid || availability?.StorageNetUid || ''
}

export function getAvailabilityProduct(
  availability?: ProductStorageAvailability,
): ProductStorageProduct | undefined {
  if (!availability) {
    return undefined
  }

  return (
    availability.Product || {
      Id: availability.ProductId,
      Name: availability.ProductName,
      NetUid: availability.ProductNetUid,
      VendorCode: availability.VendorCode,
    }
  )
}

export function getConsignmentKey(consignment?: ProductStorageAvailableConsignment): string {
  if (!consignment) {
    return ''
  }

  return String(
    consignment.ConsignmentItemId ||
      `${consignment.ProductIncomeNumber || ''}:${consignment.FromDate || ''}`,
  )
}

export function hasReturnConsignmentItemId(
  consignment: ProductStorageAvailableConsignment,
): boolean {
  return Boolean(consignment.ConsignmentItemId)
}

export function matchesReturnConsignmentSearch(
  consignment: ProductStorageAvailableConsignment,
  normalizedSearchValue: string,
): boolean {
  if (!normalizedSearchValue) {
    return true
  }

  const searchableValue = normalizeReturnConsignmentSearchValue(
    [
      formatDate(consignment.FromDate),
      consignment.ProductIncomeNumber,
      getClientName(consignment.Supplier),
      consignment.Organization?.FullName,
      consignment.Organization?.Name,
      formatAmount(consignment.RemainingQty),
    ]
      .filter(Boolean)
      .join(' '),
  )

  return searchableValue.includes(normalizedSearchValue)
}

export function normalizeReturnConsignmentSearchValue(value: string): string {
  return value.trim().toLocaleLowerCase('uk-UA')
}

export function getClientName(
  client?: { FullName?: string; Name?: string; SupplierName?: string } | null,
): string {
  return client?.FullName || client?.SupplierName || client?.Name || ''
}

export function getProductCode(availability: ProductStorageAvailability): string | undefined {
  return availability.Product?.VendorCode || availability.VendorCode
}

export function getProductName(availability: ProductStorageAvailability): string | undefined {
  return availability.Product?.Name || availability.ProductName
}

export function getStorageName(availability: ProductStorageAvailability): string | undefined {
  return availability.Storage?.Name || availability.StorageName
}

export function getQuantity(availability: ProductStorageAvailability): number | undefined {
  return availability.Amount ?? availability.Qty
}

export function getPlacements(
  availability: ProductStorageAvailability,
): ProductStoragePlacement[] {
  return availability.Product?.ProductPlacements?.length
    ? availability.Product.ProductPlacements
    : availability.Placements || []
}

export function formatPlacements(placements: ProductStoragePlacement[]): string {
  const formattedPlacements = placements.reduce<string[]>((values, placement) => {
    const value = formatPlacement(placement)

    if (value) {
      values.push(value)
    }

    return values
  }, [])

  return formattedPlacements.join(', ')
}

function formatPlacement(placement: ProductStoragePlacement): string {
  const address = [placement.StorageNumber, placement.RowNumber, placement.CellNumber]
    .filter(Boolean)
    .join('-')
  const qty = formatAmount(placement.Qty)

  if (!address && qty === '-') {
    return ''
  }

  if (!address) {
    return `${translate('Кількість')} ${qty}`
  }

  return `${translate('Позиція')} ${address}. ${translate('Кількість')} ${qty}`
}

export function formatAmount(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '-'
  }

  return amountFormatter.format(value)
}

export function formatDate(value?: string | Date): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date)
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-'
  }

  return String(value)
}
