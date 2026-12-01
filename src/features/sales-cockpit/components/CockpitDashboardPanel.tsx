import { userErrorText } from '../../../shared/api/userErrorText'
import { Alert, Card, Group, Stack, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useEffect, useMemo, useReducer } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AgingBars, type AgingSeries } from '../../../shared/ui/charts/AgingBars'
import { HorizontalRankBars } from '../../../shared/ui/charts/HorizontalRankBars'
import { TaskTypeDonut } from '../../../shared/ui/charts/TaskTypeDonut'
import { UrgencyDonut } from '../../../shared/ui/charts/UrgencyDonut'
import type { TaskTypeSliceInput, UrgencySliceInput } from '../../../shared/ui/charts/donutData'
import { formatBusinessDate } from '../../exchange-rates/utils'
import { getDashboard } from '../api/salesCockpitApi'
import { OVERDUE_DEBT_RULE } from '../overdueDebtRule'
import type { CockpitDashboard, CockpitTaskType, CockpitUnconvertedDebt, CockpitUrgency } from '../types'
import { OPENING_BALANCE_KEYS, collectDebtBreakdown, describeOverdueWithOpeningBalance } from '../utils/debtBreakdown'
import { buildCompletedVsOpenRows } from '../utils/salesDashboardCharts'

const URGENCY_LABEL: Record<CockpitUrgency, string> = {
  critical: 'Критично',
  high: 'Високий',
  normal: 'Звичайний',
  low: 'Низький',
}

const TASK_TYPE_LABEL: Record<CockpitTaskType, string> = {
  reorder_due: 'Час повторного замовлення',
  debt_followup: 'Контроль заборгованості',
  cross_sell: 'Крос-продаж',
  churn_winback: 'Повернення клієнта',
  new_client_activation: 'Активація нового клієнта',
  manual: 'Від керівника',
}

const nativeAmountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

type DashboardState = {
  dashboard: CockpitDashboard | null
  error: string | null
  isLoading: boolean
}

type DashboardAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; dashboard: CockpitDashboard }
  | { type: 'loading' }

const initialState: DashboardState = {
  dashboard: null,
  error: null,
  isLoading: true,
}

function dashboardReducer(state: DashboardState, action: DashboardAction): DashboardState {
  switch (action.type) {
    case 'failed':
      return { ...state, dashboard: null, error: action.error, isLoading: false }
    case 'loaded':
      return { ...state, dashboard: action.dashboard, error: null, isLoading: false }
    case 'loading':
      return { ...state, error: null, isLoading: true }
  }
}

export function CockpitDashboardPanel({ reloadKey }: { reloadKey: number }) {
  const { t } = useI18n()
  const [state, dispatch] = useReducer(dashboardReducer, initialState)
  const { dashboard, error, isLoading } = state

  useEffect(() => {
    let cancelled = false
    let requestInFlight = false

    async function loadDashboard() {
      if (requestInFlight) return
      requestInFlight = true
      dispatch({ type: 'loading' })

      try {
        const result = await getDashboard()

        if (!cancelled) {
          dispatch({ dashboard: result, type: 'loaded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatch({
            error: userErrorText(loadError, t('Не вдалося завантажити дашборд')),
            type: 'failed',
          })
        }
      } finally {
        requestInFlight = false
      }
    }

    void loadDashboard()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadDashboard()
    }, 60_000)

    return () => {
      window.clearInterval(interval)
      cancelled = true
    }
  }, [reloadKey, t])

  const urgencyData = useMemo<UrgencySliceInput[]>(
    () =>
      (dashboard?.urgency_mix ?? []).map((item) => ({
        level: item.urgency,
        label: t(URGENCY_LABEL[item.urgency]),
        value: item.count,
      })),
    [dashboard?.urgency_mix, t],
  )

  const taskTypeData = useMemo<TaskTypeSliceInput[]>(
    () =>
      (dashboard?.task_type_mix ?? []).map((item) => ({
        type: item.type,
        label: t(TASK_TYPE_LABEL[item.type as CockpitTaskType] ?? item.type),
        value: item.count,
      })),
    [dashboard?.task_type_mix, t],
  )

  const agingData = useMemo(
    () =>
      (dashboard?.debt_aging ?? []).map((item) => ({
        bucket: item.bucket,
        amount: item.amount_eur,
      })),
    [dashboard?.debt_aging],
  )

  const agingSeries = useMemo<AgingSeries[]>(() => [{ name: 'amount', label: t('Сума, EUR'), color: 'orange.6' }], [t])

  const completedTotals = useMemo(() => {
    const byStatus = new Map((dashboard?.completed_vs_open ?? []).map((item) => [item.status, item.count]))

    return {
      open: byStatus.get('open') ?? 0,
      done: byStatus.get('done') ?? 0,
      dismissed: byStatus.get('dismissed') ?? 0,
    }
  }, [dashboard?.completed_vs_open])

  const completedVsOpenRows = useMemo(() => buildCompletedVsOpenRows(dashboard), [dashboard])

  const hasChartData =
    urgencyData.some((item) => item.value > 0) ||
    taskTypeData.some((item) => item.value > 0) ||
    agingData.some((item) => item.amount > 0)
  const allDebtParts = dashboard ? dashboard.debt_breakdown ?? collectDebtBreakdown(dashboard) : []
  const openingPart = allDebtParts.find((part) => OPENING_BALANCE_KEYS.has(part.key))
  const openingBalanceNote = dashboard
    ? describeOverdueWithOpeningBalance(
        dashboard.value_at_risk_eur,
        dashboard.debt_opening_balance_count ?? openingPart?.count,
        dashboard.debt_opening_balance_eur ?? openingPart?.amount_eur,
      )
    : null
  const debtBreakdown = openingBalanceNote ? allDebtParts.filter((part) => !OPENING_BALANCE_KEYS.has(part.key)) : allDebtParts
  const hasSummaryData =
    (dashboard?.active_total ?? 0) > 0 ||
    debtBreakdown.length > 0 ||
    (dashboard?.debt_unknown_terms_count ?? 0) > 0 ||
    (dashboard?.debt_unconverted_count ?? 0) > 0 ||
    (dashboard?.value_at_risk_eur ?? 0) > 0 ||
    completedTotals.open > 0 ||
    completedTotals.done > 0 ||
    completedTotals.dismissed > 0
  const showCharts = isLoading || hasChartData

  if (!isLoading && !error && !hasSummaryData && !hasChartData) {
    return null
  }

  return (
    <Card className="app-section-card cockpit-dashboard-panel" withBorder radius="md">
      <Stack gap="md">
        <Text className="app-section-title" component="h2" fw={600} size="sm">{t('Дашборд завдань')}</Text>
        {dashboard && <Text size="xs" c="dimmed">{t('Поточний зріз')}: {formatBusinessDate(dashboard.as_of) || dashboard.as_of}</Text>}
        {dashboard && (dashboard.ai_active != null && dashboard.manual_backlog != null && dashboard.active_total != null ? (
          <Text size="sm">{t('Усі активні, включно з відкладеними')}: {dashboard.active_total} · {t('AI-рекомендації')}: {dashboard.ai_active} · {t('Ручні завдання')}: {dashboard.manual_backlog}</Text>
        ) : <Text size="xs" c="dimmed">{t('Поділ активних завдань на AI та ручні недоступний.')}</Text>)}
        <Text size="xs" c="dimmed">{t('Борг — поточні непогашені документи; групування за днями після договірного терміну оплати. Кількість у групах — документи, не клієнти.')} {t('Суми — лише прострочена частина боргу, EUR з ПДВ за курсом на дату розрахунку, термін оплати рахується за київською датою, без обмеження давності; це не загальний борг клієнтів.')}</Text>
        {debtBreakdown.map((part) => <Alert color="yellow" data-testid={`debt-breakdown-${part.key}`} key={part.key}>
          {t(part.label)}: {part.count} · {formatMoney(part.amount_eur)}.{part.note ? ` ${t(part.note)}` : ''}
        </Alert>)}
        {(dashboard?.debt_unconverted_count ?? 0) > 0 && <Alert color="yellow">
          {t('Без курсу до EUR')}: {dashboard?.debt_unconverted_count}{formatUnconvertedDebt(dashboard?.debt_unconverted_native) ? ' · ' + formatUnconvertedDebt(dashboard?.debt_unconverted_native) : ''}. {t('Ці документи не входять до сум у EUR.')}
        </Alert>}
        {(dashboard?.debt_unknown_terms_count ?? 0) > 0 && <Alert color="yellow">
          {t('Термін оплати не визначено')}: {dashboard?.debt_unknown_terms_count} · {formatMoney(dashboard?.debt_unknown_terms_eur ?? 0)}. {t('Ці документи показано окремо від відомого простроченого боргу.')}
        </Alert>}

        {error && (
          <Alert color="orange" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {isLoading || hasSummaryData ? (
          <div className="cockpit-dashboard-metrics">
            <StatCard accent="danger" label={t('Відомий прострочений борг')} value={formatMoney(dashboard?.value_at_risk_eur ?? 0)} />
            <StatCard accent="info" label={t('Доступні зараз у вхідних')} value={String(completedTotals.open)} />
            <StatCard accent="success" label={t('Виконано (місяць)')} value={String(completedTotals.done)} />
            <StatCard label={t('Відхилено (місяць)')} value={String(completedTotals.dismissed)} />
          </div>
        ) : null}

        {openingBalanceNote && (
          <Text data-testid="debt-opening-balance" size="sm" title={t(OVERDUE_DEBT_RULE)}>
            {openingBalanceNote}. {t('Ці документи вже входять до простроченого боргу.')}
          </Text>
        )}

        {showCharts ? (
          <div className="cockpit-analytics-grid">
            <Card className="cockpit-chart-card" padding="md" radius="md">
              <Stack align="center" gap="xs">
                <Text className="cockpit-subtitle">{t('За терміновістю')}</Text>
                <UrgencyDonut
                  data={urgencyData}
                  emptyLabel={t('Немає активних завдань')}
                  isLoading={isLoading}
                  loadingLabel={t('Завантаження')}
                />
              </Stack>
            </Card>

            <Card className="cockpit-chart-card" padding="md" radius="md">
              <Stack align="center" gap="xs">
                <Text className="cockpit-subtitle">{t('За типом завдання')}</Text>
                <TaskTypeDonut
                  data={taskTypeData}
                  emptyLabel={t('Немає активних завдань')}
                  isLoading={isLoading}
                  loadingLabel={t('Завантаження')}
                />
              </Stack>
            </Card>

            <Card className="cockpit-chart-card" padding="md" radius="md">
              <Stack gap="xs">
                <Group justify="space-between" wrap="wrap">
                  <Text className="cockpit-subtitle">{t('Старіння заборгованості')}</Text>
                  <Text c="dimmed" size="xs">
                    {t('Прострочений борг разом')}: <span className="app-money">{formatMoney(dashboard?.value_at_risk_eur ?? 0)}</span>
                  </Text>
                </Group>
                <AgingBars
                  money
                  bucketKey="bucket"
                  data={agingData}
                  emptyLabel={t('Заборгованості немає')}
                  isLoading={isLoading}
                  loadingLabel={t('Завантаження')}
                  series={agingSeries}
                  valueFormatter={formatMoney}
                />
              </Stack>
            </Card>

            {completedVsOpenRows.length > 0 && (
              <Card className="cockpit-chart-card" padding="md" radius="md">
                <Stack gap="xs">
                  <Text className="cockpit-subtitle">{t('Статус та результати завдань')}</Text>
                  <HorizontalRankBars
                    data={completedVsOpenRows}
                    emptyLabel={t('Немає статистики завдань')}
                    height={196}
                    isLoading={isLoading}
                    yAxisWidth={128}
                  />
                </Stack>
              </Card>
            )}
          </div>
        ) : (
          <Text className="cockpit-dashboard-empty" c="dimmed" size="sm">
            {t('Аналітика з’явиться, коли будуть активні завдання або заборгованість')}
          </Text>
        )}
      </Stack>
    </Card>
  )
}

function StatCard({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className={`cockpit-metric${accent ? ` is-${accent}` : ''}`}>
      <span className="cockpit-metric-label">{label}</span>
      <span className="cockpit-metric-value">{value}</span>
    </div>
  )
}

function formatMoney(value: number): string {
  return `${moneyFormatter.format(value)}\u00a0EUR`
}

function formatUnconvertedDebt(rows: CockpitUnconvertedDebt[] | undefined): string {
  return (rows ?? [])
    .map((row) => `${nativeAmountFormatter.format(row.amount)} ${row.currency === 'unknown' ? 'валюта невідома' : row.currency}`)
    .join(' · ')
}
