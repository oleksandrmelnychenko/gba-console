import { describe, expect, it } from 'vitest'
import { buildBudgetByProducerRows } from './budgetCartCharts'
import type { ReorderSuggestion } from './procurementTypes'

describe('budgetCartCharts', () => {
  it('aggregates in-budget vs deferred EUR line costs by producer', () => {
    const items = [
      { product_id: 1, producer_id: 10, producer_name: 'Meyle', line_cost_eur: 500, within_budget: true },
      { product_id: 2, producer_id: 10, producer_name: 'Meyle', line_cost_eur: 200, within_budget: false },
      { product_id: 3, producer_id: 20, producer_name: 'Bosch', line_cost_eur: 900, within_budget: true },
      { product_id: 4, producer_id: 30, producer_name: 'NoCost', line_cost_eur: null, within_budget: false },
    ] as ReorderSuggestion[]

    expect(buildBudgetByProducerRows(items)).toEqual([
      { key: 'Bosch', label: 'Bosch', value: 900, inBudgetEur: 900, deferredEur: 0 },
      { key: 'Meyle', label: 'Meyle', value: 700, inBudgetEur: 500, deferredEur: 200 },
    ])
  })
})
