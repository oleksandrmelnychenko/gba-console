import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import {
  Alert,
  Button,
  Card,
  Group,
  Select,
  Stack,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { useLocation } from 'react-router-dom'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { hasExportDocumentUrl } from '../../../shared/documents/exportDocument'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { DocumentOutcomePaymentModal } from '../../document-outcome-payment/components/DocumentOutcomePaymentModal'
import type { DocumentOutcomePaymentSource } from '../../document-outcome-payment/types'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import {
  changeTaxFreeDocumentStatus,
  createTaxFreeCashflowArticle,
  getTaxFreeDocument,
  getTaxFreeDocuments,
  getTaxFreePrintDocument,
  printTaxFreeDocument,
  searchTaxFreeCarriers,
  updateTaxFreeDocument,
} from '../api/taxFreeDocumentsApi'
import { TaxFreeDocumentDrawer } from '../components/TaxFreeDocumentDrawer'
import {
  TaxFreeAccountingActionModal,
  TaxFreeDownloadDocumentModal,
  TaxFreePrintPreviewModal,
} from '../components/TaxFreeDocumentModals'
import { TaxFreePaymentFromTaxFreeModal } from '../components/TaxFreePaymentFromTaxFreeModal'
import { useTaxFreeDocumentColumns, useTaxFreeItemColumns } from '../hooks/useTaxFreeDocumentColumns'
import type { Statham, TaxFreeDocument, TaxFreePrintDocument } from '../types'
import { getTaxFreeStatusOptions } from '../utils'
import {
  buildCarrierOptions,
  buildTaxFreeOutcomeSource,
  DOCUMENTS_TABLE_DEFAULT_LAYOUT,
  type DocumentsListState,
  FILTER_STORAGE_KEY,
  getDefaultFilters,
  getDocumentKey,
  getFilterError,
  mapTaxFreeDocumentRow,
  mergeCarriers,
  readStoredFilters,
  type TaxFreeAccountingAction,
  type TaxFreeDocumentDrawerTab,
  writeStoredFilters,
} from '../utils/taxFreeDocumentsHelpers'
import './tax-free-documents-page.css'

function useTaxFreeDocumentsPageModel() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const location = useLocation()
  const { can } = usePermissions()
  const canOpenDetails = can(PermissionKeys.TaxFreeDocuments.Document.OpenDetails)
  const canEdit = can(PermissionKeys.TaxFreeDocuments.Document.Edit)
  const canChangeStatus = can(PermissionKeys.TaxFreeDocuments.Status.Change)
  const canPrint = can(PermissionKeys.TaxFreeDocuments.Document.Print)
  const canExport = can(PermissionKeys.TaxFreeDocuments.Document.Export)
  const canCreateIncome = can(PermissionKeys.TaxFreeDocuments.Accounting.CreateIncome)
  const canCreateOutcome = can(PermissionKeys.TaxFreeDocuments.Accounting.CreateOutcome)
  const canCreateCashflowArticle = can(PermissionKeys.FinancialAdministration.CashflowArticles.Article.Create)
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const defaultFilters = useMemo(() => getDefaultFilters(), [])
  const restoredFilters = useMemo(() => readStoredFilters(), [])
  const statusOptions = useMemo(() => getTaxFreeStatusOptions(), [])
  const statusOptionValues = useMemo(() => statusOptions.map((option) => option.value), [statusOptions])
  const initialSearch = initialUrlParams.has('q') ? (initialUrlParams.get('q') ?? '') : restoredFilters.value
  const [documentsState, setDocumentsState] = useValueState<DocumentsListState>({
    documents: [],
    isLoading: false,
    total: undefined,
  })
  const [dateFrom, setDateFrom] = useValueState(() => readUrlDateParam(initialUrlParams, 'from', restoredFilters.from))
  const [dateTo, setDateTo] = useValueState(() => readUrlDateParam(initialUrlParams, 'to', restoredFilters.to))
  const [statusValue, setStatusValue] = useValueState(() =>
    readUrlEnumParam(initialUrlParams, 'status', statusOptionValues, restoredFilters.status),
  )
  const [searchDraft, setSearchDraft] = useValueState(initialSearch)
  const [searchValue, setSearchValue] = useValueState(initialSearch)
  const [carrierSearch, setCarrierSearch] = useValueState('')
  const [carrierOptions, setCarrierOptions] = useValueState<Statham[]>([])
  const [selectedCarrierNetId, setSelectedCarrierNetId] = useValueState(() =>
    initialUrlParams.has('carrier') ? (initialUrlParams.get('carrier') ?? '') : restoredFilters.carrierNetId,
  )
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialUrlParams, 'page', 1))
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [error, setError] = useValueState<string | null>(null)
  const [selectedDocument, setSelectedDocument] = useValueState<TaxFreeDocument | null>(null)
  const [drawerTab, setDrawerTab] = useValueState<TaxFreeDocumentDrawerTab>('details')
  const [previewDocument, setPreviewDocument] = useValueState<TaxFreeDocument | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<TaxFreePrintDocument | null>(null)
  const [downloadSourceTitle, setDownloadSourceTitle] = useValueState('')
  const [accountingDocument, setAccountingDocument] = useValueState<TaxFreeDocument | null>(null)
  const [paymentAction, setPaymentAction] = useValueState<TaxFreeDocument | null>(null)
  const [outcomeSource, setOutcomeSource] = useValueState<DocumentOutcomePaymentSource | null>(null)
  const [printingId, setPrintingId] = useValueState<string | number | null>(null)
  const [downloadingId, setDownloadingId] = useValueState<string | number | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const { documents, isLoading, total } = documentsState
  const offset = (page - 1) * pageSize
  const filterError = getFilterError(dateFrom, dateTo)
  const selectedStatus = statusOptions.find((option) => option.value === statusValue)?.status ?? ''
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : documents.length === pageSize
  const rows = useMemo(() => documents.map(mapTaxFreeDocumentRow), [documents])

  useUrlQuerySync({
    from: dateFrom !== defaultFilters.from || dateTo !== defaultFilters.to ? dateFrom : null,
    to: dateFrom !== defaultFilters.from || dateTo !== defaultFilters.to ? dateTo : null,
    status: statusValue !== defaultFilters.status ? statusValue : null,
    q: searchValue.trim() || null,
    carrier: selectedCarrierNetId || null,
    page: page > 1 ? String(page) : null,
  })
  const openDocument = useCallback(
    async (document: TaxFreeDocument, tab: TaxFreeDocumentDrawerTab = 'details') => {
      if (!canOpenDetails || !document.NetUid) {
        return
      }

      setError(null)

      try {
        const loadedDocument = await getTaxFreeDocument(document.NetUid)

        if (loadedDocument) {
          setDrawerTab(tab)
          setSelectedDocument(loadedDocument)
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити Tax Free'))
      }
    },
    [canOpenDetails, setDrawerTab, setError, setSelectedDocument, t],
  )
  const openAccounting = useCallback(
    (document: TaxFreeDocument) => {
      if (!canCreateIncome && !canCreateOutcome) {
        return
      }

      setAccountingDocument(document)
    },
    [canCreateIncome, canCreateOutcome, setAccountingDocument],
  )
  const handleAccountingActionSelected = useCallback(
    (action: TaxFreeAccountingAction) => {
      if (!accountingDocument) {
        return
      }

      if (action === 'outcome') {
        if (!canCreateOutcome) {
          return
        }
        setOutcomeSource(buildTaxFreeOutcomeSource(accountingDocument))
      } else {
        if (!canCreateIncome) {
          return
        }
        setPaymentAction(accountingDocument)
      }

      setAccountingDocument(null)
    },
    [accountingDocument, canCreateIncome, canCreateOutcome, setAccountingDocument, setOutcomeSource, setPaymentAction],
  )
  const itemColumns = useTaxFreeItemColumns()
  const columns = useTaxFreeDocumentColumns({
    canChangeStatus,
    canCreateAccounting: canCreateIncome || canCreateOutcome,
    canExport,
    canOpenDetails,
    canPrint,
    downloadingId,
    onOpenCarrier: (document) => void openDocument(document),
    onOpenAccounting: openAccounting,
    onOpenDownload: downloadTaxFreeDocument,
    onOpenPreview: (document) => {
      if (canPrint) setPreviewDocument(document)
    },
    onOpenStatus: (document) => void openDocument(document, 'status'),
    onOpenView: (document) => void openDocument(document),
  })
  const carrierSelectOptions = useMemo(() => buildCarrierOptions(carrierOptions, selectedCarrierNetId), [
    carrierOptions,
    selectedCarrierNetId,
  ])
  useEffect(() => {
    writeStoredFilters({
      carrierNetId: selectedCarrierNetId,
      from: dateFrom,
      status: statusValue,
      to: dateTo,
      value: searchValue,
    })
  }, [dateFrom, dateTo, searchValue, selectedCarrierNetId, statusValue])

  useEffect(() => {
    let cancelled = false

    async function loadCarriers() {
      try {
        const nextCarriers = await searchTaxFreeCarriers(carrierSearch)

        if (!cancelled) {
          setCarrierOptions((currentCarriers) => mergeCarriers(currentCarriers, nextCarriers))
        }
      } catch {
        if (!cancelled) {
          setCarrierOptions([])
        }
      }
    }

    const timeoutId = window.setTimeout(() => {
      void loadCarriers()
    }, 250)

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
    }
  }, [carrierSearch, setCarrierOptions])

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
        const response = await getTaxFreeDocuments({
          from: dateFrom,
          limit: pageSize,
          offset,
          status: selectedStatus,
          stathamNetId: selectedCarrierNetId,
          to: dateTo,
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
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити Tax Free'))
        }
      }
    }

    void loadDocuments()

    return () => {
      cancelled = true
    }
  }, [
    dateFrom,
    dateTo,
    filterError,
    offset,
    pageSize,
    reloadKey,
    searchValue,
    selectedCarrierNetId,
    selectedStatus,
    setDocumentsState,
    setError,
    t,
  ])

  function updateSearch(nextSearchValue: string) {
    setPage(1)
    setSearchDraft(nextSearchValue)
    setSearchValue(nextSearchValue.trim())
  }

  function resetFilters() {
    const defaults = getDefaultFilters()

    setDateFrom(defaults.from)
    setDateTo(defaults.to)
    setStatusValue(defaults.status)
    setSearchDraft('')
    setSearchValue('')
    setSelectedCarrierNetId('')
    setPage(1)
    window.localStorage.removeItem(FILTER_STORAGE_KEY)
  }

  async function saveDocument(document: TaxFreeDocument) {
    if (!canEdit) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const updatedDocument = await updateTaxFreeDocument(document)

      setDocumentsState((currentState) => ({
        ...currentState,
        documents: currentState.documents.map((currentDocument) =>
          getDocumentKey(currentDocument) === getDocumentKey(updatedDocument) ? updatedDocument : currentDocument,
        ),
      }))
      setSelectedDocument(updatedDocument)
      notifications.show({ color: 'green', message: t('Tax Free оновлено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося оновити Tax Free'))
    } finally {
      setSaving(false)
    }
  }

  async function saveDocumentStatus(document: TaxFreeDocument) {
    if (!canChangeStatus) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const updatedDocument = await changeTaxFreeDocumentStatus(document)

      setDocumentsState((currentState) => ({
        ...currentState,
        documents: currentState.documents.map((currentDocument) =>
          getDocumentKey(currentDocument) === getDocumentKey(updatedDocument) ? updatedDocument : currentDocument,
        ),
      }))
      setSelectedDocument(updatedDocument)
      notifications.show({ color: 'green', message: t('Статус Tax Free оновлено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося оновити статус Tax Free'))
    } finally {
      setSaving(false)
    }
  }

  async function printDocument(document: TaxFreeDocument) {
    return runActionOnce('printDocument', async () => {
      const documentId = document.NetUid || document.Id

      if (!canPrint || !documentId) {
        return
      }

      setPrintingId(documentId)
      setError(null)

      try {
        const response = await printTaxFreeDocument(document)

        notifications.show({ color: 'green', message: response.Message || t('Tax Free відправлено на друк') })
        setPreviewDocument(null)
        reload()
      } catch (printError) {
        setError(printError instanceof Error ? printError.message : t('Не вдалося надрукувати Tax Free'))
      } finally {
        setPrintingId(null)
      }
    })
  }

  async function downloadTaxFreeDocument(document: TaxFreeDocument) {
    const documentId = document.NetUid || document.Id

    if (!canExport || !document.NetUid || !documentId) {
      notifications.show({ color: 'orange', message: t('Документ не має NetUid для формування файлів') })
      return
    }

    setDownloadingId(documentId)
    setError(null)

    try {
      const nextDocument = await getTaxFreePrintDocument(document.NetUid)

      if (!hasExportDocumentUrl(nextDocument)) {
        notifications.show({ color: 'orange', message: t('Документ не повернув посилання') })
        return
      }

      setDownloadSourceTitle(document.Number || String(documentId))
      setDownloadDocument(nextDocument)
      notifications.show({ color: 'green', message: t('Документ готовий') })
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t('Не вдалося сформувати документ'))
    } finally {
      setDownloadingId(null)
    }
  }

  return {
    canChangeStatus,
    canCreateCashflowArticle,
    canCreateIncome,
    canCreateOutcome,
    canEdit,
    canOpenDetails,
    canPrint,
    canMoveForward,
    accountingDocument,
    carrierSearch,
    carrierSelectOptions,
    columns,
    dateFrom,
    dateTo,
    downloadDocument,
    downloadSourceTitle,
    drawerTab,
    error,
    filterError,
    isLoading,
    isSaving,
    itemColumns,
    outcomeSource,
    page,
    pageSize,
    paymentAction,
    previewDocument,
    printingId,
    rows,
    searchDraft,
    selectedCarrierNetId,
    selectedDocument,
    statusOptions,
    statusValue,
    closeDetails: () => setSelectedDocument(null),
    closeDownload: () => setDownloadDocument(null),
    closeAccounting: () => setAccountingDocument(null),
    closeOutcome: () => setOutcomeSource(null),
    closePaymentAction: () => setPaymentAction(null),
    handleAccountingActionSelected,
    printDocument,
    reload,
    resetFilters,
    saveDocument,
    saveDocumentStatus,
    openDocument,
    setCarrierSearch,
    setDateFrom,
    setDateTo,
    setDrawerTab,
    setPage,
    setPageSize,
    setPreviewDocument,
    setSelectedCarrierNetId,
    setStatusValue,
    updateSearch,
  }
}

export function TaxFreeDocumentsPage() {
  const model = useTaxFreeDocumentsPageModel()

  return <TaxFreeDocumentsPageView model={model} />
}

function TaxFreeDocumentsPageView({ model }: { model: ReturnType<typeof useTaxFreeDocumentsPageModel> }) {
  const { t } = useI18n()
  const {
    accountingDocument,
    canChangeStatus,
    canMoveForward,
    canCreateCashflowArticle,
    canCreateIncome,
    canCreateOutcome,
    canEdit,
    canOpenDetails,
    canPrint,
    carrierSearch,
    carrierSelectOptions,
    columns,
    dateFrom,
    dateTo,
    downloadDocument,
    downloadSourceTitle,
    drawerTab,
    error,
    filterError,
    isLoading,
    isSaving,
    itemColumns,
    outcomeSource,
    page,
    pageSize,
    paymentAction,
    previewDocument,
    printingId,
    rows,
    searchDraft,
    selectedCarrierNetId,
    selectedDocument,
    statusOptions,
    statusValue,
    closeDownload,
    closeAccounting,
    closeDetails,
    closeOutcome,
    closePaymentAction,
    handleAccountingActionSelected,
    printDocument,
    reload,
    resetFilters,
    saveDocument,
    saveDocumentStatus,
    openDocument,
    setCarrierSearch,
    setDateFrom,
    setDateTo,
    setDrawerTab,
    setPage,
    setPageSize,
    setPreviewDocument,
    setSelectedCarrierNetId,
    setStatusValue,
    updateSearch,
  } = model

  return (
    <Stack className="tax-free-documents-page" gap={8}>
      <Card className="app-data-card tax-free-documents-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar tax-free-documents-filter-bar">
          <Group align="flex-end" gap={8} wrap="nowrap" className="app-filter-fields tax-free-documents-filter-row">
            <ToolbarDateRangeFilter from={dateFrom} to={dateTo} onChange={(range) => { setPage(1); setDateFrom(range.from); setDateTo(range.to) }} />
            <Select
              classNames={{ dropdown: 'tax-free-documents-toolbar-dropdown' }}
              comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
              clearable={false}
              data={statusOptions}
              label={t('Статус')}
              value={statusValue}
              onChange={(value) => {
                setPage(1)
                setStatusValue(value || 'all')
              }}
            />
            <Select
              classNames={{ dropdown: 'tax-free-documents-toolbar-dropdown' }}
              comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
              clearable
              data={carrierSelectOptions}
              label={t('Перевізник')}
              placeholder={t('Пошук перевізника')}
              searchable
              searchValue={carrierSearch}
              value={selectedCarrierNetId}
              onChange={(value) => {
                setPage(1)
                setSelectedCarrierNetId(value || '')
              }}
              onSearchChange={setCarrierSearch}
            />
            <TextInput
              leftSection={<Search size={16} />}
              label={t('Номер Tax Free')}
              placeholder={t('Введіть номер')}
              value={searchDraft}
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button aria-label={t('Скинути')} onClick={resetFilters} className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
              </Tooltip>
              <Paginator
                isLoading={isLoading}
                page={page}
                pageSize={pageSize}
                hasNext={canMoveForward}
                onPageChange={setPage}
                onPageSizeChange={(nextPageSize) => {
                  setPage(1)
                  setPageSize(nextPageSize)
                }}
                onRefresh={reload}
              />
            </div>
          </Group>
        </div>

        {(error || filterError) && (
          <Alert
            className="tax-free-documents-page__alert"
            color={filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {filterError || error}
          </Alert>
        )}

        <div className="tax-free-documents-page__table">
          <DataTable
            columns={columns}
            data={rows}
            defaultLayout={DOCUMENTS_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Tax Free не знайдено')}
            getRowId={(row, index) => String(row.document.NetUid || row.document.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="tax-free-documents-table-2"
            loadingText={t('Завантаження Tax Free')}
            minWidth={1540}
            showLayoutControls
            showDensityToggle={false}
            tableId="tax-free-documents"
            onRowClick={canOpenDetails ? (row) => void openDocument(row.document) : undefined}
          />
        </div>
      </Card>

      <TaxFreeDocumentDrawer
        activeTab={drawerTab}
        canChangeStatus={canChangeStatus}
        canEdit={canEdit}
        canPrint={canPrint}
        carrierOptions={carrierSelectOptions}
        document={selectedDocument}
        isSaving={isSaving}
        itemColumns={itemColumns}
        onCarrierSearch={setCarrierSearch}
        onClose={closeDetails}
        onPreview={(document) => {
          if (canPrint) setPreviewDocument(document)
        }}
        onSave={saveDocument}
        onSaveStatus={saveDocumentStatus}
        onTabChange={setDrawerTab}
      />

      <TaxFreePrintPreviewModal
        document={previewDocument}
        isPrinting={Boolean(printingId)}
        onClose={() => setPreviewDocument(null)}
        onPrint={printDocument}
      />

      <TaxFreeDownloadDocumentModal
        document={downloadDocument}
        title={downloadSourceTitle}
        onClose={closeDownload}
      />

      <TaxFreeAccountingActionModal
        canCreateIncome={canCreateIncome}
        canCreateOutcome={canCreateOutcome}
        document={accountingDocument}
        opened={Boolean(accountingDocument)}
        onClose={closeAccounting}
        onSelect={handleAccountingActionSelected}
      />

      <TaxFreePaymentFromTaxFreeModal
        document={canCreateIncome ? paymentAction : null}
        opened={canCreateIncome && Boolean(paymentAction)}
        onClose={closePaymentAction}
        onCreated={() => reload()}
      />

      <DocumentOutcomePaymentModal
        canCreateMovement={canCreateCashflowArticle}
        canSubmit={canCreateOutcome}
        createPaymentMovement={createTaxFreeCashflowArticle}
        opened={canCreateOutcome && Boolean(outcomeSource)}
        source={canCreateOutcome ? outcomeSource : null}
        onClose={closeOutcome}
        onCreated={() => reload()}
      />
    </Stack>
  )
}
