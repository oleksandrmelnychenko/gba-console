import '../../../shared/ui/document-detail/document-detail.css'
import './new-sale-return-create.css'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Check, CircleAlert, Eye, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { BASE_CURRENCY_CODE } from '../../sales-ukraine/saleMoney'
import {
  SalesPendingMutationRecoveredError,
  usePersistentSalesMutation,
} from '../../sales-ukraine/persistentSalesMutation'
import {
  createSaleReturn,
  getReturnStorages,
  getReturnVatWarning,
  getSalesForReturn,
  getSalesReturnOrganizations,
  getSalesReturnWarehouses,
  isSalesForReturnResultTruncated,
  MIN_SALES_FOR_RETURN_PRODUCT_SEARCH_LENGTH,
  searchSalesReturnClients,
} from '../api/salesReturnsApi'
import type {
  ReturnOrderItemDraft,
  SalesReturn,
  SalesReturnClient,
  SalesReturnDocument,
  SalesReturnItem,
  SalesReturnItemStatusValue,
  SalesReturnOrderItem,
  SalesReturnOrganization,
  SalesReturnProduct,
  SalesReturnSale,
  SalesReturnStorage,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatDateTime,
  formatMoney,
  getStatusLabel,
  getStatusOptions,
  parseStatusValue,
  readNumber,
} from '../utils'
import {
  DETAIL_ITEMS_TABLE_LAYOUT,
  draftReviewItem,
  flattenSaleItemRows,
  getClientOptionLabel,
  getEntityKey,
  getOrderItemKey,
  getReturnUnavailableReason,
  groupDraftsByClient,
  invoicedQuantity,
  type ItemEditorState,
  mergeSelectedClient,
  returnUnitPrice,
  SALE_ITEMS_TABLE_LAYOUT,
  type SaleItemRow,
  type SalesSearchState,
  shiftDateInput,
  validateCreatePayload,
  validateDraft,
} from './newUkraineSaleReturnHelpers'

const LazyClientReturnsReportPanel = lazy(() =>
  import('../components/ClientReturnsReportPanel').then((module) => ({
    default: module.ClientReturnsReportPanel,
  })),
)

const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

export type NewUkraineSaleReturnOverlaysProps = {
  cancelCandidate: SalesReturn | null
  createOpened: boolean
  createSessionKey: number
  downloadDocument: SalesReturnDocument | null
  downloadModalOpened: boolean
  isCanceling: boolean
  onCancelClose: () => void
  onCancelConfirm: () => void
  onCloseCreate: () => void
  onCloseDownloadModal: () => void
  onCloseReport: () => void
  onCloseSelectedReturn: () => void
  onOpenProductCard: (netId: string) => void
  onReturnCreated: () => void
  reportOpened: boolean
  selectedReturn: SalesReturn | null
}

export function NewUkraineSaleReturnOverlays({
  cancelCandidate,
  createOpened,
  createSessionKey,
  downloadDocument,
  downloadModalOpened,
  isCanceling,
  onCancelClose,
  onCancelConfirm,
  onCloseCreate,
  onCloseDownloadModal,
  onCloseReport,
  onCloseSelectedReturn,
  onOpenProductCard,
  onReturnCreated,
  reportOpened,
  selectedReturn,
}: NewUkraineSaleReturnOverlaysProps) {
  const { t } = useI18n()

  return (
    <>
      {reportOpened ? (
        <Suspense fallback={null}>
          <LazyClientReturnsReportPanel opened={reportOpened} onClose={onCloseReport} />
        </Suspense>
      ) : null}

      {selectedReturn ? (
        <ReturnDetailsDrawer
          saleReturn={selectedReturn}
          onClose={onCloseSelectedReturn}
          onOpenProductCard={onOpenProductCard}
        />
      ) : null}

      {createOpened ? (
        <CreateSaleReturnWorkspace
          key={createSessionKey}
          opened={createOpened}
          onClose={onCloseCreate}
          onOpenProductCard={onOpenProductCard}
          onReturnCreated={onReturnCreated}
        />
      ) : null}

      {downloadModalOpened ? (
        <Suspense fallback={null}>
          <LazyDocumentExportModal
            document={
              downloadDocument
                ? {
                    DocumentURL: downloadDocument.DocumentURL || downloadDocument.XlsxDocument,
                    PdfDocumentURL: downloadDocument.PdfDocumentURL || downloadDocument.PdfDocument,
                  }
                : null
            }
            opened={downloadModalOpened}
            title={t('Документи')}
            onClose={onCloseDownloadModal}
          />
        </Suspense>
      ) : null}

      {cancelCandidate ? (
        <AppModal
          className="new-sale-return-cancel-modal"
          size={420}
          opened={Boolean(cancelCandidate)}
          onClose={onCancelClose}
          title={t('Скасувати повернення')}
        >
          <Stack className="app-compact-form" gap={12}>
            <Group gap={8} className="new-sale-return-cancel-message">
              <Text>{t('Скасувати повернення')}</Text>
              <TableChip tone="document" value={cancelCandidate.Number} />
              <Text>?</Text>
            </Group>
            <AppModalFooter>
              <Button variant="default" onClick={onCancelClose}>
                {t('Ні')}
              </Button>
              <Button color="red" loading={isCanceling} onClick={onCancelConfirm}>
                {t('Так')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </>
  )
}

export default NewUkraineSaleReturnOverlays

function ReturnDetailsDrawer({
  onClose,
  onOpenProductCard,
  saleReturn,
}: {
  onClose: () => void
  onOpenProductCard: (netId: string) => void
  saleReturn: SalesReturn
}) {
  const { t } = useI18n()

  return (
    <AppDrawer opened onClose={onClose} position="right" size="xl" title={t('Повернення')}>
      <ReturnDetails saleReturn={saleReturn} onOpenProductCard={onOpenProductCard} />
    </AppDrawer>
  )
}

function CreateSaleReturnWorkspace({
  onClose,
  onOpenProductCard,
  onReturnCreated,
  opened,
}: {
  onClose: () => void
  onOpenProductCard: (netId: string) => void
  onReturnCreated: () => void
  opened: boolean
}) {
  const { t } = useI18n()
  const runCreateMutation = usePersistentSalesMutation(
    'sale-return-create',
    'ukraine-sale-return:create',
  )
  const [createTableToolbarSlot, setCreateTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [organizations, setOrganizations] = useState<SalesReturnOrganization[]>([])
  const [warehouses, setWarehouses] = useState<SalesReturnStorage[]>([])
  const [organizationId, setOrganizationId] = useState<string | null>(null)
  const [clients, setClients] = useState<SalesReturnClient[]>([])
  const [clientSearch, setClientSearch] = useState('')
  const [clientId, setClientId] = useState<string | null>(null)
  const [saleSearch, setSaleSearch] = useState('')
  // Wide default so a product from an older sale is actually found ("не находить
  // товар", bug #10) — the "З дати" filter below stays editable to narrow it.
  const [saleFromDate, setSaleFromDate] = useState(() => shiftDateInput(-1825))
  const [saleToDate, setSaleToDate] = useState(() => shiftDateInput(0))
  const [salesState, setSalesState] = useState<SalesSearchState>({
    isLoading: false,
    sales: [],
  })
  const [drafts, setDrafts] = useState<ReturnOrderItemDraft[]>([])
  const [createError, setCreateError] = useState<string | null>(null)
  const [createWarning, setCreateWarning] = useState<string | null>(null)
  const [reviewOpened, setReviewOpened] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [editor, setEditor] = useState<ItemEditorState | null>(null)
  const [editorQty, setEditorQty] = useState<number | ''>('')
  const [editorStatus, setEditorStatus] = useState<SalesReturnItemStatusValue | undefined>()
  const [editorStorageId, setEditorStorageId] = useState<string | null>(null)
  const [editorStorages, setEditorStorages] = useState<SalesReturnStorage[]>([])
  const [editorVatWarning, setEditorVatWarning] = useState<string | null>(null)
  const [editorError, setEditorError] = useState<string | null>(null)
  const [isLoadingEditorStorages, setLoadingEditorStorages] = useState(false)
  const salesRequestIdRef = useRef(0)
  const editorRequestIdRef = useRef(0)
  const storageRequestIdRef = useRef(0)

  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityKey(organization) === organizationId) || null,
    [organizationId, organizations],
  )
  const selectedClient = useMemo(
    () => clients.find((client) => getEntityKey(client) === clientId) || null,
    [clientId, clients],
  )
  const selectedClientNetUid = selectedClient?.NetUid
  const hasReturnSearch = Boolean(saleSearch.trim() || selectedClientNetUid)
  const selectedOrganizationNetUid = selectedOrganization?.NetUid
  const clientOptions = useMemo(
    () => mergeSelectedClient(clients, selectedClient),
    [clients, selectedClient],
  )
  const organizationOptions = useMemo(
    () =>
      organizations.map((organization) => ({
        label: getOrganizationDisplayName(organization) || t('Без назви'),
        value: getEntityKey(organization),
      })),
    [organizations, t],
  )
  const clientSelectData = useMemo(
    () =>
      clientOptions.map((client) => ({
        label: getClientOptionLabel(client),
        value: getEntityKey(client),
      })),
    [clientOptions],
  )
  const saleItemRows = useMemo(() => flattenSaleItemRows(salesState.sales), [salesState.sales])
  const showReturnResults = hasReturnSearch || salesState.isLoading || saleItemRows.length > 0
  const statusOptions = useMemo(() => getStatusOptions(t), [t])
  const draftByKey = useMemo(
    () => new Map(drafts.map((draft) => [getOrderItemKey(draft.orderItem), draft])),
    [drafts],
  )
  const firstSelectedSale = drafts[0]?.orderItem.Order?.Sale
  const groupedDrafts = useMemo(() => groupDraftsByClient(drafts), [drafts])

  useEffect(() => {
    if (!opened) {
      return
    }

    let cancelled = false

    async function loadOrganizations() {
      try {
        const nextOrganizations = await getSalesReturnOrganizations()

        if (!cancelled) {
          setOrganizations(nextOrganizations)
        }
      } catch (loadError) {
        if (!cancelled) {
          setCreateError(
            loadError instanceof Error ? loadError.message : t('Не вдалося завантажити організації'),
          )
        }
      }
    }

    void loadOrganizations()
    void getSalesReturnWarehouses().then((rows) => {
      if (!cancelled) setWarehouses(rows)
    }).catch((error: unknown) => {
      if (!cancelled) setCreateError(error instanceof Error ? error.message : t('Не вдалося завантажити склади'))
    })

    return () => {
      cancelled = true
    }
  }, [opened, t])

  useEffect(() => {
    const normalizedSearch = clientSearch.trim()

    if (
      !opened ||
      normalizedSearch.length < 2 ||
      (selectedClient && normalizedSearch === getClientOptionLabel(selectedClient))
    ) {
      return
    }

    const controller = new AbortController()
    const timeout = window.setTimeout(() => {
      searchSalesReturnClients(normalizedSearch, controller.signal)
        .then((nextClients) => {
          if (controller.signal.aborted) {
            return
          }
          setClients((currentClients) => {
            const currentSelection = clientId
              ? currentClients.find((client) => getEntityKey(client) === clientId) || null
              : null

            return mergeSelectedClient(nextClients, currentSelection)
          })
          setCreateError(null)
        })
        .catch((searchError: unknown) => {
          if (!controller.signal.aborted) {
            setCreateError(
              searchError instanceof Error
                ? searchError.message
                : t('Не вдалося виконати пошук клієнта'),
            )
          }
        })
    }, 250)

    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [clientId, clientSearch, opened, selectedClient, t])

  const loadSales = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = salesRequestIdRef.current + 1

      salesRequestIdRef.current = requestId
      const normalizedSaleSearch = saleSearch.trim()

      if (
        normalizedSaleSearch &&
        normalizedSaleSearch.length < MIN_SALES_FOR_RETURN_PRODUCT_SEARCH_LENGTH
      ) {
        setSalesState({
          isLoading: false,
          sales: [],
        })
        setCreateError(null)
        setCreateWarning(
          t(`Введіть щонайменше ${MIN_SALES_FOR_RETURN_PRODUCT_SEARCH_LENGTH} символи артикула`),
        )
        return
      }

      if (!normalizedSaleSearch && !selectedClientNetUid) {
        setSalesState({
          isLoading: false,
          sales: [],
        })
        setCreateError(null)
        setCreateWarning(t('Введіть артикул або виберіть клієнта'))
        return
      }

      setSalesState((currentState) => ({
        ...currentState,
        isLoading: true,
      }))
      setCreateError(null)
      setCreateWarning(null)

      const searchParams = {
        clientNetId: selectedClientNetUid,
        from: saleFromDate,
        organizationNetId: selectedOrganizationNetUid,
        to: saleToDate,
        value: saleSearch,
      }

      try {
        const sales = await getSalesForReturn(searchParams, signal)

        if (signal?.aborted || requestId !== salesRequestIdRef.current) {
          return
        }

        setSalesState({
          isLoading: false,
          sales,
        })

        if (!sales.length) {
          setCreateWarning(t('Продажі для повернення не знайдено'))
        } else if (isSalesForReturnResultTruncated(searchParams, sales.length)) {
          setCreateWarning(
            t(
              'Показано лише останні {count} продажів. Звузьте період або виберіть клієнта, щоб знайти старіший продаж.',
              {
                count: sales.length,
              },
            ),
          )
        }
      } catch (loadError) {
        if (signal?.aborted || requestId !== salesRequestIdRef.current) {
          return
        }

        setSalesState({
          isLoading: false,
          sales: [],
        })
        setCreateError(
          loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продажі'),
        )
      }
    },
    [saleSearch, saleFromDate, saleToDate, selectedClientNetUid, selectedOrganizationNetUid, t],
  )

  useEffect(() => {
    if (!opened) {
      return
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      void loadSales(controller.signal)
    }, 250)

    return () => {
      window.clearTimeout(timeoutId)
      controller.abort()
    }
  }, [opened, loadSales])

  async function loadEditorVatWarning(row: SaleItemRow) {
    const requestId = editorRequestIdRef.current
    const orderItemNetId = row.item.NetUid

    if (!orderItemNetId) {
      return
    }

    try {
      const vatWarning = await getReturnVatWarning(orderItemNetId)

      if (requestId === editorRequestIdRef.current) {
        setEditorVatWarning(vatWarning || null)
      }
    } catch {
      if (requestId === editorRequestIdRef.current) {
        setEditorVatWarning(null)
      }
    }
  }

  async function loadEditorStorages(row: SaleItemRow, status?: SalesReturnItemStatusValue) {
    const requestId = ++storageRequestIdRef.current
    const orderItemNetId = row.item.NetUid
    // Fall back to the organization the user filtered by when the sale payload
    // omits the deeply-nested Organization.NetUid — otherwise the editor hard-
    // failed and showed no return storages at all (bug #10).
    const organizationNetId =
      row.sale.ClientAgreement?.Agreement?.Organization?.NetUid || selectedOrganizationNetUid

    if (typeof status !== 'number') {
      setEditorStorages([])
      setEditorStorageId(null)
      setLoadingEditorStorages(false)
      return
    }

    if (!orderItemNetId || !organizationNetId) {
      setEditorError(t('Неможливо визначити продаж або організацію для складів повернення'))
      return
    }

    setLoadingEditorStorages(true)

    try {
      const storages = await getReturnStorages({
        orderItemNetId,
        organizationNetId,
        status,
      })

      if (requestId !== storageRequestIdRef.current) {
        return
      }
      setEditorStorages(storages)
      setEditorStorageId((currentStorageId) => {
        if (
          currentStorageId &&
          storages.some((storage) => getEntityKey(storage) === currentStorageId)
        ) {
          return currentStorageId
        }

        return storages[0] ? getEntityKey(storages[0]) : null
      })
    } catch (loadError) {
      if (requestId === storageRequestIdRef.current) {
        setEditorError(
          loadError instanceof Error
            ? loadError.message
            : t('Не вдалося завантажити склади повернення'),
        )
      }
    } finally {
      if (requestId === storageRequestIdRef.current) {
        setLoadingEditorStorages(false)
      }
    }
  }

  function openEditor(row: SaleItemRow) {
    if (getReturnUnavailableReason(row, firstSelectedSale)) return

    editorRequestIdRef.current += 1
    storageRequestIdRef.current += 1
    setLoadingEditorStorages(false)
    const draft = draftByKey.get(getOrderItemKey(row.item))

    setEditor({
      draft,
      row,
    })
    setEditorQty(draft?.qty || 1)
    setEditorStatus(draft?.status)
    setEditorStorageId(draft?.storage ? getEntityKey(draft.storage) : null)
    setEditorStorages(draft?.storage ? [draft.storage] : [])
    setEditorError(null)
    setEditorVatWarning(null)
    void loadEditorVatWarning(row)

    if (typeof draft?.status === 'number') {
      void loadEditorStorages(row, draft.status)
    }
  }

  function saveEditorDraft() {
    if (!editor) {
      return
    }

    const storage = editorStorages.find((item) => getEntityKey(item) === editorStorageId) || null
    const validationError = validateDraft({
      item: editor.row.item,
      qty: editorQty,
      status: editorStatus,
      storage,
      t,
    })

    if (validationError) {
      setEditorError(validationError)
      return
    }

    const nextDraft: ReturnOrderItemDraft = {
      orderItem: editor.row.item,
      qty: Number(editorQty),
      status: editorStatus,
      storage,
    }

    setDrafts((currentDrafts) => [
      ...currentDrafts.filter(
        (draft) => getOrderItemKey(draft.orderItem) !== getOrderItemKey(editor.row.item),
      ),
      nextDraft,
    ])
    setEditor(null)
  }

  function removeDraft(row: SaleItemRow) {
    removeDraftByOrderItem(row.item)
  }

  function removeDraftByOrderItem(orderItem: SalesReturnOrderItem) {
    const nextDrafts = drafts.filter(
      (draft) => getOrderItemKey(draft.orderItem) !== getOrderItemKey(orderItem),
    )
    setDrafts(nextDrafts)
    if (!nextDrafts.length) {
      setReviewOpened(false)
    }
  }

  function openReview() {
    const validationError = validateCreatePayload(drafts, t)

    if (validationError) {
      setCreateError(validationError)
      return
    }

    setReviewError(null)
    setReviewOpened(true)
  }

  async function saveReturn() {
    const validationError = validateCreatePayload(drafts, t)

    if (validationError) {
      setReviewError(validationError)
      return
    }

    const firstDraft = drafts[0]
    const client =
      firstDraft.orderItem.Order?.Sale?.ClientAgreement?.Client ||
      salesState.sales.find((sale) =>
        sale.Order?.OrderItems?.some(
          (item) => getOrderItemKey(item) === getOrderItemKey(firstDraft.orderItem),
        ),
      )?.ClientAgreement?.Client

    if (!client) {
      setReviewError(t('Неможливо визначити клієнта для повернення'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setReviewError(null)

    try {
      const payload = {
        Client: client,
        SaleReturnItems: drafts.map((draft) => ({
          OrderItem: draft.orderItem,
          Qty: draft.qty,
          SaleReturnItemStatus: draft.status as SalesReturnItemStatusValue,
          Storage: draft.storage as SalesReturnStorage,
        })),
      }

      await runCreateMutation(payload, createSaleReturn)

      notifications.show({
        color: 'green',
        message: t('Повернення створено'),
      })
      setDrafts([])
      setReviewOpened(false)
      onReturnCreated()
    } catch (saveError) {
      if (saveError instanceof SalesPendingMutationRecoveredError) {
        setDrafts([])
        setReviewOpened(false)
        onReturnCreated()
        notifications.show({
          color: 'yellow',
          message: t(saveError.message),
        })
        return
      }
      setReviewError(
        saveError instanceof Error ? saveError.message : t('Не вдалося створити повернення'),
      )
    } finally {
      setSaving(false)
    }
  }

  const warehouseNames = useMemo(
    () => new Map(warehouses.map((storage) => [storage.Id, storage.Name])),
    [warehouses],
  )

  const saleItemColumns = useSaleItemColumns({
    warehouseNames,
    draftByKey,
    firstSelectedSale,
    onEdit: openEditor,
    onOpenProductCard,
    onRemove: removeDraft,
    searchedVendorCode: saleSearch.trim(),
    t,
  })

  return (
    <>
      <AppDrawer
        className="new-sale-return-create-sheet"
        opened={opened}
        position="right"
        size="full"
        title={t('Нове повернення')}
        onClose={onClose}
        footer={
          <Group gap={8}>
            <Button variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button
              color="brand"
              variant="filled"
              size="sm"
              disabled={!drafts.length}
              leftSection={<Eye size={16} />}
              onClick={openReview}
            >
              {t('Перегляд')} ({drafts.length})
            </Button>
          </Group>
        }
      >
        <Stack
          className={`new-sale-return-create-workspace${!saleItemRows.length ? ' is-empty' : ''}`}
          gap={8}
        >
          {createError ? (
            <Alert color="red" icon={<CircleAlert size={16} />} title={t('Помилка')}>
              {createError}
            </Alert>
          ) : null}
          {createWarning &&
          hasReturnSearch &&
          createWarning !== t('Продажі для повернення не знайдено') ? (
            <Alert
              className="new-sale-return-create-warning"
              color="yellow"
              icon={<CircleAlert size={16} />}
            >
              {createWarning}
            </Alert>
          ) : null}

          <section className="new-sale-return-create-filters" aria-label={t('Пошук продажів')}>
            <div className="new-sale-return-create-fields">
              <ToolbarDateRangeFilter
                from={saleFromDate}
                to={saleToDate}
                onChange={({ from, to }) => {
                  setSaleFromDate(from)
                  setSaleToDate(to)
                }}
              />
              <Select
                className="new-sale-return-create-organization"
                comboboxProps={{ classNames: { dropdown: 'new-sale-return-create-dropdown' } }}
                clearable
                data={organizationOptions}
                label={t('Організація')}
                onChange={setOrganizationId}
                searchable
                value={organizationId}
              />
              <Select
                className="new-sale-return-create-client"
                comboboxProps={{ classNames: { dropdown: 'new-sale-return-create-dropdown' } }}
                clearable
                data={clientSelectData}
                filter={({ options }) => options}
                label={t('Клієнт')}
                onChange={setClientId}
                onSearchChange={setClientSearch}
                searchable
                searchValue={clientSearch}
                value={clientId}
              />
              <TextInput
                className="new-sale-return-create-search"
                placeholder={t('Пошук за артикулом')}
                leftSection={<Search size={16} />}
                label={t('Артикул')}
                onChange={(event) => setSaleSearch(event.currentTarget.value)}
                value={saleSearch}
              />
            </div>
          </section>
          <section
            className="new-sale-return-create-results"
            aria-label={t('Продажі для повернення')}
          >
            <div className="new-sale-return-create-results__toolbar">
              <Group gap={8}>
                <Text className="app-section-title">{t('Продажі для повернення')}</Text>
                {saleItemRows.length ? (
                  <TableChip tone="neutral" value={saleItemRows.length} />
                ) : null}
              </Group>
              {showReturnResults ? (
                <div
                  className="new-sale-return-create-results__controls"
                  ref={setCreateTableToolbarSlot}
                />
              ) : null}
            </div>
            <div className="new-sale-return-create-results__table">
              {showReturnResults ? (
                <DataTable
                  columns={saleItemColumns}
                  data={saleItemRows}
                  defaultLayout={SALE_ITEMS_TABLE_LAYOUT}
                  emptyText={
                    <div className="new-sale-return-create-empty">
                      <Search size={22} aria-hidden="true" />
                      <Text>
                        {hasReturnSearch
                          ? t('Продажі або позиції не знайдено')
                          : t('Введіть артикул або виберіть клієнта')}
                      </Text>
                    </div>
                  }
                  getRowId={(row, index) => `${getOrderItemKey(row.item)}-${index}`}
                  height="100%"
                  isLoading={salesState.isLoading}
                  distributeAvailableWidth
                  layoutVersion="sales-return-new-sale-items-compact-5"
                  minWidth={1864}
                  tableId="sales-return-new-sale-items"
                  toolbarPortalTarget={createTableToolbarSlot}
                />
              ) : (
                <div className="new-sale-return-create-empty is-initial">
                  <Search size={24} aria-hidden="true" />
                  <Text fw={600}>{t('Введіть артикул або виберіть клієнта')}</Text>
                  <Text c="dimmed">
                    {t('Знайдіть продаж і додайте потрібні позиції до повернення')}
                  </Text>
                </div>
              )}
            </div>
          </section>
        </Stack>
      </AppDrawer>

      {reviewOpened ? (
        <AppDrawer
          className="new-sale-return-review-sheet"
          opened={reviewOpened}
          onClose={() => setReviewOpened(false)}
          position="right"
          size="standard"
          closeOnEscape={false}
          title={t('Перегляд повернення')}
          footer={
            <Group gap="sm">
              <Button variant="default" onClick={() => setReviewOpened(false)}>
                {t('Скасувати')}
              </Button>
              <Button
                color={CREATE_ACTION_COLOR}
                disabled={!drafts.length}
                leftSection={<Check size={16} />}
                loading={isSaving}
                onClick={() => void saveReturn()}
              >
                {t('Зберегти')}
              </Button>
            </Group>
          }
        >
          <Stack gap={8}>
            {reviewError ? (
              <Alert color="red" icon={<CircleAlert size={16} />} title={t('Помилка')}>
                {reviewError}
              </Alert>
            ) : null}

            {groupedDrafts.map((group) => (
              <Stack className="new-sale-return-review-group" gap={8} key={group.key}>
                <TableChip tone="warning" value={group.clientName} />
                <ReturnItemsTable
                  items={group.drafts.map(draftReviewItem)}
                  onOpenProductCard={onOpenProductCard}
                  onRemove={removeDraftByOrderItem}
                />
              </Stack>
            ))}
          </Stack>
        </AppDrawer>
      ) : null}

      {editor ? (
        <AppModal
          className="new-sale-return-editor"
          opened={Boolean(editor)}
          onClose={() => setEditor(null)}
          size="lg"
          title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Позиція повернення')}</span>}
        >
          <Stack className="app-compact-form" gap={8}>
            <div className="new-sale-return-editor-product">
              <ReturnDraftProduct
                product={editor.row.item.Product}
                onOpen={onOpenProductCard}
              />
              <Group gap={8}>
                <TableChip tone="document" value={editor.row.sale.SaleNumber?.Value} />
                <TableChip
                  tone="warning"
                  value={
                    editor.row.sale.ClientAgreement?.Client?.FullName ||
                    editor.row.sale.ClientAgreement?.Client?.Name
                  }
                />
              </Group>
            </div>
            {editorError ? (
              <Alert color="red" icon={<CircleAlert size={16} />}>
                {editorError}
              </Alert>
            ) : null}
            {editorVatWarning ? (
              <Alert color="yellow" icon={<CircleAlert size={16} />}>
                {editorVatWarning}
              </Alert>
            ) : null}
            <SimpleGrid className="new-sale-return-editor-fields" cols={{ base: 1, sm: 3 }} spacing={8}>
              <NumberInput
                allowDecimal
                decimalScale={3}
                inputWrapperOrder={['label', 'input', 'description', 'error']}
                label={t('Кількість')}
                description={
                  editor.row.item.Qty != null
                    ? t('Доступно до повернення: {qty}', { qty: formatAmount(editor.row.item.Qty) })
                    : undefined
                }
                max={readNumber(editor.row.item.Qty)}
                min={0}
                onChange={(value) => setEditorQty(typeof value === 'number' ? value : '')}
                value={editorQty}
              />
              <Select
                clearable
                data={statusOptions}
                label={t('Причина')}
                onChange={(value) => {
                  const nextStatus = parseStatusValue(value)

                  setEditorStatus(nextStatus)
                  setEditorStorageId(null)
                  setEditorStorages([])
                  void loadEditorStorages(editor.row, nextStatus)
                }}
                value={typeof editorStatus === 'number' ? String(editorStatus) : null}
              />
              <Select
                clearable
                data={editorStorages.map((storage) => ({
                  label: [
                    storage.Name,
                    storage.Organization?.Name ? `(${storage.Organization.Name})` : '',
                  ]
                    .filter(Boolean)
                    .join(' '),
                  value: getEntityKey(storage),
                }))}
                disabled={typeof editorStatus !== 'number' || isLoadingEditorStorages}
                label={t('Склад повернення')}
                onChange={setEditorStorageId}
                placeholder={
                  typeof editorStatus === 'number'
                    ? t('Оберіть склад')
                    : t('Спочатку оберіть причину')
                }
                searchable
                value={editorStorageId}
              />
            </SimpleGrid>
            {typeof editorStatus !== 'number' ? (
              <Text c="dimmed" size="xs">
                {t('Оберіть причину повернення, щоб побачити доступні склади')}
              </Text>
            ) : !isLoadingEditorStorages && !editorError && editorStorages.length === 0 ? (
              <Text c="dimmed" size="xs">
                {t('Немає складів, доступних для повернення за умовами цієї причини')}
              </Text>
            ) : null}
            <AppModalFooter>
              <Button size="sm" variant="default" onClick={() => setEditor(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="brand" variant="filled" size="sm" onClick={saveEditorDraft}>
                {editor.draft ? t('Оновити') : t('Додати')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </>
  )
}

function ReturnDraftProduct({
  product,
  onOpen,
}: {
  product?: SalesReturnProduct | null
  onOpen: (netId: string) => void
}) {
  const identity = (
    <>
      <TableChip tone="product" value={displayValue(product?.VendorCode)} />
      <span className="new-sale-return-draft-product__name">{displayValue(product?.Name)}</span>
    </>
  )

  const netId = product?.NetUid

  return netId ? (
    <button className="new-sale-return-draft-product" type="button" onClick={() => onOpen(netId)}>
      {identity}
    </button>
  ) : (
    <div className="new-sale-return-draft-product">{identity}</div>
  )
}

function useSaleItemColumns({
  warehouseNames,
  draftByKey,
  firstSelectedSale,
  onEdit,
  onOpenProductCard,
  onRemove,
  searchedVendorCode,
  t,
}: {
  warehouseNames: ReadonlyMap<number | undefined, string | undefined>
  draftByKey: Map<string, ReturnOrderItemDraft>
  firstSelectedSale?: SalesReturnSale | null
  onEdit: (row: SaleItemRow) => void
  onOpenProductCard: (netId: string) => void
  onRemove: (row: SaleItemRow) => void
  searchedVendorCode: string
  t: (value: string) => string
}): DataTableColumn<SaleItemRow>[] {
  const handlersRef = useRef({ onEdit, onOpenProductCard, onRemove })

  useEffect(() => {
    handlersRef.current = { onEdit, onOpenProductCard, onRemove }
  })

  const saleStorageName = useCallback((sale: SalesReturnSale) => {
    const id = sale.RegistrarStorageId
    return id ? warehouseNames.get(id) || `${t('Склад')} №${id}` : '—'
  }, [warehouseNames, t])

  return useMemo(
    () => [
      {
        id: 'select',
        header: '',
        cell: (row) => {
          const draft = draftByKey.get(getOrderItemKey(row.item))

          return (
            <Checkbox
              aria-label={t('Обрати позицію')}
              disabled={!draft && Boolean(getReturnUnavailableReason(row, firstSelectedSale))}
              checked={Boolean(draft)}
              onChange={() =>
                draft ? handlersRef.current.onRemove(row) : handlersRef.current.onEdit(row)
              }
            />
          )
        },
        enableSorting: false,
        width: 44,
      },
      {
        id: 'saleNumber',
        header: t('Продаж'),
        accessor: (row) => row.sale.SaleNumber?.Value,
        cell: (row) => <TableChip tone="document" value={displayValue(row.sale.SaleNumber?.Value)} />,
        width: 130,
      },
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (row) => row.item.Product?.VendorCode,
        cell: (row) => {
          const netId = row.item.Product?.NetUid
          const isHighlighted = Boolean(
            searchedVendorCode && row.item.Product?.VendorCode === searchedVendorCode,
          )

          const code = <TableChip tone="product" value={displayValue(row.item.Product?.VendorCode)} />

          if (!netId) return code

          return (
            <Anchor
              className={
                isHighlighted
                  ? 'new-sale-return-create-product-link is-match'
                  : 'new-sale-return-create-product-link'
              }
              c="dark.6"
              underline="hover"
              component="button"
              fw={600}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {code}
            </Anchor>
          )
        },
        width: 140,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (row) => row.item.Product?.Name,
        cell: (row) => {
          const netId = row.item.Product?.NetUid

          return netId ? (
            <Anchor
              c="dark.6"
              underline="hover"
              component="button"
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {displayValue(row.item.Product?.Name)}
            </Anchor>
          ) : (
            displayValue(row.item.Product?.Name)
          )
        },
        width: 240,
      },
      {
        id: 'regionCode',
        header: t('Код по регіону'),
        accessor: (row) => row.sale.ClientAgreement?.Client?.RegionCode?.Value,
        cell: (row) => <TableChip value={row.sale.ClientAgreement?.Client?.RegionCode?.Value || '—'} />,
        width: 130,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        accessor: (row) => row.sale.ClientAgreement?.Client?.FullName,
        cell: (row) => (
          <TableChip
            tone="warning"
            value={displayValue(
              row.sale.ClientAgreement?.Client?.FullName || row.sale.ClientAgreement?.Client?.Name,
            )}
          />
        ),
        width: 200,
      },
      {
        id: 'storage',
        header: t('Склад'),
        accessor: (row) => saleStorageName(row.sale),
        cell: (row) => <TableChip tone="storage" value={saleStorageName(row.sale)} />,
        width: 130,
      },
      {
        id: 'organization',
        header: t('Організація'),
        accessor: (row) => getOrganizationDisplayName(row.sale.ClientAgreement?.Agreement?.Organization),
        cell: (row) => <TableChip tone="product" value={getOrganizationDisplayName(row.sale.ClientAgreement?.Agreement?.Organization) || '—'} />,
        width: 160,
      },
      {
        id: 'soldQty',
        header: t('У накладній'),
        accessor: (row) => invoicedQuantity(row.item),
        cell: (row) => (
          <span className="new-sale-return-create-number">
            {formatAmount(invoicedQuantity(row.item))}
          </span>
        ),
        align: 'right',
        width: 90,
        minWidth: 90,
      },
      {
        id: 'returnedQty',
        header: t('Повернено'),
        accessor: (row) => row.item.ReturnedQty,
        cell: (row) => (
          <span className="new-sale-return-create-number">{formatAmount(row.item.ReturnedQty)}</span>
        ),
        align: 'right',
        width: 120,
        minWidth: 120,
      },
      {
        id: 'price',
        header: t('Сума'),
        accessor: (row) => row.item.TotalAmountLocal,
        cell: (row) => (
          <span className="new-sale-return-create-amount">
            <strong className="app-money">{formatMoney(row.item.TotalAmountLocal)}</strong>
          </span>
        ),
        align: 'right',
        width: 140,
      },
      {
        id: 'currency',
        header: t('Валюта'),
        accessor: (row) => row.sale.ClientAgreement?.Agreement?.Currency?.Code,
        cell: (row) => (
          <TableChip tone="source" value={row.sale.ClientAgreement?.Agreement?.Currency?.Code} />
        ),
        width: 100,
        minWidth: 100,
      },
      {
        id: 'draft',
        header: t('Повернення'),
        cell: (row) => {
          const draft = draftByKey.get(getOrderItemKey(row.item))

          const reason = getReturnUnavailableReason(row, firstSelectedSale)
          if (reason) {
            return (
              <Tooltip
                multiline
                w={340}
                label={`${t('Накладна')} ${displayValue(row.sale.SaleNumber?.Value)}, ${t('кількість у накладній')} ${formatAmount(invoicedQuantity(row.item))}. ${t(reason.hint)}`}
              >
                <Text size="xs" c="dimmed" tabIndex={0} className="new-sale-return-create-unavailable">
                  {t(reason.label)}
                </Text>
              </Tooltip>
            )
          }

          return draft ? (
            <Badge className="app-role-pill" variant="light">
              <span className="app-table-number">{formatAmount(draft.qty)}</span> ·{' '}
              {getStatusLabel(draft.status, t)}
            </Badge>
          ) : (
            ''
          )
        },
        width: 160,
        minWidth: 145,
      },
      {
        id: 'actions',
        header: '',
        cell: (row) => {
          const isAdded = draftByKey.has(getOrderItemKey(row.item))

          return (
            <Button
              disabled={Boolean(getReturnUnavailableReason(row, firstSelectedSale))}
              color="brand"
              size="xs"
              variant={isAdded ? 'default' : 'filled'}
              onClick={() => handlersRef.current.onEdit(row)}
            >
              {isAdded ? t('Змінити') : t('Додати')}
            </Button>
          )
        },
        enableSorting: false,
        width: 100,
      },
    ],
    [draftByKey, firstSelectedSale, saleStorageName, searchedVendorCode, t],
  )
}

function ReturnItemsTable({
  items,
  onOpenProductCard,
  onRemove,
  documentCurrency,
}: {
  onOpenProductCard: (netId: string) => void
  items: SalesReturnItem[]
  onRemove?: (orderItem: SalesReturnOrderItem) => void
  documentCurrency?: string
}) {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenProductCard, onRemove })

  useEffect(() => {
    handlersRef.current = { onOpenProductCard, onRemove }
  })

  const isDraft = Boolean(onRemove)
  const columns = useMemo<DataTableColumn<SalesReturnItem>[]>(() => {
    const pendingAmount = isDraft ? t('Після збереження') : '—'
    const moneyCell = (item: SalesReturnItem, amount?: number) => (
      amount == null ? pendingAmount : (
        <span className="new-sale-return-detail-amount">
          <strong className="app-money">{formatMoney(amount)}</strong>
          <TableChip tone="source" value={documentCurrency || item.OrderItem?.Order?.Sale?.ClientAgreement?.Agreement?.Currency?.Code} />
        </span>
      )
    )

    const result: DataTableColumn<SalesReturnItem>[] = [
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (item) => item.OrderItem?.Product?.VendorCode,
        cell: (item) => {
          const netId = item.OrderItem?.Product?.NetUid

          return netId ? (
            <Anchor
              c="dark.6"
              underline="hover"
              component="button"
              fw={600}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              <TableChip tone="product" value={displayValue(item.OrderItem?.Product?.VendorCode)} />
            </Anchor>
          ) : (
            <TableChip tone="product" value={displayValue(item.OrderItem?.Product?.VendorCode)} />
          )
        },
        width: 140,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => item.OrderItem?.Product?.Name,
        cell: (item) => {
          const netId = item.OrderItem?.Product?.NetUid

          return netId ? (
            <Anchor
              c="dark.6"
              underline="hover"
              component="button"
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {displayValue(item.OrderItem?.Product?.Name)}
            </Anchor>
          ) : (
            displayValue(item.OrderItem?.Product?.Name)
          )
        },
        width: 260,
      },
      {
        id: 'qty',
        header: t('Кількість'),
        accessor: (item) => item.Qty,
        cell: (item) => <span className="new-sale-return-detail-number">{formatAmount(item.Qty)}</span>,
        align: 'right',
        width: 90,
      },
      {
        id: 'price',
        header: t('Ціна'),
        accessor: returnUnitPrice,
        cell: (item) => {
          const price = returnUnitPrice(item)
          if (price != null || !isDraft || !item.OrderItem) return moneyCell(item, price)

          const lines = [item.OrderItem, ...(item.OrderItem.OrderItemsGroupByProduct || [])]
          const prices = lines.map((line) => line.PricePerItem)
          if (!prices.every((value): value is number => value != null && Number.isFinite(value))) {
            return pendingAmount
          }
          const invoicePrices = [...new Set(prices.map(formatMoney))].join(' / ')
          const label = `${invoicePrices} ${BASE_CURRENCY_CODE} · ${t('за накладною')}`
          return <span title={label}>{label}</span>
        },
        align: 'right',
        width: 130,
      },
      {
        id: 'status',
        header: t('Причина'),
        accessor: (item) => getStatusLabel(item.SaleReturnItemStatus, t),
        cell: (item) => <TableChip value={getStatusLabel(item.SaleReturnItemStatus, t)} />,
        width: 170,
      },
      {
        id: 'storage',
        header: t('Склад'),
        accessor: (item) => item.Storage?.Name,
        cell: (item) => <TableChip tone="storage" value={displayValue(item.Storage?.Name)} />,
        width: 145,
      },
      {
        id: 'amount',
        header: t('Сума'),
        accessor: (item) => item.AmountLocal,
        cell: (item) => moneyCell(item, item.AmountLocal),
        align: 'right',
        width: 140,
      },
      {
        id: 'vatAmount',
        header: t('ПДВ'),
        accessor: (item) =>
          item.OrderItem?.Order?.Sale?.IsVatSale ? item.VatAmountLocal : undefined,
        cell: (item) =>
          item.OrderItem?.Order?.Sale?.IsVatSale ? (
            <span className="new-sale-return-detail-number">{formatMoney(item.VatAmountLocal) || pendingAmount}</span>
          ) : (
            ''
          ),
        align: 'right',
        width: 140,
      },
    ]
    if (isDraft) {
      result.push({
        id: 'actions',
        header: '',
        rowActions: true,
        enableSorting: false,
        width: 48,
        cell: ({ OrderItem }) => (
          <TableRowAction
            action="delete"
            label={t('Видалити')}
            onClick={() => OrderItem && handlersRef.current.onRemove?.(OrderItem)}
          />
        ),
      })
    }
    return result
  }, [documentCurrency, isDraft, t])

  return (
    <div className="new-sale-return-detail-table">
      <DataTable
        columns={columns}
        data={items}
        defaultLayout={DETAIL_ITEMS_TABLE_LAYOUT}
        distributeAvailableWidth
        emptyText={t('Позиції не знайдено')}
        getRowId={(item, index) => item.NetUid || String(item.Id || index)}
        layoutVersion="sales-return-items-4"
        minWidth={isDraft ? 1150 : 1100}
        showToolbar={false}
        tableId="sales-return-detail-items"
      />
    </div>
  )
}

function ReturnDetails({
  onOpenProductCard,
  saleReturn,
}: {
  onOpenProductCard: (netId: string) => void
  saleReturn: SalesReturn
}) {
  const { t } = useI18n()
  const items = saleReturn.SaleReturnItems || []
  const clientName = displayValue(saleReturn.Client?.FullName || saleReturn.Client?.Name)
  const status = saleReturn.IsCanceled ? t('Скасовано') : t('Активне')
  const currency = saleReturn.Currency?.Code || saleReturn.ClientAgreement?.Agreement?.Currency?.Code

  return (
    <div className="document-detail-drawer new-sale-return-detail">
      <section className="new-sale-return-detail-summary">
        <div className="new-sale-return-detail-summary__main">
          <Group gap={8}>
            <TableChip tone="document" value={saleReturn.Number} />
            <TableChip tone={saleReturn.IsCanceled ? 'danger' : 'success'} value={status} />
            <span className="new-sale-return-detail-date">{formatDateTime(saleReturn.FromDate)}</span>
          </Group>
          <div className="new-sale-return-detail-client">
            <TableChip tone="warning" value={clientName} />
          </div>
        </div>
        <div className="new-sale-return-detail-summary__metrics">
          <ReturnDetailMetric label={t('Позицій')} value={String(items.length)} />
          <ReturnDetailMetric
            label={t('Сума')}
            value={formatMoney(saleReturn.TotalAmountLocal)}
            currency={currency}
          />
        </div>
      </section>

      <section className="new-sale-return-detail-participants" aria-label={t('Учасники')}>
        <ReturnDetailRow label={t('Договір')} value={saleReturn.ClientAgreement?.Agreement?.Name} />
        <ReturnDetailRow
          label={t('Організація')}
          value={
            <TableChip
              tone="product"
              value={saleReturn.ClientAgreement?.Agreement?.Organization?.Name}
            />
          }
        />
        <ReturnDetailRow
          label={t('Склад')}
          value={<TableChip tone="storage" value={displayValue(saleReturn.Storage?.Name)} />}
        />
      </section>

      <section className="new-sale-return-detail-section">
        <div className="new-sale-return-detail-section__head">
          <span className="app-section-title">{t('Позиції повернення')}</span>
          <TableChip value={items.length} />
        </div>
        <ReturnItemsTable items={items} documentCurrency={currency} onOpenProductCard={onOpenProductCard} />
      </section>
    </div>
  )
}

function ReturnDetailMetric({
  label,
  value,
  currency,
}: {
  label: string
  value: string
  currency?: string
}) {
  return (
    <div className="new-sale-return-detail-metric">
      <span>{label}</span>
      <div className="new-sale-return-detail-metric__value">
        <strong>{value}</strong>
        {currency ? <TableChip tone="source" value={currency} /> : null}
      </div>
    </div>
  )
}

function ReturnDetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="new-sale-return-detail-row">
      <span className="new-sale-return-detail-row__label">{label}</span>
      <span className="new-sale-return-detail-row__value">{value || '—'}</span>
    </div>
  )
}
