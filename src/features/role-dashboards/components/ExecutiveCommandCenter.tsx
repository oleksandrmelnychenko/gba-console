import { ActionIcon, Alert, Button, Group, Loader, SegmentedControl, Stack, Text, Tooltip } from '@mantine/core'
import { ArrowUpRight, Boxes, CircleAlert, Layers, RefreshCw, ShoppingBag, TrendingUp, Truck } from 'lucide-react'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  AgingBars,
  HorizontalRankBars,
  UrgencyDonut,
  type AgingSeries,
  type UrgencySliceInput,
} from '../../../shared/ui/charts'
import {
  buildShortageComparisonRows,
  mapDaysOfCoverChartRows,
} from '../../basket-supply-ukraine-order/procureDashboardCharts'
import { summarizeProcurementCharts } from '../../basket-supply-ukraine-order/procureDashboardModel'
import {
  buildHeadDebtRankRows,
  buildHeadManagerPlanRows,
} from '../../sales-cockpit/utils/salesDashboardCharts'
import type { WorkspaceSummaryState } from '../hooks/useWorkspaceSummary'
import { useExecutivePulse } from '../hooks/useExecutivePulse'
import type { DashboardWorkspaceKey, DashboardWorkspacePeriod } from '../types'
import { buildOperationsChartRows } from '../utils/dashboardChartBuilders'
import { WorkspaceAnalyticsSection } from './WorkspaceAnalyticsSection'
import { WorkspaceSummary } from './WorkspaceSummary'

const LazyPayablesSnapshotPanel = lazy(() =>
  import('./PayablesSnapshotPanel').then((module) => ({ default: module.PayablesSnapshotPanel })),
)
const LazyOperationsWorkspace = lazy(() =>
  import('./OperationsWorkspace').then((module) => ({ default: module.OperationsWorkspace })),
)
const LazyWorkspaceQueueModal = lazy(() =>
  import('./WorkspaceQueueModal').then((module) => ({ default: module.WorkspaceQueueModal })),
)
const LazyTreasuryPulseSection = lazy(() =>
  import('./TreasuryPulseSection').then((module) => ({ default: module.TreasuryPulseSection })),
)

const eurFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })
const countFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })

function formatEurCompact(value: number): string {
  return `${eurFormatter.format(value)}\u00a0EUR`
}

function formatCountValue(value: number): string {
  return countFormatter.format(value)
}

const PROCURE_URGENCY_LABEL: Record<string, { label: string; level: UrgencySliceInput['level'] }> = {
  critical: { label: 'Критична', level: 'critical' },
  high: { label: 'Висока', level: 'high' },
  normal: { label: 'Звичайна', level: 'normal' },
  none: { label: 'Немає', level: 'low' },
}

export function ExecutiveCommandCenter({
  period,
  summaryState,
  toolbarTarget,
  availableWorkspaces = [],
  onSelectWorkspace,
}: {
  period: DashboardWorkspacePeriod
  summaryState: WorkspaceSummaryState
  toolbarTarget?: HTMLElement | null
  availableWorkspaces?: DashboardWorkspaceKey[]
  onSelectWorkspace?: (key: DashboardWorkspaceKey) => void
}) {
  const { t } = useI18n()
  const [salesPlanKind, setSalesPlanKind] = useState<'shipped' | 'paid'>('shipped')

  const pulse = useExecutivePulse({
    period,
    availableWorkspaces,
    enabled: true,
  })

  const salesTeam = pulse.sales.data?.team ?? null
  const salesDash = pulse.sales.data?.dashboard ?? null

  const managerPlanRows = useMemo(
    () => buildHeadManagerPlanRows(salesTeam?.team ?? [], salesPlanKind, 8),
    [salesPlanKind, salesTeam?.team],
  )
  const managerDebtRows = useMemo(
    () => buildHeadDebtRankRows(salesDash, salesTeam?.team ?? [], 8),
    [salesDash, salesTeam?.team],
  )

  const planSeries = useMemo<AgingSeries[]>(
    () => [
      {
        name: 'mtd',
        label: salesPlanKind === 'shipped' ? t('Накладні, факт') : t('Оплати, факт'),
        color: 'teal.6',
      },
      {
        name: 'target',
        label: t('Орієнтир'),
        color: 'gray.4',
      },
    ],
    [salesPlanKind, t],
  )

  const procurementSummary = useMemo(
    () => summarizeProcurementCharts(pulse.procurement.data),
    [pulse.procurement.data],
  )
  const procurementUrgencySlices = useMemo<UrgencySliceInput[]>(
    () =>
      (pulse.procurement.data?.urgency_mix ?? []).flatMap((bucket) => {
        const mapped = PROCURE_URGENCY_LABEL[bucket.urgency]
        return mapped ? [{ level: mapped.level, label: t(mapped.label), value: bucket.count }] : []
      }),
    [pulse.procurement.data?.urgency_mix, t],
  )
  const coverBuckets = useMemo(
    () => mapDaysOfCoverChartRows(pulse.procurement.data?.days_of_cover_hist ?? []),
    [pulse.procurement.data?.days_of_cover_hist],
  )
  const shortageRows = useMemo(
    () => buildShortageComparisonRows(pulse.procurement.data?.top_items ?? [], 5),
    [pulse.procurement.data?.top_items],
  )
  const coverSeries = useMemo<AgingSeries[]>(
    () => [{ name: 'count', label: t('Позицій'), color: 'orange.6' }],
    [t],
  )

  const warehouseModel = useMemo(
    () => buildOperationsChartRows(pulse.warehouse.data, 'warehouse'),
    [pulse.warehouse.data],
  )
  const logisticsModel = useMemo(
    () => buildOperationsChartRows(pulse.logistics.data, 'logistics'),
    [pulse.logistics.data],
  )

  const hasAnyCrossModule =
    pulse.sales.allowed ||
    pulse.procurement.allowed ||
    pulse.warehouse.allowed ||
    pulse.logistics.allowed

  return (
    <Stack gap={8} data-testid="executive-command-center">
      <WorkspaceSummary state={summaryState} toolbarTarget={toolbarTarget} />

      <WorkspaceAnalyticsSection
        isLoading={summaryState.isRefreshing && !summaryState.summary}
        summary={summaryState.summary}
        workspaceKey="executive"
      />

      <Suspense fallback={null}>
        <LazyTreasuryPulseSection />
      </Suspense>

      {hasAnyCrossModule && (
        <section aria-label={t('Крос-модульний пульс компанії')} className="role-dashboard-ceo-section">
          <div className="role-dashboard-ceo-section-head">
            <div className="role-dashboard-chart-title">
              <span aria-hidden="true" className="role-dashboard-icon-badge">
                <Layers size={16} strokeWidth={1.75} />
              </span>
              <div>
                <Text className="app-section-title" component="h2" fw={600} size="sm">
                  {t('Крос-модульний пульс компанії')}
                </Text>
                <Text className="role-dashboard-section-subtitle">
                  {t('Зведені операційні та комерційні графіки за суміжними модулями')}
                </Text>
              </div>
            </div>
            <Tooltip label={t('Оновити зведення модулів')}>
              <ActionIcon
                aria-label={t('Оновити зведення модулів')}
                color="gray"
                loading={
                  pulse.sales.loading ||
                  pulse.procurement.loading ||
                  pulse.warehouse.loading ||
                  pulse.logistics.loading
                }
                size={32}
                variant="default"
                onClick={pulse.reload}
              >
                <RefreshCw size={15} />
              </ActionIcon>
            </Tooltip>
          </div>

          <div className="role-dashboard-ceo-pulse-grid">
            {pulse.sales.allowed && (
              <article className="role-dashboard-chart-card is-wide" data-testid="ceo-pulse-sales">
                <header className="role-dashboard-chart-head">
                  <div className="role-dashboard-chart-title">
                    <span aria-hidden="true" className="role-dashboard-icon-badge">
                      <TrendingUp size={16} strokeWidth={1.75} />
                    </span>
                    <div>
                      <Text className="app-section-title" component="h3" fw={600} size="sm">
                        {t('Відділ продажів')}
                      </Text>
                      <Text className="role-dashboard-section-subtitle">
                        {t('Факт vs орієнтир і прострочений борг по менеджерах')}
                      </Text>
                    </div>
                  </div>
                  <Group gap={8} wrap="wrap">
                    {salesTeam && (
                      <>
                        <TableChip tone="success" value={`${t('Накладні')}: ${formatEurCompact(salesTeam.totals.shipped_mtd)}`} />
                        <TableChip tone="document" value={`${t('Оплати')}: ${formatEurCompact(salesTeam.totals.paid_mtd)}`} />
                      </>
                    )}
                    {salesDash && (
                      <TableChip
                        tone={salesDash.total_value_at_risk_eur > 0 ? 'danger' : 'neutral'}
                        value={`${t('Прострочений борг')}: ${formatEurCompact(salesDash.total_value_at_risk_eur)}`}
                      />
                    )}
                    <SegmentedControl
                      aria-label={t('Показник менеджерів')}
                      data={[
                        { label: t('Накладні'), value: 'shipped' },
                        { label: t('Оплати'), value: 'paid' },
                      ]}
                      size="xs"
                      value={salesPlanKind}
                      onChange={(value) => setSalesPlanKind(value === 'paid' ? 'paid' : 'shipped')}
                    />
                    {onSelectWorkspace && availableWorkspaces.includes('sales-head') && (
                      <Button
                        rightSection={<ArrowUpRight size={14} />}
                        size="compact-xs"
                        variant="default"
                        onClick={() => onSelectWorkspace('sales-head')}
                      >
                        {t('Відкрити модуль')}
                      </Button>
                    )}
                  </Group>
                </header>

                {pulse.sales.error ? (
                  <Alert color="orange" icon={<CircleAlert size={16} />} variant="light">
                    {t(pulse.sales.error)}
                  </Alert>
                ) : (
                  <div className="role-dashboard-ceo-two-charts">
                    <div>
                      <Text className="role-dashboard-chart-eyebrow" mb={8}>
                        {salesPlanKind === 'shipped' ? t('Накладні: Факт vs Орієнтир (EUR)') : t('Оплати: Факт vs Орієнтир (EUR)')}
                      </Text>
                      <AgingBars
                        bucketKey="manager"
                        data={managerPlanRows}
                        emptyLabel={t('Дані продажів відсутні')}
                        height={216}
                        isLoading={pulse.sales.loading && !salesTeam}
                        money
                        series={planSeries}
                        valueFormatter={formatEurCompact}
                        withLegend
                      />
                    </div>
                    <div>
                      <Text className="role-dashboard-chart-eyebrow" mb={8}>
                        {t('Топ простроченого боргу по менеджерах (EUR)')}
                      </Text>
                      <HorizontalRankBars
                        data={managerDebtRows}
                        emptyLabel={t('Простроченого боргу не зафіксовано')}
                        height={216}
                        isLoading={pulse.sales.loading && !salesDash}
                        money
                        valueFormatter={formatEurCompact}
                        yAxisWidth={128}
                      />
                    </div>
                  </div>
                )}
              </article>
            )}

            {pulse.procurement.allowed && (
              <article className="role-dashboard-chart-card is-wide" data-testid="ceo-pulse-procurement">
                <header className="role-dashboard-chart-head">
                  <div className="role-dashboard-chart-title">
                    <span aria-hidden="true" className="role-dashboard-icon-badge">
                      <ShoppingBag size={16} strokeWidth={1.75} />
                    </span>
                    <div>
                      <Text className="app-section-title" component="h3" fw={600} size="sm">
                        {t('Аналітика закупівель')}
                      </Text>
                      <Text className="role-dashboard-section-subtitle">
                        {t('Терміновість поповнення, запас днів покриття і дефіцитні SKU')}
                      </Text>
                    </div>
                  </div>
                  <Group gap={8} wrap="wrap">
                    {pulse.procurement.data && (
                      <>
                        <TableChip value={`${t('Позицій')}: ${formatCountValue(procurementSummary.totalPositions)}`} />
                        <TableChip
                          tone={procurementSummary.criticalPositions > 0 ? 'danger' : 'neutral'}
                          value={`${t('Критичні')}: ${formatCountValue(procurementSummary.criticalPositions)}`}
                        />
                        <TableChip
                          tone={procurementSummary.attentionPositions > 0 ? 'warning' : 'neutral'}
                          value={`${t('Потребують уваги')}: ${formatCountValue(procurementSummary.attentionPositions)}`}
                        />
                      </>
                    )}
                    {onSelectWorkspace && availableWorkspaces.includes('buyer-head') && (
                      <Button
                        rightSection={<ArrowUpRight size={14} />}
                        size="compact-xs"
                        variant="default"
                        onClick={() => onSelectWorkspace('buyer-head')}
                      >
                        {t('Відкрити модуль')}
                      </Button>
                    )}
                  </Group>
                </header>

                {pulse.procurement.error ? (
                  <Alert color="orange" icon={<CircleAlert size={16} />} variant="light">
                    {t(pulse.procurement.error)}
                  </Alert>
                ) : (
                  <div className="role-dashboard-ceo-three-charts">
                    <div>
                      <Text className="role-dashboard-chart-eyebrow" mb={8}>
                        {t('Терміновість поповнення')}
                      </Text>
                      <UrgencyDonut
                        chartLabel={formatCountValue(procurementSummary.totalPositions)}
                        data={procurementUrgencySlices}
                        emptyLabel={t('Даних закупівель немає')}
                        isLoading={pulse.procurement.loading && !pulse.procurement.data}
                        size={172}
                        thickness={24}
                        valueFormatter={formatCountValue}
                      />
                    </div>
                    <div>
                      <Text className="role-dashboard-chart-eyebrow" mb={8}>
                        {t('Дні покриття запасу')}
                      </Text>
                      <AgingBars
                        bucketKey="bucket"
                        data={coverBuckets}
                        emptyLabel={t('Розподіл покриття відсутній')}
                        height={196}
                        isLoading={pulse.procurement.loading && !pulse.procurement.data}
                        series={coverSeries}
                        valueFormatter={formatCountValue}
                      />
                    </div>
                    <div>
                      <Text className="role-dashboard-chart-eyebrow" mb={8}>
                        {t('Топ-5 дефіциту до точки замовлення')}
                      </Text>
                      <HorizontalRankBars
                        data={shortageRows}
                        emptyLabel={t('Пріоритетних позицій немає')}
                        height={196}
                        isLoading={pulse.procurement.loading && !pulse.procurement.data}
                        valueFormatter={formatCountValue}
                        yAxisWidth={136}
                      />
                    </div>
                  </div>
                )}
              </article>
            )}

            {pulse.warehouse.allowed && (
              <article className="role-dashboard-chart-card" data-testid="ceo-pulse-warehouse">
                <header className="role-dashboard-chart-head">
                  <div className="role-dashboard-chart-title">
                    <span aria-hidden="true" className="role-dashboard-icon-badge">
                      <Boxes size={16} strokeWidth={1.75} />
                    </span>
                    <div>
                      <Text className="app-section-title" component="h3" fw={600} size="sm">
                        {t('Склад')}
                      </Text>
                      <Text className="role-dashboard-section-subtitle">
                        {t('Приходи, переміщення та проблемні залишки')}
                      </Text>
                    </div>
                  </div>
                  {onSelectWorkspace && (
                    <Button
                      rightSection={<ArrowUpRight size={14} />}
                      size="compact-xs"
                      variant="default"
                      onClick={() => onSelectWorkspace('warehouse')}
                    >
                      {t('Відкрити склад')}
                    </Button>
                  )}
                </header>

                {pulse.warehouse.error ? (
                  <Alert color="orange" icon={<CircleAlert size={16} />} variant="light">
                    {t(pulse.warehouse.error)}
                  </Alert>
                ) : (
                  <HorizontalRankBars
                    data={warehouseModel.barRows}
                    emptyLabel={t('Немає операцій складу за період')}
                    height={196}
                    isLoading={pulse.warehouse.loading && !pulse.warehouse.data}
                    valueFormatter={formatCountValue}
                    yAxisWidth={140}
                  />
                )}
              </article>
            )}

            {pulse.logistics.allowed && (
              <article className="role-dashboard-chart-card" data-testid="ceo-pulse-logistics">
                <header className="role-dashboard-chart-head">
                  <div className="role-dashboard-chart-title">
                    <span aria-hidden="true" className="role-dashboard-icon-badge">
                      <Truck size={16} strokeWidth={1.75} />
                    </span>
                    <div>
                      <Text className="app-section-title" component="h3" fw={600} size="sm">
                        {t('Логістика та доставки')}
                      </Text>
                      <Text className="role-dashboard-section-subtitle">
                        {t('Протоколи, інвойси та затримки поставок')}
                      </Text>
                    </div>
                  </div>
                  {onSelectWorkspace && (
                    <Button
                      rightSection={<ArrowUpRight size={14} />}
                      size="compact-xs"
                      variant="default"
                      onClick={() => onSelectWorkspace('logistics')}
                    >
                      {t('Відкрити логістику')}
                    </Button>
                  )}
                </header>

                {pulse.logistics.error ? (
                  <Alert color="orange" icon={<CircleAlert size={16} />} variant="light">
                    {t(pulse.logistics.error)}
                  </Alert>
                ) : (
                  <HorizontalRankBars
                    data={logisticsModel.barRows}
                    emptyLabel={t('Немає логістичних подій за період')}
                    height={196}
                    isLoading={pulse.logistics.loading && !pulse.logistics.data}
                    valueFormatter={formatCountValue}
                    yAxisWidth={140}
                  />
                )}
              </article>
            )}
          </div>
        </section>
      )}

      <Suspense fallback={null}>
        <LazyPayablesSnapshotPanel key="executive" workspace="executive" />
      </Suspense>

      <Suspense fallback={<Group justify="center" py="md"><Loader size="sm" /></Group>}>
        <LazyOperationsWorkspace
          error={summaryState.error}
          summary={summaryState.summary}
          workspaceKey="executive"
        />
      </Suspense>

      <Suspense fallback={null}>
        <LazyWorkspaceQueueModal workspace="executive" />
      </Suspense>
    </Stack>
  )
}
