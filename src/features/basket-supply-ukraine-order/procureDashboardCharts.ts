import type { RankedBarRow } from '../../shared/ui/charts'
import { truncateChartLabel } from '../../shared/ui/charts'
import { topItemShortage } from './procurementTotals'
import type { ProcurementDaysOfCoverBucket, ProcurementTopItem } from './procurementTypes'

export type ShortageComparisonRow = RankedBarRow & {
  productId: number
  onHand: number
  reorderPoint: number
  suggestedQty: number
  shortage: number
  urgency: string
  measureUnit?: string | null
}

export type SupplierUrgencyRow = RankedBarRow & {
  critical: number
  high: number
  normal: number
  none: number
}

export type SupplierConfirmedCostRow = RankedBarRow & {
  producerId: number | null
  itemCount: number
}

export function buildShortageComparisonRows(
  items: ProcurementTopItem[],
  limit = 10,
): ShortageComparisonRow[] {
  return items.slice(0, limit).map((item) => {
    const rawLabel = item.vendor_code?.trim()
      ? `${item.vendor_code.trim()} · ${item.product_name || item.product_id}`
      : item.product_name?.trim() || `#${item.product_id}`

    return {
      key: String(item.product_id),
      label: truncateChartLabel(rawLabel, 24),
      value: Math.round(topItemShortage(item) * 100) / 100,
      productId: item.product_id,
      onHand: item.on_hand,
      reorderPoint: item.reorder_point,
      suggestedQty: item.suggested_qty,
      shortage: topItemShortage(item),
      urgency: item.urgency,
      measureUnit: item.measure_unit,
      color: item.urgency === 'critical' ? 'red.6' : item.urgency === 'high' ? 'orange.6' : 'blue.6',
    }
  })
}

export function buildSupplierUrgencyRows(
  items: ProcurementTopItem[],
  limit = 10,
): SupplierUrgencyRow[] {
  const bySupplier = new Map<string, SupplierUrgencyRow>()

  for (const item of items) {
    const supplierName =
      item.producer_name?.trim() ||
      (typeof item.producer_id === 'number' ? `#${item.producer_id}` : '')
    if (!supplierName) {
      continue
    }

    const existing = bySupplier.get(supplierName) ?? {
      key: supplierName,
      label: truncateChartLabel(supplierName, 20),
      value: 0,
      critical: 0,
      high: 0,
      normal: 0,
      none: 0,
    }

    if (item.urgency === 'critical') existing.critical += 1
    else if (item.urgency === 'high') existing.high += 1
    else if (item.urgency === 'normal') existing.normal += 1
    else existing.none += 1

    existing.value += 1
    bySupplier.set(supplierName, existing)
  }

  return Array.from(bySupplier.values())
    .toSorted((left, right) => right.critical - left.critical || right.value - left.value)
    .slice(0, limit)
}

export function buildConfirmedCostBySupplierRows(
  items: ProcurementTopItem[],
  limit = 10,
): SupplierConfirmedCostRow[] {
  const bySupplier = new Map<string, SupplierConfirmedCostRow>()

  for (const item of items) {
    const lineCost = item.evidence?.line_cost_eur
    if (
      !item.evidence?.budget_eligible ||
      typeof lineCost !== 'number' ||
      !Number.isFinite(lineCost) ||
      !(lineCost > 0)
    ) {
      continue
    }

    const supplierName =
      item.producer_name?.trim() ||
      (typeof item.producer_id === 'number' ? `#${item.producer_id}` : 'Інші')

    const existing = bySupplier.get(supplierName) ?? {
      key: supplierName,
      label: truncateChartLabel(supplierName, 20),
      value: 0,
      producerId: item.producer_id ?? null,
      itemCount: 0,
      color: 'violet.6',
    }

    existing.value = Math.round((existing.value + lineCost) * 100) / 100
    existing.itemCount += 1
    bySupplier.set(supplierName, existing)
  }

  return Array.from(bySupplier.values())
    .toSorted((left, right) => right.value - left.value)
    .slice(0, limit)
}

export function mapDaysOfCoverChartRows(
  buckets: ProcurementDaysOfCoverBucket[],
): Array<{ bucket: string; count: number }> {
  return buckets.map((entry) => ({
    bucket: entry.bucket,
    count: entry.count,
  }))
}
