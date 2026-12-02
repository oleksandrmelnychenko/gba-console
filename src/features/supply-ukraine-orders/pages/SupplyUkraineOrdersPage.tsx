import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import {
  Alert,
  Badge,
  Button,
  Card,
  FileInput,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Download, Eye, FileText, ListChecks, PackageCheck, PackageOpen, Receipt, ReceiptText, RotateCcw, Route, Search } from 'lucide-react'
import { Fragment, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { useAuth } from '../../auth/useAuth'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { SUPPLY_ORDER_INCOME_STATUS_LABEL } from '../../../shared/supplyOrderIncomeStatus'
import { getSupplyUkraineOrderDisplayNumber, normalizeDisplayNumber } from '../../../shared/supplyUkraineOrderNumbers'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import {
  createSupplyOrderUkraineDeliveryExpense,
  getDirectSupplyUkraineOrders,
  getSupplyOrderCurrencies,
  getSupplyOrderServiceConsumableProducts,
  getSupplyUkraineOrders,
  printSupplyOrdersDocument,
  searchSupplyOrderServiceOrganizations,
  updateSupplyOrderUkraineDeliveryExpense,
} from '../api/supplyUkraineOrdersApi'
import {
  clearAllOrdersUkraineFilterAfterCreateState,
  createDefaultAllOrdersUkraineFilter,
  readAllOrdersUkraineFilter,
  readAllOrdersUkraineFilterAfterCreateState,
  saveAllOrdersUkraineFilter,
} from '../allOrdersUkraineFilter'
import { DirectOrderProductIncomeStatus } from '../components/DirectOrderProductIncomeStatus'
import { canOpenDirectProductIncomeFromCopy, canOpenDirectProductIncomeFromRow } from '../directOrderActions'
import { buildSupplierDisplayNames, getSupplierBaseName, getSupplierKey } from '../supplierDisplayName'
import { getDirectOrderStorageCopies, getDirectOrderStorages, type DirectOrderStorageCopy } from '../directOrderStorageCopies'
import type {
  Currency,
  DirectSupplyOrder,
  ProductDeliveryExpense,
  SupplyServiceConsumableProduct,
  SupplyServiceOrganization,
  SupplyServiceOrganizationAgreement,
  SupplyInvoice,
  SupplyOrderPrintDocument,
  SupplyOrderUkraine,
  SupplyUkraineOrderKind,
  SupplyUkraineOrderRow,
  SupplyUkraineOrdersFilter,
  SupplyUkraineOrdersResponse,
} from '../types'
import { hasSupplyProForm } from '../proFormHelpers'
import { buildSupplyOrderCurrencyFilterOptions } from '../currencyFilter'
import {
  getDirectOrderAmountBreakdown,
  getInvoiceAmountBreakdown,
  getToUkraineOrderAmountBreakdown,
} from '../orderAmountBreakdown'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import '../../../shared/ui/console-table-page.css'
import './supply-ukraine-orders.css'

const DEFAULT_PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE
const SUPPLY_ORGANIZATION_SEARCH_DEBOUNCE_MS = 300
const ORDERS_TABLE_MIN_WIDTH = 1460
const ORDER_INVOICES_TABLE_MIN_WIDTH = 1160
const ORDERS_TABLE_DEFAULT_LAYOUT: DataTableDefaultLayout = {
  columnOrder: ['order', 'netPrice', 'vatAmount', 'grossPrice', 'qty', 'additionalPercent', 'organization', 'responsible', 'isPlaced', 'kind'],
  columnSizing: {
    additionalPercent: 96,
    grossPrice: 148,
    isPlaced: 96,
    kind: 112,
    netPrice: 148,
    order: 540,
    organization: 260,
    qty: 86,
    responsible: 158,
    vatAmount: 136,
  },
  columnVisibility: {
    additionalPercent: false,
    responsible: false,
  },
  density: 'compact',
} satisfies DataTableDefaultLayout
const ORDER_INVOICES_TABLE_DEFAULT_LAYOUT: DataTableDefaultLayout = {
  columnOrder: ['invoice', 'invoiceDate', 'qty', 'netPrice', 'vatAmount', 'grossPrice', 'isPlaced'],
  columnSizing: {
    grossPrice: 148,
    invoice: 360,
    invoiceDate: 154,
    isPlaced: 132,
    netPrice: 148,
    qty: 110,
    vatAmount: 136,
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const TYPE_OPTIONS: Array<{ label: string, value: SupplyUkraineOrderKind }> = [
  { label: 'Всі', value: 'all' },
  { label: 'Поставки в Україну', value: 'toUkraine' },
  { label: 'Замовлення Україна', value: 'direct' },
]

const PERMISSION_CREATE_TO_UKRAINE = PermissionKeys.OrdersUkraine.Order.OpenArrival
const PERMISSION_CREATE_DIRECT = PermissionKeys.OrdersUkraine.Order.OpenOrder
const PERMISSION_PRINT = PermissionKeys.OrdersUkraine.Order.DownloadDocuments
const PERMISSION_TO_UKRAINE_PLACEMENT = PermissionKeys.OrdersUkraine.Order.OpenPlacement
const PERMISSION_TO_UKRAINE_VIEW = PermissionKeys.OrdersUkraine.Order.OpenOverview
const PERMISSION_TO_UKRAINE_PROTOCOLS = PermissionKeys.OrdersUkraine.Order.CreatePaymentTask
const PERMISSION_TO_UKRAINE_OFFICIAL_COSTS = PermissionKeys.OrdersUkraine.Order.AddDeliveryCosts
const PERMISSION_DIRECT_INVOICES = PermissionKeys.OrdersUkraine.Order.OpenProducts
const PERMISSION_DIRECT_SPECIFICATIONS = PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes
const PERMISSION_DIRECT_LOGISTICS = PermissionKeys.OrdersUkraine.Order.OpenLogisticWay
const PERMISSION_DIRECT_PRODUCT_INCOME = PermissionKeys.OrdersUkraine.Order.OpenProductIncome

type OrdersState = {
  directOrders: DirectSupplyOrder[]
  directTotal: number
  error: string | null
  isLoading: boolean
  toUkraineOrders: SupplyOrderUkraine[]
  toUkraineTotal: number
}

type OrdersAction =
  | { type: 'loading' }
  | {
    directOrders: DirectSupplyOrder[]
    directTotal: number
    toUkraineOrders: SupplyOrderUkraine[]
    toUkraineTotal: number
    type: 'loaded'
  }
  | { error: string; type: 'failed' }

type CurrenciesState = {
  error: string | null
  items: Currency[]
}

type CurrenciesAction =
  | { currencies: Currency[]; type: 'loaded' }
  | { error: string; type: 'failed' }

type OrderActionsPermissions = {
  canOpenDirectInvoices: boolean
  canOpenDirectLogistics: boolean
  canOpenDirectProductIncome: boolean
  canOpenDirectSpecifications: boolean
  canOpenToUkraineOfficialCosts: boolean
  canOpenToUkrainePlacement: boolean
  canOpenToUkraineProtocols: boolean
  canOpenToUkraineView: boolean
}

type OrdersUiState = {
  activeFilters: SupplyUkraineOrdersFilter
  downloadDocument: SupplyOrderPrintDocument | null
  downloadError: string | null
  downloadOpened: boolean
  filterDraft: SupplyUkraineOrdersFilter
  isDownloading: boolean
  officialCostsRow: SupplyUkraineOrderRow | null
  page: number
  pageSize: number
  selectedRow: SupplyUkraineOrderRow | null
}

type OrdersUiAction =
  | { patch: Partial<SupplyUkraineOrdersFilter>; type: 'patchFilterDraft' }
  | { filters: SupplyUkraineOrdersFilter; type: 'setActiveFilters' }
  | { filters: SupplyUkraineOrdersFilter; type: 'resetFilters' }
  | { page: number; type: 'setPage' }
  | { pageSize: number; type: 'setPageSize' }
  | { row: SupplyUkraineOrderRow | null; type: 'setSelectedRow' }
  | { row: SupplyUkraineOrderRow | null; type: 'setOfficialCostsRow' }
  | { type: 'openDownload' }
  | { document: SupplyOrderPrintDocument | null; type: 'setDownloadDocument' }
  | { error: string | null; type: 'setDownloadError' }
  | { isDownloading: boolean; type: 'setDownloading' }
  | { type: 'closeDownload' }

const initialState: OrdersState = {
  directOrders: [],
  directTotal: 0,
  error: null,
  isLoading: true,
  toUkraineOrders: [],
  toUkraineTotal: 0,
}

const initialCurrenciesState: CurrenciesState = {
  error: null,
  items: [],
}

function ordersReducer(state: OrdersState, action: OrdersAction): OrdersState {
  switch (action.type) {
    case 'loading':
      return { ...state, error: null, isLoading: true }
    case 'loaded':
      return {
        directOrders: action.directOrders,
        directTotal: action.directTotal,
        error: null,
        isLoading: false,
        toUkraineOrders: action.toUkraineOrders,
        toUkraineTotal: action.toUkraineTotal,
      }
    case 'failed':
      return {
        directOrders: [],
        directTotal: 0,
        error: action.error,
        isLoading: false,
        toUkraineOrders: [],
        toUkraineTotal: 0,
      }
  }
}

function currenciesReducer(_state: CurrenciesState, action: CurrenciesAction): CurrenciesState {
  switch (action.type) {
    case 'loaded':
      return { error: null, items: action.currencies }
    case 'failed':
      return { error: action.error, items: [] }
  }
}

function createInitialOrdersUiState({
  defaultFilters,
  initialSearchParams,
}: {
  defaultFilters: SupplyUkraineOrdersFilter
  initialSearchParams: URLSearchParams
}): OrdersUiState {
  const savedFilters = readAllOrdersUkraineFilter(defaultFilters)
  const initialFilters: SupplyUkraineOrdersFilter = {
    currencyId: initialSearchParams.get('currency') ?? savedFilters.currencyId,
    from: readUrlDateParam(initialSearchParams, 'from', savedFilters.from),
    search: initialSearchParams.get('q') ?? (savedFilters.search ?? ''),
    supplier: initialSearchParams.get('supplier') ?? savedFilters.supplier,
    to: readUrlDateParam(initialSearchParams, 'to', savedFilters.to),
    type: readUrlEnumParam(
      initialSearchParams,
      'type',
      ['all', 'toUkraine', 'direct'] as const,
      savedFilters.type,
    ),
  }

  return {
    activeFilters: initialFilters,
    downloadDocument: null,
    downloadError: null,
    downloadOpened: false,
    filterDraft: initialFilters,
    isDownloading: false,
    officialCostsRow: null,
    page: readUrlPositiveIntParam(initialSearchParams, 'page', 1),
    pageSize: DEFAULT_PAGE_SIZE,
    selectedRow: null,
  }
}

function ordersUiReducer(state: OrdersUiState, action: OrdersUiAction): OrdersUiState {
  switch (action.type) {
    case 'patchFilterDraft':
      return { ...state, filterDraft: { ...state.filterDraft, ...action.patch } }
    case 'setActiveFilters':
      return {
        ...state,
        activeFilters: action.filters,
        page: 1,
      }
    case 'resetFilters':
      return {
        ...state,
        activeFilters: action.filters,
        filterDraft: action.filters,
        page: 1,
      }
    case 'setPage':
      return { ...state, page: action.page }
    case 'setPageSize':
      return { ...state, page: 1, pageSize: action.pageSize }
    case 'setSelectedRow':
      return { ...state, selectedRow: action.row }
    case 'setOfficialCostsRow':
      return { ...state, officialCostsRow: action.row }
    case 'openDownload':
      return {
        ...state,
        downloadDocument: null,
        downloadError: null,
        downloadOpened: true,
        isDownloading: true,
      }
    case 'setDownloadDocument':
      return { ...state, downloadDocument: action.document }
    case 'setDownloadError':
      return { ...state, downloadError: action.error }
    case 'setDownloading':
      return { ...state, isDownloading: action.isDownloading }
    case 'closeDownload':
      return {
        ...state,
        downloadDocument: null,
        downloadError: null,
        downloadOpened: false,
        isDownloading: false,
      }
  }
}

function useSupplyUkraineOrdersPageController() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const { hasPermission } = useAuth()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const defaultFilters = useMemo(() => createDefaultAllOrdersUkraineFilter(), [])
  const [uiState, dispatchUi] = useReducer(
    ordersUiReducer,
    { defaultFilters, initialSearchParams },
    createInitialOrdersUiState,
  )
  const [state, dispatchOrders] = useReducer(ordersReducer, initialState)
  const [currenciesState, dispatchCurrencies] = useReducer(currenciesReducer, initialCurrenciesState)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const {
    activeFilters,
    downloadDocument,
    downloadError,
    downloadOpened,
    filterDraft,
    isDownloading,
    officialCostsRow,
    page,
    pageSize,
    selectedRow,
  } = uiState

  useUrlQuerySync({
    type: activeFilters.type !== defaultFilters.type ? activeFilters.type : null,
    from: activeFilters.from !== defaultFilters.from ? activeFilters.from : null,
    to: activeFilters.to !== defaultFilters.to ? activeFilters.to : null,
    currency: activeFilters.currencyId || null,
    supplier: activeFilters.supplier.trim() || null,
    q: activeFilters.search?.trim() || null,
    page: page > 1 ? String(page) : null,
  })
  const filtersAfterCreate = readAllOrdersUkraineFilterAfterCreateState(location.state)

  useEffect(() => {
    if (!filtersAfterCreate) {
      return
    }

    dispatchUi({ filters: filtersAfterCreate, type: 'resetFilters' })
    saveAllOrdersUkraineFilter(filtersAfterCreate)
    navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: clearAllOrdersUkraineFilterAfterCreateState(location.state),
    })
  }, [filtersAfterCreate, location.hash, location.pathname, location.search, location.state, navigate])

  // Debounced supplier search: the «Постачальник» box filters as you type. After a short pause we
  // commit the typed name to the active filters (which re-fetches), so the search runs without the
  // user hunting for a refresh button. Enter still applies immediately.
  const [debouncedSupplier] = useDebouncedValue(filterDraft.supplier, 400)
  useEffect(() => {
    if (debouncedSupplier !== filterDraft.supplier || debouncedSupplier === activeFilters.supplier) {
      return
    }

    dispatchUi({ filters: { ...activeFilters, supplier: debouncedSupplier }, type: 'setActiveFilters' })
  }, [debouncedSupplier, filterDraft.supplier, activeFilters])

  const [debouncedSearch] = useDebouncedValue(filterDraft.search ?? '', 400)
  useEffect(() => {
    if (debouncedSearch !== (filterDraft.search ?? '') || debouncedSearch === (activeFilters.search ?? '')) {
      return
    }

    dispatchUi({ filters: { ...activeFilters, search: debouncedSearch }, type: 'setActiveFilters' })
  }, [debouncedSearch, filterDraft.search, activeFilters])

  const requestIdRef = useRef(0)
  const downloadRequestRef = useRef(0)
  const filterError = getFilterError(activeFilters)
  const canCreateToUkraine = hasPermission(PERMISSION_CREATE_TO_UKRAINE)
  const canCreateDirect = hasPermission(PERMISSION_CREATE_DIRECT)
  const canPrint = hasPermission(PERMISSION_PRINT)
  const canOpenToUkrainePlacement = hasPermission(PERMISSION_TO_UKRAINE_PLACEMENT)
  const canOpenToUkraineView = hasPermission(PERMISSION_TO_UKRAINE_VIEW)
  const canOpenToUkraineProtocols = hasPermission(PERMISSION_TO_UKRAINE_PROTOCOLS)
  const canOpenToUkraineOfficialCosts = hasPermission(PERMISSION_TO_UKRAINE_OFFICIAL_COSTS)
  const canOpenDirectInvoices = hasPermission(PERMISSION_DIRECT_INVOICES)
  const canOpenDirectSpecifications = hasPermission(PERMISSION_DIRECT_SPECIFICATIONS)
  const canOpenDirectLogistics = hasPermission(PERMISSION_DIRECT_LOGISTICS)
  const canOpenDirectProductIncome = hasPermission(PERMISSION_DIRECT_PRODUCT_INCOME)
  const reloadFromRealtime = useCallback(() => {
    reload()
  }, [])

  useRealtimeEvent(realtimeEvents.supplyOrderAdded, reloadFromRealtime)
  useRealtimeEvent(realtimeEvents.supplyOrderNotification, reloadFromRealtime)

  useEffect(() => {
    let cancelled = false

    async function loadCurrencies() {
      try {
        const nextCurrencies = await getSupplyOrderCurrencies()

        if (!cancelled) {
          dispatchCurrencies({ currencies: nextCurrencies, type: 'loaded' })
        }
      } catch (error) {
        if (!cancelled) {
          dispatchCurrencies({
            error: error instanceof Error ? error.message : t('Не вдалося завантажити валюти'),
            type: 'failed',
          })
        }
      }
    }

    void loadCurrencies()

    return () => {
      cancelled = true
    }
  }, [t])

  useEffect(() => {
    saveAllOrdersUkraineFilter(activeFilters)
  }, [activeFilters])

  useEffect(() => {
    if (filterError) {
      return
    }

    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    const offset = (page - 1) * pageSize
    const isAllTypes = activeFilters.type === 'all'
    const params = {
      currencyId: activeFilters.currencyId,
      from: activeFilters.from,
      limit: isAllTypes ? page * pageSize : pageSize,
      offset: isAllTypes ? 0 : offset,
      supplierName: activeFilters.supplier,
      to: activeFilters.to,
      value: activeFilters.search ?? '',
    }

    dispatchOrders({ type: 'loading' })

    void Promise.all([
      activeFilters.type === 'direct'
        ? Promise.resolve<SupplyUkraineOrdersResponse<SupplyOrderUkraine>>({ items: [], totalQty: 0 })
        : getSupplyUkraineOrders(params),
      activeFilters.type === 'toUkraine'
        ? Promise.resolve<SupplyUkraineOrdersResponse<DirectSupplyOrder>>({ items: [], totalQty: 0 })
        : getDirectSupplyUkraineOrders(params),
    ])
      .then(([toUkraineResult, directResult]) => {
        if (requestIdRef.current !== requestId) {
          return
        }

        dispatchOrders({
          directOrders: directResult.items,
          directTotal: directResult.totalQty,
          toUkraineOrders: toUkraineResult.items,
          toUkraineTotal: toUkraineResult.totalQty,
          type: 'loaded',
        })
      })
      .catch((error: unknown) => {
        if (requestIdRef.current !== requestId) {
          return
        }

        dispatchOrders({
          error: error instanceof Error ? error.message : t('Не вдалося завантажити замовлення'),
          type: 'failed',
        })
      })
  }, [activeFilters, filterError, page, pageSize, reloadKey, t])

  const pageOffset = (page - 1) * pageSize
  const rows = useMemo(
    () => buildRows(
      state.toUkraineOrders,
      state.directOrders,
      activeFilters.type === 'all' ? pageOffset : 0,
      pageSize,
      pageOffset,
    ),
    [activeFilters.type, pageOffset, pageSize, state.directOrders, state.toUkraineOrders],
  )
  const totalQty = state.toUkraineTotal + state.directTotal
  const totalPages = Math.max(1, Math.ceil(totalQty / pageSize))
  const currencyOptions = useMemo(
    () => buildSupplyOrderCurrencyFilterOptions(currenciesState.items),
    [currenciesState.items],
  )
  const orderActionsPermissions = useMemo<OrderActionsPermissions>(
    () => ({
      canOpenDirectInvoices,
      canOpenDirectLogistics,
      canOpenDirectProductIncome,
      canOpenDirectSpecifications,
      canOpenToUkraineOfficialCosts,
      canOpenToUkrainePlacement,
      canOpenToUkraineProtocols,
      canOpenToUkraineView,
    }),
    [
      canOpenDirectInvoices,
      canOpenDirectLogistics,
      canOpenDirectProductIncome,
      canOpenDirectSpecifications,
      canOpenToUkraineOfficialCosts,
      canOpenToUkrainePlacement,
      canOpenToUkraineProtocols,
      canOpenToUkraineView,
    ],
  )
  function updateFilterDraft(patch: Partial<SupplyUkraineOrdersFilter>) {
    dispatchUi({ patch, type: 'patchFilterDraft' })
  }

  function applyFilterPatch(patch: Partial<SupplyUkraineOrdersFilter>) {
    dispatchUi({ patch, type: 'patchFilterDraft' })
    dispatchUi({ filters: { ...filterDraft, ...patch }, type: 'setActiveFilters' })
  }

  // Type, date, and currency changes apply immediately; only free-text input is debounced.
  function applyTypeFilter(type: SupplyUkraineOrderKind) {
    applyFilterPatch({ type })
  }

  function refreshOrders() {
    dispatchUi({ filters: filterDraft, type: 'setActiveFilters' })
    reload()
  }

  function resetFilters() {
    dispatchUi({ filters: defaultFilters, type: 'resetFilters' })
    saveAllOrdersUkraineFilter(defaultFilters)
  }

  function changePageSize(value: string | null) {
    const nextPageSize = Number(value || DEFAULT_PAGE_SIZE)
    dispatchUi({
      pageSize: Number.isFinite(nextPageSize) ? nextPageSize : DEFAULT_PAGE_SIZE,
      type: 'setPageSize',
    })
  }

  function openRow(row: SupplyUkraineOrderRow) {
    if (row.kind !== 'invoice') {
      dispatchUi({ row, type: 'setSelectedRow' })
    }
  }

  function navigateFromModal(path: string) {
    dispatchUi({ row: null, type: 'setSelectedRow' })
    navigate(path, { state: buildOverlayNavigationState(location) })
  }

  function openOfficialCosts(row: SupplyUkraineOrderRow) {
    dispatchUi({ row: null, type: 'setSelectedRow' })
    dispatchUi({ row, type: 'setOfficialCostsRow' })
  }

  const closeDownload = useCallback(() => {
    downloadRequestRef.current += 1
    dispatchUi({ type: 'closeDownload' })
  }, [])

  async function downloadPrintDocument() {
    const requestId = downloadRequestRef.current + 1
    downloadRequestRef.current = requestId
    dispatchUi({ type: 'openDownload' })

    try {
      const document = await printSupplyOrdersDocument(activeFilters.from, activeFilters.to, buildPrintColumns(t), {
        currencyId: activeFilters.currencyId,
        supplierName: activeFilters.supplier,
        type: activeFilters.type,
        value: activeFilters.search ?? '',
      })

      if (downloadRequestRef.current === requestId) {
        dispatchUi({ document, type: 'setDownloadDocument' })
      }
    } catch (error) {
      if (downloadRequestRef.current === requestId) {
        dispatchUi({
          error: error instanceof Error ? error.message : t('Документ недоступний для завантаження'),
          type: 'setDownloadError',
        })
      }
    } finally {
      if (downloadRequestRef.current === requestId) {
        dispatchUi({ isDownloading: false, type: 'setDownloading' })
      }
    }
  }

  return {
    changePage: (nextPage: number) => dispatchUi({ page: nextPage, type: 'setPage' }),
    changePageSize,
    closeDownload,
    closeOfficialCosts: () => dispatchUi({ row: null, type: 'setOfficialCostsRow' }),
    closeRow: () => dispatchUi({ row: null, type: 'setSelectedRow' }),
    createDirect: () => navigate('/orders/ukraine/all/new', { state: buildOverlayNavigationState(location) }),
    createPermissions: { canCreateDirect, canCreateToUkraine, canPrint },
    createToUkraine: () => navigate('/orders/ukraine/to-ukraine/new', { state: buildOverlayNavigationState(location) }),
    currenciesState,
    currencyOptions,
    downloadDocument,
    downloadError,
    downloadOpened,
    downloadPrintDocument,
    filterDraft,
    filterError,
    isDownloading,
    navigateFromModal,
    officialCostsRow,
    officialCostsSaved: () => {
      dispatchUi({ row: null, type: 'setOfficialCostsRow' })
      reload()
    },
    openOfficialCosts,
    openRow,
    orderActionsPermissions,
    page,
    pageSize,
    applyTypeFilter,
    refreshOrders,
    resetFilters,
    rows,
    selectedRow,
    state,
    totalPages,
    applyFilterPatch,
    updateFilterDraft,
  }
}

export function SupplyUkraineOrdersPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.OrdersUkraine.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду замовлень України')}
      </Alert>
    )
  }

  return <SupplyUkraineOrdersPageContent />
}

function SupplyUkraineOrdersPageContent() {
  const {
    changePage,
    changePageSize,
    closeDownload,
    closeOfficialCosts,
    closeRow,
    createDirect,
    createPermissions,
    createToUkraine,
    currenciesState,
    currencyOptions,
    downloadDocument,
    downloadError,
    downloadOpened,
    downloadPrintDocument,
    filterDraft,
    filterError,
    isDownloading,
    navigateFromModal,
    officialCostsRow,
    officialCostsSaved,
    openOfficialCosts,
    openRow,
    orderActionsPermissions,
    page,
    pageSize,
    applyTypeFilter,
    refreshOrders,
    resetFilters,
    rows,
    selectedRow,
    state,
    totalPages,
    applyFilterPatch,
    updateFilterDraft,
  } = useSupplyUkraineOrdersPageController()

  return (
    <Stack className="supply-ukraine-orders-page" gap={8}>
      <OrdersListCard
        canPrint={createPermissions.canPrint}
        createPermissions={createPermissions}
        currenciesError={currenciesState.error}
        currencyOptions={currencyOptions}
        filterDraft={filterDraft}
        filterError={filterError}
        isDownloading={isDownloading}
        orderError={state.error}
        page={page}
        pageSize={pageSize}
        rows={filterError ? [] : rows}
        state={state}
        totalPages={totalPages}
        onChangePage={changePage}
        onChangePageSize={changePageSize}
        onDownload={downloadPrintDocument}
        onApplyFilterPatch={applyFilterPatch}
        onApplyType={applyTypeFilter}
        onFilterDraftChange={updateFilterDraft}
        onCreateDirect={createDirect}
        onCreateToUkraine={createToUkraine}
        onRefresh={refreshOrders}
        onResetFilters={resetFilters}
        onRowClick={openRow}
      />

      <OrdersPageModals
        downloadDocument={downloadDocument}
        downloadError={downloadError}
        downloadOpened={downloadOpened}
        isDownloading={isDownloading}
        officialCostsRow={officialCostsRow}
        permissions={orderActionsPermissions}
        selectedRow={selectedRow}
        onCloseDownload={closeDownload}
        onCloseOfficialCosts={closeOfficialCosts}
        onCloseRow={closeRow}
        onNavigate={navigateFromModal}
        onOpenOfficialCosts={openOfficialCosts}
        onOfficialCostsSaved={officialCostsSaved}
      />
    </Stack>
  )
}

function OrdersListCard({
  canPrint,
  createPermissions,
  currenciesError,
  currencyOptions,
  filterDraft,
  filterError,
  isDownloading,
  orderError,
  page,
  pageSize,
  rows,
  state,
  totalPages,
  onChangePage,
  onChangePageSize,
  onCreateDirect,
  onCreateToUkraine,
  onDownload,
  onApplyFilterPatch,
  onApplyType,
  onFilterDraftChange,
  onRefresh,
  onResetFilters,
  onRowClick,
}: {
  canPrint: boolean
  createPermissions: { canCreateDirect: boolean; canCreateToUkraine: boolean }
  currenciesError: string | null
  currencyOptions: Array<{ label: string, value: string }>
  filterDraft: SupplyUkraineOrdersFilter
  filterError: string | null
  isDownloading: boolean
  orderError: string | null
  page: number
  pageSize: number
  rows: SupplyUkraineOrderRow[]
  state: OrdersState
  totalPages: number
  onChangePage: (page: number) => void
  onChangePageSize: (value: string | null) => void
  onCreateDirect: () => void
  onCreateToUkraine: () => void
  onDownload: () => void
  onApplyFilterPatch: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onApplyType: (type: SupplyUkraineOrderKind) => void
  onFilterDraftChange: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onRefresh: () => void
  onResetFilters: () => void
  onRowClick: (row: SupplyUkraineOrderRow) => void
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const columns = useSupplyUkraineOrderColumns()

  return (
    <Card className="app-data-card supply-ukraine-orders-card" withBorder radius="md" padding={0}>
      <OrdersFilterToolbar
        canPrint={canPrint}
        createPermissions={createPermissions}
        currencyOptions={currencyOptions}
        filterDraft={filterDraft}
        isDownloading={isDownloading}
        isLoading={state.isLoading}
        page={page}
        pageSize={pageSize}
        totalPages={totalPages}
        onChangePage={onChangePage}
        onChangePageSize={onChangePageSize}
        onCreateDirect={onCreateDirect}
        onCreateToUkraine={onCreateToUkraine}
        onDownload={onDownload}
        onApplyFilterPatch={onApplyFilterPatch}
        onApplyType={onApplyType}
        onFilterDraftChange={onFilterDraftChange}
        onRefresh={onRefresh}
        onResetFilters={onResetFilters}
        onTableToolbarSlotMount={setTableToolbarSlot}
      />

      {currenciesError && (
        <Alert className="console-table-alert" color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {currenciesError}
        </Alert>
      )}

      {(orderError || filterError) && (
        <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
          {filterError || orderError}
        </Alert>
      )}

      <div className="supply-ukraine-orders-table">
        <SupplyUkraineOrdersRoster
          emptyText={t('Замовлень не знайдено')}
          isLoading={state.isLoading}
          loadingText={t('Завантаження замовлень')}
          rows={rows}
          tableToolbarSlot={tableToolbarSlot}
          columns={columns}
          onRowClick={onRowClick}
        />
      </div>
    </Card>
  )
}

function useSupplyUkraineOrderColumns(): DataTableColumn<SupplyUkraineOrderRow>[] {
  const { t } = useI18n()

  return useMemo(
    () => [
      {
        accessor: (row) => [row.supplier, row.number, row.invoiceNumber].filter(Boolean).join(' '),
        cell: (row) => <OrderMainGridCell row={row} />,
        fill: true,
        header: t('Замовлення / постачальник'),
        id: 'order',
        minWidth: 440,
        width: 540,
      },
      {
        accessor: (row) => row.netPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.netPrice} />,
        header: t('Нетто'),
        id: 'netPrice',
        minWidth: 108,
        width: 126,
      },
      {
        accessor: (row) => row.vatAmount ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.vatAmount} />,
        header: t('ПДВ'),
        id: 'vatAmount',
        minWidth: 100,
        width: 110,
      },
      {
        accessor: (row) => row.grossPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.grossPrice} />,
        header: t('З ПДВ'),
        id: 'grossPrice',
        minWidth: 108,
        width: 126,
      },
      {
        accessor: (row) => row.qty ?? null,
        align: 'right',
        cell: (row) => (
          <div className="supply-order-metric-cell is-qty">
            <OrderMetricValue label="#" value={formatAmountCell(row.qty)} />
          </div>
        ),
        header: t('К-сть'),
        id: 'qty',
        minWidth: 78,
        width: 86,
      },
      {
        accessor: (row) => row.additionalPercent ?? null,
        align: 'right',
        cell: (row) => (
          <div className="supply-order-metric-cell is-percent">
            <OrderMetricValue label="%" value={formatAmountCell(row.additionalPercent)} />
          </div>
        ),
        header: t('% дод.'),
        id: 'additionalPercent',
        minWidth: 88,
        width: 96,
      },
      {
        accessor: (row) => [row.organization, row.agreement].filter(Boolean).join(' '),
        cell: (row) => <OrderOrganizationGridCell row={row} />,
        header: t('Організація / договір'),
        id: 'organization',
        minWidth: 220,
        width: 260,
      },
      {
        accessor: (row) => row.responsible ?? '',
        cell: (row) => <OrderResponsibleGridCell value={displayTableValue(row.responsible)} />,
        header: t('Відповідальний'),
        id: 'responsible',
        minWidth: 150,
        width: 158,
      },
      {
        accessor: (row) => (row.isPlaced ? 1 : 0),
        align: 'center',
        cell: (row) => <OrderPlacedCell value={row.isPlaced} />,
        header: t(SUPPLY_ORDER_INCOME_STATUS_LABEL),
        id: 'isPlaced',
        minWidth: 92,
        width: 96,
      },
      {
        accessor: (row) => row.kind,
        align: 'center',
        cell: (row) => <OrderKindCell row={row} />,
        header: t('Тип'),
        id: 'kind',
        minWidth: 104,
        width: 112,
      },
    ],
    [t],
  )
}

function SupplyUkraineOrdersRoster({
  columns,
  emptyText,
  isLoading,
  loadingText,
  rows,
  tableToolbarSlot,
  onRowClick,
}: {
  columns: DataTableColumn<SupplyUkraineOrderRow>[]
  emptyText: string
  isLoading: boolean
  loadingText: string
  rows: SupplyUkraineOrderRow[]
  tableToolbarSlot: HTMLDivElement | null
  onRowClick: (row: SupplyUkraineOrderRow) => void
}) {
  const { t } = useI18n()

  return (
    <DataTable
      columns={columns}
      data={rows}
      defaultLayout={ORDERS_TABLE_DEFAULT_LAYOUT}
      emptyText={emptyText}
      expandColumnLabels={{ collapseRow: t('Згорнути'), expandRow: t('Розгорнути') }}
      getRowCanExpand={(row) => row.kind === 'direct' && (row.directOrder?.SupplyInvoices?.length ?? 0) > 0}
      getRowId={getSupplyOrderRosterRowId}
      height="100%"
      isLoading={isLoading}
      layoutVersion="supply-ukraine-orders-table-4"
      loadingText={loadingText}
      minWidth={ORDERS_TABLE_MIN_WIDTH}
      renderExpandedRow={(row) => row.directOrder ? <SupplyOrderInvoicesExpand order={row.directOrder} supplier={row.supplier} /> : null}
      rowClassName={(row) => `supply-orders-table-row is-${row.kind}`}
      showLayoutControls
      tableId="supply-ukraine-orders"
      toolbarPortalTarget={tableToolbarSlot}
      onRowClick={onRowClick}
    />
  )
}

function useSupplyOrderInvoiceColumns(): DataTableColumn<SupplyUkraineOrderRow>[] {
  const { t } = useI18n()

  return useMemo(
    () => [
      {
        accessor: (row) => [row.invoiceNumber, row.number, row.agreement].filter(Boolean).join(' '),
        cell: (row) => <InvoiceMainCell row={row} />,
        fill: true,
        header: t('Інвойс'),
        id: 'invoice',
        minWidth: 340,
        width: 360,
      },
      {
        accessor: (row) => toTimestamp(row.invoiceDate),
        align: 'right',
        cell: (row) => {
          const label = formatCompactDateTimeCell(row.invoiceDate)

          return <span className="supply-invoice-date" title={nativeTitle(label)}>{label}</span>
        },
        header: t('Дата'),
        id: 'invoiceDate',
        minWidth: 146,
        width: 154,
      },
      {
        accessor: (row) => row.qty ?? null,
        align: 'right',
        cell: (row) => <OrderMetricValue label="#" value={formatAmountCell(row.qty)} />,
        header: t('К-сть'),
        id: 'qty',
        minWidth: 104,
        width: 110,
      },
      {
        accessor: (row) => row.netPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.netPrice} />,
        header: t('Нетто'),
        id: 'netPrice',
        minWidth: 124,
        width: 132,
      },
      {
        accessor: (row) => row.vatAmount ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.vatAmount} />,
        header: t('ПДВ'),
        id: 'vatAmount',
        minWidth: 112,
        width: 120,
      },
      {
        accessor: (row) => row.grossPrice ?? null,
        align: 'right',
        cell: (row) => <OrderMoneyCell currency={row.currency} value={row.grossPrice} />,
        header: t('З ПДВ'),
        id: 'grossPrice',
        minWidth: 124,
        width: 132,
      },
      {
        accessor: (row) => (row.isPlaced ? 1 : 0),
        align: 'center',
        cell: (row) => <OrderPlacedCell value={row.isPlaced} />,
        header: t(SUPPLY_ORDER_INCOME_STATUS_LABEL),
        id: 'isPlaced',
        minWidth: 124,
        width: 132,
      },
    ],
    [t],
  )
}

function getSupplyOrderRosterRowId(row: SupplyUkraineOrderRow, index: number): string {
  return String(row.netUid || `${row.kind}-${row.number || ''}-${index}`)
}

function OrderMainGridCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()
  const supplier = displayTableValue(row.supplier)
  const orderNumber = displayTableValue(row.number)
  const createdDate = formatCompactDateTimeCell(row.createdDate)
  const orderDate = formatCompactDateTimeCell(row.orderDate)
  const invoiceNumber = displayTableValue(row.invoiceNumber)
  const invoiceDate = formatCompactDateTimeCell(row.invoiceDate)
  const metaItems: OrderMetaItem[] = []

  if (orderDate) {
    metaItems.push({ label: t('від'), value: orderDate, strong: true })
  }

  if (createdDate && createdDate !== orderDate) {
    metaItems.push({ label: t('ств.'), value: createdDate })
  }

  if (invoiceNumber) {
    metaItems.push({ label: t('інв.'), value: invoiceNumber })
  }

  if (invoiceDate) {
    metaItems.push({ label: t('дата інв.'), value: invoiceDate })
  }

  if (row.source) {
    metaItems.push({ label: t('джерело'), tag: true, tagTone: 'cyan', value: row.source })
  }

  for (const storage of row.storages?.length ? row.storages : row.storage ? [row.storage] : []) {
    metaItems.push({
      label: t('склад'),
      tag: true,
      tagTone: getStorageTagTone(storage),
      value: storage,
    })
  }

  return (
    <div className="supply-order-main-cell">
      <div className="supply-order-main-body">
        <div className="supply-order-main-title-row">
          {orderNumber ? (
            <span className="supply-order-main-number" title={nativeTitle(orderNumber)}>
              <span aria-hidden>№</span>
              {orderNumber}
            </span>
          ) : null}
          <span className="supply-order-main-title" title={nativeTitle(supplier)}>{supplier}</span>
        </div>
        {metaItems.length ? <OrderMetaLine items={metaItems} /> : null}
      </div>
    </div>
  )
}

function OrderOrganizationGridCell({ row }: { row: SupplyUkraineOrderRow }) {
  const organization = displayTableValue(row.organization)
  const agreement = displayTableValue(row.agreement)

  return (
    <span className="supply-order-organization-cell">
      <TableChip tone="product" value={organization} />
      {agreement ? (
        <TableChip tone="document" value={agreement} />
      ) : null}
    </span>
  )
}

function OrderResponsibleGridCell({ value }: { value: string }) {
  return (
    <span className="supply-order-responsible-cell" title={nativeTitle(value)}><TableChip tone="warning" value={value} /></span>
  )
}

function SupplyOrderInvoicesExpand({ order, supplier }: { order: DirectSupplyOrder, supplier?: string }) {
  const { t } = useI18n()
  const columns = useSupplyOrderInvoiceColumns()
  const rows = useMemo(
    () => (order.SupplyInvoices || []).map((invoice, index) => ({ ...mapInvoiceRow(order, invoice, index + 1), supplier: supplier || getSupplierBaseName(order.Client) })),
    [order, supplier],
  )

  return (
    <div className="supply-invoices-expand">
      <DataTable
        columns={columns}
        data={rows}
        defaultLayout={ORDER_INVOICES_TABLE_DEFAULT_LAYOUT}
        emptyText={t('Інвойсів не знайдено')}
        getRowId={getSupplyOrderRosterRowId}
        layoutVersion="supply-order-invoices-table-4"
        minWidth={ORDER_INVOICES_TABLE_MIN_WIDTH}
        showDensityToggle={false}
        showToolbar={false}
        tableId="supply-order-invoices"
      />
    </div>
  )
}

function InvoiceMainCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()
  const invoiceNumber = displayTableValue(row.invoiceNumber)
  const orderNumber = displayTableValue(row.number)
  const agreement = displayTableValue(row.agreement)

  return (
    <div className="supply-invoice-main-cell">
      <span className="supply-invoice-icon" aria-hidden>
        <ReceiptText size={14} />
      </span>
      <div className="supply-invoice-copy">
        <div className="supply-invoice-main-line">
          <span className="supply-invoice-label">{t('Інвойс')}</span>
          <span className="app-table-chip is-document supply-invoice-number" title={nativeTitle(invoiceNumber)}>{invoiceNumber}</span>
        </div>
        <div className="supply-invoice-meta">
          <span className="supply-order-meta-value is-strong" title={nativeTitle(orderNumber)}>
            <span>{t('Замовлення')}</span>
            <strong>{orderNumber}</strong>
          </span>
          {agreement ? (
            <span className="supply-invoice-agreement-chip">
              <TableChip tone="document" value={agreement} />
            </span>
          ) : null}
          {row.storage ? (
            <OrderMetaValue label={t('склад')} tag tagTone={getStorageTagTone(row.storage)} value={row.storage} />
          ) : null}
        </div>
      </div>
    </div>
  )
}

type OrderMetaTagTone = 'blue' | 'cyan' | 'teal' | 'neutral' | 'orange' | 'red' | 'yellow'

type OrderMetaItem = {
  label: string
  strong?: boolean
  tag?: boolean
  tagTone?: OrderMetaTagTone
  value: string
}

function OrderMetaValue({
  label,
  strong = false,
  tag = false,
  tagTone = 'neutral',
  value,
}: OrderMetaItem) {
  const tagToneClass = tag ? ` is-tag-${tagTone}` : ''

  return (
    <span
      className={`supply-order-meta-value${strong ? ' is-strong' : ''}${tag ? ' is-tag' : ''}${tagToneClass}`}
      title={nativeTitle(`${label} ${value}`)}
    >
      {tag ? null : <span>{label}</span>}
      <strong>{value}</strong>
    </span>
  )
}

function OrderMetaLine({
  items,
}: {
  items: OrderMetaItem[]
}) {
  return (
    <div className="supply-order-main-meta">
      {items.map((item, index) => (
        <Fragment key={`${item.label}-${item.value}-${index}`}>
          {index > 0 && !item.tag ? <OrderMetaSeparator /> : null}
          <OrderMetaValue {...item} />
        </Fragment>
      ))}
    </div>
  )
}

function getStorageTagTone(storage: string): OrderMetaTagTone {
  const normalizedStorage = storage.trim().toLocaleUpperCase('uk-UA')

  if (/БРАК|ДЕФЕКТ/u.test(normalizedStorage)) {
    return 'red'
  }

  if (/УЦІН/u.test(normalizedStorage)) {
    return 'yellow'
  }

  if (/ВІТРИН/u.test(normalizedStorage)) {
    return 'blue'
  }

  if (/ТМЦ|(?:^|[^А-ЯІЇЄA-Z])ОЗ(?:[^А-ЯІЇЄA-Z]|$)/u.test(normalizedStorage)) {
    return 'orange'
  }

  return 'teal'
}

function OrderMetaSeparator() {
  return <span className="supply-order-meta-separator" aria-hidden />
}

export function OrdersFilterToolbar({
  canPrint,
  createPermissions,
  currencyOptions,
  filterDraft,
  isDownloading,
  isLoading,
  page,
  pageSize,
  totalPages,
  onChangePage,
  onChangePageSize,
  onCreateDirect,
  onCreateToUkraine,
  onDownload,
  onApplyFilterPatch,
  onApplyType,
  onFilterDraftChange,
  onRefresh,
  onResetFilters,
  onTableToolbarSlotMount,
}: {
  canPrint: boolean
  createPermissions: { canCreateDirect: boolean; canCreateToUkraine: boolean }
  currencyOptions: Array<{ label: string, value: string }>
  filterDraft: SupplyUkraineOrdersFilter
  isDownloading: boolean
  isLoading: boolean
  page: number
  pageSize: number
  totalPages: number
  onChangePage: (page: number) => void
  onChangePageSize: (value: string | null) => void
  onCreateDirect: () => void
  onCreateToUkraine: () => void
  onDownload: () => void
  onApplyFilterPatch: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onApplyType: (type: SupplyUkraineOrderKind) => void
  onFilterDraftChange: (patch: Partial<SupplyUkraineOrdersFilter>) => void
  onRefresh: () => void
  onResetFilters: () => void
  onTableToolbarSlotMount: (node: HTMLDivElement | null) => void
}) {
  const { t } = useI18n()
  return (
    <div className="app-filter-bar supply-ukraine-orders-filter-bar">
      <div className="supply-ukraine-orders-filter-fields">
        <ToolbarDateRangeFilter
          from={filterDraft.from}
          to={filterDraft.to}
          onChange={onApplyFilterPatch}
        />
        <TextInput
          className="supply-ukraine-orders-search-input"
          leftSection={<Search size={16} />}
          label={t('Постачальник')}
          placeholder={t('Назва постачальника')}
          value={filterDraft.supplier}
          onChange={(event) => onFilterDraftChange({ supplier: event.currentTarget.value })}
          onKeyDown={(event) => {
            // Text filters apply on refresh; a search box should also run on Enter, otherwise
            // typing a supplier name does nothing until the user finds the refresh button.
            if (event.key === 'Enter') {
              event.preventDefault()
              onRefresh()
            }
          }}
        />
        <TextInput
          className="supply-ukraine-orders-search-input"
          leftSection={<Search size={16} />}
          label={t('Пошук')}
          placeholder={t('Номер, інвойс або артикул')}
          value={filterDraft.search ?? ''}
          onChange={(event) => onFilterDraftChange({ search: event.currentTarget.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onRefresh()
            }
          }}
        />
        <Select
          clearable
          className="supply-ukraine-orders-currency-filter"
          classNames={{ dropdown: 'supply-ukraine-orders-filter-dropdown', option: 'supply-ukraine-orders-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={currencyOptions}
          label={t('Валюта')}
          placeholder={t('Усі')}
          searchable
          value={filterDraft.currencyId || null}
          onChange={(value) => onApplyFilterPatch({ currencyId: value || '' })}
        />
        <Select
          allowDeselect={false}
          className="supply-ukraine-orders-type-filter"
          classNames={{ dropdown: 'supply-ukraine-orders-filter-dropdown', option: 'supply-ukraine-orders-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={TYPE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
          label={t('Тип')}
          value={filterDraft.type}
          onChange={(value) => onApplyType((value as SupplyUkraineOrderKind) || 'all')}
        />
        <div className="app-filter-actions supply-ukraine-orders-filter-actions">
          <Tooltip label={t('Скинути фільтри')}>
            <Button variant="default" color="gray" size="sm" aria-label={t('Скинути фільтри')} onClick={onResetFilters} className="registry-caption-action" leftSection={<RotateCcw size={17} />}>{t('Скинути')}</Button>
          </Tooltip>
          {canPrint && (
            <Tooltip label={t('Завантажити')}>
              <Button variant="default" color="gray" size="sm" aria-label={t('Завантажити')} loading={isDownloading} onClick={onDownload} className="registry-caption-action" leftSection={<Download size={18} />}>{t('Завантажити')}</Button>
            </Tooltip>
          )}
          <Paginator
            isLoading={isLoading}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            onPageChange={onChangePage}
            onPageSizeChange={(nextPageSize) => onChangePageSize(String(nextPageSize))}
            onRefresh={onRefresh}
          />
        </div>
        <div
          ref={onTableToolbarSlotMount}
          className="app-filter-table-toolbar-slot supply-ukraine-orders-table-toolbar-slot"
        />
        <div className="supply-ukraine-orders-create-actions">
          {createPermissions.canCreateDirect && (
            <Tooltip label={t('Нове замовлення')}>
              <Button color={CREATE_ACTION_COLOR} size="sm" className="app-filter-primary-action" aria-label={t('Нове замовлення')} leftSection={<FileText size={16} />} onClick={onCreateDirect}>
                {t('Нове замовлення')}
              </Button>
            </Tooltip>
          )}
          {createPermissions.canCreateToUkraine && (
            <Tooltip label={t('Поставка')}>
              <Button color="brand" variant="filled" size="sm" className="app-filter-primary-action" aria-label={t('Поставка')} leftSection={<PackageOpen size={16} />} onClick={onCreateToUkraine}>
                {t('Поставка')}
              </Button>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  )
}

function OrdersPageModals({
  downloadDocument,
  downloadError,
  downloadOpened,
  isDownloading,
  officialCostsRow,
  permissions,
  selectedRow,
  onCloseDownload,
  onCloseOfficialCosts,
  onCloseRow,
  onNavigate,
  onOpenOfficialCosts,
  onOfficialCostsSaved,
}: {
  downloadDocument: SupplyOrderPrintDocument | null
  downloadError: string | null
  downloadOpened: boolean
  isDownloading: boolean
  officialCostsRow: SupplyUkraineOrderRow | null
  permissions: OrderActionsPermissions
  selectedRow: SupplyUkraineOrderRow | null
  onCloseDownload: () => void
  onCloseOfficialCosts: () => void
  onCloseRow: () => void
  onNavigate: (path: string) => void
  onOpenOfficialCosts: (row: SupplyUkraineOrderRow) => void
  onOfficialCostsSaved: () => void
}) {
  return (
    <>
      <OrderActionsModal
        permissions={permissions}
        row={selectedRow}
        onClose={onCloseRow}
        onOpenOfficialCosts={onOpenOfficialCosts}
        onNavigate={onNavigate}
      />

      {officialCostsRow && (
        <OfficialCostsModal
          key={officialCostsRow.netUid || officialCostsRow.index}
          row={officialCostsRow}
          onClose={onCloseOfficialCosts}
          onSaved={onOfficialCostsSaved}
        />
      )}

      <DownloadDocumentModal
        document={downloadDocument}
        error={downloadError}
        isLoading={isDownloading}
        opened={downloadOpened}
        onClose={onCloseDownload}
      />
    </>
  )
}

export function OrderActionsModal({
  permissions,
  row,
  onClose,
  onOpenOfficialCosts,
  onNavigate,
}: {
  permissions: OrderActionsPermissions
  row: SupplyUkraineOrderRow | null
  onClose: () => void
  onOpenOfficialCosts: (row: SupplyUkraineOrderRow) => void
  onNavigate: (path: string) => void
}) {
  const { t } = useI18n()
  const {
    canOpenDirectInvoices,
    canOpenDirectLogistics,
    canOpenDirectProductIncome,
    canOpenDirectSpecifications,
    canOpenToUkraineOfficialCosts,
    canOpenToUkrainePlacement,
    canOpenToUkraineProtocols,
    canOpenToUkraineView,
  } = permissions
  const directHasProForma = hasSupplyProForm(row?.directOrder)
  const directCopies: DirectOrderStorageCopy[] = row?.kind === 'direct' ? getDirectOrderStorageCopies(row.directOrder) : []

  return (
    <AppModal
      centered
      className="supply-order-actions-modal"
      size={496}
      opened={Boolean(row)}
      title={(
        <span className="supply-order-actions-title">
          <TableChip tone="document" value={row?.number || row?.netUid || '-'} />
          {row?.supplier && <span className="supply-order-actions-title__supplier">{row.supplier}</span>}
        </span>
      )}
      onClose={onClose}
    >
      {row && (
        <Stack className="app-modal-actions" gap="xs">
          {row.kind === 'direct' && directCopies.length < 2 && row.netUid && (
            <DirectOrderProductIncomeStatus key={`direct:${row.netUid}`} compact orderNetId={row.netUid} />
          )}

          {row.kind === 'toUkraine' && row.netUid && (
            <DirectOrderProductIncomeStatus
              key={`toUkraine:${row.netUid}`}
              compact
              orderNetId={row.netUid}
              source="toUkraine"
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkrainePlacement && row.netUid && (
            <OrderActionButton
              icon={<PackageCheck size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Оприходування')}
              onClick={() => onNavigate(`/orders/ukraine/placement/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkrainePlacement && row.netUid && (
            <OrderActionButton
              icon={<PackageOpen size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Документ оприходування')}
              onClick={() => onNavigate(`/orders/ukraine/${row.netUid}/product-income`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineView && row.netUid && (
            <OrderActionButton
              icon={<Eye size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Огляд')}
              onClick={() => onNavigate(`/orders/ukraine/view/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineProtocols && row.netUid && (
            <OrderActionButton
              icon={<ReceiptText size={20} color="var(--mantine-color-gray-7)" />}
              label={t('Протоколи оплат')}
              onClick={() => onNavigate(`/orders/ukraine/protocols/${row.netUid}`)}
            />
          )}

          {row.kind === 'toUkraine' && canOpenToUkraineOfficialCosts && row.order && (
            <OrderActionButton
              icon={<Receipt size={20} color="var(--mantine-color-gray-7)" />}
              label={getOfficialCostsActionLabel(row.order, t)}
              onClick={() => onOpenOfficialCosts(row)}
            />
          )}

          {row.kind === 'direct' && directCopies.length < 2 && row.netUid && (
            <DirectOrderActionButtons
              canOpenLogistics={canOpenDirectLogistics}
              canOpenInvoices={canOpenDirectInvoices}
              canOpenProductIncome={canOpenDirectProductIncomeFromRow(row, canOpenDirectProductIncome)}
              canOpenSpecifications={canOpenDirectSpecifications && directHasProForma}
              netUid={row.netUid}
              onNavigate={onNavigate}
            />
          )}

          {row.kind === 'direct' && directCopies.length > 1 && directCopies.map((copy) => (
            <Stack key={copy.netUid} className="supply-order-actions-storage" gap={4}>
              <Text className="supply-order-actions-storage__title" fw={600} size="sm">
                {t('Склад')}: {copy.storage || '-'}
              </Text>
              <DirectOrderProductIncomeStatus key={`direct:${copy.netUid}`} compact orderNetId={copy.netUid} />
              <DirectOrderActionButtons
                canOpenLogistics={canOpenDirectLogistics}
                canOpenInvoices={canOpenDirectInvoices}
                canOpenProductIncome={canOpenDirectProductIncomeFromCopy(row, copy, canOpenDirectProductIncome)}
                canOpenSpecifications={canOpenDirectSpecifications && directHasProForma}
                netUid={copy.netUid}
                onNavigate={onNavigate}
              />
            </Stack>
          ))}
        </Stack>
      )}
    </AppModal>
  )
}

function DirectOrderActionButtons({
  canOpenInvoices,
  canOpenLogistics,
  canOpenProductIncome,
  canOpenSpecifications,
  netUid,
  onNavigate,
}: {
  canOpenInvoices: boolean
  canOpenLogistics: boolean
  canOpenProductIncome: boolean
  canOpenSpecifications: boolean
  netUid: string
  onNavigate: (path: string) => void
}) {
  const { t } = useI18n()

  return (
    <>
      {canOpenLogistics && (
        <OrderActionButton
          icon={<Route size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Логістика')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}`)}
        />
      )}

      {canOpenInvoices && (
        <OrderActionButton
          icon={<FileText size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Товари')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/supply-invoices`)}
        />
      )}

      {canOpenSpecifications && (
        <OrderActionButton
          icon={<ListChecks size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Специфікації')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/specifications`)}
        />
      )}

      {canOpenProductIncome && (
        <OrderActionButton
          icon={<PackageCheck size={20} color="var(--mantine-color-gray-7)" />}
          label={t('Оприходування')}
          onClick={() => onNavigate(`/orders/ukraine/all/edit/${netUid}/product-income`)}
        />
      )}
    </>
  )
}

/* Row-actions popup entry per docs/ui-patterns.md §7.1. */
function OrderActionButton({
  icon,
  label,
  onClick,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <Button
      fullWidth
      justify="flex-start"
      color="dark"
      size="md"
      leftSection={<span className="app-action-icon">{icon}</span>}
      variant="subtle"
      onClick={onClick}
    >
      {label}
    </Button>
  )
}

function OrderMoneyCell({ currency, value }: { currency?: string; value?: number }) {
  const amount = formatMoneyCell(value)
  const currencyLabel = displayTableValue(currency)

  return (
    <span className="supply-order-money-cell">
      <span className="supply-order-money-amount" title={nativeTitle(amount)}>{amount}</span>
      <span className="supply-order-money-currency"><TableChip tone="source" value={currencyLabel} /></span>
    </span>
  )
}

function OrderMetricValue({ label, value }: { label: string; value: string }) {
  return (
    <span className="supply-order-metric-value">
      <span className="supply-order-metric-label">{label}</span>
      <span className="supply-order-metric-number">{value}</span>
    </span>
  )
}

function OrderPlacedCell({ value }: { value?: boolean }) {
  const { t } = useI18n()

  return <span className="supply-order-status-cell">{placedBadge(value, t)}</span>
}

function OrderKindCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()

  return <span className="supply-order-status-cell">{getKindBadge(row, t)}</span>
}

type OfficialCostsForm = {
  accountingGrossAmount: number | ''
  accountingVatPercent: number | ''
  actDocuments: File[]
  consumableProductKey: string
  fromDate: string
  grossAmount: number | ''
  invoiceNumber: string
  serviceAgreementKey: string
  serviceOrganizationKey: string
  vatPercent: number | ''
}

type OfficialCostsState = {
  error: string | null
  form: OfficialCostsForm
  isLoading: boolean
  isSaving: boolean
  organizations: SupplyServiceOrganization[]
  products: SupplyServiceConsumableProduct[]
}

type OfficialCostsAction =
  | { type: 'loadStart' }
  | {
    organizations: SupplyServiceOrganization[]
    products: SupplyServiceConsumableProduct[]
    type: 'loadSuccess'
  }
  | { error: string; type: 'loadFailure' }
  | { patch: Partial<OfficialCostsForm>; type: 'patchForm' }
  | { error: string | null; type: 'setError' }
  | { organizations: SupplyServiceOrganization[]; type: 'setOrganizations' }
  | { isSaving: boolean; type: 'setSaving' }

function createInitialOfficialCostsState(expense: ProductDeliveryExpense | null): OfficialCostsState {
  return {
    error: null,
    form: createOfficialCostsForm(expense),
    isLoading: true,
    isSaving: false,
    organizations: [],
    products: [],
  }
}

function officialCostsReducer(state: OfficialCostsState, action: OfficialCostsAction): OfficialCostsState {
  switch (action.type) {
    case 'loadStart':
      return { ...state, error: null, isLoading: true }
    case 'loadSuccess':
      return {
        ...state,
        error: null,
        isLoading: false,
        organizations: action.organizations,
        products: action.products,
      }
    case 'loadFailure':
      return { ...state, error: action.error, isLoading: false }
    case 'patchForm':
      return { ...state, form: { ...state.form, ...action.patch } }
    case 'setError':
      return { ...state, error: action.error }
    case 'setOrganizations':
      return { ...state, organizations: action.organizations }
    case 'setSaving':
      return { ...state, isSaving: action.isSaving }
  }
}

export function OfficialCostsModal({
  row,
  onClose,
  onSaved,
}: {
  row: SupplyUkraineOrderRow
  onClose: () => void
  onSaved: () => void
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const expense = row.order?.DeliveryExpenses?.[0] || null
  const [state, dispatch] = useReducer(officialCostsReducer, expense, createInitialOfficialCostsState)
  const { error, form, isLoading, isSaving, organizations, products } = state
  const [organizationSearch, setOrganizationSearch] = useState('')
  const [debouncedOrganizationSearch] = useDebouncedValue(
    organizationSearch,
    SUPPLY_ORGANIZATION_SEARCH_DEBOUNCE_MS,
  )
  const organizationsRef = useRef(organizations)

  useEffect(() => {
    organizationsRef.current = organizations
  }, [organizations])

  useEffect(() => {
    let cancelled = false

    async function loadDictionaries() {
      dispatch({ type: 'loadStart' })
      setOrganizationSearch('')

      try {
        const nextProducts = await getSupplyOrderServiceConsumableProducts('')

        if (!cancelled) {
          dispatch({
            organizations: addSelectedOrganization([], expense?.SupplyOrganization || null),
            products: addSelectedProduct(nextProducts, expense?.ConsumableProduct || null),
            type: 'loadSuccess',
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatch({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники'),
            type: 'loadFailure',
          })
        }
      }
    }

    void loadDictionaries()

    return () => {
      cancelled = true
    }
  }, [expense, t])

  useEffect(() => {
    const value = debouncedOrganizationSearch.trim()

    if (!value) {
      return
    }

    let cancelled = false

    async function loadOrganizations() {
      const selectedOrganization =
        organizationsRef.current.find((organization) => getEntityKey(organization) === form.serviceOrganizationKey) ||
        (getEntityKey(expense?.SupplyOrganization) === form.serviceOrganizationKey ? expense?.SupplyOrganization || null : null)

      try {
        const nextOrganizations = await searchSupplyOrderServiceOrganizations(value)

        if (!cancelled) {
          dispatch({
            organizations: addSelectedOrganization(nextOrganizations, selectedOrganization),
            type: 'setOrganizations',
          })
        }
      } catch (searchError) {
        if (!cancelled) {
          dispatch({
            error: searchError instanceof Error ? searchError.message : t('Не вдалося завантажити постачальників послуг'),
            type: 'setError',
          })
        }
      }
    }

    void loadOrganizations()

    return () => {
      cancelled = true
    }
  }, [debouncedOrganizationSearch, expense?.SupplyOrganization, form.serviceOrganizationKey, t])

  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityKey(organization) === form.serviceOrganizationKey) || null,
    [form.serviceOrganizationKey, organizations],
  )
  const selectedAgreement = useMemo(
    () => (selectedOrganization?.SupplyOrganizationAgreements || []).find((agreement) => getEntityKey(agreement) === form.serviceAgreementKey) || null,
    [form.serviceAgreementKey, selectedOrganization],
  )
  const selectedProduct = useMemo(
    () => products.find((product) => getEntityKey(product) === form.consumableProductKey) || null,
    [form.consumableProductKey, products],
  )
  const organizationOptions = useMemo(
    () => toSelectOptions(organizations, (organization) => organization.Name || String(organization.Id || '')),
    [organizations],
  )
  const agreementOptions = useMemo(
    () => toSelectOptions(selectedOrganization?.SupplyOrganizationAgreements || [], getServiceAgreementLabel),
    [selectedOrganization],
  )
  const productOptions = useMemo(
    () => toSelectOptions(products, (product) => product.Name || String(product.Id || '')),
    [products],
  )

  function updateForm(patch: Partial<OfficialCostsForm>) {
    dispatch({ patch, type: 'patchForm' })
  }

  function changeOrganization(value: string | null) {
    const organization = organizations.find((item) => getEntityKey(item) === value) || null
    const agreement = organization?.SupplyOrganizationAgreements?.[0] || null

    updateForm({
      serviceAgreementKey: getEntityKey(agreement),
      serviceOrganizationKey: value || '',
    })
  }

  async function saveOfficialCosts() {
    return runActionOnce('saveOfficialCosts', async () => {
      if (!hasPermission(PERMISSION_TO_UKRAINE_OFFICIAL_COSTS)) {
        dispatch({ error: t('Недостатньо прав для збереження офіційних витрат доставки'), type: 'setError' })
        return
      }

      if (!row.order?.Id) {
        dispatch({ error: t('Поставка не завантажена'), type: 'setError' })
        return
      }

      if (!selectedOrganization || !selectedAgreement || !form.invoiceNumber.trim()) {
        dispatch({ error: t('Заповніть організацію, договір і номер інвойса'), type: 'setError' })
        return
      }

      dispatch({ isSaving: true, type: 'setSaving' })
      dispatch({ error: null, type: 'setError' })

      const payload: ProductDeliveryExpense = {
        ...expense,
        AccountingGrossAmount: Number(form.accountingGrossAmount || 0),
        AccountingVatPercent: Number(form.accountingVatPercent || 0),
        ConsumableProduct: selectedProduct,
        ConsumableProductId: selectedProduct?.Id ?? null,
        FromDate: normalizeDateTimeInput(form.fromDate),
        GrossAmount: Number(form.grossAmount || 0),
        InvoiceNumber: form.invoiceNumber.trim(),
        SupplyOrderUkraineId: row.order.Id,
        SupplyOrganization: selectedOrganization,
        SupplyOrganizationAgreement: selectedAgreement,
        SupplyOrganizationAgreementId: selectedAgreement.Id,
        SupplyOrganizationId: selectedOrganization.Id,
        VatPercent: Number(form.vatPercent || 0),
      }

      try {
        if (expense?.Id) {
          await updateSupplyOrderUkraineDeliveryExpense(payload)
        } else {
          await createSupplyOrderUkraineDeliveryExpense(payload, form.actDocuments)
        }

        notifications.show({ color: 'green', message: t('Офіційні витрати доставки збережено') })
        onSaved()
      } catch (saveError) {
        dispatch({
          error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти офіційні витрати доставки'),
          type: 'setError',
        })
      } finally {
        dispatch({ isSaving: false, type: 'setSaving' })
      }
    })
  }

  return (
    <AppModal
      centered
      opened={Boolean(row)}
      size={1120}
      title={<span className="supply-orders-official-costs-title">{t('Офіційні витрати доставки')}</span>}
      onClose={onClose}
    >
      <Stack className="app-compact-form supply-orders-official-costs" gap="md">
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <Card className="app-section-card supply-orders-official-costs-card" withBorder radius="md" padding="md">
          <Stack gap="md">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Дані витрат')}
            </Text>

            <SimpleGrid className="supply-orders-official-costs-grid" cols={{ base: 1, md: 2 }} spacing="md">
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={organizationOptions}
                disabled={isLoading || isSaving}
                label={t('Постачальник послуг')}
                nothingFoundMessage={t('Нічого не знайдено')}
                searchable
                searchValue={organizationSearch}
                value={form.serviceOrganizationKey || null}
                onChange={(value) => {
                  changeOrganization(value)
                  setOrganizationSearch('')
                }}
                onSearchChange={setOrganizationSearch}
              />
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={agreementOptions}
                disabled={isLoading || isSaving || !selectedOrganization}
                label={t('Договір')}
                searchable
                value={form.serviceAgreementKey || null}
                onChange={(value) => updateForm({ serviceAgreementKey: value || '' })}
              />
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={productOptions}
                disabled={isLoading || isSaving}
                label={t('Тип')}
                searchable
                value={form.consumableProductKey || null}
                onChange={(value) => updateForm({ consumableProductKey: value || '' })}
              />
              <TextInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Номер інвойса')}
                value={form.invoiceNumber}
                onChange={(event) => updateForm({ invoiceNumber: event.currentTarget.value })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Вартість брутто')}
                min={0}
                value={form.grossAmount}
                onChange={(value) => updateForm({ grossAmount: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('ПДВ %')}
                min={0}
                value={form.vatPercent}
                onChange={(value) => updateForm({ vatPercent: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Бух. вартість брутто')}
                min={0}
                value={form.accountingGrossAmount}
                onChange={(value) => updateForm({ accountingGrossAmount: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Бух. ПДВ %')}
                min={0}
                value={form.accountingVatPercent}
                onChange={(value) => updateForm({ accountingVatPercent: toNonNegativeNumber(value) })}
              />
              <AppDateInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Дата')}
                type="datetime-local"
                value={form.fromDate}
                onChange={(event) => updateForm({ fromDate: event.currentTarget.value })}
              />
              <FileInput
                clearable
                multiple
                className="supply-orders-official-costs-field"
                disabled={isSaving || Boolean(expense?.Id)}
                label={t('Акти надання послуг')}
                value={form.actDocuments}
                onChange={(files) => updateForm({ actDocuments: files })}
              />
            </SimpleGrid>
          </Stack>
        </Card>

        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button
            color={CREATE_ACTION_COLOR}
            leftSection={<Receipt size={16} />}
            loading={isSaving}
            onClick={saveOfficialCosts}
          >
            {t('Зберегти')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function DownloadDocumentModal({
  document,
  error,
  isLoading,
  opened,
  onClose,
}: {
  document: SupplyOrderPrintDocument | null
  error: string | null
  isLoading: boolean
  opened: boolean
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <DocumentExportModal
      document={document}
      emptyText={t('Документ не повернув посилання')}
      error={error}
      isLoading={isLoading}
      opened={opened}
      title={t('Завантажити')}
      onClose={onClose}
    />
  )
}

function buildRows(
  toUkraineOrders: SupplyOrderUkraine[],
  directOrders: DirectSupplyOrder[],
  sliceStart = 0,
  pageSize = Number.POSITIVE_INFINITY,
  indexOffset = 0,
): SupplyUkraineOrderRow[] {
  const supplierNames = buildSupplierDisplayNames([
    ...toUkraineOrders.map((order) => order.Supplier),
    ...directOrders.map((order) => order.Client),
  ])
  const baseRows = [
    ...toUkraineOrders.map((order) => ({ ...mapToUkraineOrderRow(order), supplier: resolveSupplierName(order.Supplier, supplierNames) })),
    ...directOrders.map((order) => ({ ...mapDirectOrderRow(order), supplier: resolveSupplierName(order.Client, supplierNames) })),
  ].sort(compareRows)

  return baseRows
    .slice(sliceStart, sliceStart + pageSize)
    .map((row, index) => ({ ...row, index: indexOffset + index + 1 }))
}

function mapToUkraineOrderRow(order: SupplyOrderUkraine): SupplyUkraineOrderRow {
  const amounts = getToUkraineOrderAmountBreakdown(order)

  return {
    additionalPercent: positiveNumber(order.AdditionalPercent),
    agreement: order.ClientAgreement?.Agreement?.Name,
    createdDate: order.Created,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    grossPrice: amounts.withVat,
    index: 0,
    invoiceDate: order.InvDate,
    invoiceNumber: order.InvNumber,
    isPlaced: Boolean(order.IsPlaced),
    kind: 'toUkraine',
    netUid: order.NetUid,
    netPrice: amounts.net,
    number: getToUkraineOrderDisplayNumber(order),
    order,
    orderDate: order.FromDate,
    organization: order.Organization?.Name,
    qty: positiveNumber(order.TotalQty),
    responsible: getEntityName(order.Responsible),
    supplier: getEntityName(order.Supplier),
    vatAmount: amounts.vat,
  }
}

function mapDirectOrderRow(order: DirectSupplyOrder): SupplyUkraineOrderRow {
  const amounts = getDirectOrderAmountBreakdown(order)

  return {
    additionalPercent: positiveNumber(order.AdditionalPercent),
    agreement: order.ClientAgreement?.Agreement?.Name,
    createdDate: order.Created,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    directOrder: order,
    grossPrice: amounts.withVat,
    index: 0,
    isPlaced: Boolean(order.IsFullyPlaced || order.IsPlaced),
    kind: 'direct',
    netUid: order.NetUid,
    netPrice: amounts.net,
    number: getDirectOrderDisplayNumber(order),
    orderDate: order.DateFrom,
    organization: order.Organization?.Name,
    qty: positiveNumber(order.TotalQuantity),
    responsible: getEntityName(order.Responsible),
    source: order.ImportedForAmg === true ? 'AMG' : order.ImportedForAmg === false ? 'Fenix' : undefined,
    storage: order.ImportedStorageName,
    storages: getDirectOrderStorages(order),
    supplier: getEntityName(order.Client),
    vatAmount: amounts.vat,
  }
}

function mapInvoiceRow(order: DirectSupplyOrder, invoice: SupplyInvoice, index: number): SupplyUkraineOrderRow {
  const amounts = getInvoiceAmountBreakdown(invoice)

  return {
    agreement: order.ClientAgreement?.Agreement?.Name,
    currency: order.ClientAgreement?.Agreement?.Currency?.Code || order.ClientAgreement?.Agreement?.Currency?.Name,
    directOrder: order,
    grossPrice: amounts.withVat,
    index,
    invoice,
    invoiceDate: invoice.DateFrom,
    invoiceNumber: invoice.Number,
    isPlaced: Boolean(invoice.IsFullyPlaced),
    kind: 'invoice',
    netUid: invoice.NetUid || `${order.NetUid || ''}-${invoice.Number || index}`,
    netPrice: amounts.net,
    number: getDirectOrderDisplayNumber(order),
    orderDate: order.DateFrom,
    organization: order.Organization?.Name,
    qty: positiveNumber(invoice.TotalQuantity),
    responsible: getEntityName(order.Responsible),
    source: order.ImportedForAmg === true ? 'AMG' : order.ImportedForAmg === false ? 'Fenix' : undefined,
    storage: invoice.ImportedStorageName || order.ImportedStorageName,
    supplier: getEntityName(order.Client),
    vatAmount: amounts.vat,
  }
}

function resolveSupplierName(
  supplier: Parameters<typeof getSupplierKey>[0],
  names: Map<string, string>,
): string {
  const key = getSupplierKey(supplier)

  return (key && names.get(key)) || getSupplierBaseName(supplier)
}

function compareRows(left: SupplyUkraineOrderRow, right: SupplyUkraineOrderRow): number {
  return toTimestamp(right.orderDate) - toTimestamp(left.orderDate)
}

function getFilterError(filters: SupplyUkraineOrdersFilter): string | null {
  if (!filters.from || !filters.to) {
    return 'Вкажіть період'
  }

  if (new Date(filters.from).getTime() > new Date(filters.to).getTime()) {
    return 'Дата початку не може бути пізніше дати завершення'
  }

  return null
}

function getDirectOrderDisplayNumber(order: DirectSupplyOrder): string | undefined {
  const orderNumber = normalizeDisplayNumber(order.SupplyOrderNumber?.Number)
  const proFormNumber = normalizeDisplayNumber(order.SupplyProForm?.Number)
  const invoiceNumber = normalizeDisplayNumber(order.SupplyInvoices?.find((invoice) => normalizeDisplayNumber(invoice.Number))?.Number)

  return orderNumber || proFormNumber || invoiceNumber
}

function getToUkraineOrderDisplayNumber(order: SupplyOrderUkraine): string | undefined {
  return getSupplyUkraineOrderDisplayNumber(order)
}

function getKindBadge(row: SupplyUkraineOrderRow, t: (key: string) => string) {
  if (row.kind === 'invoice') {
    return <OrderStatusTag tone="neutral">{t('Інвойс')}</OrderStatusTag>
  }

  if (row.kind === 'direct') {
    return <OrderStatusTag tone="info">{t('Замовлення')}</OrderStatusTag>
  }

  return <OrderStatusTag tone="accent">{t('Поставка')}</OrderStatusTag>
}

function placedBadge(value: boolean | undefined, t: (key: string) => string) {
  return value
    ? <OrderStatusTag tone="success">{t('Так')}</OrderStatusTag>
    : <OrderStatusTag tone="neutral">{t('Ні')}</OrderStatusTag>
}

function OrderStatusTag({
  children,
  tone,
}: {
  children: string
  tone: 'accent' | 'info' | 'neutral' | 'success'
}) {
  const className = [
    'app-role-pill',
    tone === 'accent' ? 'is-orange' : '',
    tone === 'neutral' ? 'is-gray' : '',
    tone === 'success' ? 'is-green' : '',
  ].filter(Boolean).join(' ')

  return (
    <Badge className={className} size="sm" variant="light">
      {children}
    </Badge>
  )
}

function buildPrintColumns(t: (key: string) => string) {
  return [
    { Number: 1, ColumnName: 'Number', TableName: 'SupplyOrderModel', Translate: t('Номер') },
    { Number: 2, ColumnName: 'Created', TableName: 'SupplyOrderModel', Translate: t('Створено') },
    { Number: 3, ColumnName: 'FromDate', TableName: 'SupplyOrderModel', Translate: t('Від') },
    { Number: 4, ColumnName: 'InvNumber', TableName: 'SupplyOrderModel', Translate: t('Номер інвойсу') },
    { Number: 5, ColumnName: 'InvDate', TableName: 'SupplyOrderModel', Translate: t('Дата інвойсу') },
    { Number: 6, ColumnName: 'TotalPrice', TableName: 'SupplyOrderModel', Translate: t('Сума') },
    { Number: 7, ColumnName: 'Supplier', TableName: 'SupplyOrderModel', Translate: t('Постачальник') },
    { Number: 8, ColumnName: 'Agreement', TableName: 'SupplyOrderModel', Translate: t('Договір') },
    { Number: 9, ColumnName: 'Currency', TableName: 'SupplyOrderModel', Translate: t('Валюта') },
    { Number: 10, ColumnName: 'Qty', TableName: 'SupplyOrderModel', Translate: t('Кількість') },
    { Number: 11, ColumnName: 'AdditionalPrice', TableName: 'SupplyOrderModel', Translate: t('Додатковий відсоток') },
    { Number: 12, ColumnName: 'Organization', TableName: 'SupplyOrderModel', Translate: t('Організація') },
    { Number: 13, ColumnName: 'Placed', TableName: 'SupplyOrderModel', Translate: t(SUPPLY_ORDER_INCOME_STATUS_LABEL) },
    { Number: 14, ColumnName: 'Responsible', TableName: 'SupplyOrderModel', Translate: t('Відповідальний') },
    { Number: 15, ColumnName: 'Storage', TableName: 'SupplyOrderModel', Translate: t('Склад') },
  ]
}

function createOfficialCostsForm(expense: ProductDeliveryExpense | null): OfficialCostsForm {
  return {
    accountingGrossAmount: expense?.AccountingGrossAmount ?? '',
    accountingVatPercent: expense?.AccountingVatPercent ?? '',
    actDocuments: [],
    consumableProductKey: getEntityKey(expense?.ConsumableProduct),
    fromDate: toDateTimeInput(expense?.FromDate),
    grossAmount: expense?.GrossAmount ?? '',
    invoiceNumber: expense?.InvoiceNumber || '',
    serviceAgreementKey: getEntityKey(expense?.SupplyOrganizationAgreement),
    serviceOrganizationKey: getEntityKey(expense?.SupplyOrganization),
    vatPercent: expense?.VatPercent ?? '',
  }
}

function addSelectedOrganization(
  organizations: SupplyServiceOrganization[],
  selectedOrganization: SupplyServiceOrganization | null,
): SupplyServiceOrganization[] {
  if (!selectedOrganization || organizations.some((organization) => getEntityKey(organization) === getEntityKey(selectedOrganization))) {
    return organizations
  }

  return [selectedOrganization, ...organizations]
}

function addSelectedProduct(
  products: SupplyServiceConsumableProduct[],
  selectedProduct: SupplyServiceConsumableProduct | null,
): SupplyServiceConsumableProduct[] {
  if (!selectedProduct || products.some((product) => getEntityKey(product) === getEntityKey(selectedProduct))) {
    return products
  }

  return [selectedProduct, ...products]
}

function getOfficialCostsActionLabel(order: SupplyOrderUkraine, t: (key: string) => string): string {
  const accountingGrossAmount = order.DeliveryExpenses?.[0]?.AccountingGrossAmount

  return typeof accountingGrossAmount === 'number' && Number.isFinite(accountingGrossAmount)
    ? `${t('Офіційні витрати доставки')} (${formatMoney(accountingGrossAmount)})`
    : t('Додати офіційні витрати доставки')
}

function getServiceAgreementLabel(agreement: SupplyServiceOrganizationAgreement): string {
  const currencyCode = agreement.Currency?.Code || agreement.Currency?.Name

  return [agreement.Name || agreement.Number, currencyCode].filter(Boolean).join(' - ') || String(agreement.Id || agreement.NetUid || '')
}

function toSelectOptions<T extends { Id?: number; NetUid?: string }>(
  items: T[],
  getLabel: (item: T) => string,
): Array<{ label: string; value: string }> {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    const value = getEntityKey(item)

    if (!value) {
      return options
    }

    options.push({
      label: getLabel(item),
      value,
    })

    return options
  }, [])
}

function getEntityKey(entity?: { Id?: number; NetUid?: string } | null): string {
  return entity?.NetUid || (entity?.Id ? String(entity.Id) : '')
}

function toDateTimeInput(value?: Date | string): string {
  const date = value ? new Date(value) : new Date()

  if (Number.isNaN(date.getTime())) {
    return toDateTimeInput(new Date())
  }

  const datePart = formatLocalDate(date)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${datePart}T${hours}:${minutes}`
}

function normalizeDateTimeInput(value: string): string {
  return value.length === 16 ? `${value}:00` : value
}

function toNonNegativeNumber(value: number | string): number | '' {
  const numberValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(numberValue) && numberValue >= 0 ? numberValue : ''
}

function getEntityName(entity?: { FullName?: string, LastName?: string, Name?: string } | null): string {
  return entity?.FullName || entity?.Name || entity?.LastName || ''
}

function displayTableValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  return String(value)
}

function nativeTitle(value: string): string | undefined {
  return value ? value : undefined
}

function formatDateTime(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

function formatCompactDateTime(value?: Date | string): string {
  return formatDateTime(value).replace(', ', ' ')
}

function formatCompactDateTimeCell(value?: Date | string): string {
  const formatted = formatCompactDateTime(value)

  return formatted === '-' ? '' : formatted
}

function formatAmountCell(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : ''
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '-'
}

function formatMoneyCell(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''
}

function positiveNumber(value?: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function toTimestamp(value?: Date | string): number {
  if (!value) {
    return 0
  }

  const date = value instanceof Date ? value : new Date(value)

  return Number.isNaN(date.getTime()) ? 0 : date.getTime()
}
