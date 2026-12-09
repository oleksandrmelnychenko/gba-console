import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Image,
  Menu,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  CircleAlert,
  ClipboardList,
  Copy,
  FileText,
  Hash,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Package,
  Plus,
  Save,
  Sparkles,
  SquarePen,
} from 'lucide-react'
import { type KeyboardEvent, lazy, memo, type ReactNode, Suspense, useMemo, useRef, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip, type TableChipTone } from '../../../shared/ui/TableChip'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { toProxiedAssetUrl } from '../../../shared/url/proxiedAssetUrl'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  createProductOriginalNumber,
  deleteProductOriginalNumber,
  updateProductOriginalNumber,
} from '../api/productsApi'
import {
  PRODUCT_ANALYTICS_PERMISSION,
  PRODUCT_BALANCES_PERMISSION,
  PRODUCT_EDIT_PERMISSION,
  PRODUCT_MOVEMENT_PERMISSION,
  PRODUCT_STORAGE_HISTORY_PERMISSION,
  PRODUCT_WRITE_OFF_PERMISSION,
} from '../permissions'
import { getProductSiblingCardsTotals, hasProductSiblingCards } from '../productSiblings'
import type { Product, ProductOriginalNumber, ProductReservation, ProductSiblingCard } from '../types'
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
} from '../utils'
import {
  applyOriginalNumbersResponse,
  copyToClipboard,
  getOriginalNumberText,
  getProductOriginalNumberIdentity,
  isEditableKeyboardTarget,
  type ProductInlineTab,
} from '../utils/productsPageHelpers'
import { ProductPriceSourcePanel } from './ProductPriceSourcePanel'
import { ProductSiblingCardsNotice } from './ProductSiblingCards'
import { ProductImageViewerModal, ProductStockSummary, type ProductDetailPanel } from './ProductStockSummary'
import { ProductUploadDocumentButton } from './ProductsAssortmentHeader'
import { ShopImageGallery } from './ShopImageGallery'

const LazyProductRelatedProductsTab = lazy(() =>
  import('../pages/ProductInlineSecondaryTabs').then((module) => ({
    default: module.ProductRelatedProductsTab,
  })),
)
const LazyProductLinksTab = lazy(() =>
  import('../pages/ProductInlineSecondaryTabs').then((module) => ({
    default: module.ProductLinksTab,
  })),
)
const LazyProductInlineMovementsTab = lazy(() =>
  import('../pages/ProductInlineSecondaryTabs').then((module) => ({
    default: module.ProductInlineMovementsTab,
  })),
)

export const ProductInlineView = memo(function ProductInlineView({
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

export function ProductInlineActions({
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
          { value: 'links', icon: Link2, label: t('Звʼязки') },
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
        {activeTab === 'links' && (
          <Box pt="sm">
            <Suspense fallback={null}>
              <LazyProductLinksTab product={product} onSelectProduct={onSelectRelatedProduct} />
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

function ProductOriginalNumbersTab({
  onProductChanged,
  product,
}: {
  onProductChanged: (product: Product | null) => void
  product: Product
}) {
  const { t } = useI18n()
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
  const { hasPermission } = useAuth()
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
