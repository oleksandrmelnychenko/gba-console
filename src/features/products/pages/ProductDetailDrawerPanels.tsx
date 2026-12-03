import {
  Alert,
  Box,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Select,
  Stack,
  Tabs,
  Text,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Archive, ArrowLeftRight, CircleAlert, Plus, RefreshCw, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, type ReactNode, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout, DataTableVisibleColumn } from '../../../shared/ui/data-table/types'
import { useDataTableDensity } from '../../../shared/ui/data-table/useDataTableDensity'
import { DocumentDetailLayout } from '../../../shared/ui/document-detail/DocumentDetail'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { PdfIcon } from '../../../shared/ui/PdfIcon'
import { MovementDocumentTypeFilter } from '../../../shared/ui/product-movement-history/MovementDocumentTypeFilter'
import { withMovementDocumentStateColumns } from '../../../shared/ui/product-movement-history/movementDocumentState'
import { PhysicalCoverageNotice } from '../../../shared/ui/product-movement-history/PhysicalCoverageNotice'
import type { PhysicalCoverage } from '../../../shared/ui/product-movement-history/physicalCoverage'
import { PhysicalQuantityCell, PhysicalQuantityExceptionNotice } from '../../../shared/ui/product-movement-history/PhysicalQuantityExceptionNotice'
import type { PhysicalQuantityException } from '../../../shared/ui/product-movement-history/physicalQuantityExceptions'
import { getProductMovementRowKey, withProductSourceHistoryColumns } from '../../../shared/ui/product-movement-history/productSourceHistory'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  addOrUpdateProductWriteOffRule,
  deleteProductWriteOffRule,
  exportProductMovementsDocument,
  getProductAuditEntities,
  getProductConsignmentRemainings,
  getProductGroupsByProductNetId,
  getProductMovements,
  getProductStorageLocationHistory,
  getProductWriteOffRulesByProductGroupNetId,
  getProductWriteOffRulesByProductNetId,
} from '../api/productsApi'
import { createProductSiblingCardColumn } from '../components/productSiblingCardColumn'
import { ProductSiblingScopeControl } from '../components/ProductSiblingCards'
import {
  PRODUCT_MOVEMENT_EXPORT_PERMISSION,
  PRODUCT_WRITE_OFF_CREATE_PERMISSION,
  PRODUCT_WRITE_OFF_DELETE_PERMISSION,
} from '../permissions'
import { getProductSiblingRowKey, hasProductSiblingCards, type ProductSiblingScope } from '../productSiblings'
import type {
  AuditEntity,
  Product,
  ProductAuditField,
  ProductConsignmentRemaining,
  ProductGroup,
  ProductMovement,
  ProductMovementExportDocument,
  ProductSiblingCard,
  ProductStorageLocationHistory,
  ProductWriteOffRule,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatPrice,
  getProductCode,
  getProductTitle,
} from '../utils'

const HistoricalSourceMovementPanel = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementSecondaryPanels').then((module) => ({
    default: module.HistoricalSourceMovementPanel,
  })),
)
const InformationalMovementPanel = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementSecondaryPanels').then((module) => ({
    default: module.InformationalMovementPanel,
  })),
)
const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

type ProductWriteOffRuleScope = 'group' | 'product'

const productAuditFieldOptions: Array<{ label: string; value: ProductAuditField }> = [
  { label: 'Опис', value: 'Description' },
  { label: 'Top', value: 'Top' },
  { label: 'Розмір', value: 'Size' },
  { label: "Об'єм", value: 'Volume' },
  { label: 'Вага', value: 'Weight' },
  { label: 'Пакування', value: 'PackingStandard' },
  { label: 'Оригінальні номери', value: 'MainOriginalNumber' },
  { label: 'Нотатки', value: 'Notes' },
  { label: 'Синоніми', value: 'Synonyms' },
]

const movementItemTypes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const movementItemTypeOptions: Array<{ label: string; value: number }> = [
  { label: 'Реалізація', value: 0 },
  { label: 'Повернення', value: 1 },
  { label: 'Акт редагування накладної', value: 2 },
  { label: 'Прихід товару', value: 3 },
  { label: 'Прихід на Україну', value: 4 },
  { label: 'Акт списання', value: 5 },
  { label: 'Повернення постачальнику', value: 6 },
  { label: 'Переміщення товару', value: 7 },
  { label: 'ВМД', value: 8 },
  { label: 'Tax Free', value: 9 },
  { label: 'Рух кошика', value: 10 },
  { label: 'Оприбуткування', value: 11 },
  { label: 'Акт редагування накладної (склад)', value: 12 },
]
const pageSizeOptions = ['20', '40', '60', '100']
const writeOffRuleTypeOptions = [
  { label: 'Списати по вазі', value: '0' },
  { label: 'Списати по ціні', value: '1' },
  { label: 'Списати по календарю', value: '2' },
]
const writeOffLocaleOptions = [{ label: 'Україна', value: 'uk' }]
const writeOffScopeOptions: Array<{ label: string; value: ProductWriteOffRuleScope }> = [
  { label: 'Товар', value: 'product' },
  { label: 'Група товарів', value: 'group' },
]
const movementTypeOptions = [
  { label: 'Загальний рух', value: '0' },
  { label: 'Бухгалтерський рух', value: '1' },
  { label: 'Управлінський рух', value: '2' },
]
const PRODUCT_MOVEMENT_DEFAULT_LOOKBACK_DAYS = 365

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const PRODUCT_MOVEMENT_DEFAULT_LAYOUT = {
  columnPinning: { left: ['document', 'number'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

export function ProductDataSheet({ children, className = '', product }: { children: ReactNode; className?: string; product: Product }) {
  return (
    <div className={`product-data-sheet ${className}`}>
      <DocumentDetailLayout summary={(
        <Group className="product-data-summary" gap={8}>
          <TableChip tone="product" value={getProductCode(product)} />
          <Text size="sm" fw={600}>{getProductTitle(product)}</Text>
        </Group>
      )}>
        {children}
      </DocumentDetailLayout>
    </div>
  )
}

export function ProductAuditPanel({ product }: { product: Product }) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim()
  const [field, setField] = useState<ProductAuditField>('Description')
  const [entries, setEntries] = useState<AuditEntity[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(false)
  const missingNetUidError = productNetUid ? null : t('У товару немає NetUid для завантаження історії змін')
  const activeError = missingNetUidError || error

  useEffect(() => {
    if (!productNetUid) {
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const netUid = productNetUid
    const auditField = field

    async function loadEntries() {
      setLoading(true)
      setError(null)

      try {
        const nextEntries = await getProductAuditEntities(netUid, auditField, controller.signal)

        if (!cancelled) {
          setEntries(nextEntries)
        }
      } catch (loadError) {
        if (!cancelled) {
          setEntries([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити історію змін'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadEntries()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [field, productNetUid, t])

  return (
    <Stack className="product-audit-panel app-compact-form" gap={8}>
      <Select
        data={productAuditFieldOptions.map((option) => ({ ...option, label: t(option.label) }))}
        label={t('Поле')}
        value={field}
        w={260}
        maw="100%"
        onChange={(value) => setField((value as ProductAuditField) || 'Description')}
      />
      {activeError && <Alert color={missingNetUidError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">{activeError}</Alert>}
      {isLoading ? (
        <LoadingState label={t('Завантаження історії змін')} />
      ) : entries.length === 0 && !activeError ? (
        <Text c="dimmed" size="sm">{t('Історію змін не знайдено')}</Text>
      ) : !activeError ? (
        <Stack gap="xs">
          {entries.map((entry, index) => (
            <Box
              key={`${entry.NetUid || entry.Id || index}`}
              style={{
                border: '1px solid var(--mantine-color-gray-2)',
                borderRadius: 8,
                padding: '8px 12px',
              }}
            >
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>{displayValue(entry.NewValues?.[0]?.Value)}</Text>
              <Group justify="space-between" gap={8} wrap="wrap" mt={8}>
                <TableChip tone="warning" value={entry.UpdatedBy} />
                <Text className="product-audit-date" size="xs">{formatDate(entry.Created)}</Text>
              </Group>
            </Box>
          ))}
        </Stack>
      ) : null}
    </Stack>
  )
}

export function ProductConsignmentRemainingsPanel({ product }: { product: Product }) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim()
  const missingNetUidError = productNetUid ? null : t('У товару немає NetUid для завантаження залишків по партіям')
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [rows, setRows] = useState<ProductConsignmentRemaining[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(Boolean(productNetUid))

  useEffect(() => {
    if (!productNetUid) {
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const netUid = productNetUid

    async function loadRows() {
      setLoading(true)
      setError(null)

      try {
        const nextRows = await getProductConsignmentRemainings(netUid, controller.signal)

        if (!cancelled) {
          setRows(nextRows)
        }
      } catch (loadError) {
        if (!cancelled) {
          setRows([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити залишків по партіям'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [productNetUid, reloadKey, t])

  const remainingsColumns = useMemo<DataTableColumn<ProductConsignmentRemaining>[]>(() => [
    { id: 'storage', header: t('Склад'), accessor: (row) => row.StorageName, cell: (row) => <TableChip tone="storage" value={displayValue(row.StorageName)} /> },
    { id: 'supplier', header: t('Постачальник'), accessor: (row) => row.SupplierName, cell: (row) => displayValue(row.SupplierName) },
    { id: 'date', header: t('Дата'), accessor: (row) => row.FromDate, cell: (row) => <span className="app-money">{formatDate(row.FromDate)}</span> },
    { id: 'invoice', header: t('Інвойс'), accessor: (row) => row.InvoiceNumber, cell: (row) => <TableChip tone="document" value={displayValue(row.InvoiceNumber)} /> },
    { id: 'income', header: t('Прихід'), accessor: (row) => row.ProductIncomeNumber, cell: (row) => <TableChip tone="document" value={displayValue(row.ProductIncomeNumber)} /> },
    { id: 'remaining', header: t('Залишок'), align: 'right', accessor: (row) => row.RemainingQty, cell: (row) => <span className="app-money">{formatAmount(row.RemainingQty)}</span> },
    { id: 'netPrice', header: t('Нетто'), align: 'right', accessor: (row) => row.NetPrice, cell: (row) => <span className="app-money">{formatPrice(row.NetPrice)}</span> },
    { id: 'totalNetPrice', header: t('Загальна нетто'), align: 'right', accessor: (row) => row.TotalNetPrice, cell: (row) => <span className="app-money">{formatPrice(row.TotalNetPrice)}</span> },
    { id: 'grossPrice', header: t('Брутто'), align: 'right', accessor: (row) => row.GrossPrice, cell: (row) => <span className="app-money">{formatPrice(row.GrossPrice)}</span> },
    { id: 'accountingGrossPrice', header: t('Облікова брутто'), align: 'right', accessor: (row) => row.AccountingGrossPrice, cell: (row) => <span className="app-money">{formatPrice(row.AccountingGrossPrice)}</span> },
    { id: 'currency', header: t('Валюта'), accessor: (row) => row.CurrencyName, cell: (row) => <TableChip tone="source" value={displayValue(row.CurrencyName)} /> },
    { id: 'organization', header: t('Організація'), accessor: (row) => row.OrganizationName, cell: (row) => <TableChip tone="product" value={row.OrganizationName} /> },
    { id: 'weight', header: t('Вага'), align: 'right', accessor: (row) => row.Weight, cell: (row) => <span className="app-money">{formatAmount(row.Weight)}</span> },
  ], [t])

  return (
    <div className="console-table-shell product-data-table-shell">
      <div className="app-filter-bar">
        <div className="app-filter-fields">
          <Text className="app-section-title" fw={600} size="sm">{t('Партії')}</Text>
          <div className="app-filter-actions">
            <Button variant="default" color="gray" leftSection={<RefreshCw size={16} />}
              disabled={Boolean(missingNetUidError)} loading={isLoading} onClick={() => reload()}>
              {t('Оновити')}
            </Button>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
        </div>
      </div>
      {(missingNetUidError || error) && (
        <Alert className="product-data-alert" color={missingNetUidError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">
          {missingNetUidError || error}
        </Alert>
      )}
      {!missingNetUidError && !error && (
        <div className="product-data-table-body">
          <DataTable
            columns={remainingsColumns}
            data={rows}
            emptyText={t('Залишків по партіям не знайдено')}
            getRowId={(row, index) => String(row.NetUid || row.Id || row.InvoiceNumber || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-consignment-remainings-1"
            loadingText={t('Завантаження залишків')}
            minWidth={1480}
            showLayoutControls
            tableId="product-consignment-remainings"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      )}
    </div>
  )
}

export function ProductStorageHistoryPanel({ product }: { product: Product }) {
  const { t } = useI18n()
  const productNetUid = product.NetUid?.trim()
  const [dateFrom, setDateFrom] = useState(getTodayDate)
  const [dateTo, setDateTo] = useState(getTodayDate)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [rows, setRows] = useState<ProductStorageLocationHistory[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(false)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const { density, setDensity } = useDataTableDensity('product-storage-history', 'compact')
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid ? null : t('У товару немає NetUid для завантаження історії місця зберігання')
  const activeError = filterError || missingNetUidError || error
  const total = rows[0]?.TotalRowsQty
  const totalPages = typeof total === 'number' ? Math.max(1, Math.ceil(total / pageSize)) : undefined
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : rows.length === pageSize

  const storageHistoryColumns = useMemo<DataTableColumn<ProductStorageLocationHistory>[]>(() => [
    { id: 'date', header: t('Дата'), accessor: (row) => row.Created, cell: (row) => <span className="app-money">{formatDateTime(row.Created)}</span> },
    { id: 'product', header: t('Товар'), accessor: (row) => row.Product?.VendorCode || row.Product?.NameUA || row.Product?.Name, cell: (row) => row.Product?.VendorCode ? <TableChip tone="product" value={row.Product.VendorCode} /> : displayValue(row.Product?.NameUA || row.Product?.Name) },
    { id: 'storage', header: t('Склад'), accessor: (row) => row.Storage?.Name, cell: (row) => <TableChip tone="storage" value={displayValue(row.Storage?.Name)} /> },
    { id: 'placement', header: t('Місце'), accessor: (row) => row.Placement, cell: (row) => displayValue(row.Placement) },
    { id: 'status', header: t('Статус'), accessor: (row) => row.StorageLocationType, cell: (row) => <TableChip value={formatStorageLocationType(row.StorageLocationType, t)} /> },
    { id: 'qty', header: t('Кількість'), align: 'right', accessor: (row) => formatStorageLocationQty(row), cell: (row) => <span className="app-money">{formatStorageLocationQty(row)}</span> },
    { id: 'responsible', header: t('Відповідальний'), accessor: (row) => [row.User?.FirstName, row.User?.LastName].filter(Boolean).join(' '), cell: (row) => <TableChip tone="warning" value={displayValue([row.User?.FirstName, row.User?.LastName].filter(Boolean).join(' '))} /> },
  ], [t])

  useEffect(() => {
    if (filterError || !productNetUid) {
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const netUid = productNetUid
    const offset = (page - 1) * pageSize

    async function loadRows() {
      setLoading(true)
      setError(null)

      try {
        const nextRows = await getProductStorageLocationHistory({
          from: dateFrom,
          limit: pageSize,
          offset,
          productNetId: netUid,
          to: dateTo,
        }, controller.signal)

        if (!cancelled) {
          setRows(nextRows)
        }
      } catch (loadError) {
        if (!cancelled) {
          setRows([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити історію місця зберігання'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [dateFrom, dateTo, filterError, page, pageSize, productNetUid, reloadKey, t])

  return (
    <div className="console-table-shell product-data-table-shell">
      <div className="app-filter-bar">
        <div className="app-filter-fields">
          <ToolbarDateRangeFilter from={dateFrom} to={dateTo} onChange={({ from, to }) => { setPage(1); setDateFrom(from); setDateTo(to) }} />
          <div className="app-filter-actions">
            <Paginator
              page={page}
              pageSize={pageSize}
              pageSizeOptions={pageSizeOptions}
              totalPages={totalPages}
              hasNext={canMoveForward}
              isLoading={isLoading || Boolean(filterError || missingNetUidError)}
              onPageChange={setPage}
              onPageSizeChange={(value) => { setPage(1); setPageSize(value) }}
              onRefresh={filterError || missingNetUidError ? undefined : reload}
            />
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
        </div>
      </div>
      {activeError && <Alert className="product-data-alert" color={filterError || missingNetUidError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">{activeError}</Alert>}
      {!activeError && (
        <div className="product-data-table-body">
          <DataTable
            columns={storageHistoryColumns}
            data={rows}
            density={density}
            onDensityChange={setDensity}
            emptyText={t('Історію місця зберігання не знайдено')}
            getRowId={(row, index) => String(row.NetUid || row.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-storage-history-1"
            loadingText={t('Завантаження історії')}
            minWidth={980}
            showLayoutControls
            tableId="product-storage-history"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      )}
    </div>
  )
}

export function ProductMovementPanel({ product, siblingCards }: { product: Product; siblingCards: ProductSiblingCard[] }) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<'movement' | 'historical-source' | 'informational'>('movement')

  return (
    <Tabs
      className="product-movement-history-tabs-root product-data-tabs"
      keepMounted={false}
      value={activeTab}
      onChange={(value) => {
        setActiveTab(value === 'historical-source' || value === 'informational' ? value : 'movement')
      }}
    >
      <Tabs.List className="product-movement-history-tabs">
        <Tabs.Tab leftSection={<ArrowLeftRight size={15} />} value="movement">{t('Рух')}</Tabs.Tab>
        <Tabs.Tab leftSection={<Archive size={15} />} value="historical-source">
          {t('Архівні партії 1С')}
        </Tabs.Tab>
        <Tabs.Tab leftSection={<TriangleAlert size={15} />} value="informational">
          {t('Контроль даних')}
        </Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel className="product-data-tab-panel" value="movement" pt={0}>
        <CurrentProductMovementPanel product={product} siblingCards={siblingCards} />
      </Tabs.Panel>
      <Tabs.Panel className="product-data-tab-panel" value="historical-source" pt={0}>
        <Suspense fallback={<Loader size="sm" />}>
          <HistoricalSourceMovementPanel
            active={activeTab === 'historical-source'}
            product={product}
            requestPath="/consignments/info/assortment/movement/historical-source/filtered"
          />
        </Suspense>
      </Tabs.Panel>
      <Tabs.Panel className="product-data-tab-panel" value="informational" pt={0}>
        <Suspense fallback={<Loader size="sm" />}>
          <InformationalMovementPanel
            active={activeTab === 'informational'}
            product={product}
            requestPath="/consignments/info/assortment/movement/informational/filtered"
          />
        </Suspense>
      </Tabs.Panel>
    </Tabs>
  )
}

function CurrentProductMovementPanel({ product, siblingCards }: { product: Product; siblingCards: ProductSiblingCard[] }) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const productNetUid = product.NetUid?.trim()
  const [dateFrom, setDateFrom] = useState(() => getDateDaysAgo(PRODUCT_MOVEMENT_DEFAULT_LOOKBACK_DAYS))
  const [dateTo, setDateTo] = useState(getTodayDate)
  const [movementType, setMovementType] = useState('0')
  const [selectedTypes, setSelectedTypes] = useState<number[]>(movementItemTypes)
  const [siblingScope, setSiblingScope] = useState<ProductSiblingScope>('card')
  const hasSiblings = hasProductSiblingCards(siblingCards)
  const includeSiblings = hasSiblings && siblingScope === 'all'
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [physicalExceptions, setPhysicalExceptions] = useState<PhysicalQuantityException[]>([])
  const [physicalCoverage, setPhysicalCoverage] = useState<PhysicalCoverage[]>([])
  const [rows, setRows] = useState<ProductMovement[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(false)
  const [exportState, dispatchExport] = useReducer((state: {
    document: ProductMovementExportDocument | null
    error: string | null
    isExporting: boolean
  }, action: { document?: ProductMovementExportDocument | null; error?: string | null; isExporting?: boolean }) => ({ ...state, ...action }), {
    document: null, error: null, isExporting: false,
  })
  const { document: exportDocument, error: exportError, isExporting } = exportState
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [visibleColumns, setVisibleColumns] = useState<DataTableVisibleColumn[]>([])
  const { density, setDensity } = useDataTableDensity('product-movement', 'compact')
  const filterError = getDateRangeError(dateFrom, dateTo, t)
  const missingNetUidError = productNetUid ? null : t('У товару немає NetUid для завантаження руху товару')
  const typesError = selectedTypes.length === 0 ? t('Оберіть хоча б один тип руху') : null
  const activeError = filterError || missingNetUidError || typesError || error
  const canExportMovements = hasPermission(PRODUCT_MOVEMENT_EXPORT_PERMISSION)

  const exportRequestRef = useRef(0)

  useEffect(() => {
    dispatchExport({ document: null, error: null, isExporting: false })
    return () => { exportRequestRef.current += 1 }
  }, [dateFrom, dateTo, density, includeSiblings, movementType, productNetUid, selectedTypes, visibleColumns])

  useEffect(() => {
    if (filterError || typesError || !productNetUid) {
      return
    }

    let cancelled = false
    const controller = new AbortController()
    const netUid = productNetUid
    const types = selectedTypes

    async function loadRows() {
      setLoading(true)
      setPhysicalCoverage([])
      setPhysicalExceptions([])
      setError(null)

      try {
        const nextRows = await getProductMovements({
          from: dateFrom,
          movementType: Number(movementType),
          productNetId: netUid,
          to: dateTo,
          types,
          ...(includeSiblings ? { includeSiblings: true } : {}),
        }, controller.signal, (coverage, exceptions = []) => { if (!cancelled) { setPhysicalCoverage(coverage); setPhysicalExceptions(exceptions) } })

        if (!cancelled) {
          setRows(nextRows)
        }
      } catch (loadError) {
        if (!cancelled) {
          setRows([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити рух товару'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadRows()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [dateFrom, dateTo, filterError, includeSiblings, movementType, productNetUid, reloadKey, selectedTypes, t, typesError])

  const canPrintView = Boolean(productNetUid) && !activeError && !includeSiblings && visibleColumns.length > 0

  async function exportMovements() {
    if (!canExportMovements || !productNetUid || !canPrintView || isExporting) {
      return
    }

    const requestId = ++exportRequestRef.current
    dispatchExport({ document: null, error: null, isExporting: true })
    setError(null)

    try {
      const nextDocument = await exportProductMovementsDocument({
        layout: { columns: visibleColumns, density },
        from: dateFrom,
        movementType: Number(movementType),
        productNetId: productNetUid,
        to: dateTo,
        types: selectedTypes,
      })

      if (requestId === exportRequestRef.current) dispatchExport({ document: nextDocument })
    } catch (exportError) {
      if (requestId === exportRequestRef.current) dispatchExport({ error: exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ руху товару') })
    } finally {
      if (requestId === exportRequestRef.current) dispatchExport({ isExporting: false })
    }
  }

  const cardMovementColumns = useMemo<DataTableColumn<ProductMovement>[]>(() => withMovementDocumentStateColumns(withProductSourceHistoryColumns([
    { id: 'incomeNumber', header: t('Номер прихідної накладної'), minWidth: 160, accessor: (row) => row.IncomeDocumentNumber, cell: (row) => <TableChip tone="document" value={displayValue(row.IncomeDocumentNumber)} /> },
    { id: 'incomeDate', header: t('Дата прихідної накладної'), minWidth: 160, accessor: (row) => row.IncomeDocumentFromDate, cell: (row) => <span className="app-money">{formatDateTime(row.IncomeDocumentFromDate)}</span> },
    { id: 'document', header: t('Документ'), minWidth: 150, accessor: (row) => row.DocumentType || row.MovementType, cell: (row) => displayValue(row.DocumentType || row.MovementType) },
    { id: 'number', header: t('Номер'), minWidth: 130, accessor: (row) => row.DocumentNumber, cell: (row) => <TableChip tone="document" value={displayValue(row.DocumentNumber)} /> },
    { id: 'date', header: t('Дата'), minWidth: 140, accessor: (row) => row.DocumentFromDate || row.FromDate || row.Created, cell: (row) => (
      <span className="app-money product-movement-date">
        {row.IsEdited ? <span className="product-edited-dot" aria-hidden="true" title={t('Редаговано')} /> : null}
        {formatDateTime(row.DocumentFromDate || row.FromDate || row.Created)}
      </span>
    ) },
    { id: 'client', header: t('Клієнт'), minWidth: 220, accessor: (row) => row.ClientName, cell: (row) => displayValue(row.ClientName) },
    { id: 'storage', header: t('Склад'), minWidth: 120, accessor: (row) => row.StorageName, cell: (row) => <TableChip tone="storage" value={displayValue(row.StorageName)} /> },
    { id: 'organization', header: t('Організація'), minWidth: 160, accessor: (row) => row.OrganizationName, cell: (row) => <TableChip tone="product" value={displayValue(row.OrganizationName)} /> },
    { id: 'responsible', header: t('Відповідальний'), minWidth: 150, accessor: (row) => row.Responsible || row.UserName, cell: (row) => <TableChip tone="warning" value={displayValue(row.Responsible || row.UserName)} /> },
    { id: 'price', header: t('Собівартість'), minWidth: 120, align: 'right', accessor: (row) => row.Price, cell: (row) => <span className="app-money">{formatPrice(row.Price)}</span> },
    { id: 'accountingPrice', header: t('Облікова собівартість'), minWidth: 160, align: 'right', accessor: (row) => row.AccountingPrice, cell: (row) => <span className="app-money">{formatPrice(row.AccountingPrice)}</span> },
    { id: 'salePrice', header: t('Ціна продажу'), minWidth: 120, align: 'right', accessor: (row) => row.SalePrice ?? undefined, cell: (row) => <span className="app-money">{formatPrice(row.SalePrice)}</span> },
    { id: 'discount', header: t('Знижка'), minWidth: 110, align: 'right', accessor: (row) => row.Discount, cell: (row) => <span className="app-money">{formatPrice(row.Discount)}</span> },
    { id: 'income', header: t('Прихід'), minWidth: 110, align: 'right', accessor: (row) => row.IncomeQty, cell: (row) => <PhysicalQuantityCell row={row} value={row.IncomeQty} /> },
    { id: 'outcome', header: t('Розхід'), minWidth: 110, align: 'right', accessor: (row) => row.OutcomeQty, cell: (row) => <PhysicalQuantityCell row={row} value={row.OutcomeQty} /> },
    { id: 'comment', header: t('Коментар'), minWidth: 220, accessor: (row) => row.Comment, cell: (row) => displayValue(row.Comment) },
  ], t), t), [t])
  const movementColumns = useMemo<DataTableColumn<ProductMovement>[]>(
    () => includeSiblings
      ? [createProductSiblingCardColumn<ProductMovement>(t('Картка')), ...cardMovementColumns]
      : cardMovementColumns,
    [cardMovementColumns, includeSiblings, t],
  )
  const exportModalOpened = isExporting || Boolean(exportDocument) || Boolean(exportError)

  return (
    <div className="console-table-shell product-data-table-shell">
      <div className="app-filter-bar product-movement-sheet-toolbar">
        <div className="app-filter-fields product-movement-sheet-filters">
          <ToolbarDateRangeFilter from={dateFrom} to={dateTo} fromLabel={t('З')} toLabel={t('По')}
            min="1900-01-01" max="9999-12-30" required
            onChange={({ from, to }) => { setDateFrom(from); setDateTo(to) }} />
          <Select label={t('Тип руху')} data={movementTypeOptions.map((option) => ({ ...option, label: t(option.label) }))} value={movementType} onChange={(value) => setMovementType(value || '0')} />
          <MovementDocumentTypeFilter options={movementItemTypeOptions} value={selectedTypes} onChange={setSelectedTypes} />
          {hasSiblings ? (
            <ProductSiblingScopeControl id="product-movement-sibling-scope" value={siblingScope} onChange={setSiblingScope} />
          ) : null}
        </div>
        <div className="app-filter-actions">
          <Button color="gray" variant="default" size="sm" disabled={Boolean(filterError || typesError || missingNetUidError)} leftSection={<RefreshCw size={16} />} loading={isLoading} onClick={() => reload()}>
            {t('Оновити')}
          </Button>
          <PermissionGate permissionKey={PRODUCT_MOVEMENT_EXPORT_PERMISSION}>
            <Button color="gray" variant="default" size="sm" disabled={!canPrintView} leftSection={<PdfIcon size={20} />} loading={isExporting} onClick={() => void exportMovements()}>
              {t('Друк PDF')}
            </Button>
          </PermissionGate>
        </div>
        <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
      </div>
      {activeError && <Alert className="product-data-alert" color={filterError || missingNetUidError || typesError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">{activeError}</Alert>}
      {!activeError && (
        <div className="product-data-table-body">
          <><PhysicalCoverageNotice coverage={physicalCoverage} /><PhysicalQuantityExceptionNotice exceptions={physicalExceptions} /></>
          <DataTable
            columns={movementColumns}
            data={rows}
            defaultLayout={PRODUCT_MOVEMENT_DEFAULT_LAYOUT}
            density={density}
            onDensityChange={setDensity}
            onVisibleColumnsChange={setVisibleColumns}
            emptyText={t('Рух товару не знайдено')}
            getRowId={(row, index) => getProductSiblingRowKey(row.Card, getProductMovementRowKey(row, `${row.DocumentNumber || 'movement'}-${index}`))}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-movement-3"
            loadingText={t('Завантаження руху товару')}
            minWidth={1640}
            showLayoutControls
            tableId="product-movement"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      )}
      {exportModalOpened ? (
        <Suspense fallback={null}>
          <LazyDocumentExportModal
            document={exportDocument}
            error={exportError}
            isLoading={isExporting}
            opened={exportModalOpened}
            title={t('Друк PDF')}
            onClose={() => {
              exportRequestRef.current += 1
              dispatchExport({ document: null, error: null, isExporting: false })
            }}
          />
        </Suspense>
      ) : null}
    </div>
  )
}

export function ProductWriteOffRulesPanel({ onChanged, product }: { onChanged: () => void; product: Product }) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const { density, setDensity } = useDataTableDensity('product-writeoff-rules', 'compact')
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const productNetUid = product.NetUid?.trim()
  const fallbackProductGroups = useMemo(() => getProductGroupsFromProduct(product), [product])
  const [rows, setRows] = useState<ProductWriteOffRule[]>([])
  const [scope, setScope] = useState<ProductWriteOffRuleScope>('product')
  const [productGroups, setProductGroups] = useState<ProductGroup[]>(fallbackProductGroups)
  const [selectedProductGroupNetUid, setSelectedProductGroupNetUid] = useState(() => fallbackProductGroups[0]?.NetUid || '')
  const [ruleType, setRuleType] = useState('0')
  const [locale, setLocale] = useState('uk')
  const [error, setError] = useState<string | null>(null)
  const [groupError, setGroupError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(Boolean(productNetUid))
  const [isLoadingGroups, setLoadingGroups] = useState(Boolean(productNetUid))
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [removingNetUid, setRemovingNetUid] = useState<string | null>(null)
  const selectedProductGroup = useMemo(
    () => productGroups.find((group) => group.NetUid === selectedProductGroupNetUid) || null,
    [productGroups, selectedProductGroupNetUid],
  )
  const productGroupOptions = useMemo(
    () => productGroups.reduce<Array<{ label: string; value: string }>>((options, group) => {
      const netUid = group.NetUid?.trim()

      if (netUid) {
        options.push({
          label: getProductGroupLabel(group),
          value: netUid,
        })
      }

      return options
    }, []),
    [productGroups],
  )
  const selectedProductGroupNetId = selectedProductGroup?.NetUid?.trim() || ''
  const activeRuleScopeKey = scope === 'group'
    ? `group:${selectedProductGroupNetId}`
    : `product:${productNetUid || ''}`
  const activeRuleScopeKeyRef = useRef(activeRuleScopeKey)
  const missingNetUidError = productNetUid ? null : t('У товару немає NetUid для завантаження правил списання')
  const groupSelectionError = scope === 'group' && !selectedProductGroupNetId
    ? t('Оберіть групу товарів для правил списання')
    : null
  const activeError = missingNetUidError || (scope === 'group' ? groupError || groupSelectionError : null) || error
  const canCreateRule = hasPermission(PRODUCT_WRITE_OFF_CREATE_PERMISSION)
  const canDeleteRule = hasPermission(PRODUCT_WRITE_OFF_DELETE_PERMISSION)

  useEffect(() => {
    activeRuleScopeKeyRef.current = activeRuleScopeKey
  }, [activeRuleScopeKey])

  useEffect(() => {
    if (!productNetUid) {
      return
    }

    let cancelled = false
    const netUid = productNetUid

    async function loadGroups() {
      setLoadingGroups(true)
      setGroupError(null)

      try {
        const nextGroups = mergeProductGroups(fallbackProductGroups, await getProductGroupsByProductNetId(netUid))

        if (!cancelled) {
          setProductGroups(nextGroups)
          setSelectedProductGroupNetUid((currentNetUid) => (
            currentNetUid && nextGroups.some((group) => group.NetUid === currentNetUid)
              ? currentNetUid
              : nextGroups[0]?.NetUid || ''
          ))
        }
      } catch (loadError) {
        if (!cancelled) {
          setProductGroups(fallbackProductGroups)
          setSelectedProductGroupNetUid((currentNetUid) => (
            currentNetUid && fallbackProductGroups.some((group) => group.NetUid === currentNetUid)
              ? currentNetUid
              : fallbackProductGroups[0]?.NetUid || ''
          ))
          setGroupError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити групи товару'))
        }
      } finally {
        if (!cancelled) {
          setLoadingGroups(false)
        }
      }
    }

    void loadGroups()

    return () => {
      cancelled = true
    }
  }, [fallbackProductGroups, productNetUid, t])

  useEffect(() => {
    if (!productNetUid) {
      return
    }

    if (scope === 'group' && !selectedProductGroupNetId) {
      return
    }

    let cancelled = false
    const netUid = productNetUid
    const groupNetUid = selectedProductGroupNetId
    const nextScope = scope

    async function loadRules() {
      setLoading(true)
      setError(null)

      try {
        const nextRows = nextScope === 'group'
          ? await getProductWriteOffRulesByProductGroupNetId(groupNetUid)
          : await getProductWriteOffRulesByProductNetId(netUid)

        if (!cancelled) {
          setRows(nextRows)
        }
      } catch (loadError) {
        if (!cancelled) {
          setRows([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити правила списання'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadRules()

    return () => {
      cancelled = true
    }
  }, [productNetUid, scope, selectedProductGroupNetId, t])

  const reloadRules = useCallback(async () => {
    if (!productNetUid) {
      return
    }

    const requestedScopeKey = activeRuleScopeKey

    if (scope === 'group') {
      if (!selectedProductGroupNetId) {
        if (activeRuleScopeKeyRef.current === requestedScopeKey) {
          setRows([])
        }
        return
      }

      const nextRows = await getProductWriteOffRulesByProductGroupNetId(selectedProductGroupNetId)
      if (activeRuleScopeKeyRef.current === requestedScopeKey) {
        setRows(nextRows)
      }
      return
    }

    const nextRows = await getProductWriteOffRulesByProductNetId(productNetUid)
    if (activeRuleScopeKeyRef.current === requestedScopeKey) {
      setRows(nextRows)
    }
  }, [activeRuleScopeKey, productNetUid, scope, selectedProductGroupNetId])

  async function addRule() {
    if (!canCreateRule) {
      return
    }

    if (!productNetUid) {
      setError(t('У товару немає NetUid для збереження правила списання'))
      return
    }

    if (scope === 'group' && (!selectedProductGroup || !selectedProductGroupNetId)) {
      setError(t('Оберіть групу товарів для правила списання'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    const requestedScopeKey = activeRuleScopeKey

    try {
      const nextRule = await addOrUpdateProductWriteOffRule({
        Product: scope === 'product'
          ? {
              Id: product.Id,
              NetUid: productNetUid,
              VendorCode: product.VendorCode,
            }
          : null,
        ProductGroup: scope === 'group' && selectedProductGroup
          ? {
              Id: selectedProductGroup.Id,
              Name: selectedProductGroup.Name,
              NetUid: selectedProductGroupNetId,
            }
          : null,
        RuleLocale: locale,
        RuleType: Number(ruleType),
      })

      if (nextRule && activeRuleScopeKeyRef.current === requestedScopeKey) {
        setRows((currentRows) => upsertProductWriteOffRule(currentRows, nextRule))
      } else {
        await reloadRules()
      }

      onChanged()
      notifications.show({ color: 'green', message: t('Правило списання збережено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти правило списання'))
    } finally {
      setSaving(false)
    }
  }

  const removeRule = useCallback(
    async (rule: ProductWriteOffRule) => {
      if (!canDeleteRule || !rule.NetUid) {
        return
      }

      setRemovingNetUid(rule.NetUid)
      setError(null)

      try {
        await deleteProductWriteOffRule(rule.NetUid)
        setRows((currentRows) => currentRows.filter((row) => row.NetUid !== rule.NetUid))
        onChanged()
        notifications.show({ color: 'green', message: t('Правило списання видалено') })
      } catch (deleteError) {
        setError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити правило списання'))
      } finally {
        setRemovingNetUid(null)
      }
    },
    [canDeleteRule, onChanged, t],
  )

  const writeOffColumns = useMemo<DataTableColumn<ProductWriteOffRule>[]>(() => [
    { id: 'date', header: t('Дата'), width: 156, accessor: (row) => row.Created, cell: (row) => <span className="app-money">{formatDate(row.Created)}</span> },
    { id: 'locale', header: t('Регіон'), width: 150, accessor: (row) => row.RuleLocale, cell: (row) => <TableChip tone="source" value={formatRuleLocale(row.RuleLocale)} /> },
    { id: 'rule', header: t('Правило'), width: 220, accessor: (row) => row.RuleType, cell: (row) => <TableChip tone="document" value={formatRuleType(row.RuleType)} /> },
    { id: 'source', header: t('Джерело'), width: 220, fill: true, accessor: (row) => row.Product?.VendorCode || getProductGroupLabel(row.ProductGroup), cell: (row) => row.Product?.VendorCode ? <TableChip tone="product" value={row.Product.VendorCode} /> : displayValue(getProductGroupLabel(row.ProductGroup)) },
    {
      id: 'actions',
      header: '',
      width: 64,
      accessor: () => null,
      cell: (row) => (
        <PermissionGate permissionKey={PRODUCT_WRITE_OFF_DELETE_PERMISSION}>
          <TableRowAction
            action="delete"
            disabled={!row.NetUid || Boolean(removingNetUid)}
            label={t('Видалити')}
            loading={removingNetUid === row.NetUid}
            onClick={() => removeRule(row)}
          />
        </PermissionGate>
      ),
    },
  ], [removingNetUid, removeRule, t])

  return (
    <div className="console-table-shell product-data-table-shell">
      <div className="app-filter-bar product-writeoff-toolbar">
        <div className="app-filter-fields product-writeoff-fields">
          <div className="app-filter-field" style={{ flexBasis: 210 }}>
            <span className="app-filter-label" id="product-writeoff-scope-label">{t('Джерело')}</span>
            <SegmentedControl
              aria-labelledby="product-writeoff-scope-label"
              data={writeOffScopeOptions.map((option) => ({ ...option, label: t(option.label) }))}
              disabled={isSaving || Boolean(removingNetUid)}
              value={scope}
              onChange={(value) => setScope(value as ProductWriteOffRuleScope)}
            />
          </div>
          {scope === 'group' ? (
            <Select
              data={productGroupOptions}
              disabled={isLoadingGroups || isSaving || Boolean(removingNetUid) || productGroupOptions.length === 0}
              label={t('Група товарів')}
              placeholder={isLoadingGroups ? t('Завантаження') : t('Оберіть групу')}
              value={selectedProductGroupNetUid || null}
              onChange={(value) => setSelectedProductGroupNetUid(value || '')}
            />
          ) : null}
          <Select label={t('Правило')} data={writeOffRuleTypeOptions.map((option) => ({ ...option, label: t(option.label) }))} value={ruleType} onChange={(value) => setRuleType(value || '0')} />
          <Select label={t('Регіон')} data={writeOffLocaleOptions.map((option) => ({ ...option, label: t(option.label) }))} value={locale} onChange={(value) => setLocale(value || 'uk')} />
        </div>
        <div className="app-filter-actions">
          <PermissionGate permissionKey={PRODUCT_WRITE_OFF_CREATE_PERMISSION}>
            <Button className="app-filter-primary-action" disabled={!productNetUid || isLoading || (scope === 'group' && (isLoadingGroups || !selectedProductGroupNetId))} color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} loading={isSaving} onClick={addRule}>
              {t('Додати')}
            </Button>
          </PermissionGate>
        </div>
        <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
      </div>
      {activeError && <Alert className="product-data-alert" color={missingNetUidError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">{activeError}</Alert>}
      {!activeError ? (
        <div className="product-data-table-body">
          <DataTable
            columns={writeOffColumns}
            data={rows}
            density={density}
            emptyText={t('Правил списання не знайдено')}
            getRowId={(row, index) => String(row.NetUid || row.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-writeoff-rules-1"
            loadingText={t('Завантаження правил списання')}
            minWidth={760}
            onDensityChange={setDensity}
            tableId="product-writeoff-rules"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      ) : null}
    </div>
  )
}

function LoadingState({ label }: { label: string }) {
  return (
    <Group gap="xs">
      <Loader size="xs" />
      <Text c="dimmed" size="sm">
        {label}
      </Text>
    </Group>
  )
}

function getTodayDate(): string {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${date.getFullYear()}-${month}-${day}`
}

function getDateDaysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${date.getFullYear()}-${month}-${day}`
}

function formatDate(value?: Date | string | null): string {
  if (!value) {
    return '-'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}

function formatDateTime(value?: Date | string | null): string {
  if (!value) {
    return '-'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateTimeFormatter.format(date)
}

function formatStorageLocationType(type: number | undefined, t: (key: string) => string): string {
  switch (type) {
    case 0:
      return t('Редагування')
    case 1:
      return t('Розміщення')
    case 2:
      return t('Замовлення постачання')
    case 3:
      return t('Переміщення')
    default:
      return t('Невідомо')
  }
}

function formatStorageLocationQty(row: ProductStorageLocationHistory): string {
  if (typeof row.Qty !== 'number') {
    return '-'
  }

  if (row.AdditionType === 1) {
    return `-${formatAmount(Math.abs(row.Qty))}`
  }

  if (typeof row.AdditionType === 'number') {
    return `+${formatAmount(Math.abs(row.Qty))}`
  }

  return formatAmount(row.Qty)
}

function getProductGroupsFromProduct(product: Product): ProductGroup[] {
  return (product.ProductProductGroups || []).reduce<ProductGroup[]>((groups, relation) => {
    if (!relation.Deleted && relation.ProductGroup && !relation.ProductGroup.Deleted) {
      groups.push(relation.ProductGroup)
    }

    return groups
  }, [])
}

function mergeProductGroups(...collections: ProductGroup[][]): ProductGroup[] {
  const groupsByKey = new Map<string, ProductGroup>()

  collections.flat().forEach((group) => {
    const key = getProductGroupKey(group)

    if (!key) {
      return
    }

    groupsByKey.set(key, {
      ...groupsByKey.get(key),
      ...group,
    })
  })

  return [...groupsByKey.values()]
}

function getProductGroupKey(group: ProductGroup): string {
  if (group.NetUid) {
    return `net:${group.NetUid}`
  }

  if (typeof group.Id === 'number') {
    return `id:${group.Id}`
  }

  return group.Name ? `name:${group.Name}` : ''
}

function getProductGroupLabel(group?: ProductGroup | null): string {
  if (!group) {
    return ''
  }

  return group.FullName || group.Name || group.NetUid || (typeof group.Id === 'number' ? String(group.Id) : '')
}

function formatRuleType(type: number | undefined): string {
  switch (type) {
    case 0:
      return 'Списати по вазі'
    case 1:
      return 'Списати по ціні'
    case 2:
      return 'Списати по календарю'
    default:
      return 'Невідомий тип'
  }
}

function getDateRangeError(dateFrom: string, dateTo: string, t: (key: string) => string): string | null {
  if (!dateFrom || !dateTo) {
    return t('Вкажіть дату початку та дату завершення')
  }

  if (dateFrom > dateTo) {
    return t('Дата початку не може бути пізнішою за дату завершення')
  }

  return null
}

function formatRuleLocale(locale: string | undefined): string {
  switch (locale) {
    case 'uk':
      return 'Україна'
    case 'pl':
      return 'Польща'
    default:
      return 'Невідомий регіон'
  }
}

function getProductWriteOffRuleKey(rule: ProductWriteOffRule): string {
  if (rule.NetUid) {
    return `net:${rule.NetUid}`
  }

  if (typeof rule.Id === 'number') {
    return `id:${rule.Id}`
  }

  return [
    'scope',
    rule.RuleLocale || '',
    rule.RuleType ?? '',
    rule.Product?.NetUid || rule.ProductId || '',
    rule.ProductGroup?.NetUid || rule.ProductGroupId || '',
  ].join(':')
}

function upsertProductWriteOffRule(rows: ProductWriteOffRule[], nextRule: ProductWriteOffRule): ProductWriteOffRule[] {
  const nextKey = getProductWriteOffRuleKey(nextRule)

  if (!nextKey) {
    return rows.concat(nextRule)
  }

  const existingIndex = rows.findIndex((row) => getProductWriteOffRuleKey(row) === nextKey)

  if (existingIndex === -1) {
    return rows.concat(nextRule)
  }

  return rows.map((row, index) => (index === existingIndex ? nextRule : row))
}
