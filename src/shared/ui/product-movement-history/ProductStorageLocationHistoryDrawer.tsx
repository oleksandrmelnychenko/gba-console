import './product-movement-history-drawers.css'
import { ActionIcon, Alert, Button, Group, Select, Stack, Tooltip } from '@mantine/core'
import { ChevronLeft, ChevronRight, CircleAlert, Minus, Plus, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useReducer } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { AppDateInput } from '../AppDateInput'
import { AppDrawer } from '../AppDrawer'
import { DataTable } from '../data-table/DataTable'
import type { DataTableColumn } from '../data-table/types'
import { TableChip } from '../TableChip'
import {
  createStorageLocationDrawerState,
  displayValue,
  formatDateTime,
  formatStorageLocationQty,
  formatStorageLocationType,
  getDateRangeError,
  getProductStorageLocationHistory,
  getProductTitle,
  type MovementHistoryProduct,
  pageSizeOptions,
  type ProductStorageLocationHistory,
  STORAGE_LOCATION_TABLE_DEFAULT_LAYOUT,
  storageLocationDrawerReducer,
} from './productMovementHistoryHelpers'

export function ProductStorageLocationHistoryDrawerContent({
  opened,
  product,
  requestPath,
  onClose,
}: {
  opened: boolean
  product: MovementHistoryProduct | null
  requestPath: string
  onClose: () => void
}) {
  const { t } = useI18n()
  const productNetUid = product?.NetUid?.trim() || ''
  const [drawerState, dispatchDrawerState] = useReducer(
    storageLocationDrawerReducer,
    undefined,
    createStorageLocationDrawerState,
  )
  const { dateFrom, dateTo, error, isLoading, loadedProductNetUid, page, pageSize, rows } =
    drawerState
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const columns = useStorageLocationHistoryColumns()
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid
    ? null
    : t('У товару немає NetUid для завантаження історії місця зберігання')
  const activeError = filterError || missingNetUidError || error
  const total = rows[0]?.TotalRowsQty
  const canMoveBack = page > 1
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : rows.length === pageSize
  const title = product
    ? `${t('Історія місця зберігання')}: ${getProductTitle(product)}`
    : t('Історія місця зберігання')
  const tableRows = loadedProductNetUid === productNetUid ? rows : []

  useEffect(() => {
    if (!opened || !productNetUid || filterError) {
      return
    }

    let cancelled = false
    const offset = (page - 1) * pageSize

    async function loadRows() {
      dispatchDrawerState({ type: 'load-started' })

      try {
        const nextRows = await getProductStorageLocationHistory(
          {
            from: dateFrom,
            limit: pageSize,
            offset,
            productNetId: productNetUid,
            to: dateTo,
          },
          requestPath,
        )

        if (!cancelled) {
          dispatchDrawerState({ productNetUid, rows: nextRows, type: 'load-succeeded' })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchDrawerState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити історію місця зберігання'),
            productNetUid,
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
    dateFrom,
    dateTo,
    filterError,
    opened,
    page,
    pageSize,
    productNetUid,
    reloadKey,
    requestPath,
    t,
  ])

  return (
    <AppDrawer
      className="app-compact-form"
      opened={opened && Boolean(product)}
      position="right"
      size="min(1180px, 98vw)"
      title={title}
      onClose={onClose}
    >
      <Stack gap={8}>
        <Group align="end" gap={8} wrap="wrap" className="product-movement-history-location-filters">
          <AppDateInput
            label={t('З')}
            type="date"
            value={dateFrom}
            w={150}
            onChange={(event) => {
              dispatchDrawerState({ type: 'set-date-from', value: event.currentTarget.value })
            }}
          />
          <AppDateInput
            label={t('По')}
            type="date"
            value={dateTo}
            w={150}
            onChange={(event) => {
              dispatchDrawerState({ type: 'set-date-to', value: event.currentTarget.value })
            }}
          />
          <Select
            label={t('Розмір сторінки')}
            data={pageSizeOptions}
            value={String(pageSize)}
            w={140}
            onChange={(value) => {
              dispatchDrawerState({ type: 'set-page-size', value: Number(value || 20) })
            }}
          />
          <Group gap="xs">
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
              disabled={!canMoveBack || isLoading || Boolean(filterError)}
              variant="light"
              onClick={() => dispatchDrawerState({ type: 'previous-page' })}
            >
              <ChevronLeft size={18} />
            </ActionIcon>
            <ActionIcon
              aria-label={t('Наступна сторінка')}
              color="gray"
              disabled={!canMoveForward || isLoading || Boolean(filterError)}
              variant="light"
              onClick={() => dispatchDrawerState({ type: 'next-page' })}
            >
              <ChevronRight size={18} />
            </ActionIcon>
          </Group>
        </Group>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {activeError}
          </Alert>
        ) : null}
        <DataTable
          columns={columns}
          data={activeError ? [] : tableRows}
          defaultLayout={STORAGE_LOCATION_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Історію місця зберігання не знайдено')}
          getRowId={(row, index) => String(row.NetUid || row.Id || `${row.Created || 'date'}-${index}`)}
          isLoading={isLoading}
          layoutVersion="product-storage-location-history-shared-1"
          loadingText={t('Завантаження історії')}
          maxHeight="calc(100vh - 260px)"
          minWidth={1120}
          tableId="product-storage-location-history"
        />
      </Stack>
    </AppDrawer>
  )
}

export default ProductStorageLocationHistoryDrawerContent

function useStorageLocationHistoryColumns(): DataTableColumn<ProductStorageLocationHistory>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductStorageLocationHistory>[]>(
    () => [
      {
        id: 'created',
        header: t('Дата'),
        width: 150,
        minWidth: 130,
        accessor: (row) => row.Created,
        cell: (row) => formatDateTime(row.Created),
      },
      {
        id: 'product',
        header: t('Товар'),
        width: 180,
        minWidth: 150,
        accessor: (row) => row.Product?.VendorCode || row.Product?.NameUA || row.Product?.Name,
        cell: (row) =>
          displayValue(row.Product?.VendorCode || row.Product?.NameUA || row.Product?.Name),
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.Storage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.Storage?.Name)} />,
      },
      {
        id: 'placement',
        header: t('Місце'),
        width: 150,
        minWidth: 120,
        accessor: (row) => row.Placement,
        cell: (row) => displayValue(row.Placement),
      },
      {
        id: 'additionType',
        header: t('Статус'),
        width: 110,
        minWidth: 96,
        align: 'center',
        accessor: (row) => row.AdditionType,
        cell: (row) => (
          <Tooltip label={row.AdditionType === 1 ? t('Списано з місця') : t('Додано на місце')}>
            <ActionIcon
              aria-label={row.AdditionType === 1 ? t('Списано з місця') : t('Додано на місце')}
              color={row.AdditionType === 1 ? 'red' : 'green'}
              size="sm"
              variant="light"
            >
              {row.AdditionType === 1 ? <Minus size={15} /> : <Plus size={15} />}
            </ActionIcon>
          </Tooltip>
        ),
      },
      {
        id: 'locationType',
        header: t('Місце зміни товару'),
        width: 240,
        minWidth: 180,
        accessor: (row) => formatStorageLocationType(row.StorageLocationType, t),
        cell: (row) => formatStorageLocationType(row.StorageLocationType, t),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatStorageLocationQty(row),
      },
      {
        id: 'user',
        header: t('Відповідальний'),
        width: 180,
        minWidth: 140,
        accessor: (row) => [row.User?.FirstName, row.User?.LastName].filter(Boolean).join(' '),
        cell: (row) =>
          displayValue([row.User?.FirstName, row.User?.LastName].filter(Boolean).join(' ')),
      },
    ],
    [t],
  )
}
