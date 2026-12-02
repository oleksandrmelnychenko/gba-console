import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Divider,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { AppDrawer } from "../../../shared/ui/AppDrawer"
import { AppModal, AppModalFooter } from "../../../shared/ui/AppModal"
import { notifications } from '@mantine/notifications'
import { Banknote, CircleAlert, Printer, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { useLocation } from 'react-router-dom'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate, SYNC_DATA_RANGE_START } from '../../../shared/date/dateTime'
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
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableRowAction, type TableRowActionKind } from '../../../shared/ui/table-row-action'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import {
  changeTaxFreeDocumentStatus,
  createTaxFreeCashflowArticle,
  getTaxFreeCarrier,
  getTaxFreeDocument,
  getTaxFreeDocuments,
  getTaxFreePrintDocument,
  printTaxFreeDocument,
  searchTaxFreeCarriers,
  updateTaxFreeDocument,
} from '../api/taxFreeDocumentsApi'
import { TaxFreePaymentFromTaxFreeModal } from '../components/TaxFreePaymentFromTaxFreeModal'
import type { Statham, StathamPassport, TaxFreeDocument, TaxFreeItem, TaxFreePrintDocument } from '../types'
import { TaxFreeStatus } from '../types'
import {
  getPersonName,
  getTaxFreeClient,
  getTaxFreeItemProduct,
  getTaxFreeResponsible,
  getTaxFreeStatusLabel,
  getTaxFreeStatusOptions,
} from '../utils'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import './tax-free-documents-page.css'

const FILTER_STORAGE_KEY = 'taxFreeDocumentFilters:v2'

const TAX_FREE_DOCUMENT_DETAILS_FORM_ID = 'tax-free-document-details-form'
const TAX_FREE_DOCUMENT_STATUS_FORM_ID = 'tax-free-document-status-form'

const DOCUMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['packListNumber', 'number'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const TAX_FREE_TABLE_CELL_STYLE = {
  display: 'block',
  lineHeight: '18px',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const

/* §5.1: numbers/codes/dates/sums render in mono 600. */
const TAX_FREE_TABLE_CELL_MONO_STYLE = {
  ...TAX_FREE_TABLE_CELL_STYLE,
  fontFamily: 'var(--font-mono)',
  fontWeight: 600,
  letterSpacing: 0,
} as const

const ITEMS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['index', 'vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

type TaxFreeDocumentRow = {
  carrier?: string
  client?: string
  document: TaxFreeDocument
  packListNumber?: string
  responsible?: string
  status?: string
}

type DocumentsListState = {
  documents: TaxFreeDocument[]
  isLoading: boolean
  total?: number
}

type StoredFilters = {
  carrierNetId: string
  from: string
  status: string
  to: string
  value: string
}

type TaxFreeStatusDateField = 'ClosedDate' | 'DateOfIssue' | 'DateOfPrint' | 'DateOfTabulation' | 'FormedDate' | 'ReturnedDate'
type TaxFreeAccountingAction = 'income' | 'outcome'
type TaxFreeDocumentDrawerTab = 'details' | 'status' | 'items'
type TaxFreeDocumentDetailsCarrierState = {
  carrierError: string | null
  isLoadingCarrier: boolean
  selectedCarrier: Statham | null
  selectedPassportId: string
}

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

function TaxFreeAccountingActionModal({
  canCreateIncome,
  canCreateOutcome,
  document,
  opened,
  onClose,
  onSelect,
}: {
  canCreateIncome: boolean
  canCreateOutcome: boolean
  document: TaxFreeDocument | null
  opened: boolean
  onClose: () => void
  onSelect: (action: TaxFreeAccountingAction) => void
}) {
  const { t } = useI18n()

  return (
    <AppModal className="app-compact-form"
      centered
      opened={opened}
      size={496}
      title={
        <span style={{ fontFamily: 'var(--font-mono)' }}>
          {document ? `${t('Tax Free')} ${document.Number || document.NetUid}` : t('Бухгалтерська дія')}
        </span>
      }
      onClose={onClose}
    >
      <Stack className="app-modal-actions" gap="xs">
        {canCreateIncome && <Button
          fullWidth
          justify="flex-start"
          color="dark"
          size="md"
          leftSection={
            <span className="app-action-icon">
              <Banknote size={20} color="var(--mantine-color-gray-7)" />
            </span>
          }
          variant="subtle"
          onClick={() => onSelect('income')}
        >
          {t('Прибутковий касовий ордер')}
        </Button>}
        {canCreateOutcome && <Button
          fullWidth
          justify="flex-start"
          color="dark"
          size="md"
          leftSection={
            <span className="app-action-icon">
              <Banknote size={20} color="var(--mantine-color-gray-7)" />
            </span>
          }
          variant="subtle"
          onClick={() => onSelect('outcome')}
        >
          {t('Видатковий касовий ордер')}
        </Button>}
      </Stack>
    </AppModal>
  )
}

function useTaxFreeDocumentColumns({
  canChangeStatus,
  canCreateAccounting,
  canExport,
  canOpenDetails,
  canPrint,
  downloadingId,
  onOpenCarrier,
  onOpenAccounting,
  onOpenDownload,
  onOpenPreview,
  onOpenStatus,
  onOpenView,
}: {
  canChangeStatus: boolean
  canCreateAccounting: boolean
  canExport: boolean
  canOpenDetails: boolean
  canPrint: boolean
  downloadingId: string | number | null
  onOpenCarrier: (document: TaxFreeDocument) => void
  onOpenAccounting: (document: TaxFreeDocument) => void
  onOpenDownload: (document: TaxFreeDocument) => void
  onOpenPreview: (document: TaxFreeDocument) => void
  onOpenStatus: (document: TaxFreeDocument) => void
  onOpenView: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<TaxFreeDocumentRow>[]>(
    () => [
      {
        accessor: (row) => row.packListNumber,
        cell: (row) => <TableChip tone="document" value={displayValue(row.packListNumber)} />,
        header: t('Номер пакувального'),
        id: 'packListNumber',
        width: 150,
      },
      {
        accessor: (row) => row.document.Number,
        cell: (row) => <TableChip tone="document" value={displayValue(row.document.Number)} />,
        header: t('Номер Tax Free'),
        id: 'number',
        width: 150,
      },
      {
        accessor: (row) => row.document.DateOfPrint,
        cell: (row) => <TaxFreeTableValue mono value={formatDateTime(row.document.DateOfPrint)} />,
        header: t('Дата Tax Free'),
        id: 'dateOfPrint',
        width: 150,
      },
      {
        accessor: (row) => row.document.TotalWithVatPl,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.TotalWithVatPl)} />,
        header: t('Сума з ПДВ, місцева валюта'),
        id: 'amountPln',
        width: 130,
      },
      {
        accessor: (row) => row.document.VatAmountPl,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.VatAmountPl)} />,
        header: t('ПДВ, місцева валюта'),
        id: 'vatPln',
        width: 120,
      },
      {
        accessor: (row) => row.document.TotalWithVat,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatMoney(row.document.TotalWithVat)} />,
        header: t('Сума з ПДВ EUR'),
        id: 'amountEur',
        width: 130,
      },
      {
        accessor: (row) => row.document.TotalNetWeight,
        align: 'right',
        cell: (row) => <TaxFreeTableValue mono value={formatAmount(row.document.TotalNetWeight)} />,
        header: t('Вага'),
        id: 'weight',
        width: 95,
      },
      {
        accessor: (row) => row.client,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.client)} />,
        header: t('Клієнт'),
        id: 'client',
        width: 160,
      },
      {
        accessor: (row) => row.carrier,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.carrier)} />,
        header: t('Перевізник'),
        id: 'carrier',
        width: 170,
      },
      {
        cell: (row) => canOpenDetails ? (
          <TaxFreeRowAction action="delivery" disabled={!row.document.Statham} label={t('Переглянути перевізника')} onClick={() => onOpenCarrier(row.document)} />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'carrierAction',
        width: 54,
      },
      {
        accessor: (row) => row.responsible,
        cell: (row) => <TaxFreeTableValue value={displayValue(row.responsible)} />,
        header: t('Відповідальний'),
        id: 'responsible',
        width: 150,
      },
      {
        accessor: (row) => row.status,
        cell: (row) => (
          <Badge className={`app-role-pill ${getStatusPillClass(row.document.TaxFreeStatus)}`} variant="light">
            {row.status || t('Невідомо')}
          </Badge>
        ),
        header: t('Статус'),
        id: 'status',
        width: 150,
      },
      {
        cell: (row) => canOpenDetails && canChangeStatus ? (
          <TaxFreeRowAction
            action="status"
            disabled={(row.document.TaxFreeStatus ?? TaxFreeStatus.NotFormed) < TaxFreeStatus.Printed}
            label={t('Панель статусів')}
            onClick={() => onOpenStatus(row.document)}
          />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'statusAction',
        width: 54,
      },
      {
        cell: (row) => {
          if (!canCreateAccounting) return null

          const availability = getTaxFreeAccountingAvailability(row.document, t)

          return (
            <TaxFreeRowAction
              action="payment"
              disabled={!availability.canOpen}
              label={availability.label}
              onClick={() => onOpenAccounting(row.document)}
            />
          )
        },
        enableSorting: false,
        header: '',
        id: 'accountingAction',
        width: 54,
      },
      {
        accessor: (row) => row.document.ClosedDate,
        cell: (row) => <TaxFreeTableValue mono value={formatDateTime(row.document.ClosedDate)} />,
        header: t('Дата закриття TF'),
        id: 'closedDate',
        width: 150,
      },
      {
        cell: (row) => canPrint ? (
          <TaxFreeRowAction
            action="print"
            disabled={row.document.TaxFreeStatus !== TaxFreeStatus.Formed}
            label={t('Попередній перегляд друку')}
            onClick={() => onOpenPreview(row.document)}
          />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'printAction',
        width: 54,
      },
      {
        cell: (row) => {
          if (!canExport) return null

          const documentId = row.document.NetUid || row.document.Id

          return (
            <TaxFreeRowAction
              action="download"
              disabled={!row.document.NetUid || downloadingId === documentId}
              label={t('Завантажити документи')}
              onClick={() => onOpenDownload(row.document)}
            />
          )
        },
        enableSorting: false,
        header: '',
        id: 'downloadAction',
        width: 54,
      },
      {
        cell: (row) => canOpenDetails ? (
          <TaxFreeRowAction action="details" label={t('Деталі')} onClick={() => onOpenView(row.document)} />
        ) : null,
        enableSorting: false,
        header: '',
        id: 'viewAction',
        width: 54,
      },
    ],
    [
      canChangeStatus,
      canCreateAccounting,
      canExport,
      canOpenDetails,
      canPrint,
      downloadingId,
      onOpenAccounting,
      onOpenCarrier,
      onOpenDownload,
      onOpenPreview,
      onOpenStatus,
      onOpenView,
      t,
    ],
  )
}

function useTaxFreeItemColumns() {
  const { t } = useI18n()

  return useMemo<DataTableColumn<TaxFreeItem>[]>(
    () => [
      {
        accessor: (row) => getTaxFreeItemProduct(row)?.VendorCode,
        header: t('Артикул'),
        id: 'vendorCode',
        width: 140,
      },
      {
        accessor: (row) => getTaxFreeItemProduct(row)?.Name,
        header: t('Товар'),
        id: 'productName',
        minWidth: 260,
      },
      {
        accessor: (row) => row.Qty,
        align: 'right',
        cell: (row) => formatAmount(row.Qty),
        header: t('Кількість'),
        id: 'qty',
        width: 120,
      },
      {
        accessor: (row) => row.TotalNetWeight,
        align: 'right',
        cell: (row) => formatAmount(row.TotalNetWeight),
        header: t('Вага'),
        id: 'weight',
        width: 100,
      },
      {
        accessor: (row) => row.UnitPriceWithVat,
        align: 'right',
        cell: (row) => formatMoney(row.UnitPriceWithVat),
        header: t('Ціна з ПДВ'),
        id: 'unitPriceWithVat',
        width: 130,
      },
      {
        accessor: (row) => row.TotalWithVat,
        align: 'right',
        cell: (row) => formatMoney(row.TotalWithVat),
        header: t('Разом EUR'),
        id: 'totalWithVat',
        width: 130,
      },
      {
        accessor: (row) => row.VatAmountPl,
        align: 'right',
        cell: (row) => formatMoney(row.VatAmountPl),
        header: t('ПДВ, місцева валюта'),
        id: 'vatAmountPl',
        width: 130,
      },
      {
        accessor: (row) => row.TotalWithVatPl,
        align: 'right',
        cell: (row) => formatMoney(row.TotalWithVatPl),
        header: t('Разом, місцева валюта'),
        id: 'totalWithVatPl',
        width: 130,
      },
    ],
    [t],
  )
}

/* Native title (§5: no per-cell Mantine <Tooltip>). */
function TaxFreeTableValue({ fw, mono, value }: { fw?: number; mono?: boolean; value: string }) {
  return (
    <Text
      component="span"
      fw={mono ? undefined : fw}
      style={mono ? TAX_FREE_TABLE_CELL_MONO_STYLE : TAX_FREE_TABLE_CELL_STYLE}
      title={value || undefined}
    >
      {value}
    </Text>
  )
}

/* Empty values render blank (§5), never a dash. */
function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  return String(value)
}

function TaxFreeDocumentDrawer({
  activeTab,
  canChangeStatus,
  canEdit,
  canPrint,
  carrierOptions,
  document,
  isSaving,
  itemColumns,
  onCarrierSearch,
  onClose,
  onPreview,
  onSave,
  onSaveStatus,
  onTabChange,
}: {
  activeTab: TaxFreeDocumentDrawerTab
  canChangeStatus: boolean
  canEdit: boolean
  canPrint: boolean
  carrierOptions: { label: string; value: string }[]
  document: TaxFreeDocument | null
  isSaving: boolean
  itemColumns: DataTableColumn<TaxFreeItem>[]
  onCarrierSearch: (value: string) => void
  onClose: () => void
  onPreview: (document: TaxFreeDocument) => void
  onSave: (document: TaxFreeDocument) => void
  onSaveStatus: (document: TaxFreeDocument) => void
  onTabChange: (tab: TaxFreeDocumentDrawerTab) => void
}) {
  const { t } = useI18n()
  const canAdvanceStatus = document ? canAdvanceTaxFreeStatus(document) : false

  return (
    <AppDrawer
      footer={
        document && activeTab === 'details' ? (
          <>
            <Button variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            {(canPrint || canEdit) && <Group gap="xs" wrap="nowrap">
              {canPrint && <Button
                disabled={document.TaxFreeStatus !== TaxFreeStatus.Formed}
                leftSection={<Printer size={17} />}
                variant="default"
                onClick={() => onPreview(document)}
              >
                {t('Друк')}
              </Button>}
              {canEdit && <Button
                form={TAX_FREE_DOCUMENT_DETAILS_FORM_ID}
                loading={isSaving}
                type="submit"
              >
                {t('Зберегти')}
              </Button>}
            </Group>}
          </>
        ) : document && activeTab === 'status' && canChangeStatus && canAdvanceStatus ? (
          <Button
            form={TAX_FREE_DOCUMENT_STATUS_FORM_ID}
            loading={isSaving}
            type="submit"
          >
            {t('Зберегти статус')}
          </Button>
        ) : undefined
      }
      opened={Boolean(document)}
      position="right"
      size="min(1100px, 100vw)"
      title={getDrawerTitle(document, t)}
      onClose={onClose}
    >
      {document && (
        <div>
          <div aria-label={t('Розділи документа Tax Free')} className="pill-tabs" role="tablist">
            {([
              { value: 'details', label: t('Деталі') },
              ...(canChangeStatus ? [{ value: 'status' as const, label: t('Статуси') }] : []),
              { value: 'items', label: t('Товари') },
            ] as const).map((tab) => (
              <button
                key={tab.value}
                type="button"
                className={`pill-tab${activeTab === tab.value ? ' is-active' : ''}`}
                aria-selected={activeTab === tab.value}
                role="tab"
                onClick={() => onTabChange(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === 'details' && (
            <TaxFreeDocumentDetailsTab
              key={getTaxFreeDocumentDetailsKey(document)}
              canEdit={canEdit}
              carrierOptions={carrierOptions}
              document={document}
              onCarrierSearch={onCarrierSearch}
              onSave={onSave}
            />
          )}

          {activeTab === 'status' && canChangeStatus && (
            <Box pt="md">
              <TaxFreeStatusPanel document={document} onSave={onSaveStatus} />
            </Box>
          )}

          {activeTab === 'items' && (
            <Box pt="md">
              <DataTable
                columns={itemColumns}
                data={document.TaxFreeItems || []}
                defaultLayout={ITEMS_TABLE_DEFAULT_LAYOUT}
                emptyText={t('Товарів не знайдено')}
                getRowId={(row, index) => String(row.NetUid || row.Id || index)}
                layoutVersion="tax-free-items-table-1"
                maxHeight="calc(100vh - 260px)"
                minWidth={1120}
                tableId="tax-free-document-items"
              />
            </Box>
          )}
        </div>
      )}
    </AppDrawer>
  )
}

function TaxFreeDocumentDetailsTab({
  canEdit,
  carrierOptions,
  document,
  onCarrierSearch,
  onSave,
}: {
  canEdit: boolean
  carrierOptions: { label: string; value: string }[]
  document: TaxFreeDocument
  onCarrierSearch: (value: string) => void
  onSave: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()
  const documentCarrierNetId = document.Statham?.NetUid || ''
  const documentPassportId = getTaxFreeDocumentPassportId(document)
  const [customCode, setCustomCode] = useValueState(document.CustomCode || '')
  const [amountPayedStatham, setAmountPayedStatham] = useValueState(getTaxFreeDocumentAmountPayedStatham(document))
  const [carrierState, setCarrierState] = useValueState<TaxFreeDocumentDetailsCarrierState>({
    carrierError: null,
    isLoadingCarrier: Boolean(documentCarrierNetId),
    selectedCarrier: document.Statham || null,
    selectedPassportId: documentPassportId,
  })
  const { carrierError, isLoadingCarrier, selectedCarrier, selectedPassportId } = carrierState
  const carrierNetId = selectedCarrier?.NetUid || ''
  const drawerCarrierOptions = useMemo(() => mergeCarrierSelectOption(carrierOptions, selectedCarrier), [
    carrierOptions,
    selectedCarrier,
  ])
  const passportOptions = useMemo(() => buildPassportOptions(selectedCarrier?.StathamPassports), [selectedCarrier])

  useEffect(() => {
    if (!documentCarrierNetId) {
      return
    }

    let cancelled = false
    const carrierNetId = documentCarrierNetId
    const carrierPassportId = documentPassportId

    async function loadCarrier() {
      try {
        const carrier = await getTaxFreeCarrier(carrierNetId)

        if (!cancelled) {
          setCarrierState((currentState) => {
            if (!carrier) {
              return {
                ...currentState,
                isLoadingCarrier: false,
              }
            }

            return {
              ...currentState,
              isLoadingCarrier: false,
              selectedCarrier: carrier,
              selectedPassportId: String(carrierPassportId || carrier.StathamPassports?.[0]?.Id || ''),
            }
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setCarrierState((currentState) => ({
            ...currentState,
            carrierError: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити паспортні дані перевізника'),
            isLoadingCarrier: false,
          }))
        }
      }
    }

    void loadCarrier()

    return () => {
      cancelled = true
    }
  }, [documentCarrierNetId, documentPassportId, setCarrierState, t])

  async function handleCarrierChange(netId: string | null) {
    if (!netId) {
      setCarrierState((currentState) => ({
        ...currentState,
        selectedCarrier: null,
        selectedPassportId: '',
      }))
      return
    }

    setCarrierState((currentState) => ({
      ...currentState,
      carrierError: null,
      isLoadingCarrier: true,
    }))

    try {
      const carrier = await getTaxFreeCarrier(netId)

      setCarrierState((currentState) => ({
        ...currentState,
        isLoadingCarrier: false,
        selectedCarrier: carrier,
        selectedPassportId: String(carrier?.StathamPassports?.[0]?.Id || ''),
      }))
    } catch (loadError) {
      setCarrierState((currentState) => ({
        ...currentState,
        carrierError: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перевізника'),
        isLoadingCarrier: false,
      }))
    }
  }

  function handleSave() {
    if (!canEdit) {
      return
    }

    const selectedPassport = selectedCarrier?.StathamPassports?.find((passport) => String(passport.Id) === selectedPassportId) || null
    const parsedAmount = Number(amountPayedStatham)

    onSave({
      ...document,
      AmountPayedStatham: Number.isFinite(parsedAmount) ? parsedAmount : document.AmountPayedStatham,
      CustomCode: customCode.trim(),
      Statham: selectedCarrier,
      StathamPassport: selectedPassport,
      StathamPassportId: selectedPassport?.Id || undefined,
    })
  }

  return (
    <Box
      component="form"
      id={TAX_FREE_DOCUMENT_DETAILS_FORM_ID}
      pt="md"
      onSubmit={(event) => {
        event.preventDefault()
        handleSave()
      }}
    >
      <Stack gap="md">
        <div className="app-detail-grid">
          <TaxFreeDetailField label={t('Статус')} value={getTaxFreeStatusLabel(document.TaxFreeStatus)} />
          <TaxFreeDetailField mono label={t('Дата підбиття')} value={formatDateTime(document.DateOfTabulation)} />
          <TaxFreeDetailField mono label={t('Пакувальний лист')} value={document.TaxFreePackList?.Number} />
          <TaxFreeDetailField label={t('Відповідальний')} value={getTaxFreeResponsible(document)} />
        </div>

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput disabled={!canEdit} label={t('Код')} value={customCode} onChange={(event) => setCustomCode(event.currentTarget.value)} />
          <TextInput
            classNames={{ input: 'app-money' }}
            disabled={!canEdit}
            label={t('Сума відправлення')}
            type="number"
            value={amountPayedStatham}
            onChange={(event) => setAmountPayedStatham(event.currentTarget.value)}
          />
          <Select
            clearable
            data={drawerCarrierOptions}
            disabled={!canEdit}
            label={t('Перевізник')}
            loading={isLoadingCarrier}
            searchable
            value={carrierNetId}
            onChange={handleCarrierChange}
            onSearchChange={onCarrierSearch}
          />
          <Select
            clearable
            data={passportOptions}
            disabled={!canEdit || !passportOptions.length}
            label={t('Паспорт перевізника')}
            value={selectedPassportId}
            onChange={(value) =>
              setCarrierState((currentState) => ({
                ...currentState,
                selectedPassportId: value || '',
              }))
            }
          />
        </SimpleGrid>

        {carrierError && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {carrierError}
          </Alert>
        )}

        <Divider />

        <div className="app-detail-grid">
          <TaxFreeDetailField label={t('Клієнт')} value={getTaxFreeClient(document)} />
          <TaxFreeDetailField mono label={t('Сума EUR')} value={formatMoney(document.TotalWithVat)} />
          <TaxFreeDetailField mono label={t('Сума, місцева валюта')} value={formatMoney(document.TotalWithVatPl)} />
          <TaxFreeDetailField mono label={t('ПДВ, місцева валюта')} value={formatMoney(document.VatAmountPl)} />
          <TaxFreeDetailField mono label={t('Вага')} value={formatAmount(document.TotalNetWeight)} />
          <TaxFreeDetailField
            mono
            label={t('Ставка ПДВ')}
            value={document.VatPercent ? `${document.VatPercent}%` : ''}
          />
        </div>
      </Stack>
    </Box>
  )
}

function TaxFreeStatusPanel({
  document,
  onSave,
}: {
  document: TaxFreeDocument
  onSave: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()
  const [dateValue, setDateValue] = useValueState(toDateTimeInputValue(new Date()))
  const nextStatus = getNextStatus(document.TaxFreeStatus)
  const nextStatusField = getStatusDateField(nextStatus)
  const canAdvanceStatus = canAdvanceTaxFreeStatus(document)

  function handleSave() {
    onSave({
      ...document,
      TaxFreeStatus: nextStatus,
      [nextStatusField]: new Date(dateValue).toISOString(),
    })
  }

  return (
    <Stack
      component="form"
      gap="md"
      id={TAX_FREE_DOCUMENT_STATUS_FORM_ID}
      onSubmit={(event) => {
        event.preventDefault()
        handleSave()
      }}
    >
      {canAdvanceStatus ? (
        <Card withBorder radius="sm" padding="md">
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <TaxFreeDetailField label={t('Наступний статус')} value={getTaxFreeStatusLabel(nextStatus)} />
              <AppDateInput
                label={t('Дата')}
                type="datetime-local"
                value={dateValue}
                onChange={(event) => setDateValue(event.currentTarget.value)}
              />
            </SimpleGrid>
          </Stack>
        </Card>
      ) : (
        <Alert color="gray" variant="light">
          {t('Зміна статусу доступна після друку документа')}
        </Alert>
      )}

      <Stack gap="xs">
        {getStatusTimeline(document).map((item) => (
          <Group key={item.status} justify="space-between" p="sm" bg={item.active ? 'orange-0' : 'gray.0'} style={{ borderRadius: 8 }}>
            <Text fw={item.active ? 700 : 500}>{getTaxFreeStatusLabel(item.status)}</Text>
            <Text size="sm" c="dimmed">
              {formatDateTime(item.date) || '---'}
            </Text>
          </Group>
        ))}
      </Stack>
    </Stack>
  )
}

function TaxFreeDownloadDocumentModal({
  document,
  title,
  onClose,
}: {
  document: TaxFreePrintDocument | null
  title: string
  onClose: () => void
}) {
  const { t } = useI18n()
  return (
    <DocumentExportModal
      document={document}
      emptyText={t('Документ не повернув посилання')}
      opened={Boolean(document)}
      title={title || t('Документи')}
      onClose={onClose}
    />
  )
}

function TaxFreePrintPreviewModal({
  document,
  isPrinting,
  onClose,
  onPrint,
}: {
  document: TaxFreeDocument | null
  isPrinting: boolean
  onClose: () => void
  onPrint: (document: TaxFreeDocument) => void
}) {
  const { t } = useI18n()

  return (
    <AppModal className="app-compact-form" centered opened={Boolean(document)} size="lg" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{`${t('Попередній перегляд')} ${document?.Number || ''}`}</span>} onClose={onClose}>
      {document && (
        <Stack gap="md">
          <Group justify="space-between">
            <Text fw={600}>{t('Ставка ПДВ')} 23%</Text>
            <Badge className={`app-role-pill ${getStatusPillClass(document.TaxFreeStatus)}`} variant="light">
              {getTaxFreeStatusLabel(document.TaxFreeStatus)}
            </Badge>
          </Group>

          <Table.ScrollContainer minWidth={620} mah={420}>
            <Table className="app-static-table" striped highlightOnHover withColumnBorders>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Назва')}</Table.Th>
                  <Table.Th ta="right">{t('Кількість')}</Table.Th>
                  <Table.Th ta="right">{t('Ціна')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(document.TaxFreeItems || []).map((item, index) => (
                  <Table.Tr key={item.NetUid || item.Id || index}>
                    <Table.Td>{getTaxFreeItemProduct(item)?.NamePL || getTaxFreeItemProduct(item)?.Name || ''}</Table.Td>
                    <Table.Td className="app-table-number" ta="right">{formatAmount(item.Qty)}</Table.Td>
                    <Table.Td className="app-table-number" ta="right">{formatMoney(item.UnitPriceWithVat)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>

          <AppModalFooter>
            <Button variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button leftSection={<Printer size={17} />} loading={isPrinting} onClick={() => onPrint(document)}>
              {t('Друк')}
            </Button>
          </AppModalFooter>
        </Stack>
      )}
    </AppModal>
  )
}

function TaxFreeRowAction({
  action,
  disabled,
  label,
  onClick,
}: {
  action: TableRowActionKind
  disabled?: boolean
  label: string
  onClick: () => void
}) {
  return (
    <TableRowAction
      action={action}
      disabled={disabled}
      label={label}
      onClick={onClick}
    />
  )
}

function TaxFreeDetailField({
  label,
  mono = false,
  value,
}: {
  label: string
  mono?: boolean
  value?: unknown
}) {
  return (
    <div className={`app-detail-field${mono ? ' is-mono' : ''}`}>
      <span>{label}</span>
      <strong>{displayValue(value)}</strong>
    </div>
  )
}

function buildTaxFreeOutcomeSource(document: TaxFreeDocument): DocumentOutcomePaymentSource {
  const client = document.TaxFreePackList?.Client

  return {
    amount: document.VatAmountPl || 0,
    clientName: getTaxFreeClient(document),
    clientNetId: client?.NetUid || '',
    documentDate: document.FormedDate || document.Created,
    documentNetId: document.NetUid || '',
    type: 'taxfree',
  }
}

function getTaxFreeAccountingAvailability(document: TaxFreeDocument, t: (key: string) => string) {
  const packList = document.TaxFreePackList

  if (!document.NetUid) {
    return {
      canOpen: false,
      label: t('Немає NetUid Tax Free'),
    }
  }

  if (!packList) {
    return {
      canOpen: false,
      label: t('Немає пакувального листа'),
    }
  }

  if (!packList.IsSent) {
    return {
      canOpen: false,
      label: t('Пакувальний лист не відправлено'),
    }
  }

  if (!packList.ClientId && !packList.Client?.Id && !packList.Client?.NetUid) {
    return {
      canOpen: false,
      label: t('Немає клієнта'),
    }
  }

  if (!packList.ClientAgreementId) {
    return {
      canOpen: false,
      label: t('Немає договору'),
    }
  }

  return {
    canOpen: true,
    label: t('Створити бухгалтерський документ'),
  }
}

function mapTaxFreeDocumentRow(document: TaxFreeDocument): TaxFreeDocumentRow {
  return {
    carrier: getPersonName(document.Statham),
    client: getTaxFreeClient(document),
    document,
    packListNumber: document.TaxFreePackList?.Number,
    responsible: getTaxFreeResponsible(document),
    status: getTaxFreeStatusLabel(document.TaxFreeStatus),
  }
}

function getDefaultFilters(): StoredFilters {
  const to = new Date()

  return {
    carrierNetId: '',
    from: SYNC_DATA_RANGE_START,
    status: 'all',
    to: formatLocalDate(to),
    value: '',
  }
}

function readStoredFilters(): StoredFilters {
  const defaults = getDefaultFilters()

  try {
    const parsedFilters = JSON.parse(window.localStorage.getItem(FILTER_STORAGE_KEY) || 'null') as Partial<StoredFilters> | null

    return {
      carrierNetId: parsedFilters?.carrierNetId || defaults.carrierNetId,
      from: parsedFilters?.from || defaults.from,
      status: parsedFilters?.status || defaults.status,
      to: parsedFilters?.to || defaults.to,
      value: parsedFilters?.value || defaults.value,
    }
  } catch {
    return defaults
  }
}

function writeStoredFilters(filters: StoredFilters) {
  window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(filters))
}

function getFilterError(from: string, to: string) {
  if (!from || !to) {
    return 'Оберіть початкову та кінцеву дату'
  }

  if (from > to) {
    return 'Початкова дата має бути не пізніше кінцевої'
  }

  return null
}

function buildCarrierOptions(carriers: Statham[], selectedCarrierNetId: string) {
  const options: Array<{ label: string; value: string }> = []

  for (const carrier of carriers) {
    if (!carrier.NetUid) {
      continue
    }

    options.push({
      label: getPersonName(carrier) || carrier.NetUid || '',
      value: carrier.NetUid || '',
    })
  }

  if (selectedCarrierNetId && !options.some((option) => option.value === selectedCarrierNetId)) {
    options.push({
      label: selectedCarrierNetId,
      value: selectedCarrierNetId,
    })
  }

  return options
}

function mergeCarrierSelectOption(options: { label: string; value: string }[], carrier?: Statham | null) {
  if (!carrier?.NetUid || options.some((option) => option.value === carrier.NetUid)) {
    return options
  }

  return [
    ...options,
    {
      label: getPersonName(carrier) || carrier.NetUid,
      value: carrier.NetUid,
    },
  ]
}

function buildPassportOptions(passports?: StathamPassport[]) {
  const options: Array<{ label: string; value: string }> = []

  for (const passport of passports || []) {
    if (!passport.Id) {
      continue
    }

    options.push({
      label: [passport.PassportSeria, passport.PassportNumber].filter(Boolean).join(' ') || String(passport.Id),
      value: String(passport.Id),
    })
  }

  return options
}

function mergeCarriers(currentCarriers: Statham[], nextCarriers: Statham[]) {
  const carriersById = new Map<string, Statham>()

  currentCarriers.forEach((carrier) => {
    if (carrier.NetUid) {
      carriersById.set(carrier.NetUid, carrier)
    }
  })
  nextCarriers.forEach((carrier) => {
    if (carrier.NetUid) {
      carriersById.set(carrier.NetUid, carrier)
    }
  })

  return [...carriersById.values()]
}

/* §4 status pill: green success, orange attention, gray neutral (no blue/cyan). */
function getStatusPillClass(status?: TaxFreeStatus): string {
  switch (status) {
    case TaxFreeStatus.Closed:
      return 'is-green'
    case TaxFreeStatus.Returned:
    case TaxFreeStatus.Formed:
      return 'is-orange'
    case TaxFreeStatus.Tabulated:
    case TaxFreeStatus.Printed:
    case TaxFreeStatus.NotFormed:
    default:
      return 'is-gray'
  }
}

function canAdvanceTaxFreeStatus(document: TaxFreeDocument): boolean {
  return (document.TaxFreeStatus ?? TaxFreeStatus.NotFormed) >= TaxFreeStatus.Printed
}

function getNextStatus(status?: TaxFreeStatus): TaxFreeStatus {
  const currentStatus = typeof status === 'number' ? status : TaxFreeStatus.NotFormed
  const nextStatus = currentStatus + 1

  return isTaxFreeStatus(nextStatus) ? nextStatus : TaxFreeStatus.Closed
}

function isTaxFreeStatus(status: number): status is TaxFreeStatus {
  return Object.values(TaxFreeStatus).includes(status as TaxFreeStatus)
}

function getStatusDateField(status: TaxFreeStatus): TaxFreeStatusDateField {
  switch (status) {
    case TaxFreeStatus.Formed:
      return 'DateOfIssue'
    case TaxFreeStatus.Printed:
      return 'DateOfPrint'
    case TaxFreeStatus.Tabulated:
      return 'DateOfTabulation'
    case TaxFreeStatus.Returned:
      return 'ReturnedDate'
    case TaxFreeStatus.Closed:
      return 'ClosedDate'
    case TaxFreeStatus.NotFormed:
    default:
      return 'FormedDate'
  }
}

function getStatusTimeline(document: TaxFreeDocument) {
  const statuses = [
    TaxFreeStatus.Formed,
    TaxFreeStatus.Printed,
    TaxFreeStatus.Tabulated,
    TaxFreeStatus.Returned,
    TaxFreeStatus.Closed,
  ]

  return statuses.map((status) => ({
    active: document.TaxFreeStatus === status,
    date: document[getStatusDateField(status)],
    status,
  }))
}

function getDocumentKey(document: TaxFreeDocument) {
  return document.NetUid || document.Id || document.Number
}

function getTaxFreeDocumentDetailsKey(document: TaxFreeDocument) {
  return [
    getDocumentKey(document) || '',
    document.Updated || '',
    document.CustomCode || '',
    getTaxFreeDocumentAmountPayedStatham(document),
    document.Statham?.NetUid || '',
    document.Statham?.Updated || '',
    getTaxFreeDocumentPassportId(document),
    document.StathamPassport?.Updated || '',
  ].join('|')
}

function getTaxFreeDocumentAmountPayedStatham(document: TaxFreeDocument) {
  return typeof document.AmountPayedStatham === 'number' ? String(document.AmountPayedStatham) : ''
}

function getTaxFreeDocumentPassportId(document: TaxFreeDocument) {
  return String(document.StathamPassportId || document.StathamPassport?.Id || '')
}

function getDrawerTitle(document: TaxFreeDocument | null, t: (key: string) => string) {
  if (!document) {
    return t('Tax Free')
  }

  return `${t('Tax Free')}: ${document.Number || ''}`
}

function formatDateTime(value?: string) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : dateTimeFormatter.format(date)
}

function formatAmount(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : ''
}

function formatMoney(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''
}

function toDateTimeInputValue(date: Date) {
  const offset = date.getTimezoneOffset()
  const localDate = new Date(date.getTime() - offset * 60 * 1000)

  return localDate.toISOString().slice(0, 16)
}
