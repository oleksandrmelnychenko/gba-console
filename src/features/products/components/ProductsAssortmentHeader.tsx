import { Badge, Box, Button, Group, Menu, Select, Skeleton, Stack, TextInput } from '@mantine/core'
import { ArrowLeftRight, Box as BoxIcon, ChevronDown, Hash, Layers, Package, RefreshCw, TriangleAlert, Upload } from 'lucide-react'
import { lazy, memo, type ReactNode, Suspense, useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { ExcelIcon } from '../../../shared/ui/ExcelIcon'
import { TableChip } from '../../../shared/ui/TableChip'
import { PermissionGate } from '../../auth/components/PermissionGate'
import {
  productUploadDocumentLabels,
  type ProductPlacementStorageCorrectionState,
} from '../components/productImportModalLabels'
import { ProductSiblingCountMarker } from '../components/ProductSiblingCards'
import { PRODUCT_MOVEMENT_PERMISSION } from '../permissions'
import type { Product, ProductRelatedUploadType, ProductSearchMode, ProductSortMode } from '../types'
import { getProductCode, getProductTitle, isCriticalProductTop } from '../utils'
import {
  copyToClipboard,
  DEFAULT_SEARCH_MODE,
  DEFAULT_SORT_MODE,
  getProductRowKey,
  getSiblingCountKey,
  PRODUCT_UPLOAD_DOCUMENT_PERMISSION,
  SEARCH_MODE_LABELS,
  SEARCH_MODE_OPTION_VALUES,
  SORT_MODE_LABELS,
  SORT_MODE_OPTION_VALUES,
} from '../utils/productsPageHelpers'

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

export const ProductAssortmentFilterBar = memo(function ProductAssortmentFilterBar({
  isLoading,
  onOpenInformationalData,
  onRefresh,
  onSearchModeChange,
  onSortModeChange,
  productActions,
  searchMode,
  sortMode,
  uploadAction,
}: {
  isLoading: boolean
  onOpenInformationalData: () => void
  onRefresh: () => void
  onSearchModeChange: (mode: ProductSearchMode) => void
  onSortModeChange: (mode: ProductSortMode) => void
  productActions: ReactNode
  searchMode: ProductSearchMode
  sortMode: ProductSortMode
  uploadAction: ReactNode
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
    <Box className="app-filter-bar app-filter-bar--compact product-assortment-filter-scroll">
      <Group align="center" gap={8} wrap="nowrap" className="app-filter-fields product-assortment-filter-row">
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
          {uploadAction}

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

export const ProductAssortmentCarousel = memo(function ProductAssortmentCarousel({
  bottomProducts,
  isLoading,
  isSelectionMode,
  isVirtualLoad,
  onSearchDraftChange,
  onSelectProduct,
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
  searchDraft: string
  selectedProduct: Product | null
  siblingCounts: Record<string, number>
  topProducts: Product[]
}) {
  const { t } = useI18n()

  return (
    <Box className="product-assortment-column" role="region">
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

export function ProductUploadDocumentToolbar({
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
            <Button className="product-import-button" variant="default" size="sm" leftSection={<ExcelIcon size={18} />} rightSection={<ChevronDown size={13} />}>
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

export function ProductUploadDocumentButton({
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
