import { apiRequest } from '../../../shared/api/apiClient'

export type TotalMetricItem = {
  valueByDay: number | null
  increaseByDay: number | null
  isIncreaseByDay: boolean | null
  valueByMonth: number | null
  increaseByMonth: number | null
  isIncreaseByMonth: boolean | null
}

export type TotalVatSplitItem = {
  vat: TotalMetricItem
  nonVat: TotalMetricItem
}

export type TotalSupplyInvoices = {
  qtyInRoad: number
  qtyInSupplier: number
  totalQty: number
}

export type TotalDashboardSnapshot = {
  totalSales: TotalVatSplitItem
  totalIncomes: TotalVatSplitItem
  totalOutcomes: TotalVatSplitItem
  balanceByCurrency: Record<string, number | null>
  totalInvoices: TotalSupplyInvoices
}

export async function getTotalDashboard(signal?: AbortSignal): Promise<TotalDashboardSnapshot> {
  const raw = await apiRequest<unknown>('/totals/dashboard/get', signal ? { signal } : undefined)
  return normalizeTotalDashboardSnapshot(raw)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function readProp(record: Record<string, unknown>, pascalKey: string, camelKey: string): unknown {
  if (pascalKey in record) return record[pascalKey]
  return record[camelKey]
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return null
}

function toNullableBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function normalizeTotalMetricItem(raw: unknown): TotalMetricItem {
  const record = asRecord(raw)
  return {
    valueByDay: toNullableNumber(readProp(record, 'ValueByDay', 'valueByDay')),
    increaseByDay: toNullableNumber(readProp(record, 'IncreaseByDay', 'increaseByDay')),
    isIncreaseByDay: toNullableBoolean(readProp(record, 'IsIncreaseByDay', 'isIncreaseByDay')),
    valueByMonth: toNullableNumber(readProp(record, 'ValueByMonth', 'valueByMonth')),
    increaseByMonth: toNullableNumber(readProp(record, 'IncreaseByMonth', 'increaseByMonth')),
    isIncreaseByMonth: toNullableBoolean(readProp(record, 'IsIncreaseByMonth', 'isIncreaseByMonth')),
  }
}

function normalizeVatSplitItem(raw: unknown): TotalVatSplitItem {
  const record = asRecord(raw)
  return {
    vat: normalizeTotalMetricItem(readProp(record, 'VatItem', 'vatItem')),
    nonVat: normalizeTotalMetricItem(readProp(record, 'NotVatItem', 'notVatItem')),
  }
}

function normalizeBalances(raw: unknown): Record<string, number | null> {
  const record = asRecord(raw)
  const out: Record<string, number | null> = {}

  for (const [key, value] of Object.entries(record)) {
    const trimmed = key.trim()
    if (!trimmed) continue
    out[trimmed] = toNullableNumber(value)
  }

  return out
}

function normalizeSupplyInvoices(raw: unknown): TotalSupplyInvoices {
  const record = asRecord(raw)
  const qtyInRoad = toNullableNumber(readProp(record, 'QtyInRoad', 'qtyInRoad')) ?? 0
  const qtyInSupplier = toNullableNumber(readProp(record, 'QtyInSupplier', 'qtyInSupplier')) ?? 0
  const totalQty = toNullableNumber(readProp(record, 'TotalQty', 'totalQty')) ?? qtyInRoad + qtyInSupplier

  return {
    qtyInRoad: Math.max(0, qtyInRoad),
    qtyInSupplier: Math.max(0, qtyInSupplier),
    totalQty: Math.max(0, totalQty),
  }
}

export function normalizeTotalDashboardSnapshot(raw: unknown): TotalDashboardSnapshot {
  const record = asRecord(raw)
  return {
    totalSales: normalizeVatSplitItem(readProp(record, 'TotalSales', 'totalSales')),
    totalIncomes: normalizeVatSplitItem(readProp(record, 'TotalIncomes', 'totalIncomes')),
    totalOutcomes: normalizeVatSplitItem(readProp(record, 'TotalOutcomes', 'totalOutcomes')),
    balanceByCurrency: normalizeBalances(readProp(record, 'BalanceByCurrency', 'balanceByCurrency')),
    totalInvoices: normalizeSupplyInvoices(readProp(record, 'TotalInvoices', 'totalInvoices')),
  }
}
