import {
  IncomePaymentOperationType,
  type AssignedPaymentOrder,
  type IncomePaymentOrder,
  type OutcomePaymentOrder,
} from './types'

export type IncomeDocumentStructureCalculationState = {
  calculatedOutcome: OutcomePaymentOrder | null
  error: string | null
  isCalculating: boolean
}

export const INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE: IncomeDocumentStructureCalculationState = {
  calculatedOutcome: null,
  error: null,
  isCalculating: false,
}

export function isClientPaymentReassignable(income: IncomePaymentOrder): boolean {
  return Number(income.OperationType) === IncomePaymentOperationType.ClientPayment && !income.IsCanceled && Boolean(income.NetUid)
}

export function hasIncomeDocumentStructure(income: IncomePaymentOrder): boolean {
  return Boolean(
    (income.RootAssignedPaymentOrder && !income.RootAssignedPaymentOrder.Deleted) ||
    getActiveIncomeAssignedPaymentOrders(income.AssignedPaymentOrders).length > 0,
  )
}

export function getIncomeDocumentStructureOutcomeToCalculate(income: IncomePaymentOrder): OutcomePaymentOrder | null {
  const rootOutcome = getIncomeAssignedOutcome(income.RootAssignedPaymentOrder)

  if (rootOutcome && !rootOutcome.Deleted) {
    return rootOutcome
  }

  return getActiveIncomeAssignedPaymentOrders(income.AssignedPaymentOrders)
    .map(getIncomeAssignedOutcome)
    .find((outcome): outcome is OutcomePaymentOrder => Boolean(outcome && !outcome.Deleted)) || null
}

export function getOutcomeOrderKey(order?: OutcomePaymentOrder | null): string {
  return String(order?.NetUid || order?.Id || order?.Number || order?.CustomNumber || order?.AdvanceNumber || '')
}

export function getActiveIncomeAssignedPaymentOrders(orders?: AssignedPaymentOrder[]): AssignedPaymentOrder[] {
  return (orders || []).filter((assignedOrder) => !assignedOrder.Deleted)
}

export function getIncomeAssignedOutcome(assignedOrder?: AssignedPaymentOrder | null): OutcomePaymentOrder | null {
  return assignedOrder?.AssignedOutcomePaymentOrder || assignedOrder?.RootOutcomePaymentOrder || null
}
