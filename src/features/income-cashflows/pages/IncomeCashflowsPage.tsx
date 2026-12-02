import { useBusyState } from '../../../shared/hooks/useBusyState'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { Banknote, ChevronDown, CircleAlert, Landmark, Plus, RotateCcw, Save, Search, Store, Users, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useMutatedListRefresh } from '../../../shared/router/useMutatedListRefresh'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { calculateIncomeCashflowAdvanceReportOrder } from '../../outgoing-cashflows/api/advanceReportApi'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  cancelIncomeCashflow,
  getIncomeCashflowByNetId,
  getIncomeCashflowClientAgreements,
  getIncomeCashflowCurrencies,
  getIncomeCashflowOrganizations,
  getIncomeCashflows,
  searchIncomeCashflowClientPayers,
  searchIncomeCashflowRegistryPaymentRegisters,
  updateIncomeCashflowClient,
} from '../api/incomeCashflowsApi'
import { PaymentRegisterType } from '../types'
import {
  buildIncomeColleagueItem,
  buildIncomeRegisterItems,
  buildIncomeShopItem,
} from '../incomeCreateMenu'
import { createLatestRequestGuard } from '../latestRequestGuard'
import { createAutocompleteOptionSubmitGuard } from '../autocompleteOptionSubmitGuard'
import { buildIncomeCashflowRow } from '../incomeCashflowRows'
import {
  INCOME_CASHFLOWS_CANCEL_PERMISSION,
  INCOME_CASHFLOWS_OPEN_DETAILS_PERMISSION,
  INCOME_CASHFLOWS_PAGE_PERMISSION,
  INCOME_CASHFLOWS_REASSIGN_CLIENT_PERMISSION,
} from '../permissions'
import { getImportedDocumentLockReason } from '../../../shared/accounting/importedDocumentLock'
import { IncomeCashflowDetailDrawer } from '../components/IncomeCashflowDetailDrawer'
import {
  getIncomeDocumentStructureOutcomeToCalculate,
  INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE,
  isClientPaymentReassignable,
  type IncomeDocumentStructureCalculationState,
} from '../incomeDocumentStructureHelpers'
import '../../../shared/ui/console-table-page.css'
import './income-cashflows-page.css'
import type {
  Client,
  ClientAgreement,
  Currency,
  IncomeCashflowRow,
  IncomePaymentOrder,
  NamedEntity,
  Organization,
  OutcomePaymentOrder,
  PaymentRegister,
} from '../types'

export { IncomeCashflowDetailDrawer }

const PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 350
const MAX_ORGANIZATION_QUERY_FILTER_IDS = 1800

const TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['fromDate', 'number'],
    right: ['reassign', 'cancel'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})

type SelectOption = {
  label: string
  value: string
}

type IncomeDocumentStructureCalculationAction =
  | { type: 'error'; error: string }
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'success'; calculatedOutcome: OutcomePaymentOrder | null }

function useIncomeCashflowsPageModel(): IncomeCashflowsPageModel {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFrom] = useState(() => shiftDate(-7))
  const [defaultTo] = useState(() => formatLocalDate(new Date()))
  const focusedOrderNetId = searchParams.get('orderNetId') || searchParams.get('netId') || ''
  const [incomeOrders, setIncomeOrders] = useValueState<IncomePaymentOrder[]>([])
  const [currencies, setCurrencies] = useValueState<Currency[]>([])
  const [paymentRegisters, setPaymentRegisters] = useValueState<PaymentRegister[]>([])
  const [organizations, setOrganizations] = useValueState<Organization[]>([])
  const [selectedOrganizationIds, setSelectedOrganizationIds] = useValueState<string[]>([])
  const [fromDate, setFromDate] = useValueState(() => readDateSearchParam(initialSearchParams.get('from'), defaultFrom))
  const [toDate, setToDate] = useValueState(() => readDateSearchParam(initialSearchParams.get('to'), defaultTo))
  const [searchValue, setSearchValue] = useValueState(() => initialSearchParams.get('q') || '')
  const [currencyNetId, setCurrencyNetId] = useValueState(() => initialSearchParams.get('currencyNetId') || '')
  const [paymentRegisterNetId, setPaymentRegisterNetId] = useValueState(() => initialSearchParams.get('registerNetId') || '')
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingLookups, setLoadingLookups] = useValueState(false)
  const [hasMore, setHasMore] = useValueState(false)
  const [page, setPage] = useValueState(1)
  const [pageSize, setPageSize] = useValueState(PAGE_SIZE)
  const [totalRowsQty, setTotalRowsQty] = useValueState<number | null>(null)
  const [selectedRow, setSelectedRow] = useValueState<IncomeCashflowRow | null>(null)
  const [selectedStructureCalculationState, dispatchSelectedStructureCalculation] = useReducer(
    incomeDocumentStructureCalculationReducer,
    INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE,
  )
  const [cancelRow, setCancelRow] = useValueState<IncomeCashflowRow | null>(null)
  const [isCanceling, setCanceling, tryStartCanceling] = useBusyState()
  const [debouncedSearchValue] = useDebouncedValue(searchValue, SEARCH_DEBOUNCE_MS)
  const normalizedSearchValue = debouncedSearchValue.trim()

  useUrlQuerySync({
    from: fromDate && fromDate !== defaultFrom ? fromDate : null,
    to: toDate && toDate !== defaultTo ? toDate : null,
    q: normalizedSearchValue || null,
    currencyNetId: currencyNetId || null,
    registerNetId: paymentRegisterNetId || null,
  })
  const isSearchSettling = searchValue.trim() !== normalizedSearchValue
  const dateRangeError = getDateRangeError(fromDate, toDate)
  const requestRef = useRef(0)
  const structureCalculationRequestRef = useRef(0)
  const didInitOrganizationsRef = useRef(false)
  const dismissedFocusedOrderNetIdRef = useRef('')
  const [focusedOrderRequestGuard] = useState(
    () => createLatestRequestGuard<string>(),
  )

  const organizationOptions = useMemo(
    () =>
      organizations
        .filter((organization) => organization.Id != null)
        .map((organization) => ({
          label: organization.Name || organization.FullName || String(organization.Id),
          value: String(organization.Id),
        })),
    [organizations],
  )
  const selectedOrganizationFilterIds = useMemo(
    () => getSelectedOrganizationFilterIds(selectedOrganizationIds, organizationOptions),
    [organizationOptions, selectedOrganizationIds],
  )
  const filterError = dateRangeError || getOrganizationFilterError(selectedOrganizationFilterIds.length, t)
  const [reassignRow, setReassignRow] = useValueState<IncomeCashflowRow | null>(null)
  const canOpenDetails = hasPermission(
    INCOME_CASHFLOWS_OPEN_DETAILS_PERMISSION,
  )
  const canReassignClient = hasPermission(
    INCOME_CASHFLOWS_REASSIGN_CLIENT_PERMISSION,
  )
  const canCancel = hasPermission(INCOME_CASHFLOWS_CANCEL_PERMISSION)

  const openIncomeDetails = useCallback(
    (row: IncomeCashflowRow) => {
      if (!hasPermission(INCOME_CASHFLOWS_OPEN_DETAILS_PERMISSION)) {
        setError(t('Немає права переглядати деталі прибуткового ордера'))
        return
      }

      const outcomeToCalculate = getIncomeDocumentStructureOutcomeToCalculate(row.income)
      const requestId = structureCalculationRequestRef.current + 1
      structureCalculationRequestRef.current = requestId

      setSelectedRow(row)

      if (!outcomeToCalculate) {
        dispatchSelectedStructureCalculation({ type: 'idle' })
        return
      }

      dispatchSelectedStructureCalculation({ type: 'loading' })
      void calculateIncomeCashflowAdvanceReportOrder(outcomeToCalculate)
        .then((calculatedOrder) => {
          if (structureCalculationRequestRef.current === requestId) {
            dispatchSelectedStructureCalculation({ calculatedOutcome: calculatedOrder, type: 'success' })
          }
        })
        .catch((calculationLoadError: unknown) => {
          if (structureCalculationRequestRef.current === requestId) {
            dispatchSelectedStructureCalculation({
              error: calculationLoadError instanceof Error
                ? calculationLoadError.message
                : t('Не вдалося перерахувати структуру документів'),
              type: 'error',
            })
          }
        })
    },
    [hasPermission, setError, setSelectedRow, t],
  )

  const rows = useMemo(() => buildIncomeCashflowRows(incomeOrders), [incomeOrders])

  const closeIncomeDetails = useCallback(() => {
    if (focusedOrderNetId && selectedRow?.income.NetUid === focusedOrderNetId) {
      dismissedFocusedOrderNetIdRef.current = focusedOrderNetId
    }

    structureCalculationRequestRef.current += 1
    setSelectedRow(null)
    dispatchSelectedStructureCalculation({ type: 'idle' })
  }, [focusedOrderNetId, selectedRow?.income.NetUid, setSelectedRow])

  const columns = useIncomeCashflowColumns({
    canCancel,
    canReassign: canReassignClient,
    onCancel: (row) => {
      if (hasPermission(INCOME_CASHFLOWS_CANCEL_PERMISSION)) {
        setCancelRow(row)
      }
    },
    onReassign: (row) => {
      if (hasPermission(INCOME_CASHFLOWS_REASSIGN_CLIENT_PERMISSION)) {
        setReassignRow(row)
      }
    },
  })
  const isTableBusy = isLoading || isSearchSettling

  const loadLookups = useCallback(async () => {
    setLoadingLookups(true)

    try {
      const [nextCurrencies, nextRegisters, nextOrganizations] = await Promise.all([
        getIncomeCashflowCurrencies(),
        searchIncomeCashflowRegistryPaymentRegisters(''),
        getIncomeCashflowOrganizations(),
      ])

      setCurrencies(nextCurrencies)
      setPaymentRegisters(nextRegisters)
      setOrganizations(nextOrganizations)

      if (!didInitOrganizationsRef.current) {
        didInitOrganizationsRef.current = true
        setSelectedOrganizationIds(
          nextOrganizations.filter((organization) => organization.Id != null).map((organization) => String(organization.Id)),
        )
      }
    } catch (lookupError) {
      setError(lookupError instanceof Error ? lookupError.message : t('Не вдалося завантажити довідники'))
    } finally {
      setLoadingLookups(false)
    }
  }, [setCurrencies, setError, setLoadingLookups, setOrganizations, setPaymentRegisters, setSelectedOrganizationIds, t])

  const loadIncomeOrders = useCallback(async (nextPage: number) => {
    if (filterError) {
      requestRef.current += 1
      setIncomeOrders([])
      setError(null)
      setHasMore(false)
      setTotalRowsQty(null)
      setLoading(false)
      return
    }

    const requestId = requestRef.current + 1
    requestRef.current = requestId
    const offset = (nextPage - 1) * pageSize

    setLoading(true)
    setError(null)

    try {
      const nextOrders = await getIncomeCashflows({
        currencyNetId,
        from: fromDate,
        limit: pageSize,
        offset,
        organizationIds: selectedOrganizationFilterIds,
        registerNetId: paymentRegisterNetId,
        to: toDate,
        value: normalizedSearchValue,
      })

      if (requestRef.current === requestId) {
        setIncomeOrders(nextOrders)
        const responseTotalQty = nextOrders[0]?.TotalQty
        const nextTotalQty =
          typeof responseTotalQty === 'number' && Number.isFinite(responseTotalQty)
            ? responseTotalQty
            : null
        setTotalRowsQty(nextTotalQty)
        setHasMore(
          nextOrders.length === pageSize
          && (nextTotalQty === null || offset + nextOrders.length < nextTotalQty),
        )
      }
    } catch (loadError) {
      if (requestRef.current === requestId) {
        setIncomeOrders([])
        setHasMore(false)
        setTotalRowsQty(null)
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити прибуткові ордери'))
      }
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false)
      }
    }
  }, [
    currencyNetId,
    filterError,
    fromDate,
    normalizedSearchValue,
    pageSize,
    paymentRegisterNetId,
    selectedOrganizationFilterIds,
    setError,
    setHasMore,
    setIncomeOrders,
    setLoading,
    setTotalRowsQty,
    t,
    toDate,
  ])

  useEffect(() => {
    void loadLookups()
  }, [loadLookups])

  useEffect(() => {
    setPage(1)
  }, [currencyNetId, fromDate, normalizedSearchValue, paymentRegisterNetId, selectedOrganizationFilterIds, setPage, toDate])

  useEffect(() => {
    void loadIncomeOrders(page)
  }, [loadIncomeOrders, page])

  useMutatedListRefresh(useCallback(() => {
    void loadIncomeOrders(page)
  }, [loadIncomeOrders, page]))

  useEffect(() => {
    if (
      !canOpenDetails ||
      !focusedOrderNetId ||
      isLoading ||
      dismissedFocusedOrderNetIdRef.current === focusedOrderNetId ||
      selectedRow?.income.NetUid === focusedOrderNetId
    ) {
      return
    }

    const focusedRow = rows.find((row) => row.income.NetUid === focusedOrderNetId)

    if (focusedRow) {
      openIncomeDetails(focusedRow)
      return
    }

    const requestGuard = focusedOrderRequestGuard

    if (isLoading || requestGuard.isActive(focusedOrderNetId)) {
      return
    }

    const request = requestGuard.start(focusedOrderNetId)
    const controller = new AbortController()

    void getIncomeCashflowByNetId(focusedOrderNetId, controller.signal)
      .then((incomeOrder) => {
        if (
          controller.signal.aborted ||
          !requestGuard.isCurrent(request) ||
          !incomeOrder ||
          dismissedFocusedOrderNetIdRef.current === focusedOrderNetId
        ) {
          return
        }

        const focusedLoadedRow = buildIncomeCashflowRows([incomeOrder])[0]

        if (focusedLoadedRow) {
          openIncomeDetails(focusedLoadedRow)
        }
      })
      .catch((focusLoadError: unknown) => {
        if (
          !controller.signal.aborted &&
          requestGuard.isCurrent(request)
        ) {
          setError(focusLoadError instanceof Error ? focusLoadError.message : t('Не вдалося завантажити прибутковий ордер'))
        }
      })
      .finally(() => {
        requestGuard.finish(request)
      })

    return () => {
      controller.abort()
      requestGuard.finish(request)
    }
  }, [
    focusedOrderNetId,
    focusedOrderRequestGuard,
    canOpenDetails,
    isLoading,
    openIncomeDetails,
    rows,
    selectedRow?.income.NetUid,
    setError,
    t,
  ])

  const resetFilters = useCallback(() => {
    setFromDate(defaultFrom)
    setToDate(defaultTo)
    setSearchValue('')
    setCurrencyNetId('')
    setPaymentRegisterNetId('')
    setSelectedOrganizationIds(organizationOptions.map((option) => option.value))
  }, [
    defaultFrom,
    defaultTo,
    organizationOptions,
    setCurrencyNetId,
    setFromDate,
    setPaymentRegisterNetId,
    setSearchValue,
    setSelectedOrganizationIds,
    setToDate,
  ])

  const handleCancel = useCallback(async () => {
    if (!cancelRow?.income.NetUid) {
      return
    }

    if (!hasPermission(INCOME_CASHFLOWS_CANCEL_PERMISSION)) {
      setError(t('Немає права скасовувати прибутковий ордер'))
      setCancelRow(null)
      return
    }

    if (!tryStartCanceling()) {
      return
    }
    setError(null)

    try {
      await cancelIncomeCashflow(cancelRow.income.NetUid)
      setCancelRow(null)
      void loadIncomeOrders(page)
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : t('Не вдалося скасувати прибутковий ордер'))
    } finally {
      setCanceling(false)
    }
  }, [cancelRow, hasPermission, loadIncomeOrders, page, setCancelRow, setCanceling, setError, t, tryStartCanceling])

  useEffect(() => {
    if (!canOpenDetails) {
      closeIncomeDetails()
    }
    if (!canReassignClient) {
      setReassignRow(null)
    }
    if (!canCancel) {
      setCancelRow(null)
    }
  }, [canCancel, canOpenDetails, canReassignClient, closeIncomeDetails, setCancelRow, setReassignRow])

  return {
    canCancel,
    canOpenDetails,
    canReassignClient,
    cancelRow,
    columns,
    currencies,
    currencyNetId,
    error,
    filterError,
    fromDate,
    hasMore,
    isCanceling,
    isLoading,
    isLoadingLookups,
    isTableBusy,
    organizationOptions,
    page,
    pageSize,
    paymentRegisterNetId,
    paymentRegisters,
    reassignRow,
    rows,
    searchValue,
    selectedOrganizationIds,
    selectedRow,
    selectedStructureCalculationState,
    toDate,
    totalRowsQty,
    onCancel: handleCancel,
    onCloseCancel: () => setCancelRow(null),
    onCloseDetails: closeIncomeDetails,
    onCloseReassign: () => setReassignRow(null),
    onLoadIncomeOrders: loadIncomeOrders,
    onLoadLookups: loadLookups,
    onOpenDetails: openIncomeDetails,
    onReassignFromDetails: (row) => {
      if (!hasPermission(INCOME_CASHFLOWS_REASSIGN_CLIENT_PERMISSION)) {
        setError(t('Немає права переназначати клієнта'))
        return
      }
      closeIncomeDetails()
      setReassignRow(row)
    },
    onReassignSaved: () => {
      setReassignRow(null)
      void loadIncomeOrders(page)
    },
    onResetFilters: resetFilters,
    onSetCurrencyNetId: setCurrencyNetId,
    onSetFromDate: setFromDate,
    onSetPage: setPage,
    onSetPageSize: setPageSize,
    onSetPaymentRegisterNetId: setPaymentRegisterNetId,
    onSetSearchValue: setSearchValue,
    onSetSelectedOrganizationIds: setSelectedOrganizationIds,
    onSetToDate: setToDate,
  }
}

export function IncomeCashflowsPage() {
  const { t } = useI18n()

  return (
    <PermissionGate
      fallback={<Alert color="red">{t('Немає права переглядати прибуткові ордери')}</Alert>}
      permissionKey={INCOME_CASHFLOWS_PAGE_PERMISSION}
    >
      <IncomeCashflowsPageContent />
    </PermissionGate>
  )
}

function IncomeCashflowsPageContent() {
  const model = useIncomeCashflowsPageModel()

  return <IncomeCashflowsContent model={model} />
}

type IncomeCashflowsPageModel = {
  canCancel: boolean
  canOpenDetails: boolean
  canReassignClient: boolean
  cancelRow: IncomeCashflowRow | null
  columns: DataTableColumn<IncomeCashflowRow>[]
  currencies: Currency[]
  currencyNetId: string
  error: string | null
  filterError: string | null
  fromDate: string
  hasMore: boolean
  isCanceling: boolean
  isLoading: boolean
  isLoadingLookups: boolean
  isTableBusy: boolean
  organizationOptions: SelectOption[]
  page: number
  pageSize: number
  paymentRegisterNetId: string
  paymentRegisters: PaymentRegister[]
  reassignRow: IncomeCashflowRow | null
  rows: IncomeCashflowRow[]
  searchValue: string
  selectedOrganizationIds: string[]
  selectedRow: IncomeCashflowRow | null
  selectedStructureCalculationState: IncomeDocumentStructureCalculationState
  toDate: string
  totalRowsQty: number | null
  onCancel: () => void
  onCloseCancel: () => void
  onCloseDetails: () => void
  onCloseReassign: () => void
  onLoadIncomeOrders: (page: number) => Promise<void>
  onLoadLookups: () => Promise<void>
  onOpenDetails: (row: IncomeCashflowRow) => void
  onReassignFromDetails: (row: IncomeCashflowRow) => void
  onReassignSaved: () => void
  onResetFilters: () => void
  onSetCurrencyNetId: (value: string) => void
  onSetFromDate: (value: string) => void
  onSetPage: (page: number) => void
  onSetPageSize: (pageSize: number) => void
  onSetPaymentRegisterNetId: (value: string) => void
  onSetSearchValue: (value: string) => void
  onSetSelectedOrganizationIds: (value: string[]) => void
  onSetToDate: (value: string) => void
}

function IncomeCashflowsContent({ model }: { model: IncomeCashflowsPageModel }) {
  const {
    canCancel,
    canOpenDetails,
    canReassignClient,
    cancelRow,
    columns,
    currencies,
    currencyNetId,
    error,
    filterError,
    fromDate,
    hasMore,
    isCanceling,
    isLoading,
    isLoadingLookups,
    isTableBusy,
    organizationOptions,
    page,
    pageSize,
    paymentRegisterNetId,
    paymentRegisters,
    reassignRow,
    rows,
    searchValue,
    selectedOrganizationIds,
    selectedRow,
    selectedStructureCalculationState,
    toDate,
    totalRowsQty,
    onCancel,
    onCloseCancel,
    onCloseDetails,
    onCloseReassign,
    onLoadIncomeOrders,
    onLoadLookups,
    onOpenDetails,
    onReassignFromDetails,
    onReassignSaved,
    onResetFilters,
    onSetCurrencyNetId,
    onSetFromDate,
    onSetPage,
    onSetPageSize,
    onSetPaymentRegisterNetId,
    onSetSearchValue,
    onSetSelectedOrganizationIds,
    onSetToDate,
  } = model
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const cashCreateItems = buildIncomeRegisterItems(
    t,
    PaymentRegisterType.Cash,
  ).filter((item) => hasPermission(item.permissionKey))
  const bankCreateItems = buildIncomeRegisterItems(
    t,
    PaymentRegisterType.Bank,
  ).filter((item) => hasPermission(item.permissionKey))
  const colleagueCreateItem = buildIncomeColleagueItem(t)
  const shopCreateItem = buildIncomeShopItem(t)
  const canCreateColleagueIncome = hasPermission(
    colleagueCreateItem.permissionKey,
  )
  const canCreateShopIncome = hasPermission(shopCreateItem.permissionKey)
  const hasCreateItems =
    cashCreateItems.length > 0 ||
    bankCreateItems.length > 0 ||
    canCreateColleagueIncome ||
    canCreateShopIncome

  function navigateToCreate(item: (typeof cashCreateItems)[number]) {
    if (!hasPermission(item.permissionKey)) {
      return
    }

    navigate(item.path, { state: { backgroundLocation: location } })
  }

  return (
    <Stack className="income-cashflows-page console-table-page" gap={8}>
      <div className="console-table-shell income-cashflows-card">
        <div className="app-filter-bar income-cashflows-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields income-cashflows-filter-row">
            <ToolbarDateRangeFilter from={fromDate} to={toDate} onChange={(range) => { onSetFromDate(range.from); onSetToDate(range.to) }} />
            <TextInput
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Номер, платник, рахунок або коментар')}
              value={searchValue}
              onChange={(event) => onSetSearchValue(event.currentTarget.value)}
            />
            <Select
              classNames={{ dropdown: 'income-cashflows-toolbar-dropdown' }}
              comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
              clearable
              searchable
              data={toSelectOptions(currencies, (currency) => currency.Name || currency.Code)}
              label={t('Валюта')}
              placeholder={t('Усі')}
              value={currencyNetId || null}
              onChange={(value) => onSetCurrencyNetId(value || '')}
            />
            <Select
              classNames={{ dropdown: 'income-cashflows-toolbar-dropdown' }}
              comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
              clearable
              searchable
              data={toSelectOptions(paymentRegisters, (register) => register.Name)}
              label={t('Рахунок')}
              placeholder={t('Усі')}
              value={paymentRegisterNetId || null}
              onChange={(value) => onSetPaymentRegisterNetId(value || '')}
            />
            <CheckboxMultiSelect
              dropdownClassName="income-cashflows-toolbar-dropdown"
              className="income-cashflows-organization-filter"
              data={organizationOptions}
              label={t('Організації')}
              placeholder={t('Усі організації')}
              value={selectedOrganizationIds}
              onChange={onSetSelectedOrganizationIds}
            />

            <div className="app-filter-actions income-cashflows-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button aria-label={t('Скинути')} onClick={onResetFilters} className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
              </Tooltip>
              <Paginator
                hasNext={hasMore}
                isLoading={isLoading || isLoadingLookups}
                page={page}
                pageSize={pageSize}
                totalPages={typeof totalRowsQty === 'number' ? Math.max(1, Math.ceil(totalRowsQty / pageSize)) : undefined}
                onPageChange={onSetPage}
                onPageSizeChange={(nextPageSize) => {
                  onSetPage(1)
                  onSetPageSize(nextPageSize)
                }}
                onRefresh={() => {
                  void onLoadLookups()
                  void onLoadIncomeOrders(page)
                }}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            <div className="income-cashflows-create-actions">
              {hasCreateItems && (
              <Menu classNames={{ dropdown: 'income-cashflows-create-menu' }} position="bottom-end" shadow="md" width={300} withinPortal>
                <Menu.Target>
                  <Button color={CREATE_ACTION_COLOR} size="sm" leftSection={<Plus size={16} />} rightSection={<ChevronDown size={14} />} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}>
                    {t('Новий')}
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  {cashCreateItems.length > 0 && (
                    <>
                  <Menu.Label>{t('Каса')}</Menu.Label>
                  {cashCreateItems.map((item) => (
                    <Menu.Item
                      key={item.path}
                      leftSection={<Banknote size={15} />}
                      onClick={() => navigateToCreate(item)}
                    >
                      {item.label}
                    </Menu.Item>
                  ))}
                    </>
                  )}
                  {bankCreateItems.length > 0 && (
                    <>
                  <Menu.Divider />
                  <Menu.Label>{t('Банк')}</Menu.Label>
                  {bankCreateItems.map((item) => (
                    <Menu.Item
                      key={item.path}
                      leftSection={<Landmark size={15} />}
                      onClick={() => navigateToCreate(item)}
                    >
                      {item.label}
                    </Menu.Item>
                  ))}
                    </>
                  )}
                  {canCreateColleagueIncome && (
                    <>
                  <Menu.Divider />
                  <Menu.Label>{t('Колеги')}</Menu.Label>
                  <Menu.Item
                    leftSection={<Users size={15} />}
                    onClick={() => navigateToCreate(colleagueCreateItem)}
                  >
                    {colleagueCreateItem.label}
                  </Menu.Item>
                    </>
                  )}
                  {canCreateShopIncome && (
                    <>
                  <Menu.Divider />
                  <Menu.Label>{t('Магазин')}</Menu.Label>
                  <Menu.Item
                    leftSection={<Store size={15} />}
                    onClick={() => navigateToCreate(shopCreateItem)}
                  >
                    {shopCreateItem.label}
                  </Menu.Item>
                    </>
                  )}
                </Menu.Dropdown>
              </Menu>
              )}
            </div>
          </Group>
        </div>

        {error && (
          <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {filterError && (
          <Alert className="console-table-alert" color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {filterError}
          </Alert>
        )}

        <div className="income-cashflows-page__table console-table-body">
          <DataTable
            columns={columns}
            data={rows}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            emptyText={t('Прибуткових ордерів не знайдено')}
            getRowId={(row) => row.id}
            isLoading={isTableBusy}
            layoutVersion="income-cashflows-2"
            minWidth={1680}
            showLayoutControls
            tableId="income-cashflows"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={canOpenDetails ? onOpenDetails : undefined}
          />
        </div>

      </div>

      {canOpenDetails && (
        <IncomeCashflowDetailDrawer
          row={selectedRow}
          structureCalculation={selectedStructureCalculationState}
          onClose={onCloseDetails}
          onReassign={canReassignClient ? onReassignFromDetails : undefined}
        />
      )}
      {canCancel && (
        <CancelIncomeCashflowModal
          isSaving={isCanceling}
          row={cancelRow}
          onCancel={onCancel}
          onClose={onCloseCancel}
        />
      )}
      {canReassignClient && (
        <ReassignIncomeClientModal
          row={reassignRow}
          onClose={onCloseReassign}
          onSaved={onReassignSaved}
        />
      )}
    </Stack>
  )
}

function useIncomeCashflowColumns({
  canCancel,
  canReassign,
  onCancel,
  onReassign,
}: {
  canCancel: boolean
  canReassign: boolean
  onCancel: (row: IncomeCashflowRow) => void
  onReassign: (row: IncomeCashflowRow) => void
}): DataTableColumn<IncomeCashflowRow>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<IncomeCashflowRow>[]>(
    () => [
      {
        id: 'accounting',
        header: t('Бух.'),
        width: 74,
        minWidth: 70,
        align: 'center',
        accessor: (row) => row.isAccounting,
        cell: (row) => <StatusFlag active={row.isAccounting} />,
      },
      {
        id: 'management',
        header: t('Упр.'),
        width: 74,
        minWidth: 70,
        align: 'center',
        accessor: (row) => row.isManagementAccounting,
        cell: (row) => <StatusFlag active={row.isManagementAccounting} />,
      },
      {
        id: 'fromDate',
        header: t('Дата'),
        width: 145,
        minWidth: 130,
        accessor: (row) => row.fromDate,
        cell: (row) => (
          <Text size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
            {formatDateTime(row.fromDate)}
          </Text>
        ),
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 135,
        minWidth: 115,
        accessor: (row) => row.number,
        cell: (row) => (
          <Group gap={8} wrap="nowrap">
            <TableChip tone="document" value={displayValue(row.number)} />
            {row.isCanceled && (
              <Badge className="app-role-pill is-red" size="xs" variant="light">
                {t('Скасовано')}
              </Badge>
            )}
          </Group>
        ),
      },
      {
        id: 'payer',
        header: t('Платник'),
        width: 300,
        minWidth: 220,
        accessor: (row) => row.payer,
        cell: (row) => <PayerCell row={row} />,
      },
      {
        id: 'operationType',
        header: t('Тип операції'),
        width: 210,
        minWidth: 160,
        accessor: (row) => row.operationType,
        cell: (row) => <TableChip tone="neutral" value={displayValue(row.operationType)} />,
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 120,
        minWidth: 100,
        align: 'right',
        accessor: (row) => row.amount,
        cell: (row) => (
          <Text className="app-money" size="sm" ta="right">
            {formatMoney(row.amount)}
          </Text>
        ),
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 90,
        minWidth: 80,
        accessor: (row) => row.currency,
        cell: (row) => <TableChip tone="source" value={displayValue(row.currency)} />,
      },
      {
        id: 'paymentMovement',
        header: t('Стаття руху'),
        width: 230,
        minWidth: 170,
        accessor: (row) => row.paymentMovement,
        cell: (row) => displayValue(row.paymentMovement),
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 190,
        minWidth: 150,
        accessor: (row) => row.organization,
        cell: (row) => <TableChip tone="product" value={displayValue(row.organization)} />,
      },
      {
        id: 'paymentRegister',
        header: t('Рахунок'),
        width: 220,
        minWidth: 170,
        accessor: (row) => row.paymentRegister,
        cell: (row) => displayValue(row.paymentRegister),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 160,
        minWidth: 130,
        accessor: (row) => row.responsible,
        cell: (row) => displayValue(row.responsible),
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 240,
        minWidth: 180,
        accessor: (row) => row.comment,
        cell: (row) => displayValue(row.comment),
      },
      {
        id: 'reassign',
        header: '',
        width: 62,
        minWidth: 58,
        align: 'right',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (row) => {
          if (!canReassign || !isClientPaymentReassignable(row.income)) {
            return null
          }

          const reassignUnavailableReason = getImportedDocumentLockReason(row.income, t)

          return (
            <TableRowAction
              action="reassign"
              disabled={Boolean(reassignUnavailableReason)}
              hint={reassignUnavailableReason || undefined}
              label={t('Переназначити клієнта')}
              onClick={(event) => {
                event.stopPropagation()
                onReassign(row)
              }}
            />
          )
        },
      },
      {
        id: 'cancel',
        header: '',
        width: 62,
        minWidth: 58,
        align: 'right',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (row) => {
          if (!canCancel) {
            return null
          }

          const cancelUnavailableReason = getIncomeCancelUnavailableReason(row.income, t)

          return (
          <TableRowAction
            action="cancel"
            disabled={Boolean(cancelUnavailableReason)}
            hint={cancelUnavailableReason || undefined}
            label={t('Скасувати')}
            onClick={(event) => {
              event.stopPropagation()
              onCancel(row)
            }}
          />
          )
        },
      },
    ],
    [canCancel, canReassign, onCancel, onReassign, t],
  )
}

function incomeDocumentStructureCalculationReducer(
  _state: IncomeDocumentStructureCalculationState,
  action: IncomeDocumentStructureCalculationAction,
): IncomeDocumentStructureCalculationState {
  switch (action.type) {
    case 'error':
      return {
        calculatedOutcome: null,
        error: action.error,
        isCalculating: false,
      }
    case 'loading':
      return {
        calculatedOutcome: null,
        error: null,
        isCalculating: true,
      }
    case 'success':
      return {
        calculatedOutcome: action.calculatedOutcome,
        error: null,
        isCalculating: false,
      }
    case 'idle':
    default:
      return INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE
  }
}

function CancelIncomeCashflowModal({
  isSaving,
  row,
  onCancel,
  onClose,
}: {
  isSaving: boolean
  row: IncomeCashflowRow | null
  onCancel: () => void
  onClose: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal className="app-compact-form" centered opened={Boolean(row)} title={t('Скасувати прибутковий ордер')} onClose={onClose}>
      <Stack gap={8}>
        <Text>
          {t('Скасувати ордер')} <Text span fw={600}>{row?.number || t('Без номера')}</Text>?
        </Text>
        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>
            {t('Ні')}
          </Button>
          <Button color="red" leftSection={<X size={16} />} loading={isSaving} onClick={onCancel}>
            {t('Скасувати')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

export function ReassignIncomeClientModal({
  row,
  onClose,
  onSaved,
}: {
  row: IncomeCashflowRow | null
  onClose: () => void
  onSaved: () => void
}) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [searchValue, setSearchValue] = useValueState('')
  const [clients, setClients] = useValueState<Client[]>([])
  const [selectedClientValue, setSelectedClientValue] = useValueState('')
  const [clientAgreements, setClientAgreements] = useValueState<ClientAgreement[]>([])
  const [selectedAgreementValue, setSelectedAgreementValue] = useValueState('')
  const [error, setError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [debouncedSearch] = useDebouncedValue(searchValue, SEARCH_DEBOUNCE_MS)
  const [agreementRequestGuard] = useState(
    () => createLatestRequestGuard<string>(),
  )
  const [clientOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )

  const opened = Boolean(row)

  const counterpartyOptions = useMemo(
    () => toSelectOptions(clients, getEntityName).filter(
      (option, index, options) => options.findIndex((item) => item.label === option.label) === index,
    ),
    [clients],
  )

  const agreementOptions = useMemo(
    () => toClientAgreementOptions(clientAgreements),
    [clientAgreements],
  )

  const resetReassignForm = useCallback(() => {
    clientOptionSubmitGuard.clear()
    agreementRequestGuard.invalidate()
    setSearchValue('')
    setClients([])
    setSelectedClientValue('')
    setClientAgreements([])
    setSelectedAgreementValue('')
    setError(null)
  }, [
    agreementRequestGuard,
    clientOptionSubmitGuard,
    setClientAgreements,
    setClients,
    setError,
    setSearchValue,
    setSelectedAgreementValue,
    setSelectedClientValue,
  ])

  const handleClose = useCallback(() => {
    resetReassignForm()
    onClose()
  }, [onClose, resetReassignForm])

  const handleSaved = useCallback(() => {
    resetReassignForm()
    onSaved()
  }, [onSaved, resetReassignForm])

  const handleSearchValueChanged = useCallback((value: string) => {
    if (clientOptionSubmitGuard.consumeChange(value)) {
      setSearchValue(value)
      return
    }

    agreementRequestGuard.invalidate()
    setSearchValue(value)
    setSelectedClientValue('')
    setClientAgreements([])
    setSelectedAgreementValue('')
  }, [
    agreementRequestGuard,
    clientOptionSubmitGuard,
    setClientAgreements,
    setSearchValue,
    setSelectedAgreementValue,
    setSelectedClientValue,
  ])

  const handleClientSelected = useCallback((option: SelectOption) => {
    clientOptionSubmitGuard.markSubmitted(option.label)
    agreementRequestGuard.invalidate()
    setSearchValue(option.label)
    setSelectedClientValue(option.value)
    setClientAgreements([])
    setSelectedAgreementValue('')
  }, [
    agreementRequestGuard,
    clientOptionSubmitGuard,
    setClientAgreements,
    setSearchValue,
    setSelectedAgreementValue,
    setSelectedClientValue,
  ])

  useEffect(() => {
    if (!opened) {
      return
    }

    let cancelled = false
    const controller = new AbortController()

    const loadCounterparties = async () => {
      const value = debouncedSearch.trim()

      if (!value) {
        if (!cancelled) {
          setClients([])
        }
        return
      }

      const result = await searchIncomeCashflowClientPayers(value, 'reassign-client', controller.signal).catch((searchError) => {
        if (!cancelled) {
          setError(searchError instanceof Error ? searchError.message : 'Не вдалося завантажити клієнтів')
        }

        return []
      })
      if (!cancelled) {
        setClients(result)
      }
    }

    void loadCounterparties()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [debouncedSearch, opened, setClients, setError])

  useEffect(() => {
    if (!selectedClientValue) {
      setClientAgreements([])
      setSelectedAgreementValue('')
      return
    }

    const requestGuard = agreementRequestGuard
    const request = requestGuard.start(selectedClientValue)

    void getIncomeCashflowClientAgreements(selectedClientValue)
      .then((result) => {
        if (requestGuard.isCurrent(request)) {
          setClientAgreements(result)
        }
      })
      .catch((agreementsError: unknown) => {
        if (requestGuard.isCurrent(request)) {
          setError(agreementsError instanceof Error ? agreementsError.message : 'Не вдалося завантажити договори')
        }
      })
      .finally(() => {
        requestGuard.finish(request)
      })

    return () => {
      requestGuard.finish(request)
    }
  }, [
    agreementRequestGuard,
    selectedClientValue,
    setClientAgreements,
    setSelectedAgreementValue,
    setError,
  ])

  const handleSubmit = useCallback(async () => {
    const incomeNetId = row?.income.NetUid

    if (!incomeNetId || !selectedClientValue || !selectedAgreementValue) {
      return
    }

    if (!hasPermission(INCOME_CASHFLOWS_REASSIGN_CLIENT_PERMISSION)) {
      setError(t('Немає права переназначати клієнта'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await updateIncomeCashflowClient({
        clientAgreementNetId: selectedAgreementValue,
        clientNetId: selectedClientValue,
        incomeNetId,
      })
      handleSaved()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося переназначити клієнта'))
    } finally {
      setSaving(false)
    }
  }, [handleSaved, hasPermission, row, selectedAgreementValue, selectedClientValue, setError, setSaving, t, tryStartSaving])

  return (
    <AppModal
      centered
      className="income-reassign-modal"
      size={496}
      opened={opened}
      title={
        <span className="income-reassign-title">
          <span>{t('Переназначити клієнта')}</span>
          {row?.number && <TableChip tone="document" value={row.number} />}
        </span>
      }
      onClose={handleClose}
    >
      <Stack className="income-reassign-content" gap={8}>
        <Card className="app-section-card income-reassign-fields" withBorder radius="md" padding={12}>
          <SearchableSelect
            comboboxProps={{ classNames: { dropdown: 'income-reassign-dropdown' } }}
            selectionPlaceholder={t('Почніть вводити назву')}
            data={counterpartyOptions.map((option) => option.label)}
            disabled={isSaving}
            filter={({ options }) => options}
            label={t('Клієнт')}
            placeholder={t('Почніть вводити назву')}
            value={searchValue}
            onChange={handleSearchValueChanged}
            onOptionSubmit={(label) => {
              const option = counterpartyOptions.find((item) => item.label === label)
              if (option) {
                handleClientSelected(option)
              }
            }}
          />

          <Select
            comboboxProps={{ classNames: { dropdown: 'income-reassign-dropdown' } }}
            data={agreementOptions}
            disabled={!agreementOptions.length || isSaving}
            label={t('Договір')}
            placeholder={t('Оберіть договір')}
            searchable
            value={selectedAgreementValue || null}
            onChange={(value) => setSelectedAgreementValue(value || '')}
          />
        </Card>

        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={handleClose}>
            {t('Скасувати')}
          </Button>
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={!selectedClientValue || !selectedAgreementValue}
            leftSection={<Save size={16} />}
            loading={isSaving}
            onClick={() => void handleSubmit()}
          >
            {t('Зберегти')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function StatusFlag({ active }: { active?: boolean }) {
  return active ? (
    <Badge className="app-role-pill is-green" size="xs" variant="light">
      Так
    </Badge>
  ) : (
    <Text c="dimmed" size="sm">
      -
    </Text>
  )
}

function PayerCell({ row }: { row: IncomeCashflowRow }) {
  const { t } = useI18n()

  return (
    <Group gap={8} wrap="nowrap">
      <Text size="sm">{displayValue(row.payer)}</Text>
      {row.rootAssigned && (
        <Badge className="app-role-pill" size="xs" variant="light">
          {t('Повернення')}
        </Badge>
      )}
    </Group>
  )
}

function buildIncomeCashflowRows(incomeOrders: IncomePaymentOrder[]): IncomeCashflowRow[] {
  return incomeOrders
    .toSorted((left, right) => (right.FromDate || '').localeCompare(left.FromDate || ''))
    .map((income, index) => buildIncomeCashflowRow(income, index))
}

function getIncomeCancelUnavailableReason(income: IncomePaymentOrder, t: (key: string) => string): string | null {
  if (income.IsCanceled) {
    return t('Уже скасовано')
  }

  if (!income.NetUid) {
    return t('Документ недоступний для скасування')
  }

  const importedLockReason = getImportedDocumentLockReason(income, t)
  if (importedLockReason) {
    return importedLockReason
  }

  if (!isSameLocalDate(income.Created, new Date())) {
    return t('Скасування доступне тільки в день створення')
  }

  return null
}

function isSameLocalDate(value: unknown, target: Date): boolean {
  const date = parseDateValue(value)

  if (!date) {
    return false
  }

  return (
    date.getFullYear() === target.getFullYear() &&
    date.getMonth() === target.getMonth() &&
    date.getDate() === target.getDate()
  )
}

function parseDateValue(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value !== 'string' || !value) {
    return null
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? null : date
}

function toSelectOptions<T extends NamedEntity>(items: T[], labelGetter: (item: T) => string | undefined): SelectOption[] {
  const options: SelectOption[] = []

  for (const item of items) {
    const value = getEntityOptionValue(item)

    if (value) {
      options.push({
        label: labelGetter(item) || getEntityName(item) || value,
        value,
      })
    }
  }

  return options
}

function toClientAgreementOptions(clientAgreements: ClientAgreement[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const clientAgreement of clientAgreements) {
    const agreement = clientAgreement.Agreement
    const value = getEntityOptionValue(clientAgreement)

    if (value) {
      options.push({
        label: joinTruthyParts(agreement?.Name || agreement?.Number, agreement?.Currency?.Code || agreement?.Currency?.Name),
        value,
      })
    }
  }

  return options
}

function toFiniteNumberIds(values: string[]): number[] {
  const ids: number[] = []

  for (const value of values) {
    const id = Number(value)

    if (Number.isFinite(id)) {
      ids.push(id)
    }
  }

  return ids
}

function getSelectedOrganizationFilterIds(selectedIds: string[], allOptions: SelectOption[]): number[] {
  if (selectedIds.length === 0 || selectedIds.length >= allOptions.length) {
    return []
  }

  return toFiniteNumberIds(selectedIds)
}

function getOrganizationFilterError(selectedFilterCount: number, t: (value: string) => string): string | null {
  if (selectedFilterCount <= MAX_ORGANIZATION_QUERY_FILTER_IDS) {
    return null
  }

  return t('Забагато організацій у фільтрі. Оберіть усі організації або звузьте вибір.')
}

function joinTruthyParts(...parts: Array<string | undefined>): string {
  const nextParts: string[] = []

  for (const part of parts) {
    if (part) {
      nextParts.push(part)
    }
  }

  return nextParts.join(' ')
}

function getEntityOptionValue(entity: { Id?: number; NetUid?: string }): string {
  return String(entity.NetUid || entity.Id || '')
}

function getEntityName(entity?: NamedEntity | null): string | undefined {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code
}

function shiftDate(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  return formatLocalDate(date)
}

function readDateSearchParam(value: string | null, fallback: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback
}

function getDateRangeError(fromDate: string, toDate: string): string | null {
  if (!fromDate || !toDate) {
    return 'Вкажіть період'
  }

  if (fromDate > toDate) {
    return 'Дата початку не може бути пізніше дати завершення'
  }

  return null
}

function formatDateTime(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

function formatMoney(value?: number): string {
  const amount = typeof value === 'number' && Number.isFinite(value) ? value : 0

  return moneyFormatter.format(amount)
}

function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value || ''
}
