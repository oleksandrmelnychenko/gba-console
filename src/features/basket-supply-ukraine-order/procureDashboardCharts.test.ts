import { describe, expect, it } from 'vitest'
import {
  buildConfirmedCostBySupplierRows,
  buildShortageComparisonRows,
  buildSupplierUrgencyRows,
} from './procureDashboardCharts'
import type { ProcurementTopItem } from './procurementTypes'

function makeItem(overrides: Partial<ProcurementTopItem> & { product_id: number }): ProcurementTopItem {
  return {
    on_hand: 2,
    reorder_point: 10,
    suggested_qty: 8,
    urgency: 'high',
    product_name: `Товар ${overrides.product_id}`,
    vendor_code: `SKU-${overrides.product_id}`,
    producer_id: 1,
    producer_name: 'Meyle',
    ...overrides,
  }
}

describe('procureDashboardCharts', () => {
  it('builds shortage comparison rows with vendor code prefix so table labels stay unique', () => {
    const rows = buildShortageComparisonRows([
      makeItem({ product_id: 10, vendor_code: 'BR-10', product_name: 'Диск', on_hand: 1, reorder_point: 9, suggested_qty: 8, urgency: 'critical' }),
    ])

    expect(rows).toEqual([
      {
        key: '10',
        label: 'BR-10 · Диск',
        value: 8,
        productId: 10,
        onHand: 1,
        reorderPoint: 9,
        suggestedQty: 8,
        shortage: 8,
        urgency: 'critical',
        measureUnit: undefined,
        color: 'red.6',
      },
    ])
  })

  it('aggregates supplier urgency counts sorted by critical items first', () => {
    const rows = buildSupplierUrgencyRows([
      makeItem({ product_id: 1, producer_name: 'Bosch', urgency: 'normal' }),
      makeItem({ product_id: 2, producer_name: 'Meyle', urgency: 'critical' }),
      makeItem({ product_id: 3, producer_name: 'Meyle', urgency: 'high' }),
      makeItem({ product_id: 4, producer_name: 'Bosch', urgency: 'normal' }),
    ])

    expect(rows.map((row) => [row.key, row.critical, row.high, row.normal, row.value])).toEqual([
      ['Meyle', 1, 1, 0, 2],
      ['Bosch', 0, 0, 2, 2],
    ])
  })

  it('aggregates only budget-eligible confirmed EUR line costs per supplier', () => {
    const rows = buildConfirmedCostBySupplierRows([
      makeItem({
        product_id: 1,
        producer_name: 'Meyle',
        evidence: {
          available: 1, reserved: 0, on_order: 0, forecast_method: 'naive',
          forecast_units: 5, forecast_horizon_days: 30, unit_cost_eur: 25,
          line_cost_eur: 200, cost_coverage: 'full', budget_eligible: true, reason: 'ok',
        },
      }),
      makeItem({
        product_id: 2,
        producer_name: 'Meyle',
        evidence: {
          available: 1, reserved: 0, on_order: 0, forecast_method: 'naive',
          forecast_units: 5, forecast_horizon_days: 30, unit_cost_eur: 25,
          line_cost_eur: 150, cost_coverage: 'partial', budget_eligible: false, reason: 'unconfirmed',
        },
      }),
      makeItem({
        product_id: 3,
        producer_name: 'Lemforder',
        evidence: {
          available: 0, reserved: 0, on_order: 0, forecast_method: 'naive',
          forecast_units: 4, forecast_horizon_days: 30, unit_cost_eur: 100,
          line_cost_eur: 400, cost_coverage: 'full', budget_eligible: true, reason: 'ok',
        },
      }),
    ])

    expect(rows).toEqual([
      { key: 'Lemforder', label: 'Lemforder', value: 400, producerId: 1, itemCount: 1, color: 'violet.6' },
      { key: 'Meyle', label: 'Meyle', value: 200, producerId: 1, itemCount: 1, color: 'violet.6' },
    ])
  })
})
