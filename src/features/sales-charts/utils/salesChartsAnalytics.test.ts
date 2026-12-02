import { describe, expect, it } from 'vitest'
import {
  buildManagerShareSlices,
  buildTopCategoryBarsAndSlices,
  buildTopNxProductBars,
  summarizeClientSalesPoints,
} from './salesChartsAnalytics'

describe('salesChartsAnalytics', () => {
  it('ranks Top N-X products by absolute EUR value and flags negatives in red', () => {
    const bars = buildTopNxProductBars({
      Managers: [],
      Products: [
        { ProductNetId: 'p1', VendorCode: 'CODE-1', ManagersSoldProduct: {}, TotalValueSoldProduct: 320 },
        { ProductNetId: 'p2', VendorCode: 'CODE-2', ManagersSoldProduct: {}, TotalValueSoldProduct: -540 },
        { ProductNetId: 'p3', VendorCode: 'CODE-ZERO', ManagersSoldProduct: {}, TotalValueSoldProduct: 0 },
      ],
    })

    expect(bars.map((row) => [row.key, row.value, row.color])).toEqual([
      ['p2', -540, 'red.6'],
      ['p1', 320, 'teal.6'],
    ])
  })

  it('builds manager share donut with top concentration and overflow bucket', () => {
    const result = buildManagerShareSlices(
      [
        { key: 'm1', name: 'Іван', total: 400 },
        { key: 'm2', name: 'Марія', total: 200 },
        { key: 'm3', name: 'Олег', total: 150 },
        { key: 'm4', name: 'Анна', total: 100 },
        { key: 'm5', name: 'Петро', total: 60 },
        { key: 'm6', name: 'Олена', total: 40 },
        { key: 'm7', name: 'Сергій', total: 50 },
        { key: 'm8', name: 'Мінусовий', total: -30 },
      ],
      6,
    )

    expect(result.topSharePercent).toBe(96)
    expect(result.slices.map((s) => [s.key, s.value])).toEqual([
      ['m1', 400],
      ['m2', 200],
      ['m3', 150],
      ['m4', 100],
      ['m5', 60],
      ['m7', 50],
      ['other-managers', 40],
    ])
  })

  it('builds category bars and positive share slices from TotalByColumn', () => {
    const result = buildTopCategoryBarsAndSlices({
      SalesByManagerAndProductTop: [],
      TotalByColumn: {
        Гальма: 500,
        Фільтри: 300,
        Повернення: -200,
      },
    })

    expect(result.bars.map((row) => [row.key, row.value, row.color])).toEqual([
      ['Гальма', 500, 'blue.6'],
      ['Фільтри', 300, 'blue.6'],
      ['Повернення', -200, 'red.6'],
    ])
    expect(result.slices.map((s) => [s.key, s.value])).toEqual([
      ['Гальма', 500],
      ['Фільтри', 300],
    ])
  })

  it('summarizes client sales points with total, average, and peak', () => {
    expect(
      summarizeClientSalesPoints([
        { name: '2026-01', amount: 100 },
        { name: '2026-02', amount: 300 },
        { name: '2026-03', amount: 200 },
      ]),
    ).toEqual({
      total: 600,
      average: 200,
      peak: 300,
    })

    expect(summarizeClientSalesPoints([])).toEqual({
      total: 0,
      average: 0,
      peak: 0,
    })
  })
})
