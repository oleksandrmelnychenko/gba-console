import {
  Alert,
  Button,
  Checkbox,
  Group,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Box as BoxIcon, CircleAlert, RefreshCw, Settings } from 'lucide-react'
import { lazy, Suspense, type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { SYNC_DATA_RANGE_START } from '../../../shared/date/dateTime'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { PdfIcon } from '../../../shared/ui/PdfIcon'
import { withInlineMovementDocumentState } from '../../../shared/ui/product-movement-history/movementDocumentState'
import { PhysicalCoverageNotice } from '../../../shared/ui/product-movement-history/PhysicalCoverageNotice'
import type { PhysicalCoverage } from '../../../shared/ui/product-movement-history/physicalCoverage'
import { PhysicalQuantityCell, PhysicalQuantityExceptionNotice } from '../../../shared/ui/product-movement-history/PhysicalQuantityExceptionNotice'
import type { PhysicalQuantityException } from '../../../shared/ui/product-movement-history/physicalQuantityExceptions'
import { formatProductMovementUnitPrice } from '../../../shared/ui/product-movement-history/productMovementFormatters'
import { getProductMovementRowKey, withProductSourceHistoryColumns } from '../../../shared/ui/product-movement-history/productSourceHistory'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  exportProductIncomeMovementsDocument,
  exportProductOutcomeMovementsDocument,
  getProductIncomeMovements,
  getProductLinks,
  getProductOutcomeMovements,
  removeProductAnalogue,
  removeProductComponent,
} from '../api/productsApi'
import { createProductSiblingCardColumn } from '../components/productSiblingCardColumn'
import { ProductSiblingScopeControl } from '../components/ProductSiblingCards'
import {
  PRODUCT_EDIT_PERMISSION,
  PRODUCT_MOVEMENT_EXPORT_PERMISSION,
} from '../permissions'
import {
  getProductSiblingRowKey,
  hasProductSiblingCards,
  type ProductSiblingScope,
} from '../productSiblings'
import type {
  Product,
  ProductIncomeMovement,
  ProductMovementExportDocument,
  ProductOutcomeMovement,
  ProductSiblingCard,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatExchangeRate,
  formatPrice,
  getProductCode,
  getRelatedProductRowColor,
} from '../utils'

const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

const inlineMovementLabels = {
  income: {
    empty: 'Приходів не знайдено',
    exportTitle: 'Документ приходу',
    loading: 'Завантаження приходів',
  },
  outcome: {
    empty: 'Розходів не знайдено',
    exportTitle: 'Документ розходу',
    loading: 'Завантаження розходів',
  },
} as const

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

type InlineMovementDirection = 'income' | 'outcome'
type IncomeScope = 'all' | 'remaining'

const incomeScopeOptions: { label: string; value: IncomeScope }[] = [
  { label: 'Всі', value: 'all' },
  { label: 'З залишками', value: 'remaining' },
]
type InlineMovementRow = ProductIncomeMovement | ProductOutcomeMovement
type InlineMovementState = {
  document: ProductMovementExportDocument | null
  error: string | null
  exportError: string | null
  isExporting: boolean
  isLoading: boolean
  rows: InlineMovementRow[]
}
type InlineMovementAction =
  | { type: 'export-clear' }
  | { type: 'export-error'; error: string }
  | { type: 'export-loading' }
  | { type: 'export-success'; document: ProductMovementExportDocument }
  | { type: 'error'; error: string }
  | { type: 'loading' }
  | { type: 'success'; rows: InlineMovementRow[] }
type RelatedProductRow = {
  isProductSet: boolean
  product: Partial<Product>
  quantity?: number | string
  source: unknown
}

export function ProductRelatedProductsTab({
  emptyLabel,
  onProductChanged,
  onSelectProduct,
  product,
  type,
  uploadButton,
}: {
  emptyLabel: string
  onProductChanged: (product: Product | null) => void
  onSelectProduct: (product: Partial<Product>) => void
  product: Product
  type: 'analogues' | 'components'
  uploadButton: ReactNode
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const productNetUid = product.NetUid?.trim() || ''
  const [removeIndirectAnalogues, setRemoveIndirectAnalogues] = useState(false)
  const [removingNetUid, setRemovingNetUid] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const rows = useMemo(
    () => (type === 'analogues' ? getAnalogueRows(product) : getComponentRows(product)),
    [product, type],
  )
  const canEditRelatedProducts = hasPermission(PRODUCT_EDIT_PERMISSION)

  async function removeRelatedProduct(row: RelatedProductRow) {
    return runActionOnce('removeRelatedProduct', async () => {
      const relatedNetUid = row.product.NetUid?.trim()

      if (!canEditRelatedProducts || !productNetUid || !relatedNetUid || removingNetUid) {
        return
      }

      const confirmed = window.confirm(t('Видалити повʼязаний товар?'))

      if (!confirmed) {
        return
      }

      setRemovingNetUid(relatedNetUid)
      setError(null)

      try {
        if (type === 'analogues') {
          await removeProductAnalogue({
            analogueNetId: relatedNetUid,
            baseProductNetId: productNetUid,
            removeIndirectAnalogues,
          })
        } else {
          await removeProductComponent({
            baseProductNetId: productNetUid,
            componentNetId: relatedNetUid,
            isProductSet: row.isProductSet,
          })
        }

        notifications.show({ color: 'green', message: t('Повʼязаний товар видалено') })
        onProductChanged(null)
      } catch (removeError) {
        setError(removeError instanceof Error ? removeError.message : t('Не вдалося видалити повʼязаний товар'))
      } finally {
        setRemovingNetUid(null)
      }
    })
  }

  const removeRelatedRef = useRef(removeRelatedProduct)
  useEffect(() => {
    removeRelatedRef.current = removeRelatedProduct
  })

  const relatedColumns = useMemo<DataTableColumn<RelatedProductRow>[]>(() => [
    {
      id: 'code',
      header: t('Код'),
      minWidth: 150,
      accessor: (row) => getProductCode(row.product),
      cell: (row) => (
        <Group gap={8} wrap="nowrap" align="center">
          {type === 'components' ? (
            row.isProductSet ? (
              <BoxIcon size={15} className="product_page_iconBox" />
            ) : (
              <Settings size={15} />
            )
          ) : null}
          <Text fw={650} size="sm" lineClamp={1} c={row.product.VendorCode?.trim() ? getRelatedProductRowColor(row.product) : 'dimmed'}>
            {getProductCode(row.product)}
          </Text>
        </Group>
      ),
    },
    {
      id: 'name',
      header: t('Назва'),
      minWidth: 220,
      accessor: (row) => row.product.NameUA || row.product.Name,
      cell: (row) => (
        <Text size="sm" lineClamp={2} c={getRelatedProductRowColor(row.product) ?? 'dimmed'}>
          {displayValue(row.product.NameUA || row.product.Name)}
        </Text>
      ),
    },
    {
      id: 'originalNumber',
      header: t('Оригінальний номер'),
      minWidth: 150,
      accessor: (row) => row.product.MainOriginalNumber,
      cell: (row) => (
        <Text size="sm" fw={600} c={getRelatedProductRowColor(row.product)}>
          {displayValue(row.product.MainOriginalNumber)}
        </Text>
      ),
    },
    {
      id: 'packing',
      header: t('Пакування'),
      width: 110,
      minWidth: 90,
      align: 'right',
      accessor: (row) => row.product.PackingStandard,
      cell: (row) => displayValue(row.product.PackingStandard),
    },
    {
      id: 'stockUk',
      header: t('Склад Укр.'),
      width: 110,
      minWidth: 90,
      align: 'right',
      accessor: (row) => getRelatedProductAvailableQty(row.product, type),
      cell: (row) => <span className="app-money">{formatAmount(getRelatedProductAvailableQty(row.product, type))}</span>,
    },
    ...(type === 'components'
      ? ([
          {
            id: 'quantity',
            header: t('Кількість'),
            width: 100,
            minWidth: 80,
            align: 'right',
            cell: (row) => displayValue(row.quantity),
          },
          {
            id: 'unit',
            header: t('Одиниця'),
            width: 110,
            minWidth: 90,
            cell: (row) => displayValue(row.product.MeasureUnit?.Name),
          },
        ] as DataTableColumn<RelatedProductRow>[])
      : []),
    {
      id: 'actions',
      header: '',
      width: 64,
      minWidth: 56,
      align: 'center',
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      cell: (row) => (
        <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
          <TableRowAction
            action="delete"
            label={t('Видалити')}
            loading={removingNetUid === row.product.NetUid}
            onClick={() => {
              void removeRelatedRef.current(row)
            }}
          />
        </PermissionGate>
      ),
    },
  ], [removingNetUid, t, type])

  return (
    <Stack className="product-inline-table-frame product-related-table-frame" gap={0}>
      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      {type === 'analogues' ? (
        <Group justify="space-between" gap="sm" wrap="wrap">
          <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
            <Checkbox
              checked={removeIndirectAnalogues}
              label={t('Видалити непрямі аналоги')}
              onChange={(event) => setRemoveIndirectAnalogues(event.currentTarget.checked)}
            />
          </PermissionGate>
          {uploadButton}
        </Group>
      ) : (
        <Group justify="flex-end">
          {uploadButton}
        </Group>
      )}

      <DataTable
        columns={relatedColumns}
        data={rows}
        emptyText={emptyLabel}
        getRowId={(row, index) => getRelatedProductKey(row.source) || String(index)}
        maxHeight="calc(100vh - 360px)"
        minWidth={type === 'components' ? 880 : 720}
        showDensityToggle={false}
        showLayoutControls
        showToolbar={false}
        tableId={`product-related-${type}`}
        onRowClick={(row) => {
          if (row.product.NetUid) {
            onSelectProduct(row.product)
          }
        }}
      />
    </Stack>
  )
}

export function ProductLinksTab({
  onSelectProduct,
  product,
}: {
  onSelectProduct: (product: Partial<Product>) => void
  product: Product
}) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim() || ''
  const [state, setState] = useState<{ error: string | null; netUid: string; rows: Product[] }>({
    error: null,
    netUid: '',
    rows: [],
  })

  useEffect(() => {
    if (!productNetUid) {
      return
    }

    const controller = new AbortController()
    getProductLinks(productNetUid, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) {
          setState({ error: null, netUid: productNetUid, rows })
        }
      })
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setState({
            error: (loadError instanceof Error && loadError.message) || t('Не вдалося завантажити звʼязки'),
            netUid: productNetUid,
            rows: [],
          })
        }
      })

    return () => controller.abort()
  }, [productNetUid, t])

  const isLoading = Boolean(productNetUid) && state.netUid !== productNetUid
  const rows = state.netUid === productNetUid ? state.rows : []
  const error = state.netUid === productNetUid ? state.error : null
  const linkColumns = useMemo<DataTableColumn<Product>[]>(() => [
    {
      id: 'code',
      header: t('Код'),
      minWidth: 150,
      accessor: (row) => getProductCode(row),
      cell: (row) => (
        <Text fw={650} size="sm" lineClamp={1} c={row.VendorCode?.trim() ? getRelatedProductRowColor(row) : 'dimmed'}>
          {getProductCode(row)}
        </Text>
      ),
    },
    {
      id: 'name',
      header: t('Назва'),
      minWidth: 220,
      accessor: (row) => row.NameUA || row.Name,
      cell: (row) => (
        <Text size="sm" lineClamp={2} c={getRelatedProductRowColor(row) ?? 'dimmed'}>
          {displayValue(row.NameUA || row.Name)}
        </Text>
      ),
    },
    {
      id: 'originalNumber',
      header: t('Оригінальний номер'),
      minWidth: 150,
      accessor: (row) => row.MainOriginalNumber,
      cell: (row) => (
        <Text size="sm" fw={600} c={getRelatedProductRowColor(row)}>
          {displayValue(row.MainOriginalNumber)}
        </Text>
      ),
    },
    {
      id: 'packing',
      header: t('Пакування'),
      width: 110,
      minWidth: 90,
      align: 'right',
      accessor: (row) => row.PackingStandard,
      cell: (row) => displayValue(row.PackingStandard),
    },
    {
      id: 'stockUk',
      header: t('Склад Укр.'),
      width: 110,
      minWidth: 90,
      align: 'right',
      accessor: (row) => toNumber(row.AvailableQtyUk),
      cell: (row) => <span className="app-money">{formatAmount(toNumber(row.AvailableQtyUk))}</span>,
    },
    {
      id: 'comment',
      header: t('Коментар'),
      minWidth: 180,
      accessor: (row) => row.LinkComment,
      cell: (row) => (
        <Text size="sm" lineClamp={2}>
          {displayValue(row.LinkComment?.trim() || null)}
        </Text>
      ),
    },
  ], [t])

  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
        {error}
      </Alert>
    )
  }

  return (
    <Stack className="product-inline-table-frame product-related-table-frame" gap={0}>
      <DataTable
        columns={linkColumns}
        data={rows}
        emptyText={t('Звʼязків не знайдено')}
        getRowId={(row, index) => row.NetUid || String(row.Id ?? index)}
        isLoading={isLoading}
        loadingText={t('Завантаження звʼязків')}
        maxHeight="calc(100vh - 360px)"
        minWidth={820}
        showDensityToggle={false}
        showLayoutControls
        showToolbar={false}
        tableId="product-related-links"
        onRowClick={(row) => {
          if (row.NetUid) {
            onSelectProduct(row)
          }
        }}
      />
    </Stack>
  )
}

export function ProductInlineMovementsTab({
  direction,
  product,
  siblingCards,
}: {
  direction: InlineMovementDirection
  product: Product
  siblingCards: ProductSiblingCard[]
}) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const productNetUid = product.NetUid?.trim()
  const [dateFrom, setDateFrom] = useState(() => direction === 'income' ? SYNC_DATA_RANGE_START : getDateDaysAgo(30))
  const [dateTo, setDateTo] = useState(getTodayDate)
  const [physicalExceptions, setPhysicalExceptions] = useState<PhysicalQuantityException[]>([])
  const [physicalCoverage, setPhysicalCoverage] = useState<PhysicalCoverage[]>([])
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [state, dispatch] = useReducer(inlineMovementReducer, {
    document: null,
    error: null,
    exportError: null,
    isExporting: false,
    isLoading: Boolean(productNetUid),
    rows: [],
  })
  const [siblingScope, setSiblingScope] = useState<ProductSiblingScope>('card')
  const [incomeScope, setIncomeScope] = useState<IncomeScope>('remaining')
  const hasSiblings = hasProductSiblingCards(siblingCards)
  const includeSiblings = hasSiblings && siblingScope === 'all'
  const remainingOnly = direction === 'income' && incomeScope === 'remaining'
  const labels = inlineMovementLabels[direction]
  const canExportMovements = hasPermission(PRODUCT_MOVEMENT_EXPORT_PERMISSION)
  const filterError = getMovementDateRangeError(dateFrom, dateTo, t)
  const exportRequestRef = useRef(0)

  useEffect(() => {
    dispatch({ type: 'export-clear' })
    return () => { exportRequestRef.current += 1 }
  }, [dateFrom, dateTo, direction, includeSiblings, productNetUid, remainingOnly])

  useEffect(() => {
    if (!productNetUid || filterError) {
      return
    }

    let cancelled = false
    const netUid = productNetUid

    async function loadRows() {
      dispatch({ type: 'loading' })
      setPhysicalCoverage([])
      setPhysicalExceptions([])

      try {
        const params = {
          from: dateFrom,
          productNetId: netUid,
          to: dateTo,
          ...(includeSiblings ? { includeSiblings: true } : {}),
          ...(remainingOnly ? { remainingOnly: true } : {}),
        }
        const onCoverage = (coverage: PhysicalCoverage[], exceptions: PhysicalQuantityException[] = []) => { if (!cancelled) { setPhysicalCoverage(coverage); setPhysicalExceptions(exceptions) } }
        const nextRows = direction === 'income'
          ? await getProductIncomeMovements(params, onCoverage)
          : await getProductOutcomeMovements(params, onCoverage)

        if (!cancelled) {
          dispatch({
            rows: nextRows,
            type: 'success',
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatch({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити рух товару'),
            type: 'error',
          })
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
    }
  }, [dateFrom, dateTo, direction, filterError, includeSiblings, productNetUid, reloadKey, remainingOnly, t])

  async function exportRows() {
    if (!canExportMovements || !productNetUid || state.isExporting || includeSiblings || remainingOnly || filterError) {
      return
    }

    const requestId = ++exportRequestRef.current
    dispatch({ type: 'export-loading' })

    try {
      const params = {
        from: dateFrom,
        productNetId: productNetUid,
        to: dateTo,
      }
      const document = direction === 'income'
        ? await exportProductIncomeMovementsDocument(params)
        : await exportProductOutcomeMovementsDocument(params)

      if (requestId === exportRequestRef.current) dispatch({ document, type: 'export-success' })
    } catch (exportError) {
      if (requestId !== exportRequestRef.current) return
      dispatch({
        error: exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'),
        type: 'export-error',
      })
    }
  }

  const exportModalOpened = state.isExporting || Boolean(state.document) || Boolean(state.exportError)

  return (
    <Stack className="product-inline-movements product-inline-table-frame" gap={0}>
      <Group className="app-filter-bar product-movement-toolbar" align="end" gap={8} wrap="nowrap">
        <ToolbarDateRangeFilter from={dateFrom} to={dateTo} fromLabel={t('З')} toLabel={t('По')}
          min="1900-01-01" max="9999-12-30" required disabled={remainingOnly}
          onChange={({ from, to }) => { setDateFrom(from); setDateTo(to) }} />
        {direction === 'income' ? (
          <div className="app-filter-field">
            <span className="app-filter-label" id="product-inline-income-scope-label">{t('Відбір')}</span>
            <SegmentedControl
              aria-labelledby="product-inline-income-scope-label"
              data={incomeScopeOptions.map((option) => ({ ...option, label: t(option.label) }))}
              value={incomeScope}
              onChange={(value) => setIncomeScope(value === 'remaining' ? 'remaining' : 'all')}
            />
          </div>
        ) : null}
        {hasSiblings ? (
          <ProductSiblingScopeControl id={`product-inline-${direction}-sibling-scope`} value={siblingScope} onChange={setSiblingScope} />
        ) : null}
        <div className="app-filter-actions">
          <Button color="gray" variant="default" size="sm" disabled={!productNetUid || Boolean(filterError)}
            leftSection={<RefreshCw size={16} />} loading={state.isLoading && !filterError} onClick={() => reload()}>
            {t('Оновити')}
          </Button>
          <PermissionGate permissionKey={PRODUCT_MOVEMENT_EXPORT_PERMISSION}>
            <Button color="gray" variant="default" size="sm"
              className="product-movement-toolbar__button"
              disabled={!productNetUid || includeSiblings || remainingOnly || Boolean(filterError)}
              leftSection={<PdfIcon size={20} />}
              loading={state.isExporting}
              onClick={() => void exportRows()}
            >
              {t('Друк PDF')}
            </Button>
          </PermissionGate>
        </div>
        <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
      </Group>

      <Stack className={`product-inline-movement-body${direction === 'outcome' ? ' is-outcome' : ''}`} gap="sm">
        {!productNetUid && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('У товару немає NetUid для завантаження руху товару')}
          </Alert>
        )}
        {filterError && <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">{filterError}</Alert>}
        {!filterError && state.error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            <Stack gap="xs" align="flex-start">
              <span>{state.error}</span>
              <Button variant="default" size="xs" leftSection={<RefreshCw size={14} />} onClick={() => reload()}>
                {t('Спробувати ще раз')}
              </Button>
            </Stack>
          </Alert>
        )}
        {!filterError && <><PhysicalCoverageNotice coverage={physicalCoverage} /><PhysicalQuantityExceptionNotice exceptions={physicalExceptions} /></>}
        {productNetUid && !filterError && (direction === 'income' ? (
          <ProductIncomeMovementsGrid toolbarPortalTarget={tableToolbarSlot} emptyText={state.error ? '' : t(labels.empty)} includeSiblings={includeSiblings} isLoading={state.isLoading} rows={state.rows as ProductIncomeMovement[]} />
        ) : (
          <ProductOutcomeMovementsGrid toolbarPortalTarget={tableToolbarSlot} emptyText={state.error ? '' : t(labels.empty)} includeSiblings={includeSiblings} isLoading={state.isLoading} rows={state.rows as ProductOutcomeMovement[]} />
        ))}

        {exportModalOpened ? (
          <Suspense fallback={null}>
            <LazyDocumentExportModal
              document={state.document}
              error={state.exportError}
              isLoading={state.isExporting}
              opened={exportModalOpened}
              title={t('Друк PDF')}
              onClose={() => {
                exportRequestRef.current += 1
                dispatch({ type: 'export-clear' })
              }}
            />
          </Suspense>
        ) : null}
      </Stack>
    </Stack>
  )
}

function ProductIncomeMovementsGrid({
  emptyText,
  includeSiblings,
  isLoading,
  rows,
  toolbarPortalTarget,
}: {
  toolbarPortalTarget?: Element | null
  emptyText: string
  includeSiblings: boolean
  isLoading: boolean
  rows: ProductIncomeMovement[]
}) {
  const { t } = useI18n()
  const cardColumns = useMemo<DataTableColumn<ProductIncomeMovement>[]>(
    () => withProductSourceHistoryColumns([
      {
        id: 'storage',
        header: t('Склад'),
        width: 110,
        accessor: (row) => row.StorageName,
        cell: (row) => <TableChip tone="storage" value={formatMovementCellValue(row.StorageName)} />,
      },
      {
        id: 'supplier',
        header: t('Постачальник'),
        width: 180,
        accessor: (row) => row.SupplierName,
        cell: (row) => renderMovementText(row.SupplierName),
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 150,
        accessor: (row) => row.OrganizationName,
        cell: (row) => <TableChip tone="product" value={row.OrganizationName} />,
      },
      {
        id: 'incomeDate',
        header: t('Дата приходу'),
        width: 150,
        accessor: (row) => row.IncomeToStorageDate,
        cell: (row) => renderMovementDate(row.IncomeToStorageDate),
      },
      {
        id: 'incomeNumber',
        header: t('Номер приходу'),
        width: 140,
        accessor: (row) => row.IncomeToStorageNumber,
        cell: (row) => row.ImportedSourceMetadataResolved === false && !formatMovementCellValue(row.IncomeToStorageNumber)
          ? renderMovementText(t('Дані AMG не визначені'))
          : <TableChip tone="document" value={formatMovementCellValue(row.IncomeToStorageNumber)} />,
      },
      {
        id: 'invoice',
        header: t('Інвойс'),
        width: 110,
        accessor: (row) => row.IncomeInvoiceNumber,
        cell: (row) => renderMovementMono(row.IncomeInvoiceNumber),
      },
      {
        id: 'invoiceDate',
        header: t('Дата інвойсу'),
        width: 150,
        accessor: (row) => row.IncomeInvoiceDate,
        cell: (row) => renderMovementDate(row.IncomeInvoiceDate),
      },
      {
        id: 'customsDeclarationDate',
        header: t('Дата МД'),
        width: 140,
        accessor: (row) => row.CustomsDeclarationDate,
        cell: (row) => renderMovementDate(row.CustomsDeclarationDate),
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 92,
        accessor: (row) => row.Currency,
        cell: (row) => renderMovementCurrency(row.Currency),
      },
      {
        id: 'exchangeRate',
        header: t('Курс'),
        width: 92,
        align: 'right',
        accessor: (row) => row.ExchangeRate,
        cell: (row) => row.ImportedSourceMetadataResolved === false
          ? renderMovementExchangeRate(undefined)
          : renderMovementExchangeRate(row.ExchangeRate),
      },
      {
        id: 'unitPriceLocal',
        header: t('Ціна (вал. угоди)'),
        width: 110,
        align: 'right',
        accessor: (row) => row.UnitPriceLocal,
        cell: (row) => renderMovementPrice(row.UnitPriceLocal),
      },
      {
        id: 'netPrice',
        header: t('Ціна нетто за одиницю, EUR'),
        width: 190,
        align: 'right',
        accessor: (row) => row.NetPrice,
        cell: (row) => renderMovementPrice(row.NetPrice),
      },
      {
        id: 'totalNetPrice',
        header: t('Сума нетто приходу, EUR'),
        width: 190,
        align: 'right',
        accessor: (row) => row.TotalNetPrice,
        cell: (row) => renderMovementPrice(row.TotalNetPrice),
      },
      {
        id: 'grossPrice',
        header: t('Управлінська собівартість приходу, EUR'),
        width: 240,
        align: 'right',
        accessor: (row) => row.GrossPrice,
        cell: (row) => renderMovementPrice(row.GrossPrice),
      },
      {
        id: 'accountingGrossPrice',
        header: t('Бухгалтерська собівартість приходу, EUR'),
        width: 250,
        align: 'right',
        accessor: (row) => row.AccountingGrossPrice,
        cell: (row) => renderMovementPrice(row.AccountingGrossPrice),
      },
      {
        id: 'managementEurUnitPrice',
        header: t('Упр. EUR'),
        width: 112,
        align: 'right',
        accessor: (row) => row.ManagementEurUnitPrice,
        cell: (row) => renderMovementUnitPrice(row.ManagementEurUnitPrice),
      },
      {
        id: 'accountingEurUnitPrice',
        header: t('Бух. EUR'),
        width: 112,
        align: 'right',
        accessor: (row) => row.AccountingEurUnitPrice,
        cell: (row) => renderMovementUnitPrice(row.AccountingEurUnitPrice),
      },
      {
        id: 'grossWeight',
        header: t('Вага брутто'),
        width: 125,
        align: 'right',
        accessor: (row) => row.GrossWeight,
        cell: (row) => renderMovementAmount(row.GrossWeight),
      },
      {
        id: 'netWeight',
        header: t('Вага нетто'),
        width: 125,
        align: 'right',
        accessor: (row) => row.NetWeight,
        cell: (row) => renderMovementAmount(row.NetWeight),
      },
      {
        id: 'incomeQty',
        header: t('Прихід'),
        width: 104,
        align: 'right',
        accessor: (row) => row.IncomeQty,
        cell: (row) => <PhysicalQuantityCell row={row} value={row.IncomeQty} />,
      },
      {
        id: 'remainingQty',
        header: t('Залишок'),
        width: 104,
        align: 'right',
        accessor: (row) => row.RemainingQty,
        cell: (row) => renderMovementAmount(row.RemainingQty),
      },
      {
        id: 'fromInvoiceNumber',
        header: t('З інвойсу'),
        width: 120,
        accessor: (row) => row.FromInvoiceNumber,
        cell: (row) => <TableChip tone="document" value={formatMovementCellValue(row.FromInvoiceNumber)} />,
      },
      {
        id: 'fromInvoiceDate',
        header: t('Дата з інвойсу'),
        width: 150,
        accessor: (row) => row.FromInvoiceDate,
        cell: (row) => renderMovementDate(row.FromInvoiceDate),
      },
      {
        id: 'returnPrice',
        header: t('Ціна повернення'),
        width: 140,
        align: 'right',
        accessor: (row) => row.ReturnPrice,
        cell: (row) => renderMovementPrice(row.ReturnPrice),
      },
      {
        id: 'priceDifference',
        header: t('Різниця'),
        width: 110,
        align: 'right',
        accessor: (row) => row.PriceDifference,
        cell: (row) => renderMovementPrice(row.PriceDifference),
      },
    ], t),
    [t],
  )
  const columns = useMemo<DataTableColumn<ProductIncomeMovement>[]>(
    () => includeSiblings
      ? [createProductSiblingCardColumn<ProductIncomeMovement>(t('Картка')), ...cardColumns]
      : cardColumns,
    [cardColumns, includeSiblings, t],
  )

  return (
    <DataTable
      toolbarPortalTarget={toolbarPortalTarget}
      columns={columns}
      data={rows}
      density="compact"
      emptyText={emptyText}
      getRowId={getIncomeMovementGridRowId}
      isLoading={isLoading}
      layoutVersion="product-income-movements-2"
      maxHeight={360}
      minWidth={2500}
      showDensityToggle={false}
      showLayoutControls
      stickyHorizontalScrollbar
      tableId="product-income-movements"
    />
  )
}

function ProductOutcomeMovementsGrid({
  emptyText,
  includeSiblings,
  isLoading,
  rows,
  toolbarPortalTarget,
}: {
  toolbarPortalTarget?: Element | null
  emptyText: string
  includeSiblings: boolean
  isLoading: boolean
  rows: ProductOutcomeMovement[]
}) {
  const { t } = useI18n()
  const cardColumns = useMemo<DataTableColumn<ProductOutcomeMovement>[]>(
    () => withInlineMovementDocumentState(withProductSourceHistoryColumns([
      {
        id: 'date',
        header: t('Дата'),
        width: 150,
        minWidth: 140,
        accessor: (row) => row.FromDate,
        cell: (row) => renderOutcomeMovementDate(row, t),
      },
      {
        id: 'documentType',
        header: t('Тип документа'),
        width: 150,
        minWidth: 140,
        accessor: (row) => row.DocumentTypeName,
        cell: (row) => renderMovementText(row.DocumentTypeName),
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 140,
        minWidth: 120,
        accessor: (row) => row.StorageName,
        cell: (row) => <TableChip tone="storage" value={formatMovementCellValue(row.StorageName)} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 160,
        minWidth: 150,
        accessor: (row) => row.OrganizationName,
        cell: (row) => <TableChip tone="product" value={row.OrganizationName} />,
      },
      {
        id: 'documentNumber',
        header: t('Номер'),
        width: 140,
        minWidth: 140,
        accessor: (row) => row.DocumentNumber,
        cell: (row) => <TableChip tone="document" value={formatMovementCellValue(row.DocumentNumber)} />,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        minWidth: 190,
        fill: true,
        accessor: (row) => row.ClientName,
        cell: (row) => renderMovementText(row.ClientName),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 190,
        minWidth: 170,
        accessor: (row) => row.ResponsibleName,
        cell: (row) => <TableChip tone="warning" value={row.ResponsibleName} />,
      },
      {
        id: 'price',
        header: t('Ціна'),
        width: 110,
        minWidth: 100,
        align: 'right',
        accessor: (row) => row.Price,
        cell: (row) => renderMovementPrice(row.Price),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 110,
        minWidth: 110,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => <PhysicalQuantityCell row={row} value={row.Qty} />,
      },
    ], t), 'qty', t),
    [t],
  )
  const columns = useMemo<DataTableColumn<ProductOutcomeMovement>[]>(
    () => includeSiblings
      ? [createProductSiblingCardColumn<ProductOutcomeMovement>(t('Картка')), ...cardColumns]
      : cardColumns,
    [cardColumns, includeSiblings, t],
  )

  return (
    <DataTable
      toolbarPortalTarget={toolbarPortalTarget}
      columns={columns}
      data={rows}
      density="compact"
      emptyText={emptyText}
      fillAvailableWidth
      getRowId={getOutcomeMovementGridRowId}
      isLoading={isLoading}
      layoutVersion="product-outcome-movements-1"
      maxHeight={360}
      minWidth={1900}
      showDensityToggle={false}
      showLayoutControls
      stickyHorizontalScrollbar
      tableId="product-outcome-movements"
    />
  )
}

function inlineMovementReducer(state: InlineMovementState, action: InlineMovementAction): InlineMovementState {
  switch (action.type) {
    case 'export-clear':
      return {
        ...state,
        isExporting: false,
        document: null,
        exportError: null,
      }
    case 'export-error':
      return {
        ...state,
        exportError: action.error,
        isExporting: false,
      }
    case 'export-loading':
      return {
        ...state,
        document: null,
        exportError: null,
        isExporting: true,
      }
    case 'export-success':
      return {
        ...state,
        document: action.document,
        exportError: null,
        isExporting: false,
      }
    case 'error':
      return {
        ...state,
        error: action.error,
        isLoading: false,
        rows: [],
      }
    case 'loading':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    case 'success':
      return {
        ...state,
        error: null,
        isLoading: false,
        rows: action.rows,
      }
  }
}

function getMovementDateRangeError(from: string, to: string, t: (key: string) => string): string | null {
  if (!from || !to) return t('Вкажіть дату початку та дату завершення')
  if (from > to) return t('Дата початку не може бути пізнішою за дату завершення')
  return null
}

function getTodayDate(): string {
  const now = new Date()
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)

  return localDate.toISOString().slice(0, 10)
}

function getDateDaysAgo(days: number): string {
  const now = new Date()
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000 - days * 86_400_000)

  return localDate.toISOString().slice(0, 10)
}

function toNumber(value?: number | null): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function renderMovementText(value?: number | string | null) {
  const text = formatMovementCellValue(value)

  return <span className="product-movement-cell-text" title={text}>{text}</span>
}

function renderMovementMono(value?: number | string | null) {
  const text = formatMovementCellValue(value)

  return <TableChip tone="document" value={text} />
}

function renderMovementDate(value?: Date | string | null) {
  const text = formatInlineDateTime(value)

  return <span className="app-money" title={text}>{text}</span>
}

function renderMovementAmount(value?: number | null) {
  const text = typeof value === 'number' && Number.isFinite(value) ? formatAmount(value) : ''

  return <span className="app-money" title={text}>{text}</span>
}

function renderMovementExchangeRate(value?: number | null) {
  const text = typeof value === 'number' && Number.isFinite(value) ? formatExchangeRate(value) : ''

  return <span className="app-money" title={text}>{text}</span>
}

function renderMovementPrice(value?: number | null) {
  const text = typeof value === 'number' && Number.isFinite(value) ? formatPrice(value) : ''

  return <span className="app-money" title={text}>{text}</span>
}

function renderMovementUnitPrice(value?: number | null) {
  const text = typeof value === 'number' && Number.isFinite(value)
    ? formatProductMovementUnitPrice(value)
    : ''

  return <span className="app-money" title={text}>{text}</span>
}

function renderMovementCurrency(value?: string | null) {
  const text = formatMovementCellValue(value)

  return text ? <TableChip value={text} /> : null
}

function renderOutcomeMovementDate(row: ProductOutcomeMovement, t: (value: string) => string) {
  const text = formatInlineDateTime(row.FromDate)

  return (
    <span className="product-movement-date app-money" title={text}>
      {row.HasUpdateDataCarrier ? <span className="product-edited-dot" aria-hidden="true" title={t('Редаговано')} /> : null}
      {text}
    </span>
  )
}

function formatMovementCellValue(value?: number | string | null): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value.trim()
}

function formatInlineDateTime(value?: Date | string | null): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? '' : dateTimeFormatter.format(date)
}

function getIncomeMovementRowKey(row: ProductIncomeMovement, index: number): string {
  return getProductMovementRowKey(row, `${row.IncomeToStorageNumber || row.IncomeInvoiceNumber || 'income'}-${row.IncomeToStorageDate || row.IncomeInvoiceDate || ''}-${index}`)
}

function getOutcomeMovementRowKey(row: ProductOutcomeMovement, index: number): string {
  return getProductMovementRowKey(row, `${row.DocumentNumber || 'outcome'}-${row.FromDate || ''}-${index}`)
}

function getIncomeMovementGridRowId(row: ProductIncomeMovement, index: number): string {
  return getProductSiblingRowKey(row.Card, getIncomeMovementRowKey(row, index))
}

function getOutcomeMovementGridRowId(row: ProductOutcomeMovement, index: number): string {
  return getProductSiblingRowKey(row.Card, getOutcomeMovementRowKey(row, index))
}

function getRelatedProductKey(item: unknown): string {
  const product = readRelatedProduct(item)

  return String(product?.NetUid || product?.Id || product?.VendorCode || product?.Name || 'related-product')
}

function readRelatedProduct(item: unknown): Partial<Product> | null {
  if (!item || typeof item !== 'object') {
    return null
  }

  const record = item as Record<string, unknown>
  const nestedProduct = record.Product || record.AnalogueProduct || record.ComponentProduct || record.BaseProduct || record.RelatedProduct

  if (nestedProduct && typeof nestedProduct === 'object') {
    return nestedProduct as Partial<Product>
  }

  return record as Partial<Product>
}

function getAnalogueRows(product: Product): RelatedProductRow[] {
  const rows = [...(product.AnalogueProducts || []), ...(product.BaseAnalogueProducts || [])]

  return rows.reduce<RelatedProductRow[]>((result, item) => {
    if (isDeletedRecord(item)) {
      return result
    }

    const relatedProduct = readRelatedProductByKeys(item, ['AnalogueProduct', 'Product', 'RelatedProduct'])

    if (relatedProduct && !isDeletedRecord(relatedProduct)) {
      result.push({
        isProductSet: false,
        product: relatedProduct,
        source: item,
      })
    }

    return result
  }, [])
}

function getComponentRows(product: Product): RelatedProductRow[] {
  const components = (product.ComponentProducts || []).reduce<RelatedProductRow[]>((result, item) => {
    if (isDeletedRecord(item)) {
      return result
    }

    const relatedProduct = readRelatedProductByKeys(item, ['ComponentProduct', 'Product', 'RelatedProduct'])

    if (relatedProduct && !isDeletedRecord(relatedProduct)) {
      result.push({
        isProductSet: false,
        product: relatedProduct,
        quantity: readRelatedQuantity(item),
        source: item,
      })
    }

    return result
  }, [])
  const sets = (product.BaseSetProducts || []).reduce<RelatedProductRow[]>((result, item) => {
    if (isDeletedRecord(item)) {
      return result
    }

    const relatedProduct = readRelatedProductByKeys(item, ['BaseProduct', 'Product', 'RelatedProduct'])

    if (relatedProduct && !isDeletedRecord(relatedProduct)) {
      result.push({
        isProductSet: true,
        product: relatedProduct,
        quantity: readRelatedQuantity(item),
        source: item,
      })
    }

    return result
  }, [])

  return [...components, ...sets]
}

function readRelatedProductByKeys(item: unknown, keys: string[]): Partial<Product> | null {
  if (!item || typeof item !== 'object') {
    return null
  }

  const record = item as Record<string, unknown>

  for (const key of keys) {
    const value = record[key]

    if (value && typeof value === 'object') {
      return value as Partial<Product>
    }
  }

  return record as Partial<Product>
}

function isDeletedRecord(value: unknown): boolean {
  return Boolean(value && typeof value === 'object' && (value as { Deleted?: boolean }).Deleted === true)
}

function readRelatedQuantity(item: unknown): number | string | undefined {
  if (!item || typeof item !== 'object') {
    return undefined
  }

  const record = item as Record<string, unknown>
  const value = record.SetComponentsQty || record.Quantity || record.Qty

  return typeof value === 'number' || typeof value === 'string' ? value : undefined
}

function getRelatedProductAvailableQty(product: Partial<Product>, type: 'analogues' | 'components'): number {
  const values = type === 'analogues'
    ? [product.AvailableQtyUk, product.AvailableQtyUkVAT, product.AvailableDefectiveQtyUk]
    : [product.AvailableQtyUk, product.AvailableQtyUkVAT]

  return values.reduce<number>(
    (total, value) => total + toNumber(value),
    0,
  )
}
