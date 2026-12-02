import { TableChip } from '../../../shared/ui/TableChip'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import {
  Alert,
  Button,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useMutatedListRefresh } from '../../../shared/router/useMutatedListRefresh'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import { getCompanyCars, searchCompanyCars } from '../api/companyCarsApi'
import {
  COMPANY_CAR_CREATE_PERMISSION,
  COMPANY_CAR_EDIT_PERMISSION,
  COMPANY_CAR_ROAD_LIST_OPEN_PERMISSION,
} from '../permissions'
import type { CompanyCar } from '../types'
import '../../../shared/ui/console-table-page.css'
import './company-cars-page.css'

const COMPANY_CARS_PATH = '/accounting/company-cars'
const SEARCH_DEBOUNCE_MS = 350

const TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['carBrand'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

type CompanyCarsPageState = {
  companyCars: CompanyCar[]
  error: string | null
  isLoading: boolean
}

type CompanyCarsPageAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; companyCars: CompanyCar[] }
  | { type: 'start-loading' }

const initialCompanyCarsPageState: CompanyCarsPageState = {
  companyCars: [],
  error: null,
  isLoading: true,
}

export function CompanyCarsPage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.Warehouses.CompanyCars.Page.View} fallback={<CompanyCarsPermissionDenied />}>
      <CompanyCarsPageContent />
    </PermissionGate>
  )
}

function CompanyCarsPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати автомобілі компанії.')}
    </Alert>
  )
}

function CompanyCarsPageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const initialUrlParams = useMemo(() => readInitialUrlSearchParams(location), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [pageState, dispatchPageState] = useReducer(companyCarsPageReducer, initialCompanyCarsPageState)
  const { companyCars, error, isLoading } = pageState
  const [searchValue, setSearchValue] = useValueState(() => initialUrlParams.get('q') ?? '')
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [debouncedSearchValue] = useDebouncedValue(searchValue, SEARCH_DEBOUNCE_MS)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  useMutatedListRefresh(reload)
  const normalizedSearchValue = debouncedSearchValue.trim()

  useUrlQuerySync({
    q: normalizedSearchValue || null,
  })
  const isSearchSettling = searchValue.trim() !== normalizedSearchValue
  const isTableBusy = isLoading || isSearchSettling
  const canEditCompanyCars = hasPermission(COMPANY_CAR_EDIT_PERMISSION)
  const canOpenRoadLists = hasPermission(COMPANY_CAR_ROAD_LIST_OPEN_PERMISSION)

  const openCreateForm = useCallback(() => {
    if (!hasPermission(COMPANY_CAR_CREATE_PERMISSION)) {
      return
    }

    navigate(`${COMPANY_CARS_PATH}/new`, {
      state: {
        backgroundLocation: location,
        returnPath: `${location.pathname}${location.search}`,
      },
    })
  }, [hasPermission, location, navigate])

  const openEditor = useCallback(
    (companyCar: CompanyCar) => {
      if (!hasPermission(COMPANY_CAR_EDIT_PERMISSION) || !companyCar.NetUid) {
        return
      }

      navigate(`${COMPANY_CARS_PATH}/edit/${companyCar.NetUid}`, {
        state: {
          backgroundLocation: location,
          returnPath: `${location.pathname}${location.search}`,
        },
      })
    },
    [hasPermission, location, navigate],
  )

  const openRoadLists = useCallback(
    (companyCar: CompanyCar) => {
      if (!hasPermission(COMPANY_CAR_ROAD_LIST_OPEN_PERMISSION) || !companyCar.NetUid) {
        return
      }

      navigate(`${COMPANY_CARS_PATH}/${companyCar.NetUid}/road-lists`, {
        state: {
          returnPath: `${location.pathname}${location.search}`,
        },
      })
    },
    [hasPermission, location, navigate],
  )

  const columns = useCompanyCarColumns({
    canEdit: canEditCompanyCars,
    canOpenRoadLists,
    onEdit: openEditor,
    onRoadLists: openRoadLists,
  })

  useEffect(() => {
    const controller = new AbortController()

    async function loadCompanyCars() {
      dispatchPageState({ type: 'start-loading' })

      try {
        const nextCompanyCars = normalizedSearchValue
          ? await searchCompanyCars(normalizedSearchValue)
          : await getCompanyCars()

        if (!controller.signal.aborted) {
          dispatchPageState({ companyCars: nextCompanyCars, type: 'loaded' })
        }
      } catch (loadError) {
        if (!controller.signal.aborted && !isAbortError(loadError)) {
          dispatchPageState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити автомобілі компанії'),
            type: 'failed',
          })
        }
      }
    }

    void loadCompanyCars()

    return () => controller.abort()
  }, [normalizedSearchValue, reloadKey, t])

  return (
    <Stack className="company-cars-page console-table-page" gap={8}>
      <div className="company-cars-card console-table-shell">
        <div className="app-filter-bar company-cars-filter-bar">
          <TextInput
            className="company-cars-search-input"
            size="sm"
            leftSection={<Search size={16} />}
            aria-label={t('Пошук')}
            placeholder={t('Місце вводу для пошуку')}
            value={searchValue}
            onChange={(event) => setSearchValue(event.currentTarget.value)}
          />
          <div className="app-filter-actions company-cars-filter-actions">
            <Tooltip label={t('Скинути')}>
              <Button
                aria-label={t('Скинути')}
                color="gray"
                variant="default"
                onClick={() => setSearchValue('')}

                className="company-cars-toolbar-action"
                title={t('Скинути')}
                leftSection={<RotateCcw size={17} />}
              >
                {t('Скинути')}
              </Button>
            </Tooltip>
            <Tooltip label={t('Оновити')}>
              <Button
                aria-label={t('Оновити')}
                color="gray"
                loading={isLoading}
                variant="default"
                onClick={reload}

                className="company-cars-toolbar-action"
                title={t('Оновити')}
                leftSection={<RefreshCw size={18} />}
              >
                {t('Оновити')}
              </Button>
            </Tooltip>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          <div className="company-cars-create-actions">
            <PermissionGate permissionKey={COMPANY_CAR_CREATE_PERMISSION}>
              <Button
                color={CREATE_ACTION_COLOR}
                size="sm"
                leftSection={<Plus size={16} />}
                onClick={openCreateForm}
              >
                {t('Завести нову машину компанії')}
              </Button>
            </PermissionGate>
          </div>
        </div>

        {error && (
          <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <div className="company-cars-page__table console-table-body">
          <DataTable
            columns={columns}
            data={companyCars}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            emptyText={t('Автомобілів не знайдено')}
            getRowId={(companyCar, index) => String(companyCar.NetUid || companyCar.Id || index)}
            height="100%"
            isLoading={isTableBusy}
            layoutVersion="company-cars-2"
            minWidth={1180}
            showLayoutControls
            tableId="company-cars"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={canEditCompanyCars ? openEditor : undefined}
          />
        </div>
      </div>
    </Stack>
  )
}

function companyCarsPageReducer(state: CompanyCarsPageState, action: CompanyCarsPageAction): CompanyCarsPageState {
  switch (action.type) {
    case 'failed':
      return {
        companyCars: [],
        error: action.error,
        isLoading: false,
      }
    case 'loaded':
      return {
        companyCars: action.companyCars,
        error: null,
        isLoading: false,
      }
    case 'start-loading':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    default:
      return state
  }
}

function useCompanyCarColumns({
  canEdit,
  canOpenRoadLists,
  onEdit,
  onRoadLists,
}: {
  canEdit: boolean
  canOpenRoadLists: boolean
  onEdit: (companyCar: CompanyCar) => void
  onRoadLists: (companyCar: CompanyCar) => void
}): DataTableColumn<CompanyCar>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<CompanyCar>[]>(
    () => [
      {
        id: 'carBrand',
        header: t('Марка автомобіля'),
        minWidth: 180,
        accessor: (companyCar) => companyCar.CarBrand,
        cell: (companyCar) => <CompanyCarTextCell strong value={companyCar.CarBrand} />,
      },
      {
        id: 'licensePlate',
        header: t('№ Авто'),
        width: 150,
        minWidth: 120,
        accessor: (companyCar) => companyCar.LicensePlate,
        cell: (companyCar) => <CompanyCarTextCell value={companyCar.LicensePlate} />,
      },
      {
        id: 'fuelAmount',
        header: t('Кількість пального'),
        width: 180,
        minWidth: 140,
        align: 'right',
        accessor: (companyCar) => companyCar.FuelAmount,
        cell: (companyCar) => formatNumber(companyCar.FuelAmount),
      },
      {
        id: 'tankCapacity',
        header: t('Вмістимість баку'),
        width: 170,
        minWidth: 130,
        align: 'right',
        accessor: (companyCar) => companyCar.TankCapacity,
        cell: (companyCar) => formatNumber(companyCar.TankCapacity),
      },
      {
        id: 'inCityConsumption',
        header: t('Розхід по місту на 100 км'),
        width: 200,
        minWidth: 150,
        align: 'right',
        accessor: (companyCar) => companyCar.InCityConsumption,
        cell: (companyCar) => formatNumber(companyCar.InCityConsumption),
      },
      {
        id: 'outsideCityConsumption',
        header: t('Розхід по трасі на 100 км'),
        width: 220,
        minWidth: 160,
        align: 'right',
        accessor: (companyCar) => companyCar.OutsideCityConsumption,
        cell: (companyCar) => formatNumber(companyCar.OutsideCityConsumption),
      },
      {
        id: 'mixedModeConsumption',
        header: t('Змішаний розхід'),
        width: 170,
        minWidth: 130,
        align: 'right',
        accessor: (companyCar) => companyCar.MixedModeConsumption,
        cell: (companyCar) => formatNumber(companyCar.MixedModeConsumption),
      },
      {
        id: 'mileage',
        header: t('Показники одометра'),
        width: 170,
        minWidth: 130,
        align: 'right',
        accessor: (companyCar) => companyCar.Mileage,
        cell: (companyCar) => formatNumber(companyCar.Mileage),
      },
      {
        id: 'organization',
        header: t('Організація'),
        width: 200,
        minWidth: 140,
        accessor: (companyCar) => companyCar.Organization?.Name,
        cell: (companyCar) => <TableChip tone="product" value={getOrganizationDisplayName(companyCar.Organization)} />,
      },
      {
        id: 'actions',
        header: '',
        width: 110,
        minWidth: 100,
        align: 'right',
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (companyCar) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            {canOpenRoadLists && (
              <TableRowAction
                action="route"
                disabled={!companyCar.NetUid}
                label={t('Шляхові листи автомобіля')}
                onClick={(event) => {
                  event.stopPropagation()
                  onRoadLists(companyCar)
                }}
              />
            )}
            {canEdit && (
              <TableRowAction
                action="edit"
                disabled={!companyCar.NetUid}
                label={t('Редагувати')}
                onClick={(event) => {
                  event.stopPropagation()
                  onEdit(companyCar)
                }}
              />
            )}
          </Group>
        ),
      },
    ],
    [canEdit, canOpenRoadLists, onEdit, onRoadLists, t],
  )
}

function CompanyCarTextCell({
  strong = false,
  value,
}: {
  strong?: boolean
  value?: string | number | null
}) {
  const display = displayValue(value)

  return (
    <Text className="company-cars-text-cell" fw={strong ? 600 : undefined} title={display}>
      {display}
    </Text>
  )
}

function formatNumber(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '—'
}

function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—'
  }

  return value || '—'
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
