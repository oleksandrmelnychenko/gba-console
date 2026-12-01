import type { RankedBarRow } from '../../../shared/ui/charts'
import { truncateChartLabel } from '../../../shared/ui/charts'
import { classLabel, regionDisplayName } from '../assortmentLabels'
import type {
  AssortmentMargin,
  AssortmentOverviewBody,
  AssortmentRegions,
  AssortmentReturns,
  AssortmentStock,
} from '../types'

export type AssortmentBandSegmentInput = {
  key: string
  label: string
  color: string
  count: number
  eurValue: number | null
}

export type AssortmentBandBarRow = RankedBarRow & {
  bandKey: string
}

export type AssortmentRegionBarRow = RankedBarRow & {
  regionId: number | null
}

export type AssortmentProductBarRow = RankedBarRow & {
  productId: number
}

export type AssortmentSpotlightMode =
  | 'frozen'
  | 'margin_leaders'
  | 'margin_laggards'
  | 'returns'

function colorToken(mantineColor: string): string {
  switch (mantineColor) {
    case 'teal':
      return 'teal.6'
    case 'yellow':
      return 'yellow.6'
    case 'blue':
      return 'blue.6'
    case 'orange':
      return 'orange.6'
    case 'red':
      return 'red.6'
    default:
      return 'gray.6'
  }
}

export function buildAssortmentBandValueBars(
  bandSegments: AssortmentBandSegmentInput[],
): AssortmentBandBarRow[] {
  return bandSegments
    .filter(
      (segment) =>
        typeof segment.eurValue === 'number' &&
        Number.isFinite(segment.eurValue) &&
        segment.eurValue > 0,
    )
    .toSorted((left, right) => (right.eurValue ?? 0) - (left.eurValue ?? 0))
    .map((segment) => ({
      key: segment.key,
      bandKey: segment.key,
      label: truncateChartLabel(segment.label, 20),
      value: Math.round((segment.eurValue ?? 0) * 100) / 100,
      color: colorToken(segment.color),
    }))
}

export function buildAbcXyzBars(
  body: AssortmentOverviewBody | undefined,
  axis: 'abc' | 'xyz',
): Array<{ group: string; count: number }> {
  if (!body) {
    return []
  }

  if (axis === 'xyz') {
    return Object.entries(body.by_xyz ?? {})
      .filter(([, count]) => Number(count) > 0)
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([key, count]) => ({
        group: classLabel(key),
        count: Number(count),
      }))
  }

  const byAbc = body.by_abc ?? {}
  return Object.entries(byAbc)
    .filter(([, count]) => Number(count) > 0)
    .toSorted(([left], [right]) => {
      if (left === 'unknown') return 1
      if (right === 'unknown') return -1
      return left.localeCompare(right)
    })
    .map(([key, count]) => ({
      group: key === 'unknown' ? 'Без класу' : key,
      count: Number(count),
    }))
}

export function buildTopRegionBars(
  regions: AssortmentRegions | null,
  limit = 10,
): AssortmentRegionBarRow[] {
  if (!regions?.regions.length) {
    return []
  }

  return regions.regions
    .filter((region) => Number.isFinite(region.revenue_eur) && region.revenue_eur > 0)
    .toSorted((left, right) => right.revenue_eur - left.revenue_eur)
    .slice(0, limit)
    .map((region) => {
      const label =
        regionDisplayName(region.region_name) ||
        (region.region_id == null ? 'Без регіону' : `#${region.region_id}`)
      return {
        key: String(region.region_id ?? label),
        regionId: region.region_id,
        label: truncateChartLabel(label, 22),
        value: Math.round(region.revenue_eur * 100) / 100,
        color: 'blue.6',
      }
    })
}

function productBarLabel(
  productId: number,
  vendorCode: string | null | undefined,
  name: string | null | undefined,
): string {
  const code = vendorCode?.trim()
  const title = name?.trim()
  if (code && title) {
    return truncateChartLabel(`${code} · ${title}`, 24)
  }
  if (code) {
    return truncateChartLabel(`${code} · #${productId}`, 24)
  }
  return truncateChartLabel(title ? `${title} · #${productId}` : `#${productId}`, 24)
}

export function buildSpotlightProductBars(
  mode: AssortmentSpotlightMode,
  stock: AssortmentStock | null,
  margin: AssortmentMargin | null,
  returns: AssortmentReturns | null,
  limit = 8,
): AssortmentProductBarRow[] {
  if (mode === 'frozen') {
    return (stock?.rows ?? [])
      .filter((row) => Number.isFinite(row.eur_value) && row.eur_value > 0)
      .toSorted((left, right) => right.eur_value - left.eur_value)
      .slice(0, limit)
      .map((row) => ({
        key: String(row.product_id),
        productId: row.product_id,
        label: productBarLabel(row.product_id, row.vendor_code, row.name),
        value: Math.round(row.eur_value * 100) / 100,
        color: 'orange.6',
      }))
  }

  if (mode === 'margin_leaders' || mode === 'margin_laggards') {
    const source = mode === 'margin_leaders' ? (margin?.leaders ?? []) : (margin?.laggards ?? [])
    return source
      .filter((row) => typeof row.margin_pct === 'number' && Number.isFinite(row.margin_pct))
      .slice(0, limit)
      .map((row) => {
        const pct = Math.round((row.margin_pct ?? 0) * 1000) / 10
        return {
          key: String(row.product_id),
          productId: row.product_id,
          label: productBarLabel(row.product_id, row.vendor_code, row.name),
          value: pct,
          color: mode === 'margin_leaders' ? 'teal.6' : pct < 0 ? 'red.6' : 'yellow.6',
        }
      })
  }

  return (returns?.high_returns ?? [])
    .filter((row) => typeof row.return_rate === 'number' && Number.isFinite(row.return_rate))
    .slice(0, limit)
    .map((row) => ({
      key: String(row.product_id),
      productId: row.product_id,
      label: productBarLabel(row.product_id, row.vendor_code, row.name),
      value: Math.round((row.return_rate ?? 0) * 1000) / 10,
      color: 'red.6',
    }))
}
