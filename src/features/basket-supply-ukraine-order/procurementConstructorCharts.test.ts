import { describe, expect, it } from 'vitest'
import {
  buildBasketProducerBars,
  buildConstructorCoverBuckets,
  buildConstructorProducerBars,
  buildConstructorUrgencySlices,
} from './procurementConstructorCharts'
import type { ReorderSuggestion } from './procurementTypes'

function row(overrides: Partial<ReorderSuggestion>): ReorderSuggestion {
  return {
    product_id: 1,
    product_name: 'Фільтр',
    vendor_code: 'FL-1',
    oe_number: null,
    image_url: null,
    producer_id: 10,
    producer_name: 'Meyle',
    suggested_qty: 5,
    raw_qty: 5,
    moq: null,
    order_multiple: null,
    reorder_point: 10,
    safety_stock: 2,
    lead_demand: 5,
    order_up_to: 15,
    days_of_cover: 4,
    urgency: 'critical',
    reason: '',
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
    unit_cost_eur: 10,
    line_cost_eur: 50,
    unit_sale_eur: 15,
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
    within_budget: null,
    ...overrides,
  }
}

describe('procurementConstructorCharts', () => {
  it('builds urgency donut slices in fixed order', () => {
    const slices = buildConstructorUrgencySlices([
      row({ product_id: 1, urgency: 'normal' }),
      row({ product_id: 2, urgency: 'critical' }),
      row({ product_id: 3, urgency: 'critical' }),
    ])

    expect(slices.map((s) => [s.key, s.value, s.color])).toEqual([
      ['critical', 2, 'red.6'],
      ['normal', 1, 'blue.6'],
    ])
  })

  it('aggregates positive known EUR costs per producer and excludes null rows', () => {
    const bars = buildConstructorProducerBars([
      row({ producer_id: 1, producer_name: 'Meyle', line_cost_eur: 100 }),
      row({ producer_id: 2, producer_name: 'Bosch Automotive Germany Super Long', line_cost_eur: 250 }),
      row({ producer_id: 3, producer_name: 'Unpriced', line_cost_eur: null }),
    ])

    expect(bars.map((b) => [b.key, b.value])).toEqual([
      ['Bosch Automotive Germany Super Long', 250],
      ['Meyle', 100],
    ])
    expect(bars[0].label.endsWith('…')).toBe(true)
  })

  it('groups rows into days-of-cover buckets cleanly', () => {
    const buckets = buildConstructorCoverBuckets([
      row({ days_of_cover: 0 }),
      row({ days_of_cover: 7 }),
      row({ days_of_cover: 15 }),
      row({ days_of_cover: 60 }),
      row({ days_of_cover: 120 }),
    ])

    expect(buckets).toEqual([
      { bucket: '0 дн.', count: 1 },
      { bucket: '1–7', count: 1 },
      { bucket: '8–30', count: 1 },
      { bucket: '31–90', count: 1 },
      { bucket: '>90', count: 1 },
    ])
  })

  it('builds basket producer bars and omits groups where every line is unpriced', () => {
    const bars = buildBasketProducerBars([
      { producerId: 10, name: 'Meyle', total: 340, lines: [{}, {}], unpricedCount: 0 },
      { producerId: 20, name: 'NoPrice', total: 0, lines: [{}], unpricedCount: 1 },
      { producerId: 30, name: 'Sachs', total: 680.5, lines: [{}], unpricedCount: 0 },
    ])

    expect(bars.map((b) => [b.key, b.value])).toEqual([
      ['30', 680.5],
      ['10', 340],
    ])
  })
})
