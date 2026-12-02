import {
  buildDonutBreakdown,
  truncateChartLabel,
  type DonutBreakdownInput,
  type DonutBreakdownSlice,
  type RankedBarRow,
} from '../../../shared/ui/charts'
import type { GeographyMetric, GeographyRegion } from '../types'

const CONCENTRATION_COLORS = ['blue.6', 'teal.6', 'orange.6', 'grape.6', 'cyan.6'] as const

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export function buildTopGeographyBars(
  regions: GeographyRegion[],
  metric: GeographyMetric,
  limit = 10,
): RankedBarRow[] {
  const valid = regions.filter(
    (row): row is GeographyRegion & { valueEur: number } =>
      row.valueEur !== null && Number.isFinite(row.valueEur) && row.valueEur !== 0,
  )

  return valid
    .toSorted((left, right) => Math.abs(right.valueEur) - Math.abs(left.valueEur))
    .slice(0, limit)
    .map((row) => ({
      key: row.code,
      label: truncateChartLabel(row.name, 20),
      fullLabel: `${row.name} (${row.clientCount})`,
      value: round2(row.valueEur),
      color: metric === 'debt' ? 'orange.6' : row.valueEur < 0 ? 'red.6' : 'teal.6',
    }))
}

export function buildGeographyConcentrationSlices(
  regions: GeographyRegion[],
  limit = 5,
): {
  slices: DonutBreakdownSlice[]
  topSharePercent: number | null
  positiveRegionCount: number
} {
  const positive = regions
    .filter(
      (row): row is GeographyRegion & { valueEur: number } =>
        row.valueEur !== null && Number.isFinite(row.valueEur) && row.valueEur > 0,
    )
    .toSorted((left, right) => right.valueEur - left.valueEur)

  const total = positive.reduce((sum, row) => sum + row.valueEur, 0)
  if (!(total > 0)) {
    return {
      slices: [],
      topSharePercent: null,
      positiveRegionCount: 0,
    }
  }

  const topRegions = positive.slice(0, limit)
  const restRegions = positive.slice(limit)
  const topSum = topRegions.reduce((sum, row) => sum + row.valueEur, 0)
  const restSum = restRegions.reduce((sum, row) => sum + row.valueEur, 0)

  const inputs: DonutBreakdownInput[] = topRegions.map((row, index) => ({
    key: row.code,
    name: truncateChartLabel(row.name, 20),
    value: round2(row.valueEur),
    color: CONCENTRATION_COLORS[index % CONCENTRATION_COLORS.length],
  }))

  if (restSum > 0) {
    inputs.push({
      key: 'other-regions',
      name: 'Інші регіони',
      value: round2(restSum),
      color: 'gray.5',
    })
  }

  return {
    slices: buildDonutBreakdown(inputs),
    topSharePercent: Math.round((topSum / total) * 100),
    positiveRegionCount: positive.length,
  }
}
