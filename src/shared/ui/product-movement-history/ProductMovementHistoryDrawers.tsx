import './product-movement-history-drawers.css'
import { Alert, Button, Card, Group, Select, Stack, Tabs, Text } from '@mantine/core'
import {
  Archive,
  ArrowDownToLine,
  ArrowRightLeft,
  ArrowUpFromLine,
  CircleAlert,
  Download,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useI18n } from '../../i18n/useI18n'
import { AppDrawer } from '../AppDrawer'
import { DataTable } from '../data-table/DataTable'
import type { DataTableColumn } from '../data-table/types'
import { TableChip } from '../TableChip'
import { ToolbarDateRangeFilter } from '../ToolbarDateRangeFilter'
import { withMovementDocumentStateColumns } from './movementDocumentState'
import { MovementDocumentTypeFilter } from './MovementDocumentTypeFilter'
import { PhysicalCoverageNotice } from './PhysicalCoverageNotice'
import {
  PhysicalQuantityCell,
  PhysicalQuantityExceptionNotice,
} from './PhysicalQuantityExceptionNotice'
import {
  createMovementRowsState,
  createProductMovementExportModalState,
  createProductMovementFilterState,
  displayValue,
  exportProductMovementsDocument,
  formatDateTime,
  formatMoney,
  getDateRangeError,
  getIncomeProjectionLabel,
  getIncomeSourceLabel,
  getProductMovements,
  getProductTitle,
  MOVEMENT_TABLE_DEFAULT_LAYOUT,
  type MovementHistoryProduct,
  movementItemTypeOptions,
  movementRowsReducer,
  movementTypeOptions,
  type ProductMovement,
  productMovementExportModalReducer,
  productMovementFilterReducer,
  type ProductMovementHistoryTab,
} from './productMovementHistoryHelpers'
import {
  legacyMovementRequestPaths,
  type ProductMovementHistoryRequestPaths,
} from './productMovementHistoryRequestPaths'
import { EditedMovementText, ProductDocumentDownloadModal } from './ProductMovementSharedUi'
import { getProductMovementRowKey, withProductSourceHistoryColumns } from './productSourceHistory'

export type { MovementHistoryProduct, ProductMovementHistoryTab }

const LazyProductIncomeMovementPanel = lazy(() =>
  import('./ProductMovementSecondaryPanels').then((module) => ({
    default: module.ProductIncomeMovementPanel,
  })),
)

const LazyProductOutcomeMovementPanel = lazy(() =>
  import('./ProductMovementSecondaryPanels').then((module) => ({
    default: module.ProductOutcomeMovementPanel,
  })),
)

const LazyHistoricalSourceMovementPanel = lazy(() =>
  import('./ProductMovementSecondaryPanels').then((module) => ({
    default: module.HistoricalSourceMovementPanel,
  })),
)

const LazyInformationalMovementPanel = lazy(() =>
  import('./ProductMovementSecondaryPanels').then((module) => ({
    default: module.InformationalMovementPanel,
  })),
)

const LazyProductStorageLocationHistoryDrawerContent = lazy(
  () => import('./ProductStorageLocationHistoryDrawer'),
)

export function ProductMovementHistoryDrawer({
  canExport = false,
  initialTab = 'movement',
  opened,
  product,
  requestPaths = legacyMovementRequestPaths,
  onClose,
}: {
  canExport?: boolean
  initialTab?: ProductMovementHistoryTab
  opened: boolean
  product: MovementHistoryProduct | null
  requestPaths?: ProductMovementHistoryRequestPaths
  onClose: () => void
}) {
  if (!opened || !product) {
    return null
  }

  const productNetUid = product.NetUid?.trim() || ''
  const productKey =
    productNetUid || product.VendorCode || product.Name || product.NameUA || 'closed'

  return (
    <ProductMovementHistoryDrawerContent
      key={`${productKey}-${initialTab}`}
      canExport={canExport}
      initialTab={initialTab}
      opened={opened}
      product={product}
      requestPaths={requestPaths}
      onClose={onClose}
    />
  )
}

function ProductMovementHistoryDrawerContent({
  canExport,
  initialTab,
  opened,
  product,
  requestPaths,
  onClose,
}: {
  canExport: boolean
  initialTab: ProductMovementHistoryTab
  opened: boolean
  product: MovementHistoryProduct | null
  requestPaths: ProductMovementHistoryRequestPaths
  onClose: () => void
}) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<ProductMovementHistoryTab>(initialTab)
  const title = product ? `${t('Рух товару')}: ${getProductTitle(product)}` : t('Рух товару')

  return (
    <AppDrawer
      className="app-compact-form"
      opened={opened && Boolean(product)}
      position="right"
      size="min(1280px, 98vw)"
      title={title}
      onClose={onClose}
    >
      {product ? (
        <Card
          className="app-data-card product-movement-history-shell"
          withBorder
          radius="md"
          padding={0}
        >
          <Tabs
            className="product-movement-history-tabs-root"
            keepMounted={false}
            value={activeTab}
            onChange={(value) => setActiveTab((value as ProductMovementHistoryTab) || 'movement')}
          >
            <Tabs.List className="pill-tabs product-movement-history-tabs">
              <Tabs.Tab leftSection={<ArrowRightLeft size={16} />} value="movement">
                {t('Рух')}
              </Tabs.Tab>
              <Tabs.Tab leftSection={<ArrowDownToLine size={16} />} value="income">
                {t('Прихід')}
              </Tabs.Tab>
              <Tabs.Tab leftSection={<ArrowUpFromLine size={16} />} value="outcome">
                {t('Вихід')}
              </Tabs.Tab>
              <Tabs.Tab leftSection={<Archive size={15} />} value="historical-source">
                {t('Архівні партії 1С')}
              </Tabs.Tab>
              <Tabs.Tab leftSection={<TriangleAlert size={15} />} value="informational">
                {t('Контроль даних')}
              </Tabs.Tab>
            </Tabs.List>

            <Tabs.Panel value="movement" pt={0}>
              <ProductMovementPanel
                active={opened && activeTab === 'movement'}
                canExport={canExport}
                product={product}
                requestPath={requestPaths.movement}
                exportPath={requestPaths.movementExport}
              />
            </Tabs.Panel>
            <Tabs.Panel value="income" pt={0}>
              <Suspense fallback={null}>
                <LazyProductIncomeMovementPanel
                  active={opened && activeTab === 'income'}
                  canExport={canExport}
                  product={product}
                  requestPath={requestPaths.income}
                  exportPath={requestPaths.incomeExport}
                />
              </Suspense>
            </Tabs.Panel>
            <Tabs.Panel value="outcome" pt={0}>
              <Suspense fallback={null}>
                <LazyProductOutcomeMovementPanel
                  active={opened && activeTab === 'outcome'}
                  canExport={canExport}
                  product={product}
                  requestPath={requestPaths.outcome}
                  exportPath={requestPaths.outcomeExport}
                />
              </Suspense>
            </Tabs.Panel>
            <Tabs.Panel value="historical-source" pt={0}>
              <Suspense fallback={null}>
                <LazyHistoricalSourceMovementPanel
                  active={opened && activeTab === 'historical-source'}
                  product={product}
                  requestPath={requestPaths.historicalSource}
                />
              </Suspense>
            </Tabs.Panel>
            <Tabs.Panel value="informational" pt={0}>
              <Suspense fallback={null}>
                <LazyInformationalMovementPanel
                  active={opened && activeTab === 'informational'}
                  product={product}
                  requestPath={requestPaths.informational}
                />
              </Suspense>
            </Tabs.Panel>
          </Tabs>
        </Card>
      ) : null}
    </AppDrawer>
  )
}

export function ProductStorageLocationHistoryDrawer({
  opened,
  product,
  requestPath = '/products/placements/history/all/filtered',
  onClose,
}: {
  opened: boolean
  product: MovementHistoryProduct | null
  requestPath?: string
  onClose: () => void
}) {
  if (!opened) {
    return null
  }

  const productNetUid = product?.NetUid?.trim() || ''

  return (
    <Suspense fallback={null}>
      <LazyProductStorageLocationHistoryDrawerContent
        key={productNetUid || 'closed'}
        opened={opened}
        product={product}
        requestPath={requestPath}
        onClose={onClose}
      />
    </Suspense>
  )
}

function ProductMovementPanel({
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
  const [filterState, dispatchFilterState] = useReducer(
    productMovementFilterReducer,
    undefined,
    createProductMovementFilterState,
  )
  const { dateFrom, dateTo, movementType, selectedTypes } = filterState
  const [rowsState, dispatchRowsState] = useReducer(
    movementRowsReducer<ProductMovement>,
    undefined,
    createMovementRowsState<ProductMovement>,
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
  const columns = useProductMovementColumns()
  const translatedMovementTypeOptions = useMemo(
    () => movementTypeOptions.map((option) => ({ ...option, label: t(option.label) })),
    [t],
  )
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid
    ? null
    : t('У товару немає NetUid для завантаження руху товару')
  const typesError = selectedTypes.length === 0 ? t('Оберіть хоча б один тип руху') : null
  const activeError = filterError || missingNetUidError || typesError || error
  const exportKey = `${active}|${productNetUid}|${dateFrom}|${dateTo}|${movementType}|${selectedTypes.join(',')}`
  const exportDocument = exportDocumentState?.key === exportKey ? exportDocumentState.document : null
  const isExporting = exportingKey === exportKey

  useEffect(() => {
    exportRequestRef.current += 1
    dispatchExportModalState({ type: 'close-document' })
  }, [active, dateFrom, dateTo, movementType, productNetUid, selectedTypes])

  useEffect(() => {
    if (!active || filterError || typesError || !productNetUid) {
      return
    }

    let cancelled = false

    async function loadRows() {
      dispatchRowsState({ type: 'load-started' })

      try {
        const nextRows = await getProductMovements(
          {
            from: dateFrom,
            movementType: Number(movementType),
            productNetId: productNetUid,
            to: dateTo,
            types: selectedTypes,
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
                : t('Не вдалося завантажити рух товару'),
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
    movementType,
    productNetUid,
    reloadKey,
    requestPath,
    selectedTypes,
    t,
    typesError,
  ])

  async function exportMovements() {
    if (!canExport || !productNetUid || filterError || typesError || isExporting) {
      return
    }

    const requestId = exportRequestRef.current + 1
    exportRequestRef.current = requestId
    const requestKey = exportKey
    dispatchExportModalState({ key: requestKey, type: 'export-started' })
    dispatchRowsState({ type: 'clear-error' })

    try {
      const nextDocument = await exportProductMovementsDocument(
        {
          from: dateFrom,
          movementType: Number(movementType),
          productNetId: productNetUid,
          to: dateTo,
          types: selectedTypes,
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
              : t('Не вдалося сформувати документ руху товару'),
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
      <div className="app-filter-bar product-movement-history-filter-bar product-movement-history-filter-bar--extended">
        <Group align="end" gap={8} wrap="wrap" className="product-movement-history-filter-row">
          <ToolbarDateRangeFilter
            from={dateFrom}
            to={dateTo}
            fromLabel={t('З')}
            toLabel={t('По')}
            min="1900-01-01"
            max="9999-12-30"
            required
            onChange={({ from, to }) =>
              dispatchFilterState({ type: 'set-date-range', from, to })
            }
          />
          <Select
            label={t('Тип руху')}
            data={translatedMovementTypeOptions}
            value={movementType}
            w={220}
            onChange={(value) =>
              dispatchFilterState({ type: 'set-movement-type', value: value || '0' })
            }
          />
          <MovementDocumentTypeFilter
            options={movementItemTypeOptions}
            value={selectedTypes}
            onChange={(value) => dispatchFilterState({ type: 'set-selected-types', value })}
          />
          <div className="app-filter-actions">
            <Button
              color="brand"
              variant="filled"
              size="sm"
              className="app-filter-primary-action"
              disabled={Boolean(filterError) || Boolean(typesError)}
              leftSection={<RefreshCw size={18} />}
              loading={isLoading}
              onClick={() => reload()}
            >
              {t('Оновити')}
            </Button>
            {canExport ? (
              <Button
                color="brand"
                variant="filled"
                size="sm"
                className="app-filter-primary-action"
                disabled={!productNetUid || Boolean(filterError) || Boolean(typesError)}
                leftSection={<Download size={18} />}
                loading={isExporting}
                onClick={() => void exportMovements()}
              >
                {t('Друк')}
              </Button>
            ) : null}
          </div>
        </Group>
      </div>
      <Stack className="product-movement-history-panel__body" gap={8}>
        {activeError ? (
          <Alert
            color={filterError || missingNetUidError || typesError ? 'yellow' : 'red'}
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
          defaultLayout={MOVEMENT_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Рух товару не знайдено')}
          getRowId={(row, index) =>
            getProductMovementRowKey(
              row,
              `${row.DocumentType || 'document'}-${row.DocumentNumber || 'number'}-${index}`,
            )
          }
          isLoading={isLoading}
          layoutVersion="product-movement-history-shared-1"
          loadingText={t('Завантаження руху товару')}
          maxHeight="calc(100vh - 390px)"
          minWidth={1640}
          tableId="product-movement-history"
        />
        <ProductDocumentDownloadModal
          document={exportDocument}
          title={t('Документ руху товару')}
          onClose={() => dispatchExportModalState({ type: 'close-document' })}
        />
      </Stack>
    </Stack>
  )
}

function useProductMovementColumns(): DataTableColumn<ProductMovement>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductMovement>[]>(
    () =>
      withMovementDocumentStateColumns(
        withProductSourceHistoryColumns(
          [
            {
              id: 'incomeDocumentNumber',
              header: t('Номер прихідної накладної'),
              width: 150,
              minWidth: 130,
              accessor: (row) => row.IncomeDocumentNumber,
              cell: (row) => (
                <TableChip tone="document" value={displayValue(row.IncomeDocumentNumber)} />
              ),
            },
            {
              id: 'incomeDocumentDate',
              header: t('Дата прихідної накладної'),
              width: 150,
              minWidth: 130,
              accessor: (row) => row.IncomeDocumentFromDate,
              cell: (row) => formatDateTime(row.IncomeDocumentFromDate),
            },
            {
              id: 'documentType',
              header: t('Документ'),
              width: 220,
              minWidth: 170,
              accessor: (row) => row.DocumentType || row.MovementType,
              cell: (row) => (
                <EditedMovementText
                  isEdited={row.IsEdited}
                  value={row.DocumentType || row.MovementType}
                />
              ),
            },
            {
              id: 'documentNumber',
              header: t('Номер'),
              width: 140,
              minWidth: 112,
              accessor: (row) => row.DocumentNumber,
              cell: (row) => (
                <TableChip
                  tone={row.IsEdited ? 'warning' : 'document'}
                  value={displayValue(row.DocumentNumber)}
                />
              ),
            },
            {
              id: 'documentDate',
              header: t('Дата'),
              width: 140,
              minWidth: 120,
              accessor: (row) => row.DocumentFromDate || row.FromDate || row.Created,
              cell: (row) => formatDateTime(row.DocumentFromDate || row.FromDate || row.Created),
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
              id: 'storageName',
              header: t('Склад'),
              width: 180,
              minWidth: 140,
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
              id: 'sourceProjection',
              header: t('Джерело / запис'),
              width: 150,
              minWidth: 132,
              accessor: (row) => `${getIncomeSourceLabel(row, t)} ${getIncomeProjectionLabel(row, t)}`,
              cell: (row) => (
                <Stack gap={0}>
                  <Text size="sm">{getIncomeSourceLabel(row, t)}</Text>
                  <Text c="dimmed" size="xs">
                    {getIncomeProjectionLabel(row, t)}
                  </Text>
                </Stack>
              ),
            },
            {
              id: 'responsible',
              header: t('Відповідальний'),
              width: 160,
              minWidth: 130,
              accessor: (row) => row.Responsible || row.UserName,
              cell: (row) => displayValue(row.Responsible || row.UserName),
            },
            {
              id: 'price',
              header: t('Собівартість'),
              width: 120,
              minWidth: 104,
              align: 'right',
              accessor: (row) => row.Price,
              cell: (row) => formatMoney(row.Price),
            },
            {
              id: 'accountingPrice',
              header: t('Облікова собівартість'),
              width: 140,
              minWidth: 120,
              align: 'right',
              accessor: (row) => row.AccountingPrice,
              cell: (row) => formatMoney(row.AccountingPrice),
            },
            {
              id: 'salePrice',
              header: t('Ціна продажу'),
              width: 120,
              minWidth: 104,
              align: 'right',
              accessor: (row) => row.SalePrice ?? undefined,
              cell: (row) => formatMoney(row.SalePrice ?? undefined),
            },
            {
              id: 'discount',
              header: t('Знижка'),
              width: 110,
              minWidth: 96,
              align: 'right',
              accessor: (row) => row.Discount,
              cell: (row) => formatMoney(row.Discount),
            },
            {
              id: 'incomeQty',
              header: t('Прихід'),
              width: 110,
              minWidth: 96,
              align: 'right',
              accessor: (row) => row.IncomeQty,
              cell: (row) => <PhysicalQuantityCell row={row} value={row.IncomeQty} />,
            },
            {
              id: 'outcomeQty',
              header: t('Розхід'),
              width: 110,
              minWidth: 96,
              align: 'right',
              accessor: (row) => row.OutcomeQty,
              cell: (row) => <PhysicalQuantityCell row={row} value={row.OutcomeQty} />,
            },
            {
              id: 'comment',
              header: t('Коментар'),
              width: 220,
              minWidth: 160,
              accessor: (row) => row.Comment,
              cell: (row) => displayValue(row.Comment),
            },
          ],
          t,
        ),
        t,
      ),
    [t],
  )
}
