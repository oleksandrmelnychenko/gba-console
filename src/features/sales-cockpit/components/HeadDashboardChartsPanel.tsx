import { userErrorText } from '../../../shared/api/userErrorText'
import { OPENING_BALANCE_DATE_LABEL, OVERDUE_DEBT_RULE } from '../overdueDebtRule'
import { describeOverdueWithOpeningBalance } from '../utils/debtBreakdown'
import { TableChip } from '../../../shared/ui/TableChip'
import { Alert, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AgingBars, type AgingSeries } from '../../../shared/ui/charts/AgingBars'
import { formatBusinessDate } from '../../exchange-rates/utils'
import { getHeadDashboard } from '../api/salesCockpitApi'
import { formatEur } from '../metricPresentation'
import type { HeadDashboard, HeadTeamRow } from '../types'
import { headChartManagerLabel } from '../utils/headChartManagerLabel'
import { buildHeadManagerOutcomesRows, buildHeadManagerPlanRows } from '../utils/salesDashboardCharts'

type ChartsState = {
  dashboard: HeadDashboard | null
  error: string | null
  isLoading: boolean
}

type ChartsAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; dashboard: HeadDashboard }
  | { type: 'loading' }

const initialState: ChartsState = {
  dashboard: null,
  error: null,
  isLoading: true,
}

function chartsReducer(state: ChartsState, action: ChartsAction): ChartsState {
  switch (action.type) {
    case 'failed':
      return { ...state, dashboard: null, error: action.error, isLoading: false }
    case 'loaded':
      return { ...state, dashboard: action.dashboard, error: null, isLoading: false }
    case 'loading':
      return { ...state, error: null, isLoading: true }
  }
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100
}

export function HeadDashboardChartsPanel({
  reloadKey,
  rows,
}: {
  reloadKey: number
  rows: HeadTeamRow[]
}) {
  const { t } = useI18n()
  const [state, dispatch] = useReducer(chartsReducer, initialState)
  const [planMetric, setPlanMetric] = useState<'shipped' | 'paid'>('shipped')
  const { dashboard, error, isLoading } = state

  useEffect(() => {
    let cancelled = false
    let requestInFlight = false

    async function loadCharts() {
      if (requestInFlight) return
      requestInFlight = true
      dispatch({ type: 'loading' })

      try {
        const result = await getHeadDashboard()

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

    void loadCharts()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadCharts()
    }, 60_000)

    return () => {
      window.clearInterval(interval)
      cancelled = true
    }
  }, [reloadKey, t])

  const nameById = useMemo(() => {
    const map = new Map<number, string>()
    for (const row of rows) {
      const name = row.manager_name?.trim()
      if (name) map.set(row.manager_id, name)
    }
    return map
  }, [rows])

  const openingCount = dashboard
    ? dashboard.total_debt_opening_balance_count ?? dashboard.teams.reduce((sum, team) => sum + (team.debt_opening_balance_count ?? 0), 0)
    : 0
  const openingEur = dashboard
    ? dashboard.total_debt_opening_balance_eur ?? roundCents(dashboard.teams.reduce((sum, team) => sum + (team.debt_opening_balance_eur ?? 0), 0))
    : 0
  const hasOpeningBalance = openingCount > 0 || openingEur > 0
  const openingBalanceNote = dashboard
    ? describeOverdueWithOpeningBalance(dashboard.total_value_at_risk_eur, openingCount, openingEur)
    : null

  const valueData = useMemo(
    () =>
      (dashboard?.teams ?? [])
        .toSorted((left, right) => right.value_at_risk_eur - left.value_at_risk_eur)
        .map((team) => {
          const opening = Math.min(team.debt_opening_balance_eur ?? 0, team.value_at_risk_eur)
          return {
            manager: headChartManagerLabel(team, nameById),
            ...(hasOpeningBalance
              ? { other: roundCents(team.value_at_risk_eur - opening), opening }
              : { value: team.value_at_risk_eur }),
          }
        }),
    [dashboard?.teams, hasOpeningBalance, nameById],
  )

  const hasCompleteTaskSplit = dashboard?.teams.every((team) => team.ai_active != null && team.manual_backlog != null) ?? false
  const tasksData = useMemo(
    () =>
      (dashboard?.teams ?? [])
        .toSorted((left, right) => right.open_tasks - left.open_tasks)
        .map((team) => ({
          manager: headChartManagerLabel(team, nameById),
          open: team.open_tasks,
          critical: team.critical,
          ...(team.ai_active != null && team.manual_backlog != null ? { ai: team.ai_active, manual: team.manual_backlog } : {}),
        })),
    [dashboard?.teams, nameById],
  )

  const valueSeries = useMemo<AgingSeries[]>(
    () => [{ name: 'value', label: t('Відомий прострочений борг, EUR'), color: 'red.6' }],
    [t],
  )

  const openingSplitSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'other', label: t('Прострочений борг без вводу залишків, EUR'), color: 'red.6' },
      { name: 'opening', label: `${t('Ввід залишків на')} ${OPENING_BALANCE_DATE_LABEL}, EUR`, color: 'gray.5' },
    ],
    [t],
  )

  const tasksSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'open', label: t('Активні'), color: 'blue.6' },
      { name: 'critical', label: t('Критичні'), color: 'red.6' },
      ...(hasCompleteTaskSplit ? [
        { name: 'ai', label: t('AI-рекомендації'), color: 'cyan.6' },
        { name: 'manual', label: t('Ручні завдання'), color: 'orange.6' },
      ] : []),
    ],
    [t, hasCompleteTaskSplit],
  )

  const planRows = useMemo(
    () => buildHeadManagerPlanRows(rows, planMetric, 10),
    [planMetric, rows],
  )
  const outcomesRows = useMemo(
    () => buildHeadManagerOutcomesRows(rows, 10),
    [rows],
  )
  const planSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'mtd', label: t('Факт MTD'), color: 'teal.6' },
      { name: 'expected', label: t('Очікувано на дату'), color: 'orange.6' },
      { name: 'target', label: t('Орієнтир'), color: 'gray.4' },
    ],
    [t],
  )
  const outcomesSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'done', label: t('Виконано'), color: 'teal.6' },
      { name: 'sold', label: t('Продано'), color: 'blue.6' },
      { name: 'dismissed', label: t('Відхилено'), color: 'gray.5' },
    ],
    [t],
  )

  return (
    <section className="app-section-card cockpit-analytics-panel">
      <Stack gap={8}>
        <div className="cockpit-head-section-heading">
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">{t('Аналітика навантаження')}</Text>
          </div>
          {dashboard?.as_of && <Text className="cockpit-workday-asof" title={t('Це дата розрахунку, не підтвердження свіжості синхронізації.')}>{t('Поточний зріз')}: {formatBusinessDate(dashboard.as_of) || dashboard.as_of}</Text>}
        </div>

        {error && (
          <Alert color="orange" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}
        {dashboard && (hasCompleteTaskSplit ? (
          <Group className="cockpit-analytics-counts" gap={12}>
            <span title={t('Усі активні, включно з відкладеними')}>{t('Активні')} <TableChip value={dashboard.teams.reduce((sum, team) => sum + team.open_tasks, 0)} /></span>
            <span>{t('AI-рекомендації')} <TableChip value={dashboard.teams.reduce((sum, team) => sum + (team.ai_active ?? 0), 0)} /></span>
            <span>{t('Ручні завдання')} <TableChip value={dashboard.teams.reduce((sum, team) => sum + (team.manual_backlog ?? 0), 0)} /></span>
          </Group>
        ) : <Text className="cockpit-analytics-counts" size="xs" c="dimmed">{t('Поділ активних завдань на AI та ручні недоступний.')}</Text>)}
        {(dashboard?.teams.reduce((sum, team) => sum + (team.debt_unknown_terms_count ?? 0), 0) ?? 0) > 0 && <Alert color="yellow">
          {t('Є документи без визначеного терміну оплати. Вони не входять до відомого простроченого боргу.')}
        </Alert>}
        {(dashboard?.teams.reduce((sum, team) => sum + (team.debt_unconverted_count ?? 0), 0) ?? 0) > 0 && <Alert color="yellow">
          {t('Без курсу до EUR')}: {dashboard?.teams.reduce((sum, team) => sum + (team.debt_unconverted_count ?? 0), 0)}. {t('Ці документи не входять до сум у EUR.')}
        </Alert>}
        {(dashboard?.teams.reduce((sum, team) => sum + (team.debt_unknown_date_count ?? 0), 0) ?? 0) > 0 && <Alert color="yellow">
          {t('Дата документа не визначена')}: {dashboard?.teams.reduce((sum, team) => sum + (team.debt_unknown_date_count ?? 0), 0)} · {formatEur(dashboard?.teams.reduce((sum, team) => sum + (team.debt_unknown_date_eur ?? 0), 0) ?? 0)}. {t('Ці документи показано окремо від відомого простроченого боргу.')}
        </Alert>}

        <div className="cockpit-analytics-grid">
          <div className="cockpit-chart-card">
          <Stack gap="xs">
            <Text className="cockpit-subtitle">{t('Відомий прострочений борг за менеджером')}</Text>
            {openingBalanceNote && (
              <Text data-testid="head-debt-opening-balance" size="xs" title={t(OVERDUE_DEBT_RULE)}>
                {openingBalanceNote}
              </Text>
            )}
            {hasOpeningBalance ? (
              <AgingBars
                money
                stacked
                withLegend
                bucketKey="manager"
                data={valueData}
                emptyLabel={t('Дані відсутні')}
                isLoading={isLoading}
                loadingLabel={t('Завантаження')}
                series={openingSplitSeries}
                valueFormatter={formatEur}
              />
            ) : (
            <AgingBars
              money
              bucketKey="manager"
              data={valueData}
              emptyLabel={t('Дані відсутні')}
              isLoading={isLoading}
              loadingLabel={t('Завантаження')}
              series={valueSeries}
              valueFormatter={formatEur}
            />
            )}
          </Stack>
          </div>

          <div className="cockpit-chart-card">
          <Stack gap="xs">
            <Text className="cockpit-subtitle">{t('Завдання за менеджером')}</Text>
            <AgingBars
              bucketKey="manager"
              data={tasksData}
              emptyLabel={t('Дані відсутні')}
              isLoading={isLoading}
              loadingLabel={t('Завантаження')}
              series={tasksSeries}
              withLegend
            />
          </Stack>
          </div>

          {rows.length > 0 && (
            <>
              <div className="cockpit-chart-card">
                <Stack gap="xs">
                  <Group justify="space-between" wrap="wrap">
                    <Text className="cockpit-subtitle">{t('Факт vs орієнтир по менеджерах (EUR)')}</Text>
                    <SegmentedControl
                      aria-label={t('Показник плану менеджерів')}
                      data={[
                        { label: t('Накладні'), value: 'shipped' },
                        { label: t('Оплати'), value: 'paid' },
                      ]}
                      size="xs"
                      value={planMetric}
                      onChange={(value) => setPlanMetric(value === 'paid' ? 'paid' : 'shipped')}
                    />
                  </Group>
                  <AgingBars
                    bucketKey="manager"
                    data={planRows}
                    emptyLabel={t('Дані відсутні')}
                    isLoading={isLoading}
                    money
                    series={planSeries}
                    valueFormatter={formatEur}
                    withLegend
                  />
                </Stack>
              </div>

              <div className="cockpit-chart-card">
                <Stack gap="xs">
                  <Text className="cockpit-subtitle">{t('Результативність задач за місяць')}</Text>
                  <AgingBars
                    bucketKey="manager"
                    data={outcomesRows}
                    emptyLabel={t('Дані відсутні')}
                    isLoading={isLoading}
                    series={outcomesSeries}
                    withLegend
                  />
                </Stack>
              </div>
            </>
          )}
        </div>
      </Stack>
    </section>
  )
}
