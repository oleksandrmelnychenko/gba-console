import { Badge, Card, SimpleGrid, Stack, Text } from '@mantine/core'
import { useMemo } from 'react'
import { AiHistoryLineageNote } from '../../../shared/ai/AiHistoryLineageNote'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AgingBars, type AgingSeries } from '../../../shared/ui/charts'
import type { CockpitTarget, HeadPaceStatus } from '../types'
import { buildTargetPaceChartRows } from '../utils/salesDashboardCharts'

// Pace status → shared outlined-pill variant (docs/ui-patterns.md §4);
// "on" keeps the default blue pill.
const PACE_PILL: Record<HeadPaceStatus, string> = {
  ahead: 'is-green',
  on: '',
  behind: 'is-red',
  no_target: 'is-gray',
}

const PACE_LABEL: Record<HeadPaceStatus, string> = {
  ahead: 'Випереджає',
  on: 'У графіку',
  behind: 'Відстає',
  no_target: 'Немає орієнтира',
}

// Maps a pace status to the metric tile's left-accent variant in sales-cockpit-page.css.
const PACE_ACCENT: Record<HeadPaceStatus, string> = {
  ahead: 'success',
  on: 'info',
  behind: 'danger',
  no_target: 'neutral',
}

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

export function CockpitTargetCard({ target }: { target: CockpitTarget }) {
  const { t } = useI18n()
  const paceRows = useMemo(() => buildTargetPaceChartRows(target), [target])
  const paceSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'fact', label: t('Факт'), color: 'teal.6' },
      { name: 'expected', label: t('Очікувано на дату'), color: 'orange.6' },
      { name: 'target', label: t('Орієнтир'), color: 'gray.4' },
    ],
    [t],
  )

  return (
    <Card className="app-section-card cockpit-target-card" withBorder radius="md">
      <Stack gap="sm">
        <Text className="app-section-title" fw={600} size="sm">
          {t('Історичний орієнтир на місяць')}
        </Text>
        <AiHistoryLineageNote lineage={target} />

        {target.degraded && (
          <Text c="yellow.8" size="xs" role="status">
            {(target.unverified_orders ?? 0) > 0
              ? `${t('Неповні дані: накладні без підтвердженої дати не враховано')} — ${target.unverified_orders} · ${formatMoney(target.unverified_amount ?? 0)}`
              : t('Неповні дані: показники розраховано в обмеженому режимі')}
          </Text>
        )}

        <div className="cockpit-target-card__layout">
          <SimpleGrid cols={1} spacing={0}>
            <TargetMetric label={t('Накладні, брутто з ПДВ')} metric={target.shipped} t={t} />
            <TargetMetric label={t('Оплати')} metric={target.paid} t={t} />
          </SimpleGrid>

          <div className="cockpit-target-card__chart">
            <Text className="cockpit-subtitle" mb={8}>{t('Темп виконання плану (EUR)')}</Text>
            <AgingBars
              bucketKey="metric"
              data={paceRows}
              emptyLabel={t('Орієнтир відсутній')}
              height={188}
              money
              series={paceSeries}
              valueFormatter={formatMoney}
              withLegend
            />
          </div>
        </div>
      </Stack>
    </Card>
  )
}

function TargetMetric({
  label,
  metric,
  t,
}: {
  label: string
  metric: CockpitTarget['shipped']
  t: (key: string) => string
}) {
  return (
    <div className={`cockpit-metric is-${PACE_ACCENT[metric.pace_status]}`}>
      <div className="cockpit-metric-head">
        <span className="cockpit-metric-label">{label}</span>
        <Badge className={`app-role-pill ${PACE_PILL[metric.pace_status]}`.trim()} size="sm" variant="light">
          {t(PACE_LABEL[metric.pace_status])}
        </Badge>
      </div>
      <div className="cockpit-target-row">
        <span className="cockpit-metric-value">{formatMoney(metric.mtd)}</span>
        <span className="cockpit-target-of">
          / {formatMoney(metric.target)} · {metric.target > 0 ? formatPercent(metric.attainment_pct) : '—'}
        </span>
      </div>
      <span className="cockpit-metric-sub">
        {t('Потрібний темп за решту робочих днів')}: <span className="app-money">{formatMoney(metric.today_needed)}</span>
      </span>
    </div>
  )
}

function formatMoney(value: number): string {
  return `${moneyFormatter.format(value)}\u00a0EUR`
}

function formatPercent(value: number): string {
  return `${value}%`
}
