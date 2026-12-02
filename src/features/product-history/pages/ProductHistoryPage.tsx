import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Button,
  Alert,
  Badge,
  Card,
  Group,
  Popover,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { CircleAlert, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useDebouncedValue } from '@mantine/hooks'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import {
  formatUrlCsvParam,
  readInitialUrlSearchParams,
  readUrlCsvParam,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { PdfIcon } from '../../../shared/ui/PdfIcon'
import { formatKyivBusinessDate, toDateTimeQuery } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { usePermissions } from '../../auth/usePermissions'
import { exportProductHistory, getProductHistory, getProductHistoryStorages } from '../api/productHistoryApi'
import type {
  ProductAvailabilityDataHistory,
  ProductHistoryExportDocument,
  ProductHistoryItem,
  ProductHistoryPlacement,
  ProductHistoryStorage,
} from '../types'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import './product-history-page.css'

const PRODUCT_HISTORY_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['index', 'created', 'vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const SEARCH_DEBOUNCE_MS = 200
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

function useProductHistoryPageModel() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultDateTo] = useState(getDefaultDateTo)
  const canExport = can(PermissionKeys.ProductHistory.Document.Export)
  const [historyItems, setHistoryItems] = useValueState<ProductHistoryItem[]>([])
  const [storages, setStorages] = useValueState<ProductHistoryStorage[]>([])
  const [selectedStorageIds, setSelectedStorageIds] = useValueState<string[]>(() =>
    readUrlCsvParam(initialSearchParams, 'storages'),
  )
  const [dateTo, setDateTo] = useValueState(() =>
    readUrlDateParam(initialSearchParams, 'to', defaultDateTo),
  )
  const [searchDraft, setSearchDraft] = useValueState(() => initialSearchParams.get('q') || '')
  const [debouncedSearchDraft] = useDebouncedValue(searchDraft, SEARCH_DEBOUNCE_MS)
  const searchValue = debouncedSearchDraft.trim()
  const [total, setTotal] = useValueState<number | undefined>(undefined)
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [error, setError] = useValueState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ProductHistoryExportDocument | null>(null)
  const [downloadError, setDownloadError] = useValueState<string | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingStorages, setLoadingStorages] = useValueState(true)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const offset = (page - 1) * pageSize
  const filterError = getFilterError(dateTo, selectedStorageIds)
  const selectedStorageIdNumbers = useMemo(() => parseStorageIds(selectedStorageIds), [selectedStorageIds])
  const storageOptions = useMemo(() => buildStorageOptions(storages), [storages])
  const allStorageIds = useMemo(() => storageOptions.map((option) => option.value), [storageOptions])
  const isAllStoragesSelected =
    allStorageIds.length > 0 &&
    selectedStorageIds.length === allStorageIds.length &&
    allStorageIds.every((id) => selectedStorageIds.includes(id))

  useUrlQuerySync({
    storages:
      storages.length === 0
        ? formatUrlCsvParam(selectedStorageIds)
        : isAllStoragesSelected
          ? null
          : formatUrlCsvParam(selectedStorageIds),
    to: dateTo !== defaultDateTo ? dateTo : null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const canMoveForward = typeof total === 'number' ? page * pageSize < total : historyItems.length === pageSize
  const columns = useProductHistoryColumns(selectedStorageIdNumbers)
  const toolbarLeft = useMemo(
    () =>
      searchValue ? (
        <Text size="xs" c="dimmed">
          {t('пошук')}: {searchValue}
        </Text>
      ) : null,
    [searchValue, t],
  )

  const resetHistory = useCallback(() => {
    setHistoryItems([])
    setTotal(undefined)
    setLoading(false)
  }, [setHistoryItems, setLoading, setTotal])

  useEffect(() => {
    if (!canExport) {
      setDownloadDocument(null)
      setDownloadModalOpened(false)
    }
  }, [canExport, setDownloadDocument, setDownloadModalOpened])

  useEffect(() => {
    let cancelled = false

    async function loadStorages() {
      setLoadingStorages(true)
      setError(null)

      try {
        const nextStorages = await getProductHistoryStorages()

        if (!cancelled) {
          setStorages(nextStorages)
          setSelectedStorageIds((currentStorageIds) => {
            const nextStorageIds = getStorageIds(nextStorages)

            if (currentStorageIds.length > 0) {
              const availableIds = new Set(nextStorageIds)
              const retainedIds = currentStorageIds.filter((storageId) => availableIds.has(storageId))

              return retainedIds.length > 0 ? retainedIds : nextStorageIds
            }

            return nextStorageIds
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setStorages([])
          setSelectedStorageIds([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити склади'))
        }
      } finally {
        if (!cancelled) {
          setLoadingStorages(false)
        }
      }
    }

    void loadStorages()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setError, setLoadingStorages, setSelectedStorageIds, setStorages, t])

  useEffect(() => {
    if (filterError) {
      resetHistory()
      return
    }

    let cancelled = false
    const controller = new AbortController()

    async function loadHistory() {
      setLoading(true)
      setError(null)

      try {
        const response = await getProductHistory(
          {
            from: toStartOfDayQuery(dateTo),
            limit: pageSize,
            offset,
            storageIds: selectedStorageIdNumbers,
            to: toEndOfDayQuery(dateTo),
            value: searchValue,
          },
          controller.signal,
        )

        if (!cancelled) {
          setHistoryItems(response.Items)
          setTotal(response.Total)
        }
      } catch (loadError) {
        if (!cancelled) {
          setHistoryItems([])
          setTotal(undefined)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити історію товарів'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadHistory()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    dateTo,
    filterError,
    offset,
    pageSize,
    reloadKey,
    resetHistory,
    searchValue,
    selectedStorageIdNumbers,
    setError,
    setHistoryItems,
    setLoading,
    setTotal,
    t,
  ])

  function updateSearch(nextSearchValue: string) {
    setPage(1)
    setSearchDraft(nextSearchValue)
  }

  function resetFilters() {
    setPage(1)
    setDateTo(defaultDateTo)
    setSearchDraft('')
    setSelectedStorageIds(storageOptions.map((option) => option.value))
  }

  async function handleExport() {
    if (
      filterError
      || isExporting
      || !can(PermissionKeys.ProductHistory.Document.Export)
    ) {
      return
    }

    if (!tryStartExporting()) {
      return
    }
    setError(null)

    setDownloadDocument(null)
    setDownloadError(null)
    setDownloadModalOpened(true)

    try {
      const document = await exportProductHistory({
        from: toStartOfDayQuery(dateTo),
        limit: pageSize,
        offset,
        storageIds: selectedStorageIdNumbers,
        to: toEndOfDayQuery(dateTo),
        value: searchValue,
      })

      setDownloadDocument(document)
    } catch (exportError) {
      setDownloadError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати експорт історії товарів'))
    } finally {
      setExporting(false)
    }
  }

  return {
    canExport,
    canMoveForward,
    columns,
    dateTo,
    downloadDocument,
    downloadError,
    downloadModalOpened,
    error,
    filterError,
    historyItems,
    isExporting,
    isLoading,
    isLoadingStorages,
    page,
    pageSize,
    searchDraft,
    selectedStorageIds,
    storageOptions,
    toolbarLeft,
    handleExport,
    reload,
    resetFilters,
    setDateTo,
    setDownloadModalOpened,
    setPage,
    setPageSize,
    setSelectedStorageIds,
    updateSearch,
  }
}

export function ProductHistoryPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.ProductHistory.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду історії товарів')}
      </Alert>
    )
  }

  return <ProductHistoryPageContent />
}

function ProductHistoryPageContent() {
  const model = useProductHistoryPageModel()

  return <ProductHistoryPageView model={model} />
}

function ProductHistoryPageView({ model }: { model: ReturnType<typeof useProductHistoryPageModel> }) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    canExport,
    canMoveForward,
    columns,
    dateTo,
    downloadDocument,
    downloadError,
    downloadModalOpened,
    error,
    filterError,
    historyItems,
    isExporting,
    isLoading,
    isLoadingStorages,
    page,
    pageSize,
    searchDraft,
    selectedStorageIds,
    storageOptions,
    toolbarLeft,
    handleExport,
    reload,
    resetFilters,
    setDateTo,
    setDownloadModalOpened,
    setPage,
    setPageSize,
    setSelectedStorageIds,
    updateSearch,
  } = model
  const noStorages = !isLoadingStorages && storageOptions.length === 0
  const stateMessage = error || (noStorages ? t('Складів не знайдено') : filterError)
  const showStateMessage = !isLoading && !isLoadingStorages && Boolean(stateMessage)

  return (
    <Stack className="product-history-page" gap={8}>
      <Card className="app-data-card product-history-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-history-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-history-filter-row">
            <AppDateInput
              className="product-history-date-filter"
              label={t('Дата')}
              type="date"
              value={dateTo}
              onChange={(event) => {
                setPage(1)
                setDateTo(event.currentTarget.value)
              }}
            />
            <CheckboxMultiSelect
              dropdownClassName="product-history-storage-dropdown"
              searchable
              data={storageOptions}
              disabled={isLoadingStorages || storageOptions.length === 0}
              label={t('Склади')}
              maxDropdownHeight={320}
              placeholder={isLoadingStorages ? t('Завантаження') : t('Оберіть склади')}
              value={selectedStorageIds}
              onChange={(value) => {
                setPage(1)
                setSelectedStorageIds(value)
              }}
            />
            <TextInput
              className="product-history-search-filter"
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Код або назва товару')}
              value={searchDraft}
              onChange={(event) => updateSearch(event.currentTarget.value)}
            />
            <div className="app-filter-actions">
              <Button className="product-history-reset-action" title={t('Скинути')}
                variant="default" color="gray" size="sm" aria-label={t('Скинути')}
                leftSection={<RotateCcw size={16} />} onClick={resetFilters}>
                {t('Скинути')}
              </Button>
              {canExport && (
                <Button
                  className="product-history-export-action"
                  title={t('Друк PDF')}
                  aria-label={t('Друк PDF')}
                  color="gray"
                  variant="default"
                  size="sm"
                  disabled={Boolean(filterError)}
                  loading={isExporting}
                  leftSection={<PdfIcon size={20} />}
                  onClick={() => void handleExport()}
                >
                  {t('Друк PDF')}
                </Button>
              )}
              <Paginator
                isLoading={isLoading || isLoadingStorages}
                page={page}
                pageSize={pageSize}
                hasNext={canMoveForward}
                onPageChange={setPage}
                onPageSizeChange={(nextPageSize) => {
                  setPage(1)
                  setPageSize(nextPageSize)
                }}
                onRefresh={() => reload()}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          </Group>
        </div>

        <div className="product-history-page__table">
          <DataTable
            columns={columns}
            data={historyItems}
            defaultLayout={PRODUCT_HISTORY_TABLE_DEFAULT_LAYOUT}
            emptyText={stateMessage ? '' : t('Історію товарів не знайдено')}
            getRowId={(historyItem, index) =>
              String(historyItem.NetUid || historyItem.Id || `${historyItem.Product?.VendorCode || 'product'}-${index}`)
            }
            height="100%"
            isLoading={isLoading || isLoadingStorages}
            layoutVersion="product-history-table-2"
            loadingText={t('Завантаження історії товарів')}
            minWidth={1420}
            showLayoutControls
            tableId="product-history"
            toolbarLeft={toolbarLeft}
            toolbarPortalTarget={tableToolbarSlot}
          />
          {showStateMessage && (
            <div className="product-history-table-state">
              <div className="product-history-table-state-content">
                <Alert color={error || noStorages ? 'red' : 'yellow'} icon={<CircleAlert size={18} />} variant="light">
                  {stateMessage}
                </Alert>
                {(error || noStorages) && (
                  <Button variant="default" size="sm" leftSection={<RefreshCw size={16} />} onClick={() => reload()}>
                    {t('Повторити запит')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>

      <DocumentExportModal
        document={downloadDocument}
        error={downloadError}
        isLoading={isExporting}
        opened={canExport && downloadModalOpened}
        title={t('Друк PDF')}
        onClose={() => setDownloadModalOpened(false)}
      />
    </Stack>
  )
}

type PlacementGroup = {
  cellNumber?: string
  items: ProductHistoryPlacement[]
  quantity: number
  rowNumber?: string
  storageNumber?: number | string
}

function StorageAvailabilityHistory({
  availability,
  t,
}: {
  availability: ProductAvailabilityDataHistory
  t: (key: string) => string
}) {
  const [opened, setOpened] = useState(false)
  const placementGroups = useMemo(
    () => groupAvailabilityPlacements(availability.ProductPlacementDataHistory || []),
    [availability.ProductPlacementDataHistory],
  )
  const storageName = availability.Storage?.Name || t('Склад')
  const totalQuantity = formatAmount(availability.Amount)

  return (
    <Popover
      withArrow
      withinPortal
      classNames={{ dropdown: 'product-history-placement-popover' }}
      opened={opened}
      position="bottom-end"
      shadow="lg"
      width={560}
      onChange={setOpened}
    >
      <Popover.Target>
        <Badge
          className="app-role-pill product-history-placement-trigger is-storage"
          variant="light"
          onClick={() => setOpened((current) => !current)}
        >
          {`${storageName}: ${totalQuantity}`}
        </Badge>
      </Popover.Target>
      <Popover.Dropdown>
        <div className="product-history-placement-popover__header">
          <div className="product-history-placement-popover__title">
            <span>{storageName}</span>
            <small>{t('Розміщення товару')}</small>
          </div>
          <div className="product-history-placement-popover__total">
            <span>{totalQuantity}</span>
            <small>{t('К-сть')}</small>
          </div>
        </div>

        <ScrollArea.Autosize mah={360} type="auto" className="product-history-placement-popover__scroll">
          <div className="product-history-placement-list">
            {placementGroups.length === 0 ? (
              <Text className="product-history-placement-empty">{t('Позицій не знайдено')}</Text>
            ) : (
              placementGroups.map((group, groupIndex) => (
                <PlacementGroupRows key={`${group.storageNumber}-${group.rowNumber}-${group.cellNumber}-${groupIndex}`} group={group} t={t} />
              ))
            )}
          </div>
        </ScrollArea.Autosize>
      </Popover.Dropdown>
    </Popover>
  )
}

function PlacementGroupRows({ group, t }: { group: PlacementGroup; t: (key: string) => string }) {
  return (
    <section className="product-history-placement-group">
      <div className="product-history-placement-group__head">
        <div className="product-history-placement-address">
          <span>{t('Склад')}</span>
          <strong>{displayValue(group.storageNumber)}</strong>
        </div>
        <div className="product-history-placement-address">
          <span>{t('Ряд')}</span>
          <strong>{displayValue(group.rowNumber)}</strong>
        </div>
        <div className="product-history-placement-address">
          <span>{t('Полиця')}</span>
          <strong>{displayValue(group.cellNumber)}</strong>
        </div>
        <div className="product-history-placement-group__qty">
          <strong>{Number.isNaN(group.quantity) ? '' : formatAmount(group.quantity)}</strong>
          <span>{t('К-сть')}</span>
        </div>
      </div>
      <div className="product-history-placement-rows">
        <div className="product-history-placement-row is-header">
          <span>{t('Прихід')}</span>
          <span>{t('К-сть')}</span>
        </div>
        {group.items.map((placement, itemIndex) => (
          <div
            className="product-history-placement-row"
            key={placement.NetUid || `${placement.StorageNumber}-${placement.RowNumber}-${placement.CellNumber}-${itemIndex}`}
          >
            <span>{getPlacementIncomeNumber(placement, t)}</span>
            <strong>{formatAmount(placement.Qty)}</strong>
          </div>
        ))}
      </div>
    </section>
  )
}

function groupAvailabilityPlacements(placements: ProductHistoryPlacement[]): PlacementGroup[] {
  const groups: PlacementGroup[] = []
  const groupMap = new Map<string, PlacementGroup>()

  for (const placement of placements) {
    const key = `${placement.StorageNumber ?? ''}\u0000${placement.RowNumber ?? ''}\u0000${placement.CellNumber ?? ''}`
    const existingGroup = groupMap.get(key)
    const quantity = toFiniteNumber(placement.Qty) ?? 0

    if (existingGroup) {
      existingGroup.items.push(placement)
      existingGroup.quantity += quantity
    } else {
      const group = {
        cellNumber: placement.CellNumber,
        items: [placement],
        quantity,
        rowNumber: placement.RowNumber,
        storageNumber: placement.StorageNumber,
      }
      groupMap.set(key, group)
      groups.push(group)
    }
  }

  return groups
}

function getPlacementIncomeNumber(placement: ProductHistoryPlacement, t: (key: string) => string): string {
  const incomeNumber = placement.ConsignmentItem?.Consignment?.ProductIncome?.Number

  if (incomeNumber) {
    return incomeNumber
  }

  if (typeof placement.Id === 'number' && placement.Id > 0) {
    return t('Відсутній № приходу')
  }

  return ''
}

function useProductHistoryColumns(
  selectedStorageIds: number[],
): DataTableColumn<ProductHistoryItem>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductHistoryItem>[]>(
    () => [
      {
        id: 'created',
        header: 'Створено',
        width: 156,
        minWidth: 140,
        accessor: (historyItem) => historyItem.Created,
        cell: (historyItem) => formatDateTime(historyItem.Created),
      },
      {
        id: 'vendorCode',
        header: 'Код товару',
        width: 160,
        minWidth: 132,
        accessor: (historyItem) => historyItem.Product?.VendorCode,
        cell: (historyItem) => <TableChip tone="product" value={displayValue(historyItem.Product?.VendorCode)} />,
      },
      {
        id: 'productName',
        header: 'Товар',
        width: 340,
        minWidth: 250,
        accessor: getProductName,
        cell: (historyItem) => (
          <Text fw={600} lineClamp={2}>
            {displayValue(getProductName(historyItem))}
          </Text>
        ),
      },
      {
        id: 'reserved',
        header: 'В рахунках в Україні',
        width: 148,
        minWidth: 126,
        align: 'right',
        accessor: (historyItem) => historyItem.TotalReservedUK,
        cell: (historyItem) => formatAmount(historyItem.TotalReservedUK),
      },
      {
        id: 'cartReserved',
        header: 'Резерв кошика',
        width: 148,
        minWidth: 126,
        align: 'right',
        accessor: (historyItem) => historyItem.TotalCartReservedUK,
        cell: (historyItem) => formatAmount(historyItem.TotalCartReservedUK),
      },
      {
        id: 'qtyTotal',
        header: 'Усього',
        width: 112,
        minWidth: 96,
        align: 'right',
        accessor: (historyItem) => getTotalAmount(historyItem.ProductAvailabilityDataHistory || [], selectedStorageIds),
        cell: (historyItem) => formatAmount(getTotalAmount(historyItem.ProductAvailabilityDataHistory || [], selectedStorageIds)),
      },
      {
        id: 'placements',
        header: 'Розміщення',
        width: 420,
        minWidth: 300,
        enableSorting: false,
        accessor: (historyItem) => formatAvailabilityHistory(historyItem.ProductAvailabilityDataHistory || [], selectedStorageIds),
        cell: (historyItem) => {
          const selectedStorageIdSet = new Set(selectedStorageIds)
          const availabilities = (historyItem.ProductAvailabilityDataHistory || []).filter((availability) =>
            selectedStorageIdSet.has(Number(availability.StorageId)),
          )

          if (availabilities.length === 0) {
            return <Text size="sm" c="dimmed">-</Text>
          }

          return (
            <Group gap={8} wrap="wrap">
              {availabilities.map((availability) => (
                <StorageAvailabilityHistory key={availability.NetUid || availability.StorageId} availability={availability} t={t} />
              ))}
            </Group>
          )
        },
      },
    ],
    [selectedStorageIds, t],
  )
}

function buildStorageOptions(storages: ProductHistoryStorage[]): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (isNumber(storage.Id)) {
      options.push({
        label: [storage.Name || translate('Без назви'), storage.Organization?.Name].filter(Boolean).join(' · '),
        value: String(storage.Id),
      })
    }

    return options
  }, [])
}

function getDefaultDateTo(): string {
  return formatKyivBusinessDate()
}

function toStartOfDayQuery(dateValue: string): string {
  return toDateTimeQuery(dateValue, 'start')
}

function toEndOfDayQuery(dateValue: string): string {
  return toDateTimeQuery(dateValue, 'end')
}

function getFilterError(dateTo: string, selectedStorageIds: string[]): string | null {
  if (!dateTo) {
    return translate('Вкажіть дату')
  }

  if (selectedStorageIds.length === 0) {
    return translate('Оберіть принаймні один склад')
  }

  return null
}

function getProductName(historyItem: ProductHistoryItem): string | undefined {
  return historyItem.Product?.NameUA || historyItem.Product?.Name
}

function getTotalAmount(availabilityHistory: ProductAvailabilityDataHistory[], selectedStorageIds: number[]): number | undefined {
  const selectedStorageIdSet = new Set(selectedStorageIds)
  let total = 0

  for (const availability of availabilityHistory) {
    if (selectedStorageIdSet.has(Number(availability.StorageId))) {
      total += toFiniteNumber(availability.Amount) ?? 0
    }
  }

  return Number.isFinite(total) ? total : undefined
}

function formatAvailabilityHistory(
  availabilityHistory: ProductAvailabilityDataHistory[],
  selectedStorageIds: number[],
): string {
  const selectedStorageIdSet = new Set(selectedStorageIds)
  const availabilityLabels: string[] = []

  for (const availability of availabilityHistory) {
    if (selectedStorageIdSet.has(Number(availability.StorageId))) {
      availabilityLabels.push(formatAvailability(availability))
    }
  }

  return availabilityLabels.join('; ')
}

function parseStorageIds(storageIds: string[]): number[] {
  const parsedStorageIds: number[] = []

  for (const storageId of storageIds) {
    const parsedStorageId = Number(storageId)

    if (Number.isFinite(parsedStorageId)) {
      parsedStorageIds.push(parsedStorageId)
    }
  }

  return parsedStorageIds
}

function getStorageIds(storages: ProductHistoryStorage[]): string[] {
  const storageIds: string[] = []

  for (const storage of storages) {
    if (isNumber(storage.Id)) {
      storageIds.push(String(storage.Id))
    }
  }

  return storageIds
}

function formatAvailability(availability: ProductAvailabilityDataHistory): string {
  const storageName = availability.Storage?.Name || translate('Склад')
  const amount = formatAmount(availability.Amount)
  const placements = formatGroupedPlacements(availability.ProductPlacementDataHistory || [])

  if (!placements) {
    return `${storageName}: ${amount}`
  }

  return `${storageName}: ${amount} (${placements})`
}

function formatGroupedPlacements(placements: ProductHistoryPlacement[]): string {
  const placementGroups = new Map<string, { address: string; qty: number }>()

  placements.forEach((placement) => {
    const address = [placement.StorageNumber, placement.RowNumber, placement.CellNumber].filter(Boolean).join('-')
    const key = address || translate('Без позиції')
    const currentGroup = placementGroups.get(key)
    const qty = toFiniteNumber(placement.Qty) ?? 0

    placementGroups.set(key, {
      address: key,
      qty: (currentGroup?.qty || 0) + qty,
    })
  })

  return Array.from(placementGroups.values())
    .map((placement) => `${placement.address}: ${formatAmount(placement.qty)}`)
    .join(', ')
}

function formatDateTime(value?: string): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

function formatAmount(value?: number): string {
  const numberValue = toFiniteNumber(value)

  if (numberValue === null) {
    return '—'
  }

  return amountFormatter.format(numberValue)
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—'
  }

  return String(value)
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function toFiniteNumber(value?: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }

  return value
}
