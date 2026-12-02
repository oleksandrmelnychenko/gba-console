import {
  Alert,
  Badge,
  Button,
  Group,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatDateInputForQuery, formatLocalDate, SYNC_DATA_RANGE_START } from '../../../shared/date/dateTime'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { usePermissions } from '../../auth/usePermissions'
import { DocumentOutcomePaymentModal } from '../../document-outcome-payment/components/DocumentOutcomePaymentModal'
import type { DocumentOutcomePaymentSource } from '../../document-outcome-payment/types'
import { deleteSad, getSads } from '../api/sadApi'
import { SadPaymentFromSadModal } from '../components/SadPaymentFromSadModal'
import { SadSupplyOrderFromSadModal } from '../components/SadSupplyOrderFromSadModal'
import type { Sad } from '../types'
import {
  buildSadOutcomeSource,
  DEFAULT_PAGE_SIZE,
  displayValue,
  formatDate,
  formatNumber,
  getErrorMessage,
  getSadClientName,
  getSadTypeLabel,
  getUserName,
  PAGE_SIZE_OPTIONS,
  SAD_LIST_TABLE_DEFAULT_LAYOUT,
} from './sadHelpers'
import {
  SadActionModal,
  SadListTableValue,
  StatusBadge,
} from './sadShared'
import '../../../shared/ui/console-table-page.css'
import './sad-pages.css'

export function AllSadsPage() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const location = useLocation()
  const navigate = useNavigate()
  const canOpenDetails = can(PermissionKeys.Sad.Sad.OpenDetails)
  const canDelete = can(PermissionKeys.Sad.Sad.Delete)
  const canCreateSupplyOrder = can(PermissionKeys.Sad.SupplyOrder.Create)
  const canCreateIncomePayment = can(PermissionKeys.Sad.Accounting.CreateIncome)
  const canCreateOutcomePayment = can(PermissionKeys.Sad.Accounting.CreateOutcome)
  const canOpenActions = canOpenDetails
    || canCreateSupplyOrder
    || canCreateIncomePayment
    || canCreateOutcomePayment
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const defaultFrom = SYNC_DATA_RANGE_START
  const defaultTo = useMemo(() => formatLocalDate(new Date()), [])
  const [filters, setFilters] = useState(() => ({
    from: readUrlDateParam(initialUrlParams, 'from', defaultFrom),
    to: readUrlDateParam(initialUrlParams, 'to', defaultTo),
  }))
  const [sads, setSads] = useState<Sad[]>([])
  const [page, setPage] = useState(() => readUrlPositiveIntParam(initialUrlParams, 'page', 1))

  useUrlQuerySync({
    from: filters.from !== defaultFrom || filters.to !== defaultTo ? filters.from : null,
    to: filters.from !== defaultFrom || filters.to !== defaultTo ? filters.to : null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [hasMore, setHasMore] = useState(false)
  const [isLoading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedSad, setSelectedSad] = useState<Sad | null>(null)
  const [outcomeSource, setOutcomeSource] = useState<DocumentOutcomePaymentSource | null>(null)
  const [supplyOrderSad, setSupplyOrderSad] = useState<Sad | null>(null)
  const [incomePaymentSad, setIncomePaymentSad] = useState<Sad | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Sad | null>(null)
  const [isDeleting, setDeleting, tryStartDeleting] = useBusyState()
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const loadSads = useCallback(async (offset: number) => {
    setLoading(true)
    setError(null)

    try {
      const rows = await getSads({
        from: formatDateInputForQuery(filters.from),
        limit: pageSize,
        offset,
        to: formatDateInputForQuery(filters.to),
      })

      setSads(rows)
      setHasMore(rows.length >= pageSize)
    } catch (loadError) {
      setError(getErrorMessage(loadError, t('Не вдалося завантажити SAD')))
      setSads([])
      setHasMore(false)
    } finally {
      setLoading(false)
    }
  }, [filters.from, filters.to, pageSize, t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSads((page - 1) * pageSize)
  }, [loadSads, page, pageSize, reloadKey])

  const columns = useMemo<DataTableColumn<Sad>[]>(
    () => [
      {
        id: 'fromDate',
        header: t('Дата'),
        accessor: (sad) => sad.FromDate,
        cell: (sad) => <SadListTableValue mono value={formatDate(sad.FromDate)} />,
        width: 130,
      },
      {
        id: 'number',
        header: t('Номер'),
        accessor: (sad) => sad.Number,
        cell: (sad) => <TableChip tone="document" value={displayValue(sad.Number)} />,
        width: 170,
      },
      {
        id: 'status',
        header: t('Статус'),
        accessor: (sad) => sad.IsSend,
        cell: (sad) => <StatusBadge sad={sad} />,
        width: 130,
      },
      {
        id: 'order',
        header: t('Замовлення'),
        accessor: (sad) => sad.SupplyOrderUkraineId,
        cell: (sad) => (
          <Badge className={`app-role-pill ${sad.SupplyOrderUkraineId ? 'is-green' : 'is-gray'}`} variant="light">
            {sad.SupplyOrderUkraineId ? t('Створено') : t('Немає')}
          </Badge>
        ),
        width: 120,
      },
      {
        id: 'organization',
        header: t('Організація'),
        accessor: (sad) => sad.Organization?.Name,
        cell: (sad) => <TableChip tone="product" value={displayValue(getOrganizationDisplayName(sad.Organization))} />,
        minWidth: 160,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        accessor: (sad) => getSadClientName(sad),
        cell: (sad) => <SadListTableValue value={displayValue(getSadClientName(sad))} />,
        minWidth: 220,
      },
      {
        id: 'type',
        header: t('Тип'),
        accessor: (sad) => getSadTypeLabel(sad.SadType),
        cell: (sad) => <SadListTableValue value={displayValue(getSadTypeLabel(sad.SadType))} />,
        width: 90,
      },
      {
        id: 'carrier',
        header: t('Перевізник'),
        accessor: (sad) => sad.Statham?.LastName || sad.Statham?.FullName,
        cell: (sad) => <SadListTableValue value={displayValue(sad.Statham?.LastName || sad.Statham?.FullName)} />,
        width: 150,
      },
      {
        id: 'amount',
        header: t('EUR'),
        accessor: (sad) => sad.TotalAmountWithMargin ?? sad.TotalAmount,
        cell: (sad) => <SadListTableValue mono value={formatNumber(sad.TotalAmountWithMargin ?? sad.TotalAmount)} />,
        align: 'right',
        width: 120,
      },
      {
        id: 'amountLocal',
        header: t('Місцева валюта'),
        accessor: (sad) => sad.TotalAmountLocal,
        cell: (sad) => <SadListTableValue mono value={formatNumber(sad.TotalAmountLocal)} />,
        align: 'right',
        width: 120,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        accessor: (sad) => getUserName(sad.Responsible),
        cell: (sad) => <SadListTableValue value={displayValue(getUserName(sad.Responsible))} />,
        width: 160,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        accessor: (sad) => sad.Comment,
        cell: (sad) => <SadListTableValue value={displayValue(sad.Comment)} />,
        minWidth: 180,
      },
      {
        id: 'actions',
        header: '',
        cell: (sad) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            {canOpenActions && (
              <TableRowAction action="view" label={t('Переглянути')} onClick={() => setSelectedSad(sad)} />
            )}
            {canCreateOutcomePayment && sad.IsSend && sad.Client ? (
              <TableRowAction
                action="payment"
                label={t('Створити видатковий ордер')}
                onClick={() => setOutcomeSource(buildSadOutcomeSource(sad))}
              />
            ) : null}
            {canDelete && (
              <TableRowAction
                action="delete"
                disabled={sad.IsSend}
                hint={sad.IsSend ? t('Проведений SAD не можна видалити') : undefined}
                label={t('Видалити')}
                onClick={() => setDeleteTarget(sad)}
              />
            )}
          </Group>
        ),
        enableSorting: false,
        width: 120,
      },
    ],
    [canCreateOutcomePayment, canDelete, canOpenActions, t],
  )

  async function handleDeleteSad() {
    if (!deleteTarget?.NetUid) {
      return
    }

    if (!tryStartDeleting()) {
      return
    }

    try {
      await deleteSad(deleteTarget.NetUid)
      notifications.show({ color: 'green', message: t('SAD видалено') })
      setDeleteTarget(null)
      reload()
    } catch (deleteError) {
      notifications.show({ color: 'red', message: getErrorMessage(deleteError, t('Не вдалося видалити SAD')) })
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Stack className="sad-list-page console-table-page" gap={8}>
      <div className="console-table-shell sad-list-page__shell">
        <div className="app-filter-bar sad-list-page__toolbar">
          <Group align="flex-end" className="app-filter-fields sad-list-page__filters" gap={8} wrap="nowrap">
            <ToolbarDateRangeFilter
              from={filters.from}
              to={filters.to}
              onChange={(range) => {
                setPage(1)
                setFilters((current) => ({ ...current, ...range }))
              }}
            />
            <div className="app-filter-actions sad-list-page__actions">
              <Tooltip label={t('Скинути')}>
                <Button
                  aria-label={t('Скинути')}
                  color="gray"
                  variant="default"
                  onClick={() => {
                    setPage(1)
                    setFilters({ from: SYNC_DATA_RANGE_START, to: formatLocalDate(new Date()) })
                  }}
                  className="sad-list-toolbar-caption-action"
                  title={t('Скинути')}
                  leftSection={<RotateCcw size={17} />}
                >
                  {t('Скинути')}
                </Button>
              </Tooltip>
              <Paginator
                hasNext={hasMore}
                isLoading={isLoading}
                page={page}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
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

        {error && (
          <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />}>
            {error}
          </Alert>
        )}

        <div className="console-table-body sad-list-page__table">
          <DataTable
            columns={columns}
            data={sads}
            defaultLayout={SAD_LIST_TABLE_DEFAULT_LAYOUT}
            emptyText={t('SAD не знайдено')}
            getRowId={(sad, index) => sad.NetUid || String(index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="sad-all-table-2"
            minWidth={1420}
            showDensityToggle={false}
            showLayoutControls
            tableId="sad-all"
            onRowClick={canOpenActions ? setSelectedSad : undefined}
          />
        </div>
      </div>

      <SadActionModal
        canCreateIncomePayment={canCreateIncomePayment}
        canCreateOutcomePayment={canCreateOutcomePayment}
        canCreateSupplyOrder={canCreateSupplyOrder}
        canOpenDetails={canOpenDetails}
        sad={selectedSad}
        onClose={() => setSelectedSad(null)}
        onCreateIncomePayment={(sad) => {
          setSelectedSad(null)
          setIncomePaymentSad(sad)
        }}
        onCreateOutcomePayment={(sad) => {
          setSelectedSad(null)
          setOutcomeSource(buildSadOutcomeSource(sad))
        }}
        onCreateSupplyOrder={(sad) => {
          setSelectedSad(null)
          setSupplyOrderSad(sad)
        }}
        onNavigate={(path) => {
          setSelectedSad(null)
          if (path.startsWith('/orders/ukraine/') || path.startsWith('/product-delivery-protocols/')) {
            navigate(path, { state: buildOverlayNavigationState(location) })
            return
          }
          navigate(path)
        }}
      />

      {canCreateOutcomePayment && outcomeSource ? (
        <DocumentOutcomePaymentModal
          canCreateMovement={false}
          canSubmit
          opened
          source={outcomeSource}
          onClose={() => setOutcomeSource(null)}
          onCreated={reload}
        />
      ) : null}

      {canCreateIncomePayment && incomePaymentSad ? (
        <SadPaymentFromSadModal
          opened
          sad={incomePaymentSad}
          onClose={() => setIncomePaymentSad(null)}
          onCreated={reload}
        />
      ) : null}

      {canCreateSupplyOrder && supplyOrderSad ? (
        <SadSupplyOrderFromSadModal
          opened
          sad={supplyOrderSad}
          onClose={() => setSupplyOrderSad(null)}
          onCreated={(netUid) => {
            reload()
            if (netUid) {
              navigate(`/orders/ukraine/view/${netUid}`, {
                state: buildOverlayNavigationState(location),
              })
            }
          }}
        />
      ) : null}

      {canDelete && deleteTarget ? (
        <AppModal
          className="app-compact-form"
          centered
          opened
          title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити SAD')}</span>}
          onClose={() => setDeleteTarget(null)}
        >
          <Stack>
            <Text>{t('Видалити обраний SAD?')}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isDeleting} variant="default" onClick={() => setDeleteTarget(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" loading={isDeleting} onClick={handleDeleteSad}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </Stack>
  )
}
