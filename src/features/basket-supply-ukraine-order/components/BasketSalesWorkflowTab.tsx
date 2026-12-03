import { Alert, Button, Card, Checkbox, Group, Stack, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { ArrowLeft, ArrowRight, Check, CircleAlert, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { userErrorText } from '../../../shared/api/userErrorText'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { usePermissions } from '../../auth/usePermissions'
import {
  calculateTotalsBySales,
  getNotSentSaleSads,
  getNotSentSaleTaxFreePackLists,
  getSalesForMovingToUkraine,
} from '../api/basketSupplyUkraineOrderApi'
import { useBasketSalesColumns } from '../hooks/useBasketSupplyColumns'
import type {
  BasketSale,
  BasketSupplyDocumentState,
  BasketSupplySalesFilters,
  CartItemsTotals,
  Sad,
  TaxFreePackList,
} from '../types'
import {
  BASKET_SALES_TABLE_DEFAULT_LAYOUT,
  createInitialDocumentState,
  createSaleSadDocument,
  createSaleTaxFreeDocument,
  EMPTY_TOTALS,
  getBasketSaleClientId,
  getBasketSaleKey,
  getCreatedSaleDocumentPath,
  getDateShiftedByDays,
  mergeBasketSales,
  toggleSetValue,
  type CreatedDocumentState,
} from '../utils/basketSupplyUkraineHelpers'
import { SaleItemsList, TotalsBar } from './BasketSupplySharedParts'
import { DocumentTargetControls } from './DocumentTargetControls'

export function BasketSalesWorkflowTab() {
  const { t } = useI18n()
  const [sourceToolbarSlot, setSourceToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [selectionToolbarSlot, setSelectionToolbarSlot] = useState<HTMLDivElement | null>(null)
  const { can } = usePermissions()
  const navigate = useNavigate()
  const canOpenSale = can(PermissionKeys.SupplySales.Sale.Open)
  const canAssembleDocument = can(PermissionKeys.SupplyCart.Document.Assemble)
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const today = useMemo(() => formatLocalDate(new Date()), [])
  const initialFilters = useMemo<BasketSupplySalesFilters>(
    () => ({
      from: getDateShiftedByDays(-20),
      to: today,
      value: '',
    }),
    [today],
  )
  const [urlInitialFilters] = useState<BasketSupplySalesFilters>(() => ({
    from: readUrlDateParam(initialSearchParams, 'from', initialFilters.from),
    to: readUrlDateParam(initialSearchParams, 'to', initialFilters.to),
    value: initialSearchParams.get('q') || '',
  }))
  const [filterDraft, setFilterDraft] = useState<BasketSupplySalesFilters>(urlInitialFilters)
  const [activeFilters, setActiveFilters] = useState<BasketSupplySalesFilters>(urlInitialFilters)

  useUrlQuerySync({
    from: activeFilters.from !== initialFilters.from ? activeFilters.from : null,
    to: activeFilters.to !== initialFilters.to ? activeFilters.to : null,
    q: activeFilters.value.trim() || null,
  })
  const [sales, setSales] = useState<BasketSale[]>([])
  const [destinationSales, setDestinationSales] = useState<BasketSale[]>([])
  const [selectedSourceSaleIds, setSelectedSourceSaleIds] = useState<Set<string>>(() => new Set())
  const [selectedDestinationSaleIds, setSelectedDestinationSaleIds] = useState<Set<string>>(() => new Set())
  const [notSentSaleTaxFreePackLists, setNotSentSaleTaxFreePackLists] = useState<TaxFreePackList[]>([])
  const [notSentSaleSads, setNotSentSaleSads] = useState<Sad[]>([])
  const [documentState, setDocumentState] = useState<BasketSupplyDocumentState>(() => createInitialDocumentState())
  const [createdDocument, setCreatedDocument] = useState<CreatedDocumentState | null>(null)
  const [isCreateModalOpen, setCreateModalOpen] = useState(false)
  const [selectedSale, setSelectedSale] = useState<BasketSale | null>(null)
  const [totals, setTotals] = useState<CartItemsTotals>(EMPTY_TOTALS)
  const [error, setError] = useState<string | null>(null)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [isReferenceLoading, setReferenceLoading] = useState(true)
  const [isCreatingDocument, setCreatingDocument, tryStartCreatingDocument] = useBusyState()
  const [isTotalsLoading, setTotalsLoading] = useState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [debouncedSearchValue] = useDebouncedValue(filterDraft.value, 400)
  const destinationSaleIds = useMemo(() => new Set(destinationSales.map(getBasketSaleKey)), [destinationSales])
  const selectedSourceSales = useMemo(
    () => sales.filter((sale) => selectedSourceSaleIds.has(getBasketSaleKey(sale))),
    [sales, selectedSourceSaleIds],
  )
  const clientScopeId = getBasketSaleClientId(destinationSales[0]) || getBasketSaleClientId(selectedSourceSales[0])
  const sourceSales = useMemo(
    () =>
      sales.filter((sale) => {
        if (destinationSaleIds.has(getBasketSaleKey(sale))) {
          return false
        }

        return !clientScopeId || getBasketSaleClientId(sale) === clientScopeId
      }),
    [clientScopeId, destinationSaleIds, sales],
  )
  const selectedSourceCount = useMemo(
    () => sourceSales.filter((sale) => selectedSourceSaleIds.has(getBasketSaleKey(sale))).length,
    [selectedSourceSaleIds, sourceSales],
  )
  const selectedDestinationCount = useMemo(
    () => destinationSales.filter((sale) => selectedDestinationSaleIds.has(getBasketSaleKey(sale))).length,
    [destinationSales, selectedDestinationSaleIds],
  )
  const openSale = useCallback((sale: BasketSale) => {
    if (canOpenSale) {
      setSelectedSale(sale)
    }
  }, [canOpenSale])
  const toggleSourceSaleSelection = useCallback((sale: BasketSale) => {
    const saleClientId = getBasketSaleClientId(sale)

    if (clientScopeId && saleClientId !== clientScopeId) {
      notifications.show({ color: 'yellow', message: t('Оберіть фактури одного клієнта') })
      return
    }

    setSelectedSourceSaleIds((currentSelection) => toggleSetValue(currentSelection, getBasketSaleKey(sale)))
  }, [clientScopeId, t])
  const toggleDestinationSaleSelection = useCallback((sale: BasketSale) => {
    setSelectedDestinationSaleIds((currentSelection) => toggleSetValue(currentSelection, getBasketSaleKey(sale)))
  }, [])

  const sourceColumns = useBasketSalesColumns({
    canOpen: canOpenSale,
    onOpen: openSale,
    selectedIds: selectedSourceSaleIds,
    t,
    toggleSelected: toggleSourceSaleSelection,
  })
  const destinationColumns = useBasketSalesColumns({
    canOpen: canOpenSale,
    onOpen: openSale,
    selectedIds: selectedDestinationSaleIds,
    t,
    toggleSelected: toggleDestinationSaleSelection,
  })
  const visibleTotals = destinationSales.length ? totals : EMPTY_TOTALS
  const visibleIsTotalsLoading = destinationSales.length ? isTotalsLoading : false

  const loadSaleReferenceDocuments = useCallback(async () => {
    if (!canAssembleDocument) {
      setNotSentSaleTaxFreePackLists([])
      setNotSentSaleSads([])
      setReferenceLoading(false)
      setReferenceError(null)
      return
    }

    setReferenceLoading(true)
    setReferenceError(null)

    try {
      const [taxFreePackLists, sads] = await Promise.all([getNotSentSaleTaxFreePackLists(), getNotSentSaleSads()])

      setNotSentSaleTaxFreePackLists(taxFreePackLists)
      setNotSentSaleSads(sads)
    } catch (loadError) {
      setReferenceError(userErrorText(loadError, t('Не вдалося завантажити залежні документи')))
    } finally {
      setReferenceLoading(false)
    }
  }, [canAssembleDocument, t])

  useEffect(() => {
    let cancelled = false

    async function loadSales() {
      setLoading(true)
      setError(null)

      try {
        const nextSales = await getSalesForMovingToUkraine(activeFilters)

        if (!cancelled) {
          setSales(nextSales)
          setSelectedSourceSaleIds(new Set())
        }
      } catch (loadError) {
        if (!cancelled) {
          setSales([])
          setError(userErrorText(loadError, t('Не вдалося завантажити рахунки')))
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
  }, [activeFilters, reloadKey, t])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadSaleReferenceDocuments()
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [loadSaleReferenceDocuments])

  useEffect(() => {
    let cancelled = false

    async function loadTotals() {
      if (!destinationSales.length) {
        setTotals(EMPTY_TOTALS)
        return
      }

      setTotalsLoading(true)

      try {
        const nextTotals = await calculateTotalsBySales(destinationSales)

        if (!cancelled) {
          setTotals(nextTotals)
        }
      } catch {
        if (!cancelled) {
          setTotals(EMPTY_TOTALS)
        }
      } finally {
        if (!cancelled) {
          setTotalsLoading(false)
        }
      }
    }

    void loadTotals()

    return () => {
      cancelled = true
    }
  }, [destinationSales])

  useEffect(() => {
    const trimmedSearch = debouncedSearchValue.trim()

    if (trimmedSearch === activeFilters.value) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setSelectedSourceSaleIds(new Set())
      setActiveFilters((current) => ({ ...current, value: trimmedSearch }))
    }, 0)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [activeFilters.value, debouncedSearchValue])

  function applyFilters(nextFilters: BasketSupplySalesFilters) {
    setFilterDraft(nextFilters)
    setSelectedSourceSaleIds(new Set())
    setActiveFilters({
      ...nextFilters,
      value: nextFilters.value.trim(),
    })
  }

  function resetFilters() {
    setFilterDraft(initialFilters)
    setActiveFilters(initialFilters)
    setSelectedSourceSaleIds(new Set())
  }

  function toggleAllSourceSales() {
    const sourceClientIds = Array.from(
      new Set(
        sourceSales.flatMap((sale) => {
          const clientId = getBasketSaleClientId(sale)
          return clientId ? [clientId] : []
        }),
      ),
    )

    if (!clientScopeId && sourceClientIds.length > 1) {
      notifications.show({ color: 'yellow', message: t('Спочатку оберіть одну фактуру клієнта') })
      return
    }

    const sourceIds = sourceSales.map(getBasketSaleKey)
    const hasUnselectedSales = sourceIds.some((id) => !selectedSourceSaleIds.has(id))

    setSelectedSourceSaleIds(hasUnselectedSales ? new Set(sourceIds) : new Set())
  }

  function toggleAllDestinationSales() {
    const destinationIds = destinationSales.map(getBasketSaleKey)
    const hasUnselectedSales = destinationIds.some((id) => !selectedDestinationSaleIds.has(id))

    setSelectedDestinationSaleIds(hasUnselectedSales ? new Set(destinationIds) : new Set())
  }

  function moveSelectedSalesRight() {
    const selectedSales = sourceSales.filter((sale) => selectedSourceSaleIds.has(getBasketSaleKey(sale)))

    if (!selectedSales.length) {
      return
    }

    setDestinationSales((currentSales) => mergeBasketSales(currentSales, selectedSales))
    setSelectedSourceSaleIds(new Set())
    setSelectedDestinationSaleIds(new Set())
  }

  function moveSelectedSalesLeft() {
    const selectedIds = new Set(
      destinationSales.reduce<string[]>((acc, sale) => {
        const saleKey = getBasketSaleKey(sale)
        if (selectedDestinationSaleIds.has(saleKey)) {
          acc.push(saleKey)
        }
        return acc
      }, []),
    )

    if (!selectedIds.size) {
      return
    }

    setDestinationSales((currentSales) => currentSales.filter((sale) => !selectedIds.has(getBasketSaleKey(sale))))
    setSelectedDestinationSaleIds(new Set())
  }

  async function createSalesDocument() {
    if (!can(PermissionKeys.SupplyCart.Document.Assemble)) {
      return
    }

    setCreateError(null)
    setCreatedDocument(null)

    if (!destinationSales.length) {
      setCreateError(t('Оберіть фактури для документа'))
      return
    }

    if (!tryStartCreatingDocument()) {
      return
    }

    try {
      const result =
        documentState.documentType === 'taxFree'
          ? await createSaleTaxFreeDocument(documentState, notSentSaleTaxFreePackLists, destinationSales)
          : await createSaleSadDocument(documentState, notSentSaleSads, destinationSales)

      setCreatedDocument(result)
      setCreateModalOpen(false)
      setDestinationSales([])
      setSelectedSourceSaleIds(new Set())
      setSelectedDestinationSaleIds(new Set())
      reload()
      await loadSaleReferenceDocuments()
      notifications.show({
        color: 'green',
        message: `${t('Документ створено')}: ${result.number || result.netUid || result.kind}`,
      })
      const documentPath = getCreatedSaleDocumentPath(result)
      if (documentPath) {
        navigate(documentPath)
      }
    } catch (createDocumentError) {
      setCreateError(userErrorText(createDocumentError, t('Не вдалося створити документ')))
    } finally {
      setCreatingDocument(false)
    }
  }

  function closeCreateModal() {
    if (isCreatingDocument) {
      return
    }

    setCreateModalOpen(false)
  }

  return (
    <Stack className="basket-sales-workspace" gap={12}>
      <Card className="app-data-card basket-supply-primary-card" withBorder padding={0} radius="md">
        <div className="app-filter-bar basket-supply-command-bar">
          <ToolbarDateRangeFilter
            from={filterDraft.from}
            to={filterDraft.to}
            onChange={({ from, to }) => applyFilters({ ...filterDraft, from, to })}
          />
          <TextInput
            aria-label={t('Пошук')}
            placeholder={t('Пошук')}
            leftSection={<Search size={16} />}
            value={filterDraft.value}
            onChange={(event) => {
              const nextValue = event.currentTarget.value
              setFilterDraft((current) => ({ ...current, value: nextValue }))
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                applyFilters(filterDraft)
              }
            }}
          />
          <div className="app-filter-actions">
            <Button aria-label={t('Скинути')} color="gray" variant="default" onClick={resetFilters} className="registry-caption-action" title={t('Скинути')} leftSection={<RotateCcw size={17} />}>{t('Скинути')}</Button>
            <Button aria-label={t('Оновити')} color="gray" loading={isLoading} variant="default" onClick={() => reload()} className="registry-caption-action" title={t('Оновити')} leftSection={<RefreshCw size={16} />}>{t('Оновити')}</Button>
          </div>
        </div>
        <div className="basket-sales-section-heading"><span className="app-section-title">{t('Доступні фактури')}</span><TableChip value={sourceSales.length} /><div ref={setSourceToolbarSlot} className="app-filter-table-toolbar-slot" /></div>
        <Stack gap={8} p={8}>
          {error && (
            <Alert color="red" icon={<CircleAlert size={16} />} variant="light">
              {error}
            </Alert>
          )}
          {referenceError && (
            <Alert color="yellow" icon={<CircleAlert size={16} />} variant="light">
              {referenceError}
            </Alert>
          )}
          {createError && (
            <Alert color="red" icon={<CircleAlert size={16} />} variant="light">
              {createError}
            </Alert>
          )}
          {createdDocument && (
            <Alert color="green" icon={<Check size={16} />} variant="light">
              {t('Створено')} {createdDocument.kind}: {createdDocument.number || createdDocument.netUid || t('без номера')}
            </Alert>
          )}
          <DataTable
            columns={sourceColumns}
            data={sourceSales}
            defaultLayout={BASKET_SALES_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Даних не знайдено')}
            getRowId={(sale, index) => sale.NetUid || String(sale.Id || index)}
            isLoading={isLoading}
            maxHeight={320}
            minWidth={1100}
            rowClassName={(sale) => (selectedSourceSaleIds.has(getBasketSaleKey(sale)) ? 'basket-supply-row-selected' : undefined)}
            showLayoutControls
            tableId="basket-supply-ukraine-order-sales"
            toolbarPortalTarget={sourceToolbarSlot}
            toolbarLeft={
              <Group gap="xs">
                <Checkbox
                  label={t('Обрати всі')}
                  checked={selectedSourceCount > 0 && selectedSourceCount === sourceSales.length}
                  indeterminate={selectedSourceCount > 0 && selectedSourceCount < sourceSales.length}
                  onChange={toggleAllSourceSales}
                />
              </Group>
            }
            toolbarRight={
              <Button disabled={!selectedSourceCount} leftSection={<ArrowRight size={16} />} onClick={moveSelectedSalesRight}>
                {t('Додати до підбірки')} ({selectedSourceCount})
              </Button>
            }
            onRowClick={canOpenSale ? openSale : undefined}
          />
        </Stack>
      </Card>

      <Card className="app-data-card basket-sales-selection" withBorder padding={0} radius="md">
        <div className="basket-sales-section-heading"><span className="app-section-title">{t('Підбірка фактур')}</span><TableChip value={destinationSales.length} /><div ref={setSelectionToolbarSlot} className="app-filter-table-toolbar-slot" /></div>
        <Stack gap={8} p={8}>
          <DataTable
            columns={destinationColumns}
            data={destinationSales}
            defaultLayout={BASKET_SALES_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Підбірка порожня')}
            getRowId={(sale, index) => sale.NetUid || String(sale.Id || index)}
            maxHeight={320}
            minWidth={1100}
            rowClassName={(sale) =>
              selectedDestinationSaleIds.has(getBasketSaleKey(sale)) ? 'basket-supply-row-selected' : undefined
            }
            tableId="basket-supply-ukraine-order-sales-destination"
            toolbarPortalTarget={selectionToolbarSlot}
            toolbarLeft={
              <Group gap="xs">
                <Checkbox
                  label={t('Обрати всі')}
                  checked={selectedDestinationCount > 0 && selectedDestinationCount === destinationSales.length}
                  indeterminate={selectedDestinationCount > 0 && selectedDestinationCount < destinationSales.length}
                  onChange={toggleAllDestinationSales}
                />
              </Group>
            }
            toolbarRight={
              <Group gap={8}>
                <Button disabled={!selectedDestinationCount} leftSection={<ArrowLeft size={16} />} variant="default" onClick={moveSelectedSalesLeft}>
                  {t('Повернути')} ({selectedDestinationCount})
                </Button>
                {canAssembleDocument
                  ? (
                      <Button color={CREATE_ACTION_COLOR} disabled={!destinationSales.length} loading={isCreatingDocument} onClick={() => setCreateModalOpen(true)}>
                        {isCreatingDocument ? t('Створення') : t('Створити')}
                      </Button>
                    )
                  : null}
              </Group>
            }
            onRowClick={canOpenSale ? openSale : undefined}
          />

          <TotalsBar isLoading={visibleIsTotalsLoading} totals={visibleTotals} />
        </Stack>
      </Card>

      <AppModal centered opened={canAssembleDocument && isCreateModalOpen} size={560} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Створити документ')}</span>} onClose={closeCreateModal}>
        <Stack className="app-compact-form" gap="md">
          <DocumentTargetControls
            disabled={isCreatingDocument || isReferenceLoading}
            documentState={documentState}
            notSentSads={notSentSaleSads}
            notSentTaxFreePackLists={notSentSaleTaxFreePackLists}
            t={t}
            onChange={setDocumentState}
          />
          <AppModalFooter className="app-modal-footer--split">
            <Text c="dimmed" size="sm">
              {t('Фактур')}: {destinationSales.length}
            </Text>
            <Group gap="xs">
              <Button color="gray" disabled={isCreatingDocument} variant="default" onClick={closeCreateModal}>
                {t('Скасувати')}
              </Button>
              <Button color={CREATE_ACTION_COLOR} loading={isCreatingDocument} onClick={createSalesDocument}>
                {isCreatingDocument ? t('Створення') : t('Створити')}
              </Button>
            </Group>
          </AppModalFooter>
        </Stack>
      </AppModal>

      <AppDrawer
        opened={canOpenSale && Boolean(selectedSale)}
        position="right"
        size="xl"
        title={`${t('Фактура')} ${selectedSale?.SaleNumber?.Value || ''}`.trim()}
        onClose={() => setSelectedSale(null)}
      >
        <SaleItemsList items={selectedSale?.Order?.OrderItems || []} />
      </AppDrawer>
    </Stack>
  )
}
