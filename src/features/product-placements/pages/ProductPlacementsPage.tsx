import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { notifications } from '@mantine/notifications'
import {
  CircleAlert,
  Download,
  FileInput as FileInputIcon,
  RotateCcw,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { useDebouncedValue } from '@mantine/hooks'
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  formatUrlCsvParam,
  readInitialUrlSearchParams,
  readUrlCsvParam,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { getProductForPlacements } from '../../products/api/productsApi'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import {
  exportProductPlacements,
  exportReturnedProductPlacements,
  getProductPlacements,
  getProductPlacementStorages,
  submitReturnedProductPlacements,
  uploadProductPlacementFile,
} from '../api/productPlacementsApi'
import type {
  ProductPlacementRow,
  ProductPlacementsExportDocument,
  ProductPlacementStorageLocation,
} from '../types'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import {
  buildStorageOptions,
  displayValue,
  formatAmount,
  formatDateTime,
  getDefaultDateTo,
  getFilterError,
  getProductName,
  getResponsibleName,
  getStorageIds,
  getVendorCode,
  parseStorageIds,
  type PlacementImportForm,
  PLACEMENTS_TABLE_DEFAULT_LAYOUT,
  type PlacementsListState,
  SEARCH_DEBOUNCE_MS,
  toEndOfDayIso,
} from './productPlacementsHelpers'
import './product-placements-page.css'

const LazyProductPlacementImportModal = lazy(() =>
  import('./ProductPlacementsModals').then((module) => ({
    default: module.ProductPlacementImportModal,
  })),
)
const LazyReturnedProductsModal = lazy(() =>
  import('./ProductPlacementsModals').then((module) => ({
    default: module.ReturnedProductsModal,
  })),
)
const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)
const LazyProductCardModal = lazy(() =>
  import('../../products/components/ProductCardModal').then((module) => ({
    default: module.ProductCardModal,
  })),
)

function useProductPlacementsPageModel({
  canExport,
  canImport,
}: {
  canExport: boolean
  canImport: boolean
}) {
  const { t } = useI18n()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultDateTo] = useState(getDefaultDateTo)
  const [storages, setStorages] = useValueState<ProductPlacementStorageLocation[]>([])
  const [selectedStorageIds, setSelectedStorageIds] = useValueState<string[]>(() =>
    readUrlCsvParam(initialSearchParams, 'storages'),
  )
  const [dateTo, setDateTo] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'to', defaultDateTo),
  )
  const [searchDraft, setSearchDraft] = useValueState(() => initialSearchParams.get('q') || '')
  const [debouncedSearchDraft] = useDebouncedValue(searchDraft, SEARCH_DEBOUNCE_MS)
  const searchValue = debouncedSearchDraft.trim()
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const allStorageIds = useMemo(() => getStorageIds(storages), [storages])
  const isAllStoragesSelected =
    allStorageIds.length > 0 &&
    selectedStorageIds.length === allStorageIds.length &&
    allStorageIds.every((id) => selectedStorageIds.includes(id))

  useUrlQuerySync({
    storages:
      storages.length === 0
        ? formatUrlCsvParam(selectedStorageIds)
        : isAllStoragesSelected
          ? null
          : formatUrlCsvParam(selectedStorageIds),
    to: dateTo !== defaultDateTo ? dateTo : null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [listState, setListState] = useValueState<PlacementsListState>({
    isLoading: false,
    placements: [],
    total: undefined,
  })
  const [error, setError] = useValueState<string | null>(null)
  const [isLoadingStorages, setLoadingStorages] = useValueState(true)
  const [downloadDocument, setDownloadDocument] = useValueState<ProductPlacementsExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const [importModalOpened, setImportModalOpened] = useValueState(false)
  const [importError, setImportError] = useValueState<string | null>(null)
  const [isUploading, setUploading, tryStartUploading] = useBusyState()
  const [returnModalOpened, setReturnModalOpened] = useValueState(false)
  const [returnError, setReturnError] = useValueState<string | null>(null)
  const [returnedRows, setReturnedRows] = useValueState<ProductPlacementRow[]>([])
  const [lastImportStorageId, setLastImportStorageId] = useValueState<number | null>(null)
  const [isSubmittingReturned, setSubmittingReturned, tryStartSubmittingReturned] = useBusyState()
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const { isLoading, placements, total } = listState
  const selectedStorageIdNumbers = useMemo(
    () => parseStorageIds(selectedStorageIds),
    [selectedStorageIds],
  )
  const offset = (page - 1) * pageSize
  const filterError = getFilterError(dateTo, selectedStorageIds)
  const storageOptions = useMemo(() => buildStorageOptions(storages), [storages])
  const canMoveForward =
    typeof total === 'number' ? page * pageSize < total : placements.length === pageSize
  const columns = useProductPlacementColumns(setProductCardNetId)
  const toolbarLeft = useMemo(
    () => (
      <Text size="xs" c="dimmed">
        {searchValue ? `${t('пошук')}: ${searchValue}` : ''}
      </Text>
    ),
    [searchValue, t],
  )

  const resetPlacements = useCallback(() => {
    setListState({
      isLoading: false,
      placements: [],
      total: undefined,
    })
  }, [setListState])

  useEffect(() => {
    let cancelled = false

    async function loadStorages() {
      setLoadingStorages(true)
      setError(null)

      try {
        const nextStorages = await getProductPlacementStorages()

        if (!cancelled) {
          setStorages(nextStorages)
          setSelectedStorageIds((currentStorageIds) => {
            const nextStorageIds = getStorageIds(nextStorages)

            if (currentStorageIds.length > 0) {
              const availableIds = new Set(nextStorageIds)
              const retainedIds = currentStorageIds.filter((storageId) => availableIds.has(storageId))

              return retainedIds.length > 0 ? retainedIds : nextStorageIds
            }

            return nextStorageIds
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setStorages([])
          setSelectedStorageIds([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити склади'))
        }
      } finally {
        if (!cancelled) {
          setLoadingStorages(false)
        }
      }
    }

    void loadStorages()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setError, setLoadingStorages, setSelectedStorageIds, setStorages, t])

  useEffect(() => {
    if (filterError) {
      resetPlacements()
      return
    }

    let cancelled = false

    async function loadPlacements() {
      setListState((currentState) => ({
        ...currentState,
        isLoading: true,
      }))
      setError(null)

      try {
        const response = await getProductPlacements({
          limit: pageSize,
          offset,
          storageIds: selectedStorageIdNumbers,
          to: toEndOfDayIso(dateTo),
          value: searchValue,
        })

        if (!cancelled) {
          setListState({
            isLoading: false,
            placements: response.Items,
            total: response.Total,
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setListState({
            isLoading: false,
            placements: [],
            total: undefined,
          })
          setError(
            loadError instanceof Error ? loadError.message : t('Не вдалося завантажити розміщення'),
          )
        }
      }
    }

    void loadPlacements()

    return () => {
      cancelled = true
    }
  }, [
    dateTo,
    filterError,
    offset,
    pageSize,
    reloadKey,
    resetPlacements,
    searchValue,
    selectedStorageIdNumbers,
    setError,
    setListState,
    t,
  ])

  async function handleExport() {
    if (!canExport) {
      return
    }

    if (!tryStartExporting()) {
      return
    }
    setError(null)

    try {
      const document = await exportProductPlacements()

      setDownloadDocument(document)
      setDownloadModalOpened(true)
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати експорт'))
    } finally {
      setExporting(false)
    }
  }

  async function handleImport(form: PlacementImportForm) {
    if (!canImport) {
      return
    }

    if (!form.file) {
      setImportError(t('Оберіть файл для імпорту'))
      return
    }

    const storageId = Number(form.storageId)

    if (!Number.isFinite(storageId)) {
      setImportError(t('Оберіть склад для імпорту'))
      return
    }

    if (form.StartRow > form.EndRow) {
      setImportError(t('Кінцевий рядок має бути не меншим за початковий'))
      return
    }

    if (!tryStartUploading()) {
      return
    }
    setImportError(null)

    try {
      const formData = new FormData()
      formData.append('file', form.file)
      formData.append('storageId', JSON.stringify(storageId))
      formData.append(
        'parseConfiguration',
        JSON.stringify({
          ColumnPlacement: form.ColumnPlacement,
          ColumnQty: form.ColumnQty,
          ColumnVendorCode: form.ColumnVendorCode,
          EndRow: form.EndRow,
          StartRow: form.StartRow,
        }),
      )

      const result = await uploadProductPlacementFile(formData)

      setLastImportStorageId(storageId)
      setImportModalOpened(false)
      setPage(1)
      reload()

      if (result.ReturnedProducts.length > 0) {
        setReturnedRows(result.ReturnedProducts)
        setReturnModalOpened(true)
      } else {
        notifications.show({
          color: 'green',
          message: t('Файл розміщень завантажено'),
        })
      }
    } catch (uploadError) {
      setImportError(
        uploadError instanceof Error
          ? uploadError.message
          : t('Не вдалося завантажити файл розміщень'),
      )
    } finally {
      setUploading(false)
    }
  }

  async function handleSubmitReturned() {
    if (!canImport || returnedRows.length === 0) {
      return
    }

    const rowStorageId = Number(returnedRows[0]?.StorageId || returnedRows[0]?.Storage?.Id)
    const storageId = Number.isFinite(rowStorageId) && rowStorageId > 0
      ? rowStorageId
      : (lastImportStorageId ?? 0)

    if (!Number.isFinite(storageId) || storageId <= 0) {
      setReturnError(t('Не вдалося визначити склад для повторного імпорту'))
      return
    }

    if (!tryStartSubmittingReturned()) {
      return
    }
    setReturnError(null)

    try {
      const result = await submitReturnedProductPlacements({
        items: returnedRows.map((row) => ({
          placement: row.Placement?.trim() || '',
          qty: Number(row.Qty) || 0,
          vendorCode: row.VendorCode?.trim() || row.Product?.VendorCode?.trim() || '',
        })),
        storageId,
      })

      if (result.ReturnedProducts.length > 0) {
        setReturnedRows(result.ReturnedProducts)
      } else {
        setReturnModalOpened(false)
        setReturnedRows([])
        reload()
        notifications.show({
          color: 'green',
          message: t('Повернені позиції оновлено'),
        })
      }
    } catch (submitError) {
      setReturnError(
        submitError instanceof Error
          ? submitError.message
          : t('Не вдалося оновити повернені позиції'),
      )
    } finally {
      setSubmittingReturned(false)
    }
  }

  async function handleExportReturned() {
    if (!canExport || returnedRows.length === 0) {
      return
    }

    if (!tryStartExporting()) {
      return
    }
    setReturnError(null)

    try {
      const document = await exportReturnedProductPlacements(returnedRows)

      setDownloadDocument(document)
      setDownloadModalOpened(true)
    } catch (exportError) {
      setReturnError(
        exportError instanceof Error
          ? exportError.message
          : t('Не вдалося сформувати імпортний експорт'),
      )
    } finally {
      setExporting(false)
    }
  }

  function updateSearch(nextSearchValue: string) {
    setPage(1)
    setSearchDraft(nextSearchValue)
  }

  function resetFilters() {
    setDateTo(defaultDateTo)
    setSearchDraft('')
    setSelectedStorageIds(getStorageIds(storages))
    setPage(1)
  }

  function updateReturnedPlacement(index: number, placement: string) {
    setReturnedRows((currentRows) =>
      currentRows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, Placement: placement } : row,
      ),
    )
  }

  function updateReturnedQty(index: number, qty: number | string) {
    const nextQty = typeof qty === 'number' ? qty : Number(qty)

    setReturnedRows((currentRows) =>
      currentRows.map((row, rowIndex) =>
        rowIndex === index
          ? {
              ...row,
              Qty: Number.isFinite(nextQty) ? nextQty : 0,
            }
          : row,
      ),
    )
  }

  return {
    canExport,
    canImport,
    canMoveForward,
    columns,
    dateTo,
    downloadDocument,
    downloadModalOpened,
    error,
    filterError,
    importError,
    importModalOpened,
    isExporting,
    isLoading,
    isLoadingStorages,
    isSubmittingReturned,
    isUploading,
    page,
    pageSize,
    placements,
    productCardNetId,
    returnError,
    returnModalOpened,
    returnedRows,
    searchDraft,
    selectedStorageIds,
    storageOptions,
    toolbarLeft,
    handleExport,
    handleExportReturned,
    handleImport,
    handleSubmitReturned,
    reload,
    resetFilters,
    setDateTo,
    setDownloadModalOpened,
    setImportError,
    setImportModalOpened,
    setPage,
    setPageSize,
    setProductCardNetId,
    setReturnError,
    setReturnModalOpened,
    setSelectedStorageIds,
    updateReturnedPlacement,
    updateReturnedQty,
    updateSearch,
  }
}

export function ProductPlacementsPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.ProductPlacements.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду розміщень товарів')}
      </Alert>
    )
  }

  return <ProductPlacementsPageContent />
}

function ProductPlacementsPageContent() {
  const { can } = usePermissions()
  const model = useProductPlacementsPageModel({
    canExport: can(PermissionKeys.ProductPlacements.Document.Export),
    canImport: can(PermissionKeys.ProductPlacements.File.Import),
  })

  return <ProductPlacementsPageView model={model} />
}

function ProductPlacementsPageView({
  model,
}: {
  model: ReturnType<typeof useProductPlacementsPageModel>
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    canExport,
    canImport,
    canMoveForward,
    columns,
    dateTo,
    downloadDocument,
    downloadModalOpened,
    error,
    filterError,
    importError,
    importModalOpened,
    isExporting,
    isLoading,
    isLoadingStorages,
    isSubmittingReturned,
    isUploading,
    page,
    pageSize,
    placements,
    productCardNetId,
    returnError,
    returnModalOpened,
    returnedRows,
    searchDraft,
    selectedStorageIds,
    storageOptions,
    toolbarLeft,
    handleExport,
    handleExportReturned,
    handleImport,
    handleSubmitReturned,
    reload,
    resetFilters,
    setDateTo,
    setDownloadModalOpened,
    setImportError,
    setImportModalOpened,
    setPage,
    setPageSize,
    setProductCardNetId,
    setReturnError,
    setReturnModalOpened,
    setSelectedStorageIds,
    updateReturnedPlacement,
    updateReturnedQty,
    updateSearch,
  } = model
  const noStorages = !isLoadingStorages && storageOptions.length === 0

  return (
    <Stack className="product-placements-page" gap={8}>
      <Card className="app-data-card product-placements-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-placements-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-placements-filter-row">
            <AppDateInput
              label={t('До')}
              type="date"
              value={dateTo}
              w={150}
              onChange={(event) => {
                setPage(1)
                setDateTo(event.currentTarget.value)
              }}
            />
            <CheckboxMultiSelect
              searchable
              data={storageOptions}
              disabled={isLoadingStorages || storageOptions.length === 0}
              label={t('Склади')}
              maxDropdownHeight={320}
              placeholder={isLoadingStorages ? t('Завантаження') : t('Оберіть склади')}
              value={selectedStorageIds}
              onChange={(value) => {
                setPage(1)
                setSelectedStorageIds(value)
              }}
            />
            <TextInput
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Код або назва товару')}
              value={searchDraft}
              className="product-placements-search"
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button
                  variant="default"
                  color="gray"
                  aria-label={t('Скинути')}
                  onClick={resetFilters}
                  className="product-placements-toolbar-caption-action"
                  title={t('Скинути')}
                  leftSection={<RotateCcw size={17} />}
                >
                  {t('Скинути')}
                </Button>
              </Tooltip>
              {canImport && (
                <Tooltip label={t('Імпорт')}>
                  <Button
                    aria-label={t('Імпорт')}
                    color="gray"
                    disabled={storageOptions.length === 0}
                    variant="default"
                    onClick={() => setImportModalOpened(true)}
                    className="product-placements-toolbar-caption-action"
                    title={t('Імпорт')}
                    leftSection={<FileInputIcon size={18} />}
                  >
                    {t('Імпорт')}
                  </Button>
                </Tooltip>
              )}
              {canExport && (
                <Tooltip label={t('Експорт')}>
                  <Button
                    aria-label={t('Експорт')}
                    color="gray"
                    loading={isExporting}
                    variant="default"
                    onClick={handleExport}
                    className="product-placements-toolbar-caption-action"
                    title={t('Експорт')}
                    leftSection={<Download size={18} />}
                  >
                    {t('Експорт')}
                  </Button>
                </Tooltip>
              )}
              <Paginator
                hasNext={canMoveForward}
                isLoading={isLoading || isLoadingStorages}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(nextPageSize) => {
                  setPage(1)
                  setPageSize(nextPageSize)
                }}
                onRefresh={() => reload()}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            {canImport && returnedRows.length > 0 && (
              <Button
                color="brand"
                variant="filled"
                size="sm"
                className="app-filter-primary-action"
                leftSection={<TriangleAlert size={16} />}
                styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
                onClick={() => setReturnModalOpened(true)}
              >
                {t('Не пройдені товари')}
              </Button>
            )}
          </Group>
        </div>

        {(error || filterError || noStorages) && (
          <Alert
            className="product-placements-page__alert"
            color={filterError && !noStorages ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {noStorages ? t('Складів не знайдено') : filterError || error}
          </Alert>
        )}

        <div className="product-placements-page__table">
          <DataTable
            columns={columns}
            data={placements}
            defaultLayout={PLACEMENTS_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Розміщень не знайдено')}
            getRowId={(placement, index) =>
              String(
                placement.NetUid ||
                  placement.Id ||
                  `${placement.VendorCode || ''}-${placement.StorageId || ''}-${index}`,
              )
            }
            height="100%"
            isLoading={isLoading || isLoadingStorages}
            layoutVersion="product-placements-table-2"
            loadingText={t('Завантаження розміщень')}
            minWidth={980}
            showLayoutControls
            tableId="product-placements"
            toolbarLeft={toolbarLeft}
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      </Card>

      {canImport && importModalOpened ? (
        <Suspense fallback={null}>
          <LazyProductPlacementImportModal
            error={importError}
            isUploading={isUploading}
            opened
            storageOptions={storageOptions}
            onClose={() => {
              setImportModalOpened(false)
              setImportError(null)
            }}
            onSubmit={handleImport}
          />
        </Suspense>
      ) : null}

      {canImport && returnModalOpened ? (
        <Suspense fallback={null}>
          <LazyReturnedProductsModal
            canExport={canExport}
            canSubmit={canImport}
            error={returnError}
            isExporting={isExporting}
            isSubmitting={isSubmittingReturned}
            opened
            rows={returnedRows}
            onChangePlacement={updateReturnedPlacement}
            onChangeQty={updateReturnedQty}
            onClose={() => {
              setReturnModalOpened(false)
              setReturnError(null)
            }}
            onExport={handleExportReturned}
            onOpenProductCard={setProductCardNetId}
            onSubmit={handleSubmitReturned}
          />
        </Suspense>
      ) : null}

      {canExport && downloadModalOpened ? (
        <Suspense fallback={null}>
          <LazyDocumentExportModal
            document={downloadDocument}
            opened
            title={t('Документи розміщень')}
            onClose={() => setDownloadModalOpened(false)}
          />
        </Suspense>
      ) : null}

      {productCardNetId ? (
        <Suspense fallback={null}>
          <LazyProductCardModal
            loadProduct={getProductForPlacements}
            productNetId={productCardNetId}
            onClose={() => setProductCardNetId(null)}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function useProductPlacementColumns(
  onOpenProductCard: (productNetId: string) => void,
): DataTableColumn<ProductPlacementRow>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenProductCard })

  useEffect(() => {
    handlersRef.current = { onOpenProductCard }
  })

  return useMemo<DataTableColumn<ProductPlacementRow>[]>(
    () => [
      {
        id: 'created',
        header: t('Створено'),
        width: 150,
        minWidth: 132,
        accessor: (row) => row.Created,
        cell: (row) => (
          <Text size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
            {formatDateTime(row.Created)}
          </Text>
        ),
      },
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 150,
        minWidth: 122,
        accessor: getVendorCode,
        cell: (row) =>
          renderVendorCodeCell(row, (netId) => handlersRef.current.onOpenProductCard(netId)),
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 320,
        minWidth: 240,
        accessor: getProductName,
        cell: (row) =>
          renderProductNameCell(row, (netId) => handlersRef.current.onOpenProductCard(netId)),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 112,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => (
          <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
            {formatAmount(row.Qty)}
          </Text>
        ),
      },
      {
        id: 'placement',
        header: t('Розміщення'),
        width: 360,
        minWidth: 240,
        accessor: (row) => row.Placement,
        cell: (row) => (
          <Text lineClamp={2} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
            {displayValue(row.Placement)}
          </Text>
        ),
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 190,
        minWidth: 150,
        accessor: (row) => row.Storage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.Storage?.Name)} />,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 170,
        minWidth: 140,
        accessor: getResponsibleName,
        cell: (row) => <TableChip tone="warning" value={displayValue(getResponsibleName(row))} />,
      },
    ],
    [t],
  )
}

function renderVendorCodeCell(
  row: ProductPlacementRow,
  onOpenProductCard: (productNetId: string) => void,
) {
  const netId = row.Product?.NetUid
  const code = displayValue(getVendorCode(row))

  return netId ? (
    <Anchor
      c="dark.6"
      component="button"
      fw={600}
      style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}
      type="button"
      underline="always"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      <TableChip tone="product" value={code} />
    </Anchor>
  ) : (
    <TableChip tone="product" value={code} />
  )
}

function renderProductNameCell(
  row: ProductPlacementRow,
  onOpenProductCard: (productNetId: string) => void,
) {
  const netId = row.Product?.NetUid
  const name = displayValue(getProductName(row))

  return netId ? (
    <Anchor
      c="dark.6"
      component="button"
      lineClamp={2}
      size="sm"
      type="button"
      underline="always"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      {name}
    </Anchor>
  ) : (
    <Text size="sm" lineClamp={2}>
      {name}
    </Text>
  )
}
