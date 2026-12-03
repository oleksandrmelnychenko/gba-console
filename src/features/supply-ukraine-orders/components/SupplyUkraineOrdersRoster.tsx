import { Alert, Card } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { SUPPLY_ORDER_INCOME_STATUS_LABEL } from '../../../shared/supplyOrderIncomeStatus'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { getSupplierBaseName } from '../supplierDisplayName'
import type {
  DirectSupplyOrder,
  SupplyUkraineOrderKind,
  SupplyUkraineOrderRow,
  SupplyUkraineOrdersFilter,
} from '../types'
import {
  formatAmountCell,
  formatCompactDateTimeCell,
  getSupplyOrderRosterRowId,
  mapInvoiceRow,
  nativeTitle,
  ORDER_INVOICES_TABLE_DEFAULT_LAYOUT,
  ORDER_INVOICES_TABLE_MIN_WIDTH,
  ORDERS_TABLE_DEFAULT_LAYOUT,
  ORDERS_TABLE_MIN_WIDTH,
  toTimestamp,
  type OrdersState,
} from '../utils/supplyUkraineOrdersHelpers'
import { OrdersFilterToolbar } from './OrdersFilterToolbar'
import {
  InvoiceMainCell,
  OrderKindCell,
  OrderMainGridCell,
  OrderMetricValue,
  OrderMoneyCell,
  OrderOrganizationGridCell,
  OrderPlacedCell,
  OrderResponsibleGridCell,
} from './SupplyUkraineOrdersCells'

export function OrdersListCard({
  canPrint,
  createPermissions,
  currenciesError,
  currencyOptions,
  filterDraft,
  filterError,
  isDownloading,
  orderError,
  page,
  pageSize,
  rows,
  state,
  totalPages,
  onChangePage,
  onChangePageSize,
  onCreateDirect,
  onCreateToUkraine,
  onDownload,
  onApplyFilterPatch,
  onApplyType,
  onFilterDraftChange,
  onRefresh,
  onResetFilters,
  onRowClick,
}: {
  canPrint: boolean
  createPermissions: { canCreateDirect: boolean; canCreateToUkraine: boolean }
  currenciesError: string | null
  currencyOptions: Array<{ label: string, value: string }>
  filterDraft: SupplyUkraineOrdersFilter
  filterError: string | null
  isDownloading: boolean
  orderError: string | null
  page: number
  pageSize: number
  rows: SupplyUkraineOrderRow[]
  state: OrdersState
  totalPages: number
  onChangePage: (page: number) => void
  onChangePageSize: (value: string | null) => void
  onCreateDirect: () => void
  onCreateToUkraine: () => void
  onDownload: () => void
  onApplyFilterPatch: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onApplyType: (type: SupplyUkraineOrderKind) => void
  onFilterDraftChange: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onRefresh: () => void
  onResetFilters: () => void
  onRowClick: (row: SupplyUkraineOrderRow) => void
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const columns = useSupplyUkraineOrderColumns()

  return (
    <Card className="app-data-card supply-ukraine-orders-card" withBorder radius="md" padding={0}>
      <OrdersFilterToolbar
        canPrint={canPrint}
        createPermissions={createPermissions}
        currencyOptions={currencyOptions}
        filterDraft={filterDraft}
        isDownloading={isDownloading}
        isLoading={state.isLoading}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        onChangePage={onChangePage}
        onChangePageSize={onChangePageSize}
        onCreateDirect={onCreateDirect}
        onCreateToUkraine={onCreateToUkraine}
        onDownload={onDownload}
        onApplyFilterPatch={onApplyFilterPatch}
        onApplyType={onApplyType}
        onFilterDraftChange={onFilterDraftChange}
        onRefresh={onRefresh}
        onResetFilters={onResetFilters}
        onTableToolbarSlotMount={setTableToolbarSlot}
      />

      {currenciesError && (
        <Alert className="console-table-alert" color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {currenciesError}
        </Alert>
      )}

      {(orderError || filterError) && (
        <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
          {filterError || orderError}
        </Alert>
      )}

      <div className="supply-ukraine-orders-table">
        <SupplyUkraineOrdersRoster
          emptyText={t('Замовлень не знайдено')}
          isLoading={state.isLoading}
          loadingText={t('Завантаження замовлень')}
          rows={rows}
          tableToolbarSlot={tableToolbarSlot}
          columns={columns}
          onRowClick={onRowClick}
        />
      </div>
    </Card>
  )
}

function useSupplyUkraineOrderColumns(): DataTableColumn<SupplyUkraineOrderRow>[] {
  const { t } = useI18n()

  return useMemo(
    () => [
      {
        accessor: (row) => [row.supplier, row.number, row.invoiceNumber].filter(Boolean).join(' '),
        cell: (row) => <OrderMainGridCell row={row} />,
        fill: true,
        header: t('Замовлення / постачальник'),
        id: 'order',
        minWidth: 440,
        width: 540,
      },
      {
        accessor: (row) => row.netPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.netPrice} />,
        header: t('Нетто'),
        id: 'netPrice',
        minWidth: 108,
        width: 126,
      },
      {
        accessor: (row) => row.vatAmount ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.vatAmount} />,
        header: t('ПДВ'),
        id: 'vatAmount',
        minWidth: 100,
        width: 110,
      },
      {
        accessor: (row) => row.grossPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.grossPrice} />,
        header: t('З ПДВ'),
        id: 'grossPrice',
        minWidth: 108,
        width: 126,
      },
      {
        accessor: (row) => row.qty ?? null,
        align: 'right',
        cell: (row) => (
          <div className="supply-order-metric-cell is-qty">
            <OrderMetricValue label="#" value={formatAmountCell(row.qty)} />
          </div>
        ),
        header: t('К-сть'),
        id: 'qty',
        minWidth: 78,
        width: 86,
      },
      {
        accessor: (row) => row.additionalPercent ?? null,
        align: 'right',
        cell: (row) => (
          <div className="supply-order-metric-cell is-percent">
            <OrderMetricValue label="%" value={formatAmountCell(row.additionalPercent)} />
          </div>
        ),
        header: t('% дод.'),
        id: 'additionalPercent',
        minWidth: 88,
        width: 96,
      },
      {
        accessor: (row) => [row.organization, row.agreement].filter(Boolean).join(' '),
        cell: (row) => <OrderOrganizationGridCell row={row} />,
        header: t('Організація / договір'),
        id: 'organization',
        minWidth: 220,
        width: 260,
      },
      {
        accessor: (row) => row.responsible ?? '',
        cell: (row) => <OrderResponsibleGridCell value={String(row.responsible ?? '')} />,
        header: t('Відповідальний'),
        id: 'responsible',
        minWidth: 150,
        width: 158,
      },
      {
        accessor: (row) => (row.isPlaced ? 1 : 0),
        align: 'center',
        cell: (row) => <OrderPlacedCell value={row.isPlaced} />,
        header: t(SUPPLY_ORDER_INCOME_STATUS_LABEL),
        id: 'isPlaced',
        minWidth: 92,
        width: 96,
      },
      {
        accessor: (row) => row.kind,
        align: 'center',
        cell: (row) => <OrderKindCell row={row} />,
        header: t('Тип'),
        id: 'kind',
        minWidth: 104,
        width: 112,
      },
    ],
    [t],
  )
}

function SupplyUkraineOrdersRoster({
  columns,
  emptyText,
  isLoading,
  loadingText,
  rows,
  tableToolbarSlot,
  onRowClick,
}: {
  columns: DataTableColumn<SupplyUkraineOrderRow>[]
  emptyText: string
  isLoading: boolean
  loadingText: string
  rows: SupplyUkraineOrderRow[]
  tableToolbarSlot: HTMLDivElement | null
  onRowClick: (row: SupplyUkraineOrderRow) => void
}) {
  const { t } = useI18n()

  return (
    <DataTable
      columns={columns}
      data={rows}
      defaultLayout={ORDERS_TABLE_DEFAULT_LAYOUT}
      emptyText={emptyText}
      expandColumnLabels={{ collapseRow: t('Згорнути'), expandRow: t('Розгорнути') }}
      getRowCanExpand={(row) => row.kind === 'direct' && (row.directOrder?.SupplyInvoices?.length ?? 0) > 0}
      getRowId={getSupplyOrderRosterRowId}
      height="100%"
      isLoading={isLoading}
      layoutVersion="supply-ukraine-orders-table-4"
      loadingText={loadingText}
      minWidth={ORDERS_TABLE_MIN_WIDTH}
      renderExpandedRow={(row) => row.directOrder ? <SupplyOrderInvoicesExpand order={row.directOrder} supplier={row.supplier} /> : null}
      rowClassName={(row) => `supply-orders-table-row is-${row.kind}`}
      showLayoutControls
      tableId="supply-ukraine-orders"
      toolbarPortalTarget={tableToolbarSlot}
      onRowClick={onRowClick}
    />
  )
}

function useSupplyOrderInvoiceColumns(): DataTableColumn<SupplyUkraineOrderRow>[] {
  const { t } = useI18n()

  return useMemo(
    () => [
      {
        accessor: (row) => [row.invoiceNumber, row.number, row.agreement].filter(Boolean).join(' '),
        cell: (row) => <InvoiceMainCell row={row} />,
        fill: true,
        header: t('Інвойс'),
        id: 'invoice',
        minWidth: 340,
        width: 360,
      },
      {
        accessor: (row) => toTimestamp(row.invoiceDate),
        align: 'right',
        cell: (row) => {
          const label = formatCompactDateTimeCell(row.invoiceDate)

          return <span className="supply-invoice-date" title={nativeTitle(label)}>{label}</span>
        },
        header: t('Дата'),
        id: 'invoiceDate',
        minWidth: 146,
        width: 154,
      },
      {
        accessor: (row) => row.qty ?? null,
        align: 'right',
        cell: (row) => <OrderMetricValue label="#" value={formatAmountCell(row.qty)} />,
        header: t('К-сть'),
        id: 'qty',
        minWidth: 104,
        width: 110,
      },
      {
        accessor: (row) => row.netPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.netPrice} />,
        header: t('Нетто'),
        id: 'netPrice',
        minWidth: 124,
        width: 132,
      },
      {
        accessor: (row) => row.vatAmount ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.vatAmount} />,
        header: t('ПДВ'),
        id: 'vatAmount',
        minWidth: 112,
        width: 120,
      },
      {
        accessor: (row) => row.grossPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.grossPrice} />,
        header: t('З ПДВ'),
        id: 'grossPrice',
        minWidth: 124,
        width: 132,
      },
      {
        accessor: (row) => (row.isPlaced ? 1 : 0),
        align: 'center',
        cell: (row) => <OrderPlacedCell value={row.isPlaced} />,
        header: t(SUPPLY_ORDER_INCOME_STATUS_LABEL),
        id: 'isPlaced',
        minWidth: 124,
        width: 132,
      },
    ],
    [t],
  )
}

function SupplyOrderInvoicesExpand({ order, supplier }: { order: DirectSupplyOrder, supplier?: string }) {
  const { t } = useI18n()
  const columns = useSupplyOrderInvoiceColumns()
  const rows = useMemo(
    () => (order.SupplyInvoices || []).map((invoice, index) => ({ ...mapInvoiceRow(order, invoice, index + 1), supplier: supplier || getSupplierBaseName(order.Client) })),
    [order, supplier],
  )

  return (
    <div className="supply-invoices-expand">
      <DataTable
        columns={columns}
        data={rows}
        defaultLayout={ORDER_INVOICES_TABLE_DEFAULT_LAYOUT}
        emptyText={t('Інвойсів не знайдено')}
        getRowId={getSupplyOrderRosterRowId}
        layoutVersion="supply-order-invoices-table-4"
        minWidth={ORDER_INVOICES_TABLE_MIN_WIDTH}
        showDensityToggle={false}
        showToolbar={false}
        tableId="supply-order-invoices"
      />
    </div>
  )
}
