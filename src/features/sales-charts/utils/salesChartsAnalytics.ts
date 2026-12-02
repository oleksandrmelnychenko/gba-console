import {
  buildDonutBreakdown,
  truncateChartLabel,
  type DonutBreakdownInput,
  type DonutBreakdownSlice,
  type RankedBarRow,
} from '../../../shared/ui/charts'
import type {
  SalesByManagersAndTopReport,
  SalesByProductTopReport,
  SalesChartsClientPoint,
} from '../types'

const SHARE_PALETTE = ['orange.6', 'blue.6', 'teal.6', 'grape.6', 'cyan.6', 'yellow.6'] as const

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function buildTopNxProductBars(
  report: SalesByProductTopReport,
  limit = 10,
): RankedBarRow[] {
  return report.Products.filter(
    (product) =>
      Number.isFinite(product.TotalValueSoldProduct) && product.TotalValueSoldProduct !== 0,
  )
    .toSorted(
      (left, right) => Math.abs(right.TotalValueSoldProduct) - Math.abs(left.TotalValueSoldProduct),
    )
    .slice(0, limit)
    .map((product) => {
      const code = product.VendorCode?.trim() || '—'
      const value = round2(product.TotalValueSoldProduct)
      return {
        key: product.ProductNetId || code,
        label: truncateChartLabel(code, 22),
        fullLabel: product.VendorCode?.trim() || '',
        value,
        color: value < 0 ? 'red.6' : 'teal.6',
      }
    })
}

export function buildManagerShareSlices(
  managers: Array<{ key: string; name: string; total: number }>,
  limit = 6,
): { slices: DonutBreakdownSlice[]; topSharePercent: number | null } {
  const positive = managers
    .filter((entry) => Number.isFinite(entry.total) && entry.total > 0)
    .toSorted((left, right) => right.total - left.total)

  const total = positive.reduce((sum, entry) => sum + entry.total, 0)
  if (!(total > 0)) {
    return {
      slices: [],
      topSharePercent: null,
    }
  }

  const top = positive.slice(0, limit)
  const rest = positive.slice(limit)
  const topSum = top.reduce((sum, entry) => sum + entry.total, 0)
  const restSum = rest.reduce((sum, entry) => sum + entry.total, 0)

  const inputs: DonutBreakdownInput[] = top.map((entry, index) => ({
    key: entry.key,
    name: truncateChartLabel(entry.name, 22),
    value: round2(entry.total),
    color: SHARE_PALETTE[index % SHARE_PALETTE.length],
  }))

  if (restSum > 0) {
    inputs.push({
      key: 'other-managers',
      name: 'Інші менеджери',
      value: round2(restSum),
      color: 'gray.5',
    })
  }

  return {
    slices: buildDonutBreakdown(inputs),
    topSharePercent: Math.round((topSum / total) * 100),
  }
}

export function buildTopCategoryBarsAndSlices(
  report: SalesByManagersAndTopReport,
  limit = 10,
): { bars: RankedBarRow[]; slices: DonutBreakdownSlice[] } {
  const valid = Object.entries(report.TotalByColumn ?? {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value) && value !== 0)
    .toSorted((left, right) => Math.abs(right[1]) - Math.abs(left[1]))

  const bars: RankedBarRow[] = valid.slice(0, limit).map(([name, raw]) => {
    const value = round2(raw)
    return {
      key: name,
      label: truncateChartLabel(name, 22),
      fullLabel: name,
      value,
      color: value < 0 ? 'red.6' : 'blue.6',
    }
  })

  const positive = valid.filter(([, value]) => value > 0)
  const topPositive = positive.slice(0, 6)
  const restSum = positive.slice(6).reduce((sum, [, value]) => sum + value, 0)

  const inputs: DonutBreakdownInput[] = topPositive.map(([name, value], index) => ({
    key: name,
    name: truncateChartLabel(name, 22),
    value: round2(value),
    color: SHARE_PALETTE[index % SHARE_PALETTE.length],
  }))

  if (restSum > 0) {
    inputs.push({
      key: 'other-categories',
      name: 'Інші категорії',
      value: round2(restSum),
      color: 'gray.5',
    })
  }

  return {
    bars,
    slices: buildDonutBreakdown(inputs),
  }
}

export function summarizeClientSalesPoints(
  points: SalesChartsClientPoint[],
): { total: number; average: number; peak: number } {
  if (points.length === 0) {
    return { total: 0, average: 0, peak: 0 }
  }

  let total = 0
  let peak = points[0].amount
  for (const point of points) {
    total += point.amount
    if (point.amount > peak) {
      peak = point.amount
    }
  }

  return {
    total: round2(total),
    average: round2(total / points.length),
    peak: round2(peak),
  }
}
