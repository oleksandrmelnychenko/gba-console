import { formatLocalDate } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import type {
  EntityFields,
  ReturnOrderItemDraft,
  SalesReturn,
  SalesReturnClient,
  SalesReturnItem,
  SalesReturnItemStatusValue,
  SalesReturnOrderItem,
  SalesReturnSale,
  SalesReturnStorage,
} from '../types'
import { decimalParts } from '../../basket-supply-ukraine-order/procurementDecimals'
import { getEntityName, readNumber } from '../utils'

export const SALE_ITEMS_TABLE_LAYOUT = {
  columnPinning: {
    left: ['select'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const DETAIL_ITEMS_TABLE_LAYOUT = {
  columnPinning: {
    left: ['vendorCode'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const RETURNS_TABLE_LAYOUT = {
  columnPinning: {
    left: ['number', 'date'],
    // Pin the amount together with the actions — otherwise «Сума» slid under
    // the pinned actions on horizontal scroll and its tail was cut off.
    right: ['total', 'actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export type SaleItemRow = {
  item: SalesReturnOrderItem
  sale: SalesReturnSale
}

export type ReturnsListState = {
  isLoading: boolean
  items: SalesReturn[]
}

export type SalesSearchState = {
  isLoading: boolean
  sales: SalesReturnSale[]
}

export type ItemEditorState = {
  draft?: ReturnOrderItemDraft
  row: SaleItemRow
}

export function filterReturns(rows: SalesReturn[], value: string): SalesReturn[] {
  const query = value.trim().toLowerCase()

  if (!query) {
    return rows
  }

  return rows.filter((saleReturn) => {
    const itemTokens = (saleReturn.SaleReturnItems ?? []).flatMap((item) => [
      getReturnUserName(item.CreatedBy),
      item.Storage?.Name,
      item.OrderItem?.Product?.VendorCode,
      item.OrderItem?.Product?.MainOriginalNumber,
      item.OrderItem?.Product?.Name,
      item.OrderItem?.Product?.NameUA,
      item.OrderItem?.Order?.Sale?.Client?.RegionCode?.Value,
      item.OrderItem?.Order?.Sale?.Client?.USREOU,
      item.OrderItem?.Order?.Sale?.ClientAgreement?.Client?.RegionCode?.Value,
      item.OrderItem?.Order?.Sale?.ClientAgreement?.Client?.USREOU,
    ])
    const haystack = [
      saleReturn.Number,
      saleReturn.Client?.FullName,
      saleReturn.Client?.Name,
      saleReturn.Client?.RegionCode?.Value,
      saleReturn.Client?.USREOU,
      saleReturn.ClientAgreement?.Agreement?.Name,
      saleReturn.ClientAgreement?.Agreement?.FullName,
      saleReturn.ClientAgreement?.Agreement?.Organization?.Name,
      getReturnUserName(saleReturn.CreatedBy),
      getSaleNumbers(saleReturn),
      saleReturn.Storage?.Name,
      ...itemTokens,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return haystack.includes(query)
  })
}

export function getReturnUserName(user?: SalesReturn['CreatedBy']): string {
  return user?.FullName?.trim() || [user?.LastName, user?.Name].filter(Boolean).join(' ').trim()
}

export function canCancelSaleReturn(
  saleReturn: SalesReturn,
  options: {
    canCancelAnyReturn: boolean
    canManageReturns: boolean
    currentUserId: number | null
    currentUserNetUid: string
  },
): boolean {
  if (!options.canManageReturns || saleReturn.IsCanceled) {
    return false
  }

  if (options.canCancelAnyReturn) {
    return true
  }

  if (
    (options.currentUserId !== null && saleReturn.CreatedById === options.currentUserId) ||
    isSameSalesReturnUser(saleReturn.CreatedBy, options.currentUserNetUid, options.currentUserId)
  ) {
    return true
  }

  const items = saleReturn.SaleReturnItems ?? []

  return (
    items.length > 0 &&
    items.every((item) =>
      isOrderItemOwnedByUser(item.OrderItem, options.currentUserNetUid, options.currentUserId),
    )
  )
}

function isOrderItemOwnedByUser(
  orderItem: SalesReturnOrderItem | null | undefined,
  currentUserNetUid: string,
  currentUserId: number | null,
): boolean {
  if (!orderItem) {
    return false
  }

  if (
    currentUserId !== null &&
    (orderItem.Order?.UserId === currentUserId ||
      orderItem.Order?.Sale?.UserId === currentUserId)
  ) {
    return true
  }

  return (
    isSameSalesReturnUser(orderItem.Order?.User, currentUserNetUid, currentUserId) ||
    isSameSalesReturnUser(orderItem.Order?.Sale?.User, currentUserNetUid, currentUserId)
  )
}

function isSameSalesReturnUser(
  candidate: { Id?: number; NetUid?: string } | null | undefined,
  currentUserNetUid: string,
  currentUserId: number | null,
): boolean {
  if (!candidate) {
    return false
  }

  const candidateNetUid = candidate.NetUid?.trim().toLowerCase() ?? ''
  if (currentUserNetUid && candidateNetUid && candidateNetUid === currentUserNetUid) {
    return true
  }

  return currentUserId !== null && typeof candidate.Id === 'number' && candidate.Id === currentUserId
}

export function invoicedQuantity(item: SalesReturnOrderItem): number | undefined {
  // The return search deducts previous returns from Qty.
  const remaining = readNumber(item.Qty)
  return remaining === undefined ? undefined : remaining + (readNumber(item.ReturnedQty) ?? 0)
}

function sameReturnEntity(left?: EntityFields | null, right?: EntityFields | null): boolean {
  if (left?.Id && right?.Id) return left.Id === right.Id
  const uid = left?.NetUid
  return Boolean(uid && uid !== '00000000-0000-0000-0000-000000000000' && uid === right?.NetUid)
}

function getReturnScopeReason(selected?: SalesReturnSale | null, sale?: SalesReturnSale | null) {
  if (!selected || selected === sale) return null

  const first = selected.ClientAgreement
  const next = sale?.ClientAgreement
  if (!sameReturnEntity(first?.Client, next?.Client)) {
    return {
      label: 'Потрібен один клієнт',
      hint: 'Оберіть накладні одного клієнта. Для іншого клієнта створіть окреме повернення.',
    }
  }

  const firstAgreement = first?.Agreement
  const nextAgreement = next?.Agreement
  const firstOrgId = firstAgreement?.OrganizationId ?? firstAgreement?.Organization?.Id
  const nextOrgId = nextAgreement?.OrganizationId ?? nextAgreement?.Organization?.Id
  const sameOrganization = firstOrgId && nextOrgId
    ? firstOrgId === nextOrgId
    : sameReturnEntity(firstAgreement?.Organization, nextAgreement?.Organization)
  if (!sameOrganization) {
    return {
      label: 'Потрібна одна організація',
      hint: 'Оберіть накладні однієї організації. Для іншої організації створіть окреме повернення.',
    }
  }

  return null
}

export function getReturnUnavailableReason(row: SaleItemRow, selected?: SalesReturnSale | null) {
  if (row.item.HasCompleteReturnMovement === true) return getReturnScopeReason(selected, row.sale)

  if (row.item.HasCompleteReturnMovement !== false) {
    return {
      label: 'Складську готовність не підтверджено',
      hint: 'Сервер не повідомив, чи проведено накладну по складу. Оновіть пошук; до підтвердження повернення недоступне.',
    }
  }

  const remainingQty = readNumber(row.item.Qty)
  const returnedQty = readNumber(row.item.ReturnedQty) ?? 0
  const importedReturnedQty = readNumber(row.item.ImportedReturnedQty) ?? 0
  const availableQty = readNumber(row.item.AvailableQty)

  if (
    (remainingQty !== undefined && remainingQty - importedReturnedQty <= 0 && returnedQty + importedReturnedQty > 0)
    || (availableQty !== undefined && availableQty <= 0 && ((remainingQty ?? 0) > 0 || returnedQty + importedReturnedQty > 0))
  ) {
    return {
      label: 'Повністю повернено',
      hint: 'Усю кількість за цією позицією вже повернено. Залишок до повернення — 0.',
    }
  }

  if (row.sale.IsImported === true) {
    return {
      label: 'Немає складського списання',
      hint: 'Накладну імпортовано з 1С, і для цієї позиції немає повного складського списання або її вже повністю повернено. Повернення за нею недоступне.',
    }
  }

  if (row.sale.IsAcceptedToPacking === false) {
    return {
      label: 'Не допущено до відвантаження',
      hint: 'Розблокуйте продаж для відвантаження в розділі «Продажі» або проведіть оплату накладної. Повернення доступне після складського списання цієї позиції.',
    }
  }

  return {
    label: 'Складське проведення не завершено',
    hint: 'Складське списання цієї позиції ще не проведено повністю. Повернення стане доступним після складського проведення накладної.',
  }
}

export function flattenSaleItemRows(sales: SalesReturnSale[]): SaleItemRow[] {
  return sales.flatMap((sale) =>
    (sale.Order?.OrderItems || []).map((item) => ({
      item: {
        ...item,
        Order: {
          ...item.Order,
          Sale: sale,
        },
      },
      sale,
    })),
  )
}

function proportionalMoney(total: number | undefined, quantity: number, totalQuantity?: number): number | undefined {
  if (total == null || !Number.isFinite(total) || !Number.isFinite(quantity) ||
      totalQuantity == null || !Number.isFinite(totalQuantity) || totalQuantity <= 0) return undefined

  const money = decimalParts(Math.abs(total))
  const part = decimalParts(quantity)
  const whole = decimalParts(totalQuantity)
  const numerator = money.coefficient * part.coefficient * 10n ** BigInt(whole.scale + 2)
  const denominator = whole.coefficient * 10n ** BigInt(money.scale + part.scale)
  const cents = (numerator + denominator / 2n) / denominator
  const roundedCents = Number(cents)
  return Number.isSafeInteger(roundedCents) ? Math.sign(total) * roundedCents / 100 : undefined
}

export function draftReviewItem(draft: ReturnOrderItemDraft): SalesReturnItem {
  const { orderItem, qty } = draft
  const needsAllocation = Boolean(
    orderItem.ReturnedQty || orderItem.ImportedReturnedQty || orderItem.OrderItemsGroupByProduct?.length,
  )
  const share = (total?: number) =>
    needsAllocation ? undefined : proportionalMoney(total, qty, orderItem.Qty)

  return {
    Id: orderItem.Id,
    NetUid: orderItem.NetUid,
    OrderItem: orderItem,
    Qty: qty,
    SaleReturnItemStatus: draft.status,
    Storage: draft.storage,
    AmountLocal: share(orderItem.TotalAmountLocal),
    VatAmountLocal: share(orderItem.TotalVat),
  }
}

export function returnUnitPrice(item: SalesReturnItem): number | undefined {
  return proportionalMoney(item.AmountLocal, 1, item.Qty)
}

export function groupDraftsByClient(drafts: ReturnOrderItemDraft[]): Array<{
  key: string
  clientName: string
  drafts: ReturnOrderItemDraft[]
}> {
  const groups: Array<{ key: string; clientName: string; drafts: ReturnOrderItemDraft[] }> = []

  drafts.forEach((draft) => {
    const client = draft.orderItem.Order?.Sale?.ClientAgreement?.Client
    const key = client ? getEntityKey(client) : ''
    const existing = groups.find((group) => group.key === key)

    if (existing) {
      existing.drafts.push(draft)
      return
    }

    groups.push({
      clientName: getEntityName(client),
      drafts: [draft],
      key,
    })
  })

  return groups
}

export function validateDraft({
  item,
  qty,
  status,
  storage,
  t,
}: {
  item: SalesReturnOrderItem
  qty: number | ''
  status?: SalesReturnItemStatusValue
  storage: SalesReturnStorage | null
  t: (value: string) => string
}) {
  const numericQty = typeof qty === 'number' ? qty : 0
  const availableQty = readNumber(item.Qty)

  if (!Number.isFinite(numericQty) || numericQty <= 0) {
    return t('Кількість повернення має бути більшою за нуль')
  }

  if (typeof availableQty === 'number' && numericQty > availableQty) {
    return t('Кількість повернення не може перевищувати кількість у продажу')
  }

  if (typeof status !== 'number') {
    return t('Оберіть причину повернення')
  }

  if (!storage?.Id) {
    return t('Оберіть склад повернення')
  }

  return null
}

export function validateCreatePayload(drafts: ReturnOrderItemDraft[], t: (value: string) => string): string | null {
  if (!drafts.length) {
    return t('Оберіть хоча б одну позицію для повернення')
  }

  const firstSale = drafts[0].orderItem.Order?.Sale
  for (const draft of drafts) {
    const reason = getReturnScopeReason(firstSale, draft.orderItem.Order?.Sale)
    if (reason) return t(reason.hint)
  }

  const agreementKeys = new Set(
    drafts.flatMap((draft) => {
      const agreement = draft.orderItem.Order?.Sale?.ClientAgreement
      const key = agreement?.NetUid || (agreement?.Id ? String(agreement.Id) : '')
      return key ? [key] : []
    }),
  )

  if (agreementKeys.size > 1) {
    return t('Повернення можна створити лише в межах одного договору')
  }

  const currencyCodes = new Set(
    drafts.flatMap((draft) => {
      const code = draft.orderItem.Order?.Sale?.ClientAgreement?.Agreement?.Currency?.Code
        ?.trim()
        .toUpperCase()
      return code ? [code] : []
    }),
  )

  if (currencyCodes.size > 1) {
    return t('Повернення не може містити позиції з різними валютами')
  }

  const invalidDraft = drafts.find((draft) => !draft.storage?.Id || typeof draft.status !== 'number' || draft.qty <= 0)

  if (invalidDraft) {
    return t('Перевірте кількість, причину та склад у вибраних позиціях')
  }

  return null
}

export function getSaleNumbers(saleReturn: SalesReturn): string {
  const numbers = new Set<string>()

  ;(saleReturn.SaleReturnItems || []).forEach((item) => {
    const saleNumber = item.OrderItem?.Order?.Sale?.SaleNumber?.Value

    if (saleNumber) {
      numbers.add(saleNumber)
    }
  })

  return [...numbers].join(' ')
}

export function getOrderItemKey(item: SalesReturnOrderItem): string {
  return item.NetUid || String(item.Id || '')
}

export function getEntityKey(entity: { Id?: number; NetUid?: string }): string {
  return entity.NetUid || String(entity.Id || '')
}

export function mergeSelectedClient(
  clients: SalesReturnClient[],
  selectedClient: SalesReturnClient | null,
): SalesReturnClient[] {
  if (!selectedClient || clients.some((client) => getEntityKey(client) === getEntityKey(selectedClient))) {
    return clients
  }

  return [selectedClient, ...clients]
}

export function getClientOptionLabel(client: SalesReturnClient): string {
  return [client.FullName || client.Name, client.RegionCode?.Value, client.USREOU]
    .filter(Boolean)
    .join(' · ')
}

export function shiftDateInput(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  return formatLocalDate(date)
}
