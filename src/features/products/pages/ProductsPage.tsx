import { Alert, Box, Loader, Stack } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert } from 'lucide-react'
import { type KeyboardEvent, lazy, Suspense, useCallback, useEffect, useEffectEvent, useReducer, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { PermissionGate } from '../../auth/components/PermissionGate'
import {
  getProductByNetId,
  getProductSiblingCounts,
  getProductSiblings,
  getProducts,
} from '../api/productsApi'
import { getProductAnalyticsId } from '../components/ProductAnalyticsPanel'
import { ProductInlineActions, ProductInlineView } from '../components/ProductInlineDetailPanel'
import { type ProductDetailPanel } from '../components/ProductStockSummary'
import {
  ProductAssortmentCarousel,
  ProductAssortmentFilterBar,
  ProductUploadDocumentToolbar,
} from '../components/ProductsAssortmentHeader'
import { PRODUCT_MOVEMENT_PERMISSION } from '../permissions'
import type {
  Product,
  ProductSearchMode,
  ProductSortMode,
} from '../types'
import { useProductDetailData } from '../useProductDetailData'
import {
  isProductRealtimePayloadForProduct,
  splitProductSearchResults,
} from '../utils'
import {
  type CarouselMode,
  DEFAULT_SEARCH_MODE,
  DEFAULT_SORT_MODE,
  DETAIL_LOAD_DEBOUNCE_MS,
  getNextSearchedProducts,
  getProductIdentity,
  getSiblingCountKey,
  isTextLikeKeyboardTarget,
  noProductSiblingCards,
  PAGE_SIZE,
  type ProductSiblingCardsState,
  ROUTE_ASSORTMENT_SENTINEL,
  SEARCH_DEBOUNCE_MS,
  VIRTUAL_PAGE_SIZE,
} from '../utils/productsPageHelpers'
import { ProductActionDrawer } from './ProductDetailPage'
import './products.css'
import '../../../shared/ui/selection-surface.css'

const InformationalMovementPanel = lazy(() =>
  import('../../../shared/ui/product-movement-history/ProductMovementSecondaryPanels').then((module) => ({
    default: module.InformationalMovementPanel,
  })),
)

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
          uploadAction={<ProductUploadDocumentToolbar product={selectedProduct} onUploadSuccess={handleAssortmentUploadSuccess} />}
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
