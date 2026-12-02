import { describe, expect, it } from 'vitest'
import {
  buildGeographyConcentrationSlices,
  buildTopGeographyBars,
} from './salesGeographyCharts'
import type { GeographyRegion } from '../types'

function region(overrides: Partial<GeographyRegion> & Pick<GeographyRegion, 'code' | 'name'>): GeographyRegion {
  return {
    valueEur: 100,
    knownValueEur: 100,
    clientCount: 3,
    unresolvedAmountCount: 0,
    ...overrides,
  }
}

describe('salesGeographyCharts', () => {
  it('skips null regional valuations, sorts by absolute EUR magnitude, and applies metric-aware bar colors', () => {
    const regions: GeographyRegion[] = [
      region({ code: 'KY', name: 'Київська', valueEur: 500, clientCount: 10 }),
      region({ code: 'LV', name: 'Львівська', valueEur: -750, clientCount: 4 }),
      region({ code: 'OD', name: 'Одеська', valueEur: null, clientCount: 2 }),
      region({ code: 'PL', name: 'Полтавська', valueEur: 0, clientCount: 1 }),
    ]

    const salesBars = buildTopGeographyBars(regions, 'sales')
    expect(salesBars.map((row) => [row.key, row.value, row.color])).toEqual([
      ['LV', -750, 'red.6'],
      ['KY', 500, 'teal.6'],
    ])

    const debtBars = buildTopGeographyBars(regions, 'debt')
    expect(debtBars.map((row) => [row.key, row.color])).toEqual([
      ['LV', 'orange.6'],
      ['KY', 'orange.6'],
    ])
  })

  it('computes top-5 concentration share and aggregates remaining positive regions', () => {
    const regions: GeographyRegion[] = [
      region({ code: 'R1', name: 'Регіон 1', valueEur: 400 }),
      region({ code: 'R2', name: 'Регіон 2', valueEur: 200 }),
      region({ code: 'R3', name: 'Регіон 3', valueEur: 150 }),
      region({ code: 'R4', name: 'Регіон 4', valueEur: 100 }),
      region({ code: 'R5', name: 'Регіон 5', valueEur: 50 }),
      region({ code: 'R6', name: 'Регіон 6', valueEur: 60 }),
      region({ code: 'R7', name: 'Регіон 7', valueEur: 40 }),
      region({ code: 'NEG', name: 'Від’ємний', valueEur: -25 }),
    ]

    const result = buildGeographyConcentrationSlices(regions, 5)

    expect(result.positiveRegionCount).toBe(7)
    expect(result.topSharePercent).toBe(91)
    expect(result.slices.map((s) => [s.key, s.value])).toEqual([
      ['R1', 400],
      ['R2', 200],
      ['R3', 150],
      ['R4', 100],
      ['R6', 60],
      ['other-regions', 90],
    ])
  })
})
