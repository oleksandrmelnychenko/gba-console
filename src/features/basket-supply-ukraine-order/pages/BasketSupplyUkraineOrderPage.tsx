import { userErrorText } from '../../../shared/api/userErrorText'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  ClipboardList,
  FileInput,
  FileSpreadsheet,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Search,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import {
  readInitialUrlSearchParams,
  readUrlEnumParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { usePermissions } from '../../auth/usePermissions'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import {
  calculateTotalsByCartItems,
  getNotSentSads,
  getNotSentTaxFreePackLists,
  getUkraineCartItems,
  updateUkraineCartItem,
  uploadPreviewUkraineCartItemsFromFile,
  uploadUkraineCartItemsFromFile,
} from '../api/basketSupplyUkraineOrderApi'
import { BasketSalesWorkflowTab } from '../components/BasketSalesWorkflowTab'
import { TotalsBar } from '../components/BasketSupplySharedParts'
import { DocumentTargetControls } from '../components/DocumentTargetControls'
import { BudgetCartTab } from '../components/BudgetCartTab'
import { ProcureDashboardTab } from '../components/ProcureDashboardTab'
import { ProcurementConstructor } from '../components/ProcurementConstructor'
import { ProcurementWorkspaceState } from '../components/ProcurementWorkspaceState'
import { useCartDestinationColumns, useCartSourceColumns } from '../hooks/useBasketSupplyColumns'
import type {
  BasketSupplyDocumentState,
  BasketSupplyFileUploadMode,
  BasketSupplyWorkflowTab,
  CartItemsParseConfiguration,
  CartItemsTotals,
  PreviewCartItem,
  Sad,
  SupplyOrderUkraineCartItem,
  TaxFreePackList,
} from '../types'
import {
  BASKET_CART_TABLE_DEFAULT_LAYOUT,
  BASKET_DESTINATION_TABLE_DEFAULT_LAYOUT,
  canMoveCartItem,
  collectSelectedItems,
  collectSelectionKeys,
  countItems,
  createInitialDocumentState,
  createSadDocument,
  createTaxFreeDocument,
  EMPTY_TOTALS,
  filterCartItems,
  getActiveTab,
  getCartItemKey,
  getCreatedDocumentPath,
  getTabPath,
  mergeDestinationItems,
  sortCartItems,
  toCartItemsForDocument,
  toggleSetValue,
  toNumber,
  toPositiveNumberOrZero,
  type CartFilterState,
  type CreatedDocumentState,
} from '../utils/basketSupplyUkraineHelpers'
import './basketSupplyUkraineOrder.css'

const BasketSupplyUploadModal = lazy(() =>
  import('../components/BasketSupplyUploadModal').then((module) => ({ default: module.BasketSupplyUploadModal })),
)
const PreviewCartItemsModal = lazy(() =>
  import('../components/PreviewCartItemsModal').then((module) => ({ default: module.PreviewCartItemsModal })),
)

const ALERT_CIRCLE_ICON = <CircleAlert size={16} />
const ARROW_LEFT_ICON = <ArrowLeft size={16} />
const ARROW_RIGHT_ICON = <ArrowRight size={16} />
const CHECK_ICON = <Check size={16} />
const FILE_IMPORT_ICON = <FileInput size={16} />
const FILE_SPREADSHEET_ICON = <FileSpreadsheet size={16} />
const SEARCH_ICON = <Search size={16} />

export function BasketSupplyUkraineOrderPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()
  const navigate = useNavigate()
  const location = useLocation()
  const activeTab = getActiveTab(location.pathname)
  const canViewCart = can(PermissionKeys.SystemPages.SupplyCart.View)
  const canViewBudgetCart = can(PermissionKeys.SystemPages.BudgetCart.View)
  const canViewPurchaseCockpit = can(PermissionKeys.SystemPages.PurchaseCockpit.View)
  const canViewSupplyDashboard = can(PermissionKeys.SystemPages.SupplyDashboard.View)
  const canViewSales = can(PermissionKeys.SystemPages.SupplySales.View)
  const tabs: Array<{ icon: LucideIcon; label: string; value: BasketSupplyWorkflowTab }> = [
    ...(canViewSales ? [{ value: 'sales' as const, icon: FileSpreadsheet, label: t('Фактура') }] : []),
    ...(canViewCart ? [
      { value: 'cart' as const, icon: Truck, label: t('Переміщення на Україну') },
    ] : []),
    ...(canViewPurchaseCockpit ? [
      { value: 'cockpit' as const, icon: ClipboardList, label: t('Конструктор закупівель') },
    ] : []),
    ...(canViewSupplyDashboard ? [
      { value: 'dashboard' as const, icon: LayoutDashboard, label: t('Дашборд') },
    ] : []),
    ...(canViewBudgetCart ? [
      { value: 'budget-cart' as const, icon: Wallet, label: t('Закупівля під бюджет') },
    ] : []),
  ]

  function changeTab(nextTab: string | null) {
    if (!nextTab) {
      return
    }

    navigate(getTabPath(nextTab as BasketSupplyWorkflowTab))
  }

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  const canViewActiveTab = activeTab === 'sales'
    ? canViewSales
    : activeTab === 'budget-cart'
      ? canViewBudgetCart
      : activeTab === 'cockpit'
        ? canViewPurchaseCockpit
        : activeTab === 'dashboard'
          ? canViewSupplyDashboard
          : canViewCart

  if (!canViewActiveTab) {
    return (
      <Alert color="red" icon={ALERT_CIRCLE_ICON} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду цього розділу закупівель')}
      </Alert>
    )
  }

  return (
    <Stack className="basket-supply-page" gap={0}>
      <Card className="app-data-card basket-supply-shell" withBorder radius="md" padding={0}>
        <div className="basket-supply-tabs pill-tabs app-screen-tabs">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              className={`pill-tab app-screen-tab${activeTab === tab.value ? ' is-active' : ''}`}
              aria-pressed={activeTab === tab.value}
              onClick={() => changeTab(tab.value)}
            >
              <tab.icon size={16} strokeWidth={1.8} aria-hidden="true" />
              {tab.label}
            </button>
          ))}
        </div>

        <div className="basket-supply-tab-content">
          {activeTab === 'cart' && <BasketCartWorkflow />}
          {activeTab === 'sales' && <BasketSalesWorkflowTab />}
          {activeTab === 'cockpit' && <ProcurementConstructor />}
          {activeTab === 'dashboard' && <ProcureDashboardTab />}
          {activeTab === 'budget-cart' && <BudgetCartTab />}
        </div>
      </Card>
    </Stack>
  )
}

function BasketCartWorkflow() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const navigate = useNavigate()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const canImportFile = can(PermissionKeys.SupplyCart.File.Import)
  const canEditReservation = can(PermissionKeys.SupplyCart.Item.EditReservation)
  const canAssembleDocument = can(PermissionKeys.SupplyCart.Document.Assemble)
  const [cartItems, setCartItems] = useState<SupplyOrderUkraineCartItem[]>([])
  const [destinationItems, setDestinationItems] = useState<SupplyOrderUkraineCartItem[]>([])
  const [notSentTaxFreePackLists, setNotSentTaxFreePackLists] = useState<TaxFreePackList[]>([])
  const [notSentSads, setNotSentSads] = useState<Sad[]>([])
  const [filters, setFilters] = useState<CartFilterState>(() => ({
    availability: readUrlEnumParam(
      initialSearchParams,
      'availability',
      ['all', 'reserved', 'available'] as const,
      'all',
    ),
    priority: readUrlEnumParam(initialSearchParams, 'priority', ['all', '1', '2', '3'] as const, 'all'),
    search: initialSearchParams.get('q') || '',
  }))

  useUrlQuerySync({
    q: filters.search.trim() || null,
    priority: filters.priority !== 'all' ? filters.priority : null,
    availability: filters.availability !== 'all' ? filters.availability : null,
  })
  const [selectedSourceIds, setSelectedSourceIds] = useState<Set<string>>(() => new Set())
  const [selectedDestinationIds, setSelectedDestinationIds] = useState<Set<string>>(() => new Set())
  const [documentState, setDocumentState] = useState<BasketSupplyDocumentState>(() => createInitialDocumentState())
  const [totals, setTotals] = useState<CartItemsTotals>(EMPTY_TOTALS)
  const [createdDocument, setCreatedDocument] = useState<CreatedDocumentState | null>(null)
  const [previewItems, setPreviewItems] = useState<PreviewCartItem[]>([])
  const [uploadMode, setUploadMode] = useState<BasketSupplyFileUploadMode>('load')
  const [isUploadModalOpen, setUploadModalOpen] = useState(false)
  const [isPreviewModalOpen, setPreviewModalOpen] = useState(false)
  const [isCreateModalOpen, setCreateModalOpen] = useState(false)
  const [reserveItem, setReserveItem] = useState<SupplyOrderUkraineCartItem | null>(null)
  const [reserveQty, setReserveQty] = useState<number | ''>('')
  const [error, setError] = useState<string | null>(null)
  const [referenceError, setReferenceError] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(true)
  const [isReferenceLoading, setReferenceLoading] = useState(true)
  const [isUploading, setUploading, tryStartUploading] = useBusyState()
  const [isUpdatingReserve, setUpdatingReserve, tryStartUpdatingReserve] = useBusyState()
  const [isCreatingDocument, setCreatingDocument, tryStartCreatingDocument] = useBusyState()
  const [isTotalsLoading, setTotalsLoading] = useState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [sourceTableToolbarSlot, setSourceTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const filteredCartItems = useMemo(() => filterCartItems(cartItems, filters), [cartItems, filters])
  const selectedSourceCount = useMemo(
    () => countItems(filteredCartItems, (item) => selectedSourceIds.has(getCartItemKey(item))),
    [filteredCartItems, selectedSourceIds],
  )
  const movableSourceCount = useMemo(() => countItems(filteredCartItems, canMoveCartItem), [filteredCartItems])
  const selectedDestinationCount = useMemo(
    () => countItems(destinationItems, (item) => selectedDestinationIds.has(getCartItemKey(item))),
    [destinationItems, selectedDestinationIds],
  )
  const visibleTotals = destinationItems.length ? totals : EMPTY_TOTALS
  const visibleIsTotalsLoading = destinationItems.length ? isTotalsLoading : false
  const isCartEmpty = !isLoading && !error && cartItems.length === 0 && destinationItems.length === 0
  const toggleSourceSelection = useCallback((item: SupplyOrderUkraineCartItem) => {
    if (!canMoveCartItem(item)) {
      return
    }

    setSelectedSourceIds((currentSelection) => toggleSetValue(currentSelection, getCartItemKey(item)))
  }, [])
  const toggleDestinationSelection = useCallback((item: SupplyOrderUkraineCartItem) => {
    setSelectedDestinationIds((currentSelection) => toggleSetValue(currentSelection, getCartItemKey(item)))
  }, [])
  const updateDestinationQty = useCallback((item: SupplyOrderUkraineCartItem, qty: number | '') => {
    if (!qty || qty <= 0 || item.IsFromFile || qty > toNumber(item.ReservedQty)) {
      return
    }

    setDestinationItems((currentItems) =>
      currentItems.map((currentItem) =>
        getCartItemKey(currentItem) === getCartItemKey(item)
          ? {
              ...currentItem,
              ChangedQty: qty,
            }
          : currentItem,
      ),
    )
  }, [])
  const openReserveModal = useCallback((item: SupplyOrderUkraineCartItem) => {
    if (!canEditReservation) {
      return
    }

    setReserveItem(item)
    setReserveQty(toNumber(item.ReservedQty))
  }, [canEditReservation])
  const sourceColumns = useCartSourceColumns({
    canEditReservation,
    openReserveModal,
    selectedIds: selectedSourceIds,
    t,
    toggleSelected: toggleSourceSelection,
  })
  const destinationColumns = useCartDestinationColumns({
    selectedIds: selectedDestinationIds,
    t,
    toggleSelected: toggleDestinationSelection,
    updateQty: updateDestinationQty,
  })

  const loadReferenceDocuments = useCallback(async () => {
    if (!canAssembleDocument) {
      setNotSentTaxFreePackLists([])
      setNotSentSads([])
      setReferenceLoading(false)
      setReferenceError(null)
      return
    }

    setReferenceLoading(true)
    setReferenceError(null)

    try {
      const [taxFreePackLists, sads] = await Promise.all([getNotSentTaxFreePackLists(), getNotSentSads()])

      setNotSentTaxFreePackLists(taxFreePackLists)
      setNotSentSads(sads)
    } catch (loadError) {
      setReferenceError(userErrorText(loadError, t('Не вдалося завантажити залежні документи')))
    } finally {
      setReferenceLoading(false)
    }
  }, [canAssembleDocument, t])

  useEffect(() => {
    let cancelled = false

    async function loadCart() {
      setLoading(true)
      setError(null)

      try {
        const items = await getUkraineCartItems()

        if (!cancelled) {
          setCartItems(sortCartItems(items))
          setSelectedSourceIds(new Set())
        }
      } catch (loadError) {
        if (!cancelled) {
          setCartItems([])
          setError(userErrorText(loadError, t('Не вдалося завантажити кошик')))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadCart()

    return () => {
      cancelled = true
    }
  }, [reloadKey, t])

  useEffect(() => {
    let cancelled = false

    async function loadReferences() {
      if (!canAssembleDocument) {
        setNotSentTaxFreePackLists([])
        setNotSentSads([])
        setReferenceLoading(false)
        setReferenceError(null)
        return
      }

      setReferenceLoading(true)
      setReferenceError(null)

      try {
        const [taxFreePackLists, sads] = await Promise.all([getNotSentTaxFreePackLists(), getNotSentSads()])

        if (!cancelled) {
          setNotSentTaxFreePackLists(taxFreePackLists)
          setNotSentSads(sads)
        }
      } catch (loadError) {
        if (!cancelled) {
          setReferenceError(userErrorText(loadError, t('Не вдалося завантажити залежні документи')))
        }
      } finally {
        if (!cancelled) {
          setReferenceLoading(false)
        }
      }
    }

    void loadReferences()

    return () => {
      cancelled = true
    }
  }, [canAssembleDocument, t])

  useEffect(() => {
    let cancelled = false

    async function loadTotals() {
      if (!destinationItems.length) {
        return
      }

      setTotalsLoading(true)

      try {
        const nextTotals = await calculateTotalsByCartItems(toCartItemsForDocument(destinationItems))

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
  }, [destinationItems])

  function openUploadModal(mode: BasketSupplyFileUploadMode) {
    if (!canImportFile) {
      return
    }

    setUploadMode(mode)
    setUploadError(null)
    setUploadModalOpen(true)
  }

  async function submitUpload(file: File, parseConfiguration: CartItemsParseConfiguration) {
    if (!canImportFile) {
      return
    }

    if (!tryStartUploading()) {
      return
    }
    setUploadError(null)

    try {
      if (uploadMode === 'preview') {
        const nextPreviewItems = await uploadPreviewUkraineCartItemsFromFile(file, parseConfiguration)

        setPreviewItems(nextPreviewItems)
        setPreviewModalOpen(true)
      } else {
        const nextCartItems = await uploadUkraineCartItemsFromFile(file, parseConfiguration)

        setCartItems(sortCartItems(nextCartItems))
        setSelectedSourceIds(new Set())
        notifications.show({
          color: 'green',
          message: t('Кошик оновлено з файлу'),
        })
      }

      setUploadModalOpen(false)
    } catch (uploadErrorResult) {
      setUploadError(userErrorText(uploadErrorResult, t('Не вдалося завантажити файл')))
    } finally {
      setUploading(false)
    }
  }

  function addPreviewItemsToDestination(items: SupplyOrderUkraineCartItem[]) {
    if (!items.length) {
      return
    }

    const addedKeySet = new Set(items.map((item) => getCartItemKey(item)))
    setDestinationItems((currentItems) => mergeDestinationItems(currentItems, items))
    setCartItems((currentItems) =>
      currentItems.map((item) =>
        addedKeySet.has(getCartItemKey(item))
          ? {
              ...item,
              IsDirty: true,
              ReservedQty: 0,
            }
          : item,
      ),
    )
    setSelectedSourceIds((currentSelection) => {
      if (currentSelection.size === 0) {
        return currentSelection
      }

      const nextSelection = new Set(currentSelection)
      addedKeySet.forEach((key) => nextSelection.delete(key))
      return nextSelection
    })
    setSelectedDestinationIds(new Set())
  }

  function moveSelectedRight() {
    const selectedItems = cartItems.filter((item) => selectedSourceIds.has(getCartItemKey(item)) && canMoveCartItem(item))

    if (!selectedItems.length) {
      return
    }

    setDestinationItems((currentItems) => mergeDestinationItems(currentItems, selectedItems))
    setCartItems((currentItems) =>
      currentItems.map((item) =>
        selectedSourceIds.has(getCartItemKey(item))
          ? {
              ...item,
              IsDirty: true,
              ReservedQty: 0,
            }
          : item,
      ),
    )
    setSelectedSourceIds(new Set())
    setSelectedDestinationIds(new Set())
  }

  function moveSelectedLeft() {
    const { items: selectedItems, keySet: selectedIds } = collectSelectedItems(
      destinationItems,
      selectedDestinationIds,
      getCartItemKey,
    )

    if (!selectedItems.length) {
      return
    }

    setCartItems((currentItems) =>
      currentItems.map((item) => {
        const destinationItem = selectedItems.find((selectedItem) => getCartItemKey(selectedItem) === getCartItemKey(item))

        if (!destinationItem) {
          return item
        }

        if (destinationItem.IsFromFile && !item.IsDirty) {
          return item
        }

        return {
          ...item,
          IsDirty: false,
          ReservedQty: destinationItem.ReservedQty,
        }
      }),
    )
    setDestinationItems((currentItems) => currentItems.filter((item) => !selectedIds.has(getCartItemKey(item))))
    setSelectedDestinationIds(new Set())
  }

  async function saveReserveQty() {
    if (
      !canEditReservation
      ||
      !reserveItem
      || reserveQty === ''
      || !Number.isFinite(reserveQty)
      || reserveQty < 0
    ) {
      return
    }

    if (!tryStartUpdatingReserve()) {
      return
    }

    try {
      const updatedCartItem = await updateUkraineCartItem({
        ...reserveItem,
        ReservedQty: reserveQty,
      })

      if (updatedCartItem) {
        setCartItems((currentItems) =>
          currentItems.map((item) => (getCartItemKey(item) === getCartItemKey(updatedCartItem) ? updatedCartItem : item)),
        )
      }

      notifications.show({
        color: 'green',
        message: t('Резерв оновлено'),
      })
      setReserveItem(null)
    } catch (updateError) {
      notifications.show({
        color: 'red',
        message: userErrorText(updateError, t('Не вдалося оновити резерв')),
      })
    } finally {
      setUpdatingReserve(false)
    }
  }

  async function createDocument() {
    if (!canAssembleDocument) {
      return
    }

    setCreateError(null)
    setCreatedDocument(null)

    if (!destinationItems.length) {
      setCreateError(t('Оберіть позиції для документа'))
      return
    }

    if (!tryStartCreatingDocument()) {
      return
    }

    try {
      const documentItems = toCartItemsForDocument(destinationItems)
      const result =
        documentState.documentType === 'taxFree'
          ? await createTaxFreeDocument(documentState, notSentTaxFreePackLists, documentItems)
          : await createSadDocument(documentState, notSentSads, documentItems)

      setCreatedDocument(result)
      setCreateModalOpen(false)
      setDestinationItems([])
      setSelectedDestinationIds(new Set())
      reload()
      await loadReferenceDocuments()
      notifications.show({
        color: 'green',
        message: `${t('Документ створено')}: ${result.number || result.netUid || result.kind}`,
      })
      const documentPath = getCreatedDocumentPath(result)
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

  const toggleAllSourceItems = useCallback(() => {
    const { hasUnselected: hasUnselectedItems, keys: movableIds } = collectSelectionKeys(
      filteredCartItems,
      selectedSourceIds,
      getCartItemKey,
      canMoveCartItem,
    )

    setSelectedSourceIds((currentSelection) => {
      const nextSelection = new Set(currentSelection)

      movableIds.forEach((id) => {
        if (hasUnselectedItems) {
          nextSelection.add(id)
        } else {
          nextSelection.delete(id)
        }
      })

      return nextSelection
    })
  }, [filteredCartItems, selectedSourceIds])
  const toggleAllDestinationItems = useCallback(() => {
    const { hasUnselected: hasUnselectedItems, keys: destinationIds } = collectSelectionKeys(
      destinationItems,
      selectedDestinationIds,
      getCartItemKey,
    )

    setSelectedDestinationIds(hasUnselectedItems ? new Set(destinationIds) : new Set())
  }, [destinationItems, selectedDestinationIds])
  const sourceToolbarLeft = useMemo(
    () => (
      <Group gap="xs">
        <Checkbox
          aria-label={t('Обрати всі')}
          checked={selectedSourceCount > 0 && selectedSourceCount === movableSourceCount}
          indeterminate={selectedSourceCount > 0 && selectedSourceCount < movableSourceCount}
          onChange={toggleAllSourceItems}
        />
      </Group>
    ),
    [movableSourceCount, selectedSourceCount, t, toggleAllSourceItems],
  )
  const destinationToolbarLeft = useMemo(
    () => (
      <Group gap="xs">
        <Checkbox
          aria-label={t('Обрати всі')}
          checked={selectedDestinationCount > 0 && selectedDestinationCount === destinationItems.length}
          indeterminate={selectedDestinationCount > 0 && selectedDestinationCount < destinationItems.length}
          onChange={toggleAllDestinationItems}
        />
        <Text size="xs" c="dimmed">
          {t('Позицій')}: {destinationItems.length}
        </Text>
      </Group>
    ),
    [destinationItems.length, selectedDestinationCount, t, toggleAllDestinationItems],
  )
  const destinationToolbarRight = useMemo(
    () => (
      canAssembleDocument
        ? (
            <Button color={CREATE_ACTION_COLOR} disabled={!destinationItems.length} loading={isCreatingDocument} onClick={() => setCreateModalOpen(true)}>
              {isCreatingDocument ? t('Створення') : t('Створити')}
            </Button>
          )
        : null
    ),
    [canAssembleDocument, destinationItems.length, isCreatingDocument, t],
  )

  return (
    <Stack gap="md">
      <Card className="app-data-card basket-supply-primary-card" padding={0} radius="md" withBorder>
        {!isCartEmpty && (
          <div className="app-filter-bar basket-supply-command-bar is-split">
            <SimpleGrid className="app-filter-fields basket-supply-filters" cols={3} spacing={8}>
              <TextInput
                aria-label={t('Пошук по товару')}
                leftSection={SEARCH_ICON}
                placeholder={t('Код Виробника')}
                value={filters.search}
                onChange={(event) => { const nextValue = event.currentTarget.value; setFilters((current) => ({ ...current, search: nextValue })) }}
              />
              <Select
                data={[
                  { label: t('Усі пріоритети'), value: 'all' },
                  { label: t('Низький'), value: '1' },
                  { label: t('Високий'), value: '2' },
                  { label: t('TIR'), value: '3' },
                ]}
                label={t('Пріоритет')}
                value={filters.priority}
                onChange={(value) => setFilters((current) => ({ ...current, priority: (value || 'all') as CartFilterState['priority'] }))}
              />
              <Select
                data={[
                  { label: t('Усі позиції'), value: 'all' },
                  { label: t('Зарезервована К-сть'), value: 'reserved' },
                  { label: t('Доступна К-сть'), value: 'available' },
                ]}
                label={t('Фільтр залишку')}
                value={filters.availability}
                onChange={(value) =>
                  setFilters((current) => ({ ...current, availability: (value || 'all') as CartFilterState['availability'] }))
                }
              />
            </SimpleGrid>

            <div className="app-filter-actions">
              <Button
                  aria-label={t('Скинути')}
                  color="gray"
                  variant="default"
                  onClick={() => setFilters({ availability: 'all', priority: 'all', search: '' })}
                 className="registry-caption-action" title={t('Скинути')} leftSection={<RotateCcw size={17} />}>{t('Скинути')}</Button>
              <Button aria-label={t('Оновити')} color="gray" loading={isLoading} variant="default" onClick={() => reload()} className="registry-caption-action" title={t('Оновити')} leftSection={<RefreshCw size={16} />}>{t('Оновити')}</Button>
              {canImportFile && (
                <>
                  <Button color="brand" variant="filled" size="sm" className="app-filter-primary-action" aria-label={t('Завантажити в корзину')} title={t('Завантажити в корзину')} leftSection={FILE_IMPORT_ICON} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => openUploadModal('load')}>
                    {t('Завантажити в корзину')}
                  </Button>
                  <Button color="brand" variant="filled" size="sm" className="app-filter-primary-action" aria-label={t('Вибрати для експорту')} title={t('Вибрати для експорту')} leftSection={FILE_SPREADSHEET_ICON} styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }} onClick={() => openUploadModal('preview')}>
                    {t('Вибрати для експорту')}
                  </Button>
                </>
              )}
            </div>
            <div ref={setSourceTableToolbarSlot} className="app-filter-table-toolbar-slot" />
          </div>
        )}
        <Stack gap="md" p="md">
          {error && (
            <Alert color="red" icon={ALERT_CIRCLE_ICON} variant="light">
              {error}
            </Alert>
          )}
          {referenceError && (
            <Alert color="yellow" icon={ALERT_CIRCLE_ICON} variant="light">
              {referenceError}
            </Alert>
          )}
          {createError && (
            <Alert color="red" icon={ALERT_CIRCLE_ICON} variant="light">
              {createError}
            </Alert>
          )}
          {createdDocument && (
            <Alert color="green" icon={CHECK_ICON} variant="light">
              {t('Створено')} {createdDocument.kind}: {createdDocument.number || createdDocument.netUid || t('без номера')}
            </Alert>
          )}

          {isCartEmpty ? (
            <ProcurementWorkspaceState
              action={canImportFile ? {
                label: t('Завантажити товари'),
                onClick: () => openUploadModal('load'),
              } : undefined}
              className="basket-supply-empty-workspace"
              description={t('Завантажте файл із товарами, щоб сформувати підбірку для переміщення та створити документ.')}
              surface
              title={t('Немає товарів для переміщення')}
            />
          ) : (
            <DataTable
              columns={sourceColumns}
              data={filteredCartItems}
              defaultLayout={BASKET_CART_TABLE_DEFAULT_LAYOUT}
              emptyText={t('За вибраними фільтрами нічого не знайдено')}
              getRowId={(item, index) => getCartItemKey(item, index)}
              isLoading={isLoading}
              maxHeight={460}
              minWidth={1120}
              rowClassName={(item) => (selectedSourceIds.has(getCartItemKey(item)) ? 'basket-supply-row-selected' : undefined)}
              showLayoutControls
              tableId="basket-supply-ukraine-order-source"
              toolbarLeft={sourceToolbarLeft}
              toolbarPortalTarget={sourceTableToolbarSlot}
            />
          )}
        </Stack>
      </Card>

      {!isCartEmpty && (
        <>
          <Group align="center" className="basket-supply-transfer-controls" justify="center">
            <Button
              disabled={!selectedSourceCount}
              leftSection={ARROW_RIGHT_ICON}
              variant="outline"
              onClick={moveSelectedRight}
            >
              {t('Додати')} ({selectedSourceCount})
            </Button>
            <Button
              disabled={!selectedDestinationCount}
              leftSection={ARROW_LEFT_ICON}
              variant="outline"
              onClick={moveSelectedLeft}
            >
              {t('Повернути')} ({selectedDestinationCount})
            </Button>
          </Group>

          <Card className="app-section-card" withBorder padding="md" radius="md">
            <Stack gap="md">
              <DataTable
                columns={destinationColumns}
                data={destinationItems}
                defaultLayout={BASKET_DESTINATION_TABLE_DEFAULT_LAYOUT}
                emptyText={t('Підбірка порожня')}
                getRowId={(item, index) => getCartItemKey(item, index)}
                maxHeight={420}
                minWidth={960}
                rowClassName={(item) => (selectedDestinationIds.has(getCartItemKey(item)) ? 'basket-supply-row-selected' : undefined)}
                tableId="basket-supply-ukraine-order-destination"
                toolbarLeft={destinationToolbarLeft}
                toolbarRight={destinationToolbarRight}
              />

              <TotalsBar isLoading={visibleIsTotalsLoading} totals={visibleTotals} />
            </Stack>
          </Card>
        </>
      )}

      {canImportFile && isUploadModalOpen ? (
        <Suspense fallback={null}>
          <BasketSupplyUploadModal
            key={`${uploadMode}-open`}
            isSubmitting={isUploading}
            mode={uploadMode}
            opened
            submitError={uploadError}
            t={t}
            onClose={() => setUploadModalOpen(false)}
            onSubmit={submitUpload}
          />
        </Suspense>
      ) : null}

      {canImportFile && isPreviewModalOpen ? (
        <Suspense fallback={null}>
          <PreviewCartItemsModal
            opened
            previewItems={previewItems}
            t={t}
            onClose={() => setPreviewModalOpen(false)}
            onLoadValidItems={(items) => {
              if (canImportFile) {
                addPreviewItemsToDestination(items)
              }
            }}
          />
        </Suspense>
      ) : null}

      <AppModal centered opened={canAssembleDocument && isCreateModalOpen} size={560} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Створити документ')}</span>} onClose={closeCreateModal}>
        <Stack className="app-compact-form" gap="md">
          <DocumentTargetControls
            disabled={isCreatingDocument || isReferenceLoading}
            documentState={documentState}
            notSentSads={notSentSads}
            notSentTaxFreePackLists={notSentTaxFreePackLists}
            t={t}
            onChange={setDocumentState}
          />
          <AppModalFooter className="app-modal-footer--split">
            <Text c="dimmed" size="sm">
              {t('Позицій')}: {destinationItems.length}
            </Text>
            <Group gap="xs">
              <Button color="gray" disabled={isCreatingDocument} variant="default" onClick={closeCreateModal}>
                {t('Скасувати')}
              </Button>
              <Button color={CREATE_ACTION_COLOR} loading={isCreatingDocument} onClick={createDocument}>
                {isCreatingDocument ? t('Створення') : t('Створити')}
              </Button>
            </Group>
          </AppModalFooter>
        </Stack>
      </AppModal>

      <AppModal centered opened={canEditReservation && Boolean(reserveItem)} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Резерв')}</span>} onClose={() => setReserveItem(null)}>
        <Stack className="app-compact-form" gap="md">
          <Group gap={8}><TableChip tone="product" value={reserveItem?.Product?.VendorCode} /><Text size="sm">{reserveItem?.Product?.Name}</Text></Group>
          <NumberInput
            allowDecimal={false}
            label={t('Зарезервована К-сть')}
            min={0}
            value={reserveQty}
            onChange={(value) => setReserveQty(toPositiveNumberOrZero(value))}
          />
          <AppModalFooter>
            <Button disabled={isUpdatingReserve} variant="default" onClick={() => setReserveItem(null)}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} loading={isUpdatingReserve} onClick={saveReserveQty}>
              {t('Зберегти')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </Stack>
  )
}
