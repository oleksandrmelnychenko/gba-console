import { describe, expect, it } from 'vitest'
import {
  buildAbcXyzBars,
  buildAssortmentBandValueBars,
  buildSpotlightProductBars,
  buildTopRegionBars,
} from './assortmentCharts'

describe('assortmentCharts', () => {
  it('builds positive EUR band value bars sorted descending', () => {
    expect(
      buildAssortmentBandValueBars([
        { key: 'slow', label: 'Повільні', color: 'yellow', count: 5, eurValue: 300 },
        { key: 'healthy', label: 'Здорові', color: 'teal', count: 10, eurValue: 900 },
        { key: 'empty', label: 'Порожні', color: 'gray', count: 0, eurValue: 0 },
      ]),
    ).toEqual([
      { key: 'healthy', bandKey: 'healthy', label: 'Здорові', value: 900, color: 'teal.6' },
      { key: 'slow', bandKey: 'slow', label: 'Повільні', value: 300, color: 'yellow.6' },
    ])
  })

  it('builds ABC and XYZ group counts with unknown placed last', () => {
    const body = {
      by_abc: { B: 4, A: 8, unknown: 2 },
      by_band: {},
      by_lifecycle: {},
      by_xyz: { Y: 5, X: 9 },
      total_eur_value: 0,
      total_revenue_eur: 0,
      avg_health: 50,
      total_skus: 14,
    }

    expect(buildAbcXyzBars(body, 'abc')).toEqual([
      { group: 'A', count: 8 },
      { group: 'B', count: 4 },
      { group: 'Без класу', count: 2 },
    ])
    expect(buildAbcXyzBars(body, 'xyz')).toEqual([
      { group: 'X', count: 9 },
      { group: 'Y', count: 5 },
    ])
  })

  it('builds top region revenue bars and prefixed product spotlight bars', () => {
const historyMeta = {
  as_of: '2026-10-01',
  source_history_start: '2025-01-01',
  requested_start: '2025-10-01',
  effective_start: '2025-10-01',
  history_complete: true,
  history_fingerprint: 'test-fingerprint',
  history_windows: {
    portfolio: {
      source_history_start: '2025-01-01',
      requested_start: '2025-10-01',
      effective_start: '2025-10-01',
      effective_days: 365,
      history_complete: true,
    },
  },
}

    const regions = buildTopRegionBars({
      ...historyMeta,
      window_days: 365,
      count: 2,
      regions: [
        { region_id: 2, region_name: 'LV', client_count: 5, order_count: 10, product_count: 8, units: 20, revenue_eur: 1400 },
        { region_id: 1, region_name: 'KY', client_count: 8, order_count: 18, product_count: 12, units: 40, revenue_eur: 3200 },
      ],
    })

    expect(regions.map((row) => [row.regionId, row.value])).toEqual([
      [1, 3200],
      [2, 1400],
    ])

    const frozen = buildSpotlightProductBars(
      'frozen',
      {
        ...historyMeta,
        total_skus: 1,
        total_qty: 5,
        total_eur_value: 450,
        bands: {},
        rows: [
          { product_id: 501, vendor_code: 'BR-501', name: 'Гальмівний диск передній', band: 'understock', cover_days: 4, qty_on_hand: 5, eur_value: 450 },
        ],
      },
      null,
      null,
    )

    expect(frozen[0].productId).toBe(501)
    expect(frozen[0].label).not.toBe('Гальмівний диск передній')
  })
})
