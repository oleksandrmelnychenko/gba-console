import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  Loader,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { AppDrawer } from "../../../shared/ui/AppDrawer"
import { AppModal, AppModalFooter } from "../../../shared/ui/AppModal"
import { notifications } from '@mantine/notifications'
import { Check, CircleAlert, Receipt, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlBooleanParam,
  readUrlDateParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { useAuth } from '../../auth/useAuth'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { getIncompleteSales, updateIncompleteSale } from '../../clients/api/onlineShopClientsApi'
import { createWizardOperationId } from '../../sales-ukraine/components/new-sale-wizard/wizardMutationOperation'
import { IncompleteSaleItemsList } from '../../clients/components/IncompleteSaleItemsList'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import type { RetailCartItem } from '../../clients/onlineShopTypes'
import type { SaleOrderItem } from '../../clients/salesTypes'
import type {
  IncompleteSalesOnlineShopFilter,
  IncompleteSalesOnlineShopItem,
  IncompleteSalesOnlineShopStatus,
} from '../types'
import {
  displayValue,
  formatIncompleteSaleDate,
  getIncompleteSaleCreatedTime,
  getIncompleteSaleKey,
  getIncompleteSaleProductCount,
  getIncompleteSaleResponsibleName,
  getIncompleteSaleStatus,
  getIncompleteSaleStatusLabel,
  getRetailClientName,
  getRetailClientNetUid,
  getRetailClientPhone,
} from '../utils'
import './incomplete-sales-online-shop-page.css'
import '../../../shared/ui/console-table-page.css'

type FilterDraft = {
  from: string
  isAccepted: boolean
  number: string
  to: string
}

type PendingStatusAction = {
  operationId: string
  sale: IncompleteSalesOnlineShopItem
  status: 1 | 2
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function createDefaultFilterDraft(): FilterDraft {
  const today = toDateInputValue(new Date())

  return {
    from: today,
    isAccepted: false,
    number: '',
    to: today,
  }
}

function toIncompleteSalesFilter(draft: FilterDraft): IncompleteSalesOnlineShopFilter {
  const number = draft.number.trim()

  return {
    from: draft.from || undefined,
    isAccepted: draft.isAccepted,
    number: number.length > 6 ? number : undefined,
    to: draft.to || undefined,
  }
}

const INCOMPLETE_SALES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['created', 'client'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const STATUS_COLORS: Record<IncompleteSalesOnlineShopStatus, string> = {
  0: 'gray',
  1: 'yellow',
  2: 'green',
}

function useIncompleteSalesOnlineShopPageModel() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultDraft] = useState<FilterDraft>(createDefaultFilterDraft)
  const [urlInitialDraft] = useState<FilterDraft>(() => ({
    from: readUrlDateParam(initialSearchParams, 'from', defaultDraft.from),
    isAccepted: readUrlBooleanParam(initialSearchParams, 'accepted', false),
    number: initialSearchParams.get('q') || '',
    to: readUrlDateParam(initialSearchParams, 'to', defaultDraft.to),
  }))
  const { user } = useAuth()
  const { can } = usePermissions()
  const canOpenClientSales = can(PermissionKeys.OnlineShopClients.Page.View)
  const canAssignToSelf = can(PermissionKeys.IncompleteSalesOnlineShop.Sale.AssignToSelf)
  const canMarkCompleted = can(PermissionKeys.IncompleteSalesOnlineShop.Sale.MarkCompleted)
  const [sales, setSales] = useValueState<IncompleteSalesOnlineShopItem[]>([])
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(urlInitialDraft)
  const [activeFilters, setActiveFilters] = useValueState<IncompleteSalesOnlineShopFilter>(() =>
    toIncompleteSalesFilter(urlInitialDraft),
  )

  useUrlQuerySync({
    from: activeFilters.from && activeFilters.from !== defaultDraft.from ? activeFilters.from : null,
    to: activeFilters.to && activeFilters.to !== defaultDraft.to ? activeFilters.to : null,
    q: activeFilters.number || null,
    accepted: activeFilters.isAccepted ? '1' : null,
  })
  const [error, setError] = useValueState<string | null>(null)
  const [detailError, setDetailError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [selectedSale, setSelectedSale] = useValueState<IncompleteSalesOnlineShopItem | null>(null)
  const [pendingStatusAction, setPendingStatusAction] = useValueState<PendingStatusAction | null>(null)
  const [updatingId, setUpdatingId] = useValueState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadSales() {
      setLoading(true)
      setError(null)

      try {
        const nextSales = await getIncompleteSales(activeFilters)

        if (!cancelled) {
          setSales(nextSales as IncompleteSalesOnlineShopItem[])
        }
      } catch (loadError) {
        if (!cancelled) {
          setSales([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продажі'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSales()

    return () => {
      cancelled = true
    }
  }, [activeFilters, reloadKey, setError, setLoading, setSales, t])

  const openDetail = useCallback((sale: IncompleteSalesOnlineShopItem) => {
    setSelectedSale(sale)
    setDetailError(null)
  }, [setDetailError, setSelectedSale])

  const closeDetail = useCallback(() => {
    setSelectedSale(null)
    setDetailError(null)
  }, [setDetailError, setSelectedSale])

  const openClientSales = useCallback((sale: IncompleteSalesOnlineShopItem) => {
    if (!canOpenClientSales) {
      return
    }

    const netUid = getRetailClientNetUid(sale.RetailClient)

    if (netUid) {
      window.open(`/clients-online-shop/client/${netUid}`, '_blank', 'noopener,noreferrer')
    }
  }, [canOpenClientSales])

  const columns = useIncompleteSalesOnlineShopColumns({
    canAssignToSelf,
    canMarkCompleted,
    onOpenClientSales: canOpenClientSales ? openClientSales : undefined,
    onOpenDetail: openDetail,
    onStatusAction: (action) => {
      const isAllowed = action.status === 1 ? canAssignToSelf : canMarkCompleted

      if (isAllowed) {
        setPendingStatusAction({
          ...action,
          operationId: createWizardOperationId(),
        })
      }
    },
    updatingId,
    user,
  })

  const isConfirming = Boolean(
    pendingStatusAction && updatingId === getIncompleteSaleKey(pendingStatusAction.sale),
  )

  function applyFilters(nextDraft: FilterDraft) {
    setFilterDraft(nextDraft)

    const number = nextDraft.number.trim()

    if (number.length > 0 && number.length <= 6) {
      return
    }

    if (nextDraft.from && nextDraft.to && nextDraft.from > nextDraft.to) {
      return
    }

    setSelectedSale(null)
    setActiveFilters(toIncompleteSalesFilter(nextDraft))
  }

  function resetFilters() {
    closeDetail()
    setFilterDraft(defaultDraft)
    setActiveFilters(toIncompleteSalesFilter(defaultDraft))
    reload()
  }

  function reloadSales() {
    reload()
  }

  async function confirmStatusAction() {
    return runActionOnce('confirmStatusAction', async () => {
      if (!pendingStatusAction) {
        return
      }

      const { operationId, sale, status } = pendingStatusAction

      if ((status === 1 && !canAssignToSelf) || (status === 2 && !canMarkCompleted)) {
        setPendingStatusAction(null)
        return
      }

      let nextSale: IncompleteSalesOnlineShopItem

      if (status === 1) {
        if (!user || user.Id == null) {
          notifications.show({ color: 'red', message: t('Користувача не визначено') })
          setPendingStatusAction(null)
          return
        }

        nextSale = {
          ...sale,
          MisplacedSaleStatus: 1,
          User: user,
          UserId: user.Id,
        }
      } else {
        nextSale = {
          ...sale,
          MisplacedSaleStatus: 2,
        }
      }

      const rowKey = getIncompleteSaleKey(sale)

      setUpdatingId(rowKey)

      try {
        const updatedSales = (await updateIncompleteSale(nextSale, {
          operationId,
        })) as IncompleteSalesOnlineShopItem[]
        const updatedSale = findSaleByKey(updatedSales, rowKey) || nextSale

        if (updatedSales.length > 0) {
          setSales((currentSales) => replaceSaleByKey(currentSales, rowKey, updatedSale))
          setSelectedSale((currentSale) => syncSelectedSale(currentSale, updatedSales, rowKey, updatedSale))
        } else {
          setSales((currentSales) => replaceSaleByKey(currentSales, rowKey, nextSale))
          setSelectedSale((currentSale) =>
            currentSale && getIncompleteSaleKey(currentSale) === rowKey ? nextSale : currentSale,
          )
        }

        notifications.show({
          color: 'green',
          message: status === 1 ? t('Продаж закріплено') : t('Продаж виконано'),
        })
        setPendingStatusAction(null)
      } catch (updateError) {
        notifications.show({
          color: 'red',
          message: updateError instanceof Error ? updateError.message : t('Не вдалося оновити продаж'),
        })
      } finally {
        setUpdatingId(null)
      }
    })
  }

  return {
    columns,
    detailError,
    error,
    filterDraft,
    isConfirming,
    isLoading,
    pendingStatusAction,
    sales,
    selectedSale,
    closeDetail,
    confirmStatusAction,
    openClientSales: canOpenClientSales ? openClientSales : undefined,
    openDetail,
    reloadSales,
    resetFilters,
    applyFilters,
    setPendingStatusAction,
  }
}

export function IncompleteSalesOnlineShopPage() {
  const model = useIncompleteSalesOnlineShopPageModel()

  return <IncompleteSalesOnlineShopPageView model={model} />
}

function IncompleteSalesOnlineShopPageView({
  model,
}: {
  model: ReturnType<typeof useIncompleteSalesOnlineShopPageModel>
}) {
  const {
    columns,
    detailError,
    error,
    filterDraft,
    isConfirming,
    isLoading,
    pendingStatusAction,
    sales,
    selectedSale,
    closeDetail,
    confirmStatusAction,
    openClientSales,
    openDetail,
    reloadSales,
    resetFilters,
    applyFilters,
    setPendingStatusAction,
  } = model

  return (
    <Stack className="incomplete-sales-online-shop-page console-table-page" gap={8}>
      <IncompleteSalesTableCard
        columns={columns}
        error={error}
        filterDraft={filterDraft}
        isLoading={isLoading}
        sales={sales}
        onPeriodChange={(range) => applyFilters({ ...filterDraft, ...range })}
        onNumberChange={(number) => applyFilters({ ...filterDraft, number })}
        onOpenDetail={openDetail}
        onReload={reloadSales}
        onReset={resetFilters}
        onToggleAccepted={(isAccepted) => applyFilters({ ...filterDraft, isAccepted })}
      />

      <IncompleteSaleDetailDrawer
        detailError={detailError}
        sale={selectedSale}
        onClose={closeDetail}
        onOpenClientSales={openClientSales}
      />

      <IncompleteSaleStatusModal
        isConfirming={isConfirming}
        pendingStatusAction={pendingStatusAction}
        onClose={() => setPendingStatusAction(null)}
        onConfirm={confirmStatusAction}
      />
    </Stack>
  )
}

function IncompleteSalesTableCard({
  columns,
  error,
  filterDraft,
  isLoading,
  sales,
  onPeriodChange,
  onNumberChange,
  onOpenDetail,
  onReload,
  onReset,
  onToggleAccepted,
}: {
  columns: DataTableColumn<IncompleteSalesOnlineShopItem>[]
  error: string | null
  filterDraft: FilterDraft
  isLoading: boolean
  sales: IncompleteSalesOnlineShopItem[]
  onPeriodChange: (range: { from: string; to: string }) => void
  onNumberChange: (number: string) => void
  onOpenDetail: (sale: IncompleteSalesOnlineShopItem) => void
  onReload: () => void
  onReset: () => void
  onToggleAccepted: (isAccepted: boolean) => void
}) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  return (
    <div className="incomplete-sales-online-shop-shell console-table-shell">
      <div className="app-filter-bar incomplete-sales-online-shop-filter-bar">
        <ToolbarDateRangeFilter
          from={filterDraft.from}
          to={filterDraft.to}
          onChange={onPeriodChange}
        />
        <TextInput
          className="incomplete-sales-online-shop-search-input"
          label={t('Номер')}
          leftSection={<Search size={16} />}
          placeholder={t('Телефон')}
          value={filterDraft.number}
          onChange={(event) => onNumberChange(event.currentTarget.value)}
        />
        <Checkbox
          checked={filterDraft.isAccepted}
          className="incomplete-sales-online-shop-checkbox"
          label={t('Тільки мої продажі')}
          onChange={(event) => onToggleAccepted(event.currentTarget.checked)}
        />
        <div className="app-filter-actions incomplete-sales-online-shop-filter-actions">
          <Tooltip label={t('Скинути')}>
            <Button
              className="incomplete-sales-online-shop-secondary-action"
              variant="default"
              aria-label={t('Скинути')}
              leftSection={<RotateCcw size={17} />}
              onClick={onReset}
            >
              {t('Скинути')}
            </Button>
          </Tooltip>
          <Tooltip label={t('Оновити')}>
            <Button
              className="incomplete-sales-online-shop-secondary-action"
              variant="default"
              aria-label={t('Оновити')}
              leftSection={<RefreshCw size={18} />}
              onClick={onReload}
            >
              {t('Оновити')}
            </Button>
          </Tooltip>
        </div>
        <div
          ref={setTableToolbarSlot}
          className="app-filter-table-toolbar-slot incomplete-sales-online-shop-table-toolbar-slot"
        />
      </div>

      {error && (
        <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      <div className="incomplete-sales-online-shop-table console-table-body">
        <DataTable
          columns={columns}
          data={sales}
          defaultLayout={INCOMPLETE_SALES_TABLE_DEFAULT_LAYOUT}
          distributeAvailableWidth
          emptyText={t('Продажів не знайдено')}
          getRowId={(sale, index) => getIncompleteSaleKey(sale, index)}
          height="100%"
          isLoading={isLoading}
          layoutVersion="incomplete-sales-online-shop-table-3"
          loadingText={t('Завантаження продажів')}
          minWidth={1260}
          showLayoutControls
          tableId="incomplete-sales-online-shop"
          toolbarPortalTarget={tableToolbarSlot}
          onRowClick={onOpenDetail}
        />
      </div>
    </div>
  )
}

function IncompleteSaleDetailDrawer({
  detailError,
  sale,
  onClose,
  onOpenClientSales,
}: {
  detailError: string | null
  sale: IncompleteSalesOnlineShopItem | null
  onClose: () => void
  onOpenClientSales?: (sale: IncompleteSalesOnlineShopItem) => void
}) {
  const { t } = useI18n()

  return (
    <AppDrawer className="app-compact-form" opened={Boolean(sale)} position="right" size="min(760px, 100vw)" title={t('Деталі продажу')} onClose={onClose}>
      {sale && (
        <IncompleteSaleDetail
          error={detailError}
          isLoading={false}
          sale={sale}
          onOpenClientSales={onOpenClientSales}
        />
      )}
    </AppDrawer>
  )
}

function IncompleteSaleStatusModal({
  isConfirming,
  pendingStatusAction,
  onClose,
  onConfirm,
}: {
  isConfirming: boolean
  pendingStatusAction: PendingStatusAction | null
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal
      centered
      closeOnClickOutside={!isConfirming}
      closeOnEscape={!isConfirming}
      opened={Boolean(pendingStatusAction)}
      title={pendingStatusAction?.status === 1 ? t('Закріпити продаж') : t('Позначити виконаним')}
      onClose={() => {
        if (!isConfirming) {
          onClose()
        }
      }}
    >
      <Stack className="app-compact-form" gap="md">
        <Text size="sm">
          {pendingStatusAction?.status === 1
            ? t('Закріпити цей продаж за поточним користувачем?')
            : t('Позначити цей продаж виконаним?')}
        </Text>
        <AppModalFooter>
          <Button variant="default" color="gray" disabled={isConfirming} onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button color="orange" leftSection={<Check size={16} />} loading={isConfirming} onClick={onConfirm}>
            {t('Підтвердити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function useIncompleteSalesOnlineShopColumns({
  canAssignToSelf,
  canMarkCompleted,
  onOpenClientSales,
  onOpenDetail,
  onStatusAction,
  updatingId,
  user,
}: {
  canAssignToSelf: boolean
  canMarkCompleted: boolean
  onOpenClientSales?: (sale: IncompleteSalesOnlineShopItem) => void
  onOpenDetail: (sale: IncompleteSalesOnlineShopItem) => void
  onStatusAction: (action: Omit<PendingStatusAction, 'operationId'>) => void
  updatingId: string | null
  user: ReturnType<typeof useAuth>['user']
}) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<IncompleteSalesOnlineShopItem>[]>(
    () => [
      {
        id: 'created',
        header: 'Дата',
        width: 160,
        minWidth: 140,
        accessor: getIncompleteSaleCreatedTime,
        cell: (sale) => <Text fw={600}>{formatIncompleteSaleDate(sale)}</Text>,
      },
      {
        id: 'client',
        header: 'Клієнт',
        width: 300,
        minWidth: 240,
        accessor: (sale) => getRetailClientName(sale.RetailClient),
        cell: (sale) => (
          <>
            <Text fw={600}>{displayValue(getRetailClientName(sale.RetailClient))}</Text>
            <Text size="xs" c="dimmed">
              {displayValue(getRetailClientPhone(sale.RetailClient))}
            </Text>
          </>
        ),
      },
      {
        id: 'status',
        header: 'Статус',
        width: 130,
        minWidth: 120,
        accessor: (sale) => getIncompleteSaleStatus(sale) ?? -1,
        cell: (sale) => {
          const status = getIncompleteSaleStatus(sale)

          return (
            <Badge color={status === null ? 'gray' : STATUS_COLORS[status]} variant="light">
              {getIncompleteSaleStatusLabel(sale)}
            </Badge>
          )
        },
      },
      {
        id: 'products',
        header: 'Товари',
        width: 100,
        minWidth: 88,
        align: 'right',
        accessor: getIncompleteSaleProductCount,
        cell: (sale) => displayValue(getIncompleteSaleProductCount(sale)),
      },
      {
        id: 'responsible',
        header: 'Відповідальний',
        width: 190,
        minWidth: 160,
        accessor: getIncompleteSaleResponsibleName,
        cell: (sale) => displayValue(getIncompleteSaleResponsibleName(sale)),
      },
      {
        id: 'actions',
        header: '',
        width: 164,
        minWidth: 164,
        maxWidth: 164,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (sale) => {
          const rowKey = getIncompleteSaleKey(sale)
          const status = getIncompleteSaleStatus(sale)
          const hasResponsible = Boolean(getIncompleteSaleResponsibleName(sale) || sale.UserId)
          const isUpdating = updatingId === rowKey
          const hasClientSales = Boolean(sale.WithSales && getRetailClientNetUid(sale.RetailClient))

          return (
            <Box onClick={(event) => event.stopPropagation()}>
              <Group gap={4} justify="center" wrap="nowrap">
                <TableRowAction action="details" label={t('Деталі')} onClick={() => onOpenDetail(sale)} />

                {hasClientSales && onOpenClientSales && (
                  <TableRowAction
                    action="receipt"
                    label={t('Продажі клієнта')}
                    tone="brand"
                    onClick={() => onOpenClientSales(sale)}
                  />
                )}

                {canAssignToSelf && !hasResponsible && status !== 2 && (
                  <TableRowAction
                    action="assign"
                    disabled={!user || isUpdating}
                    hint={user ? undefined : t('Користувача не визначено')}
                    label={t('Закріпити за собою')}
                    onClick={() => onStatusAction({ sale, status: 1 })}
                  />
                )}

                {canMarkCompleted && hasResponsible && status !== 2 && (
                  <TableRowAction
                    action="complete"
                    disabled={isUpdating}
                    label={t('Позначити виконаним')}
                    onClick={() => onStatusAction({ sale, status: 2 })}
                  />
                )}
              </Group>
            </Box>
          )
        },
      },
    ],
    [canAssignToSelf, canMarkCompleted, onOpenClientSales, onOpenDetail, onStatusAction, t, updatingId, user],
  )
}

type IncompleteSaleDetailProps = {
  error: string | null
  isLoading: boolean
  sale: IncompleteSalesOnlineShopItem
  onOpenClientSales?: (sale: IncompleteSalesOnlineShopItem) => void
}

function IncompleteSaleDetail({ error, isLoading, sale, onOpenClientSales }: IncompleteSaleDetailProps) {
  const { t } = useI18n()
  const status = getIncompleteSaleStatus(sale)
  const responsibleName = getIncompleteSaleResponsibleName(sale)
  const hasClientSales = Boolean(sale.WithSales && getRetailClientNetUid(sale.RetailClient))

  return (
    <Stack className="app-compact-form" gap={8}>
      {isLoading && (
        <Group justify="center" py="sm">
          <Loader color="orange" size="sm" />
          <Text size="sm" c="dimmed">
            {t('Завантаження деталей')}
          </Text>
        </Group>
      )}

      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      <Card className="app-section-card" withBorder radius="md" padding={12}>
        <Stack gap="xs">
          <Group justify="space-between" align="flex-start">
            <Box>
              <Text fw={700}>{displayValue(getRetailClientName(sale.RetailClient))}</Text>
              <Text size="sm" c="dimmed">
                {displayValue(getRetailClientPhone(sale.RetailClient))}
              </Text>
            </Box>
            <Badge color={status === null ? 'gray' : STATUS_COLORS[status]} variant="light">
              {getIncompleteSaleStatusLabel(sale)}
            </Badge>
          </Group>

          <div className="app-detail-grid">
            <div className="app-detail-field is-mono">
              <span>{t('Дата')}</span>
              <strong>{formatIncompleteSaleDate(sale)}</strong>
            </div>
            <div className="app-detail-field is-mono">
              <span>{t('Товари')}</span>
              <strong>{getIncompleteSaleProductCount(sale)}</strong>
            </div>
            <div className="app-detail-field">
              <span>{t('Відповідальний')}</span>
              <TableChip tone="warning" value={responsibleName} />
            </div>
          </div>

          {hasClientSales && onOpenClientSales && (
            <Button
              mt="xs"
              variant="outline"
              leftSection={<Receipt size={16} />}
              onClick={() => onOpenClientSales(sale)}
            >
              {t('Продажі клієнта')}
            </Button>
          )}
        </Stack>
      </Card>

      <IncompleteSaleItemsList
        emptyText={t('Товарів не знайдено')}
        items={(sale.OrderItems || []).reduce<SaleOrderItem[]>((items, item) => {
          if (item.Product) {
            items.push(toSaleOrderItem(item))
          }

          return items
        }, [])}
      />
    </Stack>
  )
}

function toSaleOrderItem(item: RetailCartItem): SaleOrderItem {
  const product = item.Product

  return {
    Id: item.Id,
    NetUid: item.NetUid,
    Created: item.Created as SaleOrderItem['Created'],
    Product: product
      ? {
          Id: product.Id,
          NetUid: product.NetUid,
          Name: product.Name,
          VendorCode: product.VendorCode,
          MainOriginalNumber: product.MainOriginalNumber,
        }
      : undefined,
    Qty: toNumber(item.Qty),
    TotalAmount: toNumber(item.TotalAmount),
    TotalAmountLocal: toNumber(item.TotalAmountLocal),
    TotalWeight: toNumber(item.TotalWeight),
  }
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }

  if (typeof value === 'string') {
    const parsed = Number(value)

    return Number.isFinite(parsed) ? parsed : undefined
  }

  return undefined
}

function findSaleByKey(sales: IncompleteSalesOnlineShopItem[], rowKey: string) {
  return sales.find((sale, index) => getIncompleteSaleKey(sale, index) === rowKey)
}

function replaceSaleByKey(
  sales: IncompleteSalesOnlineShopItem[],
  rowKey: string,
  nextSale: IncompleteSalesOnlineShopItem,
) {
  return sales.map((sale, index) => (getIncompleteSaleKey(sale, index) === rowKey ? nextSale : sale))
}

function syncSelectedSale(
  currentSale: IncompleteSalesOnlineShopItem | null,
  updatedSales: IncompleteSalesOnlineShopItem[],
  rowKey: string,
  nextSale: IncompleteSalesOnlineShopItem,
): IncompleteSalesOnlineShopItem | null {
  if (!currentSale) {
    return currentSale
  }

  const currentKey = getIncompleteSaleKey(currentSale)

  if (currentKey !== rowKey) {
    return updatedSales.find((sale, index) => getIncompleteSaleKey(sale, index) === currentKey) || currentSale
  }

  return updatedSales.find((sale, index) => getIncompleteSaleKey(sale, index) === rowKey) || nextSale
}
