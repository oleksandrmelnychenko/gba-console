import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { Button, Alert, Card, SegmentedControl, Select, Stack, Text } from '@mantine/core'
import { CircleAlert, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { HorizontalRankBars, MetricDonutCard } from '../../../shared/ui/charts'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { getSalesByManagersAndTop, getSalesManagers, getSalesOrganizations } from '../api/salesChartsApi'
import { formatMoney } from '../money'
import { buildTopCategoryBarsAndSlices } from '../utils/salesChartsAnalytics'
import { ManagerSalesChart } from './ManagerSalesChart'
import type {
  SalesByManagersAndTopReport,
  SalesChartsManagerOption,
  SalesChartsManagerTopRow,
  SalesChartsOrganizationOption,
} from '../types'

const EMPTY_REPORT: SalesByManagersAndTopReport = { SalesByManagerAndProductTop: [], TotalByColumn: {} }

const MANAGER_TOP_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

export function ManagerSalesByTopView() {
  const { t } = useI18n()
  const today = useMemo(() => formatLocalDate(new Date()), [])
  const [from, setFrom] = useValueState(today)
  const [to, setTo] = useValueState(today)
  const [netIdManager, setNetIdManager] = useValueState<string | null>(null)
  const [netIdOrganization, setNetIdOrganization] = useValueState<string | null>(null)
  const [managers, setManagers] = useValueState<SalesChartsManagerOption[]>([])
  const [organizations, setOrganizations] = useValueState<SalesChartsOrganizationOption[]>([])
  const [report, setReport] = useValueState<SalesByManagersAndTopReport>(EMPTY_REPORT)
  const [isLoading, setIsLoading] = useValueState(false)
  const [error, setError] = useValueState<string | null>(null)
  const [secondaryView, setSecondaryView] = useState<'bars' | 'share'>('bars')
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [managerList, organizationList] = await Promise.all([getSalesManagers(), getSalesOrganizations()])

        if (!cancelled) {
          setManagers(managerList)
          setOrganizations(organizationList)
        }
      } catch {
        if (!cancelled) {
          setManagers([])
          setOrganizations([])
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [setManagers, setOrganizations])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setIsLoading(true)
      setError(null)

      try {
        const result = await getSalesByManagersAndTop({
          from,
          netIdManager: netIdManager || undefined,
          netIdOrganization: netIdOrganization || undefined,
          to,
        })

        if (!cancelled) {
          setReport(result)
        }
      } catch {
        if (!cancelled) {
          setError(t('Не вдалося завантажити дані'))
          setReport(EMPTY_REPORT)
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
  }, [from, to, netIdManager, netIdOrganization, setError, setIsLoading, setReport, t])

  const managerOptions = useMemo(
    () =>
      managers.reduce<{ label: string; value: string }[]>((acc, manager) => {
        const option = { label: managerLabel(manager), value: manager.NetUid || '' }
        if (option.value) acc.push(option)
        return acc
      }, []),
    [managers],
  )

  const organizationOptions = useMemo(
    () =>
      organizations.reduce<{ label: string; value: string }[]>((acc, organization) => {
        const option = { label: organization.Name || '', value: organization.NetUid || '' }
        if (option.value) acc.push(option)
        return acc
      }, []),
    [organizations],
  )

  const columnKeys = useMemo(() => Object.keys(report.TotalByColumn), [report.TotalByColumn])

  const columns = useMemo<DataTableColumn<SalesChartsManagerTopRow>[]>(() => {
    const dynamicColumns = columnKeys.map<DataTableColumn<SalesChartsManagerTopRow>>((key) => ({
      align: 'right',
      cell: (row) => <span className="app-money">{formatMoney(row.values[key])}</span>,
      enableSorting: false,
      header: key,
      id: `col-${key}`,
      minWidth: 140,
    }))

    return [
      {
        cell: (row) => row.label,
        enableSorting: false,
        header: `${t('Менеджер')} / ${t('Організація')}`,
        id: 'label',
        minWidth: 250,
      },
      ...dynamicColumns,
      {
        align: 'right',
        cell: (row) => <span className="app-money">{formatMoney(row.total)}</span>,
        enableSorting: false,
        header: t('Всього'),
        id: 'total',
        minWidth: 160,
      },
    ]
  }, [columnKeys, t])

  const rows = useMemo<SalesChartsManagerTopRow[]>(() => buildRows(report, t('Всього')), [report, t])
  const chartData = useMemo(
    () =>
      report.SalesByManagerAndProductTop.map((item) => ({
        manager: item.ManagerName || `#${item.ManagerNetId}`,
        total: item.TotalValueSales || 0,
      })),
    [report.SalesByManagerAndProductTop],
  )
  const categoryAnalytics = useMemo(() => buildTopCategoryBarsAndSlices(report, 10), [report])
  const translatedCategorySlices = useMemo(
    () =>
      categoryAnalytics.slices.map((slice) => ({
        ...slice,
        name: slice.key === 'other-categories' ? t(slice.name) : slice.name,
      })),
    [categoryAnalytics.slices, t],
  )

  const resetFilters = () => {
    setFrom(today)
    setTo(today)
    setNetIdManager(null)
    setNetIdOrganization(null)
  }

  return (
    <div className="sales-dashboard-tab-content sales-chart-card">
      <div className="app-filter-bar">
        <div className="app-filter-fields sales-chart-filter-row is-manager-top">
          <ToolbarDateRangeFilter from={from} to={to} onChange={({ from, to }) => { setFrom(from); setTo(to) }} />
          <Select
            clearable
            searchable
            className="sales-chart-filter-control"
            data={managerOptions}
            label={t('Менеджер')}
            placeholder={t('Усі')}
            value={netIdManager}
            onChange={setNetIdManager}
          />
          <Select
            clearable
            searchable
            className="sales-chart-filter-control"
            data={organizationOptions}
            label={t('Організація')}
            placeholder={t('Усі')}
            value={netIdOrganization}
            onChange={setNetIdOrganization}
          />
          <div className="app-filter-actions sales-chart-filter-actions">
            <Button aria-label={t('Скинути')} color="gray" variant="default" leftSection={<RotateCcw size={17} />} onClick={resetFilters}>
              {t('Скинути')}
            </Button>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot sales-chart-table-toolbar-slot" />
        </div>
      </div>

      <Stack className="sales-chart-content" gap={8}>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {!error && (
          <div className="sales-charts-visual-deck">
            <ManagerSalesChart
              data={chartData}
              detailCount={columnKeys.length}
              detailLabel={t('Категорій у звіті')}
              isLoading={isLoading}
            />
            <Card className="sales-chart-panel sales-chart-secondary-panel" padding={0} radius="md" withBorder>
              <div className="sales-chart-panel__heading">
                <Text className="app-section-title" component="h2" fw={600} size="sm">
                  {secondaryView === 'bars' ? t('Продажі за категоріями') : t('Структура категорій')}
                </Text>
                <SegmentedControl
                  aria-label={t('Режим аналітики категорій')}
                  data={[
                    { label: t('Категорії'), value: 'bars' },
                    { label: t('Частка'), value: 'share' },
                  ]}
                  size="xs"
                  value={secondaryView}
                  onChange={(value) => setSecondaryView(value === 'share' ? 'share' : 'bars')}
                />
              </div>
              <div className="sales-chart-secondary-panel__body">
                {secondaryView === 'bars' ? (
                  <HorizontalRankBars
                    data={categoryAnalytics.bars}
                    emptyLabel={t('Дані за категоріями відсутні')}
                    height={220}
                    isLoading={isLoading}
                    money
                    valueFormatter={formatMoney}
                    yAxisWidth={128}
                  />
                ) : (
                  <MetricDonutCard
                    chartLabel={String(categoryAnalytics.slices.length)}
                    data={translatedCategorySlices}
                    emptyLabel={t('Дані за категоріями відсутні')}
                    isLoading={isLoading}
                    size={160}
                    valueFormatter={formatMoney}
                  />
                )}
              </div>
            </Card>
          </div>
        )}

        <section className="sales-chart-table-section">
          <Text className="app-section-title sales-chart-table-heading" component="h2" fw={600} size="sm">
            {t('Деталізація за категоріями та менеджерами')}
          </Text>
          <div className="sales-chart-table-wrap">
            <DataTable
              columns={columns}
              data={columnKeys.length > 0 ? rows : []}
              defaultLayout={MANAGER_TOP_TABLE_DEFAULT_LAYOUT}
              distributeAvailableWidth
              emptyText={t('Дані відсутні')}
              getRowId={(row) => row.rowId}
              height="100%"
              isLoading={isLoading}
              layoutVersion="sales-charts-managertop-2"
              loadingText={t('Завантаження даних')}
              minWidth={720}
              showLayoutControls
              tableId="sales-charts-managertop"
              toolbarPortalTarget={tableToolbarSlot}
            />
          </div>
        </section>
      </Stack>
    </div>
  )
}

function managerLabel(manager: SalesChartsManagerOption): string {
  const fullName = `${manager.FirstName || ''} ${manager.LastName || ''}`.trim()

  return manager.FullName || fullName || manager.Name || manager.Abbreviation || ''
}

function buildRows(report: SalesByManagersAndTopReport, totalLabel: string): SalesChartsManagerTopRow[] {
  const columnKeys = Object.keys(report.TotalByColumn)

  const rows = report.SalesByManagerAndProductTop.map<SalesChartsManagerTopRow>((item, index) => ({
    isTotal: false,
    label: item.ManagerName,
    rowId: `${item.ManagerNetId || 'manager'}-${index}`,
    total: item.TotalValueSales,
    values: { ...item.SalesValueByProductTop },
  }))

  const totalValues: Record<string, number | undefined> = {}

  columnKeys.forEach((key) => {
    totalValues[key] = report.TotalByColumn[key]
  })

  const grandTotal = report.SalesByManagerAndProductTop.reduce((sum, item) => sum + item.TotalValueSales, 0)

  rows.push({
    isTotal: true,
    label: totalLabel,
    rowId: 'grand-total',
    total: grandTotal,
    values: totalValues,
  })

  return rows
}
