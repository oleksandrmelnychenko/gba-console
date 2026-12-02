import {
  buildDonutBreakdown,
  truncateChartLabel,
  type DonutBreakdownInput,
  type DonutBreakdownSlice,
  type RankedBarRow,
} from '../../shared/ui/charts'
import type { ProcurementUrgency, ReorderSuggestion } from './procurementTypes'

export type BuyerCoverBucketRow = {
  bucket: string
  belowLead: number
  aboveLead: number
}

const URGENCY_META: Array<{ key: ProcurementUrgency; label: string; color: string }> = [
  { key: 'critical', label: 'Критична', color: 'red.6' },
  { key: 'high', label: 'Висока', color: 'orange.6' },
  { key: 'normal', label: 'Звичайна', color: 'yellow.6' },
  { key: 'none', label: 'Достатньо', color: 'gray.5' },
]

const TOP_LINE_COLOR: Record<ProcurementUrgency, string> = {
  critical: 'red.6',
  high: 'orange.6',
  normal: 'yellow.6',
  none: 'blue.6',
}

const COVER_BUCKET_LABELS = ['0 дн.', '1–7', '8–14', '15–30', '31–60', '>60'] as const

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function coverBucketIndex(days: number): number {
  if (days <= 0) return 0
  if (days <= 7) return 1
  if (days <= 14) return 2
  if (days <= 30) return 3
  if (days <= 60) return 4
  return 5
}

export function buildBuyerUrgencySpendSlices(
  items: ReorderSuggestion[],
  getQty: (item: ReorderSuggestion) => number,
): { slices: DonutBreakdownSlice[]; totalPricedEur: number; unpricedCount: number } {
  const totals: Record<ProcurementUrgency, number> = {
    critical: 0,
    high: 0,
    normal: 0,
    none: 0,
  }
  let totalPricedEur = 0
  let unpricedCount = 0

  for (const item of items) {
    const qty = getQty(item)
    if (!Number.isFinite(qty) || qty <= 0) {
      continue
    }

    if (item.unit_cost_eur === null || !Number.isFinite(item.unit_cost_eur)) {
      unpricedCount += 1
      continue
    }

    const lineEur = round2(qty * item.unit_cost_eur)
    if (lineEur <= 0) {
      continue
    }

    totals[item.urgency] = round2(totals[item.urgency] + lineEur)
    totalPricedEur = round2(totalPricedEur + lineEur)
  }

  const inputs: DonutBreakdownInput[] = URGENCY_META.map((entry) => ({
    key: entry.key,
    name: entry.label,
    value: totals[entry.key],
    color: entry.color,
  }))

  return {
    slices: buildDonutBreakdown(inputs),
    totalPricedEur,
    unpricedCount,
  }
}

export function buildBuyerCoverBuckets(
  items: ReorderSuggestion[],
  leadTimeDays: number,
): BuyerCoverBucketRow[] {
  if (items.length === 0) {
    return []
  }

  const rows: BuyerCoverBucketRow[] = COVER_BUCKET_LABELS.map((bucket) => ({
    bucket,
    belowLead: 0,
    aboveLead: 0,
  }))
  const threshold = Number.isFinite(leadTimeDays) ? Math.max(0, leadTimeDays) : 0

  for (const item of items) {
    if (!Number.isFinite(item.days_of_cover)) {
      continue
    }
    const row = rows[coverBucketIndex(item.days_of_cover)]
    if (item.days_of_cover <= threshold) {
      row.belowLead += 1
    } else {
      row.aboveLead += 1
    }
  }

  return rows
}

export function buildBuyerTopDraftLines(
  items: ReorderSuggestion[],
  getQty: (item: ReorderSuggestion) => number,
  limit = 8,
): RankedBarRow[] {
  const ranked: Array<{ item: ReorderSuggestion; value: number }> = []

  for (const item of items) {
    const qty = getQty(item)
    if (!Number.isFinite(qty) || qty <= 0) {
      continue
    }
    if (item.unit_cost_eur === null || !Number.isFinite(item.unit_cost_eur)) {
      continue
    }
    const value = round2(qty * item.unit_cost_eur)
    if (value > 0) {
      ranked.push({ item, value })
    }
  }

  return ranked
    .toSorted((left, right) => right.value - left.value)
    .slice(0, limit)
    .map(({ item, value }) => {
      const vendorCode = item.vendor_code?.trim()
      const productName = item.product_name?.trim()
      const primaryLabel = vendorCode || productName || `#${item.product_id}`
      const fullLabel = [vendorCode, productName].filter(Boolean).join(' · ') || `#${item.product_id}`

      return {
        key: String(item.product_id),
        label: truncateChartLabel(primaryLabel, 24),
        fullLabel,
        value,
        color: TOP_LINE_COLOR[item.urgency] ?? 'blue.6',
      }
    })
}
