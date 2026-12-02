import { Alert, Badge, Box, Button, Group, Select, Stack, Text } from '@mantine/core'
import { CircleAlert, List, ListFilter, Plus, RotateCcw, SquarePen } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useUrlTabState } from '../../../shared/routing/useUrlTabState'
import {
  TransporterIcon,
  TransporterNameWithIcon,
} from '../../../shared/transporter-icons/TransporterIcon'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import {
  getAllShipmentLists,
  getShipmentTransportersByType,
  getShipmentTransporterTypes,
} from '../api/shipmentsApi'
import type {
  ShipmentList,
  ShipmentTransporter,
  ShipmentTransporterType,
} from '../shipmentTypes'
import { displayValue, formatDateTime, getDateShiftedByDays } from './dateHelpers'
import {
  ALL_SHIPMENTS_PAGE_SIZE_OPTIONS,
  ALL_SHIPMENTS_TABLE_DEFAULT_LAYOUT,
  ALL_TRANSPORTERS_VALUE,
  DEFAULT_ALL_SHIPMENTS_LIMIT,
  DEFAULT_SHIPMENT_LOOKBACK_DAYS,
  type FilterDraft,
  getFilterError,
  getShipmentListRowId,
  getShipmentListTransporterName,
  hasCarrierUpdateMarker,
  hasEditingMarker,
  SHIPMENTS_TAB_ALL,
  SHIPMENTS_TAB_AUTO,
  sumQtyPlaces,
  toTransporterOptions,
  type WarehouseShipmentPermissions,
} from './shipmentsHelpers'

const LazyAutoShipmentsPanel = lazy(() => import('./AutoShipmentsPanel'))
const LazyShipmentEditOverlays = lazy(() => import('./ShipmentEditOverlays'))

type ShipmentsTabProps = {
  createRequest?: number
  permissions: WarehouseShipmentPermissions
}

const SHIPMENTS_TABS_VIEW = [SHIPMENTS_TAB_ALL] as const
const SHIPMENTS_TABS_CREATE = [SHIPMENTS_TAB_ALL, SHIPMENTS_TAB_AUTO] as const

export function ShipmentsTab({ createRequest = 0, permissions }: ShipmentsTabProps) {
  const { t } = useI18n()
  const validTabs = permissions.canCreate ? SHIPMENTS_TABS_CREATE : SHIPMENTS_TABS_VIEW
  const [lastActiveTab, setLastActiveTab] = useState<string>(() =>
    createRequest > 0 && permissions.canCreate ? SHIPMENTS_TAB_AUTO : SHIPMENTS_TAB_ALL,
  )
  const defaultTab = validTabs.find((tab) => tab === lastActiveTab) ?? SHIPMENTS_TAB_ALL
  const [activeTab, setActiveTab] = useUrlTabState({
    param: 'subtab',
    validValues: validTabs,
    defaultValue: defaultTab,
  })

  if (activeTab !== lastActiveTab) {
    setLastActiveTab(activeTab)
  }
  const prevCreateRequestRef = useRef(createRequest)

  useEffect(() => {
    if (createRequest > prevCreateRequestRef.current && permissions.canCreate) {
      setActiveTab(SHIPMENTS_TAB_AUTO)
    }
    prevCreateRequestRef.current = createRequest
  }, [createRequest, permissions.canCreate, setActiveTab])

  return (
    <Stack className="warehouse-ukraine-tab" gap={0}>
      <div className="pill-tabs app-screen-tabs">
        <button
          type="button"
          className={`pill-tab app-screen-tab${activeTab === SHIPMENTS_TAB_ALL ? ' is-active' : ''}`}
          aria-pressed={activeTab === SHIPMENTS_TAB_ALL}
          onClick={() => setActiveTab(SHIPMENTS_TAB_ALL)}
        >
          <List size={16} strokeWidth={1.8} aria-hidden="true" />
          {t('Усі')}
        </button>
        {permissions.canCreate && (
          <button
            type="button"
            className={`pill-tab app-screen-tab${activeTab === SHIPMENTS_TAB_AUTO ? ' is-active' : ''}`}
            aria-pressed={activeTab === SHIPMENTS_TAB_AUTO}
            onClick={() => setActiveTab(SHIPMENTS_TAB_AUTO)}
          >
            <ListFilter size={16} strokeWidth={1.8} aria-hidden="true" />
            {t('Підбір')}
          </button>
        )}
      </div>

      <Box className="warehouse-ukraine-subtab-panel">
        {activeTab === SHIPMENTS_TAB_AUTO && permissions.canCreate ? (
          <Suspense fallback={null}>
            <LazyAutoShipmentsPanel
              permissions={permissions}
              onCarriedOut={() => setActiveTab(SHIPMENTS_TAB_ALL)}
            />
          </Suspense>
        ) : (
          <AllShipmentsPanel
            permissions={permissions}
            onCreate={() => setActiveTab(SHIPMENTS_TAB_AUTO)}
          />
        )}
      </Box>
    </Stack>
  )
}

type AllShipmentsPanelProps = {
  onCreate: () => void
  permissions: WarehouseShipmentPermissions
}

function AllShipmentsPanel({ onCreate, permissions }: AllShipmentsPanelProps) {
  const { t } = useI18n()
  const initialFilters = useMemo<FilterDraft>(
    () => ({
      from: getDateShiftedByDays(-DEFAULT_SHIPMENT_LOOKBACK_DAYS),
      to: getDateShiftedByDays(0),
    }),
    [],
  )
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(initialFilters)
  const [transporterTypes, setTransporterTypes] = useValueState<ShipmentTransporterType[]>([])
  const [selectedTypeNetId, setSelectedTypeNetId] = useValueState<string | null>(null)
  const [transporters, setTransporters] = useValueState<ShipmentTransporter[]>([])
  const [selectedTransporterNetId, setSelectedTransporterNetId] =
    useValueState<string>(ALL_TRANSPORTERS_VALUE)
  const [shipmentLists, setShipmentLists] = useValueState<ShipmentList[]>([])
  const [page, setPage] = useValueState(1)
  const [pageSize, setPageSize] = useValueState(DEFAULT_ALL_SHIPMENTS_LIMIT)
  const [selectedShipment, setSelectedShipment] = useValueState<ShipmentList | null>(null)
  const [selectedSessionKey, setSelectedSessionKey] = useState(0)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const filterError = getFilterError(filterDraft.from, filterDraft.to)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const listColumns = useAllShipmentColumns()

  useEffect(() => {
    let cancelled = false

    async function loadTypes() {
      try {
        const types = await getShipmentTransporterTypes()

        if (cancelled) {
          return
        }

        setTransporterTypes(types)
        setSelectedTypeNetId(types[0]?.NetUid || null)
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      }
    }

    void loadTypes()

    return () => {
      cancelled = true
    }
  }, [setError, setSelectedTypeNetId, setTransporterTypes, t])

  useEffect(() => {
    if (!selectedTypeNetId) {
      setTransporters([])

      return
    }

    let cancelled = false

    async function loadTransporters(typeNetId: string) {
      try {
        const result = await getShipmentTransportersByType(typeNetId)

        if (cancelled) {
          return
        }

        setTransporters(result)
        setSelectedTransporterNetId(ALL_TRANSPORTERS_VALUE)
      } catch (loadError) {
        if (!cancelled) {
          setTransporters([])
          setSelectedTransporterNetId(ALL_TRANSPORTERS_VALUE)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      }
    }

    void loadTransporters(selectedTypeNetId)

    return () => {
      cancelled = true
    }
  }, [selectedTypeNetId, setError, setSelectedTransporterNetId, setTransporters, t])

  useEffect(() => {
    if (filterError) {
      setShipmentLists([])

      return
    }

    let cancelled = false
    const transporterNetId =
      selectedTransporterNetId === ALL_TRANSPORTERS_VALUE ? undefined : selectedTransporterNetId

    async function loadShipmentLists() {
      setLoading(true)
      setError(null)

      try {
        const result = await getAllShipmentLists({
          transporterNetId,
          from: filterDraft.from,
          to: filterDraft.to,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        })

        if (!cancelled) {
          setShipmentLists(result)
        }
      } catch (loadError) {
        if (!cancelled) {
          setShipmentLists([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadShipmentLists()

    return () => {
      cancelled = true
    }
  }, [
    filterDraft.from,
    filterDraft.to,
    filterError,
    page,
    pageSize,
    reloadKey,
    selectedTransporterNetId,
    setError,
    setLoading,
    setShipmentLists,
    t,
  ])

  const typeOptions = useMemo(() => toTransporterOptions(transporterTypes), [transporterTypes])
  const transporterOptions = useMemo(
    () => [{ value: ALL_TRANSPORTERS_VALUE, label: t('Усі') }, ...toTransporterOptions(transporters)],
    [t, transporters],
  )
  const canMoveForward = shipmentLists.length === pageSize

  function refreshList() {
    reload()
  }

  function resetListFilters() {
    setPage(1)
    setFilterDraft(initialFilters)
    setSelectedTransporterNetId(ALL_TRANSPORTERS_VALUE)
  }

  function updateListFilter(nextFilter: FilterDraft) {
    setPage(1)
    setFilterDraft(nextFilter)
  }

  function changeTransporterType(value: string | null) {
    setPage(1)
    setSelectedTypeNetId(value)
  }

  function changeTransporter(value: string | null) {
    setPage(1)
    setSelectedTransporterNetId(value || ALL_TRANSPORTERS_VALUE)
  }

  function changePageSize(nextPageSize: number) {
    setPage(1)
    setPageSize(nextPageSize || DEFAULT_ALL_SHIPMENTS_LIMIT)
  }

  function openShipment(shipmentList: ShipmentList) {
    setSelectedSessionKey((value) => value + 1)
    setSelectedShipment(shipmentList)
  }

  return (
    <Stack className="warehouse-ukraine-tab" gap={8}>
      <div className="warehouse-ukraine-tab-content">
        <div className="app-filter-bar warehouse-ukraine-filter-bar is-all-shipments">
          <ToolbarDateRangeFilter
            from={filterDraft.from}
            to={filterDraft.to}
            onChange={({ from, to }) => updateListFilter({ ...filterDraft, from, to })}
          />
          <Select
            classNames={{ dropdown: 'warehouse-ukraine-toolbar-dropdown' }}
            className="warehouse-ukraine-filter-input"
            data={typeOptions}
            label={t('Тип перевізника')}
            placeholder={t('Тип перевізника')}
            value={selectedTypeNetId}
            onChange={changeTransporterType}
          />
          <Select
            classNames={{ dropdown: 'warehouse-ukraine-toolbar-dropdown' }}
            className="warehouse-ukraine-filter-input"
            data={transporterOptions}
            label={t('Перевізник')}
            placeholder={t('Перевізник')}
            value={selectedTransporterNetId}
            w={240}
            onChange={changeTransporter}
          />
          <div className="app-filter-actions warehouse-ukraine-filter-actions">
            <Button
              className="warehouse-toolbar-icon-action"
              aria-label={t('Скинути')}
              title={t('Скинути')}
              variant="default"
              size="sm"
              leftSection={<RotateCcw size={16} />}
              onClick={resetListFilters}
            >
              {t('Скинути')}
            </Button>
            <Paginator
              hasNext={canMoveForward}
              isLoading={isLoading}
              page={page}
              pageSize={pageSize}
              pageSizeOptions={ALL_SHIPMENTS_PAGE_SIZE_OPTIONS}
              onPageChange={setPage}
              onPageSizeChange={changePageSize}
              onRefresh={refreshList}
            />
          </div>
          <div
            ref={setTableToolbarSlot}
            className="app-filter-table-toolbar-slot warehouse-ukraine-table-toolbar-slot"
          />
          <div className="app-filter-control-group warehouse-ukraine-command-actions">
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={!permissions.canCreate}
              size="sm"
              leftSection={<Plus size={18} />}
              onClick={onCreate}
            >
              {t('Створити')}
            </Button>
          </div>
        </div>

        {(error || filterError) && (
          <Alert
            className="console-table-alert"
            color={filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {filterError || error}
          </Alert>
        )}

        <div className="warehouse-ukraine-table console-table-body">
          <DataTable
            columns={listColumns}
            data={shipmentLists}
            defaultLayout={ALL_SHIPMENTS_TABLE_DEFAULT_LAYOUT}
            distributeAvailableWidth
            emptyText={`${t('Відвантажень не знайдено')}. ${t('Дані можуть бути поза вибраним періодом. Розширте дати у фільтрі.')}`}
            getRowId={getShipmentListRowId}
            height="100%"
            isLoading={isLoading}
            layoutVersion="warehouse-ukraine-all-shipments-2"
            minWidth={1100}
            showLayoutControls
            tableId="warehouse-ukraine-all-shipments"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={openShipment}
          />
        </div>
      </div>

      {selectedShipment ? (
        <Suspense fallback={null}>
          <LazyShipmentEditOverlays
            key={`${selectedShipment.NetUid || selectedShipment.Id || 'shipment'}-${selectedSessionKey}`}
            filterWindow={filterDraft}
            permissions={permissions}
            shipment={selectedShipment}
            onClose={() => setSelectedShipment(null)}
            onSaved={refreshList}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}

function useAllShipmentColumns(): DataTableColumn<ShipmentList>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ShipmentList>[]>(
    () => [
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        width: 160,
        minWidth: 140,
        accessor: (item) => item.FromDate,
        cell: (item) => formatDateTime(item.FromDate),
      },
      {
        id: 'editing',
        header: '',
        width: 70,
        minWidth: 60,
        align: 'center',
        accessor: (item) => hasEditingMarker(item),
        cell: (item) =>
          hasEditingMarker(item) ? (
            <Badge className="app-role-pill is-yellow" size="sm" variant="light">
              {t('Змінено')}
            </Badge>
          ) : (
            ''
          ),
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 150,
        minWidth: 120,
        accessor: (item) => item.Number,
        cell: (item) => (
          <TableChip
            tone="document"
            value={displayValue(item.Number).toLocaleUpperCase('uk-UA')}
          />
        ),
      },
      {
        id: 'qtyPlaces',
        header: t('К-сть місць'),
        width: 130,
        minWidth: 100,
        align: 'right',
        accessor: (item) => sumQtyPlaces(item.ShipmentListItems),
        cell: (item) => <Text ta="right">{displayValue(sumQtyPlaces(item.ShipmentListItems))}</Text>,
      },
      {
        id: 'transporter',
        header: t('Перевізник'),
        minWidth: 180,
        accessor: getShipmentListTransporterName,
        cell: (item) => {
          const transporterName = displayValue(getShipmentListTransporterName(item))
          // Icon from the shipment-list transporter (WarehouseUkraineTransporter carries CssClass/ImageUrl);
          // the leaner Sale.Transporter projection has no logo fields, so it is not used as an icon source.
          const transporterImageUrl = item.Transporter?.ImageUrl
          const transporterCssClass = item.Transporter?.CssClass

          if (!hasCarrierUpdateMarker(item)) {
            return (
              <TransporterNameWithIcon
                cssClass={transporterCssClass}
                imageUrl={transporterImageUrl}
                name={transporterName}
                size={18}
              />
            )
          }

          return (
            <Group gap={8} wrap="nowrap">
              <SquarePen size={14} />
              <TransporterIcon
                cssClass={transporterCssClass}
                imageUrl={transporterImageUrl}
                name={transporterName}
                size={18}
              />
              <Text size="sm" truncate>
                {transporterName}
              </Text>
            </Group>
          )
        },
      },
      {
        id: 'comment',
        header: t('Коментар'),
        minWidth: 240,
        accessor: (item) => item.Comment,
        cell: (item) => displayValue(item.Comment),
      },
      {
        id: 'status',
        header: t('Статус'),
        width: 150,
        minWidth: 120,
        accessor: (item) => item.IsSent,
        cell: (item) => (
          <Badge className={`app-role-pill ${item.IsSent ? 'is-green' : 'is-gray'}`} variant="light">
            {item.IsSent ? t('Проведено') : t('Не проведено')}
          </Badge>
        ),
      },
    ],
    [t],
  )
}
