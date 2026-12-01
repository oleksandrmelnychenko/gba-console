import type { RankedBarRow } from '../../shared/ui/charts'
import { truncateChartLabel } from '../../shared/ui/charts'
import type { ReorderSuggestion } from './procurementTypes'

export type BudgetByProducerRow = RankedBarRow & {
  inBudgetEur: number
  deferredEur: number
}

export function buildBudgetByProducerRows(
  items: ReorderSuggestion[],
  limit = 8,
): BudgetByProducerRow[] {
  const byProducer = new Map<string, BudgetByProducerRow>()

  for (const item of items) {
    const cost = item.line_cost_eur
    if (typeof cost !== 'number' || !Number.isFinite(cost) || !(cost > 0)) {
      continue
    }

    const name = item.producer_name?.trim() || `#${item.producer_id}`
    const current = byProducer.get(name) ?? {
      key: name,
      label: truncateChartLabel(name, 22),
      value: 0,
      inBudgetEur: 0,
      deferredEur: 0,
    }

    if (item.within_budget === true) {
      current.inBudgetEur = Math.round((current.inBudgetEur + cost) * 100) / 100
    } else {
      current.deferredEur = Math.round((current.deferredEur + cost) * 100) / 100
    }
    current.value = Math.round((current.inBudgetEur + current.deferredEur) * 100) / 100
    byProducer.set(name, current)
  }

  return Array.from(byProducer.values())
    .toSorted((left, right) => right.value - left.value)
    .slice(0, limit)
}
