import { apiRequest } from '../../../shared/api/apiClient'
import type {
  AdvancedReportsResponse,
  AdvancedReportsSearchParams,
  AssignedIncomePaymentOrder,
  AssignedPaymentOrder,
  CompanyCarFueling,
  ConsumablesOrderItem,
  Currency,
  OutcomePaymentOrder,
  OutcomePaymentOrderConsumablesOrder,
  PaymentMovement,
  PaymentRegister,
} from '../types'

export async function getAdvancedReports(params: AdvancedReportsSearchParams): Promise<AdvancedReportsResponse> {
  const result = await apiRequest<unknown>('/payments/orders/outcome/advanced-reports/registry', {
    query: {
      currencyNetId: params.currencyNetId || undefined,
      from: params.from,
      limit: params.limit,
      offset: params.offset,
      paymentMovementNetId: params.paymentMovementNetId || undefined,
      registerNetId: params.registerNetId || undefined,
      to: params.to,
      value: params.value || undefined,
    },
  })

  return normalizeAdvancedReportsResponse(result)
}

export async function calculateAdvancedReportOrder(order: OutcomePaymentOrder): Promise<OutcomePaymentOrder | null> {
  const result = await apiRequest<unknown>('/payments/orders/outcome/advanced-reports/structure/calculate', {
    body: sanitizeStructureCalculateOrder(order),
    method: 'POST',
  })

  return normalizeOutcomePaymentOrder(result)
}

export async function getAdvancedReportCurrencies(): Promise<Currency[]> {
  const result = await apiRequest<unknown>('/currencies/all')

  return readArrayPayload(result, ['Items', 'Currencies', 'Data']) as Currency[]
}

export async function getAdvancedReportPaymentMovements(
  context: 'open' | 'edit',
): Promise<PaymentMovement[]> {
  const result = await apiRequest<unknown>(
    `/payments/movements/advanced-reports/report/${context}/all`,
  )

  return readArrayPayload(result, ['Items', 'PaymentMovements', 'Data']) as PaymentMovement[]
}

export async function searchAdvancedReportPaymentRegisters(value = ''): Promise<PaymentRegister[]> {
  const result = await apiRequest<unknown>('/payments/registers/search', {
    query: {
      value,
    },
  })

  return readArrayPayload(result, ['Items', 'PaymentRegisters', 'Data']) as PaymentRegister[]
}

function normalizeAdvancedReportsResponse(result: unknown): AdvancedReportsResponse {
  const payload = result && typeof result === 'object' && !Array.isArray(result)
    ? (result as Partial<AdvancedReportsResponse>)
    : {}

  const collection = readCollection(readArrayPayload(result, ['Collection', 'Items', 'OutcomePaymentOrders', 'Data']))

  return {
    Collection: collection,
    NegativeDifferenceAmount: readNumber(payload.NegativeDifferenceAmount),
    PositiveDifferenceAmount: readNumber(payload.PositiveDifferenceAmount),
    TotalRowsQty: readNumber(payload.TotalRowsQty) || readNumber(collection[0]?.TotalRowsQty),
  }
}

function readCollection(value: unknown[]): OutcomePaymentOrder[] {
  return value
    .map(normalizeOutcomePaymentOrder)
    .filter((order): order is OutcomePaymentOrder => Boolean(order))
}

function normalizeOutcomePaymentOrder(result: unknown): OutcomePaymentOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const order = result as OutcomePaymentOrder
  if (order.Deleted) {
    return null
  }

  return {
    ...order,
    ...(Array.isArray(order.AssignedPaymentOrders)
      ? {
          AssignedPaymentOrders: order.AssignedPaymentOrders
            .map(normalizeAssignedPaymentOrder)
            .filter((item): item is AssignedPaymentOrder => Boolean(item)),
        }
      : {}),
    ...(Array.isArray(order.CompanyCarFuelings)
      ? {
          CompanyCarFuelings: order.CompanyCarFuelings.filter(
            (fueling): fueling is CompanyCarFueling =>
              Boolean(fueling && typeof fueling === 'object' && !fueling.Deleted),
          ),
        }
      : {}),
    OutcomePaymentOrderConsumablesOrders: Array.isArray(order.OutcomePaymentOrderConsumablesOrders)
      ? order.OutcomePaymentOrderConsumablesOrders
          .map(normalizeOutcomePaymentOrderConsumablesOrder)
          .filter((item): item is OutcomePaymentOrderConsumablesOrder => Boolean(item))
      : [],
    ...('RootAssignedPaymentOrder' in order
      ? {
          RootAssignedPaymentOrder: normalizeAssignedPaymentOrder(order.RootAssignedPaymentOrder),
        }
      : {}),
  }
}

function normalizeAssignedPaymentOrder(result: unknown): AssignedPaymentOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const link = result as AssignedPaymentOrder
  if (link.Deleted) {
    return null
  }

  const assignedOutcome = normalizeOutcomePaymentOrder(link.AssignedOutcomePaymentOrder)
  const rootOutcome = normalizeOutcomePaymentOrder(link.RootOutcomePaymentOrder)
  const assignedIncome = normalizeAssignedIncomePaymentOrder(link.AssignedIncomePaymentOrder)
  const rootIncome = normalizeAssignedIncomePaymentOrder(link.RootIncomePaymentOrder)

  if (!assignedOutcome && !rootOutcome && !assignedIncome && !rootIncome) {
    return null
  }

  return {
    ...link,
    ...('AssignedIncomePaymentOrder' in link ? { AssignedIncomePaymentOrder: assignedIncome } : {}),
    ...('AssignedOutcomePaymentOrder' in link ? { AssignedOutcomePaymentOrder: assignedOutcome } : {}),
    ...('RootIncomePaymentOrder' in link ? { RootIncomePaymentOrder: rootIncome } : {}),
    ...('RootOutcomePaymentOrder' in link ? { RootOutcomePaymentOrder: rootOutcome } : {}),
  }
}

function normalizeAssignedIncomePaymentOrder(result: unknown): AssignedIncomePaymentOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const income = result as AssignedIncomePaymentOrder
  return income.Deleted ? null : income
}

function sanitizeStructureCalculateOrder(order: OutcomePaymentOrder): OutcomePaymentOrder {
  return {
    ...order,
    ...(Array.isArray(order.AssignedPaymentOrders)
      ? {
          AssignedPaymentOrders: order.AssignedPaymentOrders
            .map(sanitizeAssignedPaymentOrderForCalculate)
            .filter((item): item is AssignedPaymentOrder => Boolean(item)),
        }
      : {}),
    ...(Array.isArray(order.CompanyCarFuelings)
      ? {
          CompanyCarFuelings: order.CompanyCarFuelings.filter(
            (fueling): fueling is CompanyCarFueling =>
              Boolean(fueling && typeof fueling === 'object' && !fueling.Deleted),
          ),
        }
      : {}),
    ...(Array.isArray(order.OutcomePaymentOrderConsumablesOrders)
      ? {
          OutcomePaymentOrderConsumablesOrders: order.OutcomePaymentOrderConsumablesOrders
            .map(normalizeOutcomePaymentOrderConsumablesOrder)
            .filter((item): item is OutcomePaymentOrderConsumablesOrder => Boolean(item))
            .map((item) => ({
              ...item,
              ConsumablesOrder: item.ConsumablesOrder
                ? {
                    ...item.ConsumablesOrder,
                    TotalAmount: 0,
                    TotalAmountWithoutVAT: 0,
                  }
                : null,
            })),
        }
      : {}),
    ...('RootAssignedPaymentOrder' in order
      ? {
          RootAssignedPaymentOrder: sanitizeAssignedPaymentOrderForCalculate(
            order.RootAssignedPaymentOrder,
          ),
        }
      : {}),
  }
}

function sanitizeAssignedPaymentOrderForCalculate(
  link: AssignedPaymentOrder | null | undefined,
): AssignedPaymentOrder | null {
  const normalized = normalizeAssignedPaymentOrder(link)
  if (!normalized) {
    return null
  }

  return {
    ...normalized,
    ...(normalized.AssignedOutcomePaymentOrder
      ? {
          AssignedOutcomePaymentOrder: sanitizeStructureCalculateOrder(
            normalized.AssignedOutcomePaymentOrder,
          ),
        }
      : {}),
    ...(normalized.RootOutcomePaymentOrder
      ? {
          RootOutcomePaymentOrder: sanitizeStructureCalculateOrder(
            normalized.RootOutcomePaymentOrder,
          ),
        }
      : {}),
  }
}

function normalizeOutcomePaymentOrderConsumablesOrder(result: unknown): OutcomePaymentOrderConsumablesOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const item = result as OutcomePaymentOrderConsumablesOrder
  const order = item.ConsumablesOrder
  if (item.Deleted || order?.Deleted) {
    return null
  }

  return {
    ...item,
    ConsumablesOrder: order
      ? {
          ...order,
          ConsumablesOrderItems: Array.isArray(order.ConsumablesOrderItems)
            ? order.ConsumablesOrderItems
                .filter(
                  (orderItem): orderItem is ConsumablesOrderItem =>
                    Boolean(orderItem && typeof orderItem === 'object' && !orderItem.Deleted),
                )
            : [],
        }
      : null,
  }
}

function readArrayPayload(result: unknown, keys: string[]): unknown[] {
  if (Array.isArray(result)) {
    return result
  }

  if (!result || typeof result !== 'object') {
    return []
  }

  const payload = result as Record<string, unknown>

  for (const key of keys) {
    if (Array.isArray(payload[key])) {
      return payload[key] as unknown[]
    }
  }

  return []
}

function readNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }

  return 0
}
