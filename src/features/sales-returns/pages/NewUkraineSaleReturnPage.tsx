import { Alert, Box, Button, TextInput, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, FileChartColumn, Plus, Search } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import '../../../shared/ui/console-table-page.css'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { useAuth } from '../../auth/useAuth'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import {
  SalesPendingMutationRecoveredError,
  usePersistentSalesMutation,
} from '../../sales-ukraine/persistentSalesMutation'
import {
  cancelSaleReturn,
  exportSaleReturnDocument,
  getSaleReturns,
} from '../api/salesReturnsApi'
import type { SalesReturn, SalesReturnDocument } from '../types'
import { displayValue, formatDateTime, formatMoney, readNumber } from '../utils'
import './new-ukraine-sale-return-page.css'
import {
  canCancelSaleReturn,
  filterReturns,
  getReturnUserName,
  getSaleNumbers,
  RETURNS_TABLE_LAYOUT,
  type ReturnsListState,
  shiftDateInput,
} from './newUkraineSaleReturnHelpers'

const LazyNewUkraineSaleReturnOverlays = lazy(() => import('./NewUkraineSaleReturnOverlays'))

export function NewUkraineSaleReturnPage() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission, session, user } = useAuth()
  const canManageReturns = hasPermission(PermissionKeys.SystemPages.SalesUkraineReturns.View)
  const canCreateAnyReturn = hasPermission(PermissionKeys.SalesUkraine.Sale.CreateAnyReturn)
  const canCancelAnyReturn = hasPermission(PermissionKeys.SalesUkraine.Sale.CancelAnyReturn)
  const canOpenProductDetails = hasPermission(PermissionKeys.ProductsAssortment.Page.View)
  const currentUserNetUid = (
    user?.NetUid ??
    (user as { netUid?: string } | null)?.netUid ??
    session?.userNetUid ??
    session?.user?.NetUid ??
    ''
  )
    .trim()
    .toLowerCase()
  const rawUserId =
    user?.Id ??
    (user as { id?: number } | null)?.id ??
    session?.user?.Id ??
    (session?.user as { id?: number } | undefined)?.id
  const currentUserId = typeof rawUserId === 'number' && rawUserId > 0 ? rawUserId : null
  const canCreateReturn =
    canManageReturns &&
    (canCreateAnyReturn ||
      hasPermission(PermissionKeys.SalesUkraine.Sale.Create) ||
      Boolean(currentUserNetUid || currentUserId))
  const runCancelMutation = usePersistentSalesMutation(
    'sale-return-cancel',
    'ukraine-sale-return:cancel',
  )
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFromDate] = useState(() => shiftDateInput(-14))
  const [defaultToDate] = useState(() => shiftDateInput(0))
  const initialQuery = useMemo(() => initialSearchParams.get('q') || '', [initialSearchParams])
  const [fromDate, setFromDate] = useState(() => readUrlDateParam(initialSearchParams, 'from', defaultFromDate))
  const [toDate, setToDate] = useState(() => readUrlDateParam(initialSearchParams, 'to', defaultToDate))
  const [searchDraft, setSearchDraft] = useState(() => initialQuery)
  const [searchValue, setSearchValue] = useState(() => initialQuery.trim())
  const searchValueRef = useRef(searchValue)
  const [page, setPage] = useState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))

  useUrlQuerySync({
    from: fromDate !== defaultFromDate ? fromDate : null,
    to: toDate !== defaultToDate ? toDate : null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [reloadKey, setReloadKey] = useState(0)
  const [reportOpened, setReportOpened] = useState(false)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [listState, setListState] = useState<ReturnsListState>({
    isLoading: false,
    items: [],
  })
  const [listError, setListError] = useState<string | null>(null)
  const [selectedReturn, setSelectedReturn] = useState<SalesReturn | null>(null)
  const [downloadDocument, setDownloadDocument] = useState<SalesReturnDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useState(false)
  const [exportingNetId, setExportingNetId] = useState<string | null>(null)
  const [cancelCandidate, setCancelCandidate] = useState<SalesReturn | null>(null)
  const [isCanceling, setCanceling, tryStartCanceling] = useBusyState()
  const [createOpened, setCreateOpened] = useState(false)
  const [createSessionKey, setCreateSessionKey] = useState(0)
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)

  const { items, isLoading } = listState
  const filteredItems = useMemo(
    () => (searchDraft.trim() === searchValue ? items : filterReturns(items, searchDraft)),
    [items, searchDraft, searchValue],
  )
  const offset = (page - 1) * pageSize
  const canMoveForward = items.length === pageSize

  useEffect(() => {
    let cancelled = false

    async function loadReturns() {
      setListState((currentState) => ({
        ...currentState,
        isLoading: true,
      }))
      setListError(null)

      try {
        const nextReturns = await getSaleReturns({
          from: fromDate,
          limit: pageSize,
          offset,
          to: toDate,
          value: searchValue,
        })

        if (!cancelled) {
          setListState({
            isLoading: false,
            items: nextReturns,
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setListState({
            isLoading: false,
            items: [],
          })
          setListError(
            loadError instanceof Error
              ? loadError.message
              : t('Не вдалося завантажити повернення'),
          )
        }
      }
    }

    void loadReturns()

    return () => {
      cancelled = true
    }
  }, [fromDate, offset, pageSize, reloadKey, searchValue, t, toDate])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const next = searchDraft.trim()
      if (next === searchValueRef.current) {
        return
      }
      searchValueRef.current = next
      setSearchValue(next)
      // A new query re-queries from the first page — otherwise a high page
      // offset would ask the server for a page that the filtered set lacks.
      setPage(1)
    }, 200)

    return () => {
      window.clearTimeout(timeout)
    }
  }, [searchDraft])

  function updateListSearch(nextSearchValue: string) {
    setPage(1)
    setSearchDraft(nextSearchValue)
  }

  function openCreate() {
    if (!canCreateReturn) {
      return
    }
    setCreateSessionKey((value) => value + 1)
    setProductCardNetId(null)
    setCreateOpened(true)
  }

  async function handleExport(saleReturn: SalesReturn) {
    return runActionOnce('handleExport', async () => {
      if (!saleReturn.NetUid) {
        return
      }

      setExportingNetId(saleReturn.NetUid)
      setListError(null)

      try {
        setDownloadDocument(await exportSaleReturnDocument(saleReturn.NetUid))
        setDownloadModalOpened(true)
      } catch (exportError) {
        setListError(
          exportError instanceof Error
            ? exportError.message
            : t('Не вдалося сформувати документ'),
        )
      } finally {
        setExportingNetId(null)
      }
    })
  }

  const canCancelReturn = useMemo(
    () => (saleReturn: SalesReturn) =>
      canCancelSaleReturn(saleReturn, {
        canCancelAnyReturn,
        canManageReturns,
        currentUserId,
        currentUserNetUid,
      }),
    [canCancelAnyReturn, canManageReturns, currentUserId, currentUserNetUid],
  )

  async function confirmCancel() {
    if (!cancelCandidate?.NetUid || !canCancelReturn(cancelCandidate)) {
      return
    }

    if (!tryStartCanceling()) {
      return
    }
    setListError(null)

    try {
      const canceledReturn = await runCancelMutation(
        { netId: cancelCandidate.NetUid },
        ({ netId }, operation) => cancelSaleReturn(netId, operation),
      )

      if (canceledReturn) {
        setListState((currentState) => ({
          ...currentState,
          items: currentState.items.map((item) =>
            item.NetUid === canceledReturn.NetUid ? { ...item, ...canceledReturn } : item,
          ),
        }))
      }

      notifications.show({
        color: 'green',
        message: t('Повернення скасовано'),
      })
      setCancelCandidate(null)
    } catch (cancelError) {
      if (cancelError instanceof SalesPendingMutationRecoveredError) {
        setCancelCandidate(null)
        setReloadKey((value) => value + 1)
        notifications.show({
          color: 'yellow',
          message: t(cancelError.message),
        })
        return
      }
      setListError(
        cancelError instanceof Error
          ? cancelError.message
          : t('Не вдалося скасувати повернення'),
      )
    } finally {
      setCanceling(false)
    }
  }

  const returnColumns = useReturnColumns({
    canCancel: canCancelReturn,
    exportingNetId,
    onCancel: (candidate) => {
      if (canCancelReturn(candidate)) {
        setCancelCandidate(candidate)
      }
    },
    onExport: handleExport,
  })

  const hasActiveOverlay =
    reportOpened ||
    Boolean(selectedReturn) ||
    createOpened ||
    downloadModalOpened ||
    Boolean(cancelCandidate)

  return (
    <Box className="new-sale-return-page console-table-page">
      <div className="sales-dashboard-tab-content new-sale-return-shell">
        <div className="new-sale-return-command-bar app-filter-bar">
          <ToolbarDateRangeFilter
            from={fromDate}
            to={toDate}
            onChange={({ from, to }) => {
              setPage(1)
              setFromDate(from)
              setToDate(to)
            }}
          />

          <TextInput
            className="new-sale-return-search-input"
            aria-label={t('Пошук')}
            leftSection={<Search size={15} />}
            placeholder={t('Номер, клієнт, договір або продаж')}
            value={searchDraft}
            onChange={(event) => updateListSearch(event.currentTarget.value)}
          />

          <div className="app-filter-actions new-sale-return-command-actions">
            <Paginator
              hasNext={canMoveForward}
              isLoading={isLoading}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextPageSize) => {
                setPage(1)
                setPageSize(nextPageSize)
              }}
              onRefresh={() => setReloadKey((value) => value + 1)}
            />
          </div>
          <div
            ref={setTableToolbarSlot}
            className="app-filter-table-toolbar-slot new-sale-return-table-toolbar-slot"
          />
          <div className="new-sale-return-create-actions">
            <Tooltip label={t('Сформувати звіт')}>
              <Button
                variant="default"
                size="sm"
                className="new-sale-return-report-action"
                aria-label={t('Сформувати звіт')}
                leftSection={<FileChartColumn size={16} />}
                onClick={() => setReportOpened(true)}
              >
                {t('Сформувати звіт')}
              </Button>
            </Tooltip>
            {canCreateReturn ? (
              <Button
                color={CREATE_ACTION_COLOR}
                size="sm"
                leftSection={<Plus size={16} />}
                onClick={openCreate}
              >
                {t('Створити')}
              </Button>
            ) : null}
          </div>
        </div>

        {listError ? (
          <Alert
            className="console-table-alert"
            color="red"
            icon={<CircleAlert size={16} />}
            title={t('Помилка')}
          >
            {listError}
          </Alert>
        ) : null}

        <div className="new-sale-return-page__table console-table-body">
          <DataTable
            columns={returnColumns}
            data={filteredItems}
            defaultLayout={RETURNS_TABLE_LAYOUT}
            distributeAvailableWidth
            emptyText={t('Повернення не знайдено')}
            getRowId={(saleReturn, index) => saleReturn.NetUid || String(saleReturn.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="sales-return-new-returns-3"
            minWidth={1360}
            showLayoutControls
            tableId="sales-return-new-returns"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={setSelectedReturn}
          />
        </div>
      </div>

      {hasActiveOverlay ? (
        <Suspense fallback={null}>
          <LazyNewUkraineSaleReturnOverlays
            cancelCandidate={cancelCandidate}
            createOpened={createOpened}
            createSessionKey={createSessionKey}
            downloadDocument={downloadDocument}
            downloadModalOpened={downloadModalOpened}
            isCanceling={isCanceling}
            reportOpened={reportOpened}
            selectedReturn={selectedReturn}
            onCancelClose={() => setCancelCandidate(null)}
            onCancelConfirm={() => void confirmCancel()}
            onCloseCreate={() => setCreateOpened(false)}
            onCloseDownloadModal={() => setDownloadModalOpened(false)}
            onCloseReport={() => setReportOpened(false)}
            onCloseSelectedReturn={() => setSelectedReturn(null)}
            onOpenProductCard={(netId) => {
              if (canOpenProductDetails) {
                setProductCardNetId(netId)
              }
            }}
            onReturnCreated={() => {
              setCreateOpened(false)
              setReloadKey((value) => value + 1)
            }}
          />
        </Suspense>
      ) : null}

      {canOpenProductDetails && productCardNetId ? (
        <ProductCardModal
          productNetId={productCardNetId}
          onClose={() => setProductCardNetId(null)}
        />
      ) : null}
    </Box>
  )
}

function useReturnColumns({
  canCancel,
  exportingNetId,
  onCancel,
  onExport,
}: {
  canCancel: (saleReturn: SalesReturn) => boolean
  exportingNetId: string | null
  onCancel: (saleReturn: SalesReturn) => void
  onExport: (saleReturn: SalesReturn) => void
}): DataTableColumn<SalesReturn>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ canCancel, onCancel, onExport })

  useEffect(() => {
    handlersRef.current = { canCancel, onCancel, onExport }
  })

  return useMemo<DataTableColumn<SalesReturn>[]>(
    () => [
      {
        id: 'number',
        header: t('Повернення'),
        accessor: (saleReturn) => saleReturn.Number,
        cell: (saleReturn) => <ReturnDocumentCell saleReturn={saleReturn} />,
        width: 170,
        minWidth: 150,
      },
      {
        id: 'date',
        header: t('Дата'),
        accessor: (saleReturn) => saleReturn.FromDate ?? '',
        cell: (saleReturn) => (
          <span className="new-sale-return-muted-line is-mono" title={formatDateTime(saleReturn.FromDate)}>
            {formatDateTime(saleReturn.FromDate)}
          </span>
        ),
        width: 150,
        minWidth: 135,
      },
      {
        id: 'client',
        header: t('Клієнт / договір'),
        accessor: (saleReturn) => saleReturn.Client?.FullName || saleReturn.Client?.Name,
        cell: (saleReturn) => <ReturnClientCell saleReturn={saleReturn} />,
        width: 320,
        minWidth: 260,
        fill: true,
      },
      {
        id: 'organization',
        header: t('Організація / склад'),
        accessor: (saleReturn) =>
          [saleReturn.ClientAgreement?.Agreement?.Organization?.Name, saleReturn.Storage?.Name]
            .filter(Boolean)
            .join(' '),
        cell: (saleReturn) => <ReturnOrganizationCell saleReturn={saleReturn} />,
        width: 260,
        minWidth: 210,
      },
      {
        id: 'sales',
        header: t('Продажі'),
        accessor: (saleReturn) => getSaleNumbers(saleReturn),
        cell: (saleReturn) => <ReturnSalesCell saleReturn={saleReturn} />,
        width: 190,
        minWidth: 150,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        accessor: (saleReturn) => getReturnUserName(saleReturn.CreatedBy),
        cell: (saleReturn) => <ReturnResponsibleCell saleReturn={saleReturn} />,
        width: 210,
        minWidth: 170,
      },
      {
        id: 'total',
        header: t('Сума'),
        accessor: (saleReturn) => readNumber(saleReturn.TotalAmountLocal) ?? 0,
        align: 'right',
        cell: (saleReturn) => <ReturnAmountCell saleReturn={saleReturn} />,
        width: 150,
        minWidth: 130,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        cell: (saleReturn) => (
          <ReturnActionsCell
            canCancel={canCancel(saleReturn)}
            exportingNetId={exportingNetId}
            saleReturn={saleReturn}
            onCancel={(candidate) => handlersRef.current.onCancel(candidate)}
            onExport={(candidate) => handlersRef.current.onExport(candidate)}
          />
        ),
        enableSorting: false,
        width: 86,
        minWidth: 78,
      },
    ],
    [canCancel, exportingNetId, t],
  )
}

function ReturnActionsCell({
  canCancel,
  exportingNetId,
  saleReturn,
  onCancel,
  onExport,
}: {
  canCancel: boolean
  exportingNetId: string | null
  saleReturn: SalesReturn
  onCancel: (saleReturn: SalesReturn) => void
  onExport: (saleReturn: SalesReturn) => void
}) {
  const { t } = useI18n()

  return (
    <div className="new-sale-return-actions-cell">
      <TableRowAction
        action="download"
        label={t('Експорт')}
        loading={exportingNetId === saleReturn.NetUid}
        onClick={() => onExport(saleReturn)}
      />
      {canCancel ? (
        <TableRowAction
          action="cancel"
          disabled={saleReturn.IsCanceled}
          label={t('Скасувати')}
          onClick={() => onCancel(saleReturn)}
        />
      ) : null}
    </div>
  )
}

function ReturnDocumentCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const { t } = useI18n()
  const number = displayValue(saleReturn.Number)

  return (
    <div className="new-sale-return-document-cell">
      <span className="new-sale-return-document-copy">
        <span className="new-sale-return-title-line">
          <TableChip tone="document" value={number} />
          {saleReturn.IsCanceled ? (
            <span className="app-role-pill is-red new-sale-return-canceled-tag">
              {t('Скасовано')}
            </span>
          ) : null}
        </span>
      </span>
    </div>
  )
}

function ReturnClientCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const client = (saleReturn.Client?.FullName || saleReturn.Client?.Name || '').trim()
  const agreement = saleReturn.ClientAgreement?.Agreement?.Name?.trim() || ''
  const region = saleReturn.Client?.RegionCode?.Value?.trim() || ''

  return (
    <div className="new-sale-return-client-cell">
      {region ? (
        <span className="app-role-pill is-gray new-sale-return-region-tag">{region}</span>
      ) : null}
      <span className="new-sale-return-two-line">
        <span className="new-sale-return-main-line" title={client}>
          {client}
        </span>
        {agreement ? (
          <span className="new-sale-return-client-meta">
            <span className="app-role-pill is-gray new-sale-return-agreement-pill" title={agreement}>
              {agreement}
            </span>
          </span>
        ) : null}
      </span>
    </div>
  )
}

function ReturnOrganizationCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const organization = getOrganizationDisplayName(saleReturn.ClientAgreement?.Agreement?.Organization)
  const storage = saleReturn.Storage?.Name?.trim() || ''

  return (
    <span className="new-sale-return-two-line">
      <TableChip tone="product" value={organization} />
      {storage ? (
        <span className="new-sale-return-organization-meta">
          <span className="app-role-pill new-sale-return-storage-pill is-storage" title={storage}>
            {storage}
          </span>
        </span>
      ) : null}
    </span>
  )
}

function ReturnSalesCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const sales = getSaleNumbers(saleReturn).trim()
  const saleNumbers = sales.split(/\s+/).filter(Boolean)

  return (
    <span className="new-sale-return-sales-cell" title={sales}>
      {saleNumbers.length ? (
        <span className="new-sale-return-sales-pills">
          {saleNumbers.map((number) => (
            <span className="app-role-pill new-sale-return-sale-pill is-document" key={number}>
              {number}
            </span>
          ))}
        </span>
      ) : (
        <span className="new-sale-return-muted-inline" />
      )}
    </span>
  )
}

function ReturnResponsibleCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const { t } = useI18n()
  const userName = getReturnUserName(saleReturn.CreatedBy)

  return (
    <div className="new-sale-return-responsible-cell">
      {userName ? (
        <span
          className="app-role-pill new-sale-return-responsible-pill is-gray"
          title={`${t('Відповідальний')}: ${userName}`}
        >
          {userName}
        </span>
      ) : null}
    </div>
  )
}

function ReturnAmountCell({ saleReturn }: { saleReturn: SalesReturn }) {
  const currency = displayValue(
    saleReturn.ClientAgreement?.Agreement?.Currency?.Code || saleReturn.Currency?.Code,
  )

  return (
    <span className="new-sale-return-amount-cell">
      <strong className="app-money">{formatMoney(saleReturn.TotalAmountLocal)}</strong>
      <TableChip tone="source" value={currency} />
    </span>
  )
}
