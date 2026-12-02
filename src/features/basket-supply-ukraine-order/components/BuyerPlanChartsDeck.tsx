import { Card, Group, Stack, Text } from '@mantine/core'
import { useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { AgingBars, type AgingSeries, HorizontalRankBars, MetricDonutCard } from '../../../shared/ui/charts'
import {
  buildBuyerCoverBuckets,
  buildBuyerTopDraftLines,
  buildBuyerUrgencySpendSlices,
} from '../buyerPlanCharts'
import type { ProducerPlan, ReorderSuggestion } from '../procurementTypes'

const eurCompactFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

const eurFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function formatEur(value: number): string {
  return `${eurFormatter.format(value)}\u00a0EUR`
}

export function BuyerPlanChartsDeck({
  plan,
  orderableItems,
  getQty,
}: {
  plan: ProducerPlan
  orderableItems: ReorderSuggestion[]
  getQty: (item: ReorderSuggestion) => number
}) {
  const { t } = useI18n()

  const urgencySpend = useMemo(
    () => buildBuyerUrgencySpendSlices(orderableItems, getQty),
    [getQty, orderableItems],
  )
  const translatedSlices = useMemo(
    () => urgencySpend.slices.map((slice) => ({ ...slice, name: t(slice.name) })),
    [t, urgencySpend.slices],
  )
  const coverBuckets = useMemo(
    () => buildBuyerCoverBuckets(plan.items, plan.lead_time_days),
    [plan.items, plan.lead_time_days],
  )
  const coverSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'belowLead', label: t('Менше терміну постачання'), color: 'red.6' },
      { name: 'aboveLead', label: t('Вище терміну постачання'), color: 'teal.6' },
    ],
    [t],
  )
  const topLines = useMemo(
    () => buildBuyerTopDraftLines(orderableItems, getQty),
    [getQty, orderableItems],
  )

  if (plan.items.length === 0) {
    return null
  }

  return (
    <section
      aria-label={t('Аналітика плану закупівлі')}
      className="buyer-plan-charts-grid"
      data-testid="buyer-plan-charts-deck"
    >
      <Card className="app-section-card buyer-plan-chart-card" padding="md" radius="md" withBorder>
        <Stack gap="xs">
          <Group className="buyer-plan-chart-head" justify="space-between" wrap="wrap">
            <Text className="app-section-title" component="h3" fw={600} size="sm">
              {t('Чернетка за терміновістю (EUR без ПДВ)')}
            </Text>
            {urgencySpend.unpricedCount > 0 && (
              <TableChip tone="warning" value={`${t('Поза EUR')}: ${urgencySpend.unpricedCount}`} />
            )}
          </Group>
          <MetricDonutCard
            chartLabel={urgencySpend.totalPricedEur > 0 ? eurCompactFormatter.format(urgencySpend.totalPricedEur) : '—'}
            data={translatedSlices}
            emptyLabel={t('Немає оцінених позицій у чернетці')}
            size={160}
            valueFormatter={formatEur}
          />
        </Stack>
      </Card>

      <Card className="app-section-card buyer-plan-chart-card" padding="md" radius="md" withBorder>
        <Stack gap="xs">
          <Group className="buyer-plan-chart-head" justify="space-between" wrap="wrap">
            <Text className="app-section-title" component="h3" fw={600} size="sm">
              {t('Покриття запасом vs термін постачання')}
            </Text>
            <TableChip tone="neutral" value={`${t('Постачання')}: ${Math.round(plan.lead_time_days)} ${t('дн.')}`} />
          </Group>
          <AgingBars
            bucketKey="bucket"
            data={coverBuckets}
            emptyLabel={t('Дані відсутні')}
            height={184}
            series={coverSeries}
            stacked
            withLegend
          />
        </Stack>
      </Card>

      <Card className="app-section-card buyer-plan-chart-card" padding="md" radius="md" withBorder>
        <Stack gap="xs">
          <div className="buyer-plan-chart-head">
            <Text className="app-section-title" component="h3" fw={600} size="sm">
              {t('Топ-позиції чернетки (EUR без ПДВ)')}
            </Text>
            <Text c="dimmed" size="xs">
              {t('Найбільші рядки за сумою чернетки')}
            </Text>
          </div>
          <HorizontalRankBars
            data={topLines}
            emptyLabel={t('Немає оцінених позицій у чернетці')}
            height={184}
            money
            valueFormatter={formatEur}
            yAxisWidth={124}
          />
        </Stack>
      </Card>
    </section>
  )
}
