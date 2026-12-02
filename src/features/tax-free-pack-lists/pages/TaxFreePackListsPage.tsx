import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { AppModal, AppModalFooter } from "../../../shared/ui/AppModal"
import { CircleAlert, Download, PackageMinus, RotateCcw, SquarePen } from 'lucide-react'
import { notifications } from '@mantine/notifications'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate, SYNC_DATA_RANGE_START } from '../../../shared/date/dateTime'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE, PAGINATOR_PAGE_SIZE_OPTIONS } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import {
  deleteTaxFreePackList,
  exportTaxFreePackLists,
  getTaxFreePackLists,
} from '../api/taxFreePackListsApi'
import { CreateSupplyOrderModal } from '../components/CreateSupplyOrderModal'
import { TaxFreePrintDocumentModal } from '../components/TaxFreePrintDocumentModal'
import type { TaxFreePackList, TaxFreePrintDocument } from '../types'
import {
  displayValue,
  formatDateTime,
  getEntityName,
  getPackListAgreementName,
} from '../utils'
import { hasTaxFreePrintDocumentUrl } from '../utils/taxFreePrintDocuments'
import './taxFreePackLists.css'

const PAGE_SIZE_OPTIONS = PAGINATOR_PAGE_SIZE_OPTIONS
const DEFAULT_PAGE_SIZE = DEFAULT_PAGINATOR_PAGE_SIZE
const PAGE_SIZE_STORAGE_KEY = 'gba-data-table:tax-free-pack-lists:page-size'
const FILTER_STORAGE_KEY = 'taxFreePackListFilters:v2'

const TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['actions', 'fromDate', 'number'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const PACK_LIST_TABLE_CELL_STYLE = {
  display: 'block',
  lineHeight: '18px',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const

const EXPORT_COLUMNS = [
  { Number: 1, TableName: 'TaxFreePackList.FromDate', ColumnName: 'FromDate', Translate: 'Від якої дати' },
  { Number: 2, TableName: 'TaxFreePackList.Number', ColumnName: 'Number', Translate: 'Номер' },
  { Number: 3, TableName: 'TaxFreePackList.Organization', ColumnName: 'Name', Translate: 'Організація' },
  { Number: 4, TableName: 'TaxFreePackList.Client', ColumnName: 'FullName', Translate: 'Клієнт' },
  { Number: 5, TableName: 'TaxFreePackList.ClientAgreement.Agreement', ColumnName: 'Name', Translate: 'Договір' },
  { Number: 6, TableName: 'TaxFreePackList', ColumnName: 'TaxFreeCount', Translate: 'К-сть Tax free' },
  { Number: 7, TableName: 'TaxFreePackList', ColumnName: 'Status', Translate: 'Статус' },
  { Number: 8, TableName: 'TaxFreePackList.Responsible', ColumnName: 'LastName', Translate: 'Відповідальний' },
  { Number: 9, TableName: 'TaxFreePackList', ColumnName: 'Comment', Translate: 'Коментар' },
]

type PackListFilters = {
  from: string
  to: string
}

type ListState = {
  error: string | null
  filters: PackListFilters
  isLoading: boolean
  page: number
  pageSize: number
  packLists: TaxFreePackList[]
  reloadKey: number
  totalQty?: number
}

type ListAction =
  | { type: 'filterChanged'; field: keyof PackListFilters; value: string }
  | { type: 'filtersReset'; filters: PackListFilters }
  | { type: 'pageChanged'; page: number }
  | { type: 'pageSizeChanged'; pageSize: number }
  | { type: 'reloadRequested' }
  | { type: 'loadStarted' }
  | { type: 'loadSucceeded'; packLists: TaxFreePackList[]; totalQty?: number }
  | { type: 'loadFailed'; error: string }
  | { type: 'errorChanged'; error: string | null }

export function TaxFreePackListsPage() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const { can } = usePermissions()
  const canOpenDetails = can(PermissionKeys.TaxFreePackLists.PackList.OpenDetails)
  const canDelete = can(PermissionKeys.TaxFreePackLists.PackList.Delete)
  const canExport = can(PermissionKeys.TaxFreePackLists.Document.Export)
  const canCreateSupplyOrder = can(PermissionKeys.TaxFreePackLists.SupplyOrder.Create)
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [listState, dispatchList] = useReducer(listReducer, initialUrlParams, createInitialListState)
  const [selectedPackList, setSelectedPackList] = useState<TaxFreePackList | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<TaxFreePackList | null>(null)
  const [orderPackList, setOrderPackList] = useState<TaxFreePackList | null>(null)
  const [downloadDocument, setDownloadDocument] = useState<TaxFreePrintDocument | null>(null)
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const { error, filters, isLoading, packLists, page, pageSize, reloadKey, totalQty } = listState
  const defaultFilters = useMemo(() => getDefaultFilters(), [])

  useUrlQuerySync({
    from: filters.from !== defaultFilters.from || filters.to !== defaultFilters.to ? filters.from : null,
    to: filters.from !== defaultFilters.from || filters.to !== defaultFilters.to ? filters.to : null,
    page: page > 1 ? String(page) : null,
  })
  const filterError = filters.from > filters.to ? t('Початкова дата має бути не пізніше кінцевої') : null
  const offset = (page - 1) * pageSize
  const canMoveForward = packLists.length === pageSize
  const totalPages = typeof totalQty === 'number' && totalQty > 0
    ? Math.max(1, Math.ceil(totalQty / pageSize))
    : page + (canMoveForward ? 1 : 0)
  const columns = usePackListColumns({
    canDelete,
    canOpenDetails,
    onDelete: (packList) => {
      if (canDelete) setDeleteCandidate(packList)
    },
    onOpen: (packList) => {
      if (canOpenDetails || (canCreateSupplyOrder && packList.IsSent && !packList.SupplyOrderUkraineId)) {
        setSelectedPackList(packList)
      }
    },
  })
  useEffect(() => {
    writeStoredFilters(filters)
  }, [filters])

  useEffect(() => {
    if (filterError) {
      return
    }

    let cancelled = false

    async function loadPackLists() {
      dispatchList({ type: 'loadStarted' })

      try {
        const response = await getTaxFreePackLists({
          from: filters.from,
          limit: pageSize,
          offset,
          to: filters.to,
        })

        if (!cancelled) {
          dispatchList({ type: 'loadSucceeded', packLists: response.items, totalQty: response.totalQty })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatchList({
            type: 'loadFailed',
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити пакувальні листи'),
          })
        }
      }
    }

    loadPackLists()

    return () => {
      cancelled = true
    }
  }, [filters.from, filters.to, filterError, offset, pageSize, reloadKey, t])

  function resetFilters() {
    dispatchList({ type: 'filtersReset', filters: getDefaultFilters() })
  }

  async function confirmDelete() {
    return runActionOnce('confirmDelete', async () => {
      if (!canDelete || !deleteCandidate?.NetUid) {
        return
      }

      try {
        await deleteTaxFreePackList(deleteCandidate.NetUid)
        notifications.show({ color: 'green', message: t('Пакувальний лист видалено') })
        setDeleteCandidate(null)
        dispatchList({ type: 'reloadRequested' })
      } catch (deleteError) {
        notifications.show({
          color: 'red',
          message: deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити пакувальний лист'),
        })
      }
    })
  }

  async function exportPackLists() {
    if (!canExport) {
      return
    }

    if (filterError) {
      dispatchList({ type: 'errorChanged', error: filterError })
      return
    }

    if (!tryStartExporting()) {
      return
    }
    dispatchList({ type: 'errorChanged', error: null })

    try {
      const document = await exportTaxFreePackLists({
        columns: EXPORT_COLUMNS,
        from: filters.from,
        to: filters.to,
      })

      if (!hasTaxFreePrintDocumentUrl(document)) {
        notifications.show({ color: 'yellow', message: t('Документ не містить посилання для відкриття') })
        return
      }

      setDownloadDocument(document)
    } catch (exportError) {
      dispatchList({
        type: 'errorChanged',
        error: exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'),
      })
    } finally {
      setExporting(false)
    }
  }

  return (
    <Stack className="tax-free-pack-lists-page" gap={8}>
      <Card className="app-data-card tax-free-pack-lists-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar tax-free-pack-lists-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields tax-free-pack-lists-filter-row">
            <ToolbarDateRangeFilter from={filters.from} to={filters.to} onChange={(range) => dispatchList({ type: 'filtersReset', filters: { ...filters, ...range } })} />
            <div className="app-filter-actions">
              <Tooltip label={t('Скинути')}>
                <Button
                  aria-label={t('Скинути')}
                  onClick={resetFilters}
                 className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
              </Tooltip>
              {canExport && <Tooltip label={t('Завантажити')}>
                <Button
                  aria-label={t('Завантажити')}
                  loading={isExporting}
                  onClick={exportPackLists}
                 className="finance-toolbar-action" variant="default" leftSection={<Download size={18} />} title={t('Завантажити')}>{t('Завантажити')}</Button>
              </Tooltip>}
              <Paginator
                isLoading={isLoading}
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={(nextPage) => dispatchList({ type: 'pageChanged', page: nextPage })}
                onPageSizeChange={(nextPageSize) => {
                  writeStoredPageSize(nextPageSize)
                  dispatchList({ type: 'pageSizeChanged', pageSize: nextPageSize })
                }}
                onRefresh={() => dispatchList({ type: 'reloadRequested' })}
              />
            </div>
          </Group>
        </div>

        {(error || filterError) && (
          <Alert className="tax-free-pack-lists-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {filterError || error}
          </Alert>
        )}

        <div className="tax-free-pack-lists-page__table">
          <DataTable
            columns={columns}
            data={filterError ? [] : packLists}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            emptyText={t('Пакувальних листів не знайдено')}
            getRowId={(packList, index) => packList.NetUid || String(packList.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="tax-free-pack-lists-table-2"
            loadingText={t('Завантаження пакувальних листів')}
            minWidth={1290}
            showLayoutControls
            showDensityToggle={false}
            tableId="tax-free-pack-lists"
            onRowClick={canOpenDetails || canCreateSupplyOrder ? (packList) => {
              if (canOpenDetails || (canCreateSupplyOrder && packList.IsSent && !packList.SupplyOrderUkraineId)) {
                setSelectedPackList(packList)
              }
            } : undefined}
          />
        </div>
      </Card>

      <AppModal className="app-compact-form"
        centered
        opened={Boolean(selectedPackList)}
        size={496}
        title={
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            {selectedPackList ? `${t('Пакувальний лист')} ${selectedPackList.Number || ''}`.trim() : t('Оберіть дію')}
          </span>
        }
        onClose={() => setSelectedPackList(null)}
      >
        {selectedPackList && (
          <Stack className="app-modal-actions" gap="xs">
            {canOpenDetails && <Button
              fullWidth
              justify="flex-start"
              color="dark"
              size="md"
              leftSection={
                <span className="app-action-icon">
                  <SquarePen size={20} color="var(--mantine-color-gray-7)" />
                </span>
              }
              variant="subtle"
              onClick={() => {
                if (canOpenDetails) navigate(`/tax-free/pack-list/edit/${selectedPackList.NetUid}`)
              }}
            >
              {t('Переглянути')}
            </Button>}
            {canCreateSupplyOrder && <Button
              disabled={!selectedPackList.IsSent || Boolean(selectedPackList.SupplyOrderUkraineId)}
              fullWidth
              justify="flex-start"
              color="dark"
              size="md"
              leftSection={
                <span className="app-action-icon">
                  <PackageMinus size={20} color="var(--mantine-color-gray-7)" />
                </span>
              }
              variant="subtle"
              onClick={() => {
                if (!canCreateSupplyOrder) return
                setOrderPackList(selectedPackList)
                setSelectedPackList(null)
              }}
            >
              {t('Створити замовлення в Україну')}
            </Button>}
            {canCreateSupplyOrder && (!selectedPackList.IsSent || selectedPackList.SupplyOrderUkraineId) && (
              <Text size="xs" c="dimmed">
                {selectedPackList.IsSent
                  ? t('Замовлення вже створено для цього листа')
                  : t('Створення замовлення доступне тільки для проведених листів')}
              </Text>
            )}
          </Stack>
        )}
      </AppModal>

      <AppModal className="app-compact-form" centered opened={canDelete && Boolean(deleteCandidate)} title={t('Підтвердити видалення')} onClose={() => setDeleteCandidate(null)}>
        <Stack>
          <Text size="sm">{t('Видалити пакувальний лист')} {deleteCandidate?.Number || ''}?</Text>
          <AppModalFooter>
            <Button variant="default" onClick={() => setDeleteCandidate(null)}>{t('Скасувати')}</Button>
            <Button color="red" onClick={confirmDelete}>{t('Видалити')}</Button>
          </AppModalFooter>
        </Stack>
      </AppModal>

      <CreateSupplyOrderModal
        canCreate={canCreateSupplyOrder}
        opened={canCreateSupplyOrder && Boolean(orderPackList)}
        packList={orderPackList}
        onClose={() => setOrderPackList(null)}
        onCreated={(netUid) => {
          if (netUid) {
            navigate(`/orders/ukraine/view/${netUid}`, {
              state: buildOverlayNavigationState(location),
            })
          }
        }}
      />

      <TaxFreePrintDocumentModal
        document={downloadDocument}
        title={t('Пакувальні листи Tax Free')}
        onClose={() => setDownloadDocument(null)}
      />
    </Stack>
  )
}

function createInitialListState(initialUrlParams: URLSearchParams): ListState {
  const storedFilters = readStoredFilters()
  const filters: PackListFilters = {
    from: readUrlDateParam(initialUrlParams, 'from', storedFilters.from),
    to: readUrlDateParam(initialUrlParams, 'to', storedFilters.to),
  }

  return {
    error: null,
    filters,
    isLoading: false,
    page: readUrlPositiveIntParam(initialUrlParams, 'page', 1),
    pageSize: readStoredPageSize(),
    packLists: [],
    reloadKey: 0,
    totalQty: undefined,
  }
}

function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case 'filterChanged':
      return {
        ...state,
        filters: {
          ...state.filters,
          [action.field]: action.value,
        },
        page: 1,
      }
    case 'filtersReset':
      return {
        ...state,
        filters: action.filters,
        page: 1,
      }
    case 'pageChanged':
      return {
        ...state,
        page: action.page,
      }
    case 'pageSizeChanged':
      return {
        ...state,
        page: 1,
        pageSize: action.pageSize,
      }
    case 'reloadRequested':
      return {
        ...state,
        reloadKey: state.reloadKey + 1,
      }
    case 'loadStarted':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    case 'loadSucceeded':
      return {
        ...state,
        isLoading: false,
        packLists: action.packLists,
        totalQty: action.totalQty,
      }
    case 'loadFailed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
        packLists: [],
        totalQty: undefined,
      }
    case 'errorChanged':
      return {
        ...state,
        error: action.error,
      }
  }
}

function usePackListColumns({
  canDelete,
  canOpenDetails,
  onDelete,
  onOpen,
}: {
  canDelete: boolean
  canOpenDetails: boolean
  onDelete: (packList: TaxFreePackList) => void
  onOpen: (packList: TaxFreePackList) => void
}) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<TaxFreePackList>[]>(
    () => [
      {
        id: 'actions',
        header: '',
        width: 86,
        enableSorting: false,
        cell: (packList) => (
          <Group gap={4} wrap="nowrap">
            {canOpenDetails && <TableRowAction
              action="view"
              label={t('Переглянути')}
              onClick={() => onOpen(packList)}
            />}
            {canDelete && <TableRowAction
              action="delete"
              disabled={packList.IsSent}
              hint={packList.IsSent ? t('Проведений лист не можна видалити') : undefined}
              label={t('Видалити')}
              onClick={() => onDelete(packList)}
            />}
          </Group>
        ),
      },
      {
        id: 'fromDate',
        header: t('Дата'),
        width: 150,
        accessor: (packList) => packList.FromDate,
        cell: (packList) => <PackListTableValue fw={600} value={formatDateTime(packList.FromDate)} />,
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 150,
        accessor: (packList) => packList.Number,
        cell: (packList) => <TableChip tone="document" value={displayValue(packList.Number)} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 160,
        accessor: (packList) => getEntityName(packList.Organization),
        cell: (packList) => <TableChip tone="product" value={displayValue(getOrganizationDisplayName(packList.Organization))} />,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        width: 250,
        accessor: (packList) => getEntityName(packList.Client),
        cell: (packList) => <PackListTableValue value={displayValue(getEntityName(packList.Client))} />,
      },
      {
        id: 'agreement',
        header: t('Договір'),
        width: 170,
        accessor: getPackListAgreementName,
        cell: (packList) => <TableChip value={displayValue(getPackListAgreementName(packList))} />,
      },
      {
        id: 'taxFreeCount',
        header: t('К-сть Tax Free'),
        width: 120,
        align: 'right',
        accessor: (packList) => packList.TaxFreesCount ?? packList.TaxFrees?.length,
        cell: (packList) => <PackListTableValue value={displayValue(packList.TaxFreesCount ?? packList.TaxFrees?.length ?? 0)} />,
      },
      {
        id: 'status',
        header: t('Статус'),
        width: 130,
        accessor: (packList) => packList.IsSent,
        cell: (packList) => (
          <Badge color={packList.IsSent ? 'green' : 'gray'} variant="light">
            {packList.IsSent ? t('Проведено') : t('Не проведено')}
          </Badge>
        ),
      },
      {
        id: 'order',
        header: t('Замовлення'),
        width: 120,
        accessor: (packList) => Boolean(packList.SupplyOrderUkraineId),
        cell: (packList) => (
          <Badge color={packList.SupplyOrderUkraineId ? 'green' : 'gray'} variant="dot">
            {packList.SupplyOrderUkraineId ? t('Створено') : t('Немає')}
          </Badge>
        ),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 170,
        accessor: (packList) => getEntityName(packList.Responsible),
        cell: (packList) => <PackListTableValue value={displayValue(getEntityName(packList.Responsible))} />,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        width: 250,
        accessor: (packList) => packList.Comment,
        cell: (packList) => <PackListTableValue value={displayValue(packList.Comment)} />,
      },
    ],
    [canDelete, canOpenDetails, onDelete, onOpen, t],
  )
}

function PackListTableValue({ fw, value }: { fw?: number; value: string }) {
  return (
    <Tooltip label={value} openDelay={350} withArrow>
      <Text component="span" fw={fw} style={PACK_LIST_TABLE_CELL_STYLE}>
        {value}
      </Text>
    </Tooltip>
  )
}

function getDefaultFilters() {
  const to = new Date()

  return {
    from: SYNC_DATA_RANGE_START,
    to: formatLocalDate(to),
  }
}

function readStoredFilters() {
  try {
    const storedFilters = localStorage.getItem(FILTER_STORAGE_KEY)

    if (!storedFilters) {
      return getDefaultFilters()
    }

    return {
      ...getDefaultFilters(),
      ...JSON.parse(storedFilters) as ReturnType<typeof getDefaultFilters>,
    }
  } catch {
    return getDefaultFilters()
  }
}

function writeStoredFilters(filters: ReturnType<typeof getDefaultFilters>) {
  try {
    localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(filters))
  } catch {
    // Ignore unavailable storage; filters still work for the current session.
  }
}

function readStoredPageSize() {
  if (typeof window === 'undefined') {
    return DEFAULT_PAGE_SIZE
  }

  return normalizePageSize(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY))
}

function writeStoredPageSize(pageSize: number) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(pageSize))
}

function normalizePageSize(value?: string | null) {
  return PAGE_SIZE_OPTIONS.includes(value ?? '') ? Number(value) : DEFAULT_PAGE_SIZE
}
