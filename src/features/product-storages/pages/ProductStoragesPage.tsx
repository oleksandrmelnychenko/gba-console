import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { ArrowLeftRight, Check, CircleAlert, ClipboardList, Download, Eye, RotateCcw, Search } from 'lucide-react'
import { useDebouncedValue } from '@mantine/hooks'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import { useLocation } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { useAuth } from '../../auth/useAuth'
import { PermissionGate } from '../../auth/components/PermissionGate'
import './product-storages.css'
import {
  createProductStorageSupplyReturn,
  createProductStorageTransfer,
  createProductStorageWriteOff,
  exportProductStorageAvailability,
  getAvailableProductsByStorage,
  getProductStorageAvailableConsignments,
  getProductStorageStorages,
} from '../api/productStoragesApi'
import { toProductStorageApiDateTime } from '../dateTime'
import type {
  ProductStorageAvailability,
  ProductStorageAvailableConsignment,
  ProductStorageStorage,
  ProductStoragesExportDocument,
} from '../types'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import {
  type AvailabilityListState,
  buildStorageOptions,
  buildToStorageOptions,
  buildTransferItems,
  buildWriteOffItems,
  createActionForm,
  createActionRows,
  displayValue,
  formatAmount,
  formatPlacements,
  getActionModeOptions,
  getActionSubmitLabel,
  getActionSuccessMessage,
  getActionTitle,
  getAvailabilityKey,
  getAvailabilityProduct,
  getConsignmentKey,
  getDateRangeError,
  getPlacements,
  getProductCode,
  getProductName,
  getProductNetUid,
  getQuantity,
  getReturnMaxQty,
  getStorageName,
  getStorageNetUid,
  hasReturnConsignmentItemId,
  isValidActionRow,
  pageSizeOptions,
  PRODUCT_STORAGES_ACTION_PERMISSION,
  PRODUCT_STORAGES_EXPORT_PERMISSION,
  PRODUCT_STORAGES_PREVIEW_PERMISSION,
  PRODUCT_STORAGES_SEARCH_DEBOUNCE_MS,
  PRODUCT_STORAGES_TABLE_DEFAULT_LAYOUT,
  type ProductStorageActionForm,
  type ProductStorageActionModalState,
  type ProductStorageActionMode,
  type ProductStorageActionRow,
  resolveStorage,
  type ReturnConsignmentsState,
  sumActionRows,
  toNumberInputValue,
  validateAction,
} from './productStoragesHelpers'

const LazyProductStoragePreviewDrawer = lazy(() =>
  import('./ProductStoragesOverlays').then((module) => ({
    default: module.ProductStoragePreviewDrawer,
  })),
)
const LazyReturnConsignmentsPanel = lazy(() =>
  import('./ProductStoragesOverlays').then((module) => ({
    default: module.ReturnConsignmentsPanel,
  })),
)
const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)

function useProductStoragesPageModel() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultDate] = useState(() => formatLocalDate(new Date()))
  const [availabilityList, setAvailabilityList] = useValueState<AvailabilityListState>({
    items: [],
    total: 0,
  })
  const [storages, setStorages] = useValueState<ProductStorageStorage[]>([])
  const [selectedStorageNetId, setSelectedStorageNetId] = useValueState(() => initialSearchParams.get('storage') || '')
  const [selectedAvailabilities, setSelectedAvailabilities] = useValueState<ProductStorageAvailability[]>([])
  const [searchDraft, setSearchDraft] = useValueState(() => initialSearchParams.get('q') || '')
  const [debouncedSearchDraft] = useDebouncedValue(searchDraft, PRODUCT_STORAGES_SEARCH_DEBOUNCE_MS)
  const searchValue = debouncedSearchDraft.trim()
  const [fromDate, setFromDate] = useValueState(() => readUrlDateParam(initialSearchParams, 'from', defaultDate))
  const [toDate, setToDate] = useValueState(() => readUrlDateParam(initialSearchParams, 'to', defaultDate))
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const defaultStorageNetId = storages.find((storage) => storage.NetUid)?.NetUid || ''

  useUrlQuerySync({
    storage:
      storages.length === 0
        ? selectedStorageNetId || null
        : selectedStorageNetId && selectedStorageNetId !== defaultStorageNetId
          ? selectedStorageNetId
          : null,
    from: fromDate !== defaultDate ? fromDate : null,
    to: toDate !== defaultDate ? toDate : null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(50)
  const [error, setError] = useValueState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ProductStoragesExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingStorages, setLoadingStorages] = useValueState(true)
  const [previewOpened, setPreviewOpened] = useValueState(false)
  const [previewRows, setPreviewRows] = useValueState<ProductStorageActionRow[]>([])
  const [actionModal, setActionModal] = useValueState<ProductStorageActionModalState>(null)
  const [actionForm, setActionForm] = useValueState<ProductStorageActionForm>(() => createActionForm())
  const [actionError, setActionError] = useValueState<string | null>(null)
  const [isActionSubmitting, setActionSubmitting, tryStartActionSubmitting] = useBusyState()
  const [returnConsignmentsState, setReturnConsignmentsState] = useValueState<ReturnConsignmentsState>({
    error: null,
    isLoading: false,
    items: [],
  })
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const exportScopeKey = `${selectedStorageNetId}|${fromDate}|${toDate}`
  const exportScopeKeyRef = useRef(exportScopeKey)
  const exportRequestRef = useRef(0)
  const transferSubmitPromiseRef = useRef<Promise<void> | null>(null)
  const filterError = getDateRangeError(fromDate, toDate)
  const availabilities = availabilityList.items
  const totalAvailabilities = availabilityList.total
  const totalPages = Math.max(1, Math.ceil(totalAvailabilities / pageSize))
  const canOpenAction = hasPermission(PRODUCT_STORAGES_ACTION_PERMISSION)
  const canUseManagementActions = hasPermission(
    PermissionKeys.WarehouseAccounting.Storages.PositionAction.Management,
  )
  const canExport = hasPermission(PRODUCT_STORAGES_EXPORT_PERMISSION)
  const canOpenPreview = hasPermission(PRODUCT_STORAGES_PREVIEW_PERMISSION)
  const storageOptions = useMemo(() => buildStorageOptions(storages), [storages])
  const selectedStorage = useMemo(
    () => storages.find((storage) => storage.NetUid === selectedStorageNetId) || null,
    [selectedStorageNetId, storages],
  )
  const selectedAvailabilityKeys = useMemo(
    () => new Set(selectedAvailabilities.map(getAvailabilityKey)),
    [selectedAvailabilities],
  )
  const visibleSelectableAvailabilities = useMemo(
    () => availabilities.filter((availability) => Boolean(getAvailabilityKey(availability))),
    [availabilities],
  )
  const visibleSelectableRef = useRef(visibleSelectableAvailabilities)
  useEffect(() => {
    visibleSelectableRef.current = visibleSelectableAvailabilities
  }, [visibleSelectableAvailabilities])

  const isAllVisibleSelected =
    visibleSelectableAvailabilities.length > 0 &&
    visibleSelectableAvailabilities.every((availability) =>
      selectedAvailabilityKeys.has(getAvailabilityKey(availability)),
    )
  const isSomeVisibleSelected =
    visibleSelectableAvailabilities.some((availability) =>
      selectedAvailabilityKeys.has(getAvailabilityKey(availability)),
    ) && !isAllVisibleSelected

  const toggleVisibleAvailabilities = useCallback(
    (checked: boolean) => {
      const currentVisible = visibleSelectableRef.current
      setSelectedAvailabilities((currentAvailabilities) => {
        const visibleKeys = new Set(currentVisible.map(getAvailabilityKey))

        if (!checked) {
          return currentAvailabilities.filter(
            (availability) => !visibleKeys.has(getAvailabilityKey(availability)),
          )
        }

        const currentKeys = new Set(currentAvailabilities.map(getAvailabilityKey))
        const nextAvailabilities = [...currentAvailabilities]

        currentVisible.forEach((availability) => {
          const availabilityKey = getAvailabilityKey(availability)

          if (availabilityKey && !currentKeys.has(availabilityKey)) {
            nextAvailabilities.push(availability)
          }
        })

        return nextAvailabilities
      })
    },
    [setSelectedAvailabilities],
  )

  const columns = useProductStoragesColumns({
    canOpenAction,
    isAllVisibleSelected,
    isSomeVisibleSelected,
    selectedAvailabilityKeys,
    onOpenAction: openSingleAction,
    onToggleAvailability: toggleAvailability,
    onToggleVisible: toggleVisibleAvailabilities,
  })
  const actionRows = useMemo(() => actionModal?.rows || [], [actionModal])
  const actionFromStorage = useMemo(
    () => resolveStorage(selectedStorage, actionRows[0]?.availability),
    [actionRows, selectedStorage],
  )
  const toStorageOptions = useMemo(
    () =>
      buildToStorageOptions(storages, actionFromStorage, {
        canUseManagementActions,
        isManagement: actionForm.isManagement,
        scope: actionModal?.scope || 'single',
      }),
    [actionForm.isManagement, actionFromStorage, actionModal?.scope, canUseManagementActions, storages],
  )
  const effectiveToStorageNetUid = toStorageOptions.some(
    (option) => option.value === actionForm.toStorageNetUid,
  )
    ? actionForm.toStorageNetUid
    : toStorageOptions[0]?.value || ''
  const selectedActionToStorage = useMemo(
    () => storages.find((storage) => storage.NetUid === effectiveToStorageNetUid) || null,
    [effectiveToStorageNetUid, storages],
  )
  const availableReturnConsignments = useMemo(
    () => returnConsignmentsState.items.filter(hasReturnConsignmentItemId),
    [returnConsignmentsState.items],
  )
  const selectedReturnConsignment = useMemo(
    () =>
      availableReturnConsignments.find(
        (consignment) => getConsignmentKey(consignment) === actionForm.consignmentId,
      ) || null,
    [actionForm.consignmentId, availableReturnConsignments],
  )

  useEffect(() => {
    let cancelled = false

    async function loadStorages() {
      setLoadingStorages(true)
      setError(null)

      try {
        const nextStorages = await getProductStorageStorages()

        if (!cancelled) {
          setStorages(nextStorages)
          setSelectedStorageNetId((currentStorageNetId) => {
            if (
              currentStorageNetId &&
              nextStorages.some((storage) => storage.NetUid === currentStorageNetId)
            ) {
              return currentStorageNetId
            }

            return nextStorages.find((storage) => storage.NetUid)?.NetUid || ''
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setStorages([])
          setSelectedStorageNetId('')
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
  }, [reloadKey, setError, setLoadingStorages, setSelectedStorageNetId, setStorages, t])

  useEffect(() => {
    exportScopeKeyRef.current = exportScopeKey
  }, [exportScopeKey])

  const resetAvailabilityLoad = useCallback(() => {
    setAvailabilityList({ items: [], total: 0 })
    setLoading(false)
  }, [setAvailabilityList, setLoading])

  const startAvailabilityLoad = useCallback(() => {
    setLoading(true)
    setError(null)
  }, [setError, setLoading])

  const completeAvailabilityLoad = useCallback(
    (result: { items: ProductStorageAvailability[]; totalQty: number }) => {
      setAvailabilityList({
        items: result.items,
        total: result.totalQty,
      })
      setLoading(false)
    },
    [setAvailabilityList, setLoading],
  )

  const failAvailabilityLoad = useCallback(
    (loadError: unknown) => {
      setAvailabilityList({ items: [], total: 0 })
      setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити товари складу'))
      setLoading(false)
    },
    [setError, setAvailabilityList, setLoading, t],
  )

  useEffect(() => {
    if (!selectedStorageNetId || filterError) {
      resetAvailabilityLoad()
      return
    }

    let cancelled = false

    async function loadAvailabilities() {
      startAvailabilityLoad()

      try {
        const result = await getAvailableProductsByStorage({
          from: fromDate,
          limit: pageSize,
          offset: (page - 1) * pageSize,
          storageNetId: selectedStorageNetId,
          to: toDate,
          value: searchValue,
        })

        if (!cancelled) {
          completeAvailabilityLoad(result)
        }
      } catch (loadError) {
        if (!cancelled) {
          failAvailabilityLoad(loadError)
        }
      }
    }

    void loadAvailabilities()

    return () => {
      cancelled = true
    }
  }, [
    fromDate,
    filterError,
    page,
    pageSize,
    reloadKey,
    completeAvailabilityLoad,
    failAvailabilityLoad,
    resetAvailabilityLoad,
    searchValue,
    selectedStorageNetId,
    startAvailabilityLoad,
    toDate,
  ])

  useEffect(() => {
    if (actionModal?.mode !== 'return' || actionModal.scope !== 'single') {
      setReturnConsignmentsState({
        error: null,
        isLoading: false,
        items: [],
      })
      return
    }

    const availability = actionModal.rows[0]?.availability
    const productNetId = getProductNetUid(availability)
    const storageNetId = getStorageNetUid(availability) || actionFromStorage?.NetUid || ''

    if (!productNetId || !storageNetId) {
      setReturnConsignmentsState({
        error: t('Не вдалося визначити товар або склад для повернення'),
        isLoading: false,
        items: [],
      })
      return
    }

    let cancelled = false

    async function loadReturnConsignments() {
      setReturnConsignmentsState({
        error: null,
        isLoading: true,
        items: [],
      })

      try {
        const nextConsignments = await getProductStorageAvailableConsignments({
          productNetId,
          storageNetId,
        })

        if (!cancelled) {
          setReturnConsignmentsState({
            error: null,
            isLoading: false,
            items: nextConsignments,
          })
          setActionForm((currentForm) => {
            const nextAvailableConsignments = nextConsignments.filter(hasReturnConsignmentItemId)

            if (
              currentForm.consignmentId &&
              nextAvailableConsignments.some(
                (consignment) => getConsignmentKey(consignment) === currentForm.consignmentId,
              )
            ) {
              return currentForm
            }

            return {
              ...currentForm,
              consignmentId: getConsignmentKey(nextAvailableConsignments[0]) || '',
            }
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setReturnConsignmentsState({
            error:
              loadError instanceof Error
                ? loadError.message
                : t('Не вдалося завантажити партії для повернення'),
            isLoading: false,
            items: [],
          })
        }
      }
    }

    void loadReturnConsignments()

    return () => {
      cancelled = true
    }
  }, [actionFromStorage, actionModal, setActionForm, setReturnConsignmentsState, t])

  function selectStorageNetId(nextStorageNetId: string) {
    if (selectedStorageNetId !== nextStorageNetId) {
      closeStorageActions()
    }

    setPage(1)
    setSelectedStorageNetId(nextStorageNetId)
  }

  function updateSearch(nextValue: string) {
    if (searchDraft !== nextValue) {
      closeStorageActions()
    }

    setPage(1)
    setSearchDraft(nextValue)
  }

  function updateDateRange({ from, to }: { from: string; to: string }) {
    if (fromDate !== from || toDate !== to) {
      closeStorageActions()
    }

    setPage(1)
    setFromDate(from)
    setToDate(to)
  }

  function updatePageSize(nextPageSize: number) {
    if (pageSize !== nextPageSize) {
      closeStorageActions()
    }

    setPage(1)
    setPageSize(nextPageSize)
  }

  function resetFilters() {
    closeStorageActions()
    setPage(1)
    setSearchDraft('')
    setFromDate(defaultDate)
    setToDate(defaultDate)
    selectStorageNetId(storageOptions[0]?.value || '')
  }

  function toggleAvailability(availability: ProductStorageAvailability, checked?: boolean) {
    const availabilityKey = getAvailabilityKey(availability)

    if (!availabilityKey) {
      return
    }

    setSelectedAvailabilities((currentAvailabilities) => {
      const isSelected = currentAvailabilities.some(
        (currentAvailability) => getAvailabilityKey(currentAvailability) === availabilityKey,
      )
      const shouldSelect = typeof checked === 'boolean' ? checked : !isSelected

      if (shouldSelect && !isSelected) {
        return [...currentAvailabilities, availability]
      }

      if (!shouldSelect && isSelected) {
        return currentAvailabilities.filter(
          (currentAvailability) => getAvailabilityKey(currentAvailability) !== availabilityKey,
        )
      }

      return currentAvailabilities
    })
  }

  function openPreview() {
    if (!canOpenPreview) {
      return
    }

    if (filterError) {
      setActionError(t(filterError))
      return
    }

    const rows = createActionRows(selectedAvailabilities)

    setPreviewRows(rows)
    setPreviewOpened(true)
    setActionError(null)
  }

  function updatePreviewQty(availability: ProductStorageAvailability, value: number | string) {
    const availabilityKey = getAvailabilityKey(availability)
    const changedQty = typeof value === 'number' && Number.isFinite(value) ? value : 0

    setPreviewRows((currentRows) =>
      currentRows.map((row) =>
        getAvailabilityKey(row.availability) === availabilityKey
          ? {
              ...row,
              changedQty,
            }
          : row,
      ),
    )
  }

  function removePreviewRow(availability: ProductStorageAvailability) {
    const availabilityKey = getAvailabilityKey(availability)

    setPreviewRows((currentRows) =>
      currentRows.filter((row) => getAvailabilityKey(row.availability) !== availabilityKey),
    )
    setSelectedAvailabilities((currentAvailabilities) =>
      currentAvailabilities.filter(
        (currentAvailability) => getAvailabilityKey(currentAvailability) !== availabilityKey,
      ),
    )
  }

  function openSingleAction(availability: ProductStorageAvailability) {
    if (!canOpenAction) {
      setActionError(t('Недостатньо прав для операції зі складською позицією'))
      return
    }

    const rows = createActionRows([availability])

    setActionModal({
      mode: 'transfer',
      rows,
      scope: 'single',
    })
    setActionForm(createActionForm(rows[0]?.changedQty))
    setActionError(null)
  }

  function openGroupAction() {
    if (!canOpenPreview) {
      setActionError(t('Недостатньо прав для попереднього перегляду'))
      return
    }

    if (!canOpenAction) {
      setActionError(t('Недостатньо прав для операції зі складською позицією'))
      return
    }

    const rows = previewRows.filter(isValidActionRow)

    if (rows.length === 0) {
      setActionError(t('Оберіть позиції з валідною кількістю'))
      return
    }

    setActionModal({
      mode: 'transfer',
      rows,
      scope: 'group',
    })
    setActionForm(createActionForm())
    setActionError(null)
  }

  function closeActionModal() {
    setActionModal(null)
    setActionForm(createActionForm())
    setActionError(null)
    setReturnConsignmentsState({
      error: null,
      isLoading: false,
      items: [],
    })
  }

  function closeStorageActions() {
    setSelectedAvailabilities([])
    setPreviewOpened(false)
    setPreviewRows([])
    closeActionModal()
  }

  function changeActionMode(mode: ProductStorageActionMode) {
    setActionModal((currentModal) => {
      if (!currentModal) {
        return currentModal
      }

      return {
        ...currentModal,
        mode,
      }
    })
    setActionError(null)
    setReturnConsignmentsState({
      error: null,
      isLoading: false,
      items: [],
    })
    setActionForm((currentForm) => ({
      ...currentForm,
      consignmentId: '',
    }))
  }

  async function submitAction() {
    if (
      !actionModal ||
      isActionSubmitting ||
      (actionModal.mode === 'transfer' && transferSubmitPromiseRef.current)
    ) {
      return
    }

    if (!canOpenAction) {
      setActionError(t('Недостатньо прав для операції зі складською позицією'))
      return
    }

    if (actionForm.isManagement && !canUseManagementActions) {
      setActionError(t('Недостатньо прав для управлінської операції'))
      return
    }

    const validationError = validateAction(actionModal, actionForm, {
      fromStorage: actionFromStorage,
      selectedConsignment: selectedReturnConsignment,
      toStorageNetUid: effectiveToStorageNetUid,
      toStorageOptions,
    })

    if (validationError) {
      setActionError(t(validationError))
      return
    }

    const fromStorage = actionFromStorage
    const selectedToStorage =
      storages.find((storage) => storage.NetUid === effectiveToStorageNetUid) || null
    const actionFromDate = toProductStorageApiDateTime(actionForm.fromDate)

    if (!fromStorage) {
      setActionError(t('Не вдалося визначити склад'))
      return
    }

    if (!tryStartActionSubmitting()) {
      return
    }
    setActionError(null)

    try {
      if (actionModal.mode === 'transfer') {
        if (!selectedToStorage) {
          setActionError(t('Оберіть склад призначення'))
          return
        }

        const transferRequest = createProductStorageTransfer({
          cellNumber: actionModal.scope === 'single' ? actionForm.cellNumber.trim() : '',
          rowNumber: actionModal.scope === 'single' ? actionForm.rowNumber.trim() : '',
          storageNumber: actionModal.scope === 'single' ? actionForm.storageNumber.trim() : '',
          productTransfer: {
            Comment: actionForm.comment.trim(),
            FromDate: actionFromDate,
            FromStorage: fromStorage,
            IsManagement: actionForm.isManagement && canUseManagementActions,
            Organization: fromStorage.Organization || selectedToStorage.Organization || null,
            ProductTransferItems: buildTransferItems(actionModal, actionForm),
            ToStorage: selectedToStorage,
          },
        })
        transferSubmitPromiseRef.current = transferRequest

        try {
          await transferRequest
        } finally {
          if (transferSubmitPromiseRef.current === transferRequest) {
            transferSubmitPromiseRef.current = null
          }
        }
      } else if (actionModal.mode === 'writeoff') {
        await createProductStorageWriteOff({
          Comment: actionForm.comment.trim(),
          DepreciatedOrderItems: buildWriteOffItems(actionModal, actionForm),
          FromDate: actionFromDate,
          IsManagement: actionForm.isManagement && canUseManagementActions,
          Organization: fromStorage.Organization || null,
          Storage: fromStorage,
        })
      } else if (selectedReturnConsignment) {
        const availability = actionModal.rows[0]?.availability

        await createProductStorageSupplyReturn({
          ClientAgreement: selectedReturnConsignment.ClientAgreement || null,
          Comment: actionForm.comment.trim(),
          FromDate: actionFromDate,
          IsManagement: actionForm.isManagement && canUseManagementActions,
          Organization: selectedReturnConsignment.Organization || null,
          Storage: fromStorage,
          Supplier: selectedReturnConsignment.Supplier || null,
          SupplyReturnItems: [
            {
              ConsignmentItemId: selectedReturnConsignment.ConsignmentItemId,
              Product: getAvailabilityProduct(availability),
              Qty: Number(actionForm.qty),
            },
          ],
        })
      }

      notifications.show({
        color: 'green',
        message: t(getActionSuccessMessage(actionModal.mode)),
      })
      closeStorageActions()
      reload()
    } catch (submitError) {
      setActionError(
        submitError instanceof Error ? submitError.message : t('Не вдалося виконати операцію'),
      )
    } finally {
      setActionSubmitting(false)
    }
  }

  async function handleExport() {
    if (!canExport || !selectedStorageNetId || filterError || isExporting) {
      return
    }

    const requestId = exportRequestRef.current + 1
    exportRequestRef.current = requestId
    const requestKey = exportScopeKeyRef.current
    const isLatestExport = () => exportRequestRef.current === requestId
    const isCurrentExport = () => isLatestExport() && exportScopeKeyRef.current === requestKey

    if (!tryStartExporting()) {
      return
    }
    setError(null)

    try {
      const document = await exportProductStorageAvailability({
        from: fromDate,
        storageNetId: selectedStorageNetId,
        to: toDate,
      })

      if (isCurrentExport()) {
        setDownloadDocument(document)
        setDownloadModalOpened(true)
      }
    } catch (exportError) {
      if (isCurrentExport()) {
        setError(
          exportError instanceof Error
            ? exportError.message
            : t('Не вдалося сформувати експорт складу'),
        )
      }
    } finally {
      if (isLatestExport()) {
        setExporting(false)
      }
    }
  }

  return {
    availabilities,
    actionError,
    actionForm,
    actionFromStorage,
    actionModal,
    columns,
    downloadDocument,
    downloadModalOpened,
    effectiveToStorageNetUid,
    error,
    filterError,
    fromDate,
    isActionSubmitting,
    canUseManagementActions,
    isExporting,
    isLoading,
    isLoadingStorages,
    isLoadingReturnConsignments: returnConsignmentsState.isLoading,
    page,
    pageSize,
    previewOpened,
    previewRows,
    returnConsignments: availableReturnConsignments,
    returnConsignmentsError: returnConsignmentsState.error,
    searchDraft,
    selectedAvailabilities,
    selectedAvailabilityKeys,
    selectedActionToStorage,
    selectedStorageNetId,
    selectedReturnConsignment,
    storageOptions,
    toDate,
    toStorageOptions,
    totalPages,
    canOpenPreview,
    canOpenAction,
    canExport,
    changeActionMode,
    closeActionModal,
    closeStorageActions,
    handleExport,
    openGroupAction,
    openPreview,
    reload,
    removePreviewRow,
    resetFilters,
    selectStorageNetId,
    setActionForm,
    setDownloadModalOpened,
    setPage,
    setPreviewOpened,
    submitAction,
    toggleAvailability,
    updateDateRange,
    updatePageSize,
    updatePreviewQty,
    updateSearch,
  }
}

export function ProductStoragesPage() {
  return (
    <PermissionGate
      permissionKey={PermissionKeys.WarehouseAccounting.Storages.Page.View}
      fallback={<ProductStoragesPermissionDenied />}
    >
      <ProductStoragesPageContent />
    </PermissionGate>
  )
}

function ProductStoragesPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати складський облік.')}
    </Alert>
  )
}

function ProductStoragesPageContent() {
  const model = useProductStoragesPageModel()

  return <ProductStoragesPageView model={model} />
}

function ProductStoragesPageView({
  model,
}: {
  model: ReturnType<typeof useProductStoragesPageModel>
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    availabilities,
    actionError,
    actionForm,
    actionFromStorage,
    actionModal,
    columns,
    downloadDocument,
    downloadModalOpened,
    effectiveToStorageNetUid,
    error,
    filterError,
    fromDate,
    isActionSubmitting,
    canUseManagementActions,
    isExporting,
    isLoading,
    isLoadingStorages,
    isLoadingReturnConsignments,
    page,
    pageSize,
    previewOpened,
    previewRows,
    returnConsignments,
    returnConsignmentsError,
    searchDraft,
    selectedAvailabilities,
    selectedAvailabilityKeys,
    selectedActionToStorage,
    selectedStorageNetId,
    selectedReturnConsignment,
    storageOptions,
    toDate,
    toStorageOptions,
    totalPages,
    canOpenAction,
    canExport,
    canOpenPreview,
    changeActionMode,
    closeActionModal,
    closeStorageActions,
    handleExport,
    openGroupAction,
    openPreview,
    reload,
    removePreviewRow,
    resetFilters,
    selectStorageNetId,
    setActionForm,
    setDownloadModalOpened,
    setPage,
    setPreviewOpened,
    submitAction,
    toggleAvailability,
    updateDateRange,
    updatePageSize,
    updatePreviewQty,
    updateSearch,
  } = model

  return (
    <Stack className="product-storages-page" gap={8}>
      <Card className="app-data-card product-storages-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-storages-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-storages-filter-row">
            <ToolbarDateRangeFilter from={fromDate} to={toDate} onChange={updateDateRange} />
            <Select
              className="product-storages-storage-filter"
              classNames={{ dropdown: 'product-storages-filter-dropdown' }}
              comboboxProps={{ width: 320, position: 'bottom-start' }}
              searchable
              allowDeselect={false}
              data={storageOptions}
              disabled={isLoadingStorages || storageOptions.length === 0}
              label={t('Склад')}
              placeholder={isLoadingStorages ? t('Завантаження') : t('Оберіть склад')}
              value={selectedStorageNetId || null}
              onChange={(value) => selectStorageNetId(value || '')}
            />
            <TextInput
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Код або назва товару')}
              value={searchDraft}
              className="product-storages-search-filter"
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              {canExport ? (
                <Button
                  className="product-storages-toolbar-action"
                  aria-label={t('Експорт')}
                  title={t('Експорт')}
                  color="gray"
                  disabled={!selectedStorageNetId || Boolean(filterError) || isExporting}
                  loading={isExporting}
                  variant="default"
                  leftSection={<Download size={18} />}
                  onClick={handleExport}
                >
                  <span className="product-storages-toolbar-action-label">{t('Експорт')}</span>
                </Button>
              ) : null}
              <Button
                className="product-storages-toolbar-action"
                aria-label={t('Скинути')}
                title={t('Скинути')}
                color="gray"
                variant="default"
                leftSection={<RotateCcw size={17} />}
                onClick={resetFilters}
              >
                <span className="product-storages-toolbar-action-label">{t('Скинути')}</span>
              </Button>
              <Paginator
                isLoading={isLoading || isLoadingStorages}
                page={page}
                pageSize={pageSize}
                pageSizeOptions={pageSizeOptions}
                totalPages={totalPages}
                onPageChange={setPage}
                onPageSizeChange={updatePageSize}
                onRefresh={() => {
                  closeStorageActions()
                  reload()
                }}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            {canOpenPreview ? (
              <Button
                className="product-storages-preview-action"
                color={CREATE_ACTION_COLOR}
                disabled={selectedAvailabilities.length === 0 || Boolean(filterError)}
                leftSection={<Eye size={16} />}
                size="sm"
                styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
                onClick={openPreview}
              >
                {t('Перегляд')} ({selectedAvailabilities.length})
              </Button>
            ) : null}
          </Group>
        </div>

        <Stack gap={8} className="product-storages-body">
          {(filterError || error || (!isLoadingStorages && storageOptions.length === 0)) && (
            <Alert color={filterError ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">
              {filterError ? t(filterError) : error || t('Складів не знайдено')}
            </Alert>
          )}

          <div className="product-storages-table">
            <DataTable
              columns={columns}
              data={availabilities}
              defaultLayout={PRODUCT_STORAGES_TABLE_DEFAULT_LAYOUT}
              emptyText={t('Товарів на складі не знайдено')}
              rowClassName={(availability) =>
                selectedAvailabilityKeys.has(getAvailabilityKey(availability))
                  ? 'is-selected'
                  : undefined
              }
              getRowId={(availability, index) => getAvailabilityKey(availability) || String(index)}
              height="100%"
              isLoading={isLoading || isLoadingStorages}
              loadingText={t('Завантаження товарів складу')}
              minWidth={1180}
              layoutVersion="product-storages-table-4"
              showLayoutControls
              tableId="product-storages"
              toolbarPortalTarget={tableToolbarSlot}
              onRowClick={(availability) => toggleAvailability(availability)}
            />
          </div>
        </Stack>
      </Card>

      {previewOpened ? (
        <Suspense fallback={null}>
          <LazyProductStoragePreviewDrawer
            canProcess={canOpenAction}
            opened
            rows={previewRows}
            onClose={() => setPreviewOpened(false)}
            onProcess={openGroupAction}
            onRemoveRow={removePreviewRow}
            onUpdateQty={updatePreviewQty}
          />
        </Suspense>
      ) : null}

      {actionModal ? (
        <ProductStorageActionModal
          actionError={actionError}
          effectiveToStorageNetUid={effectiveToStorageNetUid}
          form={actionForm}
          fromStorage={actionFromStorage}
          isLoadingReturnConsignments={isLoadingReturnConsignments}
          canUseManagementActions={canUseManagementActions}
          isSubmitting={isActionSubmitting}
          modal={actionModal}
          returnConsignments={returnConsignments}
          returnConsignmentsError={returnConsignmentsError}
          selectedReturnConsignment={selectedReturnConsignment}
          selectedToStorage={selectedActionToStorage}
          toStorageOptions={toStorageOptions}
          onChangeForm={setActionForm}
          onChangeMode={changeActionMode}
          onClose={closeActionModal}
          onSubmit={submitAction}
        />
      ) : null}

      {downloadModalOpened ? (
        <Suspense fallback={null}>
          <LazyDocumentExportModal
            document={downloadDocument}
            opened
            title={t('Експорт складу')}
            onClose={() => setDownloadModalOpened(false)}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function ProductStorageActionModal({
  actionError,
  effectiveToStorageNetUid,
  form,
  fromStorage,
  canUseManagementActions,
  isLoadingReturnConsignments,
  isSubmitting,
  modal,
  returnConsignments,
  returnConsignmentsError,
  selectedReturnConsignment,
  selectedToStorage,
  toStorageOptions,
  onChangeForm,
  onChangeMode,
  onClose,
  onSubmit,
}: {
  actionError: string | null
  effectiveToStorageNetUid: string
  form: ProductStorageActionForm
  fromStorage: ProductStorageStorage | null
  canUseManagementActions: boolean
  isLoadingReturnConsignments: boolean
  isSubmitting: boolean
  modal: NonNullable<ProductStorageActionModalState>
  returnConsignments: ProductStorageAvailableConsignment[]
  returnConsignmentsError: string | null
  selectedReturnConsignment: ProductStorageAvailableConsignment | null
  selectedToStorage: ProductStorageStorage | null
  toStorageOptions: { label: string; value: string }[]
  onChangeForm: Dispatch<SetStateAction<ProductStorageActionForm>>
  onChangeMode: (mode: ProductStorageActionMode) => void
  onClose: () => void
  onSubmit: () => void
}) {
  const { t } = useI18n()
  const isSingle = modal.scope === 'single'
  const showManagementSwitch = canUseManagementActions
  const showQuantityField = isSingle
  const showPlacementFields =
    modal.mode === 'transfer' &&
    isSingle &&
    Boolean(selectedToStorage) &&
    !selectedToStorage?.ForDefective
  const modeOptions = getActionModeOptions(modal.scope).map((option) => ({
    ...option,
    label: t(option.label),
  }))
  const singleAvailableQty = getQuantity(modal.rows[0]?.availability)
  const singleMaxQty =
    modal.mode === 'return'
      ? getReturnMaxQty(singleAvailableQty, selectedReturnConsignment)
      : singleAvailableQty
  const displayedQty = isSingle ? Number(form.qty) : sumActionRows(modal.rows)
  const footer = (
    <>
      <Button disabled={isSubmitting} variant="default" onClick={onClose}>
        {t('Скасувати')}
      </Button>
      <Button
        color={CREATE_ACTION_COLOR}
        disabled={isSubmitting}
        leftSection={getActionSubmitIcon(modal.mode)}
        loading={isSubmitting}
        onClick={onSubmit}
      >
        {t(getActionSubmitLabel(modal.mode))}
      </Button>
    </>
  )

  return (
    <AppModal
      className="app-form-sheet product-storages-action-sheet"
      closeOnClickOutside={false}
      opened
      size={780}
      title={<span className="product-storages-action-sheet-title">{t(getActionTitle(modal))}</span>}
      onClose={() => {
        if (!isSubmitting) {
          onClose()
        }
      }}
    >
      <Stack className="app-compact-form product-storages-action-content" gap={8}>
        <SegmentedControl
          className="product-storages-action-mode"
          data={modeOptions}
          disabled={isSubmitting}
          value={modal.mode}
          onChange={(value) => onChangeMode(value as ProductStorageActionMode)}
        />

        <div className="product-storages-action-summary">
          <Badge className="app-role-pill is-gray" variant="light">
            {t('Позицій')}: {modal.rows.length}
          </Badge>
          <Badge className="app-role-pill is-gray" variant="light">
            {t('Кількість')}: {formatAmount(Number.isFinite(displayedQty) ? displayedQty : 0)}
          </Badge>
          <Badge className="app-role-pill product-storages-action-storage-pill is-storage" variant="light">
            {t('Склад')}: {displayValue(fromStorage?.Name)}
          </Badge>
        </div>

        <Card className="app-section-card" withBorder padding={12}>
          <Stack gap={8}>
            <Group className="product-storages-action-date-row" align="end" gap={12}>
              <AppDateInput
                disabled={isSubmitting}
                w={220}
                maw="100%"
                label={t('Дата')}
                type="datetime-local"
                value={form.fromDate}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  onChangeForm((current) => ({ ...current, fromDate: nextValue }))
                }}
              />
              {showManagementSwitch ? (
                <Switch
                  checked={form.isManagement}
                  color={CREATE_ACTION_COLOR}
                  disabled={isSubmitting}
                  label={t('Управлінська операція')}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.checked
                    onChangeForm((current) => ({ ...current, isManagement: nextValue }))
                  }}
                />
              ) : null}
            </Group>

            {modal.mode === 'transfer' ? (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing={8}>
                <TextInput disabled label={t('Зі складу')} value={fromStorage?.Name || ''} />
                <Select
                  searchable
                  allowDeselect={false}
                  data={toStorageOptions}
                  disabled={isSubmitting || toStorageOptions.length === 0}
                  label={t('На склад')}
                  placeholder={t('Оберіть склад')}
                  value={effectiveToStorageNetUid || null}
                  onChange={(value) =>
                    onChangeForm((current) => ({ ...current, toStorageNetUid: value || '' }))
                  }
                />
              </SimpleGrid>
            ) : null}

            {showPlacementFields ? (
              <SimpleGrid className="product-storages-action-placement" cols={{ base: 1, xs: 3 }} spacing={8}>
                <TextInput
                  disabled={isSubmitting}
                  label={t('Склад')}
                  value={form.storageNumber}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value
                    onChangeForm((current) => ({ ...current, storageNumber: nextValue }))
                  }}
                />
                <TextInput
                  disabled={isSubmitting}
                  label={t('Ряд')}
                  value={form.rowNumber}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value
                    onChangeForm((current) => ({ ...current, rowNumber: nextValue }))
                  }}
                />
                <TextInput
                  disabled={isSubmitting}
                  label={t('Полиця')}
                  value={form.cellNumber}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value
                    onChangeForm((current) => ({ ...current, cellNumber: nextValue }))
                  }}
                />
              </SimpleGrid>
            ) : null}

            {modal.mode === 'return' ? (
              <Suspense fallback={null}>
                <LazyReturnConsignmentsPanel
                  disabled={isSubmitting}
                  isLoading={isLoadingReturnConsignments}
                  returnConsignments={returnConsignments}
                  selectedConsignmentId={form.consignmentId}
                  selectedReturnConsignment={selectedReturnConsignment}
                  onSelect={(consignmentId) =>
                    onChangeForm((current) => ({ ...current, consignmentId }))
                  }
                />
              </Suspense>
            ) : null}

            {showQuantityField ? (
              <NumberInput
                allowNegative={false}
                decimalScale={3}
                disabled={isSubmitting}
                w={160}
                maw="100%"
                label={t('Кількість')}
                max={singleMaxQty}
                min={0.001}
                value={form.qty}
                onChange={(value) =>
                  onChangeForm((current) => ({ ...current, qty: toNumberInputValue(value) }))
                }
              />
            ) : null}

            {modal.mode !== 'return' ? (
              <TextInput
                disabled={isSubmitting}
                label={t('Причина')}
                value={form.reason}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  onChangeForm((current) => ({ ...current, reason: nextValue }))
                }}
              />
            ) : null}

            <Textarea
              autosize
              disabled={isSubmitting}
              label={t('Коментар')}
              minRows={2}
              value={form.comment}
              onChange={(event) => {
                const nextValue = event.currentTarget.value
                onChangeForm((current) => ({ ...current, comment: nextValue }))
              }}
            />
          </Stack>
        </Card>

        {(actionError || returnConsignmentsError) && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {actionError || returnConsignmentsError}
          </Alert>
        )}
        <AppModalFooter>{footer}</AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function getActionSubmitIcon(mode: ProductStorageActionMode) {
  if (mode === 'transfer') {
    return <ArrowLeftRight size={16} />
  }

  if (mode === 'writeoff') {
    return <ClipboardList size={16} />
  }

  return <Check size={16} />
}

function useProductStoragesColumns({
  canOpenAction,
  isAllVisibleSelected,
  isSomeVisibleSelected,
  selectedAvailabilityKeys,
  onOpenAction,
  onToggleAvailability,
  onToggleVisible,
}: {
  canOpenAction: boolean
  isAllVisibleSelected: boolean
  isSomeVisibleSelected: boolean
  selectedAvailabilityKeys: Set<string>
  onOpenAction: (availability: ProductStorageAvailability) => void
  onToggleAvailability: (availability: ProductStorageAvailability, checked: boolean) => void
  onToggleVisible: (checked: boolean) => void
}): DataTableColumn<ProductStorageAvailability>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenAction, onToggleAvailability })

  useEffect(() => {
    handlersRef.current = { onOpenAction, onToggleAvailability }
  })

  return useMemo<DataTableColumn<ProductStorageAvailability>[]>(
    () => [
      {
        id: 'select',
        header: (
          <Checkbox
            aria-label={t('Вибрати всі')}
            checked={isAllVisibleSelected}
            indeterminate={isSomeVisibleSelected}
            onChange={(event) => onToggleVisible(event.currentTarget.checked)}
          />
        ),
        width: 54,
        minWidth: 54,
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        enableResizing: false,
        cell: (availability) => (
          <Checkbox
            aria-label={t('Вибрати')}
            checked={selectedAvailabilityKeys.has(getAvailabilityKey(availability))}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) =>
              handlersRef.current.onToggleAvailability(availability, event.currentTarget.checked)
            }
          />
        ),
      },
      {
        id: 'vendorCode',
        header: 'Код товару',
        width: 160,
        minWidth: 132,
        accessor: getProductCode,
        cell: (availability) => (
          <TableChip tone="document" value={displayValue(getProductCode(availability))} />
        ),
      },
      {
        id: 'productName',
        header: 'Товар',
        width: 360,
        minWidth: 260,
        accessor: getProductName,
        cell: (availability) => (
          <Text fw={600} lineClamp={2}>
            {displayValue(getProductName(availability))}
          </Text>
        ),
      },
      {
        id: 'placing',
        header: 'Розміщення',
        width: 320,
        minWidth: 220,
        accessor: (availability) => formatPlacements(getPlacements(availability)),
        cell: (availability) => (
          <Text size="sm" lineClamp={3}>
            {displayValue(formatPlacements(getPlacements(availability)))}
          </Text>
        ),
      },
      {
        id: 'qty',
        header: 'Кількість',
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: getQuantity,
        cell: (availability) => formatAmount(getQuantity(availability)),
      },
      {
        id: 'storage',
        header: 'Склад',
        width: 240,
        minWidth: 180,
        accessor: getStorageName,
        cell: (availability) => (
          <TableChip tone="storage" value={displayValue(getStorageName(availability))} />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 64,
        minWidth: 56,
        align: 'center',
        enableSorting: false,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        cell: (availability) => (
          <Group className="seo-table-action-cell" gap={4} justify="center" wrap="nowrap">
            {canOpenAction ? (
              <TableRowAction
                action="settings"
                label={t('Операція зі складської позиції')}
                onClick={() => handlersRef.current.onOpenAction(availability)}
              />
            ) : null}
          </Group>
        ),
      },
    ],
    [canOpenAction, isAllVisibleSelected, isSomeVisibleSelected, onToggleVisible, selectedAvailabilityKeys, t],
  )
}
