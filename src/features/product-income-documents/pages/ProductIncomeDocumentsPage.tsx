import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Button,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { ChevronRight, CircleAlert, ExternalLink, Eye, Layers, RotateCcw, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { toDateTimeQuery } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { AppModal } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import type { MovementHistoryProduct } from '../../../shared/ui/product-movement-history/ProductMovementHistoryDrawers'
import { assortmentMovementRequestPaths } from '../../../shared/ui/product-movement-history/productMovementHistoryRequestPaths'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { usePermissions } from '../../auth/usePermissions'
import { getProductCapitalizationForIncomeDocuments } from '../../product-capitalizations/api/productCapitalizationsApi'
import type { ProductCapitalization } from '../../product-capitalizations/types'
import {
  exportProductIncomeDocument,
  getProductIncomeDocuments,
  getProductIncomeInfo,
  getProductIncomeInfoForRemainings,
  getProductIncomeRemainings,
} from '../api/productIncomeDocumentsApi'
import {
  mapDocumentRow,
  type DocumentRow,
} from '../productIncomeDocumentRows'
import type {
  ProductIncomeDocument,
  ProductIncomeDocumentsExportDocument,
  RemainingConsignment,
} from '../types'
import {
  displayValue,
  DOCUMENTS_TABLE_DEFAULT_LAYOUT,
  type DocumentsListState,
  FILTER_STORAGE_KEY,
  formatDateTime,
  formatMoney,
  getCapitalizationNetUid,
  getDefaultFilters,
  getEntityName,
  getFilterError,
  getPrimaryProductIncomeSourceLink,
  mergeProductIncomeInfo,
  PAGE_SIZE,
  readStoredFilters,
  writeStoredFilters,
} from './productIncomeDocumentsHelpers'
import './product-income-documents-page.css'

const LazyProductIncomeDocumentDrawer = lazy(() =>
  import('./ProductIncomeDocumentDrawer').then((module) => ({
    default: module.ProductIncomeDocumentDrawer,
  })),
)
const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)
const LazyProductMovementHistoryDrawer = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementHistoryDrawers').then((module) => ({
    default: module.ProductMovementHistoryDrawer,
  })),
)
const LazyProductStorageLocationHistoryDrawer = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementHistoryDrawers').then((module) => ({
    default: module.ProductStorageLocationHistoryDrawer,
  })),
)

function useProductIncomeDocumentsPageModel({
  canExportDocument,
  canExportMovement,
  canOpenDetails,
  canOpenMovement,
  canOpenRemainings,
  canOpenStorageHistory,
}: {
  canExportDocument: boolean
  canExportMovement: boolean
  canOpenDetails: boolean
  canOpenMovement: boolean
  canOpenRemainings: boolean
  canOpenStorageHistory: boolean
}) {
  const { t } = useI18n()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFilters] = useState(() => getDefaultFilters())
  const restoredFilters = useMemo(() => readStoredFilters(), [])
  const initialQuery = initialSearchParams.get('q') ?? restoredFilters.value
  const [documentsState, setDocumentsState] = useValueState<DocumentsListState>({
    documents: [],
    isLoading: false,
    total: undefined,
  })
  const [dateFrom, setDateFrom] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'from', restoredFilters.from),
  )
  const [dateTo, setDateTo] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'to', restoredFilters.to),
  )
  const [searchDraft, setSearchDraft] = useValueState(initialQuery)
  const [searchValue, setSearchValue] = useValueState(initialQuery.trim())
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))

  useUrlQuerySync({
    from: dateFrom !== defaultFilters.from ? dateFrom : null,
    to: dateTo !== defaultFilters.to ? dateTo : null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(PAGE_SIZE)
  const [error, setError] = useValueState<string | null>(null)
  const [optionsDocument, setOptionsDocument] = useValueState<ProductIncomeDocument | null>(null)
  const [selectedDocument, setSelectedDocument] = useValueState<ProductIncomeDocument | null>(null)
  const [movementHistoryProduct, setMovementHistoryProduct] = useValueState<MovementHistoryProduct | null>(null)
  const [storageLocationHistoryProduct, setStorageLocationHistoryProduct] = useValueState<MovementHistoryProduct | null>(null)
  const [documentInfoError, setDocumentInfoError] = useValueState<string | null>(null)
  const [detailMode, setDetailMode] = useValueState<'view' | 'remainings'>('view')
  const [isLoadingDocumentInfo, setLoadingDocumentInfo] = useValueState(false)
  const [capitalization, setCapitalization] = useValueState<ProductCapitalization | null>(null)
  const [isLoadingCapitalization, setLoadingCapitalization] = useValueState(false)
  const [capitalizationError, setCapitalizationError] = useValueState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ProductIncomeDocumentsExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [exportingNetId, setExportingNetId] = useValueState<string | null>(null)
  const [remainings, setRemainings] = useValueState<RemainingConsignment[]>([])
  const [remainingsError, setRemainingsError] = useValueState<string | null>(null)
  const [isLoadingRemainings, setLoadingRemainings] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const remainingsRequestRef = useRef(0)
  const capitalizationRequestRef = useRef(0)
  const infoRequestRef = useRef(0)
  const exportRequestRef = useRef(0)
  const { documents, isLoading, total } = documentsState
  const offset = (page - 1) * pageSize
  const filterError = getFilterError(dateFrom, dateTo)
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : documents.length === pageSize
  const totalPages =
    typeof total === 'number' && total > 0
      ? Math.max(1, Math.ceil(total / pageSize))
      : page + (canMoveForward ? 1 : 0)
  const openOptions = useCallback(
    (document: ProductIncomeDocument) => {
      setOptionsDocument(document)
    },
    [setOptionsDocument],
  )
  const loadCapitalization = useCallback(
    (capitalizationNetUid: string) => {
      const requestId = capitalizationRequestRef.current + 1
      capitalizationRequestRef.current = requestId
      setCapitalization(null)
      setCapitalizationError(null)
      setLoadingCapitalization(true)

      async function run() {
        try {
          const detail = await getProductCapitalizationForIncomeDocuments(capitalizationNetUid)

          if (capitalizationRequestRef.current === requestId) {
            setCapitalization(detail)
          }
        } catch (loadError) {
          if (capitalizationRequestRef.current === requestId) {
            setCapitalizationError(
              loadError instanceof Error ? loadError.message : t('Не вдалося завантажити деталі оприбуткування'),
            )
          }
        } finally {
          if (capitalizationRequestRef.current === requestId) {
            setLoadingCapitalization(false)
          }
        }
      }

      void run()
    },
    [setCapitalization, setCapitalizationError, setLoadingCapitalization, t],
  )
  const loadDocumentInfo = useCallback(
    (document: ProductIncomeDocument, options: { loadCapitalizationDetail: boolean; scope: 'details' | 'remainings' }) => {
      const requestId = infoRequestRef.current + 1
      infoRequestRef.current = requestId
      const isCurrentInfoRequest = () => infoRequestRef.current === requestId
      setDocumentInfoError(null)

      if (!document.NetUid) {
        setLoadingDocumentInfo(false)
        return
      }

      setLoadingDocumentInfo(true)

      async function run(netUid: string) {
        try {
          const info = options.scope === 'remainings'
            ? await getProductIncomeInfoForRemainings(netUid)
            : await getProductIncomeInfo(netUid)

          if (isCurrentInfoRequest()) {
            const detailedDocument = mergeProductIncomeInfo(document, info)

            setSelectedDocument((current) =>
              current && current.NetUid === netUid ? mergeProductIncomeInfo(current, info) : current,
            )

            if (options.loadCapitalizationDetail) {
              const capitalizationNetUid = getCapitalizationNetUid(detailedDocument)

              if (capitalizationNetUid) {
                loadCapitalization(capitalizationNetUid)
              }
            }
          }
        } catch (loadError) {
          if (isCurrentInfoRequest()) {
            setDocumentInfoError(
              loadError instanceof Error ? loadError.message : t('Не вдалося завантажити деталі документа приходу'),
            )
          }
        } finally {
          if (isCurrentInfoRequest()) {
            setLoadingDocumentInfo(false)
          }
        }
      }

      void run(document.NetUid)
    },
    [loadCapitalization, setDocumentInfoError, setLoadingDocumentInfo, setSelectedDocument, t],
  )
  const openOverview = useCallback(
    (document: ProductIncomeDocument) => {
      if (!canOpenDetails) {
        return
      }
      remainingsRequestRef.current += 1
      capitalizationRequestRef.current += 1
      setOptionsDocument(null)
      setDetailMode('view')
      setSelectedDocument(document)
      setRemainings([])
      setRemainingsError(null)
      setDocumentInfoError(null)
      setCapitalization(null)
      setCapitalizationError(null)

      const capitalizationNetUid = getCapitalizationNetUid(document)

      if (capitalizationNetUid) {
        loadCapitalization(capitalizationNetUid)
      }

      loadDocumentInfo(document, { loadCapitalizationDetail: !capitalizationNetUid, scope: 'details' })
    },
    [
      canOpenDetails,
      loadCapitalization,
      loadDocumentInfo,
      setCapitalization,
      setCapitalizationError,
      setDetailMode,
      setDocumentInfoError,
      setOptionsDocument,
      setRemainings,
      setRemainingsError,
      setSelectedDocument,
    ],
  )
  const fetchRemainings = useCallback(
    (document: ProductIncomeDocument) => {
      if (!document.NetUid) {
        setRemainings([])
        setRemainingsError(t('Документ приходу не має NetUid для завантаження залишків по партіях'))
        return
      }

      const requestId = remainingsRequestRef.current + 1
      remainingsRequestRef.current = requestId
      setLoadingRemainings(true)
      setRemainingsError(null)

      async function run(netUid: string) {
        try {
          const nextRemainings = await getProductIncomeRemainings(netUid)

          if (remainingsRequestRef.current === requestId) {
            setRemainings(nextRemainings)
          }
        } catch (loadError) {
          if (remainingsRequestRef.current === requestId) {
            setRemainings([])
            setRemainingsError(
              loadError instanceof Error ? loadError.message : t('Не вдалося завантажити залишки по партіях'),
            )
          }
        } finally {
          if (remainingsRequestRef.current === requestId) {
            setLoadingRemainings(false)
          }
        }
      }

      void run(document.NetUid)
    },
    [setLoadingRemainings, setRemainings, setRemainingsError, t],
  )
  const openRemainings = useCallback(
    (document: ProductIncomeDocument) => {
      if (!canOpenRemainings) {
        return
      }
      capitalizationRequestRef.current += 1
      setOptionsDocument(null)
      setDetailMode('remainings')
      setSelectedDocument(document)
      setRemainings([])
      setRemainingsError(null)
      setDocumentInfoError(null)
      setCapitalization(null)
      setCapitalizationError(null)
      loadDocumentInfo(document, { loadCapitalizationDetail: false, scope: 'remainings' })
      fetchRemainings(document)
    },
    [
      canOpenRemainings,
      fetchRemainings,
      loadDocumentInfo,
      setCapitalization,
      setCapitalizationError,
      setDetailMode,
      setDocumentInfoError,
      setOptionsDocument,
      setRemainings,
      setRemainingsError,
      setSelectedDocument,
    ],
  )
  const rows = useMemo(() => documents.map(mapDocumentRow), [documents])
  const columns = useProductIncomeDocumentColumns({
    canExport: canExportDocument,
    exportingNetId,
    onExport: handleExport,
    onOpen: openOptions,
  })

  useEffect(() => {
    writeStoredFilters({
      from: dateFrom,
      to: dateTo,
      value: searchValue,
    })
  }, [dateFrom, dateTo, searchValue])

  useEffect(() => {
    if (filterError) {
      setDocumentsState({
        documents: [],
        isLoading: false,
        total: undefined,
      })
      return
    }

    let cancelled = false

    async function loadDocuments() {
      setDocumentsState((currentState) => ({
        ...currentState,
        isLoading: true,
      }))
      setError(null)

      try {
        const response = await getProductIncomeDocuments({
          from: toDateTimeQuery(dateFrom, 'start'),
          limit: pageSize,
          offset,
          to: toDateTimeQuery(dateTo, 'end'),
          value: searchValue,
        })

        if (!cancelled) {
          setDocumentsState({
            documents: response.Items,
            isLoading: false,
            total: response.Total,
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setDocumentsState({
            documents: [],
            isLoading: false,
            total: undefined,
          })
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити документи приходу'))
        }
      }
    }

    void loadDocuments()

    return () => {
      cancelled = true
    }
  }, [dateFrom, dateTo, filterError, offset, pageSize, reloadKey, searchValue, setDocumentsState, setError, t])

  async function handleExport(document: ProductIncomeDocument) {
    if (!canExportDocument || !document.NetUid) {
      return
    }

    const requestId = exportRequestRef.current + 1
    exportRequestRef.current = requestId
    const isDrawerDocument = selectedDocument?.NetUid === document.NetUid
    setExportingNetId(document.NetUid)
    if (isDrawerDocument) {
      setDocumentInfoError(null)
    } else {
      setError(null)
    }

    try {
      const nextDocument = await exportProductIncomeDocument(document.NetUid)

      if (exportRequestRef.current === requestId) {
        setDownloadDocument(nextDocument)
        setDownloadModalOpened(true)
      }
    } catch (exportError) {
      if (exportRequestRef.current === requestId) {
        const message = exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ')

        if (isDrawerDocument) {
          setDocumentInfoError(message)
        } else {
          setError(message)
        }
      }
    } finally {
      if (exportRequestRef.current === requestId) {
        setExportingNetId(null)
      }
    }
  }

  function clearTransientSelection() {
    exportRequestRef.current += 1
    setExportingNetId(null)
    setDownloadModalOpened(false)
    setOptionsDocument(null)
    setMovementHistoryProduct(null)
    setStorageLocationHistoryProduct(null)
    closeDetails()
  }

  function updateSearch(nextSearchValue: string) {
    clearTransientSelection()
    setPage(1)
    setSearchDraft(nextSearchValue)
    setSearchValue(nextSearchValue.trim())
  }

  function resetFilters() {
    clearTransientSelection()
    setDateFrom(defaultFilters.from)
    setDateTo(defaultFilters.to)
    setSearchDraft('')
    setSearchValue('')
    setPage(1)
    window.localStorage.removeItem(FILTER_STORAGE_KEY)
  }

  function closeDetails() {
    remainingsRequestRef.current += 1
    capitalizationRequestRef.current += 1
    infoRequestRef.current += 1
    setDetailMode('view')
    setSelectedDocument(null)
    setDocumentInfoError(null)
    setLoadingDocumentInfo(false)
    setRemainings([])
    setRemainingsError(null)
    setLoadingRemainings(false)
    setCapitalization(null)
    setCapitalizationError(null)
    setLoadingCapitalization(false)
  }

  return {
    capitalization,
    capitalizationError,
    canExportDocument,
    canExportMovement,
    canOpenDetails,
    canOpenMovement,
    canOpenRemainings,
    canOpenStorageHistory,
    columns,
    dateFrom,
    dateTo,
    detailMode,
    documentInfoError,
    downloadDocument,
    downloadModalOpened,
    error,
    exportingNetId,
    filterError,
    isLoading,
    isLoadingCapitalization,
    isLoadingDocumentInfo,
    isLoadingRemainings,
    movementHistoryProduct,
    optionsDocument,
    page,
    pageSize,
    remainings,
    remainingsError,
    rows,
    searchDraft,
    selectedDocument,
    storageLocationHistoryProduct,
    totalPages,
    clearTransientSelection,
    closeDetails,
    handleExport,
    openOptions,
    openOverview,
    openRemainings,
    reload,
    resetFilters,
    setDateFrom,
    setDateTo,
    setDownloadModalOpened,
    setMovementHistoryProduct,
    setOptionsDocument,
    setPage,
    setPageSize,
    setStorageLocationHistoryProduct,
    updateSearch,
  }
}

export function ProductIncomeDocumentsPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.ProductIncomeDocuments.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду прихідних накладних')}
      </Alert>
    )
  }

  return <ProductIncomeDocumentsPageContent />
}

function ProductIncomeDocumentsPageContent() {
  const { can } = usePermissions()
  const model = useProductIncomeDocumentsPageModel({
    canExportDocument: can(PermissionKeys.ProductIncomeDocuments.Document.Export),
    canExportMovement: can(PermissionKeys.ProductsAssortment.Movement.Export),
    canOpenDetails: can(PermissionKeys.ProductIncomeDocuments.Document.OpenDetails),
    canOpenMovement: can(PermissionKeys.ProductsAssortment.Movement.Open),
    canOpenRemainings: can(PermissionKeys.ProductIncomeDocuments.Document.OpenRemainings),
    canOpenStorageHistory: can(PermissionKeys.ProductsAssortment.StorageHistory.Open),
  })

  return <ProductIncomeDocumentsPageView model={model} />
}

function ProductIncomeDocumentsPageView({ model }: { model: ReturnType<typeof useProductIncomeDocumentsPageModel> }) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    capitalization,
    capitalizationError,
    canExportDocument,
    canExportMovement,
    canOpenDetails,
    canOpenMovement,
    canOpenRemainings,
    canOpenStorageHistory,
    columns,
    dateFrom,
    dateTo,
    detailMode,
    documentInfoError,
    downloadDocument,
    downloadModalOpened,
    error,
    exportingNetId,
    filterError,
    isLoading,
    isLoadingCapitalization,
    isLoadingDocumentInfo,
    isLoadingRemainings,
    movementHistoryProduct,
    optionsDocument,
    page,
    pageSize,
    remainings,
    remainingsError,
    rows,
    searchDraft,
    selectedDocument,
    storageLocationHistoryProduct,
    totalPages,
    clearTransientSelection,
    closeDetails,
    handleExport,
    openOptions,
    openOverview,
    openRemainings,
    reload,
    resetFilters,
    setDateFrom,
    setDateTo,
    setDownloadModalOpened,
    setMovementHistoryProduct,
    setOptionsDocument,
    setPage,
    setPageSize,
    setStorageLocationHistoryProduct,
    updateSearch,
  } = model

  return (
    <Stack className="product-income-documents-page" gap={8}>
      <Card className="app-data-card product-income-documents-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-income-documents-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-income-documents-filter-row">
            <ToolbarDateRangeFilter from={dateFrom} to={dateTo} onChange={({ from, to }) => { clearTransientSelection(); setPage(1); setDateFrom(from); setDateTo(to) }} />
            <TextInput
              size="sm"
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Номер, постачальник або коментар')}
              value={searchDraft}
              className="product-income-documents-search-filter"
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button variant="default" size="sm" leftSection={<RotateCcw size={16} />} onClick={resetFilters}>
                  {t('Скинути')}
                </Button>
              </Tooltip>
              <Paginator
                isLoading={isLoading}
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={(nextPage) => {
                  clearTransientSelection()
                  setPage(nextPage)
                }}
                onPageSizeChange={(nextPageSize) => {
                  clearTransientSelection()
                  setPage(1)
                  setPageSize(nextPageSize)
                }}
                onRefresh={() => {
                  clearTransientSelection()
                  reload()
                }}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          </Group>
        </div>

        {(error || filterError) && (
          <Alert
            className="product-income-documents-page__alert"
            color={filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {filterError || error}
          </Alert>
        )}

        <div className="product-income-documents-page__table">
          <DataTable
            columns={columns}
            data={rows}
            defaultLayout={DOCUMENTS_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Документів не знайдено')}
            getRowId={(row, index) => String(row.document.NetUid || row.document.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-income-documents-table-2"
            loadingText={t('Завантаження документів')}
            minWidth={1440}
            showLayoutControls
            tableId="product-income-documents"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={(row) => openOptions(row.document)}
          />
        </div>
      </Card>

      {optionsDocument ? (
        <ProductIncomeOptionsModal
          canOpenDetails={canOpenDetails}
          canOpenRemainings={canOpenRemainings}
          document={optionsDocument}
          onClose={() => setOptionsDocument(null)}
          onOverview={openOverview}
          onRemainings={openRemainings}
        />
      ) : null}

      {selectedDocument ? (
        <Suspense fallback={null}>
          <LazyProductIncomeDocumentDrawer
            canExport={canExportDocument}
            canOpenMovement={canOpenMovement}
            canOpenRemainings={canOpenRemainings}
            canOpenStorageHistory={canOpenStorageHistory}
            capitalization={capitalization}
            capitalizationError={capitalizationError}
            detailMode={detailMode}
            documentInfoError={documentInfoError}
            document={selectedDocument}
            exportingNetId={exportingNetId}
            isLoadingCapitalization={isLoadingCapitalization}
            isLoadingDocumentInfo={isLoadingDocumentInfo}
            isLoadingRemainings={isLoadingRemainings}
            remainings={remainings}
            remainingsError={remainingsError}
            onClose={closeDetails}
            onExport={handleExport}
            onLoadRemainings={openRemainings}
            onOpenMovementHistory={setMovementHistoryProduct}
            onOpenStorageLocationHistory={setStorageLocationHistoryProduct}
          />
        </Suspense>
      ) : null}

      {movementHistoryProduct ? (
        <Suspense fallback={null}>
          <LazyProductMovementHistoryDrawer
            canExport={canExportMovement}
            opened
            product={movementHistoryProduct}
            requestPaths={assortmentMovementRequestPaths}
            onClose={() => setMovementHistoryProduct(null)}
          />
        </Suspense>
      ) : null}

      {storageLocationHistoryProduct ? (
        <Suspense fallback={null}>
          <LazyProductStorageLocationHistoryDrawer
            opened
            product={storageLocationHistoryProduct}
            requestPath="/products/placements/history/assortment/all/filtered"
            onClose={() => setStorageLocationHistoryProduct(null)}
          />
        </Suspense>
      ) : null}

      {downloadModalOpened ? (
        <Suspense fallback={null}>
          <LazyDocumentExportModal
            document={downloadDocument}
            opened
            title={t('Документ приходу')}
            onClose={() => setDownloadModalOpened(false)}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function ProductIncomeOptionsModal({
  canOpenDetails,
  canOpenRemainings,
  document,
  onClose,
  onOverview,
  onRemainings,
}: {
  canOpenDetails: boolean
  canOpenRemainings: boolean
  document: ProductIncomeDocument | null
  onClose: () => void
  onOverview: (document: ProductIncomeDocument) => void
  onRemainings: (document: ProductIncomeDocument) => void
}) {
  const { t } = useI18n()
  const row = document ? mapDocumentRow(document) : null
  const primarySourceLink = document ? getPrimaryProductIncomeSourceLink(document) : null

  return (
    <AppModal
      centered
      className="app-modal--actions"
      opened={Boolean(document)}
      size={496}
      title={document ? (
        <div className="app-modal-action-title">
          <span>{displayValue(row?.type)}</span>
          <TableChip tone="document" value={`№ ${displayValue(document.Number)}`} />
        </div>
      ) : t('Виберіть опцію')}
      onClose={onClose}
    >
      {document && (
        <Stack className="app-modal-actions" gap="xs">
          {primarySourceLink && (
            <Button
              component={Link}
              fullWidth
              justify="flex-start"
              color="dark"
              size="md"
              leftSection={
                <span className="app-action-icon">
                  <ExternalLink size={20} color="var(--mantine-color-gray-7)" />
                </span>
              }
              to={primarySourceLink}
              rightSection={<ChevronRight size={16} />}
              variant="subtle"
            >
              {t('Відкрити джерело')}
            </Button>
          )}
          {canOpenDetails ? (
            <Button
              fullWidth
              justify="flex-start"
              color="dark"
              size="md"
              leftSection={
                <span className="app-action-icon">
                  <Eye size={20} color="var(--mantine-color-gray-7)" />
                </span>
              }
              variant="subtle"
              onClick={() => onOverview(document)}
              rightSection={<ChevronRight size={16} />}
            >
              {t('Деталі документа')}
            </Button>
          ) : null}
          {canOpenRemainings ? (
            <Button
              disabled={!document.NetUid}
              fullWidth
              justify="flex-start"
              color="dark"
              size="md"
              leftSection={
                <span className="app-action-icon">
                  <Layers size={20} color="var(--mantine-color-gray-7)" />
                </span>
              }
              variant="subtle"
              onClick={() => onRemainings(document)}
              rightSection={<ChevronRight size={16} />}
            >
              {t('Залишки за партіями')}
            </Button>
          ) : null}
        </Stack>
      )}
    </AppModal>
  )
}

function useProductIncomeDocumentColumns({
  canExport,
  exportingNetId,
  onExport,
  onOpen,
}: {
  canExport: boolean
  exportingNetId: string | null
  onExport: (document: ProductIncomeDocument) => void
  onOpen: (document: ProductIncomeDocument) => void
}): DataTableColumn<DocumentRow>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onExport, onOpen })

  useEffect(() => {
    handlersRef.current = { onExport, onOpen }
  })

  return useMemo<DataTableColumn<DocumentRow>[]>(
    () => [
      {
        id: 'fromDate',
        header: t('Дата'),
        width: 150,
        minWidth: 132,
        accessor: (row) => row.document.FromDate,
        cell: (row) => formatDateTime(row.document.FromDate),
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 132,
        minWidth: 112,
        accessor: (row) => row.document.Number,
        cell: (row) => <TableChip tone="document" value={displayValue(row.document.Number)} />,
      },
      {
        id: 'type',
        header: t('Тип'),
        width: 240,
        minWidth: 180,
        accessor: (row) => row.type,
        cell: (row) => displayValue(row.type),
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.amount,
        cell: (row) => <Text className="app-money" size="sm" ta="right">{formatMoney(row.amount)}</Text>,
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 96,
        minWidth: 82,
        accessor: (row) => row.currency,
        cell: (row) => <TableChip tone="source" value={displayValue(row.currency)} />,
      },
      {
        id: 'client',
        header: t('Постачальник / клієнт'),
        width: 260,
        minWidth: 200,
        accessor: (row) => row.client,
        cell: (row) => (
          <Text size="sm" title={displayValue(row.client)}>
            {displayValue(row.client)}
          </Text>
        ),
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.document.Storage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.document.Storage?.Name)} />,
      },
      {
        id: 'invoiceNumber',
        header: t('Інвойс'),
        width: 150,
        minWidth: 120,
        accessor: (row) => row.invNumber,
        cell: (row) => <TableChip tone="document" value={displayValue(row.invNumber)} />,
      },
      {
        id: 'invoiceDate',
        header: t('Дата інвойсу'),
        width: 150,
        minWidth: 132,
        accessor: (row) => row.invDate,
        cell: (row) => formatDateTime(row.invDate),
      },
      {
        id: 'specificationDate',
        header: t('Дата МД'),
        width: 150,
        minWidth: 132,
        accessor: (row) => row.specificationDate,
        cell: (row) => formatDateTime(row.specificationDate),
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 220,
        minWidth: 180,
        accessor: (row) => row.organization,
        cell: (row) => <TableChip tone="product" value={row.organization} />,
      },
      {
        id: 'state',
        header: t('Стан'),
        width: 116,
        minWidth: 96,
        accessor: (row) => row.docState,
        cell: (row) => <TableChip tone={row.docState === t('Виконано') ? 'success' : 'danger'} value={row.docState} />,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 160,
        minWidth: 132,
        accessor: (row) => getEntityName(row.document.User),
        cell: (row) => <TableChip tone="warning" value={displayValue(getEntityName(row.document.User))} />,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 240,
        minWidth: 180,
        accessor: (row) => row.comment || row.document.Comment,
        cell: (row) => (
          <Text size="sm" title={displayValue(row.comment || row.document.Comment)}>
            {displayValue(row.comment || row.document.Comment)}
          </Text>
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 96,
        minWidth: 88,
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (row) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <TableRowAction action="open" label={t('Відкрити')} onClick={() => handlersRef.current.onOpen(row.document)} />
            {canExport ? (
              <TableRowAction
                action="download"
                disabled={!row.document.NetUid}
                label={t('Експорт')}
                loading={exportingNetId === row.document.NetUid}
                onClick={() => handlersRef.current.onExport(row.document)}
              />
            ) : null}
          </Group>
        ),
      },
    ],
    [canExport, exportingNetId, t],
  )
}
