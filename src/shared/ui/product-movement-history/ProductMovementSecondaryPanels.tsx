import './product-movement-history-drawers.css'
import { ActionIcon, Alert, Badge, Button, Group, Select, Stack, Text } from '@mantine/core'
import { ChevronLeft, ChevronRight, CircleAlert, LockKeyhole, RefreshCw, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useI18n } from '../../i18n/useI18n'
import { AppDateInput } from '../AppDateInput'
import { DataTable } from '../data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../data-table/types'
import { TableChip } from '../TableChip'
import {
  buildHistoricalSourceAnchors,
  type HistoricalSourceAnchor,
  type HistoricalSourceMovement,
  isSafeHistoricalSourceMovement,
} from './historicalSourceAnchors'
import {
  getInformationalMovementActionPath,
  type InformationalMovement,
  type InformationalMovementQueue,
} from './informationalMovements'
import { withMovementDocumentStateColumns } from './movementDocumentState'
import { PhysicalCoverageNotice } from './PhysicalCoverageNotice'
import {
  PhysicalQuantityCell,
  PhysicalQuantityExceptionNotice,
} from './PhysicalQuantityExceptionNotice'
import {
  buildProductIncomeMovementTree,
  formatProductIncomeMovementDateTime,
  hasCrossSourceStockCollision,
  type ProductIncomeMovementTreeRow,
} from './productIncomeMovementTree'
import {
  formatProductMovementExchangeRate,
  formatProductMovementUnitPrice,
} from './productMovementFormatters'
import {
  createMovementDateState,
  createMovementRowsState,
  createProductMovementExportModalState,
  displayValue,
  exportProductIncomeMovementsDocument,
  exportProductOutcomeMovementsDocument,
  formatAmount,
  formatDateTime,
  formatHistoricalDateRange,
  formatMoney,
  getDateRangeError,
  getDateYearsAgo,
  getHistoricalSourceMovements,
  getInformationalMovements,
  getInformationalQueueColor,
  getInformationalQueueDescription,
  getInformationalQueueEmptyText,
  getInformationalReasonLabel,
  getInformationalSeverityColor,
  getInformationalStateLabel,
  getMissingEvidenceLabel,
  getProductIncomeMovements,
  getProductOutcomeMovements,
  getTodayDate,
  INCOME_TABLE_DEFAULT_LAYOUT,
  INFORMATIONAL_PAGE_SIZE,
  movementDateReducer,
  type MovementHistoryProduct,
  movementRowsReducer,
  OUTCOME_TABLE_DEFAULT_LAYOUT,
  productMovementExportModalReducer,
  type ProductIncomeMovement,
  type ProductOutcomeMovement,
} from './productMovementHistoryHelpers'
import {
  EditedMovementText,
  MovementDateToolbar,
  ProductDocumentDownloadModal,
} from './ProductMovementSharedUi'
import { getProductMovementRowKey, withProductSourceHistoryColumns } from './productSourceHistory'

const HISTORICAL_SOURCE_MOVEMENT_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['state', 'batchNumber'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

const INFORMATIONAL_MOVEMENT_TABLE_DEFAULT_LAYOUT = {
  columnPinning: { left: ['state', 'product'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export function HistoricalSourceMovementPanel({
  active,
  initialDateFrom,
  product,
  requestPath = '/consignments/info/movement/historical-source/filtered',
}: {
  active: boolean
  initialDateFrom?: string
  product: MovementHistoryProduct
  requestPath?: string
}) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim() || ''
  const [dateFrom, setDateFrom] = useState(() => initialDateFrom || getDateYearsAgo(3))
  const [dateTo, setDateTo] = useState(getTodayDate)
  const [rowsState, dispatchRowsState] = useReducer(
    movementRowsReducer<HistoricalSourceMovement>,
    undefined,
    createMovementRowsState<HistoricalSourceMovement>,
  )
  const { error, isLoading, rows } = rowsState
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid
    ? null
    : t('У товару немає NetUid для завантаження архівних партій 1С')
  const unsafeRows = useMemo(
    () => rows.filter((row) => !isSafeHistoricalSourceMovement(row)),
    [rows],
  )
  const safeRows = useMemo(() => rows.filter(isSafeHistoricalSourceMovement), [rows])
  const anchors = useMemo(() => buildHistoricalSourceAnchors(safeRows), [safeRows])
  const columns = useHistoricalSourceAnchorColumns()
  const documentColumns = useHistoricalSourceDocumentColumns()
  const activeError = filterError || missingNetUidError || error

  useEffect(() => {
    if (!active || filterError || !productNetUid) {
      return
    }

    let cancelled = false

    async function loadRows() {
      dispatchRowsState({ type: 'load-started' })

      try {
        const nextRows = await getHistoricalSourceMovements(
          {
            from: dateFrom,
            productNetId: productNetUid,
            to: dateTo,
          },
          requestPath,
        )

        if (!cancelled) {
          dispatchRowsState({ rows: nextRows, type: 'load-succeeded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchRowsState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити архівні партії 1С'),
            type: 'load-failed',
          })
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
    }
  }, [active, dateFrom, dateTo, filterError, productNetUid, reloadKey, requestPath, t])

  return (
    <Stack className="product-movement-history-panel" gap={0}>
      <div className="app-filter-bar product-movement-history-filter-bar">
        <Group align="end" gap={8} wrap="nowrap" className="product-movement-history-filter-row">
          <AppDateInput
            label={t('З')}
            type="date"
            value={dateFrom}
            w={150}
            onChange={(event) => setDateFrom(event.currentTarget.value)}
          />
          <AppDateInput
            label={t('По')}
            type="date"
            value={dateTo}
            w={150}
            onChange={(event) => setDateTo(event.currentTarget.value)}
          />
          <div className="app-filter-actions">
            <Button
              color="brand"
              variant="filled"
              size="sm"
              className="app-filter-primary-action"
              disabled={Boolean(filterError || missingNetUidError)}
              leftSection={<RefreshCw size={18} />}
              loading={isLoading}
              onClick={() => reload()}
            >
              {t('Оновити')}
            </Button>
          </div>
        </Group>
      </div>
      <Stack className="product-movement-history-panel__body" gap={8}>
        <Alert color="gray" icon={<LockKeyhole size={18} />} variant="light">
          {t(
            'Історичні партії з 1С без активної локальної партії. Вони доступні лише для перегляду, не змінюють складську наявність і недоступні для складських операцій.',
          )}
        </Alert>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {activeError}
          </Alert>
        ) : null}
        {unsafeRows.length > 0 ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {t(
              'Частину рядків приховано: сервер не підтвердив read-only стан або відсутність впливу на наявність.',
            )}{' '}
            ({unsafeRows.length})
          </Alert>
        ) : null}
        <DataTable
          columns={columns}
          data={activeError ? [] : anchors}
          defaultLayout={HISTORICAL_SOURCE_MOVEMENT_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Архівних партій 1С у вибраному періоді не знайдено')}
          getRowCanExpand={(row) => row.Documents.length > 0}
          getRowId={(row) => row.AnchorKey}
          isLoading={isLoading}
          layoutVersion="historical-source-movement-1"
          loadingText={t('Завантаження архівних партій 1С')}
          maxHeight="calc(100vh - 360px)"
          minWidth={1420}
          renderExpandedRow={(row) => (
            <HistoricalSourceDocuments columns={documentColumns} row={row} />
          )}
          rowClassName={() => 'historical-source-anchor-row'}
          tableId="historical-source-movement"
        />
      </Stack>
    </Stack>
  )
}

export type InformationalMovementPanelProps = {
  active: boolean
  product?: MovementHistoryProduct
  requestPath?: string
  allowAllProducts?: boolean
}

export function InformationalMovementPanel(props: InformationalMovementPanelProps) {
  // A new product or API context starts a fresh scope, filters and page together.
  return (
    <InformationalMovementScope
      key={`${props.product ? `product:${props.product.NetUid || props.product.VendorCode || ''}` : 'all'}:${props.requestPath || ''}`}
      {...props}
    />
  )
}

function InformationalMovementScope({
  allowAllProducts = false,
  ...props
}: InformationalMovementPanelProps) {
  const { t } = useI18n()
  const [scope, setScope] = useState<'product' | 'all'>(props.product ? 'product' : 'all')
  const productLabel = [props.product?.VendorCode, props.product?.NameUA || props.product?.Name]
    .filter(Boolean)
    .join(' · ')
  return (
    <Stack gap={8}>
      {allowAllProducts && props.product ? (
        <Select
          label={t('Область перевірки')}
          allowDeselect={false}
          data={[
            { value: 'product', label: t('Вибраний товар') },
            { value: 'all', label: t('Усі товари') },
          ]}
          value={scope}
          onChange={(value) => setScope(value === 'all' ? 'all' : 'product')}
        />
      ) : null}
      <Text size="sm" fw={600}>
        {scope === 'product'
          ? `${t('Товар')}: ${productLabel || props.product?.NetUid || t('Не визначено')}`
          : t('Область перевірки: усі товари')}
      </Text>
      <InformationalMovementContent
        key={scope}
        {...props}
        product={scope === 'product' ? props.product : undefined}
      />
    </Stack>
  )
}

function InformationalMovementContent({
  active,
  product,
  requestPath = '/consignments/info/movement/informational/filtered',
}: InformationalMovementPanelProps) {
  const { t } = useI18n()
  const productNetUid = product?.NetUid?.trim() || ''
  const [dateFrom, setDateFrom] = useState(() => getDateYearsAgo(20))
  const [dateTo, setDateTo] = useState(getTodayDate)
  const [page, setPage] = useState(1)
  const [queue, setQueue] = useState<InformationalMovementQueue>('ActionRequired')
  const [rowsState, dispatchRowsState] = useReducer(
    movementRowsReducer<InformationalMovement>,
    undefined,
    createMovementRowsState<InformationalMovement>,
  )
  const { error, isLoading, rows } = rowsState
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError =
    product && !productNetUid ? t('У товару немає NetUid для контролю складських даних') : null
  const columns = useInformationalMovementColumns()
  const activeError = filterError || missingNetUidError || error
  const totalRows = rows[0]?.TotalRows || 0
  const canMoveBack = page > 1
  const canMoveForward = page * INFORMATIONAL_PAGE_SIZE < totalRows

  useEffect(() => {
    if (!active || filterError || missingNetUidError) {
      return
    }

    let cancelled = false

    async function loadRows() {
      dispatchRowsState({ type: 'load-started' })

      try {
        const nextRows = await getInformationalMovements(
          {
            from: dateFrom,
            limit: INFORMATIONAL_PAGE_SIZE,
            offset: (page - 1) * INFORMATIONAL_PAGE_SIZE,
            productNetId: productNetUid || undefined,
            queue,
            to: dateTo,
          },
          requestPath,
        )

        if (!cancelled) {
          if (nextRows.length === 0 && page > 1) {
            setPage(1)
            return
          }
          dispatchRowsState({ rows: nextRows, type: 'load-succeeded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchRowsState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити контроль складських даних'),
            type: 'load-failed',
          })
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
    }
  }, [
    active,
    dateFrom,
    dateTo,
    filterError,
    missingNetUidError,
    page,
    productNetUid,
    queue,
    reloadKey,
    requestPath,
    t,
  ])

  return (
    <Stack className="product-movement-history-panel" gap={0}>
      <div className="app-filter-bar product-movement-history-panel__filters">
        <Group align="end" gap={8} wrap="wrap" className="product-movement-history-location-filters">
          <AppDateInput
            label={t('З')}
            type="date"
            value={dateFrom}
            w={150}
            onChange={(event) => {
              setPage(1)
              setDateFrom(event.currentTarget.value)
            }}
          />
          <AppDateInput
            label={t('По')}
            type="date"
            value={dateTo}
            w={150}
            onChange={(event) => {
              setPage(1)
              setDateTo(event.currentTarget.value)
            }}
          />
          <Select
            allowDeselect={false}
            data={[
              { label: t('Проблеми'), value: 'ActionRequired' },
              { label: t('Очікують дії'), value: 'BusinessPending' },
              { label: t('Службові'), value: 'Technical' },
            ]}
            label={t('Черга')}
            value={queue}
            w={180}
            onChange={(value) => {
              setPage(1)
              setQueue((value as InformationalMovementQueue) || 'ActionRequired')
            }}
          />
          <div className="app-filter-actions">
            <Button
              color="brand"
              variant="filled"
              size="sm"
              className="app-filter-primary-action"
              disabled={Boolean(filterError || missingNetUidError)}
              leftSection={<RefreshCw size={18} />}
              loading={isLoading}
              onClick={() => reload()}
            >
              {t('Оновити')}
            </Button>
            <ActionIcon
              aria-label={t('Попередня сторінка')}
              color="gray"
              disabled={!canMoveBack || isLoading || Boolean(activeError)}
              variant="light"
              onClick={() => setPage((currentPage) => Math.max(1, currentPage - 1))}
            >
              <ChevronLeft size={18} />
            </ActionIcon>
            <ActionIcon
              aria-label={t('Наступна сторінка')}
              color="gray"
              disabled={!canMoveForward || isLoading || Boolean(activeError)}
              variant="light"
              onClick={() => setPage((currentPage) => currentPage + 1)}
            >
              <ChevronRight size={18} />
            </ActionIcon>
          </div>
        </Group>
      </div>
      <Stack className="product-movement-history-panel__body" gap={8}>
        <Text size="sm" c="dimmed">
          {t(
            'Перевіряємо зв’язки джерел: приходи 1С без активної партії, САД і Tax Free без фізичного джерела, зняття резерву без джерела руху та незастосовані різниці звірки. Це не повна звірка залишків, резервів, розміщень або FIFO.',
          )}
        </Text>
        <Text size="xs" c="dimmed">
          {t(
            'Черги «Проблеми», «Очікують дії» та «Службові» переглядаються окремо. Період відбирає дату документа; записи без дати включено незалежно від періоду.',
          )}
        </Text>
        <Alert
          color={getInformationalQueueColor(queue)}
          icon={<TriangleAlert size={18} />}
          variant="light"
        >
          {getInformationalQueueDescription(queue, t)}
        </Alert>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {activeError}
          </Alert>
        ) : null}
        {!activeError ? (
          <DataTable
            columns={columns}
            data={rows}
            defaultLayout={INFORMATIONAL_MOVEMENT_TABLE_DEFAULT_LAYOUT}
            emptyText={getInformationalQueueEmptyText(queue, t)}
            getRowId={(row) => row.InfoKey}
            isLoading={isLoading}
            layoutVersion="informational-movement-2"
            loadingText={t('Завантаження контролю складських даних')}
            maxHeight="calc(100vh - 390px)"
            minWidth={1590}
            rowClassName={() => 'informational-movement-row'}
            tableId="informational-movement"
          />
        ) : null}
        {!activeError && totalRows > 0 ? (
          <Text c="dimmed" size="xs">
            {t('Показано')}: {(page - 1) * INFORMATIONAL_PAGE_SIZE + 1}–
            {(page - 1) * INFORMATIONAL_PAGE_SIZE + rows.length} / {totalRows}
          </Text>
        ) : null}
      </Stack>
    </Stack>
  )
}

function HistoricalSourceDocuments({
  columns,
  row,
}: {
  columns: DataTableColumn<HistoricalSourceMovement>[]
  row: HistoricalSourceAnchor
}) {
  const { t } = useI18n()

  return (
    <Stack className="historical-source-documents" gap="xs">
      <Group gap="xs" justify="space-between">
        <Text className="app-section-title" fw={600}>
          {t('Прив’язані документи продажу 1С')}
        </Text>
        <Text c="dimmed" size="xs">
          {t('Рядків')}: {row.Documents.length}
        </Text>
      </Group>
      <DataTable
        columns={columns}
        data={row.Documents}
        enablePinning={false}
        getRowId={(document) => String(document.AllocationId)}
        layoutVersion="historical-source-documents-1"
        maxHeight={360}
        minWidth={1500}
        rowClassName={() => 'historical-source-document-row'}
        showLayoutControls={false}
        tableId="historical-source-documents"
      />
    </Stack>
  )
}

function useInformationalMovementColumns(): DataTableColumn<InformationalMovement>[] {
  const { t } = useI18n()
  const navigate = useNavigate()

  return useMemo<DataTableColumn<InformationalMovement>[]>(
    () => [
      {
        id: 'state',
        header: t('Стан'),
        width: 165,
        minWidth: 150,
        accessor: (row) => row.StateCode,
        cell: (row) => (
          <Badge color={getInformationalSeverityColor(row.SeverityCode)} variant="light">
            <Group gap={4} wrap="nowrap">
              <LockKeyhole size={12} />
              {getInformationalStateLabel(row, t)}
            </Group>
          </Badge>
        ),
      },
      {
        id: 'product',
        header: t('Товар'),
        width: 230,
        minWidth: 190,
        accessor: (row) => `${row.VendorCode || ''} ${row.ProductName || ''}`,
        cell: (row) => (
          <Stack gap={0}>
            <TableChip tone="product" value={displayValue(row.VendorCode)} />
            <Text c="dimmed" lineClamp={1} size="xs">
              {displayValue(row.ProductName)}
            </Text>
          </Stack>
        ),
      },
      {
        id: 'reason',
        header: t('Причина'),
        width: 245,
        minWidth: 205,
        accessor: (row) => getInformationalReasonLabel(row.ReasonCode, t),
        cell: (row) => getInformationalReasonLabel(row.ReasonCode, t),
      },
      {
        id: 'documentType',
        header: t('Джерело'),
        width: 250,
        minWidth: 210,
        accessor: (row) => row.DocumentType,
        cell: (row) => displayValue(row.DocumentType),
      },
      {
        id: 'documentNumber',
        header: t('Документ'),
        width: 165,
        minWidth: 140,
        accessor: (row) => row.DocumentNumber,
        cell: (row) => <TableChip tone="document" value={displayValue(row.DocumentNumber)} />,
      },
      {
        id: 'documentDate',
        header: t('Дата'),
        width: 150,
        minWidth: 130,
        accessor: (row) => row.DocumentDate,
        cell: (row) => (row.DocumentDate ? formatDateTime(row.DocumentDate) : '—'),
      },
      {
        id: 'qty',
        header: t('Кількість джерела'),
        width: 135,
        minWidth: 118,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'missingEvidence',
        header: t('Що очікується'),
        width: 235,
        minWidth: 195,
        accessor: (row) => getMissingEvidenceLabel(row.MissingEvidenceCode, t),
        cell: (row) => getMissingEvidenceLabel(row.MissingEvidenceCode, t),
      },
      {
        id: 'action',
        header: t('Дія'),
        width: 135,
        minWidth: 120,
        accessor: (row) => row.ActionCode,
        cell: (row) => {
          const actionPath = getInformationalMovementActionPath(row)

          return actionPath ? (
            <Button size="compact-xs" variant="light" onClick={() => navigate(actionPath)}>
              {row.ActionCode === 'OpenSale' ? t('Відкрити продаж') : t('Вирішити в акті звірки')}
            </Button>
          ) : (
            '—'
          )
        },
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 240,
        minWidth: 180,
        accessor: (row) => row.Comment,
        cell: (row) => displayValue(row.Comment),
      },
      {
        id: 'sourceId',
        header: 'Source ID',
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.SourceItemId,
        cell: (row) => <TableChip tone="neutral" value={String(row.SourceItemId)} />,
      },
    ],
    [navigate, t],
  )
}

function useHistoricalSourceAnchorColumns(): DataTableColumn<HistoricalSourceAnchor>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<HistoricalSourceAnchor>[]>(
    () => [
      {
        id: 'state',
        header: t('Стан'),
        width: 150,
        minWidth: 140,
        accessor: (row) => row.StateCode,
        cell: () => (
          <Badge color="gray" variant="light">
            <Group gap={4} wrap="nowrap">
              <LockKeyhole size={12} />
              {t('Лише історія')}
            </Group>
          </Badge>
        ),
      },
      {
        id: 'source',
        header: t('Контур 1С'),
        width: 100,
        minWidth: 90,
        accessor: (row) => (row.ImportedForAmg ? 'AMG' : 'Fenix'),
        cell: (row) => (
          <Badge color={row.ImportedForAmg ? 'orange' : 'blue'} variant="light">
            {row.ImportedForAmg ? 'AMG' : 'Fenix'}
          </Badge>
        ),
      },
      {
        id: 'batchNumber',
        header: t('Документ партії'),
        width: 190,
        minWidth: 160,
        accessor: (row) => row.SourceBatchDocumentNumber,
        cell: (row) => (
          <Stack gap={0}>
            <TableChip tone="document" value={displayValue(row.SourceBatchDocumentNumber)} />
            <Text c="dimmed" size="xs">
              {t('Тип')}: {row.SourceBatchDocumentType}
            </Text>
          </Stack>
        ),
      },
      {
        id: 'batchDate',
        header: t('Дата партії'),
        width: 150,
        minWidth: 130,
        accessor: (row) => row.SourceBatchDocumentDate,
        cell: (row) => formatDateTime(row.SourceBatchDocumentDate),
      },
      {
        id: 'storage',
        header: t('Склад 1С'),
        width: 210,
        minWidth: 170,
        accessor: (row) => row.SourceStorageName,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.SourceStorageName)} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 230,
        minWidth: 180,
        accessor: (row) => row.SourceOrganizationName,
        cell: (row) => <TableChip tone="product" value={displayValue(row.SourceOrganizationName)} />,
      },
      {
        id: 'qty',
        header: t('Історична к-сть'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (row) => row.TotalQty,
        cell: (row) => formatAmount(row.TotalQty),
      },
      {
        id: 'documents',
        header: t('Рядків продажу'),
        width: 120,
        minWidth: 108,
        align: 'right',
        accessor: (row) => row.Documents.length,
        cell: (row) => formatAmount(row.Documents.length),
      },
      {
        id: 'saleRange',
        header: t('Дати продажів'),
        width: 220,
        minWidth: 180,
        accessor: (row) => `${row.FirstSaleDocumentDate} ${row.LastSaleDocumentDate}`,
        cell: (row) =>
          formatHistoricalDateRange(row.FirstSaleDocumentDate, row.LastSaleDocumentDate),
      },
      {
        id: 'cost',
        header: t('Source cost EUR'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (row) => row.TotalSourceCostEur,
        cell: (row) => formatMoney(row.TotalSourceCostEur),
      },
    ],
    [t],
  )
}

function useHistoricalSourceDocumentColumns(): DataTableColumn<HistoricalSourceMovement>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<HistoricalSourceMovement>[]>(
    () => [
      {
        id: 'allocation',
        header: 'Allocation ID',
        width: 110,
        minWidth: 96,
        accessor: (row) => row.AllocationId,
        cell: (row) => String(row.AllocationId),
      },
      {
        id: 'saleNumber',
        header: t('Продаж 1С'),
        width: 160,
        minWidth: 135,
        accessor: (row) => row.SourceSaleNumber || row.SourceOrderNumber,
        cell: (row) => (
          <TableChip tone="document" value={displayValue(row.SourceSaleNumber || row.SourceOrderNumber)} />
        ),
      },
      {
        id: 'saleDate',
        header: t('Дата продажу'),
        width: 150,
        minWidth: 130,
        accessor: (row) => row.SaleDocumentDate,
        cell: (row) => formatDateTime(row.SaleDocumentDate),
      },
      {
        id: 'orderNumber',
        header: t('Замовлення 1С'),
        width: 160,
        minWidth: 135,
        accessor: (row) => row.SourceOrderNumber,
        cell: (row) => <TableChip tone="document" value={displayValue(row.SourceOrderNumber)} />,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        width: 220,
        minWidth: 170,
        accessor: (row) => row.ClientName,
        cell: (row) => displayValue(row.ClientName),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'amount',
        header: t('Сума EUR'),
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.SourceAmountEur,
        cell: (row) => formatMoney(row.SourceAmountEur),
      },
      {
        id: 'vat',
        header: t('ПДВ EUR'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.SourceVatEur,
        cell: (row) => formatMoney(row.SourceVatEur),
      },
      {
        id: 'cost',
        header: t('Cost EUR'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.SourceCostEur,
        cell: (row) => formatMoney(row.SourceCostEur),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 170,
        minWidth: 140,
        accessor: (row) => row.Responsible,
        cell: (row) => displayValue(row.Responsible),
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 240,
        minWidth: 180,
        accessor: (row) => row.Comment,
        cell: (row) => displayValue(row.Comment),
      },
    ],
    [t],
  )
}

export function ProductIncomeMovementPanel({
  active,
  canExport,
  exportPath,
  product,
  requestPath,
}: {
  active: boolean
  canExport: boolean
  exportPath: string
  product: MovementHistoryProduct
  requestPath: string
}) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim() || ''
  const [dateState, dispatchDateState] = useReducer(
    movementDateReducer,
    undefined,
    createMovementDateState,
  )
  const { dateFrom, dateTo } = dateState
  const [rowsState, dispatchRowsState] = useReducer(
    movementRowsReducer<ProductIncomeMovement>,
    undefined,
    createMovementRowsState<ProductIncomeMovement>,
  )
  const { error, isLoading, rows } = rowsState
  const [exportModalState, dispatchExportModalState] = useReducer(
    productMovementExportModalReducer,
    undefined,
    createProductMovementExportModalState,
  )
  const { documentState: exportDocumentState, exportingKey } = exportModalState
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const exportRequestRef = useRef(0)
  const columns = useProductIncomeMovementColumns()
  const treeRows = useMemo(() => buildProductIncomeMovementTree(rows), [rows])
  const hasDoubleStockSource = useMemo(() => hasCrossSourceStockCollision(rows), [rows])
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid
    ? null
    : t('У товару немає NetUid для завантаження приходу')
  const activeError = filterError || missingNetUidError || error
  const exportKey = `${active}|${productNetUid}|${dateFrom}|${dateTo}`
  const exportDocument = exportDocumentState?.key === exportKey ? exportDocumentState.document : null
  const isExporting = exportingKey === exportKey

  useEffect(() => {
    exportRequestRef.current += 1
    dispatchExportModalState({ type: 'close-document' })
  }, [active, dateFrom, dateTo, productNetUid])

  useEffect(() => {
    if (!active || filterError || !productNetUid) {
      return
    }

    let cancelled = false

    async function loadRows() {
      dispatchRowsState({ type: 'load-started' })

      try {
        const nextRows = await getProductIncomeMovements(
          {
            from: dateFrom,
            productNetId: productNetUid,
            to: dateTo,
          },
          requestPath,
        )

        if (!cancelled) {
          dispatchRowsState({ ...nextRows, type: 'load-succeeded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchRowsState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити прихід товару'),
            type: 'load-failed',
          })
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
    }
  }, [active, dateFrom, dateTo, filterError, productNetUid, reloadKey, requestPath, t])

  async function exportMovements() {
    if (!canExport || !productNetUid || filterError || isExporting) {
      return
    }

    const requestId = exportRequestRef.current + 1
    exportRequestRef.current = requestId
    const requestKey = exportKey
    dispatchExportModalState({ key: requestKey, type: 'export-started' })
    dispatchRowsState({ type: 'clear-error' })

    try {
      const nextDocument = await exportProductIncomeMovementsDocument(
        {
          from: dateFrom,
          productNetId: productNetUid,
          to: dateTo,
        },
        exportPath,
      )

      if (exportRequestRef.current === requestId) {
        dispatchExportModalState({
          document: nextDocument,
          key: requestKey,
          type: 'export-succeeded',
        })
      }
    } catch (exportError) {
      if (exportRequestRef.current === requestId) {
        dispatchRowsState({
          error:
            exportError instanceof Error
              ? exportError.message
              : t('Не вдалося сформувати документ приходу'),
          type: 'set-error',
        })
      }
    } finally {
      if (exportRequestRef.current === requestId) {
        dispatchExportModalState({ type: 'export-finished' })
      }
    }
  }

  return (
    <Stack className="product-movement-history-panel" gap={0}>
      <div className="app-filter-bar product-movement-history-filter-bar">
        <MovementDateToolbar
          canExport={canExport}
          dateFrom={dateFrom}
          dateTo={dateTo}
          exportDisabled={!productNetUid || Boolean(filterError)}
          exportLoading={isExporting}
          isLoading={isLoading}
          onDateChange={({ from, to }) => dispatchDateState({ type: 'set-date-range', from, to })}
          onExport={() => void exportMovements()}
          onRefresh={() => reload()}
        />
      </div>
      <Stack className="product-movement-history-panel__body" gap={8}>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {activeError}
          </Alert>
        ) : null}
        {!activeError && hasDoubleStockSource ? (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {t(
              'Знайдено дві активні складські гілки одного приходу з AMG і Fenix. Записи показано окремо, оскільки обидва впливають на залишок.',
            )}
          </Alert>
        ) : null}
        {!activeError && (
          <>
            <PhysicalCoverageNotice coverage={rowsState.physicalCoverage} />
            <PhysicalQuantityExceptionNotice exceptions={rowsState.physicalExceptions} />
          </>
        )}
        <DataTable
          columns={columns}
          data={activeError ? [] : treeRows}
          defaultLayout={INCOME_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Прихід товару не знайдено')}
          getRowCanExpand={(row) => row.Branches.length > 1}
          getRowId={(row) => row.TreeKey}
          isLoading={isLoading}
          layoutVersion="product-income-movement-history-shared-3"
          loadingText={t('Завантаження приходу товару')}
          maxHeight="calc(100vh - 320px)"
          minWidth={1780}
          renderExpandedRow={(row) => (
            <ProductIncomeMovementBranches columns={columns} row={row} />
          )}
          tableId="product-income-movement-history"
        />
        <ProductDocumentDownloadModal
          document={exportDocument}
          title={t('Документ приходу товару')}
          onClose={() => dispatchExportModalState({ type: 'close-document' })}
        />
      </Stack>
    </Stack>
  )
}

function ProductIncomeMovementBranches({
  columns,
  row,
}: {
  columns: DataTableColumn<ProductIncomeMovement>[]
  row: ProductIncomeMovementTreeRow<ProductIncomeMovement>
}) {
  const { t } = useI18n()

  return (
    <Stack className="product-income-movement-branches" gap="xs">
      <Group gap="xs" justify="space-between">
        <Text className="app-section-title" fw={600}>
          {t('Пов’язані записи приходу')}
        </Text>
        <Text className="product-income-movement-branches__count">
          {t('Гілок')}: {row.Branches.length}
        </Text>
      </Group>
      <DataTable
        columns={columns}
        data={row.Branches}
        defaultLayout={INCOME_TABLE_DEFAULT_LAYOUT}
        enablePinning={false}
        getRowId={(branch, index) =>
          [
            row.TreeKey,
            branch.ImportedForAmg === true
              ? 'amg'
              : branch.ImportedForAmg === false
                ? 'fenix'
                : 'unknown',
            branch.SourceDocumentType ?? 'unknown',
            branch.SourceDocumentId?.trim() || branch.Id || branch.NetUid || index,
          ].join(':')
        }
        layoutVersion="product-income-movement-branches-1"
        maxHeight={320}
        minWidth={1740}
        showLayoutControls={false}
        tableId="product-income-movement-branches"
      />
    </Stack>
  )
}

export function ProductOutcomeMovementPanel({
  active,
  canExport,
  exportPath,
  product,
  requestPath,
}: {
  active: boolean
  canExport: boolean
  exportPath: string
  product: MovementHistoryProduct
  requestPath: string
}) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim() || ''
  const [dateState, dispatchDateState] = useReducer(
    movementDateReducer,
    undefined,
    createMovementDateState,
  )
  const { dateFrom, dateTo } = dateState
  const [rowsState, dispatchRowsState] = useReducer(
    movementRowsReducer<ProductOutcomeMovement>,
    undefined,
    createMovementRowsState<ProductOutcomeMovement>,
  )
  const { error, isLoading, rows } = rowsState
  const [exportModalState, dispatchExportModalState] = useReducer(
    productMovementExportModalReducer,
    undefined,
    createProductMovementExportModalState,
  )
  const { documentState: exportDocumentState, exportingKey } = exportModalState
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const exportRequestRef = useRef(0)
  const columns = useProductOutcomeMovementColumns()
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid
    ? null
    : t('У товару немає NetUid для завантаження виходу')
  const activeError = filterError || missingNetUidError || error
  const exportKey = `${active}|${productNetUid}|${dateFrom}|${dateTo}`
  const exportDocument = exportDocumentState?.key === exportKey ? exportDocumentState.document : null
  const isExporting = exportingKey === exportKey

  useEffect(() => {
    exportRequestRef.current += 1
    dispatchExportModalState({ type: 'close-document' })
  }, [active, dateFrom, dateTo, productNetUid])

  useEffect(() => {
    if (!active || filterError || !productNetUid) {
      return
    }

    let cancelled = false

    async function loadRows() {
      dispatchRowsState({ type: 'load-started' })

      try {
        const nextRows = await getProductOutcomeMovements(
          {
            from: dateFrom,
            productNetId: productNetUid,
            to: dateTo,
          },
          requestPath,
        )

        if (!cancelled) {
          dispatchRowsState({ ...nextRows, type: 'load-succeeded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchRowsState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити вихід товару'),
            type: 'load-failed',
          })
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
    }
  }, [active, dateFrom, dateTo, filterError, productNetUid, reloadKey, requestPath, t])

  async function exportMovements() {
    if (!canExport || !productNetUid || filterError || isExporting) {
      return
    }

    const requestId = exportRequestRef.current + 1
    exportRequestRef.current = requestId
    const requestKey = exportKey
    dispatchExportModalState({ key: requestKey, type: 'export-started' })
    dispatchRowsState({ type: 'clear-error' })

    try {
      const nextDocument = await exportProductOutcomeMovementsDocument(
        {
          from: dateFrom,
          productNetId: productNetUid,
          to: dateTo,
        },
        exportPath,
      )

      if (exportRequestRef.current === requestId) {
        dispatchExportModalState({
          document: nextDocument,
          key: requestKey,
          type: 'export-succeeded',
        })
      }
    } catch (exportError) {
      if (exportRequestRef.current === requestId) {
        dispatchRowsState({
          error:
            exportError instanceof Error
              ? exportError.message
              : t('Не вдалося сформувати документ виходу'),
          type: 'set-error',
        })
      }
    } finally {
      if (exportRequestRef.current === requestId) {
        dispatchExportModalState({ type: 'export-finished' })
      }
    }
  }

  return (
    <Stack className="product-movement-history-panel" gap={0}>
      <div className="app-filter-bar product-movement-history-filter-bar">
        <MovementDateToolbar
          canExport={canExport}
          dateFrom={dateFrom}
          dateTo={dateTo}
          exportDisabled={!productNetUid || Boolean(filterError)}
          exportLoading={isExporting}
          isLoading={isLoading}
          onDateChange={({ from, to }) => dispatchDateState({ type: 'set-date-range', from, to })}
          onExport={() => void exportMovements()}
          onRefresh={() => reload()}
        />
      </div>
      <Stack className="product-movement-history-panel__body" gap={8}>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {activeError}
          </Alert>
        ) : null}
        {!activeError && (
          <>
            <PhysicalCoverageNotice coverage={rowsState.physicalCoverage} />
            <PhysicalQuantityExceptionNotice exceptions={rowsState.physicalExceptions} />
          </>
        )}
        <DataTable
          columns={columns}
          data={activeError ? [] : rows}
          defaultLayout={OUTCOME_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Вихід товару не знайдено')}
          getRowId={(row, index) =>
            getProductMovementRowKey(
              row,
              `${row.DocumentTypeName || 'outcome'}-${row.DocumentNumber || 'number'}-${index}`,
            )
          }
          isLoading={isLoading}
          layoutVersion="product-outcome-movement-history-shared-1"
          loadingText={t('Завантаження виходу товару')}
          maxHeight="calc(100vh - 320px)"
          minWidth={1280}
          tableId="product-outcome-movement-history"
        />
        <ProductDocumentDownloadModal
          document={exportDocument}
          title={t('Документ виходу товару')}
          onClose={() => dispatchExportModalState({ type: 'close-document' })}
        />
      </Stack>
    </Stack>
  )
}

function useProductIncomeMovementColumns(): DataTableColumn<ProductIncomeMovement>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductIncomeMovement>[]>(
    () =>
      withProductSourceHistoryColumns(
        [
          {
            id: 'storageName',
            header: t('Склад'),
            width: 160,
            minWidth: 130,
            accessor: (row) => row.StorageName,
            cell: (row) => <TableChip tone="storage" value={displayValue(row.StorageName)} />,
          },
          {
            id: 'supplierName',
            header: t('Постачальник'),
            width: 220,
            minWidth: 170,
            accessor: (row) => row.SupplierName,
            cell: (row) => displayValue(row.SupplierName),
          },
          {
            id: 'organizationName',
            header: t('Організація'),
            width: 220,
            minWidth: 170,
            accessor: (row) => row.OrganizationName,
            cell: (row) => <TableChip tone="product" value={displayValue(row.OrganizationName)} />,
          },
          {
            id: 'incomeToStorageDate',
            header: t('Дата приходу на склад'),
            width: 150,
            minWidth: 130,
            accessor: (row) => row.IncomeToStorageDate,
            cell: (row) => formatProductIncomeMovementDateTime(row.IncomeToStorageDate),
          },
          {
            id: 'incomeToStorageNumber',
            header: t('№ документу приходу на склад'),
            width: 170,
            minWidth: 150,
            accessor: (row) => row.IncomeToStorageNumber,
            cell: (row) =>
              row.ImportedSourceMetadataResolved === false && !row.IncomeToStorageNumber ? (
                t('Дані AMG не визначені')
              ) : (
                <TableChip tone="document" value={displayValue(row.IncomeToStorageNumber)} />
              ),
          },
          {
            id: 'incomeInvoiceNumber',
            header: t('№ прихідного інвойсу'),
            width: 160,
            minWidth: 140,
            accessor: (row) => row.IncomeInvoiceNumber,
            cell: (row) => (
              <TableChip tone="document" value={displayValue(row.IncomeInvoiceNumber)} />
            ),
          },
          {
            id: 'incomeInvoiceDate',
            header: t('Дата прихідного інвойсу'),
            width: 160,
            minWidth: 140,
            accessor: (row) => row.IncomeInvoiceDate,
            cell: (row) => formatDateTime(row.IncomeInvoiceDate),
          },
          {
            id: 'customsDeclarationDate',
            header: t('Дата МД'),
            width: 140,
            minWidth: 120,
            accessor: (row) => row.CustomsDeclarationDate,
            cell: (row) => formatDateTime(row.CustomsDeclarationDate),
          },
          {
            id: 'currency',
            header: t('Валюта договору'),
            width: 110,
            minWidth: 96,
            accessor: (row) => row.Currency,
            cell: (row) => <TableChip tone="source" value={displayValue(row.Currency)} />,
          },
          {
            id: 'exchangeRate',
            header: t('Курс'),
            width: 100,
            minWidth: 90,
            align: 'right',
            accessor: (row) => row.ExchangeRate,
            cell: (row) =>
              row.ImportedSourceMetadataResolved === false
                ? displayValue(undefined)
                : formatProductMovementExchangeRate(row.ExchangeRate),
          },
          {
            id: 'unitPriceLocal',
            header: t('Ціна net в валюті договору'),
            width: 150,
            minWidth: 132,
            align: 'right',
            accessor: (row) => row.UnitPriceLocal,
            cell: (row) => formatMoney(row.UnitPriceLocal),
          },
          {
            id: 'netPrice',
            header: t('Ціна нетто за одиницю, EUR'),
            width: 190,
            minWidth: 170,
            align: 'right',
            accessor: (row) => row.NetPrice,
            cell: (row) => formatMoney(row.NetPrice),
          },
          {
            id: 'totalNetPrice',
            header: t('Сума нетто приходу, EUR'),
            width: 190,
            minWidth: 170,
            align: 'right',
            accessor: (row) => row.TotalNetPrice,
            cell: (row) => formatMoney(row.TotalNetPrice),
          },
          {
            id: 'grossPrice',
            header: t('Управлінська собівартість приходу, EUR'),
            width: 240,
            minWidth: 210,
            align: 'right',
            accessor: (row) => row.GrossPrice,
            cell: (row) => formatMoney(row.GrossPrice),
          },
          {
            id: 'accountingGrossPrice',
            header: t('Бухгалтерська собівартість приходу, EUR'),
            width: 250,
            minWidth: 220,
            align: 'right',
            accessor: (row) => row.AccountingGrossPrice,
            cell: (row) => formatMoney(row.AccountingGrossPrice),
          },
          {
            id: 'managementEurUnitPrice',
            header: t('УО EUR за од.'),
            width: 120,
            minWidth: 104,
            align: 'right',
            accessor: (row) => row.ManagementEurUnitPrice,
            cell: (row) => formatProductMovementUnitPrice(row.ManagementEurUnitPrice),
          },
          {
            id: 'accountingEurUnitPrice',
            header: t('БО EUR за од.'),
            width: 120,
            minWidth: 104,
            align: 'right',
            accessor: (row) => row.AccountingEurUnitPrice,
            cell: (row) => formatProductMovementUnitPrice(row.AccountingEurUnitPrice),
          },
          {
            id: 'weight',
            header: t('Вага'),
            width: 100,
            minWidth: 90,
            align: 'right',
            accessor: (row) => row.Weight,
            cell: (row) => formatAmount(row.Weight),
          },
          {
            id: 'incomeQty',
            header: t('Кількість у приході'),
            width: 130,
            minWidth: 112,
            align: 'right',
            accessor: (row) => row.IncomeQty,
            cell: (row) => <PhysicalQuantityCell row={row} value={row.IncomeQty} />,
          },
          {
            id: 'remainingQty',
            header: t('Залишок'),
            width: 110,
            minWidth: 96,
            align: 'right',
            accessor: (row) => row.RemainingQty,
            cell: (row) => formatAmount(row.RemainingQty),
          },
          {
            id: 'fromInvoiceNumber',
            header: t('З інвойсу №'),
            width: 130,
            minWidth: 112,
            accessor: (row) => row.FromInvoiceNumber,
            cell: (row) => <TableChip tone="document" value={displayValue(row.FromInvoiceNumber)} />,
          },
          {
            id: 'fromInvoiceDate',
            header: t('З інвойсу дата'),
            width: 140,
            minWidth: 120,
            accessor: (row) => row.FromInvoiceDate,
            cell: (row) => formatDateTime(row.FromInvoiceDate),
          },
          {
            id: 'returnPrice',
            header: t('Ціна повернення'),
            width: 120,
            minWidth: 104,
            align: 'right',
            accessor: (row) => row.ReturnPrice,
            cell: (row) => formatMoney(row.ReturnPrice),
          },
          {
            id: 'priceDifference',
            header: t('Різниця'),
            width: 110,
            minWidth: 96,
            align: 'right',
            accessor: (row) => row.PriceDifference,
            cell: (row) => formatMoney(row.PriceDifference),
          },
        ],
        t,
      ),
    [t],
  )
}

function useProductOutcomeMovementColumns(): DataTableColumn<ProductOutcomeMovement>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductOutcomeMovement>[]>(
    () =>
      withMovementDocumentStateColumns(
        withProductSourceHistoryColumns(
          [
            {
              id: 'fromDate',
              header: t('Дата'),
              width: 150,
              minWidth: 130,
              accessor: (row) => row.FromDate,
              cell: (row) => (
                <EditedMovementText
                  isEdited={row.HasUpdateDataCarrier}
                  value={formatDateTime(row.FromDate)}
                />
              ),
            },
            {
              id: 'documentTypeName',
              header: t('Тип документа'),
              width: 220,
              minWidth: 170,
              accessor: (row) => row.DocumentTypeName,
              cell: (row) => (
                <EditedMovementText
                  isEdited={row.HasUpdateDataCarrier}
                  value={row.DocumentTypeName}
                />
              ),
            },
            {
              id: 'storageName',
              header: t('Склад'),
              width: 200,
              minWidth: 160,
              accessor: (row) => row.StorageName,
              cell: (row) => <TableChip tone="storage" value={displayValue(row.StorageName)} />,
            },
            {
              id: 'organizationName',
              header: t('Організація'),
              width: 220,
              minWidth: 170,
              accessor: (row) => row.OrganizationName,
              cell: (row) => (
                <TableChip tone="product" value={displayValue(row.OrganizationName)} />
              ),
            },
            {
              id: 'documentNumber',
              header: t('Сервісний номер'),
              width: 170,
              minWidth: 150,
              accessor: (row) => row.DocumentNumber,
              cell: (row) => (
                <TableChip
                  tone={row.HasUpdateDataCarrier ? 'warning' : 'document'}
                  value={displayValue(row.DocumentNumber)}
                />
              ),
            },
            {
              id: 'clientName',
              header: t('Клієнт'),
              width: 220,
              minWidth: 170,
              accessor: (row) => row.ClientName,
              cell: (row) => displayValue(row.ClientName),
            },
            {
              id: 'responsibleName',
              header: t('Відповідальний'),
              width: 170,
              minWidth: 140,
              accessor: (row) => row.ResponsibleName,
              cell: (row) => displayValue(row.ResponsibleName),
            },
            {
              id: 'price',
              header: t('Ціна виходу'),
              width: 130,
              minWidth: 112,
              align: 'right',
              accessor: (row) => row.Price,
              cell: (row) => formatMoney(row.Price),
            },
            {
              id: 'qty',
              header: t('Кількість'),
              width: 110,
              minWidth: 96,
              align: 'right',
              accessor: (row) => row.Qty,
              cell: (row) => <PhysicalQuantityCell row={row} value={row.Qty} />,
            },
          ],
          t,
        ),
        t,
      ),
    [t],
  )
}
