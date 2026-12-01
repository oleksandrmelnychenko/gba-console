export type PeriodComparisonRow = {
  key: string
  label: string
  current: number
  previous: number
  deltaPercent: number | null
  unit: string
}

export type RankedBarRow = {
  key: string
  label: string
  value: number
  secondaryValue?: number
  tertiaryValue?: number
  color?: string
  subtitle?: string
  [extraKey: string]: string | number | undefined | null
}

export type DonutBreakdownInput = {
  key: string
  name: string
  value: number
  color: string
}

export type DonutBreakdownSlice = DonutBreakdownInput & {
  sharePercent: number
}

export function buildDonutBreakdown(slices: DonutBreakdownInput[]): DonutBreakdownSlice[] {
  const positive = slices.filter((slice) => Number.isFinite(slice.value) && slice.value > 0)
  const total = positive.reduce((sum, slice) => sum + slice.value, 0)
  if (!(total > 0)) {
    return []
  }

  return positive.map((slice) => ({
    ...slice,
    sharePercent: Math.round((slice.value / total) * 1000) / 10,
  }))
}

export function truncateChartLabel(label: string, maxLength = 22): string {
  const trimmed = label.trim()
  if (trimmed.length <= maxLength) {
    return trimmed
  }
  return `${trimmed.slice(0, Math.max(1, maxLength - 1))}…`
}
