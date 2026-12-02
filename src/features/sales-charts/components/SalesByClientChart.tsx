import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { BarChart, LineChart } from '@mantine/charts'
import { MONEY_AXIS_TICK } from '../../../shared/ui/charts/chartTheme'
import { ChartLoading } from '../../../shared/ui/charts/ChartState'
import { Button, Alert, SegmentedControl, Select, Stack } from '@mantine/core'
import { CircleAlert, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { createAutocompleteOptionSubmitGuard } from '../../income-cashflows/autocompleteOptionSubmitGuard'
import { getSalesByClient, searchSalesClients } from '../api/salesChartsApi'
import type { SalesChartsClientOption, SalesChartsClientPoint } from '../types'
import { SalesChartsPeriodType } from '../types'
import { formatMoney } from '../money'
import { summarizeClientSalesPoints } from '../utils/salesChartsAnalytics'
import { SalesChartEmpty, SalesChartPanel } from './SalesChartPanel'

const PERIOD_OPTIONS = [
  { label: 'День', value: String(SalesChartsPeriodType.Day) },
  { label: 'Тиждень', value: String(SalesChartsPeriodType.Week) },
  { label: 'Місяць', value: String(SalesChartsPeriodType.Month) },
  { label: 'Рік', value: String(SalesChartsPeriodType.Year) },
]

export function SalesByClientChart() {
  const { t } = useI18n()
  const today = useMemo(() => formatLocalDate(new Date()), [])
  const [from, setFrom] = useValueState(today)
  const [to, setTo] = useValueState(today)
  const [netId, setNetId] = useValueState<string | null>(null)
  const [typePeriod, setTypePeriod] = useValueState<SalesChartsPeriodType>(SalesChartsPeriodType.Day)
  const [clientQuery, setClientQuery] = useValueState('')
  const [clients, setClients] = useValueState<SalesChartsClientOption[]>([])
  const [points, setPoints] = useValueState<SalesChartsClientPoint[]>([])
  const [isLoading, setIsLoading] = useValueState(false)
  const [error, setError] = useValueState<string | null>(null)
  const [chartMode, setChartMode] = useState<'line' | 'bar'>('line')
  const [clientOptionSubmitGuard] = useState(createAutocompleteOptionSubmitGuard)

  useEffect(() => {
    let cancelled = false
    const query = clientQuery.trim()

    if (query.length < 2) {
      return () => {
        cancelled = true
      }
    }

    async function load() {
      try {
        const result = await searchSalesClients(query)

        if (!cancelled) {
          setClients(result)
        }
      } catch {
        if (!cancelled) {
          setClients([])
        }
      }
    }

    const handle = setTimeout(() => {
      void load()
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(handle)
    }
  }, [clientQuery, setClients])

  useEffect(() => {
    let cancelled = false

    if (!netId) {
      return () => {
        cancelled = true
      }
    }

    async function load() {
      setIsLoading(true)
      setError(null)

      try {
        const result = await getSalesByClient({ from, netId: netId || '', to, typePeriod })

        if (!cancelled) {
          setPoints(Object.entries(result).map(([name, value]) => ({ amount: value || 0, name })))
        }
      } catch {
        if (!cancelled) {
          setError(t('Не вдалося завантажити дані'))
          setPoints([])
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [from, to, netId, typePeriod, setError, setIsLoading, setPoints, t])

  const clientOptions = useMemo(
    () =>
      clients.reduce<{ netId: string; value: string }[]>((acc, client) => {
        const option = { netId: client.NetUid || '', value: clientLabel(client) }
        if (option.netId && option.value && !acc.some((item) => item.value === option.value)) {
          acc.push(option)
        }
        return acc
      }, []),
    [clients],
  )

  const autocompleteData = useMemo(() => clientOptions.map((option) => option.value), [clientOptions])

  const periodFormatter = useMemo(() => createPeriodFormatter(typePeriod), [typePeriod])
  const clientSummary = useMemo(() => summarizeClientSalesPoints(points), [points])

  const resetFilters = () => {
    setFrom(today)
    setTo(today)
    setNetId(null)
    setTypePeriod(SalesChartsPeriodType.Day)
    setClientQuery('')
  }

  return (
    <div className="sales-dashboard-tab-content sales-chart-card">
      <div className="app-filter-bar">
        <div className="app-filter-fields sales-chart-filter-row is-client">
          <ToolbarDateRangeFilter from={from} to={to} onChange={({ from, to }) => { setFrom(from); setTo(to) }} />
          <SearchableSelect
            className="sales-chart-filter-control"
            data={autocompleteData}
            filter={({ options }) => options}
            label={t('Клієнт')}
            selectionPlaceholder={t('Пошук клієнта')}
            value={clientQuery}
            onChange={(value) => {
              setClientQuery(value)
              if (!clientOptionSubmitGuard.consumeChange(value)) {
                setNetId(null)
              }
            }}
            onOptionSubmit={(value) => {
              const matched = clientOptions.find((option) => option.value === value)
              clientOptionSubmitGuard.markSubmitted(value)
              setNetId(matched ? matched.netId : null)
            }}
          />
          <Select
            allowDeselect={false}
            className="sales-chart-filter-control"
            data={PERIOD_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
            label={t('Тип')}
            value={String(typePeriod)}
            onChange={(value) => setTypePeriod(toPeriodType(value))}
          />
          <div className="app-filter-actions sales-chart-filter-actions">
            <Button aria-label={t('Скинути')} color="gray" variant="default" leftSection={<RotateCcw size={17} />} onClick={resetFilters}>
              {t('Скинути')}
            </Button>
          </div>
        </div>
      </div>

      <Stack className="sales-chart-content" gap={8}>
        {netId && error ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        ) : (
          <SalesChartPanel
            title={t('Динаміка продажів клієнта')}
            metrics={netId && !isLoading && points.length > 0 ? [
              { label: t('Продажі, EUR'), value: formatMoney(clientSummary.total), money: true },
              { label: t('Середнє / період'), value: formatMoney(clientSummary.average), money: true },
              { label: t('Максимум'), value: formatMoney(clientSummary.peak), money: true },
              { label: t('Періодів у звіті'), value: points.length },
            ] : []}
            actions={netId && !isLoading && points.length > 0 ? (
              <SegmentedControl
                aria-label={t('Тип графіка продажів клієнта')}
                data={[
                  { label: t('Лінія'), value: 'line' },
                  { label: t('Стовпчики'), value: 'bar' },
                ]}
                size="xs"
                value={chartMode}
                onChange={(value) => setChartMode(value === 'bar' ? 'bar' : 'line')}
              />
            ) : null}
          >
            {!netId ? (
              <SalesChartEmpty
                title={t('Оберіть клієнта')}
                description={t('Введіть щонайменше 2 символи у пошуку та виберіть клієнта зі списку.')}
              />
            ) : isLoading ? (
              <ChartLoading height={128} label={t('Завантаження даних')} />
            ) : points.length === 0 ? (
              <SalesChartEmpty
                title={t('За цей період даних немає')}
                description={t('Оберіть інший діапазон дат або змініть фільтри.')}
              />
            ) : (
              <div className="sales-chart-plot">
                {chartMode === 'bar' ? (
                  <BarChart
                    classNames={{ tooltipItemData: 'app-money' }}
                    data={points}
                    dataKey="name"
                    h={280}
                    maxBarWidth={40}
                    series={[{ color: 'orange.6', label: t('Сума продажу в євро'), name: 'amount' }]}
                    tickLine="none"
                    valueFormatter={formatMoney}
                    xAxisProps={{ tickFormatter: periodFormatter }}
                    yAxisProps={{ tick: MONEY_AXIS_TICK }}
                  />
                ) : (
                  <LineChart
                    classNames={{ tooltipItemData: 'app-money' }}
                    curveType="linear"
                    data={points}
                    dataKey="name"
                    h={280}
                    series={[{ color: 'orange.6', label: t('Сума продажу в євро'), name: 'amount' }]}
                    tickLine="none"
                    valueFormatter={formatMoney}
                    xAxisProps={{ tickFormatter: periodFormatter }}
                    yAxisProps={{ tick: MONEY_AXIS_TICK }}
                  />
                )}
              </div>
            )}
          </SalesChartPanel>
        )}
      </Stack>
    </div>
  )
}

function clientLabel(client: SalesChartsClientOption): string {
  const fullName = `${client.FirstName || ''} ${client.LastName || ''}`.trim()

  return client.FullName || fullName || client.Name || ''
}

function toPeriodType(value: string | null): SalesChartsPeriodType {
  switch (Number(value)) {
    case SalesChartsPeriodType.Week:
      return SalesChartsPeriodType.Week
    case SalesChartsPeriodType.Month:
      return SalesChartsPeriodType.Month
    case SalesChartsPeriodType.Year:
      return SalesChartsPeriodType.Year
    default:
      return SalesChartsPeriodType.Day
  }
}

function createPeriodFormatter(typePeriod: SalesChartsPeriodType): (value: string) => string {
  return (value: string) => {
    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {
      return value
    }

    const day = String(date.getDate()).padStart(2, '0')
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const year = String(date.getFullYear())

    if (typePeriod === SalesChartsPeriodType.Year) {
      return year
    }

    if (typePeriod === SalesChartsPeriodType.Month) {
      return `${month}.${year}`
    }

    return `${day}.${month}`
  }
}
