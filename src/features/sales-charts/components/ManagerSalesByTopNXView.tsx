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
import { getSalesByProductTop } from '../api/salesChartsApi'
import { formatMoney } from '../money'
import { buildManagerShareSlices, buildTopNxProductBars } from '../utils/salesChartsAnalytics'
import { ManagerSalesChart } from './ManagerSalesChart'
import type { SalesByProductTopReport, SalesChartsTopNXRow } from '../types'
import { SalesChartsTopType } from '../types'

const TYPE_OPTIONS = [
  { value: String(SalesChartsTopType.TopN), label: 'Top N' },
  { value: String(SalesChartsTopType.TopX), label: 'Top X' },
]

const TOP_NX_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

export function ManagerSalesByTopNXView() {
  const { t } = useI18n()
  const today = useMemo(() => formatLocalDate(new Date()), [])
  const [from, setFrom] = useValueState(today)
  const [to, setTo] = useValueState(today)
  const [typeTop, setTypeTop] = useValueState<SalesChartsTopType>(SalesChartsTopType.TopN)
  const [report, setReport] = useValueState<SalesByProductTopReport>({ Managers: [], Products: [] })
  const [isLoading, setIsLoading] = useValueState(false)
  const [error, setError] = useValueState<string | null>(null)
  const [secondaryView, setSecondaryView] = useState<'products' | 'share'>('products')
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setIsLoading(true)
      setError(null)

      try {
        const result = await getSalesByProductTop({ from, to, typeTop })

        if (!cancelled) {
          setReport(result)
        }
      } catch {
        if (!cancelled) {
          setError(t('Не вдалося завантажити дані'))
          setReport({ Managers: [], Products: [] })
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
  }, [from, to, typeTop, setError, setIsLoading, setReport, t])

  const columns = useMemo<DataTableColumn<SalesChartsTopNXRow>[]>(() => {
    const managerColumns = report.Managers.map<DataTableColumn<SalesChartsTopNXRow>>((manager) => ({
      align: 'right',
      cell: (row) => <span className="app-money">{formatMoney(row.values[manager.NetId])}</span>,
      enableSorting: false,
      header: manager.ManagerName,
      id: manager.NetId,
      minWidth: 140,
    }))

    return [
      {
        cell: (row) => (
          <Text className="sales-chart-row-label" fw={row.isManager || row.isTotal ? 600 : 500} pl={row.isManager || row.isTotal ? 0 : 8} size="sm">
            {row.label}
          </Text>
        ),
        enableSorting: false,
        header: t('Код Виробника'),
        id: 'label',
        minWidth: 220,
      },
      ...managerColumns,
      {
        align: 'right',
        cell: (row) => <span className="app-money">{formatMoney(row.total)}</span>,
        enableSorting: false,
        header: t('Підсумок'),
        id: 'total',
        minWidth: 160,
      },
    ]
  }, [report.Managers, t])

  const rows = useMemo<SalesChartsTopNXRow[]>(() => flattenReport(report, t('Всього')), [report, t])
  const chartData = useMemo(
    () =>
      report.Managers.map((manager) => ({
        manager: manager.ManagerName || `#${manager.NetId}`,
        total: manager.TotalManagerSold || 0,
      })),
    [report.Managers],
  )
  const topProducts = useMemo(() => buildTopNxProductBars(report, 10), [report])
  const managerShare = useMemo(
    () =>
      buildManagerShareSlices(
        report.Managers.map((manager) => ({
          key: manager.NetId,
          name: manager.ManagerName || `#${manager.NetId}`,
          total: manager.TotalManagerSold || 0,
        })),
      ),
    [report.Managers],
  )
  const translatedShareSlices = useMemo(
    () =>
      managerShare.slices.map((slice) => ({
        ...slice,
        name: slice.key === 'other-managers' ? t(slice.name) : slice.name,
      })),
    [managerShare.slices, t],
  )

  const resetFilters = () => {
    setFrom(today)
    setTo(today)
    setTypeTop(SalesChartsTopType.TopN)
  }

  return (
    <div className="sales-dashboard-tab-content sales-chart-card">
      <div className="app-filter-bar">
        <div className="app-filter-fields sales-chart-filter-row is-topnx">
          <ToolbarDateRangeFilter from={from} to={to} onChange={({ from, to }) => { setFrom(from); setTo(to) }} />
          <Select
            allowDeselect={false}
            className="sales-chart-filter-control"
            data={TYPE_OPTIONS}
            aria-label={t('Тип')}
            value={String(typeTop)}
            onChange={(value) => setTypeTop((Number(value) === SalesChartsTopType.TopX ? SalesChartsTopType.TopX : SalesChartsTopType.TopN))}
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
              detailCount={report.Products.length}
              detailLabel={t('Товарів у звіті')}
              isLoading={isLoading}
            />
            <Card className="sales-chart-panel sales-chart-secondary-panel" padding={0} radius="md" withBorder>
              <div className="sales-chart-panel__heading">
                <Text className="app-section-title" component="h2" fw={600} size="sm">
                  {secondaryView === 'products' ? t('Топ товарів за продажами') : t('Частка менеджерів')}
                </Text>
                <SegmentedControl
                  aria-label={t('Режим додаткової аналітики')}
                  data={[
                    { label: t('Топ товарів'), value: 'products' },
                    { label: t('Частка менеджерів'), value: 'share' },
                  ]}
                  size="xs"
                  value={secondaryView}
                  onChange={(value) => setSecondaryView(value === 'share' ? 'share' : 'products')}
                />
              </div>
              <div className="sales-chart-secondary-panel__body">
                {secondaryView === 'products' ? (
                  <HorizontalRankBars
                    data={topProducts}
                    emptyLabel={t('Товарів з продажами немає')}
                    height={220}
                    isLoading={isLoading}
                    money
                    valueFormatter={formatMoney}
                    yAxisWidth={124}
                  />
                ) : (
                  <MetricDonutCard
                    chartLabel={managerShare.topSharePercent !== null ? `${managerShare.topSharePercent}%` : '—'}
                    data={translatedShareSlices}
                    emptyLabel={t('Дані відсутні')}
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
            {t('Деталізація за товарами та менеджерами')}
          </Text>
          <div className="sales-chart-table-wrap">
            <DataTable
              columns={columns}
              data={rows}
              defaultLayout={TOP_NX_TABLE_DEFAULT_LAYOUT}
              distributeAvailableWidth
              emptyText={t('Дані відсутні')}
              getRowId={(row) => row.rowId}
              height="100%"
              isLoading={isLoading}
              layoutVersion="sales-charts-topnx-2"
              loadingText={t('Завантаження даних')}
              minWidth={720}
              showLayoutControls
              tableId="sales-charts-topnx"
              toolbarPortalTarget={tableToolbarSlot}
            />
          </div>
        </section>
      </Stack>
    </div>
  )
}

function flattenReport(report: SalesByProductTopReport, totalLabel: string): SalesChartsTopNXRow[] {
  const rows: SalesChartsTopNXRow[] = []

  report.Managers.forEach((manager) => {
    rows.push({
      isManager: true,
      isTotal: false,
      label: manager.ManagerName,
      rowId: `manager-${manager.NetId}`,
      total: manager.TotalManagerSold,
      values: { [manager.NetId]: manager.TotalManagerSold },
    })

    for (const product of report.Products) {
      if (typeof product.ManagersSoldProduct[manager.NetId] !== 'undefined') {
        rows.push({
          isManager: false,
          isTotal: false,
          label: product.VendorCode,
          rowId: `manager-${manager.NetId}-product-${product.ProductNetId}`,
          total: product.TotalValueSoldProduct,
          values: { [manager.NetId]: product.TotalValueSoldProduct },
        })
      }
    }
  })

  const totalValues: Record<string, number> = {}
  let grandTotal = 0

  report.Managers.forEach((manager) => {
    totalValues[manager.NetId] = (totalValues[manager.NetId] || 0) + manager.TotalManagerSold
    grandTotal += manager.TotalManagerSold
  })

  rows.push({
    isManager: false,
    isTotal: true,
    label: totalLabel,
    rowId: 'grand-total',
    total: grandTotal,
    values: totalValues,
  })

  return rows
}
