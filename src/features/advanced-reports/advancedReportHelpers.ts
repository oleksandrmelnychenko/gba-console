import { formatLocalDate } from '../../shared/date/dateTime'
import { getOrganizationDisplayName } from '../../shared/organizations/organizationDisplayName'
import type {
  AdvancedReportRow,
  AdvancedReportsResponse,
  AssignedIncomePaymentOrder,
  AssignedPaymentOrder,
  NamedEntity,
  OutcomePaymentOrder,
} from './types'

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function getTotalRows(reports: AdvancedReportsResponse): number {
  const total = reports.TotalRowsQty ?? reports.Collection[0]?.TotalRowsQty
  return typeof total === 'number' && Number.isFinite(total) ? total : reports.Collection.length
}

export function buildAdvancedReportRows(orders: OutcomePaymentOrder[]): AdvancedReportRow[] {
  const rows: AdvancedReportRow[] = []

  for (const order of orders) {
    if (order.Deleted || !order.AdvanceNumber) {
      continue
    }
    rows.push(toAdvancedReportRow(order, rows.length))
  }

  return rows
}

function toAdvancedReportRow(order: OutcomePaymentOrder, index: number): AdvancedReportRow {
  const firstConsumablesOrder = getActiveRelatedConsumableOrders(order)[0]?.ConsumablesOrder

  return {
    amount: order.Amount,
    comment: order.Comment,
    currency: order.PaymentCurrencyRegister?.Currency?.Code || order.PaymentCurrencyRegister?.Currency?.Name,
    differenceAmount: order.DifferenceAmount,
    fromDate: order.FromDate,
    hasDocumentStructure: hasDocumentStructure(order),
    id: String(order.NetUid || order.Id || index),
    isUnderReport: order.IsUnderReport,
    number: order.AdvanceNumber,
    order,
    organization: getOrganizationDisplayName(order.Organization) || undefined,
    payedTo: getPayedTo(order),
    paymentMovement: order.PaymentMovementOperation?.PaymentMovement?.OperationName,
    paymentRegister: order.PaymentCurrencyRegister?.PaymentRegister?.Name,
    responsible: getEntityName(order.User),
    role: order.Colleague?.UserRole?.Name,
    rootAssigned: isActiveAssignedPaymentOrder(order.RootAssignedPaymentOrder),
    storage: getEntityName(firstConsumablesOrder?.ConsumablesStorage),
  }
}

export function getPayedTo(order: OutcomePaymentOrder): string | undefined {
  const colleagueName = getEntityName(order.Colleague)
  if (colleagueName) {
    return colleagueName
  }

  const organizations = getConsumableProductOrganizationNames(order.OutcomePaymentOrderConsumablesOrders || [])
  return unique(organizations).join(' ') || undefined
}

function getConsumableProductOrganizationNames(
  items: NonNullable<OutcomePaymentOrder['OutcomePaymentOrderConsumablesOrders']>,
): string[] {
  const names: string[] = []
  for (const item of items) {
    if (item.Deleted || item.ConsumablesOrder?.Deleted) {
      continue
    }
    const name = getEntityName(item.ConsumablesOrder?.ConsumableProductOrganization)
    if (name) {
      names.push(name)
    }
  }
  return names
}

export function getEntityName(entity?: NamedEntity | null): string | undefined {
  return (
    joinTruthyParts(entity?.FirstName, entity?.LastName, entity?.MiddleName) ||
    entity?.LastName ||
    entity?.FullName ||
    entity?.Name ||
    entity?.OperationName ||
    entity?.Code ||
    entity?.Number
  )
}

export function isActiveAssignedPaymentOrder(
  assignedPaymentOrder?: AssignedPaymentOrder | null,
): assignedPaymentOrder is AssignedPaymentOrder {
  if (!assignedPaymentOrder || assignedPaymentOrder.Deleted) {
    return false
  }

  const hasActiveOutcome =
    Boolean(
      assignedPaymentOrder.AssignedOutcomePaymentOrder
      && !assignedPaymentOrder.AssignedOutcomePaymentOrder.Deleted,
    ) ||
    Boolean(
      assignedPaymentOrder.RootOutcomePaymentOrder
      && !assignedPaymentOrder.RootOutcomePaymentOrder.Deleted,
    )
  const hasActiveIncome =
    Boolean(
      assignedPaymentOrder.AssignedIncomePaymentOrder
      && !assignedPaymentOrder.AssignedIncomePaymentOrder.Deleted,
    ) ||
    Boolean(
      assignedPaymentOrder.RootIncomePaymentOrder
      && !assignedPaymentOrder.RootIncomePaymentOrder.Deleted,
    )

  return hasActiveOutcome || hasActiveIncome
}

export function hasDocumentStructure(order: OutcomePaymentOrder): boolean {
  return (
    isActiveAssignedPaymentOrder(order.RootAssignedPaymentOrder) ||
    getActiveAssignedPaymentOrders(order.AssignedPaymentOrders).length > 0
  )
}

export function getDocumentStructureOutcomeToCalculate(order: OutcomePaymentOrder): OutcomePaymentOrder | null {
  const activeRootLink = isActiveAssignedPaymentOrder(order.RootAssignedPaymentOrder)
    ? order.RootAssignedPaymentOrder
    : null
  const rootOutcome = activeRootLink
    ? activeRootLink.AssignedOutcomePaymentOrder || activeRootLink.RootOutcomePaymentOrder || null
    : null

  if (rootOutcome && !rootOutcome.Deleted) {
    return rootOutcome
  }

  if (getActiveAssignedPaymentOrders(order.AssignedPaymentOrders).length > 0) {
    return order
  }

  return null
}

export function getActiveAssignedPaymentOrders(orders?: AssignedPaymentOrder[]): AssignedPaymentOrder[] {
  return (orders || []).filter((assignedPaymentOrder) =>
    isActiveAssignedPaymentOrder(assignedPaymentOrder),
  )
}

export function getActiveRelatedConsumableOrders(
  order?: OutcomePaymentOrder | null,
): NonNullable<OutcomePaymentOrder['OutcomePaymentOrderConsumablesOrders']> {
  return (order?.OutcomePaymentOrderConsumablesOrders || []).filter(
    (item) => !item.Deleted && item.ConsumablesOrder && !item.ConsumablesOrder.Deleted,
  )
}

export function getRelatedOrderKey(
  item: NonNullable<OutcomePaymentOrder['OutcomePaymentOrderConsumablesOrders']>[number],
  index: number,
): string {
  return String(item.NetUid || item.Id || item.ConsumablesOrder?.NetUid || item.ConsumablesOrder?.Id || `related-${index}`)
}

export function getAssignedPaymentOrderKey(assignedPaymentOrder: AssignedPaymentOrder, index: number): string {
  return String(
    assignedPaymentOrder.NetUid ||
      assignedPaymentOrder.Id ||
      assignedPaymentOrder.AssignedOutcomePaymentOrder?.NetUid ||
      assignedPaymentOrder.AssignedIncomePaymentOrder?.NetUid ||
      `assigned-${index}`,
  )
}

export function getOutcomePaymentOrderTypeLabel(order: OutcomePaymentOrder, t: (value: string) => string): string {
  return getPaymentRegisterTypeLabel(order.PaymentCurrencyRegister?.PaymentRegister?.Type, t, 'outcome')
}

export function getIncomePaymentOrderTypeLabel(
  order: AssignedIncomePaymentOrder,
  t: (value: string) => string,
): string {
  return getPaymentRegisterTypeLabel(order.PaymentRegister?.Type, t, 'income')
}

function getPaymentRegisterTypeLabel(
  type: number | undefined,
  t: (value: string) => string,
  direction: 'income' | 'outcome',
): string {
  if (type === 0) {
    return direction === 'income' ? t('Прибутковий касовий ордер') : t('Видатковий касовий ордер')
  }
  if (type === 2) {
    return direction === 'income' ? t('Прибутковий банківський ордер') : t('Видатковий банківський ордер')
  }
  return direction === 'income' ? t('Прибутковий картковий ордер') : t('Видатковий картковий ордер')
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values))
}

function joinTruthyParts(...parts: Array<string | undefined>): string {
  return parts.filter((part): part is string => Boolean(part)).join(' ')
}

export function toSelectOptions<T extends { NetUid?: string }>(
  items: T[],
  getLabel: (item: T) => string | undefined,
) {
  return items.flatMap((item) => {
    if (!item.NetUid) {
      return []
    }
    return [
      {
        label: getLabel(item) || item.NetUid,
        value: item.NetUid,
      },
    ]
  })
}

export function shiftDate(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return formatLocalDate(date)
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

export function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '—'
}

export function formatMoneyWithCurrency(value?: number, currency?: string): string {
  if (!hasNumber(value)) {
    return displayValue(undefined)
  }
  const formatted = formatMoney(value)
  return currency ? `${formatted} ${currency}` : formatted
}

export function hasNumber(value?: number): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—'
  }
  return value || '—'
}
