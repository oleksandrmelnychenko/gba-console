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
import { notifications } from '@mantine/notifications'
import { CircleAlert, Eye, Network, Pencil, RotateCcw, Search } from 'lucide-react'
import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useMutatedListRefresh } from '../../../shared/router/useMutatedListRefresh'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { OverflowText } from '../../../shared/ui/OverflowText'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  buildAdvancedReportRows,
  displayValue,
  formatDateTime,
  formatMoney,
  formatMoneyWithCurrency,
  getDateRangeError,
  getDocumentStructureOutcomeToCalculate,
  getTotalRows,
  shiftDate,
  toSelectOptions,
} from '../advancedReportHelpers'
import {
  calculateAdvancedReportOrder,
  getAdvancedReportCurrencies,
  getAdvancedReportPaymentMovements,
  getAdvancedReports,
  searchAdvancedReportPaymentRegisters,
} from '../api/advancedReportsApi'
import type {
  AdvancedReportRow,
  AdvancedReportsResponse,
  AdvancedReportsSearchParams,
  Currency,
  OutcomePaymentOrder,
  PaymentMovement,
  PaymentRegister,
} from '../types'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'

const AdvancedReportDetailDrawer = lazy(() =>
  import('../components/AdvancedReportDrawers').then((module) => ({
    default: module.AdvancedReportDetailDrawer,
  })),
)

const AdvancedReportDocumentStructureDrawer = lazy(() =>
  import('../components/AdvancedReportDrawers').then((module) => ({
    default: module.AdvancedReportDocumentStructureDrawer,
  })),
)

const DEFAULT_PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE
const SEARCH_DEBOUNCE_MS = 350
const OUTGOING_CASHFLOW_ROUTE = '/accounting/outgoing-cashflow'

const TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['fromDate', 'number'],
    right: ['operations'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const getAdvancedReportRowId = (row: AdvancedReportRow) => row.id

export function AdvancedReportsPage() {
  return (
    <PermissionGate
      permissionKey={PermissionKeys.SystemPages.AdvancedReports.View}
      fallback={<AdvancedReportsPermissionDenied />}
    >
      <AdvancedReportsPageContent />
    </PermissionGate>
  )
}

function AdvancedReportsPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати авансові звіти.')}
    </Alert>
  )
}

function AdvancedReportsPageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFromDate] = useState(() => shiftDate(-7))
  const [defaultToDate] = useState(() => formatLocalDate(new Date()))
  const [reports, setReports] = useValueState<AdvancedReportsResponse>({
    Collection: [],
    NegativeDifferenceAmount: 0,
    PositiveDifferenceAmount: 0,
  })
  const [currencies, setCurrencies] = useValueState<Currency[]>([])
  const [paymentRegisters, setPaymentRegisters] = useValueState<PaymentRegister[]>([])
  const [paymentMovements, setPaymentMovements] = useValueState<PaymentMovement[]>([])
  const [fromDate, setFromDate] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'from', defaultFromDate),
  )
  const [toDate, setToDate] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'to', defaultToDate),
  )
  const [searchValue, setSearchValue] = useValueState(() => initialSearchParams.get('q') || '')
  const [currencyNetId, setCurrencyNetId] = useValueState(() => initialSearchParams.get('currency') || '')
  const [loadedCurrencyNetId, setLoadedCurrencyNetId] = useValueState('')
  const [paymentRegisterNetId, setPaymentRegisterNetId] = useValueState(
    () => initialSearchParams.get('register') || '',
  )
  const [paymentMovementNetId, setPaymentMovementNetId] = useValueState(
    () => initialSearchParams.get('movement') || '',
  )
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGE_SIZE)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingLookups, setLoadingLookups] = useValueState(false)
  const [selectedRow, setSelectedRow] = useValueState<AdvancedReportRow | null>(null)
  const [structureRow, setStructureRow] = useValueState<AdvancedReportRow | null>(null)
  const [structureCalculatedOrder, setStructureCalculatedOrder] = useValueState<OutcomePaymentOrder | null>(null)
  const [structureCalculationError, setStructureCalculationError] = useValueState<string | null>(null)
  const [isCalculatingStructure, setCalculatingStructure] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  useMutatedListRefresh(reload)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [debouncedSearchValue] = useDebouncedValue(searchValue, SEARCH_DEBOUNCE_MS)
  const normalizedSearchValue = debouncedSearchValue.trim()
  const isSearchSettling = searchValue.trim() !== normalizedSearchValue

  useUrlQuerySync({
    from: fromDate !== defaultFromDate ? fromDate : null,
    to: toDate !== defaultToDate ? toDate : null,
    q: normalizedSearchValue || null,
    currency: currencyNetId || null,
    register: paymentRegisterNetId || null,
    movement: paymentMovementNetId || null,
    page: page > 1 ? String(page) : null,
  })
  const filterError = getDateRangeError(fromDate, toDate)
  const lookupRequestRef = useRef(0)
  const structureCalculationRequestRef = useRef(0)

  const selectedCurrency = useMemo(
    () =>
      !isLoading && loadedCurrencyNetId && loadedCurrencyNetId === currencyNetId
        ? currencies.find((currency) => currency.NetUid === loadedCurrencyNetId)
        : undefined,
    [currencies, currencyNetId, isLoading, loadedCurrencyNetId],
  )
  const selectedCurrencyCode = selectedCurrency?.Code || selectedCurrency?.Name
  const offset = (page - 1) * pageSize
  const totalRows = getTotalRows(reports)
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))

  const currencyOptions = useMemo(
    () => toSelectOptions(currencies, (currency) => currency.Name || currency.Code),
    [currencies],
  )
  const paymentRegisterOptions = useMemo(
    () => toSelectOptions(paymentRegisters, (register) => register.Name),
    [paymentRegisters],
  )
  const paymentMovementOptions = useMemo(
    () => toSelectOptions(paymentMovements, (movement) => movement.OperationName),
    [paymentMovements],
  )

  const activeFilters = useMemo<AdvancedReportsSearchParams>(
    () => ({
      currencyNetId,
      from: fromDate,
      limit: pageSize,
      offset,
      paymentMovementNetId,
      registerNetId: paymentRegisterNetId,
      to: toDate,
      value: normalizedSearchValue,
    }),
    [
      currencyNetId,
      fromDate,
      normalizedSearchValue,
      offset,
      pageSize,
      paymentMovementNetId,
      paymentRegisterNetId,
      toDate,
    ],
  )

  const loadLookups = useCallback(async () => {
    const requestId = lookupRequestRef.current + 1
    lookupRequestRef.current = requestId
    setLoadingLookups(true)

    try {
      const [nextCurrencies, nextRegisters, nextMovements] = await Promise.all([
        getAdvancedReportCurrencies(),
        searchAdvancedReportPaymentRegisters(''),
        getAdvancedReportPaymentMovements('open'),
      ])

      if (lookupRequestRef.current === requestId) {
        setCurrencies(nextCurrencies)
        setPaymentRegisters(nextRegisters)
        setPaymentMovements(nextMovements)
      }
    } catch (lookupError) {
      if (lookupRequestRef.current === requestId) {
        setError(lookupError instanceof Error ? lookupError.message : t('Не вдалося завантажити довідники'))
      }
    } finally {
      if (lookupRequestRef.current === requestId) {
        setLoadingLookups(false)
      }
    }
  }, [setCurrencies, setError, setLoadingLookups, setPaymentMovements, setPaymentRegisters, t])

  useEffect(() => {
    void loadLookups()
  }, [loadLookups])

  const resetReportsForInvalidFilter = useCallback(() => {
    setReports({
      Collection: [],
      NegativeDifferenceAmount: 0,
      PositiveDifferenceAmount: 0,
    })
    setLoadedCurrencyNetId('')
    setError(null)
    setLoading(false)
  }, [setError, setLoadedCurrencyNetId, setLoading, setReports])

  const startReportsLoading = useCallback(() => {
    setLoading(true)
    setError(null)
  }, [setError, setLoading])

  const setReportsLoaded = useCallback(
    (nextReports: AdvancedReportsResponse, appliedCurrencyNetId: string) => {
      setReports(nextReports)
      setLoadedCurrencyNetId(appliedCurrencyNetId)
      setLoading(false)
    },
    [setLoadedCurrencyNetId, setLoading, setReports],
  )

  const setReportsFailed = useCallback(
    (loadError: unknown) => {
      setReports({
        Collection: [],
        NegativeDifferenceAmount: 0,
        PositiveDifferenceAmount: 0,
      })
      setLoadedCurrencyNetId('')
      setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити авансові звіти'))
      setLoading(false)
    },
    [setError, setLoadedCurrencyNetId, setLoading, setReports, t],
  )

  useEffect(() => {
    let cancelled = false

    if (filterError) {
      resetReportsForInvalidFilter()
      return () => {
        cancelled = true
      }
    }

    async function loadReports() {
      const requestedCurrencyNetId = activeFilters.currencyNetId || ''
      startReportsLoading()
      try {
        const nextReports = await getAdvancedReports(activeFilters)
        if (!cancelled) {
          setReportsLoaded(nextReports, requestedCurrencyNetId)
        }
      } catch (loadError) {
        if (!cancelled) {
          setReportsFailed(loadError)
        }
      }
    }

    void loadReports()

    return () => {
      cancelled = true
    }
  }, [
    activeFilters,
    filterError,
    reloadKey,
    resetReportsForInvalidFilter,
    setReportsFailed,
    setReportsLoaded,
    startReportsLoading,
  ])

  const openAdvanceReport = useCallback(
    (row: AdvancedReportRow) => {
      if (!hasPermission(PermissionKeys.AdvancedReports.Report.Open)) {
        notifications.show({ color: 'red', message: t('Немає прав для перегляду авансового звіту') })
        return
      }

      if (row.order.NetUid) {
        navigate(`${OUTGOING_CASHFLOW_ROUTE}/${encodeURIComponent(row.order.NetUid)}/advanced-report/view`, {
          state: {
            backgroundLocation: location,
            returnPath: `${location.pathname}${location.search}`,
          },
        })
      }
    },
    [hasPermission, location, navigate, t],
  )

  const handleRowClick = useCallback(
    (row: AdvancedReportRow) => {
      if (row.isUnderReport && row.order.NetUid) {
        openAdvanceReport(row)
        return
      }
      setSelectedRow(row)
    },
    [openAdvanceReport, setSelectedRow],
  )

  const openDocumentStructure = useCallback(
    (row: AdvancedReportRow) => {
      if (!hasPermission(PermissionKeys.AdvancedReports.DocumentStructure.Open)) {
        notifications.show({ color: 'red', message: t('Немає прав для перегляду структури документів') })
        return
      }

      const orderToCalculate = getDocumentStructureOutcomeToCalculate(row.order)
      const requestId = structureCalculationRequestRef.current + 1
      structureCalculationRequestRef.current = requestId

      setStructureRow(row)
      setStructureCalculatedOrder(null)
      setStructureCalculationError(null)

      if (!orderToCalculate) {
        setCalculatingStructure(false)
        return
      }

      setCalculatingStructure(true)
      void calculateAdvancedReportOrder(orderToCalculate)
        .then((calculatedOrder) => {
          if (structureCalculationRequestRef.current === requestId) {
            setStructureCalculatedOrder(calculatedOrder)
          }
        })
        .catch((calculationError: unknown) => {
          if (structureCalculationRequestRef.current === requestId) {
            setStructureCalculationError(
              calculationError instanceof Error
                ? calculationError.message
                : t('Не вдалося перерахувати структуру документів'),
            )
          }
        })
        .finally(() => {
          if (structureCalculationRequestRef.current === requestId) {
            setCalculatingStructure(false)
          }
        })
    },
    [
      hasPermission,
      setCalculatingStructure,
      setStructureCalculatedOrder,
      setStructureCalculationError,
      setStructureRow,
      t,
    ],
  )

  const closeDocumentStructure = useCallback(() => {
    structureCalculationRequestRef.current += 1
    setStructureRow(null)
    setStructureCalculatedOrder(null)
    setStructureCalculationError(null)
    setCalculatingStructure(false)
  }, [setCalculatingStructure, setStructureCalculatedOrder, setStructureCalculationError, setStructureRow])

  const rows = useMemo(() => buildAdvancedReportRows(reports.Collection), [reports.Collection])
  const columns = useAdvancedReportColumns({
    canOpenDocumentStructure: hasPermission(PermissionKeys.AdvancedReports.DocumentStructure.Open),
    canOpenReport: hasPermission(PermissionKeys.AdvancedReports.Report.Open),
    onEdit: openAdvanceReport,
    onOpen: setSelectedRow,
    onOpenDocumentStructure: openDocumentStructure,
  })
  const isTableBusy = isLoading || isSearchSettling

  const changeFromDate = useCallback(
    (value: string) => {
      setPage(1)
      setFromDate(value)
    },
    [setFromDate, setPage],
  )

  const changeToDate = useCallback(
    (value: string) => {
      setPage(1)
      setToDate(value)
    },
    [setPage, setToDate],
  )

  const changeSearchValue = useCallback(
    (value: string) => {
      setPage(1)
      setSearchValue(value)
    },
    [setPage, setSearchValue],
  )

  const changeCurrencyNetId = useCallback(
    (value: string) => {
      setPage(1)
      setCurrencyNetId(value)
    },
    [setCurrencyNetId, setPage],
  )

  const changePaymentRegisterNetId = useCallback(
    (value: string) => {
      setPage(1)
      setPaymentRegisterNetId(value)
    },
    [setPage, setPaymentRegisterNetId],
  )

  const changePaymentMovementNetId = useCallback(
    (value: string) => {
      setPage(1)
      setPaymentMovementNetId(value)
    },
    [setPage, setPaymentMovementNetId],
  )

  const changePageSize = useCallback(
    (value: string | null) => {
      setPage(1)
      setPageSize(Number(value || DEFAULT_PAGE_SIZE))
    },
    [setPage, setPageSize],
  )

  const resetFilters = useCallback(() => {
    setPage(1)
    setFromDate(defaultFromDate)
    setToDate(defaultToDate)
    setSearchValue('')
    setCurrencyNetId('')
    setPaymentRegisterNetId('')
    setPaymentMovementNetId('')
  }, [defaultFromDate, defaultToDate, setCurrencyNetId, setFromDate, setPage, setPaymentMovementNetId, setPaymentRegisterNetId, setSearchValue, setToDate])

  const handleRefresh = useCallback(() => {
    void loadLookups()
    reload()
  }, [loadLookups])

  const closeDetailDrawer = useCallback(() => setSelectedRow(null), [setSelectedRow])

  return (
    <Stack className="advanced-reports-page" gap={8}>
      <Card className="app-data-card advanced-reports-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar advanced-reports-filter-bar">
          <Stack className="advanced-reports-filter-content" gap={8}>
            <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields advanced-reports-filter-row">
              <ToolbarDateRangeFilter
                from={fromDate}
                to={toDate}
                onChange={({ from, to }) => {
                  changeFromDate(from)
                  changeToDate(to)
                }}
              />
              <TextInput
                leftSection={<Search size={16} />}
                aria-label={t('Пошук')}
                placeholder={t('Номер, організація, отримувач або коментар')}
                value={searchValue}
                className="advanced-reports-search"
                onChange={(event) => changeSearchValue(event.currentTarget.value)}
              />
              <Select
                clearable
                searchable
                data={currencyOptions}
                label={t('Валюта')}
                placeholder={t('Усі')}
                value={currencyNetId || null}
                w={210}
                onChange={(value) => changeCurrencyNetId(value || '')}
              />
              <Select
                clearable
                searchable
                data={paymentRegisterOptions}
                label={t('Грошовий рахунок')}
                placeholder={t('Усі')}
                value={paymentRegisterNetId || null}
                w={260}
                onChange={(value) => changePaymentRegisterNetId(value || '')}
              />
              <Select
                clearable
                searchable
                data={paymentMovementOptions}
                label={t('Стаття руху')}
                placeholder={t('Усі')}
                value={paymentMovementNetId || null}
                w={300}
                onChange={(value) => changePaymentMovementNetId(value || '')}
              />
              <div className="app-filter-actions">
                <Tooltip label={t('Скинути фільтри')}>
                  <Button
                    variant="default"
                    color="gray"
                    aria-label={t('Скинути фільтри')}
                    onClick={resetFilters}
                    className="advanced-reports-toolbar-caption-action"
                    title={t('Скинути фільтри')}
                    leftSection={<RotateCcw size={17} />}
                  >
                    {t('Скинути')}
                  </Button>
                </Tooltip>
                <Paginator
                  isLoading={isTableBusy || isLoadingLookups}
                  page={page}
                  pageSize={pageSize}
                  totalPages={totalPages}
                  onPageChange={setPage}
                  onPageSizeChange={(nextPageSize) => changePageSize(String(nextPageSize))}
                  onRefresh={handleRefresh}
                />
              </div>
              <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            </Group>
          </Stack>
        </div>

        {error && (
          <Alert className="advanced-reports-page__alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {filterError && (
          <Alert className="advanced-reports-page__alert" color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {filterError}
          </Alert>
        )}

        <div className="advanced-reports-page__table">
          <DataTable
            columns={columns}
            data={rows}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            emptyText={t('Авансових звітів не знайдено')}
            getRowId={getAdvancedReportRowId}
            height="100%"
            isLoading={isTableBusy}
            layoutVersion="advanced-reports-1"
            minWidth={1720}
            showLayoutControls
            tableId="advanced-reports"
            toolbarPortalTarget={tableToolbarSlot}
            footer={
              <Group className="advanced-reports-table-footer" gap="xs" justify="flex-end" wrap="nowrap">
                {selectedCurrency ? (
                  <>
                    <Badge className="app-role-pill is-green" variant="light">
                      {t('Кредиторська заборгованість')}:{' '}
                      <span className="app-money">
                        {formatMoneyWithCurrency(reports.PositiveDifferenceAmount, selectedCurrencyCode)}
                      </span>
                    </Badge>
                    <Badge className="app-role-pill is-red" variant="light">
                      {t('Дебіторська заборгованість')}:{' '}
                      <span className="app-money">
                        {formatMoneyWithCurrency(reports.NegativeDifferenceAmount, selectedCurrencyCode)}
                      </span>
                    </Badge>
                  </>
                ) : (
                  <Badge className="app-role-pill" color="gray" variant="light">
                    {t('Оберіть валюту, щоб побачити кредиторську та дебіторську заборгованість')}
                  </Badge>
                )}
              </Group>
            }
            onRowClick={handleRowClick}
          />
        </div>
      </Card>

      {selectedRow ? (
        <Suspense fallback={null}>
          <AdvancedReportDetailDrawer row={selectedRow} onClose={closeDetailDrawer} />
        </Suspense>
      ) : null}
      {structureRow ? (
        <Suspense fallback={null}>
          <AdvancedReportDocumentStructureDrawer
            calculatedOrder={structureCalculatedOrder}
            calculationError={structureCalculationError}
            isCalculating={isCalculatingStructure}
            row={structureRow}
            onClose={closeDocumentStructure}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function useAdvancedReportColumns({
  canOpenDocumentStructure,
  canOpenReport,
  onEdit,
  onOpen,
  onOpenDocumentStructure,
}: {
  canOpenDocumentStructure: boolean
  canOpenReport: boolean
  onEdit: (row: AdvancedReportRow) => void
  onOpen: (row: AdvancedReportRow) => void
  onOpenDocumentStructure: (row: AdvancedReportRow) => void
}): DataTableColumn<AdvancedReportRow>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<AdvancedReportRow>[]>(
    () => [
      {
        id: 'fromDate',
        header: t('Дата'),
        width: 145,
        minWidth: 130,
        accessor: (row) => row.fromDate,
        cell: (row) => {
          const text = formatDateTime(row.fromDate)
          return (
            <Text size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }} title={text}>
              {text}
            </Text>
          )
        },
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 130,
        minWidth: 110,
        accessor: (row) => row.number,
        cell: (row) => <TableChip tone="document" value={displayValue(row.number)} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 150,
        minWidth: 120,
        accessor: (row) => row.organization,
        cell: (row) => <TableChip tone="product" value={displayValue(row.organization)} />,
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 145,
        minWidth: 115,
        accessor: (row) => row.storage,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.storage)} />,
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
        cell: (row) => <TableChip value={displayValue(row.currency)} />,
      },
      {
        id: 'payedTo',
        header: t('Кому видано'),
        width: 290,
        minWidth: 220,
        accessor: (row) => row.payedTo,
        cell: (row) => <PayedToCell row={row} />,
      },
      {
        id: 'role',
        header: t('Роль'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.role,
        cell: (row) => <OverflowText>{displayValue(row.role)}</OverflowText>,
      },
      {
        id: 'paymentRegister',
        header: t('Грошовий рахунок'),
        width: 210,
        minWidth: 160,
        accessor: (row) => row.paymentRegister,
        cell: (row) => <OverflowText>{displayValue(row.paymentRegister)}</OverflowText>,
      },
      {
        id: 'paymentMovement',
        header: t('Стаття руху'),
        width: 220,
        minWidth: 170,
        accessor: (row) => row.paymentMovement,
        cell: (row) => <OverflowText>{displayValue(row.paymentMovement)}</OverflowText>,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 155,
        minWidth: 125,
        accessor: (row) => row.responsible,
        cell: (row) => <OverflowText>{displayValue(row.responsible)}</OverflowText>,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 230,
        minWidth: 170,
        accessor: (row) => row.comment,
        cell: (row) => <OverflowText>{displayValue(row.comment)}</OverflowText>,
      },
      {
        id: 'operations',
        header: '',
        width: 62,
        minWidth: 58,
        align: 'right',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (row) => (
          <AdvancedReportRowActionsMenu
            row={row}
            canOpenReport={canOpenReport}
            canOpenDocumentStructure={canOpenDocumentStructure}
            onOpen={onOpen}
            onEdit={onEdit}
            onOpenDocumentStructure={onOpenDocumentStructure}
          />
        ),
      },
    ],
    [canOpenDocumentStructure, canOpenReport, onEdit, onOpen, onOpenDocumentStructure, t],
  )
}

const AdvancedReportRowActionsMenu = memo(function AdvancedReportRowActionsMenu({
  row,
  canOpenReport,
  canOpenDocumentStructure,
  onOpen,
  onEdit,
  onOpenDocumentStructure,
}: {
  row: AdvancedReportRow
  canOpenReport: boolean
  canOpenDocumentStructure: boolean
  onOpen: (row: AdvancedReportRow) => void
  onEdit: (row: AdvancedReportRow) => void
  onOpenDocumentStructure: (row: AdvancedReportRow) => void
}) {
  const { t } = useI18n()
  const [opened, setOpened] = useState(false)

  if (!opened) {
    return (
      <TableRowAction
        action="more"
        label={t('Операції')}
        aria-haspopup="menu"
        aria-expanded={false}
        onClick={(event) => {
          event.stopPropagation()
          setOpened(true)
        }}
      />
    )
  }

  return (
    <Menu opened={opened} onChange={setOpened} position="bottom-end" shadow="md" width={230} withinPortal>
      <Menu.Target>
        <TableRowAction
          action="more"
          label={t('Операції')}
          onClick={(event) => event.stopPropagation()}
        />
      </Menu.Target>

      <Menu.Dropdown onClick={(event) => event.stopPropagation()}>
        <Menu.Item leftSection={<Eye size={16} />} onClick={() => onOpen(row)}>
          {t('Деталі видаткового ордера')}
        </Menu.Item>
        {canOpenReport && (
          <Menu.Item
            disabled={!row.isUnderReport || !row.order.NetUid}
            leftSection={<Pencil size={16} />}
            onClick={() => onEdit(row)}
          >
            {t('Авансовий звіт')}
          </Menu.Item>
        )}
        {canOpenDocumentStructure && (
          <Menu.Item
            disabled={!row.hasDocumentStructure}
            leftSection={<Network size={16} />}
            onClick={() => onOpenDocumentStructure(row)}
          >
            {row.hasDocumentStructure ? t('Структура документів') : t('Структура документів відсутня')}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  )
})

const PayedToCell = memo(function PayedToCell({ row }: { row: AdvancedReportRow }) {
  const { t } = useI18n()
  const title = [
    displayValue(row.payedTo),
    row.isUnderReport ? t('Підзвіт') : '',
    row.rootAssigned ? t('Підзвіт') : '',
    row.differenceAmount ? formatMoney(row.differenceAmount) : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Group gap={8} title={title} wrap="nowrap">
      <Text size="sm">{displayValue(row.payedTo)}</Text>
      {row.isUnderReport && (
        <Badge className="app-role-pill is-gray" size="xs" variant="light">
          {t('Підзвіт')}
        </Badge>
      )}
      {row.rootAssigned && (
        <Badge className="app-role-pill is-gray" size="xs" variant="light">
          {t('Підзвіт')}
        </Badge>
      )}
      {Boolean(row.differenceAmount) && (
        <Text className="app-money" size="sm">
          {formatMoney(row.differenceAmount)}
        </Text>
      )}
    </Group>
  )
})
