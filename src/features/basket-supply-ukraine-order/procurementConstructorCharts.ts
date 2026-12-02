import {
  buildDonutBreakdown,
  truncateChartLabel,
  type DonutBreakdownInput,
  type DonutBreakdownSlice,
  type RankedBarRow,
} from '../../shared/ui/charts'
import type { ProcurementUrgency, ReorderSuggestion } from './procurementTypes'

const URGENCY_META: Array<{ key: ProcurementUrgency; label: string; color: string }> = [
  { key: 'critical', label: 'Критично', color: 'red.6' },
  { key: 'high', label: 'Скоро', color: 'orange.6' },
  { key: 'normal', label: 'За планом', color: 'blue.6' },
  { key: 'none', label: 'Достатньо', color: 'gray.5' },
]

const COVER_BUCKET_LABELS = ['0 дн.', '1–7', '8–30', '31–90', '>90'] as const

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function buildConstructorUrgencySlices(rows: ReorderSuggestion[]): DonutBreakdownSlice[] {
  const counts: Record<ProcurementUrgency, number> = {
    critical: 0,
    high: 0,
    normal: 0,
    none: 0,
  }

  for (const row of rows) {
    counts[row.urgency] += 1
  }

  const inputs: DonutBreakdownInput[] = URGENCY_META.map((entry) => ({
    key: entry.key,
    name: entry.label,
    value: counts[entry.key],
    color: entry.color,
  }))

  return buildDonutBreakdown(inputs)
}

export function buildConstructorProducerBars(rows: ReorderSuggestion[], limit = 8): RankedBarRow[] {
  const totals = new Map<string, { label: string; value: number }>()

  for (const row of rows) {
    if (row.line_cost_eur === null || !Number.isFinite(row.line_cost_eur) || row.line_cost_eur <= 0) {
      continue
    }

    const name = row.producer_name?.trim() || `#${row.producer_id}`
    const current = totals.get(name)
    totals.set(name, {
      label: name,
      value: round2((current?.value ?? 0) + row.line_cost_eur),
    })
  }

  return [...totals.entries()]
    .map(([key, item]) => ({
      key,
      label: truncateChartLabel(item.label, 22),
      fullLabel: item.label,
      value: item.value,
      color: 'orange.6',
    }))
    .toSorted((left, right) => right.value - left.value)
    .slice(0, limit)
}

export function buildConstructorCoverBuckets(rows: ReorderSuggestion[]): Array<{ bucket: string; count: number }> {
  if (rows.length === 0) {
    return []
  }

  const counts = [0, 0, 0, 0, 0]

  for (const row of rows) {
    const cover = row.days_of_cover
    if (!Number.isFinite(cover)) {
      continue
    }
    if (cover <= 0) counts[0] += 1
    else if (cover <= 7) counts[1] += 1
    else if (cover <= 30) counts[2] += 1
    else if (cover <= 90) counts[3] += 1
    else counts[4] += 1
  }

  return COVER_BUCKET_LABELS.map((bucket, index) => ({
    bucket,
    count: counts[index],
  }))
}

export function buildBasketProducerBars(
  groups: Array<{ producerId: number; name: string; total: number; lines: unknown[]; unpricedCount: number }>,
  limit = 8,
): RankedBarRow[] {
  return groups
    .filter((group) => group.total > 0 && Number.isFinite(group.total) && group.unpricedCount < group.lines.length)
    .toSorted((left, right) => right.total - left.total)
    .slice(0, limit)
    .map((group) => ({
      key: String(group.producerId),
      label: truncateChartLabel(group.name, 22),
      fullLabel: group.name,
      value: round2(group.total),
      color: 'teal.6',
    }))
}
