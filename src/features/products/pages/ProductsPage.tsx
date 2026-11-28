import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip, type TableChipTone } from '../../../shared/ui/TableChip'
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Image,
  Loader,
  Menu,
  Select,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { ExcelIcon } from '../../../shared/ui/ExcelIcon'
import { ArrowDownLeft, ArrowUpRight, Hash, Layers, ArrowLeftRight, Box as BoxIcon, ChevronDown, CircleAlert, ClipboardList, Copy, FileText, History, Image as ImageIcon, Package, Plus, RefreshCw, Save, Sparkles, SquarePen, TriangleAlert, Upload } from 'lucide-react'
import { lazy, memo, Suspense, type KeyboardEvent, type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { translate } from '../../../shared/i18n/translate'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import {
  createProductOriginalNumber,
  deleteProductOriginalNumber,
  getProductByNetId,
  getProductSiblingCounts,
  getProductSiblings,
  getProducts,
  updateProductOriginalNumber,
} from '../api/productsApi'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { toProxiedAssetUrl } from '../../../shared/url/proxiedAssetUrl'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import type {
  Product,
  ProductOriginalNumber,
  ProductRelatedUploadType,
  ProductReservation,
  ProductSearchMode,
  ProductSiblingCard,
  ProductSortMode,
} from '../types'
import {
  displayValue,
  formatAmount,
  getProductCode,
  getProductGroupNames,
  getProductMainImage,
  getProductMainOriginalNumber,
  getProductOriginalNumbers,
  getProductTitle,
  isCriticalProductTop,
  isProductRealtimePayloadForProduct,
  splitProductSearchResults,
} from '../utils'
import {
  productUploadDocumentLabels,
  type ProductPlacementStorageCorrectionState,
} from '../components/productImportModalLabels'
import { ShopImageGallery } from '../components/ShopImageGallery'
import { useProductDetailData } from '../useProductDetailData'
import { ProductPriceSourcePanel } from '../components/ProductPriceSourcePanel'
import { getProductAnalyticsId } from '../components/ProductAnalyticsPanel'
import {
  ProductSiblingCardsNotice,
  ProductSiblingCountMarker,
} from '../components/ProductSiblingCards'
import {
  getProductSiblingCardsTotals,
  hasProductSiblingCards,
} from '../productSiblings'
import {
  ProductImageViewerModal,
  ProductStockSummary,
  type ProductDetailPanel,
} from '../components/ProductStockSummary'
import {
  PRODUCT_ANALYTICS_PERMISSION,
  PRODUCT_BALANCES_PERMISSION,
  PRODUCT_EDIT_PERMISSION,
  PRODUCT_MOVEMENT_PERMISSION,
  PRODUCT_STORAGE_HISTORY_PERMISSION,
  PRODUCT_WRITE_OFF_PERMISSION,
} from '../permissions'
import './products.css'
import '../../../shared/ui/selection-surface.css'
import { ProductActionDrawer } from './ProductDetailPage'

const InformationalMovementPanel = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementSecondaryPanels').then((module) => ({
    default: module.InformationalMovementPanel,
  })),
)
const LazyProductFileUploadModal = lazy(() =>
  import('../components/ProductImportModals').then((module) => ({
    default: module.ProductFileUploadModal,
  })),
)
const LazyProductPlacementStorageUploadModal = lazy(() =>
  import('../components/ProductImportModals').then((module) => ({
    default: module.ProductPlacementStorageUploadModal,
  })),
)
const LazyProductUploadDocumentModal = lazy(() =>
  import('../components/ProductImportModals').then((module) => ({
    default: module.ProductUploadDocumentModal,
  })),
)
const LazyProductRelatedProductsTab = lazy(() =>
  import('./ProductInlineSecondaryTabs').then((module) => ({
    default: module.ProductRelatedProductsTab,
  })),
)
const LazyProductInlineMovementsTab = lazy(() =>
  import('./ProductInlineSecondaryTabs').then((module) => ({
    default: module.ProductInlineMovementsTab,
  })),
)

const PAGE_SIZE = 20
const VIRTUAL_PAGE_SIZE = 10
// The server-driven menu links the «Весь асортимент» tab to /products?netId=assortment.
// "assortment" is a tab sentinel, NOT a product NetUid, so it must not be treated as a
// product deep-link (which would fail with «Товар не знайдено»).
const ROUTE_ASSORTMENT_SENTINEL = 'assortment'
const SEARCH_DEBOUNCE_MS = 250
const DETAIL_LOAD_DEBOUNCE_MS = 250
const DEFAULT_SEARCH_MODE: ProductSearchMode = '5'
const DEFAULT_SORT_MODE: ProductSortMode = '2'
const noProductSiblingCards: ProductSiblingCard[] = []

const SEARCH_MODE_OPTION_VALUES: ProductSearchMode[] = ['0', '1', '2', '3', '4', '5']
const SORT_MODE_OPTION_VALUES: ProductSortMode[] = ['0', '1', '2']
const SEARCH_MODE_LABELS: Record<ProductSearchMode, string> = {
  '0': 'Код виробника',
  '1': 'Оригінальний / кросс номер',
  '2': 'Розмір',
  '3': 'Назва',
  '4': 'Опис',
  '5': 'Всі',
}
const SORT_MODE_LABELS: Record<ProductSortMode, string> = {
  '0': 'Топові',
  '1': 'Код виробника',
  '2': 'Назва',
}
const PRODUCT_UPLOAD_DOCUMENT_PERMISSION = PermissionKeys.ProductsAssortment.Document.Upload

type CarouselMode = 'search' | 'selection'
type ProductSiblingCardsState = {
  cards: ProductSiblingCard[]
  productNetId: string
}

export function ProductsPage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.ProductsAssortment.Page.View} fallback={<ProductsPermissionDeniedAlert />}>
      <ProductsPageContent />
    </PermissionGate>
  )
}

function ProductsPermissionDeniedAlert() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати весь асортимент.')}
    </Alert>
  )
}

function ProductsPageContent() {
  const { t } = useI18n()
  const [urlSearchParams, setUrlSearchParams] = useSearchParams()
  const rawRouteProductNetId = urlSearchParams.get('netId')?.trim() || ''
  // Ignore the «Весь асортимент» tab sentinel so the page opens in its normal search-ready
  // state instead of trying to load a product named "assortment".
  const routeProductNetId = rawRouteProductNetId === ROUTE_ASSORTMENT_SENTINEL ? '' : rawRouteProductNetId
  const [topProducts, setTopProducts] = useValueState<Product[]>([])
  const [bottomProducts, setBottomProducts] = useValueState<Product[]>([])
  const [routeLoadedProduct, setRouteLoadedProduct] = useState<Product | undefined>(undefined)
  const [selectedProduct, setSelectedProduct] = useValueState<Product | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [hasRequestedProducts, setHasRequestedProducts] = useValueState(false)
  const [isVirtualLoad, setVirtualLoad] = useValueState(false)
  const [loadedProductsCount, setLoadedProductsCount] = useValueState(0)
  const [carouselMode, setCarouselMode] = useValueState<CarouselMode>('search')
  const [searchDraft, setSearchDraft] = useValueState('')
  const [searchValue, setSearchValue] = useValueState('')
  const [searchMode, setSearchMode] = useValueState<ProductSearchMode>(DEFAULT_SEARCH_MODE)
  const [sortMode, setSortMode] = useValueState<ProductSortMode>(DEFAULT_SORT_MODE)
  const [activePanel, setActivePanel] = useValueState<ProductDetailPanel | null>(null)
  const [informationalDataOpened, setInformationalDataOpened] = useState(false)
  const [siblingCardsState, setSiblingCardsState] = useState<ProductSiblingCardsState>({ cards: noProductSiblingCards, productNetId: '' })
  const [siblingCounts, setSiblingCounts] = useState<Record<string, number>>({})
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [detailReloadKey, bumpDetailReloadKey] = useReducer((key: number) => key + 1, 0)
  const searchRequestRef = useRef(0)
  const routeProductRequestRef = useRef(0)
  const hasRouteSeededProductsRef = useRef(false)
  const selectedProductNetUid = selectedProduct?.NetUid?.trim() || ''
  const detailState = useProductDetailData(selectedProductNetUid || undefined, DETAIL_LOAD_DEBOUNCE_MS,
    routeLoadedProduct?.NetUid === selectedProductNetUid ? routeLoadedProduct : undefined)
  const refreshDetail = detailState.reload
  const reloadProductDetail = useCallback(() => {
    bumpDetailReloadKey()
    return refreshDetail()
  }, [refreshDetail])
  const productForView = detailState.product || selectedProduct
  const siblingCards = siblingCardsState.productNetId && siblingCardsState.productNetId === selectedProductNetUid
    ? siblingCardsState.cards
    : noProductSiblingCards

  // Retire the one-time route snapshot before rendering a different selection.
  if (routeLoadedProduct && routeLoadedProduct.NetUid !== selectedProductNetUid) setRouteLoadedProduct(undefined)

  const clearRouteProductParam = useCallback(() => {
    routeProductRequestRef.current += 1

    if (!routeProductNetId) {
      return
    }

    setUrlSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)

      nextParams.delete('netId')

      return nextParams
    }, { replace: true })
  }, [routeProductNetId, setUrlSearchParams])

  const openProductCard = useCallback((productNetId: string) => {
    const nextProductNetId = productNetId.trim()

    if (!nextProductNetId) {
      return
    }

    setUrlSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)

      nextParams.set('netId', nextProductNetId)

      return nextParams
    })
  }, [setUrlSearchParams])

  const loadSiblingCounts = useCallback((products: Product[]) => {
    const productNetIds = products.map((product) => product.NetUid?.trim() || '').filter(Boolean)
    const productKeys = productNetIds.map(getSiblingCountKey)

    if (productNetIds.length === 0) {
      return
    }

    getProductSiblingCounts(productNetIds)
      .then((counts) => {
        const countsByKey = new Map(counts.map((count) => [getSiblingCountKey(count.ProductNetId), count.SiblingCount]))

        setSiblingCounts((currentCounts) => {
          const nextCounts = { ...currentCounts }

          productKeys.forEach((productKey) => {
            nextCounts[productKey] = countsByKey.get(productKey) ?? 0
          })

          return nextCounts
        })
      })
      .catch(() => {
        setSiblingCounts((currentCounts) => {
          const nextCounts = { ...currentCounts }

          productKeys.forEach((productKey) => {
            delete nextCounts[productKey]
          })

          return nextCounts
        })
      })
  }, [])

  const applySearchResults = useCallback(
    (nextProducts: Product[]) => {
      setActivePanel(null)
      hasRouteSeededProductsRef.current = false

      if (nextProducts.length === 0) {
        setTopProducts([])
        setBottomProducts([])
        setSelectedProduct(null)
        setCarouselMode('search')
        setLoadedProductsCount(0)
        return
      }

      setLoadedProductsCount(nextProducts.length)

      if (nextProducts.length === 1) {
        const nextProduct = nextProducts[0]

        setTopProducts([])
        setBottomProducts(getNextSearchedProducts(nextProduct))
        setSelectedProduct(nextProduct)
        setCarouselMode('selection')
        return
      }

      const nextRails = splitProductSearchResults(nextProducts)

      setTopProducts(nextRails.topProducts)
      setBottomProducts(nextRails.bottomProducts)
      setSelectedProduct(null)
      setCarouselMode('search')
    },
    [
      setActivePanel,
      setBottomProducts,
      setCarouselMode,
      setLoadedProductsCount,
      setSelectedProduct,
      setTopProducts,
    ],
  )

  const loadProducts = useCallback(
    async ({
      append,
      limit,
      offset,
      searchMode: nextSearchMode,
      sortMode: nextSortMode,
      value,
    }: {
      append: boolean
      limit: number
      offset: number
      searchMode: ProductSearchMode
      sortMode: ProductSortMode
      value: string
    }) => {
      const requestId = ++searchRequestRef.current

      setLoading(true)
      setError(null)

      try {
        if (requestId !== searchRequestRef.current) {
          return
        }

        const nextProducts = await getProducts({
          limit,
          offset,
          searchMode: nextSearchMode,
          sortMode: nextSortMode,
          value,
        })

        if (requestId === searchRequestRef.current) {
          if (append) {
            setBottomProducts((currentProducts) => [...currentProducts, ...nextProducts])
            setLoadedProductsCount((currentCount) => currentCount + nextProducts.length)
            setVirtualLoad(false)
          } else {
            applySearchResults(nextProducts)
          }

          loadSiblingCounts(nextProducts)
        }
      } catch (loadError) {
        if (requestId === searchRequestRef.current) {
          setTopProducts([])
          setBottomProducts([])
          setSelectedProduct(null)
          setCarouselMode('search')
          setLoadedProductsCount(0)
          hasRouteSeededProductsRef.current = false
          setVirtualLoad(false)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити товари'))
        }
      } finally {
        if (requestId === searchRequestRef.current) {
          setLoading(false)
        }
      }
    },
    [
      applySearchResults,
      loadSiblingCounts,
      setBottomProducts,
      setCarouselMode,
      setError,
      setLoadedProductsCount,
      setLoading,
      setSelectedProduct,
      setTopProducts,
      setVirtualLoad,
      t,
    ],
  )

  useEffect(() => {
    if (!hasRequestedProducts) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      void loadProducts({
        append: false,
        limit: PAGE_SIZE,
        offset: 0,
        searchMode,
        sortMode,
        value: searchValue,
      })
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeoutId)
      // Retire the previous query immediately, before the next debounce starts.
      // Its single-result response must not replace the focused search input.
      searchRequestRef.current += 1
    }
  }, [hasRequestedProducts, loadProducts, reloadKey, searchValue, searchMode, sortMode])

  const routeLoadError = useEffectEvent((error: unknown) => error instanceof Error ? error.message : t('Не вдалося завантажити товар'))

  useEffect(() => {
    if (!routeProductNetId) {
      return
    }

    const requestId = ++routeProductRequestRef.current
    const controller = new AbortController()

    searchRequestRef.current += 1
    setLoading(true)
    setVirtualLoad(false)
    setError(null)

    async function loadRouteProduct() {
      if (requestId !== routeProductRequestRef.current) {
        return
      }

      try {
        const nextProduct = await getProductByNetId(routeProductNetId, controller.signal)

        if (requestId === routeProductRequestRef.current && !controller.signal.aborted) {
          setVirtualLoad(false)

          if (!nextProduct) {
            setTopProducts([])
            setBottomProducts([])
            setSelectedProduct(null)
            setActivePanel(null)
            setCarouselMode('search')
            setLoadedProductsCount(0)
            hasRouteSeededProductsRef.current = false
            setHasRequestedProducts(false)
            setSearchDraft('')
            setSearchValue('')
            // Unknown/invalid netId (e.g. ?netId=assortment) is not an error — just show the
            // empty "pick a product" state instead of a red "Товар не знайдено" alert.
            setError(null)
          } else {
            const nextSearchedProducts = getNextSearchedProducts(nextProduct)

            setTopProducts([])
            setBottomProducts(nextSearchedProducts)
            setLoadedProductsCount(1 + nextSearchedProducts.length)
            hasRouteSeededProductsRef.current = nextSearchedProducts.length > 0
            setRouteLoadedProduct(nextProduct)
            setSelectedProduct(nextProduct)
            setActivePanel(null)
            setCarouselMode('selection')
            setHasRequestedProducts(false)
            setSearchDraft('')
            setSearchValue('')
            setError(null)
            loadSiblingCounts(nextSearchedProducts)
          }
        }
      } catch (loadError) {
        if (requestId === routeProductRequestRef.current && !controller.signal.aborted) {
          setTopProducts([])
          setBottomProducts([])
          setSelectedProduct(null)
          setActivePanel(null)
          setCarouselMode('search')
          setLoadedProductsCount(0)
          hasRouteSeededProductsRef.current = false
          setHasRequestedProducts(false)
          setSearchDraft('')
          setSearchValue('')
          setError(routeLoadError(loadError))
        }
      } finally {
        if (requestId === routeProductRequestRef.current && !controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    void loadRouteProduct()
    return () => controller.abort()
  }, [
    loadSiblingCounts,
    routeProductNetId,
    setActivePanel,
    setBottomProducts,
    setCarouselMode,
    setError,
    setHasRequestedProducts,
    setLoadedProductsCount,
    setLoading,
    setSearchDraft,
    setSearchValue,
    setSelectedProduct,
    setTopProducts,
    setVirtualLoad,
  ])

  useEffect(() => {
    if (!selectedProductNetUid) {
      return
    }

    const productNetId = selectedProductNetUid
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      getProductSiblings(productNetId, controller.signal)
        .then((group) => {
          if (!controller.signal.aborted) setSiblingCardsState({ cards: group.Cards, productNetId })
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSiblingCardsState({ cards: noProductSiblingCards, productNetId })
          }
        })
    }, DETAIL_LOAD_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeoutId)
      controller.abort()
    }
  }, [detailReloadKey, selectedProductNetUid])

  function updateSearchDraft(nextValue: string) {
    clearRouteProductParam()
    hasRouteSeededProductsRef.current = false
    setSearchDraft(nextValue)
    setSearchValue(nextValue.trim())
    setHasRequestedProducts(true)
    setCarouselMode('search')
    setSelectedProduct(null)
    setActivePanel(null)
  }

  function commitSearch() {
    clearRouteProductParam()
    hasRouteSeededProductsRef.current = false
    setSearchValue(searchDraft.trim())
    setHasRequestedProducts(true)
    reload()
  }

  function resetSearch() {
    clearRouteProductParam()
    searchRequestRef.current += 1
    setTopProducts([])
    setBottomProducts([])
    setSelectedProduct(null)
    setError(null)
    setLoading(false)
    setVirtualLoad(false)
    hasRouteSeededProductsRef.current = false
    setLoadedProductsCount(0)
    setHasRequestedProducts(false)
    setCarouselMode('search')
    setSearchDraft('')
    setSearchValue('')
    setActivePanel(null)
  }

  function loadMoreProducts() {
    if ((!hasRequestedProducts && !hasRouteSeededProductsRef.current) || isLoading || isVirtualLoad) {
      return
    }

    setVirtualLoad(true)
    void loadProducts({
      append: true,
      limit: VIRTUAL_PAGE_SIZE,
      offset: loadedProductsCount,
      searchMode,
      sortMode,
      value: searchValue,
    })
  }

  function selectProduct(product: Product) {
    clearRouteProductParam()
    const productId = getProductIdentity(product)

    setTopProducts((currentProducts) => currentProducts.filter((item) => getProductIdentity(item) !== productId))
    setBottomProducts((currentProducts) => currentProducts.filter((item) => getProductIdentity(item) !== productId))
    setSelectedProduct(product)
    setActivePanel(null)
    setCarouselMode('selection')
    setSearchDraft('')
  }

  function selectRelatedProduct(product: Partial<Product>) {
    clearRouteProductParam()
    const netUid = product.NetUid?.trim()

    if (!netUid) {
      notifications.show({ color: 'yellow', message: t('Не вдалося відкрити повʼязаний товар') })
      return
    }

    const nextProduct = { ...product, NetUid: netUid } as Product

    hasRouteSeededProductsRef.current = false
    setTopProducts([])
    setBottomProducts(getNextSearchedProducts(nextProduct))
    setLoadedProductsCount(1)
    setSelectedProduct(nextProduct)
    setActivePanel(null)
    setCarouselMode('selection')
    setSearchDraft('')
  }

  function selectPreviousProduct() {
    clearRouteProductParam()
    const nextProduct = topProducts[topProducts.length - 1]

    if (!nextProduct) {
      return
    }

    if (selectedProduct) {
      setBottomProducts((currentProducts) => [selectedProduct, ...currentProducts])
    }

    setTopProducts((currentProducts) => currentProducts.slice(0, -1))
    setSelectedProduct(nextProduct)
    setActivePanel(null)
    setCarouselMode('selection')
    setSearchDraft('')
  }

  function selectNextProduct() {
    clearRouteProductParam()
    const nextProduct = bottomProducts[0]

    if (!nextProduct) {
      return
    }

    if (selectedProduct) {
      setTopProducts((currentProducts) => [...currentProducts, selectedProduct])
    }

    setBottomProducts((currentProducts) => currentProducts.slice(1))
    setSelectedProduct(nextProduct)
    setActivePanel(null)
    setCarouselMode('selection')
    setSearchDraft('')

    if (bottomProducts.length === 1) {
      loadMoreProducts()
    }
  }

  function returnToSearchMode() {
    // Esc returns to a clean, ready search row — reuse the proven reset path so the search and
    // the product-detail loading stay consistent (a partial reset left the next selection's
    // detail fetch stuck loading).
    resetSearch()
  }

  function handleCarouselKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // ↑/↓ and Esc are handled by the single global key listener below so they work regardless of
    // focus and never double-fire when the search input unmounts on the first product select.
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      commitSearch()
    }
  }

  // Arrow ↑/↓ switch the selected product with priority over the page scroll — even when the
  // carousel itself isn't focused. The carousel column has its own handler, so skip it there
  // (no double-fire) and skip real text fields/selects so arrows still move the caret/options.
  const selectPreviousProductRef = useRef(selectPreviousProduct)
  const selectNextProductRef = useRef(selectNextProduct)
  const returnToSearchModeRef = useRef(returnToSearchMode)
  const carouselModeRef = useRef(carouselMode)

  useEffect(() => {
    selectPreviousProductRef.current = selectPreviousProduct
    selectNextProductRef.current = selectNextProduct
    returnToSearchModeRef.current = returnToSearchMode
    carouselModeRef.current = carouselMode
  })

  useEffect(() => {
    const handleGlobalProductKeys = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown' && event.key !== 'Escape') {
        return
      }

      // Decide from the key's ORIGIN (event.target), not document.activeElement, so text controls
      // outside the product search keep their native keyboard behavior.
      const origin = event.target instanceof HTMLElement ? event.target : null
      const isSearchInput = origin ? Boolean(origin.closest('.product-assortment-search-input')) : false

      // Let text fields and Select dropdowns keep arrows/Esc for caret/options — except the carousel
      // search input, which navigates the product drum.
      if (!isSearchInput && isTextLikeKeyboardTarget(origin)) {
        return
      }

      if (event.key === 'Escape') {
        // In search mode, Escape inside the drum search should keep focus. The field unmounts
        // after a product is selected, so this branch never blocks the selection-mode reset.
        if (isSearchInput) {
          event.preventDefault()
          return
        }

        // Esc returns to the search row — only from selection mode, and never while a modal/drawer
        // is open (there Esc must close the dialog instead).
        if (carouselModeRef.current !== 'selection') {
          return
        }

        if (document.querySelector('[role="dialog"]')) {
          return
        }

        event.preventDefault()
        returnToSearchModeRef.current()
        return
      }

      event.preventDefault()

      if (event.key === 'ArrowUp') {
        selectPreviousProductRef.current()
      } else {
        selectNextProductRef.current()
      }
    }

    document.addEventListener('keydown', handleGlobalProductKeys)

    return () => document.removeEventListener('keydown', handleGlobalProductKeys)
  }, [])

  function handleProductSaved(nextProduct: Product | null) {
    if (nextProduct) {
      if (detailState.setProduct(nextProduct)) setSelectedProduct(nextProduct)
      return
    }

    reloadProductDetail()
  }

  function handleAssortmentUploadSuccess() {
    hasRouteSeededProductsRef.current = false
    setHasRequestedProducts(true)
    reload()

    if (selectedProductNetUid) {
      reloadProductDetail()
    }
  }

  const retryReservation = detailState.retryReservation
  const handleRealtimeProductUpdate = useCallback((payload: unknown) => {
    if (isProductRealtimePayloadForProduct(payload, productForView || selectedProduct)) {
      void retryReservation()
    }
  }, [productForView, retryReservation, selectedProduct])

  useRealtimeEvent(realtimeEvents.productReservationUpdated, handleRealtimeProductUpdate)

  const handleOpenInformationalData = useCallback(() => {
    setInformationalDataOpened(true)
  }, [])
  const handleClosePanel = useCallback(() => {
    setActivePanel(null)
  }, [setActivePanel])

  return (
    <Stack gap={8} className="products-page">
      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      <Box className="product-assortment-shell console-table-shell" onKeyDown={handleCarouselKeyDown}>
        <ProductAssortmentFilterBar
          isLoading={isLoading || detailState.isLoading}
          searchMode={searchMode}
          sortMode={sortMode}
          onRefresh={selectedProductNetUid ? reloadProductDetail : commitSearch}
          onOpenInformationalData={handleOpenInformationalData}
          onSearchModeChange={setSearchMode}
          onSortModeChange={setSortMode}
          productActions={productForView ? (
            <ProductInlineActions
              analyticsDisabled={getProductAnalyticsId(productForView) === null}
              disabled={detailState.isLoading}
              onOpenPanel={setActivePanel}
            />
          ) : null}
        />

        <Box className="product-assortment-workspace console-table-body">
          <ProductAssortmentCarousel
            bottomProducts={bottomProducts}
            isLoading={isLoading}
            isSelectionMode={carouselMode === 'selection'}
            isVirtualLoad={isVirtualLoad}
            searchDraft={searchDraft}
            selectedProduct={selectedProduct}
            siblingCounts={siblingCounts}
            topProducts={topProducts}
            onSearchDraftChange={updateSearchDraft}
            onSelectProduct={selectProduct}
            onUploadSuccess={handleAssortmentUploadSuccess}
          />

          <ProductInlineView
            detailError={detailState.error}
            isLoading={detailState.isLoading && !detailState.product}
            product={productForView}
            reservation={detailState.reservation}
            reservationError={detailState.reservationError}
            reservationLoading={detailState.reservationLoading}
            onRetryReservation={detailState.retryReservation}
            onOpenPanel={setActivePanel}
            onProductChanged={handleProductSaved}
            priceRefreshKey={detailReloadKey}
            onSelectRelatedProduct={selectRelatedProduct}
            siblingCards={siblingCards}
            onOpenProductCard={openProductCard}
          />
        </Box>
      </Box>

      {productForView ? (
        <ProductActionDrawer
          activePanel={activePanel}
          product={productForView}
          siblingCards={siblingCards}
          onClose={handleClosePanel}
          onProductSaved={handleProductSaved}
          onReload={reloadProductDetail}
        />
      ) : null}
      <AppDrawer
        opened={informationalDataOpened}
        position="right"
        size="min(1480px, 98vw)"
        title={t('Контроль складських даних')}
        onClose={() => setInformationalDataOpened(false)}
      >
        {informationalDataOpened ? (
          <Suspense fallback={<Loader size="sm" />}>
            <PermissionGate permissionKey={PRODUCT_MOVEMENT_PERMISSION}>
              <InformationalMovementPanel
                active
                allowAllProducts
                product={selectedProduct || undefined}
                requestPath="/consignments/info/assortment/movement/informational/filtered"
              />
            </PermissionGate>
          </Suspense>
        ) : null}
      </AppDrawer>
    </Stack>
  )
}

const ProductAssortmentFilterBar = memo(function ProductAssortmentFilterBar({
  isLoading,
  onOpenInformationalData,
  onRefresh,
  onSearchModeChange,
  onSortModeChange,
  productActions,
  searchMode,
  sortMode,
}: {
  isLoading: boolean
  onOpenInformationalData: () => void
  onRefresh: () => void
  onSearchModeChange: (mode: ProductSearchMode) => void
  onSortModeChange: (mode: ProductSortMode) => void
  productActions: ReactNode
  searchMode: ProductSearchMode
  sortMode: ProductSortMode
}) {
  const { t } = useI18n()
  const searchModeData = useMemo(
    () => SEARCH_MODE_OPTION_VALUES.map((value) => ({ label: t(SEARCH_MODE_LABELS[value]), value })),
    [t],
  )
  const sortModeData = useMemo(
    () => SORT_MODE_OPTION_VALUES.map((value) => ({ label: t(SORT_MODE_LABELS[value]), value })),
    [t],
  )

  return (
    <Box className="app-filter-bar product-assortment-filter-scroll">
      <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-assortment-filter-row">
        <Select
          aria-label={t('Поле пошуку')}
          allowDeselect={false}
          className="product-assortment-filter-select"
          classNames={{ dropdown: 'product-assortment-filter-dropdown', option: 'product-assortment-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={searchModeData}
          label={t('Поле пошуку')}
          value={searchMode}
          onChange={(value) => onSearchModeChange((value as ProductSearchMode) || DEFAULT_SEARCH_MODE)}
        />
        <Select
          aria-label={t('Сортування')}
          allowDeselect={false}
          className="product-assortment-filter-select"
          classNames={{ dropdown: 'product-assortment-filter-dropdown', option: 'product-assortment-filter-option' }}
          comboboxProps={{ width: 'max-content', position: 'bottom-start' }}
          data={sortModeData}
          label={t('Сортування')}
          value={sortMode}
          onChange={(value) => onSortModeChange((value as ProductSortMode) || DEFAULT_SORT_MODE)}
        />
        <div className="app-filter-actions">
          <PermissionGate permissionKey={PRODUCT_MOVEMENT_PERMISSION}>
            <Button aria-label={t('Контроль складських даних')} variant="default" size="sm" leftSection={<TriangleAlert size={16} />} onClick={onOpenInformationalData}>
              {t('Контроль даних')}
            </Button>
          </PermissionGate>

          <Button aria-label={t('Оновити')} variant="default" size="sm" leftSection={<RefreshCw size={16} />} loading={isLoading} onClick={onRefresh}>
            {t('Оновити')}
          </Button>
        </div>
        <div className="product-assortment-primary-actions">{productActions}</div>
      </Group>
    </Box>
  )
})

const ProductAssortmentCarousel = memo(function ProductAssortmentCarousel({
  bottomProducts,
  isLoading,
  isSelectionMode,
  isVirtualLoad,
  onSearchDraftChange,
  onSelectProduct,
  onUploadSuccess,
  searchDraft,
  selectedProduct,
  siblingCounts,
  topProducts,
}: {
  bottomProducts: Product[]
  isLoading: boolean
  isSelectionMode: boolean
  isVirtualLoad: boolean
  onSearchDraftChange: (value: string) => void
  onSelectProduct: (product: Product) => void
  onUploadSuccess: () => void
  searchDraft: string
  selectedProduct: Product | null
  siblingCounts: Record<string, number>
  topProducts: Product[]
}) {
  const { t } = useI18n()

  return (
    <Box className="product-assortment-column" role="region">
      <Box className="product-assortment-carousel-header">
        <ProductUploadDocumentToolbar product={selectedProduct} onUploadSuccess={onUploadSuccess} />
      </Box>

      <Box className={`product-assortment-carousel ${isSelectionMode ? 'is-selection-mode' : ''}`}>
      <Box className="product-assortment-rail product-assortment-rail-top">
        {isLoading && !isVirtualLoad ? (
          <Stack gap={12} justify="flex-end" h="100%" p="xs">
            {Array.from({ length: 6 }, (_, index) => (
              <Box key={index}>
                <Skeleton height={11} mb={8} radius="sm" width="45%" />
                <Skeleton height={10} radius="sm" width="75%" />
              </Box>
            ))}
          </Stack>
        ) : (
          topProducts.slice(-10).map((product) => (
            <ProductCarouselRow
              key={getProductRowKey(product)}
              product={product}
              siblingCount={siblingCounts[getSiblingCountKey(product.NetUid)]}
              onSelect={onSelectProduct}
            />
          ))
        )}
      </Box>

      <Box className="product-assortment-drum">
        {isSelectionMode && selectedProduct ? (
          <button
            type="button"
            aria-label={selectedProduct.VendorCode?.trim()
              ? `${t('Скопіювати код')}: ${getProductCode(selectedProduct)}`
              : `${getProductCode(selectedProduct)}: ${getProductTitle(selectedProduct)}`}
            className="product-assortment-selected app-selection-surface"
            data-selected="true"
            disabled={!selectedProduct.VendorCode?.trim()}
            title={selectedProduct.VendorCode?.trim() ? t('Скопіювати код') : undefined}
            onClick={() => {
              const vendorCode = selectedProduct.VendorCode?.trim()
              if (vendorCode) copyToClipboard(vendorCode)
            }}
          >
            <span className="app-selection-surface__marker" aria-hidden="true" />
            <BoxIcon className="product-carousel-product-icon" size={18} strokeWidth={1.7} aria-hidden="true" />
            <span className="product-carousel-row-body">
              <span className="product-assortment-selected-code" data-code-missing={!selectedProduct.VendorCode?.trim() || undefined}>
                <TableChip tone="product" value={getProductCode(selectedProduct)} />
                {isCriticalProductTop(selectedProduct.Top) && <TableChip tone="danger" value={selectedProduct.Top} />}
              </span>
              <span className="product-carousel-name-line">
                <span className="product-assortment-selected-name">{getProductTitle(selectedProduct)}</span>
              </span>
            </span>
          </button>
        ) : (
          <TextInput
            autoFocus
            aria-label={t('Введіть товар')}
            className="product-assortment-search-input"
            placeholder={t('Пошук товару')}
            size="md"
            value={searchDraft}
            onChange={(event) => onSearchDraftChange(event.currentTarget.value)}
          />
        )}
      </Box>

      <Box className="product-assortment-rail product-assortment-rail-bottom">
        {bottomProducts.slice(0, 10).map((product) => (
          <ProductCarouselRow
            key={getProductRowKey(product)}
            product={product}
            siblingCount={siblingCounts[getSiblingCountKey(product.NetUid)]}
            onSelect={onSelectProduct}
          />
        ))}
        {isVirtualLoad ? (
          <Box p="xs">
            <Skeleton height={11} mb={8} radius="sm" width="45%" />
            <Skeleton height={10} radius="sm" width="75%" />
          </Box>
        ) : null}
      </Box>
      </Box>
    </Box>
  )
})

const ProductCarouselRow = memo(function ProductCarouselRow({
  onSelect,
  product,
  siblingCount,
}: {
  onSelect: (product: Product) => void
  product: Product
  siblingCount?: number
}) {
  return (
    <button
      type="button"
      className="product-carousel-row app-selection-surface"
      onClick={() => onSelect(product)}
    >
      <BoxIcon className="product-carousel-product-icon" size={18} strokeWidth={1.7} aria-hidden="true" />
      <span className="product-carousel-row-body">
        <span className="product-carousel-row-code" data-code-missing={!product.VendorCode?.trim() || undefined}>
          <TableChip tone="product" value={getProductCode(product)} />
          {isCriticalProductTop(product.Top) && <TableChip tone="danger" value={product.Top} />}
        </span>
        <span className="product-carousel-name-line">
          <span className="product-carousel-row-name">{getProductTitle(product)}</span>
          <ProductSiblingCountMarker siblingCount={siblingCount} />
        </span>
      </span>
    </button>
  )
})

const ProductInlineView = memo(function ProductInlineView({
  detailError,
  isLoading,
  onOpenPanel,
  onOpenProductCard,
  onProductChanged,
  priceRefreshKey,
  onSelectRelatedProduct,
  product,
  reservation,
  reservationError,
  reservationLoading,
  onRetryReservation,
  siblingCards,
}: {
  detailError: string | null
  isLoading: boolean
  onOpenPanel: (panel: ProductDetailPanel) => void
  onOpenProductCard: (productNetId: string) => void
  onProductChanged: (product: Product | null) => void
  priceRefreshKey: number
  onSelectRelatedProduct: (product: Partial<Product>) => void
  product: Product | null
  reservation: ProductReservation
  reservationError: string | null
  reservationLoading: boolean
  onRetryReservation: () => Promise<void>
  siblingCards: ProductSiblingCard[]
}) {
  const { t } = useI18n()
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null)

  if (!product) {
    return (
      <Box className="product-inline-view product-inline-view-empty">
        <Text c="dimmed" size="sm">{t('Оберіть товар у барабанчику')}</Text>
      </Box>
    )
  }

  if (isLoading) {
    return <ProductInlineViewSkeleton />
  }

  const mainImage = getProductMainImage(product)
  const productImages = product.ProductImages?.filter((image) => image.ImageUrl && !image.Deleted) || []
  const prices = product.CalculatedPrices || []

  return (
    <Box className="product-inline-view">
      <Box className="product-inline-content">
      <Group align="flex-start" justify="space-between" gap="sm" wrap="nowrap" className="product-inline-title">
        <Box className="product-inline-title-text">
          <Text component="span" fw={800} className="product-inline-code" data-code-missing={!product.VendorCode?.trim() || undefined}>
            {getProductCode(product)}
          </Text>
          <Tooltip label={getProductTitle(product)} multiline maw={420} withinPortal>
            <Text component="span" fw={650} truncate className="product-inline-name">{getProductTitle(product)}</Text>
          </Tooltip>
          <Tooltip label={t('Скопіювати артикул і назву')} withinPortal>
            <ActionIcon
              aria-label={t('Скопіювати артикул і назву')}
              color="gray"
              size={32}
              variant="subtle"
              style={{ flexShrink: 0, alignSelf: 'center' }}
              onClick={() => copyToClipboard([product.VendorCode?.trim(), getProductTitle(product)].filter(Boolean).join(' '))}
            >
              <Copy size={16} aria-hidden="true" />
            </ActionIcon>
          </Tooltip>
        </Box>

      </Group>

      <ProductSiblingCardsNotice cards={siblingCards} currentProductNetId={product.NetUid} onSelectCard={onOpenProductCard} />

      {detailError && (
        <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {detailError}
        </Alert>
      )}

      <Box className="product-inline-main">
        <Box className="product-inline-info">
          <Box
            className="product-inline-image"
            role={mainImage?.ImageUrl ? 'button' : undefined}
            tabIndex={mainImage?.ImageUrl ? 0 : undefined}
            onClick={() => mainImage?.ImageUrl ? setPreviewImageUrl(mainImage.ImageUrl || null) : onOpenPanel('images')}
            onKeyDown={(event) => {
              if (mainImage?.ImageUrl && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault()
                setPreviewImageUrl(mainImage.ImageUrl || null)
              }
            }}
          >
            {mainImage?.ImageUrl ? (
              <Image decoding="async" fetchPriority="high" src={mainImage.ImageUrl} alt={getProductTitle(product)} fit="contain" h="100%" w="100%" />
            ) : (
              <Package size={42} strokeWidth={1.5} />
            )}
          </Box>
          {productImages.length > 1 ? (
            <Group gap={8} className="product-inline-thumbs">
              {productImages.slice(0, 8).map((image, index) => (
                <button
                  type="button"
                  className="product-inline-thumb"
                  key={`${image.NetUid || image.ImageUrl || index}`}
                  onClick={() => setPreviewImageUrl(toProxiedAssetUrl(image.ImageUrl) || null)}
                >
                  <Image loading="lazy" decoding="async" src={toProxiedAssetUrl(image.ImageUrl)} alt={image.FileName || getProductTitle(product)} fit="cover" h="100%" w="100%" />
                </button>
              ))}
            </Group>
          ) : null}
          <ShopImageGallery vendorCode={product.VendorCode} onImageClick={setPreviewImageUrl} />
        </Box>

        <Box className="product-inline-description">
          <InfoBlock label="Опис" value={product.DescriptionUA || product.Description} wide />
          <InfoBlock label="Нотатки" value={product.NotesUA || product.Notes} wide />
          <InfoBlock chip={isCriticalProductTop(product.Top) ? 'danger' : undefined} label="Top" value={product.Top} />
          <InfoBlock mono label="Вага" value={formatAmount(product.Weight)} />
          <InfoBlock chip="warning" chipEmpty label="Розмір" value={product.Size} />
          <InfoBlock mono label="Об'єм" value={product.Volume} />
          <InfoBlock mono label="Норма пакування" value={product.OrderStandard} />
          <InfoBlock mono label="Пакування" value={product.PackingStandard} />
          <InfoBlock chip="warning" mono label="Оригінальний номер" value={getProductMainOriginalNumber(product)} />
          <InfoBlock label="Синоніми UA" value={product.SynonymsUA} />
          <InfoBlock chip="product" label="Група товару" value={getProductGroupNames(product)} />
          <InfoBlock chip="neutral" label="Одиниця" value={product.MeasureUnit?.Name} />
        </Box>

        <Box className="product-inline-prices">
          <ProductPriceSourcePanel key={product.NetUid} effectivePrices={prices} productNetId={product.NetUid} refreshKey={priceRefreshKey} />
          <Group gap="xs" mt={8}>
            <Badge className={`app-role-pill ${product.IsForZeroSale ? 'is-green' : 'is-gray'}`} variant="light">{t('Нульовий продаж')}</Badge>
            <Badge className={`app-role-pill ${product.IsForSale ? 'is-green' : 'is-gray'}`} variant="light">{t('Продаж')}</Badge>
            <Badge className={`app-role-pill ${product.IsForWeb ? 'is-green' : 'is-gray'}`} variant="light">{t('Сайт')}</Badge>
          </Group>
        </Box>
      </Box>

      <Box className="product-inline-stock-bar">
        <ProductStockSummary
          combinedStockQty={hasProductSiblingCards(siblingCards) ? getProductSiblingCardsTotals(siblingCards).stockQty : undefined}
          product={product}
          reservation={reservation}
          reservationError={reservationError}
          reservationLoading={reservationLoading}
          onRetryReservation={onRetryReservation}
          onProductSaved={onProductChanged}
        />
      </Box>

      <ProductInlineTabs product={product} siblingCards={siblingCards} onProductChanged={onProductChanged} onSelectRelatedProduct={onSelectRelatedProduct} />
      <ProductImageViewerModal
        imageUrl={previewImageUrl}
        title={getProductTitle(product)}
        onClose={() => setPreviewImageUrl(null)}
      />
      </Box>
    </Box>
  )
})

/* Shimmer placeholder mirroring the inline-view layout (title / image / info grid /
   prices / stock bar / tabs) — shown while the product detail loads instead of
   "Завантаження…" texts, so the panel keeps its shape and nothing jumps. */
function ProductInlineViewSkeleton() {
  return (
    <Box aria-busy className="product-inline-view">
      <Group align="flex-start" justify="space-between" gap="sm" wrap="nowrap" className="product-inline-title">
        <Group gap={8} wrap="nowrap" style={{ flex: 1, minWidth: 0 }}>
          <Skeleton height={24} radius="sm" width={130} />
          <Skeleton height={20} radius="sm" width="min(340px, 40%)" />
        </Group>
        <Group gap="xs" wrap="nowrap">
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton height={36} key={index} radius="sm" width={36} />
          ))}
        </Group>
      </Group>

      <Box className="product-inline-main">
        <Box className="product-inline-info">
          <Skeleton height={190} radius="md" />
        </Box>
        <Box className="product-inline-description">
          {Array.from({ length: 12 }, (_, index) => (
            <Box className="product-inline-info-block" key={index}>
              <Skeleton height={10} mb={8} radius="sm" width="55%" />
              <Skeleton height={14} radius="sm" width="80%" />
            </Box>
          ))}
        </Box>
        <Box className="product-inline-prices">
          <Stack gap={8}>
            {Array.from({ length: 9 }, (_, index) => (
              <Group gap="sm" key={index} wrap="nowrap">
                <Skeleton height={14} radius="sm" style={{ flex: 1 }} />
                <Skeleton height={14} radius="sm" width={80} />
                <Skeleton height={14} radius="sm" width={80} />
              </Group>
            ))}
          </Stack>
        </Box>
      </Box>

      <Box className="product-inline-stock-bar">
        <Group gap="xl" wrap="nowrap">
          {Array.from({ length: 5 }, (_, index) => (
            <Box key={index}>
              <Skeleton height={22} mb={8} radius="sm" width={64} />
              <Skeleton height={10} radius="sm" width={96} />
            </Box>
          ))}
        </Group>
      </Box>

      <Group gap="xs" mt="md">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton height={28} key={index} radius="xl" width={index === 0 ? 150 : 110} />
        ))}
      </Group>
      <Skeleton height={200} mt="sm" radius="md" />
    </Box>
  )
}

function ProductInlineActions({
  analyticsDisabled,
  disabled,
  onOpenPanel,
}: {
  analyticsDisabled: boolean
  disabled: boolean
  onOpenPanel: (panel: ProductDetailPanel) => void
}) {
  const { t } = useI18n()

  return (
    <Group gap="xs" justify="flex-end" wrap="nowrap" className="product-inline-actions">
      <PermissionGate permissionKey={PRODUCT_ANALYTICS_PERMISSION}>
        <Button
          aria-label={t('AI-аналітика товару')}
          disabled={disabled || analyticsDisabled}
          leftSection={<Sparkles fill="currentColor" size={16} strokeWidth={0} />}
          px="sm"
          size="xs"
          variant="filled"
          onClick={() => onOpenPanel('analytics')}
        >
          {t('AI-аналітика')}
        </Button>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
        <Button aria-label={t('Редагувати')} variant="default" size="sm" leftSection={<SquarePen size={16} />} disabled={disabled} onClick={() => onOpenPanel('edit')}>
          {t('Редагувати')}
        </Button>
      </PermissionGate>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <Button variant="default" size="sm" rightSection={<ChevronDown size={16} />} disabled={disabled}>{t('Ще')}</Button>
        </Menu.Target>
        <Menu.Dropdown>
          <PermissionGate permissionKey={PRODUCT_STORAGE_HISTORY_PERMISSION}>
            <Menu.Item leftSection={<History size={16} />} onClick={() => onOpenPanel('storage-history')}>{t('Історія місця зберігання')}</Menu.Item>
          </PermissionGate>
          <Menu.Item leftSection={<FileText size={16} />} onClick={() => onOpenPanel('specification')}>{t('Специфікація')}</Menu.Item>
          <Menu.Item leftSection={<ImageIcon size={16} />} onClick={() => onOpenPanel('images')}>{t('Зображення')}</Menu.Item>
          <PermissionGate permissionKey={PRODUCT_BALANCES_PERMISSION}>
            <Menu.Item leftSection={<Package size={16} />} onClick={() => onOpenPanel('remains')}>{t('Залишки по партіям')}</Menu.Item>
          </PermissionGate>
          <PermissionGate permissionKey={PRODUCT_MOVEMENT_PERMISSION}>
            <Menu.Item leftSection={<ArrowLeftRight size={16} />} onClick={() => onOpenPanel('movement')}>{t('Рух товару')}</Menu.Item>
          </PermissionGate>
          <PermissionGate permissionKey={PRODUCT_WRITE_OFF_PERMISSION}>
            <Menu.Item leftSection={<ClipboardList size={16} />} onClick={() => onOpenPanel('writeoff')}>{t('Правила списання')}</Menu.Item>
          </PermissionGate>
        </Menu.Dropdown>
      </Menu>
    </Group>
  )
}

function InfoBlock({
  chip,
  chipEmpty,
  danger,
  label,
  mono,
  value,
  wide,
}: {
  chip?: TableChipTone
  chipEmpty?: boolean
  danger?: boolean
  label: string
  mono?: boolean
  value?: ReactNode
  wide?: boolean
}) {
  const { t } = useI18n()

  const isPrimitive = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'

  return (
    <Box className={`product-inline-info-block ${wide ? 'is-wide' : ''}`}>
      <Text c="gray.8" size="xs">{t(label)}</Text>
      {chip && (chipEmpty || ((typeof value === 'string' || typeof value === 'number') && String(value).trim())) ? (
        <TableChip tone={chip} showEmpty={chipEmpty} value={typeof value === 'string' || typeof value === 'number' ? value : null} />
      ) : isPrimitive ? (
        <Text className={mono ? 'app-money' : undefined} c={danger ? 'red.7' : undefined} size="sm" fw={600}>{displayValue(value as boolean | number | string)}</Text>
      ) : (
        <Text c={danger ? 'red.7' : undefined} size="sm" fw={600} component="div">{value ?? '-'}</Text>
      )}
    </Box>
  )
}

const ProductInlineTabs = memo(function ProductInlineTabs({
  onProductChanged,
  onSelectRelatedProduct,
  product,
  siblingCards,
}: {
  onProductChanged: (product: Product | null) => void
  onSelectRelatedProduct: (product: Partial<Product>) => void
  product: Product
  siblingCards: ProductSiblingCard[]
}) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [activeTab, setActiveTab] = useState<ProductInlineTab>('numbers')
  const canViewMovement = hasPermission(PRODUCT_MOVEMENT_PERMISSION)

  return (
    <div className="product-inline-tabs">
      <div className="product-inline-tabs__tabs pill-tabs app-screen-tabs">
        {([
          { value: 'numbers', icon: Hash, label: t('Оригінальні номери') },
          { value: 'analogues', icon: ArrowLeftRight, label: t('Аналоги') },
          { value: 'components', icon: Layers, label: t('Комплектуючі') },
          ...(canViewMovement
            ? [
                { value: 'income', icon: ArrowDownLeft, label: t('Прихід') },
                { value: 'outcome', icon: ArrowUpRight, label: t('Розхід') },
              ] as const
            : []),
        ] as const).map((tab) => (
          <button
            key={tab.value}
            type="button"
            className={`pill-tab app-screen-tab${activeTab === tab.value ? ' is-active' : ''}`}
            aria-pressed={activeTab === tab.value}
            onClick={() => setActiveTab(tab.value)}
          >
            <tab.icon size={16} strokeWidth={1.8} />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="product-inline-tab-pane">
        {activeTab === 'numbers' && (
          <Box pt="sm">
            <ProductOriginalNumbersTab product={product} onProductChanged={onProductChanged} />
          </Box>
        )}
        {activeTab === 'analogues' && (
          <Box pt="sm">
            <Suspense fallback={null}>
              <LazyProductRelatedProductsTab
                emptyLabel={t('Аналогів не знайдено')}
                product={product}
                type="analogues"
                uploadButton={(
                  <ProductUploadDocumentButton
                    product={product}
                    type="analogues"
                    onProductChanged={onProductChanged}
                  />
                )}
                onProductChanged={onProductChanged}
                onSelectProduct={onSelectRelatedProduct}
              />
            </Suspense>
          </Box>
        )}
        {activeTab === 'components' && (
          <Box pt="sm">
            <Suspense fallback={null}>
              <LazyProductRelatedProductsTab
                emptyLabel={t('Комплектуючих не знайдено')}
                product={product}
                type="components"
                uploadButton={(
                  <ProductUploadDocumentButton
                    product={product}
                    type="components"
                    onProductChanged={onProductChanged}
                  />
                )}
                onProductChanged={onProductChanged}
                onSelectProduct={onSelectRelatedProduct}
              />
            </Suspense>
          </Box>
        )}
        {canViewMovement && activeTab === 'income' && (
          <Box pt={0}>
            <Suspense fallback={null}>
              <LazyProductInlineMovementsTab direction="income" product={product} siblingCards={siblingCards} />
            </Suspense>
          </Box>
        )}
        {canViewMovement && activeTab === 'outcome' && (
          <Box pt={0}>
            <Suspense fallback={null}>
              <LazyProductInlineMovementsTab direction="outcome" product={product} siblingCards={siblingCards} />
            </Suspense>
          </Box>
        )}
      </div>
    </div>
  )
})

type ProductInlineTab = 'numbers' | 'analogues' | 'components' | 'income' | 'outcome'

function ProductOriginalNumbersTab({
  onProductChanged,
  product,
}: {
  onProductChanged: (product: Product | null) => void
  product: Product
}) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const productNetUid = product.NetUid?.trim() || ''
  const originalNumbers = useMemo(() => getProductOriginalNumbers(product), [product])
  const codeInputRef = useRef<HTMLInputElement>(null)
  const [selectedNetUid, setSelectedNetUid] = useState<string | null>(null)
  const selectedItem = originalNumbers.find((item) => getProductOriginalNumberIdentity(item) === selectedNetUid) || null
  const [codeDraft, setCodeDraft] = useState('')
  const [isMainDraft, setMainDraft] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const normalizedCode = codeDraft.trim()
  const selectedCode = selectedItem ? getOriginalNumberText(selectedItem) : ''
  const isDuplicate = Boolean(normalizedCode)
    && originalNumbers.some((item) => (
      getOriginalNumberText(item).toLowerCase() === normalizedCode.toLowerCase()
      && getProductOriginalNumberIdentity(item) !== selectedNetUid
    ))
  const canSave = Boolean(productNetUid && normalizedCode && !isDuplicate && !isSaving)
  const canEditOriginalNumbers = hasPermission(PRODUCT_EDIT_PERMISSION)

  function selectOriginalNumber(item: ProductOriginalNumber) {
    setSelectedNetUid(getProductOriginalNumberIdentity(item))
    setCodeDraft(getOriginalNumberText(item))
    setMainDraft(Boolean(item.IsMainOriginalNumber))
    setError(null)
  }

  function resetForm() {
    setSelectedNetUid(null)
    setCodeDraft('')
    setMainDraft(false)
    setError(null)
  }

  function focusCodeInput() {
    window.setTimeout(() => codeInputRef.current?.focus(), 0)
  }

  function startNewOriginalNumber() {
    if (!canEditOriginalNumbers || isSaving) {
      return
    }

    resetForm()
    focusCodeInput()
  }

  function editSelectedOriginalNumber() {
    if (!canEditOriginalNumbers || !selectedItem || isSaving) {
      return
    }

    selectOriginalNumber(selectedItem)
    focusCodeInput()
  }

  function handleOriginalNumbersKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!canEditOriginalNumbers || isEditableKeyboardTarget(event.target)) {
      return
    }

    if (event.key === 'Insert') {
      event.preventDefault()
      startNewOriginalNumber()
    }

    if (event.key === 'F2') {
      event.preventDefault()
      editSelectedOriginalNumber()
    }

    if (event.key === 'Delete' && selectedItem) {
      event.preventDefault()
      void removeOriginalNumber(selectedItem)
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      resetForm()
    }
  }

  async function saveOriginalNumber() {
    if (!canSave) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextNumbers = selectedItem
        ? await updateProductOriginalNumber(productNetUid, {
            ...(selectedItem.OriginalNumber || {}),
            MainNumber: normalizedCode,
            Number: normalizedCode,
          }, isMainDraft)
        : await createProductOriginalNumber(productNetUid, normalizedCode, isMainDraft)

      applyOriginalNumbersResponse(product, nextNumbers, onProductChanged)
      notifications.show({
        color: 'green',
        message: selectedItem ? t('Оригінальний номер оновлено') : t('Оригінальний номер додано'),
      })
      resetForm()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти оригінальний номер'))
    } finally {
      setSaving(false)
    }
  }

  async function makeMainOriginalNumber(item: ProductOriginalNumber) {
    const originalNumber = item.OriginalNumber

    if (!productNetUid || !originalNumber?.NetUid || isSaving) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextNumbers = await updateProductOriginalNumber(productNetUid, originalNumber, true)

      applyOriginalNumbersResponse(product, nextNumbers, onProductChanged)
      notifications.show({ color: 'green', message: t('Основний оригінальний номер оновлено') })
      resetForm()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося оновити основний номер'))
    } finally {
      setSaving(false)
    }
  }

  async function removeOriginalNumber(item: ProductOriginalNumber) {
    const originalNumberNetUid = item.OriginalNumber?.NetUid?.trim()

    if (!productNetUid || !originalNumberNetUid || item.IsMainOriginalNumber || isSaving) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextNumbers = await deleteProductOriginalNumber(productNetUid, originalNumberNetUid)

      applyOriginalNumbersResponse(product, nextNumbers, onProductChanged)
      notifications.show({ color: 'green', message: t('Оригінальний номер видалено') })
      resetForm()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося видалити оригінальний номер'))
    } finally {
      setSaving(false)
    }
  }

  const makeMainRef = useRef(makeMainOriginalNumber)
  makeMainRef.current = makeMainOriginalNumber
  const removeOriginalRef = useRef(removeOriginalNumber)
  removeOriginalRef.current = removeOriginalNumber

  const numberColumns = useMemo<DataTableColumn<ProductOriginalNumber>[]>(() => [
    {
      id: 'number',
      header: t('Оригінальний номер'),
      minWidth: 200,
      accessor: (item) => getOriginalNumberText(item),
      cell: (item) => <TableChip tone="warning" value={displayValue(getOriginalNumberText(item))} />,
    },
    {
      id: 'main',
      header: t('Основний'),
      width: 120,
      minWidth: 96,
      align: 'center',
      enableSorting: false,
      cell: (item) =>
        item.IsMainOriginalNumber ? (
          <Badge className="app-role-pill is-green" size="xs" variant="light">
            {t('Основний')}
          </Badge>
        ) : null,
    },
    {
      id: 'actions',
      header: '',
      width: 96,
      minWidth: 80,
      align: 'right',
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      cell: (item) => (
        <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <TableRowAction
              action="set-primary"
              disabled={Boolean(item.IsMainOriginalNumber) || isSaving}
              label={t('Зробити основним')}
              onClick={() => {
                void makeMainRef.current(item)
              }}
            />
            <TableRowAction
              action="delete"
              disabled={Boolean(item.IsMainOriginalNumber) || isSaving}
              label={t('Видалити')}
              onClick={() => {
                void removeOriginalRef.current(item)
              }}
            />
          </Group>
        </PermissionGate>
      ),
    },
  ], [isSaving, t])

  return (
    <Stack className="product-inline-table-frame" gap={0} tabIndex={0} onKeyDown={handleOriginalNumbersKeyDown}>
      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      <div className="app-filter-bar product-original-number-toolbar">
        <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
          <Group className="product-original-number-form" align="end" gap="sm" wrap="nowrap">
            <TextInput
              ref={codeInputRef}
              className="product-original-number-input"
              label={t('Оригінальний номер')}
              value={codeDraft}
              error={isDuplicate ? t('Такий оригінальний номер вже існує') : undefined}
              onChange={(event) => setCodeDraft(event.currentTarget.value)}
            />
            <Checkbox
              checked={isMainDraft}
              className="product-original-number-main"
              label={t('Основний')}
              pb={8}
              onChange={(event) => setMainDraft(event.currentTarget.checked)}
            />
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={!canSave}
              leftSection={selectedItem ? <Save size={16} /> : <Plus size={16} />}
              loading={isSaving}
              onClick={saveOriginalNumber}
            >
              {selectedItem ? t('Зберегти') : t('Додати')}
            </Button>
            {selectedItem ? (
              <Button color="gray" disabled={isSaving} variant="light" onClick={resetForm}>
                {t('Скинути')}
              </Button>
            ) : null}
          </Group>
        </PermissionGate>

        <div className="product-original-number-upload">
          <ProductUploadDocumentButton
            product={product}
            type="originalNumbers"
            onProductChanged={onProductChanged}
          />
        </div>
      </div>

      {selectedCode ? (
        <Text c="dimmed" size="xs">
          {t('Вибрано')}: {selectedCode}
        </Text>
      ) : null}

      <DataTable
        columns={numberColumns}
        data={originalNumbers}
        emptyText={t('Номерів не знайдено')}
        getRowId={(item, index) => getProductOriginalNumberIdentity(item) || String(index)}
        maxHeight="320px"
        minWidth={360}
        rowClassName={(item) =>
          getProductOriginalNumberIdentity(item) === selectedNetUid ? 'is-selected' : undefined
        }
        showDensityToggle={false}
        showLayoutControls
        showToolbar={false}
        tableId="product-original-numbers"
        onRowClick={selectOriginalNumber}
      />
    </Stack>
  )
}

function ProductUploadDocumentToolbar({
  onUploadSuccess,
  product,
}: {
  onUploadSuccess: () => void
  product: Product | null
}) {
  const { t } = useI18n()
  const [uploadType, setUploadType] = useState<ProductRelatedUploadType | null>(null)
  const [productUploadOpened, setProductUploadOpened] = useState(false)
  const [storageUploadOpened, setStorageUploadOpened] = useState(false)
  const [storageCorrectionState, setStorageCorrectionState] = useState<ProductPlacementStorageCorrectionState>({
    rows: [],
    storageId: null,
  })
  const storageCorrectionRowsCount = storageCorrectionState.rows.length

  return (
    <>
      <PermissionGate permissionKey={PRODUCT_UPLOAD_DOCUMENT_PERMISSION}>
        <Menu position="bottom-start" shadow="md" width={240} withinPortal>
          <Menu.Target>
            <Button className="product-import-button" variant="default" size="xs" leftSection={<ExcelIcon size={18} />} rightSection={<ChevronDown size={13} />}>
              {t('Імпорт Excel')}
            </Button>
          </Menu.Target>
          <Menu.Dropdown className="product-import-menu">
            <Menu.Item leftSection={<Package size={16} strokeWidth={1.8} />} onClick={() => setProductUploadOpened(true)}>
              {t('Товари')}
            </Menu.Item>
            <Menu.Item leftSection={<ArrowLeftRight size={16} strokeWidth={1.8} />} onClick={() => setUploadType('analogues')}>
              {t('Аналоги')}
            </Menu.Item>
            <Menu.Item leftSection={<Layers size={16} strokeWidth={1.8} />} onClick={() => setUploadType('components')}>
              {t('Комплектуючі')}
            </Menu.Item>
            <Menu.Item leftSection={<Hash size={16} strokeWidth={1.8} />} onClick={() => setUploadType('originalNumbers')}>
              {t('Оригінальні номери')}
            </Menu.Item>
            <Menu.Item leftSection={<BoxIcon size={16} strokeWidth={1.8} />} onClick={() => setStorageUploadOpened(true)}>
              <Group gap="xs" justify="space-between" wrap="nowrap">
                <span>{t('Місце зберігання')}</span>
                {storageCorrectionRowsCount > 0 ? (
                  <Badge className="app-role-pill is-yellow" size="xs" variant="light">
                    {storageCorrectionRowsCount}
                  </Badge>
                ) : null}
              </Group>
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </PermissionGate>

      {productUploadOpened ? (
        <Suspense fallback={null}>
          <LazyProductFileUploadModal
            opened
            onClose={() => setProductUploadOpened(false)}
            onUploadSuccess={onUploadSuccess}
          />
        </Suspense>
      ) : null}

      {storageUploadOpened ? (
        <Suspense fallback={null}>
          <LazyProductPlacementStorageUploadModal
            correctionState={storageCorrectionState}
            opened
            onCorrectionStateChange={setStorageCorrectionState}
            onClose={() => setStorageUploadOpened(false)}
            onUploadSuccess={onUploadSuccess}
          />
        </Suspense>
      ) : null}

      {uploadType ? (
        <Suspense fallback={null}>
          <LazyProductUploadDocumentModal
            key={`${uploadType}-${product?.VendorCode || ''}`}
            opened
            product={product}
            type={uploadType}
            onClose={() => setUploadType(null)}
            onUploadSuccess={onUploadSuccess}
          />
        </Suspense>
      ) : null}
    </>
  )
}

function ProductUploadDocumentButton({
  onProductChanged,
  product,
  type,
}: {
  onProductChanged: (product: Product | null) => void
  product: Product
  type: ProductRelatedUploadType
}) {
  const { t } = useI18n()
  const [opened, setOpened] = useState(false)
  const labels = productUploadDocumentLabels[type]

  function openModal() {
    setOpened(true)
  }

  function closeModal() {
    setOpened(false)
  }

  return (
    <>
      <PermissionGate permissionKey={PRODUCT_UPLOAD_DOCUMENT_PERMISSION}>
        <Button size="xs" variant="outline" leftSection={<Upload size={16} />} onClick={openModal}>
          {t(labels.button)}
        </Button>
      </PermissionGate>

      {opened ? (
        <Suspense fallback={null}>
          <LazyProductUploadDocumentModal
            key={`${type}-${product.VendorCode || ''}`}
            opened
            product={product}
            type={type}
            onClose={closeModal}
            onUploadSuccess={() => onProductChanged(null)}
          />
        </Suspense>
      ) : null}
    </>
  )
}

function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()

  return target.isContentEditable || tagName === 'button' || tagName === 'input' || tagName === 'select' || tagName === 'textarea'
}

// Like isEditableKeyboardTarget but excludes buttons — used to let arrow keys move the caret/options
// inside real text fields and selects while still hijacking arrows everywhere else for product switching.
function isTextLikeKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()

  return target.isContentEditable || tagName === 'input' || tagName === 'select' || tagName === 'textarea'
}

function applyOriginalNumbersResponse(
  product: Product,
  nextNumbers: ProductOriginalNumber[],
  onProductChanged: (product: Product | null) => void,
) {
  if (nextNumbers.length === 0) {
    onProductChanged(null)
    return
  }

  onProductChanged({
    ...product,
    MainOriginalNumber: getMainOriginalNumberFromList(nextNumbers) || product.MainOriginalNumber,
    ProductOriginalNumbers: nextNumbers,
  })
}

function getMainOriginalNumberFromList(items: ProductOriginalNumber[]): string {
  const mainOriginalNumber = items.find((item) => item.IsMainOriginalNumber)?.OriginalNumber
    || items[0]?.OriginalNumber

  return mainOriginalNumber?.MainNumber?.trim() || mainOriginalNumber?.Number?.trim() || ''
}

function getProductOriginalNumberIdentity(item: ProductOriginalNumber): string {
  return String(item.NetUid || item.OriginalNumber?.NetUid || item.OriginalNumber?.MainNumber || item.OriginalNumber?.Number || 'original-number')
}

function getOriginalNumberText(item: ProductOriginalNumber): string {
  return item.OriginalNumber?.Number?.trim() || item.OriginalNumber?.MainNumber?.trim() || ''
}

function getProductRowKey(product: Product): string {
  return getProductIdentity(product)
}

function getProductIdentity(product: Product): string {
  return String(product.NetUid || product.Id || product.VendorCode || product.Name || 'product')
}

function getNextSearchedProducts(product: Product): Product[] {
  const nextProducts = (product as Product & { NextSearchedProducts?: Product[] }).NextSearchedProducts

  return Array.isArray(nextProducts) ? nextProducts : []
}

function copyToClipboard(value: string) {
  if (!value || !navigator.clipboard) {
    notifications.show({ color: 'red', message: translate('Не вдалося скопіювати') })

    return
  }

  void navigator.clipboard.writeText(value).then(
    () => notifications.show({ color: 'green', message: `${value} — ${translate('скопійовано')}` }),
    () => notifications.show({ color: 'red', message: translate('Не вдалося скопіювати') }),
  )
}

function getSiblingCountKey(productNetId?: string | null): string {
  return productNetId?.trim().toLowerCase() || ''
}
