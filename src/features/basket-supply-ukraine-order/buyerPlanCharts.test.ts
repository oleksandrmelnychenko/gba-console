import { describe, expect, it } from 'vitest'
import {
  buildBuyerCoverBuckets,
  buildBuyerTopDraftLines,
  buildBuyerUrgencySpendSlices,
} from './buyerPlanCharts'
import type { ReorderSuggestion } from './procurementTypes'

function makeItem(overrides: Partial<ReorderSuggestion>): ReorderSuggestion {
  return {
    product_id: 1,
    product_name: 'Гальмівний диск',
    vendor_code: 'BR-100',
    oe_number: null,
    image_url: null,
    producer_id: 42,
    producer_name: 'Acme',
    suggested_qty: 10,
    raw_qty: 10,
    moq: null,
    order_multiple: null,
    reorder_point: 12,
    safety_stock: 4,
    lead_demand: 8,
    order_up_to: 20,
    days_of_cover: 5,
    urgency: 'critical',
    reason: 'Низький залишок',
    forecast: {
      product_id: 1,
      mean_daily: 1,
      std_daily: 0.2,
      method: 'croston',
      horizon_days: 30,
      forecast_units: 30,
    },
    inventory: {
      product_id: 1,
      on_hand: 2,
      reserved: 0,
      on_order: 0,
      available: 2,
      position: 2,
    },
    unit_cost_eur: 15,
    line_cost_eur: 150,
    unit_sale_eur: 25,
    unit_margin_eur: null,
    cost_provenance: { basis: 'last_receipt', source: 'receipt_history', as_of: '2026-10-01' } as never,
    sale_price_basis: 'unavailable',
    margin_unavailable_reason: 'sale_tax_basis_unverified',
    service_level_basis: 'abc_fallback_with_optional_producer_floor',
    budget_priority_weight: 1,
    applied_service_level: 0.95,
    abc: 'A',
    xyz: 'X',
    quadrant: 'AX',
    seasonal_factor: null,
    cheaper_alt: null,
    learned_factor: null,
    value_density: null,
    within_budget: true,
    ...overrides,
  }
}

describe('buyerPlanCharts', () => {
  it('sums live draft EUR spend by urgency and tracks unpriced lines separately', () => {
    const items = [
      makeItem({ product_id: 1, urgency: 'critical', unit_cost_eur: 10 }),
      makeItem({ product_id: 2, urgency: 'high', unit_cost_eur: 20 }),
      makeItem({ product_id: 3, urgency: 'normal', unit_cost_eur: null }),
      makeItem({ product_id: 4, urgency: 'none', unit_cost_eur: 5 }),
    ]

    const result = buildBuyerUrgencySpendSlices(items, (item) => (item.product_id === 4 ? 0 : 4))

    expect(result.unpricedCount).toBe(1)
    expect(result.totalPricedEur).toBe(120)
    expect(result.slices.map((s) => [s.key, s.value])).toEqual([
      ['critical', 40],
      ['high', 80],
    ])
  })

  it('splits items into belowLead and aboveLead cover buckets against producer lead time', () => {
    const items = [
      makeItem({ product_id: 1, days_of_cover: 0 }),
      makeItem({ product_id: 2, days_of_cover: 6 }),
      makeItem({ product_id: 3, days_of_cover: 14 }),
      makeItem({ product_id: 4, days_of_cover: 20 }),
      makeItem({ product_id: 5, days_of_cover: 45 }),
      makeItem({ product_id: 6, days_of_cover: 90 }),
    ]

    const rows = buildBuyerCoverBuckets(items, 14)

    expect(rows).toEqual([
      { bucket: '0 дн.', belowLead: 1, aboveLead: 0 },
      { bucket: '1–7', belowLead: 1, aboveLead: 0 },
      { bucket: '8–14', belowLead: 1, aboveLead: 0 },
      { bucket: '15–30', belowLead: 0, aboveLead: 1 },
      { bucket: '31–60', belowLead: 0, aboveLead: 1 },
      { bucket: '>60', belowLead: 0, aboveLead: 1 },
    ])
  })

  it('ranks top draft lines descending by live EUR spend and skips unpriced/zero lines', () => {
    const items = [
      makeItem({ product_id: 10, vendor_code: 'CODE-A-VERYLONGVENDORCODE', urgency: 'high', unit_cost_eur: 12 }),
      makeItem({ product_id: 11, vendor_code: 'CODE-B', urgency: 'critical', unit_cost_eur: 50 }),
      makeItem({ product_id: 12, vendor_code: 'CODE-UNPRICED', unit_cost_eur: null }),
    ]

    const top = buildBuyerTopDraftLines(items, () => 2)

    expect(top.map((row) => [row.key, row.value, row.color])).toEqual([
      ['11', 100, 'red.6'],
      ['10', 24, 'orange.6'],
    ])
    expect(top[0].label).toBe('CODE-B')
    expect(top[1].label.endsWith('…')).toBe(true)
  })
})
