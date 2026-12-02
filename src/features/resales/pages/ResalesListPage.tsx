import {
  Alert,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, RotateCcw } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { useAuth } from '../../auth/useAuth'
import {
  exportResaleDocument,
  getResales,
  removeResale,
} from '../api/resalesApi'
import {
  RESALE_CONSIGNMENT_NOTE_PERMISSION,
  RESALE_CREATE_PERMISSION,
  RESALE_DELETE_PERMISSION,
  RESALE_DOCUMENT_EXPORT_PERMISSION,
} from '../permissions'
import {
  buildResalesDateQuery,
  getDateRangeError,
} from '../resalesFlowHelpers'
import type {
  ReSale,
  ResaleDownloadDocumentType,
  ResaleExportDocument,
} from '../types'
import { ResaleRowActions } from './ResaleRowActions'
import {
  DEFAULT_RESALES_LOOKBACK_DAYS,
  displayPaymentStatus,
  displayValue,
  formatDateTime,
  formatMoney,
  getAgreementName,
  getClientName,
  getPaymentStatusColor,
  getResaleStatusColor,
  getResaleStatusLabel,
  getResaleUahAmount,
  PAGE_SIZE,
  readTotal,
  RESALES_TABLE_DEFAULT_LAYOUT,
  type ResalesListState,
  type ResalesRouteState,
  shiftDateInput,
} from './resalesHelpers'
import { DownloadDocumentModal } from './resalesShared'
import './resales-page.css'
import './resale-consignment-note.css'

const LazyConsignmentNoteSettingsDrawer = lazy(() =>
  import('./ConsignmentNoteSettingsDrawer').then((module) => ({
    default: module.ConsignmentNoteSettingsDrawer,
  })),
)

export function ResalesPage() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const { hasPermission } = useAuth()
  const canCreate = hasPermission(RESALE_CREATE_PERMISSION)
  const canDelete = hasPermission(RESALE_DELETE_PERMISSION)
  const canExportDocuments = hasPermission(RESALE_DOCUMENT_EXPORT_PERMISSION)
  const canPrintConsignmentNote = hasPermission(RESALE_CONSIGNMENT_NOTE_PERMISSION)
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFromDate] = useState(() => shiftDateInput(-DEFAULT_RESALES_LOOKBACK_DAYS))
  const [defaultToDate] = useState(() => shiftDateInput(1))
  const [fromDate, setFromDate] = useValueState(() => readUrlDateParam(initialSearchParams, 'from', defaultFromDate))
  const [toDate, setToDate] = useValueState(() => readUrlDateParam(initialSearchParams, 'to', defaultToDate))
  const [status, setStatus] = useValueState(() =>
    readUrlEnumParam(initialSearchParams, 'status', ['0', '1', '2'] as const, '0'),
  )
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))

  useUrlQuerySync({
    from: fromDate !== defaultFromDate ? fromDate : null,
    to: toDate !== defaultToDate ? toDate : null,
    status: status !== '0' ? status : null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(PAGE_SIZE)
  const [listState, setListState] = useValueState<ResalesListState>({
    isLoading: false,
    items: [],
    total: undefined,
  })
  const [error, setError] = useValueState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ResaleExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [exportingKey, setExportingKey] = useValueState<string | null>(null)
  const [removingNetId, setRemovingNetId] = useValueState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useValueState<ReSale | null>(null)
  const [consignmentNoteSale, setConsignmentNoteSale] = useValueState<ReSale | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const { isLoading, items, total } = listState
  const offset = (page - 1) * pageSize
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : items.length === pageSize
  const totalPages =
    typeof total === 'number' && total > 0
      ? Math.max(1, Math.ceil(total / pageSize))
      : page + (canMoveForward ? 1 : 0)
  const filterError = getDateRangeError(fromDate, toDate)

  useEffect(() => {
    const routeState = location.state as ResalesRouteState | null

    if (!routeState?.mutated) {
      return
    }

    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    setPage(1)
    setStatus('0')
    setFromDate(defaultFromDate)
    setToDate(defaultToDate)
    reload()
  }, [defaultFromDate, defaultToDate, location.pathname, location.search, location.state, navigate, reload, setFromDate, setPage, setStatus, setToDate])

  useEffect(() => {
    if (filterError) {
      setListState({
        isLoading: false,
        items: [],
        total: undefined,
      })
      return
    }

    let cancelled = false

    async function loadResales() {
      setListState((currentState) => ({
        ...currentState,
        isLoading: true,
      }))
      setError(null)

      try {
        const dateQuery = buildResalesDateQuery(fromDate, toDate)
        const nextItems = await getResales({
          from: dateQuery.from,
          isFiltered: Boolean(fromDate || toDate),
          limit: pageSize,
          offset,
          status: Number(status),
          to: dateQuery.to,
        })

        if (!cancelled) {
          if (nextItems.length === 0 && page > 1) {
            setPage((currentPage) => Math.max(1, currentPage - 1))
            return
          }

          const nextTotal = readTotal(nextItems)
          setListState((currentState) => ({
            isLoading: false,
            items: nextItems,
            total: typeof nextTotal === 'number' ? nextTotal : page === 1 ? 0 : currentState.total,
          }))
        }
      } catch (loadError) {
        if (!cancelled) {
          setListState({
            isLoading: false,
            items: [],
            total: undefined,
          })
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перепродажі'))
        }
      }
    }

    void loadResales()

    return () => {
      cancelled = true
    }
  }, [filterError, fromDate, offset, page, pageSize, reloadKey, setError, setListState, setPage, status, t, toDate])

  async function handleExport(resale: ReSale, type: ResaleDownloadDocumentType) {
    return runActionOnce('handleExport', async () => {
      if (!canExportDocuments || !resale.NetUid) {
        return
      }

      const key = `${resale.NetUid}:${type}`
      setExportingKey(key)
      setError(null)

      try {
        const document = await exportResaleDocument({
          netId: resale.NetUid,
          type,
        })

        setDownloadDocument(document)
        setDownloadModalOpened(true)
      } catch (exportError) {
        setError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'))
      } finally {
        setExportingKey(null)
      }
    })
  }

  const columns = useResalesColumns({
    exportingKey,
    removingNetId,
    onDelete: canDelete ? setDeleteCandidate : undefined,
    onExport: canExportDocuments ? handleExport : undefined,
    onOpenConsignmentNote: canPrintConsignmentNote ? setConsignmentNoteSale : undefined,
  })

  async function confirmDelete() {
    return runActionOnce('confirmDelete', async () => {
      if (!canDelete || !deleteCandidate?.NetUid) {
        return
      }

      setRemovingNetId(deleteCandidate.NetUid)
      setError(null)

      try {
        await removeResale(deleteCandidate.NetUid)
        setDeleteCandidate(null)
        reload()
        notifications.show({
          color: 'green',
          message: t('Перепродаж видалено'),
        })
      } catch (deleteError) {
        setError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити перепродаж'))
      } finally {
        setRemovingNetId(null)
      }
    })
  }

  function resetFilters() {
    setPage(1)
    setFromDate(defaultFromDate)
    setToDate(defaultToDate)
    setStatus('0')
  }

  return (
    <Stack className="resales-page" gap={0}>
      <div className="sales-dashboard-tab-content resales-card">
        <div className="app-filter-bar resales-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields resales-filter-row">
            <ToolbarDateRangeFilter
              from={fromDate}
              to={toDate}
              onChange={({ from, to }) => {
                setPage(1)
                setFromDate(from)
                setToDate(to)
              }}
            />
            <Select
              className="resales-status-filter"
              comboboxProps={{
                classNames: {
                  dropdown: 'resales-filter-dropdown',
                  option: 'resales-filter-option',
                },
                position: 'bottom-start',
                width: 'max-content',
              }}
              allowDeselect={false}
              data={[
                { label: t('Усі'), value: '0' },
                { label: t('Чернетка'), value: '1' },
                { label: t('Інвойс'), value: '2' },
              ]}
              label={t('Статус')}
              value={status}
              onChange={(value) => {
                setPage(1)
                setStatus(value || '0')
              }}
            />
            <div className="app-filter-actions resales-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button className="resales-reset-action" variant="default" leftSection={<RotateCcw size={17} />} aria-label={t('Скинути')} onClick={resetFilters}>
                  {t('Скинути')}
                </Button>
              </Tooltip>
              <Paginator
                isLoading={isLoading}
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={setPage}
                onPageSizeChange={(nextPageSize) => {
                  setPage(1)
                  setPageSize(nextPageSize)
                }}
                onRefresh={reload}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot resales-table-toolbar-slot" />
            {canCreate && (
              <div className="resales-create-actions">
                <Button
                  color={CREATE_ACTION_COLOR}
                  size="sm"
                  leftSection={<Plus size={16} />}
                  onClick={() =>
                    navigate('/resales/new', {
                      state: {
                        backgroundLocation: location,
                        returnPath: `${location.pathname}${location.search}`,
                      },
                    })
                  }
                >
                  {t('Створити')}
                </Button>
              </div>
            )}
          </Group>
        </div>

        {(error || filterError) && (
          <Alert
            className="resales-page__alert"
            color={filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {filterError || error}
          </Alert>
        )}

        <div className="resales-page__table">
          <DataTable
            columns={columns}
            data={items}
            defaultLayout={RESALES_TABLE_DEFAULT_LAYOUT}
            distributeAvailableWidth
            emptyText={`${t('Перепродажів не знайдено')}. ${t('Дані можуть бути поза вибраним періодом. Розширте дати у фільтрі.')}`}
            getRowId={(resale, index) => String(resale.NetUid || resale.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="resales-table-3"
            loadingText={t('Завантаження перепродажів')}
            minWidth={1100}
            showLayoutControls
            tableId="resales"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={(resale) => {
              if (resale.NetUid) {
                navigate(`/resales/${resale.NetUid}`, {
                  state: { backgroundLocation: location, returnPath: `${location.pathname}${location.search}` },
                })
              }
            }}
          />
        </div>
      </div>

      {canDelete && deleteCandidate ? (
        <AppModal
          centered
          className="resales-modal"
          opened
          title={<span className="resales-modal-title">{t('Видалити перепродаж')}</span>}
          onClose={() => setDeleteCandidate(null)}
        >
          <Stack className="app-compact-form" gap="md">
            <Text size="sm">{t('Документ буде видалено. Продовжити?')}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={Boolean(removingNetId)} variant="default" onClick={() => setDeleteCandidate(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" loading={Boolean(removingNetId)} onClick={confirmDelete}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}

      <DownloadDocumentModal
        document={downloadDocument}
        opened={downloadModalOpened}
        title={t('Документ перепродажу')}
        onClose={() => setDownloadModalOpened(false)}
      />

      {canPrintConsignmentNote && consignmentNoteSale ? (
        <Suspense fallback={null}>
          <LazyConsignmentNoteSettingsDrawer
            opened
            resale={consignmentNoteSale}
            onClose={() => setConsignmentNoteSale(null)}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function useResalesColumns({
  exportingKey,
  removingNetId,
  onDelete,
  onExport,
  onOpenConsignmentNote,
}: {
  exportingKey: string | null
  removingNetId: string | null
  onDelete?: (resale: ReSale) => void
  onExport?: (resale: ReSale, type: ResaleDownloadDocumentType) => void
  onOpenConsignmentNote?: (resale: ReSale) => void
}): DataTableColumn<ReSale>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ReSale>[]>(
    () => [
      {
        id: 'status',
        header: t('Статус'),
        width: 100,
        minWidth: 90,
        accessor: (resale) => getResaleStatusLabel(resale),
        cell: (resale) => (
          <Badge color={getResaleStatusColor(resale)} variant="light">
            {getResaleStatusLabel(resale)}
          </Badge>
        ),
      },
      {
        id: 'created',
        header: t('Створено'),
        width: 180,
        minWidth: 170,
        accessor: (resale) => resale.Created,
        cell: (resale) => (
          <span className="resales-registry-date">
            {formatDateTime(resale.Created).split(', ').map((part, index) => <span key={index}>{part}</span>)}
          </span>
        ),
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 140,
        minWidth: 130,
        accessor: (resale) => resale.SaleNumber?.Value,
        cell: (resale) => <TableChip tone="document" value={displayValue(resale.SaleNumber?.Value)} />,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        width: 240,
        minWidth: 180,
        accessor: (resale) => getClientName(resale.ClientAgreement?.Client),
        cell: (resale) => <TableChip tone="warning" value={displayValue(getClientName(resale.ClientAgreement?.Client))} />,
      },
      {
        id: 'agreement',
        header: t('Угода'),
        width: 220,
        minWidth: 180,
        accessor: (resale) => getAgreementName(resale.ClientAgreement?.Agreement),
        cell: (resale) => <TableChip tone="neutral" value={displayValue(getAgreementName(resale.ClientAgreement?.Agreement))} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 220,
        minWidth: 180,
        accessor: (resale) => resale.Organization?.Name || resale.Organization?.FullName,
        cell: (resale) => <TableChip tone="product" value={displayValue(getOrganizationDisplayName(resale.Organization))} />,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 220,
        minWidth: 170,
        accessor: (resale) => resale.Comment,
        cell: (resale) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(resale.Comment)}
          </Text>
        ),
      },
      {
        id: 'amount',
        numeric: true,
        header: t('Сума'),
        width: 160,
        minWidth: 145,
        align: 'right',
        accessor: (resale) => resale.TotalAmount,
        cell: (resale) => (
          <span className="resales-registry-money">
            <span>{formatMoney(resale.TotalAmount)}</span>
            <TableChip tone="source" value={resale.ClientAgreement ? resale.ClientAgreement.Agreement?.Currency?.Code : 'UAH'} />
          </span>
        ),
      },
      {
        id: 'currency',
        numeric: true,
        header: t('Валюта'),
        width: 94,
        minWidth: 82,
        accessor: (resale) => resale.ClientAgreement?.Agreement?.Currency?.Code,
        cell: (resale) => <TableChip tone="source" value={resale.ClientAgreement ? resale.ClientAgreement.Agreement?.Currency?.Code : 'UAH'} />,
      },
      {
        id: 'amountLocal',
        numeric: true,
        header: t('Сума, грн'),
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (resale) => getResaleUahAmount(resale),
        cell: (resale) => (
          <span className="resales-registry-money">
            <span>{formatMoney(getResaleUahAmount(resale)) || '—'}</span>
            {getResaleUahAmount(resale) !== undefined && <TableChip tone="source" value="UAH" />}
          </span>
        ),
      },
      {
        id: 'payment',
        header: t('Оплата'),
        width: 150,
        minWidth: 120,
        accessor: (resale) => resale.BaseSalePaymentStatus?.SalePaymentStatusType,
        cell: (resale) => (
          <Badge color={getPaymentStatusColor(resale.BaseSalePaymentStatus)} variant="light">
            {displayPaymentStatus(resale.BaseSalePaymentStatus)}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 132,
        minWidth: 116,
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (resale) => (
          <ResaleRowActions
            exportingKey={exportingKey}
            removingNetId={removingNetId}
            resale={resale}
            onDelete={onDelete}
            onExport={onExport}
            onOpenConsignmentNote={onOpenConsignmentNote}
          />
        ),
      },
    ],
    [exportingKey, onDelete, onExport, onOpenConsignmentNote, removingNetId, t],
  )
}
