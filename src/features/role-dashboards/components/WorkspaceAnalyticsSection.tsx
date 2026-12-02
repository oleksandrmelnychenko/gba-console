import { Alert, Button, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { BarChart } from '@mantine/charts'
import { ArrowLeftRight, BarChart3, FileSpreadsheet, Info, PieChart, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  ChartEmpty,
  HorizontalRankBars,
  MetricDonutCard,
  PeriodComparisonBars,
} from '../../../shared/ui/charts'
import type { DashboardWorkspaceKey, DashboardWorkspaceMetric, DashboardWorkspaceSummary } from '../types'
import {
  buildCashFlowChartRows,
  buildOperationsChartRows,
  buildPeriodComparisonRows,
  buildReceivablesHealthModel,
  buildRecognizedFinanceBars,
} from '../utils/dashboardChartBuilders'
import { metricDrilldownRoute } from '../utils/metricScope'

const eurFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const countFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })

function formatEurValue(value: number): string {
  return `${eurFormatter.format(value)}\u00a0EUR`
}

function formatCountValue(value: number): string {
  return countFormatter.format(value)
}

export function WorkspaceAnalyticsSection({
  summary,
  workspaceKey,
  isLoading = false,
}: {
  summary: DashboardWorkspaceSummary | null
  workspaceKey: DashboardWorkspaceKey
  isLoading?: boolean
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [financeView, setFinanceView] = useState<'structure' | 'comparison'>('structure')

  const openMetricQueue = (key: string) => {
    if (!summary) return
    const metric = summary.metrics.find((item) => item.key === key)
    if (!metric) return
    const route = metricDrilldownRoute(summary, metric)
    if (route) navigate(route)
  }

  if (workspaceKey === 'finance' || workspaceKey === 'executive') {
    return (
      <FinanceAnalyticsDeck
        financeView={financeView}
        isLoading={isLoading}
        onFinanceViewChange={setFinanceView}
        onOpenQueue={openMetricQueue}
        summary={summary}
        t={t}
      />
    )
  }

  return (
    <OperationsAnalyticsDeck
      isLoading={isLoading}
      onOpenQueue={openMetricQueue}
      summary={summary}
      t={t}
      workspaceKey={workspaceKey}
    />
  )
}

function FinanceAnalyticsDeck({
  summary,
  isLoading,
  financeView,
  onFinanceViewChange,
  onOpenQueue,
  t,
}: {
  summary: DashboardWorkspaceSummary | null
  isLoading: boolean
  financeView: 'structure' | 'comparison'
  onFinanceViewChange: (view: 'structure' | 'comparison') => void
  onOpenQueue: (key: string) => void
  t: (key: string) => string
}) {
  const recognizedBars = useMemo(() => buildRecognizedFinanceBars(summary), [summary])
  const comparisonRows = useMemo(
    () => buildPeriodComparisonRows(summary, ['net-revenue', 'recognized-cogs', 'gross-profit']),
    [summary],
  )
  const cashFlow = useMemo(() => buildCashFlowChartRows(summary), [summary])
  const receivables = useMemo(() => buildReceivablesHealthModel(summary), [summary])
  const unknownFinanceMetrics = useMemo(
    () =>
      (summary?.metrics ?? []).filter(
        (metric) =>
          ['net-revenue', 'recognized-cogs', 'gross-profit'].includes(metric.key) &&
          !metric.hasData &&
          metric.queueKey,
      ),
    [summary?.metrics],
  )

  const receivablesBarsSeries = useMemo(
    () => [{ dataKey: 'value', label: t('Сума, EUR') }],
    [t],
  )

  const marginMetric = summary?.metrics.find((metric) => metric.key === 'gross-margin')
  const showEmptyPlaceholder = !isLoading && !summary

  if (showEmptyPlaceholder) {
    return null
  }

  return (
    <section aria-label={t('Фінансова аналітика')} className="role-dashboard-analytics-grid" data-testid="workspace-analytics-finance">
      <article className="role-dashboard-chart-card">
        <header className="role-dashboard-chart-head">
          <div className="role-dashboard-chart-title">
            <span aria-hidden="true" className="role-dashboard-icon-badge">
              <BarChart3 size={16} strokeWidth={1.75} />
            </span>
            <div>
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {t('Визнаний P&L та порівняння')}
              </Text>
              <Text className="role-dashboard-section-subtitle">
                {t('Виручка, доказова собівартість і валовий прибуток без ПДВ')}
              </Text>
            </div>
          </div>
          <Group gap={8} wrap="wrap">
            {marginMetric?.hasData && (
              <TableChip
                tone={marginMetric.value >= 0 ? 'success' : 'danger'}
                value={`${t('Маржа')}: ${marginMetric.value.toFixed(2)}%`}
              />
            )}
            <SegmentedControl
              aria-label={t('Режим графіка P&L')}
              data={[
                { label: t('Структура'), value: 'structure' },
                { label: t('Періоди'), value: 'comparison' },
              ]}
              size="xs"
              value={financeView}
              onChange={(value) => onFinanceViewChange(value === 'comparison' ? 'comparison' : 'structure')}
            />
          </Group>
        </header>

        <div className="role-dashboard-chart-body">
          {financeView === 'structure' ? (
            recognizedBars ? (
              <HorizontalRankBars
                data={recognizedBars}
                emptyLabel={t('Підтверджених даних P&L немає')}
                height={224}
                isLoading={isLoading}
                money
                valueFormatter={formatEurValue}
                yAxisWidth={128}
                onBarClick={(row) => {
                  if (row.queueKey) onOpenQueue(String(row.key))
                }}
              />
            ) : comparisonRows.length > 0 ? (
              <PeriodComparisonBars
                data={comparisonRows}
                emptyLabel={t('Порівняльних даних немає')}
                height={224}
                isLoading={isLoading}
                money
                valueFormatter={formatEurValue}
              />
            ) : (
              <FinanceUnknownState
                metrics={unknownFinanceMetrics}
                onOpenQueue={onOpenQueue}
                t={t}
              />
            )
          ) : (
            comparisonRows.length > 0 ? (
              <PeriodComparisonBars
                data={comparisonRows}
                emptyLabel={t('Порівняння з попереднім періодом недоступне')}
                height={224}
                isLoading={isLoading}
                money
                valueFormatter={formatEurValue}
              />
            ) : (
              <FinanceUnknownState
                metrics={unknownFinanceMetrics}
                onOpenQueue={onOpenQueue}
                t={t}
              />
            )
          )}
        </div>
      </article>

      <article className="role-dashboard-chart-card">
        <header className="role-dashboard-chart-head">
          <div className="role-dashboard-chart-title">
            <span aria-hidden="true" className="role-dashboard-icon-badge">
              <ArrowLeftRight size={16} strokeWidth={1.75} />
            </span>
            <div>
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {t('Грошовий потік періоду (EUR)')}
              </Text>
              <Text className="role-dashboard-section-subtitle">
                {t('Надходження, витрати та чистий грошовий потік')}
              </Text>
            </div>
          </div>
          {cashFlow.expenseRatioPercent !== null && (
            <TableChip
              tone={cashFlow.expenseRatioPercent > 100 ? 'warning' : 'neutral'}
              value={`${t('Витрати')}: ${cashFlow.expenseRatioPercent}%`}
            />
          )}
        </header>

        <div className="role-dashboard-chart-body">
          <HorizontalRankBars
            data={cashFlow.bars}
            emptyLabel={t('Рух коштів за період відсутній')}
            height={224}
            isLoading={isLoading}
            money
            valueFormatter={formatEurValue}
            yAxisWidth={124}
            onBarClick={(row) => {
              if (row.queueKey) onOpenQueue(String(row.key))
            }}
          />
        </div>
      </article>

      <article className="role-dashboard-chart-card is-wide">
        <header className="role-dashboard-chart-head">
          <div className="role-dashboard-chart-title">
            <span aria-hidden="true" className="role-dashboard-icon-badge">
              <Wallet size={16} strokeWidth={1.75} />
            </span>
            <div>
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {t('Структура дебіторської заборгованості (EUR)')}
              </Text>
              <Text className="role-dashboard-section-subtitle">
                {t('Розподіл за статусом термінів оплати; натисніть на рядок або сектор для деталей')}
              </Text>
            </div>
          </div>
          {receivables.unknownFxCount > 0 && (
            <Button
              size="compact-xs"
              variant="light"
              color="yellow"
              onClick={() => onOpenQueue('debt-unknown-fx')}
            >
              {t('Без курсу до EUR')}: {receivables.unknownFxCount}
            </Button>
          )}
        </header>

        <div className="role-dashboard-receivables-split">
          <MetricDonutCard
            chartLabel={
              receivables.totalKnownEur !== null ? eurFormatter.format(receivables.totalKnownEur) : '—'
            }
            data={receivables.slices}
            emptyLabel={t('Підтвердженої дебіторки у EUR немає')}
            isLoading={isLoading}
            size={168}
            valueFormatter={formatEurValue}
            onSliceClick={(slice) => {
              const targetKey = slice.key === 'receivables-current' ? 'receivables-eur' : slice.key
              onOpenQueue(targetKey)
            }}
          />
          <HorizontalRankBars
            data={receivables.bars}
            emptyLabel={t('Дані про дебіторську заборгованість відсутні')}
            height={196}
            isLoading={isLoading}
            money
            series={receivablesBarsSeries}
            valueFormatter={formatEurValue}
            yAxisWidth={136}
            onBarClick={(row) => onOpenQueue(row.key)}
          />
        </div>
      </article>
    </section>
  )
}

function FinanceUnknownState({
  metrics,
  onOpenQueue,
  t,
}: {
  metrics: DashboardWorkspaceMetric[]
  onOpenQueue: (key: string) => void
  t: (key: string) => string
}) {
  return (
    <Stack gap="xs" py="xs">
      <Alert color="yellow" icon={<Info size={16} />} variant="light">
        {t('Не всі документи мають підтверджену вартість чи собівартість, тому зведений графік не домальовує нулі. Перегляньте первинні документи:')}
      </Alert>
      <Group gap="xs" wrap="wrap">
        {metrics.map((metric) => (
          <Button
            key={metric.key}
            size="xs"
            variant="default"
            onClick={() => onOpenQueue(metric.key)}
          >
            {metric.label}
          </Button>
        ))}
      </Group>
    </Stack>
  )
}

function OperationsAnalyticsDeck({
  summary,
  workspaceKey,
  isLoading,
  onOpenQueue,
  t,
}: {
  summary: DashboardWorkspaceSummary | null
  workspaceKey: DashboardWorkspaceKey
  isLoading: boolean
  onOpenQueue: (key: string) => void
  t: (key: string) => string
}) {
  const model = useMemo(
    () => buildOperationsChartRows(summary, workspaceKey),
    [summary, workspaceKey],
  )
  const cashFlow = useMemo(
    () => (workspaceKey === 'accounting' ? buildCashFlowChartRows(summary) : null),
    [summary, workspaceKey],
  )

  if (!isLoading && !summary) {
    return null
  }

  if (workspaceKey === 'accounting') {
    return (
      <section aria-label={t('Бухгалтерська аналітика')} className="role-dashboard-analytics-grid" data-testid="workspace-analytics-accounting">
        <article className="role-dashboard-chart-card">
          <header className="role-dashboard-chart-head">
            <div className="role-dashboard-chart-title">
              <span aria-hidden="true" className="role-dashboard-icon-badge">
                <ArrowLeftRight size={16} strokeWidth={1.75} />
              </span>
              <div>
                <Text className="app-section-title" component="h2" fw={600} size="sm">
                  {t('Грошовий потік (EUR)')}
                </Text>
                <Text className="role-dashboard-section-subtitle">
                  {t('Натисніть на стовпчик для перегляду реєстру документів')}
                </Text>
              </div>
            </div>
            {cashFlow?.expenseRatioPercent !== null && cashFlow && (
              <TableChip tone="neutral" value={`${t('Витрати')}: ${cashFlow.expenseRatioPercent}%`} />
            )}
          </header>
          <div className="role-dashboard-chart-body">
            <HorizontalRankBars
              data={cashFlow?.bars ?? []}
              emptyLabel={t('Немає руху коштів за обраний період')}
              height={216}
              isLoading={isLoading}
              money
              valueFormatter={formatEurValue}
              yAxisWidth={120}
              onBarClick={(row) => onOpenQueue(row.key)}
            />
          </div>
        </article>

        <article className="role-dashboard-chart-card">
          <header className="role-dashboard-chart-head">
            <div className="role-dashboard-chart-title">
              <span aria-hidden="true" className="role-dashboard-icon-badge">
                <FileSpreadsheet size={16} strokeWidth={1.75} />
              </span>
              <div>
                <Text className="app-section-title" component="h2" fw={600} size="sm">
                  {t('Документообіг і звірка')}
                </Text>
                <Text className="role-dashboard-section-subtitle">
                  {t('Прибуткові, видаткові документи та акти з розбіжностями')}
                </Text>
              </div>
            </div>
          </header>
          <div className="role-dashboard-chart-body">
            {model.documentFlowRows.length > 0 ? (
              <BarChart
                data={model.documentFlowRows}
                dataKey="label"
                h={216}
                series={[{ name: 'value', label: t('Кількість'), color: 'blue.6' }]}
                valueFormatter={formatCountValue}
                withTooltip
              />
            ) : (
              <ChartEmpty height={216} label={t('Документи за період відсутні')} />
            )}
          </div>
        </article>
      </section>
    )
  }

  if (model.barRows.length === 0 && !isLoading) {
    return null
  }

  const totalCount = model.barRows.reduce((sum, row) => sum + row.value, 0)

  return (
    <section aria-label={t('Операційна аналітика')} className="role-dashboard-analytics-grid" data-testid={`workspace-analytics-${workspaceKey}`}>
      <article className="role-dashboard-chart-card">
        <header className="role-dashboard-chart-head">
          <div className="role-dashboard-chart-title">
            <span aria-hidden="true" className="role-dashboard-icon-badge">
              <BarChart3 size={16} strokeWidth={1.75} />
            </span>
            <div>
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {t('Операційні показники')}
              </Text>
              <Text className="role-dashboard-section-subtitle">
                {t('Порівняння обсягу операцій та вузьких місць')}
              </Text>
            </div>
          </div>
        </header>
        <div className="role-dashboard-chart-body">
          <HorizontalRankBars
            data={model.barRows}
            emptyLabel={t('Операційних даних за період немає')}
            height={224}
            isLoading={isLoading}
            valueFormatter={formatCountValue}
            yAxisWidth={144}
            onBarClick={(row) => onOpenQueue(row.key)}
          />
        </div>
      </article>

      <article className="role-dashboard-chart-card">
        <header className="role-dashboard-chart-head">
          <div className="role-dashboard-chart-title">
            <span aria-hidden="true" className="role-dashboard-icon-badge">
              <PieChart size={16} strokeWidth={1.75} />
            </span>
            <div>
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {t('Структура навантаження та ризиків')}
              </Text>
              <Text className="role-dashboard-section-subtitle">
                {t('Частка планових операцій та відхилень, що потребують уваги')}
              </Text>
            </div>
          </div>
        </header>
        <div className="role-dashboard-chart-body">
          <MetricDonutCard
            chartLabel={formatCountValue(totalCount)}
            data={model.severitySlices}
            emptyLabel={t('Немає активних операцій')}
            isLoading={isLoading}
            size={168}
            valueFormatter={formatCountValue}
          />
        </div>
      </article>
    </section>
  )
}
