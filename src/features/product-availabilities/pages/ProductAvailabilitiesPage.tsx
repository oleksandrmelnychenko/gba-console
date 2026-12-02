import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Button,
  Alert,
  Card,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { DocumentExportModal } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE, PAGINATOR_PAGE_SIZE_OPTIONS } from '../../../shared/ui/paginator/paginatorPageSize'
import { PdfIcon } from '../../../shared/ui/PdfIcon'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  exportProductAvailabilities,
  getProductAvailabilities,
  getProductAvailabilityStorages,
} from '../api/productAvailabilitiesApi'
import type {
  ConsignmentAvailabilityItem,
  ProductAvailabilityExportDocument,
  ProductPlacement,
  Storage,
} from '../types'
import './product-availabilities-page.css'

const PRODUCT_AVAILABILITIES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const PRODUCT_AVAILABILITIES_TABLE_PAGE_SIZE_STORAGE_KEY = 'gba-data-table:product-availabilities:page-size'
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

function useProductAvailabilitiesPageModel() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const initialQuery = initialSearchParams.get('q') || ''
  const [availabilities, setAvailabilities] = useValueState<ConsignmentAvailabilityItem[]>([])
  const [storages, setStorages] = useValueState<Storage[]>([])
  const [selectedStorageNetId, setSelectedStorageNetId] = useValueState(() => initialSearchParams.get('storage') || '')
  const [dateFrom, setDateFrom] = useValueState(() => readUrlDateParam(initialSearchParams, 'from', ''))
  const [dateTo, setDateTo] = useValueState(() => readUrlDateParam(initialSearchParams, 'to', ''))
  const [searchDraft, setSearchDraft] = useValueState(initialQuery)
  const [searchValue, setSearchValue] = useValueState(initialQuery.trim())
  const [debouncedSearch] = useDebouncedValue(searchDraft, 400)
  const [total, setTotal] = useValueState(0)
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const defaultStorageNetId = storages.find((storage) => storage.NetUid)?.NetUid || ''

  useUrlQuerySync({
    storage:
      storages.length === 0
        ? selectedStorageNetId || null
        : selectedStorageNetId && selectedStorageNetId !== defaultStorageNetId
          ? selectedStorageNetId
          : null,
    from: dateFrom || null,
    to: dateTo || null,
    q: searchValue || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(readProductAvailabilityTablePageSize)
  const [error, setError] = useValueState<string | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ProductAvailabilityExportDocument | null>(null)
  const [downloadError, setDownloadError] = useValueState<string | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [isLoading, setLoading] = useValueState(false)
  const [isLoadingStorages, setLoadingStorages] = useValueState(true)
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const offset = (page - 1) * pageSize
  const filterError = getFilterError(dateFrom, dateTo)
  const storageOptions = useMemo(() => buildStorageOptions(storages), [storages])
  const totalPages = total > 0 ? Math.max(1, Math.ceil(total / pageSize)) : page
  const resetAvailabilities = useCallback(() => {
    setAvailabilities([])
    setTotal(0)
    setLoading(false)
  }, [setAvailabilities, setLoading, setTotal])
  const changePageSize = useCallback((value: string | null) => {
    const nextPageSize = normalizeProductAvailabilityTablePageSize(value)

    setPage(1)
    setPageSize(nextPageSize)
    writeProductAvailabilityTablePageSize(nextPageSize)
  }, [setPage, setPageSize])
  const columns = useProductAvailabilityColumns()
  const toolbarLeft = useMemo(
    () =>
      searchValue ? (
        <Text size="xs" c="dimmed">
          {t('код')}: {searchValue}
        </Text>
      ) : null,
    [searchValue, t],
  )

  useEffect(() => {
    let cancelled = false

    async function loadStorages() {
      setLoadingStorages(true)
      setError(null)

      try {
        const nextStorages = await getProductAvailabilityStorages()

        if (!cancelled) {
          setStorages(nextStorages)
          setSelectedStorageNetId((currentStorageNetId) => {
            if (currentStorageNetId && nextStorages.some((storage) => storage.NetUid === currentStorageNetId)) {
              return currentStorageNetId
            }

            return nextStorages.find((storage) => storage.NetUid)?.NetUid || ''
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setStorages([])
          setSelectedStorageNetId('')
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
  }, [reloadKey, setError, setLoadingStorages, setSelectedStorageNetId, setStorages, t])

  useEffect(() => {
    if (!selectedStorageNetId || filterError) {
      resetAvailabilities()
      return
    }

    let cancelled = false

    async function loadAvailabilities() {
      setLoading(true)
      setError(null)

      try {
        const response = await getProductAvailabilities({
          from: dateFrom || undefined,
          limit: pageSize,
          offset,
          storageNetId: selectedStorageNetId,
          to: dateTo || undefined,
          vendorCode: searchValue,
        })

        if (!cancelled) {
          setAvailabilities(response.Availabilities)
          setTotal(response.Total)
        }
      } catch (loadError) {
        if (!cancelled) {
          setAvailabilities([])
          setTotal(0)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити доступність партій'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadAvailabilities()

    return () => {
      cancelled = true
    }
  }, [dateFrom, dateTo, filterError, offset, pageSize, reloadKey, resetAvailabilities, searchValue, selectedStorageNetId, setAvailabilities, setError, setLoading, setTotal, t])

  useEffect(() => {
    const nextSearchValue = debouncedSearch.trim()

    if (nextSearchValue === searchValue) {
      return
    }

    setPage(1)
    setSearchValue(nextSearchValue)
  }, [debouncedSearch, searchValue, setPage, setSearchValue])

  function updateSearch(nextValue: string) {
    setSearchDraft(nextValue)
  }

  function applySearch() {
    const nextSearchValue = searchDraft.trim()

    if (nextSearchValue === searchValue) {
      return
    }

    setPage(1)
    setSearchValue(nextSearchValue)
  }

  function resetFilters() {
    setPage(1)
    setDateFrom('')
    setDateTo('')
    setSearchDraft('')
    setSearchValue('')
    setSelectedStorageNetId(storageOptions[0]?.value || '')
  }

  async function handleExport() {
    if (!hasPermission(PermissionKeys.ProductAvailabilities.Document.Export)) {
      setError(t('Немає прав для експорту доступності партій'))
      return
    }

    if (!selectedStorageNetId || filterError || isExporting) {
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
      const document = await exportProductAvailabilities({
        from: dateFrom || undefined,
        storageNetId: selectedStorageNetId,
        to: dateTo || undefined,
        vendorCode: searchValue,
      })

      setDownloadDocument(document)
    } catch (exportError) {
      setDownloadError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати експорт доступності партій'))
    } finally {
      setExporting(false)
    }
  }

  return {
    availabilities,
    canExport: hasPermission(PermissionKeys.ProductAvailabilities.Document.Export),
    changePageSize,
    columns,
    dateFrom,
    dateTo,
    downloadDocument,
    downloadError,
    downloadModalOpened,
    error,
    filterError,
    isExporting,
    isLoading,
    isLoadingStorages,
    page,
    pageSize,
    searchDraft,
    selectedStorageNetId,
    storageOptions,
    toolbarLeft,
    totalPages,
    applySearch,
    handleExport,
    reload,
    resetFilters,
    setDateFrom,
    setDateTo,
    setDownloadModalOpened,
    setPage,
    setSelectedStorageNetId,
    updateSearch,
  }
}

export function ProductAvailabilitiesPage() {
  return (
    <PermissionGate
      permissionKey={PermissionKeys.SystemPages.ProductAvailabilities.View}
      fallback={<ProductAvailabilitiesPermissionDenied />}
    >
      <ProductAvailabilitiesPageContent />
    </PermissionGate>
  )
}

function ProductAvailabilitiesPermissionDenied() {
  const { t } = useI18n()

  return <Text c="red" p="md">{t('Доступ заборонено')}</Text>
}

function ProductAvailabilitiesPageContent() {
  const model = useProductAvailabilitiesPageModel()

  return <ProductAvailabilitiesPageView model={model} />
}

function ProductAvailabilitiesPageView({ model }: { model: ReturnType<typeof useProductAvailabilitiesPageModel> }) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    availabilities,
    canExport,
    changePageSize,
    columns,
    dateFrom,
    dateTo,
    downloadDocument,
    downloadError,
    downloadModalOpened,
    error,
    filterError,
    isExporting,
    isLoading,
    isLoadingStorages,
    page,
    pageSize,
    searchDraft,
    selectedStorageNetId,
    storageOptions,
    toolbarLeft,
    totalPages,
    applySearch,
    handleExport,
    reload,
    resetFilters,
    setDateFrom,
    setDateTo,
    setDownloadModalOpened,
    setPage,
    setSelectedStorageNetId,
    updateSearch,
  } = model

  return (
    <Stack className="product-availabilities-page" gap={8}>
      <Card className="app-data-card product-availabilities-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-availabilities-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-availabilities-filter-row">
            <ToolbarDateRangeFilter
              from={dateFrom}
              to={dateTo}
              onChange={({ from, to }) => {
                setPage(1)
                setDateFrom(from)
                setDateTo(to)
              }}
            />
            <Select
              className="product-availabilities-storage"
              classNames={{ dropdown: 'product-availabilities-storage-dropdown' }}
              comboboxProps={{ width: 320, position: 'bottom-start' }}
              searchable
              allowDeselect={false}
              data={storageOptions}
              disabled={isLoadingStorages || storageOptions.length === 0}
              label={t('Склад')}
              placeholder={isLoadingStorages ? t('Завантаження') : t('Оберіть склад')}
              value={selectedStorageNetId || null}
              onChange={(value) => {
                setPage(1)
                setSelectedStorageNetId(value || '')
              }}
            />
            <TextInput
              className="product-availabilities-search"
              leftSection={<Search size={16} />}
              label={t('Код товару')}
              placeholder={t('Пошук за кодом')}
              value={searchDraft}
              onChange={(event) => updateSearch(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  applySearch()
                }
              }}
            />
            <div className="app-filter-actions">
              <Button
                variant="default"
                color="gray"
                size="sm"
                aria-label={t('Скинути')}
                title={t('Скинути')}
                className="product-availabilities-action"
                leftSection={<RotateCcw size={16} />}
                onClick={resetFilters}
              >
                <span className="product-availabilities-action-label">{t('Скинути')}</span>
              </Button>
              {canExport && (
                <Button
                  aria-label={t('Друк PDF')}
                  title={t('Друк PDF')}
                  className="product-availabilities-action"
                  color="gray"
                  disabled={!selectedStorageNetId || Boolean(filterError)}
                  loading={isExporting}
                  size="sm"
                  variant="default"
                  leftSection={<PdfIcon size={20} />}
                  onClick={() => void handleExport()}
                >
                  <span className="product-availabilities-action-label">{t('Друк PDF')}</span>
                </Button>
              )}
              <Paginator
                isLoading={isLoading || isLoadingStorages}
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                onPageChange={setPage}
                onPageSizeChange={(nextPageSize) => changePageSize(String(nextPageSize))}
                onRefresh={reload}
              />
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          </Group>
        </div>

        {(error || filterError || (!isLoadingStorages && storageOptions.length === 0)) && (
          <Alert
            className="product-availabilities-page__alert"
            color={filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {filterError || error || t('Складів не знайдено')}
          </Alert>
        )}

        <div className="product-availabilities-page__table">
          <DataTable
            columns={columns}
            data={availabilities}
            defaultLayout={PRODUCT_AVAILABILITIES_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Доступність партій не знайдено')}
            getRowId={(availability, index) =>
              String(availability.Id || `${availability.ProductNetId || 'product'}-${availability.StorageNetId || 'storage'}-${index}`)
            }
            height="100%"
            isLoading={isLoading || isLoadingStorages}
            layoutVersion="product-availabilities-table-1"
            loadingText={t('Завантаження доступності партій')}
            minWidth={1680}
            showLayoutControls
            tableId="product-availabilities"
            toolbarLeft={toolbarLeft}
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      </Card>

      <DocumentExportModal
        document={downloadDocument}
        error={downloadError}
        isLoading={isExporting}
        opened={downloadModalOpened}
        title={t('Друк PDF')}
        onClose={() => setDownloadModalOpened(false)}
      />
    </Stack>
  )
}

function toStorageOption(storage: Storage): { label: string; value: string } | null {
  if (!storage.NetUid) {
    return null
  }

  const name = storage.Name || translate('Без назви')

  return {
    label: storage.Organization?.Name ? `${name} (${storage.Organization.Name})` : name,
    value: storage.NetUid,
  }
}

function useProductAvailabilityColumns(): DataTableColumn<ConsignmentAvailabilityItem>[] {
  return useMemo<DataTableColumn<ConsignmentAvailabilityItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: 'Код товару',
        width: 160,
        minWidth: 132,
        accessor: (availability) => availability.VendorCode,
        cell: (availability) => <TableChip tone="product" value={displayValue(availability.VendorCode)} />,
      },
      {
        id: 'productName',
        header: 'Товар',
        width: 320,
        minWidth: 240,
        accessor: (availability) => availability.ProductName,
        cell: (availability) => (
          <Text fw={600} lineClamp={2}>
            {displayValue(availability.ProductName)}
          </Text>
        ),
      },
      {
        id: 'netPrice',
        header: 'Ціна net',
        width: 124,
        minWidth: 112,
        align: 'right',
        accessor: (availability) => availability.NetPrice,
        cell: (availability) => formatMoney(availability.NetPrice),
      },
      {
        id: 'unitGrossPrice',
        header: 'Ціна gross',
        width: 132,
        minWidth: 118,
        align: 'right',
        accessor: (availability) => availability.UnitGrossPrice,
        cell: (availability) => formatMoney(availability.UnitGrossPrice),
      },
      {
        id: 'unitAccountingGrossPrice',
        header: 'Облік gross',
        width: 136,
        minWidth: 120,
        align: 'right',
        accessor: (availability) => availability.UnitAccountingGrossPrice,
        cell: (availability) => formatMoney(availability.UnitAccountingGrossPrice),
      },
      {
        id: 'grossPrice',
        header: 'Сума gross',
        width: 132,
        minWidth: 118,
        align: 'right',
        accessor: (availability) => availability.GrossPrice,
        cell: (availability) => formatMoney(availability.GrossPrice),
      },
      {
        id: 'accountingGrossPrice',
        header: 'Сума облік',
        width: 136,
        minWidth: 120,
        align: 'right',
        accessor: (availability) => availability.AccountingGrossPrice,
        cell: (availability) => formatMoney(availability.AccountingGrossPrice),
      },
      {
        id: 'placing',
        header: 'Розміщення',
        width: 300,
        minWidth: 220,
        accessor: (availability) => formatPlacements(availability.Placements || []),
        cell: (availability) => (
          <Text size="sm" lineClamp={3}>
            {displayValue(formatPlacements(availability.Placements || []))}
          </Text>
        ),
      },
      {
        id: 'qty',
        header: 'Кількість',
        width: 116,
        minWidth: 104,
        align: 'right',
        accessor: (availability) => availability.Qty,
        cell: (availability) => formatAmount(availability.Qty),
      },
      {
        id: 'storage',
        header: 'Склад',
        width: 220,
        minWidth: 170,
        accessor: (availability) => availability.StorageName,
        cell: (availability) => <TableChip tone="storage" value={displayValue(availability.StorageName)} />,
      },
    ],
    [],
  )
}

function readProductAvailabilityTablePageSize() {
  if (typeof window === 'undefined') {
    return DEFAULT_PAGINATOR_PAGE_SIZE
  }

  return normalizeProductAvailabilityTablePageSize(
    window.localStorage.getItem(PRODUCT_AVAILABILITIES_TABLE_PAGE_SIZE_STORAGE_KEY),
  )
}

function writeProductAvailabilityTablePageSize(pageSize: number) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(PRODUCT_AVAILABILITIES_TABLE_PAGE_SIZE_STORAGE_KEY, String(pageSize))
}

function normalizeProductAvailabilityTablePageSize(value?: string | null) {
  return PAGINATOR_PAGE_SIZE_OPTIONS.includes(value ?? '')
    ? Number(value)
    : DEFAULT_PAGINATOR_PAGE_SIZE
}

function getFilterError(dateFrom: string, dateTo: string): string | null {
  if (!dateFrom && !dateTo) {
    return null
  }

  if (!dateFrom || !dateTo) {
    return translate('Вкажіть дату початку та дату завершення')
  }

  if (dateFrom > dateTo) {
    return translate('Дата початку не може бути пізнішою за дату завершення')
  }

  return null
}

function buildStorageOptions(storages: Storage[]): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    const option = toStorageOption(storage)

    if (option) {
      options.push(option)
    }

    return options
  }, [])
}

function formatPlacements(placements: ProductPlacement[]): string {
  const formattedPlacements = placements.reduce<string[]>((values, placement) => {
    const value = formatPlacement(placement)

    if (value) {
      values.push(value)
    }

    return values
  }, [])

  return formattedPlacements.join(', ')
}

function formatPlacement(placement: ProductPlacement): string {
  const address = [placement.StorageNumber, placement.RowNumber, placement.CellNumber].filter(Boolean).join('-')
  const qty = formatAmount(placement.Qty)

  if (!address && qty === '—') {
    return ''
  }

  if (!address) {
    return `${translate('Кількість')} ${qty}`
  }

  return `${translate('Позиція')} ${address}. ${translate('Кількість')} ${qty}`
}

function formatAmount(value?: number): string {
  const numberValue = toFiniteNumber(value)

  if (numberValue === null) {
    return '—'
  }

  return amountFormatter.format(numberValue)
}

function formatMoney(value?: number | null): string {
  const numberValue = toFiniteNumber(value)

  if (numberValue === null) {
    return '—'
  }

  return moneyFormatter.format(numberValue)
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '—'
  }

  return String(value)
}

function toFiniteNumber(value?: number | null): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null
  }

  return value
}
