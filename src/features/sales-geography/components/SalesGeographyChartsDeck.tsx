import { Card, Group, Stack, Text } from '@mantine/core'
import { useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { HorizontalRankBars, MetricDonutCard } from '../../../shared/ui/charts'
import { buildGeographyConcentrationSlices, buildTopGeographyBars } from '../data/salesGeographyCharts'
import { formatGeographyMoney } from '../data/salesGeographyPresentation'
import type { GeographyMetric, GeographyRegion } from '../types'

export function SalesGeographyChartsDeck({
  regions,
  metric,
  isPartial,
}: {
  regions: GeographyRegion[]
  metric: GeographyMetric
  isPartial: boolean
}) {
  const { t } = useI18n()

  const translatedRegions = useMemo(
    () =>
      regions.map((row) => ({
        ...row,
        name: t(row.name),
      })),
    [regions, t],
  )
  const topBars = useMemo(
    () => buildTopGeographyBars(translatedRegions, metric, 10),
    [metric, translatedRegions],
  )
  const concentration = useMemo(
    () => buildGeographyConcentrationSlices(translatedRegions, 5),
    [translatedRegions],
  )
  const translatedSlices = useMemo(
    () =>
      concentration.slices.map((slice) => ({
        ...slice,
        name: slice.key === 'other-regions' ? t(slice.name) : slice.name,
      })),
    [concentration.slices, t],
  )

  return (
    <section
      aria-label={t('Порівняння регіонів')}
      className="sales-geography-charts-grid"
      data-testid="sales-geography-charts-deck"
    >
      <Card className="app-section-card sales-geography-chart-card" padding={0} radius="md" withBorder>
        <div className="sales-geography-section-heading">
          <Text className="app-section-title" component="h2" fw={600} size="sm">
            {t('Топ-10 регіонів за сумою (EUR)')}
          </Text>
          {isPartial && <TableChip tone="warning" value={t('Лише підтверджені регіони')} />}
        </div>
        <div className="sales-geography-chart-body">
          <HorizontalRankBars
            data={topBars}
            emptyLabel={t('Немає підтверджених сум по регіонах')}
            height={224}
            money
            valueFormatter={formatGeographyMoney}
            yAxisWidth={128}
          />
        </div>
      </Card>

      <Card className="app-section-card sales-geography-chart-card" padding={0} radius="md" withBorder>
        <div className="sales-geography-section-heading">
          <Group gap={8} wrap="wrap">
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Концентрація за топ-5 регіонами')}
            </Text>
          </Group>
        </div>
        <Stack className="sales-geography-chart-body" gap={8}>
          <Text c="dimmed" size="xs">
            {t('Частка п’яти найбільших регіонів серед позитивних відомих сум')}
          </Text>
          <MetricDonutCard
            chartLabel={concentration.topSharePercent !== null ? `${concentration.topSharePercent}%` : '—'}
            data={translatedSlices}
            emptyLabel={t('Недостатньо позитивних даних')}
            size={160}
            valueFormatter={formatGeographyMoney}
          />
        </Stack>
      </Card>
    </section>
  )
}
