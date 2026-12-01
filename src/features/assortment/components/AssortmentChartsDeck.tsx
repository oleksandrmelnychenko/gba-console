import { SegmentedControl, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AgingBars, HorizontalRankBars, type AgingSeries } from '../../../shared/ui/charts'
import type {
  AssortmentMargin,
  AssortmentOverviewBody,
  AssortmentRegions,
  AssortmentReturns,
  AssortmentStock,
} from '../types'
import {
  buildAbcXyzBars,
  buildAssortmentBandValueBars,
  buildSpotlightProductBars,
  buildTopRegionBars,
  type AssortmentBandSegmentInput,
  type AssortmentSpotlightMode,
} from '../utils/assortmentCharts'

const eurFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const countFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
const pctFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

function formatEur(value: number): string {
  return `${eurFormatter.format(value)}\u00a0EUR`
}

function formatCount(value: number): string {
  return countFormatter.format(value)
}

function formatPercent(value: number): string {
  return `${pctFormatter.format(value)}%`
}

export function AssortmentChartsDeck({
  bandSegments,
  overview,
  regions,
  stock,
  margin,
  returns,
  isLoading,
  onSelectBand,
  onSelectRegion,
  onPickProduct,
}: {
  bandSegments: AssortmentBandSegmentInput[]
  overview?: AssortmentOverviewBody
  regions: AssortmentRegions | null
  stock: AssortmentStock | null
  margin: AssortmentMargin | null
  returns: AssortmentReturns | null
  isLoading: boolean
  onSelectBand: (band: string) => void
  onSelectRegion: (regionId: number | null) => void
  onPickProduct: (productId: number) => void
}) {
  const { t } = useI18n()
  const [mixAxis, setMixAxis] = useState<'abc' | 'xyz'>('abc')
  const [spotlightMode, setSpotlightMode] = useState<AssortmentSpotlightMode>('frozen')

  const bandBars = useMemo(
    () => buildAssortmentBandValueBars(bandSegments),
    [bandSegments],
  )
  const mixBars = useMemo(
    () => buildAbcXyzBars(overview, mixAxis),
    [mixAxis, overview],
  )
  const regionBars = useMemo(
    () => buildTopRegionBars(regions, 10),
    [regions],
  )
  const spotlightBars = useMemo(
    () => buildSpotlightProductBars(spotlightMode, stock, margin, returns, 8),
    [margin, returns, spotlightMode, stock],
  )
  const mixSeries = useMemo<AgingSeries[]>(
    () => [{ name: 'count', label: t('Позицій'), color: 'violet.6' }],
    [t],
  )

  return (
    <section
      aria-label={t('Візуальна аналітика асортименту')}
      className="assort-charts-deck"
      data-testid="assortment-charts-deck"
    >
      <article className="assort-chart-card">
        <header className="assort-chart-head">
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Вартість запасів за станом (EUR)')}
            </Text>
            <Text c="dimmed" size="xs">
              {t('Натисніть на смужку, щоб відфільтрувати таблицю')}
            </Text>
          </div>
        </header>
        <HorizontalRankBars
          data={bandBars}
          emptyLabel={t('Немає даних про вартість запасів')}
          height={216}
          isLoading={isLoading && bandBars.length === 0}
          money
          valueFormatter={formatEur}
          yAxisWidth={128}
          onBarClick={(row) => onSelectBand(row.bandKey)}
        />
      </article>

      <article className="assort-chart-card">
        <header className="assort-chart-head">
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Класифікація асортименту')}
            </Text>
            <Text c="dimmed" size="xs">
              {mixAxis === 'abc' ? t('Розподіл SKU за ABC-класами') : t('Розподіл SKU за XYZ-стабільністю')}
            </Text>
          </div>
          <SegmentedControl
            aria-label={t('Вісь класифікації')}
            data={[
              { label: 'ABC', value: 'abc' },
              { label: 'XYZ', value: 'xyz' },
            ]}
            size="xs"
            value={mixAxis}
            onChange={(value) => setMixAxis(value === 'xyz' ? 'xyz' : 'abc')}
          />
        </header>
        <AgingBars
          bucketKey="group"
          data={mixBars}
          emptyLabel={t('Класифікація відсутня')}
          height={216}
          isLoading={isLoading && mixBars.length === 0}
          series={mixSeries}
          valueFormatter={formatCount}
        />
      </article>

      <article className="assort-chart-card">
        <header className="assort-chart-head">
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Топ регіонів за продажами (EUR)')}
            </Text>
            <Text c="dimmed" size="xs">
              {t('Натисніть на регіон для фільтрації зрізу')}
            </Text>
          </div>
        </header>
        <HorizontalRankBars
          data={regionBars}
          emptyLabel={t('Регіональних продажів не знайдено')}
          height={228}
          isLoading={isLoading && regionBars.length === 0}
          money
          valueFormatter={formatEur}
          yAxisWidth={144}
          onBarClick={(row) => onSelectRegion(row.regionId)}
        />
      </article>

      <article className="assort-chart-card">
        <header className="assort-chart-head">
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Товарний фокус')}
            </Text>
            <Text c="dimmed" size="xs">
              {t('Натисніть на товар для відкриття картки')}
            </Text>
          </div>
          <SegmentedControl
            aria-label={t('Режим товарного фокусу')}
            data={[
              { label: t('Запас EUR'), value: 'frozen' },
              { label: t('Топ маржа'), value: 'margin_leaders' },
              { label: t('Низька маржа'), value: 'margin_laggards' },
              { label: t('Повернення'), value: 'returns' },
            ]}
            size="xs"
            value={spotlightMode}
            onChange={(value) => setSpotlightMode(value as AssortmentSpotlightMode)}
          />
        </header>
        <HorizontalRankBars
          data={spotlightBars}
          emptyLabel={t('Товарів для цього зрізу немає')}
          height={228}
          isLoading={isLoading && spotlightBars.length === 0}
          money={spotlightMode === 'frozen'}
          valueFormatter={spotlightMode === 'frozen' ? formatEur : formatPercent}
          yAxisWidth={156}
          onBarClick={(row) => onPickProduct(row.productId)}
        />
      </article>
    </section>
  )
}
