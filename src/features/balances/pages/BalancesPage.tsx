import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Button,
  Alert,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { CircleAlert, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { formatDateInputForQuery, formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { useI18n } from '../../../shared/i18n/useI18n'
import { translate } from '../../../shared/i18n/translate'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { getSyncDocuments } from '../api/balancesApi'
import { ContractorType, type ContractorTypeValue, type SyncDocument } from '../types'
import '../../../shared/ui/console-table-page.css'
import './balances-page.css'

type FilterDraft = {
  from: string
  name: string
  to: string
  type: ContractorTypeValue
}

const DEFAULT_PAGE_SIZE = 20

const BALANCES_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['date', 'number'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short' })

function getInitialFilters(): FilterDraft {
  const today = formatLocalDate(new Date())

  return {
    from: today,
    name: '',
    to: today,
    type: ContractorType.None,
  }
}

function useBalancesPageModel() {
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [initialFilters] = useState<FilterDraft>(getInitialFilters)
  const [urlInitialFilters] = useState<FilterDraft>(() => {
    const rawType = initialSearchParams.get('type')
    const numericType = rawType ? Number(rawType) : NaN
    const type =
      rawType &&
      Number.isInteger(numericType) &&
      Object.values(ContractorType).includes(numericType as ContractorTypeValue)
        ? (numericType as ContractorTypeValue)
        : ContractorType.None

    return {
      from: readUrlDateParam(initialSearchParams, 'from', initialFilters.from),
      name: initialSearchParams.get('q') || '',
      to: readUrlDateParam(initialSearchParams, 'to', initialFilters.to),
      type,
    }
  })
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(urlInitialFilters)
  const [activeFilters, setActiveFilters] = useValueState<FilterDraft>(urlInitialFilters)
  const [documents, setDocuments] = useValueState<SyncDocument[]>([])
  const [totalQty, setTotalQty] = useValueState(0)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGE_SIZE)
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))

  useUrlQuerySync({
    from: activeFilters.from !== initialFilters.from ? activeFilters.from : null,
    to: activeFilters.to !== initialFilters.to ? activeFilters.to : null,
    q: activeFilters.name.trim() || null,
    type: activeFilters.type !== ContractorType.None ? String(activeFilters.type) : null,
    page: page > 1 ? String(page) : null,
  })
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const filterError = getFilterError(activeFilters.from, activeFilters.to)
  const columns = useBalancesColumns()
  const totalPages = Math.max(1, Math.ceil(totalQty / pageSize))
  const hasActiveFilters = filterDraft.from !== initialFilters.from
    || filterDraft.name !== initialFilters.name
    || filterDraft.to !== initialFilters.to
    || filterDraft.type !== initialFilters.type

  useEffect(() => {
    if (filterDraft.name === activeFilters.name) {
      return undefined
    }

    const timeoutId = window.setTimeout(() => {
      setActiveFilters((currentFilters) => currentFilters.name === filterDraft.name
        ? currentFilters
        : { ...currentFilters, name: filterDraft.name })
      setPage(1)
    }, 250)

    return () => window.clearTimeout(timeoutId)
  }, [activeFilters.name, filterDraft.name, setActiveFilters, setPage])

  useEffect(() => {
    if (!isLoading && page > totalPages) {
      setPage(totalPages)
    }
  }, [isLoading, page, setPage, totalPages])

  const resetDocuments = useCallback(() => {
    setDocuments([])
    setTotalQty(0)
    setLoading(false)
  }, [setDocuments, setLoading, setTotalQty])

  useBalancesLoader({
    activeFilters,
    filterError,
    page,
    pageSize,
    reloadKey,
    resetDocuments,
    setDocuments,
    setError,
    setLoading,
    setTotalQty,
  })

  function applyFilters(nextFilters: FilterDraft) {
    setFilterDraft(nextFilters)
    setActiveFilters(nextFilters)
    setPage(1)
  }

  function resetFilters() {
    setFilterDraft(initialFilters)
    setActiveFilters(initialFilters)
    setPage(1)
  }

  function updateNameFilter(name: string) {
    setFilterDraft((currentFilters) => ({ ...currentFilters, name }))
  }

  return {
    applyFilters, columns, documents, error, filterDraft, filterError, hasActiveFilters,
    isLoading, page, pageSize, reload, resetFilters, setPage, setPageSize, totalPages,
    updateNameFilter,
  }
}

function useBalancesLoader({
  activeFilters,
  filterError,
  page,
  pageSize,
  reloadKey,
  resetDocuments,
  setDocuments,
  setError,
  setLoading,
  setTotalQty,
}: {
  activeFilters: FilterDraft
  filterError: string | null
  page: number
  pageSize: number
  reloadKey: number
  resetDocuments: () => void
  setDocuments: (value: SyncDocument[]) => void
  setError: (value: string | null) => void
  setLoading: (value: boolean) => void
  setTotalQty: (value: number) => void
}) {
  const { t } = useI18n()

  useEffect(() => {
    if (filterError) {
      resetDocuments()
      return
    }

    let cancelled = false

    async function loadDocuments() {
      setLoading(true)
      setError(null)

      try {
        const result = await getSyncDocuments({
          from: toIsoString(activeFilters.from),
          limit: pageSize,
          name: activeFilters.name,
          offset: (page - 1) * pageSize,
          to: toIsoString(activeFilters.to),
          type: activeFilters.type,
        })

        if (!cancelled) {
          setDocuments(result.items)
          setTotalQty(result.totalQty)
        }
      } catch (loadError) {
        if (!cancelled) {
          setDocuments([])
          setTotalQty(0)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadDocuments()

    return () => {
      cancelled = true
    }
  }, [
    activeFilters,
    filterError,
    page,
    pageSize,
    reloadKey,
    resetDocuments,
    setDocuments,
    setError,
    setLoading,
    setTotalQty,
    t,
  ])
}

export function BalancesPage() {
  const model = useBalancesPageModel()

  return (
    <Stack className="balances-page console-table-page" gap={8}>
      <BalancesTableCard model={model} />
    </Stack>
  )
}

function BalancesTableCard({ model }: { model: ReturnType<typeof useBalancesPageModel> }) {
  const { t } = useI18n()
  const {
    applyFilters, columns, documents, error, filterDraft, filterError, hasActiveFilters,
    isLoading, page, pageSize, reload, resetFilters, setPage, setPageSize, totalPages,
    updateNameFilter,
  } = model
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  const typeOptions = useMemo(
    () => [
      { label: t('Клієнт'), value: String(ContractorType.Client) },
      { label: t('Постачальник'), value: String(ContractorType.Supplier) },
      { label: t('Постачальник послуг'), value: String(ContractorType.SupplyOrganization) },
      { label: t('Відсутній'), value: String(ContractorType.None) },
    ],
    [t],
  )

  return (
    <div className="balances-card console-table-shell">
      <div className="app-filter-bar balances-filter-bar">
        <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields balances-filter-row">
          <ToolbarDateRangeFilter from={filterDraft.from} to={filterDraft.to} onChange={(range) => applyFilters({ ...filterDraft, ...range })} />
          <TextInput
            aria-label={t('Пошук')}
            leftSection={<Search size={15} />}
            placeholder={t('Назва')}
            value={filterDraft.name}
            onChange={(event) => updateNameFilter(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                applyFilters(filterDraft)
              }
            }}
          />
          <Select
              classNames={{ dropdown: 'balances-toolbar-dropdown' }}
              comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
            data={typeOptions}
            aria-label={t('Тип контрагента')}
            value={String(filterDraft.type)}
            onChange={(value) =>
              applyFilters({
                ...filterDraft,
                type: value === null ? ContractorType.None : (Number(value) as ContractorTypeValue),
              })
            }
          />
          <div className="app-filter-actions balances-filter-actions">
            <Tooltip label={t('Скинути')}>
              <Button
                aria-label={t('Скинути')}
                disabled={!hasActiveFilters}
                onClick={resetFilters}
               className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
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
              onRefresh={() => reload()}
            />
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
        </Group>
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

      <div className="balances-page__table console-table-body">
        <DataTable
          columns={columns}
          data={documents}
          defaultLayout={BALANCES_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Відсутній')}
          getRowId={(document, index) => String(document.NetUid || document.Id || index)}
          isLoading={isLoading}
          layoutVersion="balances-table-1"
          loadingText={t('Завантаження')}
          height="100%"
          minWidth={1620}
          showLayoutControls
          tableId="balances"
          toolbarPortalTarget={tableToolbarSlot}
        />
      </div>
    </div>
  )
}

function useBalancesColumns() {
  const { t } = useI18n()

  return useMemo<DataTableColumn<SyncDocument>[]>(
    () => [
      {
        id: 'date',
        header: t('Дата'),
        width: 120,
        minWidth: 100,
        accessor: (document) => getDateTime(document.SynchronizationDate),
        cell: (document) => formatDate(document.SynchronizationDate),
      },
      {
        id: 'number',
        header: t('Номер'),
        width: 200,
        minWidth: 140,
        accessor: (document) => document.Number,
        cell: (document) => <TableChip tone="document" value={displayValue(document.Number)} />,
      },
      {
        id: 'type',
        header: t('Тип документа'),
        width: 220,
        minWidth: 160,
        accessor: (document) => document.Type,
        cell: (document) => displayValue(document.Type),
      },
      {
        id: 'amount',
        header: t('Сума'),
        width: 120,
        minWidth: 100,
        accessor: (document) => document.Amount,
        cell: (document) => displayValue(document.Amount),
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 80,
        minWidth: 70,
        accessor: (document) => document.Currency?.Name,
        cell: (document) => <TableChip tone="neutral" value={displayValue(document.Currency?.Name)} />,
      },
      {
        id: 'contractorType',
        header: t('Тип контрагента'),
        width: 180,
        minWidth: 140,
        accessor: (document) => getContractorTypeLabel(document.ContractorType, t),
        cell: (document) => displayValue(getContractorTypeLabel(document.ContractorType, t)),
      },
      {
        id: 'counterparty',
        header: t('Контрагент'),
        width: 300,
        minWidth: 200,
        accessor: (document) => getCounterparty(document),
        cell: (document) => (
          <Text size="sm" lineClamp={2}>
            {displayValue(getCounterparty(document))}
          </Text>
        ),
      },
      {
        id: 'agreement',
        header: t('Договір'),
        minWidth: 220,
        accessor: (document) => getAgreement(document),
        cell: (document) => <TableChip tone="neutral" value={displayValue(getAgreement(document))} />,
      },
      {
        id: 'organization',
        header: t('Організація'),
        minWidth: 200,
        accessor: (document) => document.Organization?.Name,
        cell: (document) => <TableChip tone="product" value={displayValue(getOrganizationDisplayName(document.Organization))} />,
      },
    ],
    [t],
  )
}

function getContractorTypeLabel(type: ContractorTypeValue | number | undefined, t: (value: string) => string): string {
  switch (type) {
    case ContractorType.Client:
      return t('Клієнт')
    case ContractorType.Supplier:
      return t('Постачальник')
    case ContractorType.SupplyOrganization:
      return t('Постачальник послуг')
    case ContractorType.None:
      return t('Відсутній')
    default:
      return ''
  }
}

function getCounterparty(document: SyncDocument): string {
  return document.Client?.FullName || document.SupplyOrganization?.Name || ''
}

function getAgreement(document: SyncDocument): string {
  return document.ClientAgreement?.Agreement?.Name || document.SupplyOrganizationAgreement?.Name || ''
}

function getFilterError(from: string, to: string): string | null {
  if (!from || !to) {
    return translate('Вкажіть дату початку та дату завершення')
  }

  if (from > to) {
    return translate('Дата початку не може бути пізнішою за дату завершення')
  }

  return null
}

function toIsoString(value: string): string {
  return formatDateInputForQuery(value)
}

function getDateTime(value: unknown): number {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  }

  if (typeof value !== 'string' || !value) {
    return 0
  }

  const parsed = new Date(value)

  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
}

function formatDate(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateFormatter.format(date)
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-'
  }

  return String(value)
}
