import { ActionIcon, Alert, Group, Loader, SegmentedControl, Stack, Text, Tooltip } from '@mantine/core'
import { CircleAlert, Landmark, Receipt, RefreshCw, Truck } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import { AgingBars, MetricDonutCard, type AgingSeries } from '../../../shared/ui/charts'
import { usePermissions } from '../../auth/usePermissions'
import { getTotalDashboard, type TotalDashboardSnapshot } from '../api/totalDashboardApi'
import {
  buildSupplyInvoicesSlices,
  buildTreasuryBalances,
  buildVatSplitBarRows,
} from '../utils/totalDashboardCharts'

type TreasuryState = {
  snapshot: TotalDashboardSnapshot | null
  loading: boolean
  error: string | null
}

type TreasuryAction =
  | { type: 'loading' }
  | { type: 'loaded'; snapshot: TotalDashboardSnapshot }
  | { type: 'failed'; error: string }

const initialState: TreasuryState = {
  snapshot: null,
  loading: true,
  error: null,
}

function treasuryReducer(state: TreasuryState, action: TreasuryAction): TreasuryState {
  switch (action.type) {
    case 'loading':
      return { ...state, loading: true, error: null }
    case 'loaded':
      return { snapshot: action.snapshot, loading: false, error: null }
    case 'failed':
      return { ...state, loading: false, error: action.error }
  }
}

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const countFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 })

function formatMoney(value: number): string {
  return moneyFormatter.format(value)
}

function formatCount(value: number): string {
  return countFormatter.format(value)
}

export function TreasuryPulseSection() {
  const { can } = usePermissions()
  const allowed = can(PermissionKeys.FinancialAdministration.PaymentAccounts.Page.View)

  if (!allowed) {
    return null
  }

  return <TreasuryPulseContent />
}

function TreasuryPulseContent() {
  const { t } = useI18n()
  const [state, dispatch] = useReducer(treasuryReducer, initialState)
  const [reloadKey, reload] = useReducer((value: number) => value + 1, 0)
  const [horizon, setHorizon] = useState<'month' | 'day'>('month')

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false

    async function load() {
      dispatch({ type: 'loading' })
      try {
        const loaded = await getTotalDashboard(controller.signal)
        if (!cancelled && !controller.signal.aborted) {
          dispatch({ type: 'loaded', snapshot: loaded })
        }
      } catch (loadError) {
        if (!cancelled && !controller.signal.aborted) {
          dispatch({
            type: 'failed',
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити зведення рахунків'),
          })
        }
      }
    }

    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [reloadKey, t])

  const balances = useMemo(
    () => (state.snapshot ? buildTreasuryBalances(state.snapshot) : null),
    [state.snapshot],
  )
  const vatRows = useMemo(
    () => (state.snapshot ? buildVatSplitBarRows(state.snapshot, horizon) : []),
    [horizon, state.snapshot],
  )
  const invoices = useMemo(
    () => (state.snapshot ? buildSupplyInvoicesSlices(state.snapshot) : { slices: [], totalQty: 0 }),
    [state.snapshot],
  )
  const vatSeries = useMemo<AgingSeries[]>(
    () => [
      { name: 'vat', label: t('З ПДВ'), color: 'teal.6' },
      { name: 'nonVat', label: t('Без ПДВ'), color: 'orange.6' },
    ],
    [t],
  )

  return (
    <section
      aria-label={t('Казначейство та оперативний оборот')}
      className="role-dashboard-ceo-section"
      data-testid="treasury-pulse-section"
    >
      <div className="role-dashboard-ceo-section-head">
        <div className="role-dashboard-chart-title">
          <span aria-hidden="true" className="role-dashboard-icon-badge">
            <Landmark size={16} strokeWidth={1.75} />
          </span>
          <div>
            <Text className="app-section-title" component="h2" fw={600} size="sm">
              {t('Залишки рахунків, оборот із ПДВ та інвойси постачання')}
            </Text>
            <Text className="role-dashboard-section-subtitle">
              {t('Оперативний зріз залишків у валютах та руху за поточний день і місяць')}
            </Text>
          </div>
        </div>
        <Group gap={8}>
          {state.loading && <Loader size={16} aria-label={t('Завантаження залишків')} />}
          <Tooltip label={t('Оновити залишки та оборот')}>
            <ActionIcon
              aria-label={t('Оновити залишки та оборот')}
              color="gray"
              loading={state.loading}
              size={32}
              variant="default"
              onClick={reload}
            >
              <RefreshCw size={15} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>

      {state.error && (
        <Alert color="orange" icon={<CircleAlert size={16} />} variant="light">
          {state.error}
        </Alert>
      )}

      {state.snapshot && (
        <div className="role-dashboard-treasury-grid">
          <article className="role-dashboard-chart-card">
            <header className="role-dashboard-chart-head">
              <div className="role-dashboard-chart-title">
                <span aria-hidden="true" className="role-dashboard-icon-badge">
                  <Landmark size={16} strokeWidth={1.75} />
                </span>
                <div>
                  <Text className="app-section-title" component="h3" fw={600} size="sm">
                    {t('Залишки на рахунках і в касах')}
                  </Text>
                  <Text className="role-dashboard-section-subtitle">
                    {t('Нативні валютні залишки без штучного змішування')}
                  </Text>
                </div>
              </div>
              {balances?.totalEur !== null && balances?.totalEur !== undefined && (
                <TableChip
                  tone="success"
                  value={`${t('Разом EUR')}: ${formatMoney(balances.totalEur)}`}
                />
              )}
            </header>

            <Stack gap="xs">
              <div className="role-dashboard-treasury-balances">
                {balances?.currencies.map((entry) => (
                  <div className="role-dashboard-treasury-tile" key={entry.code}>
                    <TableChip tone="source" value={entry.code} />
                    <span className="app-money role-dashboard-treasury-amount">
                      {entry.amount === null ? t('Не визначено') : formatMoney(entry.amount)}
                    </span>
                  </div>
                ))}
                {balances && balances.currencies.length === 0 && (
                  <Text c="dimmed" size="xs">{t('Залишків за валютами не знайдено')}</Text>
                )}
              </div>
              {balances?.hasIncompleteValuation && (
                <Text c="orange" size="xs">
                  {t('Оцінку окремих рахунків чи загального EUR не підтверджено.')}
                </Text>
              )}
            </Stack>
          </article>

          <article className="role-dashboard-chart-card">
            <header className="role-dashboard-chart-head">
              <div className="role-dashboard-chart-title">
                <span aria-hidden="true" className="role-dashboard-icon-badge">
                  <Receipt size={16} strokeWidth={1.75} />
                </span>
                <div>
                  <Text className="app-section-title" component="h3" fw={600} size="sm">
                    {t('Оборот: з ПДВ vs без ПДВ')}
                  </Text>
                  <Text className="role-dashboard-section-subtitle">
                    {horizon === 'month' ? t('За поточний місяць') : t('За сьогодні')}
                  </Text>
                </div>
              </div>
              <SegmentedControl
                aria-label={t('Період обороту з ПДВ')}
                data={[
                  { label: t('Місяць'), value: 'month' },
                  { label: t('Сьогодні'), value: 'day' },
                ]}
                size="xs"
                value={horizon}
                onChange={(value) => setHorizon(value === 'day' ? 'day' : 'month')}
              />
            </header>

            <div className="role-dashboard-chart-body">
              <AgingBars
                bucketKey="metric"
                data={vatRows}
                emptyLabel={t('Даних про оборот немає')}
                height={208}
                isLoading={state.loading && !state.snapshot}
                money
                series={vatSeries}
                valueFormatter={formatMoney}
                withLegend
              />
            </div>
          </article>

          <article className="role-dashboard-chart-card">
            <header className="role-dashboard-chart-head">
              <div className="role-dashboard-chart-title">
                <span aria-hidden="true" className="role-dashboard-icon-badge">
                  <Truck size={16} strokeWidth={1.75} />
                </span>
                <div>
                  <Text className="app-section-title" component="h3" fw={600} size="sm">
                    {t('Інвойси постачання (не прибули)')}
                  </Text>
                  <Text className="role-dashboard-section-subtitle">
                    {t('У дорозі та очікують відвантаження у постачальника')}
                  </Text>
                </div>
              </div>
              <TableChip tone="document" value={`${t('Всього')}: ${formatCount(invoices.totalQty)}`} />
            </header>

            <div className="role-dashboard-chart-body">
              <MetricDonutCard
                chartLabel={formatCount(invoices.totalQty)}
                data={invoices.slices}
                emptyLabel={t('Неприбулих інвойсів немає')}
                size={156}
                valueFormatter={formatCount}
              />
            </div>
          </article>
        </div>
      )}
    </section>
  )
}
