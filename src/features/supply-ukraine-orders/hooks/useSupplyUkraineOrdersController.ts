import { useDebouncedValue } from '@mantine/hooks'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import { readInitialUrlSearchParams } from '../../../shared/routing/useUrlQuerySync'
import { useAuth } from '../../auth/useAuth'
import {
  clearAllOrdersUkraineFilterAfterCreateState,
  createDefaultAllOrdersUkraineFilter,
  readAllOrdersUkraineFilterAfterCreateState,
  saveAllOrdersUkraineFilter,
} from '../allOrdersUkraineFilter'
import {
  getDirectSupplyUkraineOrders,
  getSupplyOrderCurrencies,
  getSupplyUkraineOrders,
  printSupplyOrdersDocument,
} from '../api/supplyUkraineOrdersApi'
import { buildSupplyOrderCurrencyFilterOptions } from '../currencyFilter'
import type {
  DirectSupplyOrder,
  SupplyOrderUkraine,
  SupplyUkraineOrderKind,
  SupplyUkraineOrderRow,
  SupplyUkraineOrdersFilter,
  SupplyUkraineOrdersResponse,
} from '../types'
import {
  buildPrintColumns,
  buildRows,
  createInitialOrdersUiState,
  currenciesReducer,
  DEFAULT_PAGE_SIZE,
  getFilterError,
  initialCurrenciesState,
  initialOrdersState,
  ordersReducer,
  ordersUiReducer,
  PERMISSION_CREATE_DIRECT,
  PERMISSION_CREATE_TO_UKRAINE,
  PERMISSION_DIRECT_INVOICES,
  PERMISSION_DIRECT_LOGISTICS,
  PERMISSION_DIRECT_PRODUCT_INCOME,
  PERMISSION_DIRECT_SPECIFICATIONS,
  PERMISSION_PRINT,
  PERMISSION_TO_UKRAINE_OFFICIAL_COSTS,
  PERMISSION_TO_UKRAINE_PLACEMENT,
  PERMISSION_TO_UKRAINE_PROTOCOLS,
  PERMISSION_TO_UKRAINE_VIEW,
  type OrderActionsPermissions,
} from '../utils/supplyUkraineOrdersHelpers'

export function useSupplyUkraineOrdersPageController() {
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
  const [state, dispatchOrders] = useReducer(ordersReducer, initialOrdersState)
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
    activeFilters,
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
    defaultFilters,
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
