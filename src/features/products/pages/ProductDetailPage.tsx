import { useProductImageDraft } from '../useProductImageDraft'
import { useProductDetailData } from '../useProductDetailData'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  FileInput,
  Group,
  Image,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DocumentDetailChip, DocumentDetailLayout, DocumentDetailRow, DocumentDetailSection } from '../../../shared/ui/document-detail/DocumentDetail'
import { notifications } from '@mantine/notifications'
import { ArrowLeft, ArrowLeftRight, CalendarDays, Check, CircleAlert, ClipboardList, FileText, History, Image as ImageIcon, Package, RefreshCw, Save, Sparkles, SquarePen, Trash2 } from 'lucide-react'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { type FormEvent, lazy, memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import './products.css'
import './product-detail-forms.css'
import { toProxiedAssetUrl } from '../../../shared/url/proxiedAssetUrl'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import {
  addProductSpecificationCode,
  updateProduct,
  updateProductWithImages,
} from '../api/productsApi'
import type {
  CalculatedProductPrice,
  Product,
  ProductSiblingCard,
  ProductSpecification,
} from '../types'
import {
  displayValue,
  formatAmount,
  formatPrice,
  getBooleanBadgeColor,
  getProductCode,
  getProductGroupNames,
  getProductMainImage,
  getProductMainOriginalNumber,
  getProductOriginalNumbers,
  getProductTitle,
  isProductRealtimePayloadForProduct,
} from '../utils'
import { getProductPriceBreakdown } from '../productPricing'
import { canEditNativeProductClassification } from '../productNativeClassification'
import {
  PRODUCT_ANALYTICS_PERMISSION,
  PRODUCT_AUDIT_PERMISSION,
  PRODUCT_BALANCES_PERMISSION,
  PRODUCT_EDIT_PERMISSION,
  PRODUCT_MOVEMENT_PERMISSION,
  PRODUCT_STORAGE_HISTORY_PERMISSION,
  PRODUCT_WRITE_OFF_PERMISSION,
} from '../permissions'
import { getProductAnalyticsId, ProductAnalyticsPanel } from '../components/ProductAnalyticsPanel'
import {
  ProductImageViewerModal,
  ProductStockSummary,
  type ProductDetailPanel,
} from '../components/ProductStockSummary'

export { ProductImageViewerModal, ProductStockSummary, type ProductDetailPanel }

const LazyProductAuditPanel = lazy(() =>
  import('./ProductDetailDrawerPanels').then((module) => ({ default: module.ProductAuditPanel })),
)
const LazyProductMovementPanel = lazy(() =>
  import('./ProductDetailDrawerPanels').then((module) => ({
    default: function ProductMovementSheet({ product, siblingCards }: { product: Product; siblingCards: ProductSiblingCard[] }) {
      const { ProductDataSheet, ProductMovementPanel } = module
      return (
        <ProductDataSheet className="product-movement-sheet" product={product}>
          <ProductMovementPanel product={product} siblingCards={siblingCards} />
        </ProductDataSheet>
      )
    },
  })),
)
const LazyProductRemainingsPanel = lazy(() =>
  import('./ProductDetailDrawerPanels').then((module) => ({
    default: function ProductRemainingsSheet({ product }: { product: Product }) {
      const { ProductConsignmentRemainingsPanel, ProductDataSheet } = module
      return (
        <ProductDataSheet product={product}>
          <ProductConsignmentRemainingsPanel product={product} />
        </ProductDataSheet>
      )
    },
  })),
)
const LazyProductStorageHistoryPanel = lazy(() =>
  import('./ProductDetailDrawerPanels').then((module) => ({
    default: function ProductStorageHistorySheet({ product }: { product: Product }) {
      const { ProductDataSheet, ProductStorageHistoryPanel } = module
      return (
        <ProductDataSheet product={product}>
          <ProductStorageHistoryPanel product={product} />
        </ProductDataSheet>
      )
    },
  })),
)
const LazyProductWriteOffRulesPanel = lazy(() =>
  import('./ProductDetailDrawerPanels').then((module) => ({
    default: function ProductWriteOffRulesSheet({ onChanged, product }: { onChanged: () => void; product: Product }) {
      const { ProductDataSheet, ProductWriteOffRulesPanel } = module
      return (
        <ProductDataSheet className="product-writeoff-sheet" product={product}>
          <ProductWriteOffRulesPanel product={product} onChanged={onChanged} />
        </ProductDataSheet>
      )
    },
  })),
)

const PRODUCT_IMAGE_ADD_PERMISSION = PermissionKeys.ProductsAssortment.Image.Upload
const PRODUCT_IMAGE_DELETE_PERMISSION = PermissionKeys.ProductsAssortment.Image.Delete
const PRODUCT_SPECIFICATION_CHANGE_PERMISSION = PermissionKeys.ProductsAssortment.Specification.Edit

type ProductSpecificationDraft = {
  CustomsValue: number | ''
  Duty: number | ''
  SpecificationCode: string
  VATValue: number | ''
}

type ProductEditForm = {
  NativeIsService: boolean | null
  Description: string
  DescriptionUA: string
  IsForSale: boolean
  IsForZeroSale: boolean
  Notes: string
  NotesUA: string
  OrderStandard: string
  PackingStandard: string
  Size: string
  SynonymsUA: string
  Top: string
  Volume: string
  Weight: number | null
}

const panelValues = new Set<ProductDetailPanel>([
  'analytics',
  'audit',
  'edit',
  'images',
  'movement',
  'remains',
  'specification',
  'storage-history',
  'writeoff',
])

const noProductSiblingCards: ProductSiblingCard[] = []

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export function ProductDetailPage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.ProductsAssortment.Page.View} fallback={<ProductPermissionDeniedAlert />}>
      <ProductDetailPageContent />
    </PermissionGate>
  )
}

function ProductDetailPageContent() {
  const { t } = useI18n()
  const { netId } = useParams<{ netId?: string }>()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { product, setProduct, reservation, reservationError, reservationLoading, error, isLoading, reload, retryReservation } = useProductDetailData(netId)
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null)
  const activePanel = useMemo(() => getPanelFromQuery(searchParams), [searchParams])

  useEffect(() => {
    if (searchParams.has('panel') && !activePanel) {
      setSearchParams((currentParams) => {
        const nextParams = new URLSearchParams(currentParams)
        nextParams.delete('panel')
        return nextParams
      }, { replace: true })
    }
  }, [activePanel, searchParams, setSearchParams])

  const mainImage = useMemo(() => getProductMainImage(product), [product])
  const originalNumbers = useMemo(() => getProductOriginalNumbers(product).slice(0, 8), [product])
  const prices = useMemo(() => product?.CalculatedPrices ?? [], [product])

  const openPanel = useCallback(
    (panel: ProductDetailPanel) => {
      setSearchParams((currentParams) => {
        const nextParams = new URLSearchParams(currentParams)
        nextParams.set('panel', panel)
        return nextParams
      })
    },
    [setSearchParams],
  )

  const closePanel = useCallback(() => {
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.delete('panel')
      return nextParams
    })
  }, [setSearchParams])

  const handleProductSaved = useCallback((nextProduct: Product | null) => {
    if (nextProduct) {
      setProduct(nextProduct)
      return
    }

    reload()
  }, [reload, setProduct])
  const handleRealtimeProductUpdate = useCallback((payload: unknown) => {
    if (isProductRealtimePayloadForProduct(payload, product || { NetUid: netId })) {
      reload()
    }
  }, [netId, product, reload])

  useRealtimeEvent(realtimeEvents.productReservationUpdated, handleRealtimeProductUpdate)

  if (!netId) {
    return <Navigate to="/products" replace />
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <Group align="flex-start" gap="sm" wrap="nowrap">
          <Tooltip label={t('Назад')}>
            <ActionIcon aria-label={t('Назад')} color="gray" variant="light" onClick={() => navigate('/products')}>
              <ArrowLeft size={18} />
            </ActionIcon>
          </Tooltip>
          <Box>
            <Text c={product && !product.VendorCode?.trim() ? 'dimmed' : undefined} fw={600} size="sm">
              {product ? getProductCode(product) : t('Товар')}
            </Text>
            <Text c="dimmed" size="sm">
              {product ? getProductTitle(product) : t('Завантаження')}
            </Text>
          </Box>
        </Group>
        <Group gap="xs" justify="flex-end">
          {product && (
            <ProductActionToolbar
              analyticsDisabled={getProductAnalyticsId(product) === null}
              openPanel={openPanel}
            />
          )}
          <Tooltip label={t('Оновити')}>
            <ActionIcon
              aria-label={t('Оновити')}
              color="gray"
              loading={isLoading}
              size={36}
              variant="light"
              onClick={() => reload()}
            >
              <RefreshCw size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>

      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      {!error && !isLoading && !product && (
        <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
          {t('Товар не знайдено')}
        </Alert>
      )}

      {product && (
        <>
          <SimpleGrid cols={{ base: 1, lg: 3 }} spacing="md">
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="sm">
                {mainImage?.ImageUrl ? (
                  <button
                    type="button"
                    style={{
                      background: 'transparent',
                      border: 0,
                      cursor: 'zoom-in',
                      padding: 0,
                      width: '100%',
                    }}
                    onClick={() => setPreviewImageUrl(mainImage.ImageUrl || null)}
                  >
                    <Image src={mainImage.ImageUrl} alt={getProductTitle(product)} radius="sm" fit="contain" h={220} />
                  </button>
                ) : (
                  <Box
                    h={220}
                    style={{
                      alignItems: 'center',
                      background: 'var(--mantine-color-gray-0)',
                      borderRadius: 'var(--mantine-radius-sm)',
                      display: 'flex',
                      justifyContent: 'center',
                    }}
                  >
                    <ImageIcon size={48} color="var(--mantine-color-gray-5)" />
                  </Box>
                )}
                <Group gap={8} wrap="wrap">
                  <Badge color={getBooleanBadgeColor(product.IsForSale)} variant="light">
                    {t('Для продажу')}
                  </Badge>
                  <Badge color={getBooleanBadgeColor(product.IsForWeb)} variant="light">
                    {t('Для сайту')}
                  </Badge>
                  <Badge color={getBooleanBadgeColor(product.IsForZeroSale)} variant="light">
                    {t('Нульовий продаж')}
                  </Badge>
                </Group>
              </Stack>
            </Card>

            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="xs">
                <Title order={4}>{t('Основне')}</Title>
                <InfoRow label="Код" value={getProductCode(product)} dimmed={!product.VendorCode?.trim()} />
                <InfoRow label="Назва" value={getProductTitle(product)} />
                <InfoRow label="Групи" value={getProductGroupNames(product)} />
                <InfoRow label="Оригінальний номер" value={getProductMainOriginalNumber(product)} />
                <InfoRow label="Одиниця" value={product.MeasureUnit?.Name} />
                <InfoRow label="Top" value={product.Top} />
              </Stack>
            </Card>

            <Card className="app-section-card" withBorder radius="md" padding="md">
              <ProductStockSummary
                product={product}
                reservation={reservation}
                reservationError={reservationError}
                reservationLoading={reservationLoading}
                onRetryReservation={retryReservation}
                onProductSaved={handleProductSaved}
              />
            </Card>
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="xs">
                <Title order={4}>{t('Опис')}</Title>
                <InfoRow label="Опис" value={product.DescriptionUA || product.Description} multiline />
                <InfoRow label="Нотатки" value={product.NotesUA || product.Notes} multiline />
                <InfoRow label="Синоніми UA" value={product.SynonymsUA} />
              </Stack>
            </Card>

            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="xs">
                <Title order={4}>{t('Параметри')}</Title>
                <InfoRow label="Вага" value={formatAmount(product.Weight)} />
                <InfoRow label="Розмір" value={product.Size} />
                <InfoRow label="Об'єм" value={product.Volume} />
                <InfoRow label="Норма пакування" value={product.OrderStandard} />
                <InfoRow label="Пакування" value={product.PackingStandard} />
                <InfoRow label="УКТЗЕД" value={product.UCGFEA} />
              </Stack>
            </Card>
          </SimpleGrid>

          <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="xs">
                <Title order={4}>{t('Ціни')}</Title>
                <InfoRow mono label="EUR" value={formatPrice(product.CurrentPrice)} />
                <InfoRow mono label="Локальна" value={formatPrice(product.CurrentLocalPrice)} />
                <InfoRow mono label="EUR перепродаж" value={formatPrice(product.CurrentPriceReSale)} />
                <InfoRow mono label="Локальна перепродаж" value={formatPrice(product.CurrentLocalPriceReSale)} />
                {prices.length > 0 && (
                  <Stack gap={4} mt="xs">
                    {prices.map((price, index) => (
                      <PriceRow key={`${price.Pricing?.NetUid || price.Pricing?.Name || index}`} price={price} />
                    ))}
                  </Stack>
                )}
              </Stack>
            </Card>

            <Card className="app-section-card" withBorder radius="md" padding="md">
              <Stack gap="xs">
                <Title order={4}>{t('Номери')}</Title>
                {originalNumbers.length > 0 ? (
                  originalNumbers.map((item, index) => (
                    <InfoRow
                      key={`${item.NetUid || item.OriginalNumber?.NetUid || index}`}
                      label={item.IsMainOriginalNumber ? 'Основний' : 'Номер'}
                      value={item.OriginalNumber?.MainNumber || item.OriginalNumber?.Number}
                    />
                  ))
                ) : (
                  <Text c="dimmed" size="sm">
                    {t('Номерів не знайдено')}
                  </Text>
                )}
              </Stack>
            </Card>
          </SimpleGrid>

          <ProductActionDrawer
            activePanel={activePanel}
            product={product}
            onClose={closePanel}
            onProductSaved={handleProductSaved}
            onReload={() => reload()}
          />
          <ProductImageViewerModal
            imageUrl={previewImageUrl}
            title={getProductTitle(product)}
            onClose={() => setPreviewImageUrl(null)}
          />
        </>
      )}
    </Stack>
  )
}

function ProductActionToolbar({
  analyticsDisabled,
  openPanel,
}: {
  analyticsDisabled: boolean
  openPanel: (panel: ProductDetailPanel) => void
}) {
  const { t } = useI18n()

  return (
    <Group gap="xs" justify="flex-end">
      <PermissionGate permissionKey={PRODUCT_ANALYTICS_PERMISSION}>
        <Button
          aria-label={t('AI-аналітика товару')}
          color="orange"
          disabled={analyticsDisabled}
          h={36}
          leftSection={<Sparkles fill="currentColor" size={16} strokeWidth={0} />}
          px="sm"
          size="xs"
          onClick={() => openPanel('analytics')}
        >
          {t('AI-аналітика')}
        </Button>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_STORAGE_HISTORY_PERMISSION}>
        <Tooltip label={t('Історія місця зберігання')}>
          <ActionIcon aria-label={t('Історія місця зберігання')} color="gray" size={36} variant="light" onClick={() => openPanel('storage-history')}>
            <History size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_AUDIT_PERMISSION}>
        <Tooltip label={t('Історія змін полів')}>
          <ActionIcon aria-label={t('Історія змін полів')} color="gray" size={36} variant="light" onClick={() => openPanel('audit')}>
            <ClipboardList size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
      <Tooltip label={t('Специфікація')}>
        <ActionIcon aria-label={t('Специфікація')} color="gray" size={36} variant="light" onClick={() => openPanel('specification')}>
          <FileText size={18} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t('Зображення')}>
        <ActionIcon aria-label={t('Зображення')} color="gray" size={36} variant="light" onClick={() => openPanel('images')}>
          <ImageIcon size={18} />
        </ActionIcon>
      </Tooltip>
      <PermissionGate permissionKey={PRODUCT_BALANCES_PERMISSION}>
        <Tooltip label={t('Залишки по партіям')}>
          <ActionIcon aria-label={t('Залишки по партіям')} color="gray" size={36} variant="light" onClick={() => openPanel('remains')}>
            <Package size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION}>
        <Tooltip label={t('Редагувати')}>
          <ActionIcon aria-label={t('Редагувати')} color="gray" size={36} variant="light" onClick={() => openPanel('edit')}>
            <SquarePen size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_MOVEMENT_PERMISSION}>
        <Tooltip label={t('Рух товару')}>
          <ActionIcon aria-label={t('Рух товару')} color="gray" size={36} variant="light" onClick={() => openPanel('movement')}>
            <ArrowLeftRight size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
      <PermissionGate permissionKey={PRODUCT_WRITE_OFF_PERMISSION}>
        <Tooltip label={t('Правила списання')}>
          <ActionIcon aria-label={t('Правила списання')} color="gray" size={36} variant="light" onClick={() => openPanel('writeoff')}>
            <ClipboardList size={18} />
          </ActionIcon>
        </Tooltip>
      </PermissionGate>
    </Group>
  )
}

export function ProductActionDrawer({
  activePanel,
  onClose,
  onProductSaved,
  onReload,
  product,
  siblingCards = noProductSiblingCards,
}: {
  activePanel: ProductDetailPanel | null
  onClose: () => void
  onProductSaved: (product: Product | null) => void
  onReload: () => void
  product: Product
  siblingCards?: ProductSiblingCard[]
}) {
  const { t } = useI18n()

  if (!activePanel) {
    return null
  }

  if (activePanel === 'edit') {
    return (
      <AppModal opened title={t('Редагувати товар')} size={800} onClose={onClose} className="product-edit-modal app-compact-form" closeOnClickOutside={false}>
        <PermissionGate permissionKey={PRODUCT_EDIT_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <ProductEditPanel key={getProductPanelKey(product)} product={product} onProductSaved={onProductSaved} onClose={onClose} />
        </PermissionGate>
      </AppModal>
    )
  }

  if (activePanel === 'images') {
    return (
      <AppModal opened title={t('Зображення')} size={760} onClose={onClose} className="product-images-modal app-compact-form" closeOnClickOutside={false}>
        <ProductImagesPanel key={getProductPanelKey(product)} product={product} onProductSaved={onProductSaved} />
      </AppModal>
    )
  }

  if (activePanel === 'specification') {
    return (
      <AppModal opened title={t('Специфікація')} size={800} onClose={onClose} className="product-specification-modal app-compact-form" closeOnClickOutside={false}>
        <ProductSpecificationPanel key={getProductPanelKey(product)} product={product} onProductSaved={onProductSaved} onClose={onClose} />
      </AppModal>
    )
  }

  return (
    <AppDrawer
      opened={Boolean(activePanel)}
      position="right"
      size={activePanel === 'analytics' ? 'standard' : 'min(1180px, 100vw)'}
      classNames={{ body: 'app-form-sheet' }}
      className={activePanel === 'storage-history' || activePanel === 'remains' || activePanel === 'movement' || activePanel === 'writeoff' ? 'product-data-drawer' : undefined}
      title={<span className="app-sheet-title-mono">{getPanelTitle(activePanel, t)}</span>}
      onClose={onClose}
    >
      {activePanel === 'analytics' && (
        <PermissionGate permissionKey={PRODUCT_ANALYTICS_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <ProductAnalyticsPanel key={getProductPanelKey(product)} product={product} />
        </PermissionGate>
      )}
      {activePanel === 'audit' && (
        <PermissionGate permissionKey={PRODUCT_AUDIT_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <Suspense fallback={null}>
            <LazyProductAuditPanel key={getProductPanelKey(product)} product={product} />
          </Suspense>
        </PermissionGate>
      )}
      {activePanel === 'movement' && (
        <PermissionGate permissionKey={PRODUCT_MOVEMENT_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <Suspense fallback={null}>
            <LazyProductMovementPanel product={product} siblingCards={siblingCards} />
          </Suspense>
        </PermissionGate>
      )}
      {activePanel === 'remains' && (
        <PermissionGate permissionKey={PRODUCT_BALANCES_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <Suspense fallback={null}>
            <LazyProductRemainingsPanel product={product} />
          </Suspense>
        </PermissionGate>
      )}
      {activePanel === 'storage-history' && (
        <PermissionGate permissionKey={PRODUCT_STORAGE_HISTORY_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <Suspense fallback={null}>
            <LazyProductStorageHistoryPanel product={product} />
          </Suspense>
        </PermissionGate>
      )}
      {activePanel === 'writeoff' && (
        <PermissionGate permissionKey={PRODUCT_WRITE_OFF_PERMISSION} fallback={<ProductPermissionDeniedAlert />}>
          <Suspense fallback={null}>
            <LazyProductWriteOffRulesPanel product={product} onChanged={onReload} />
          </Suspense>
        </PermissionGate>
      )}
    </AppDrawer>
  )
}

function ProductPermissionDeniedAlert() {
  const { t } = useI18n()

  return (
    <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
      {t('Недостатньо прав для цієї дії')}
    </Alert>
  )
}

function ProductEditPanel({ onClose, onProductSaved, product }: { onClose: () => void; onProductSaved: (product: Product | null) => void; product: Product }) {
  const { t } = useI18n()
  const [form, setForm] = useState<ProductEditForm>(() => createProductEditForm(product))
  const canEditClassification = canEditNativeProductClassification(product)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  function setField<K extends keyof ProductEditForm>(field: K, value: ProductEditForm[K]) {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  async function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextProduct = await updateProduct({
        ...product,
        ...(canEditClassification ? { NativeIsService: form.NativeIsService } : {}),
        Description: form.Description,
        DescriptionUA: form.DescriptionUA,
        IsForSale: form.IsForSale,
        IsForZeroSale: form.IsForZeroSale,
        Notes: form.Notes,
        NotesUA: form.NotesUA,
        OrderStandard: form.OrderStandard,
        PackingStandard: form.PackingStandard,
        Size: form.Size,
        SynonymsUA: form.SynonymsUA,
        Top: form.Top,
        Volume: form.Volume,
        Weight: form.Weight,
      })

      onProductSaved(nextProduct)
      notifications.show({ color: 'green', message: t('Товар збережено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти товар'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form id="product-edit-drawer-form" className="app-compact-form" onSubmit={submitForm}>
      <Stack gap={8}>
        <Group className="product-edit-identity" gap={8} wrap="wrap">
          <TableChip tone="product" value={getProductCode(product)} />
          <Text size="sm" fw={600}>{getProductTitle(product)}</Text>
        </Group>
        <div className="product-edit-fields">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}
          <Card className="app-section-card product-edit-section" withBorder radius="md" padding="sm">
            <Text className="app-section-title" mb={8}>{t('Характеристики')}</Text>
            <SimpleGrid cols={{ base: 1, xs: 2, sm: 3 }} spacing={8} verticalSpacing={8} style={{ alignItems: 'end' }}>
              {canEditClassification && (
                <Select
                  label={t('Тип позиції')}
                  data={[
                    ...(form.NativeIsService === null ? [{ value: 'unknown', label: t('Не визначено') }] : []),
                    { value: 'goods', label: t('Товар') },
                    { value: 'service', label: t('Послуга') },
                  ]}
                  value={form.NativeIsService === null ? 'unknown' : form.NativeIsService ? 'service' : 'goods'}
                  error={form.NativeIsService === null ? t('Оберіть товар або послугу: без цього позиція випадає з ВП у звітах 35 і 39') : undefined}
                  allowDeselect={false}
                  disabled={isSaving}
                  onChange={(value) => {
                    if (value === 'goods' || value === 'service') setField('NativeIsService', value === 'service')
                  }}
                />
              )}
              <TextInput label={t('Top')} value={form.Top} maxLength={3} onChange={(event) => setField('Top', event.currentTarget.value)} />
              <TextInput label={t('Розмір')} value={form.Size} onChange={(event) => setField('Size', event.currentTarget.value)} />
              <TextInput label={t("Об'єм")} value={form.Volume} onChange={(event) => setField('Volume', event.currentTarget.value)} />
              <NumberInput hideControls label={t('Вага')} value={form.Weight ?? ''} min={0} onChange={(value) => setField('Weight', typeof value === 'number' ? value : null)} />
              <TextInput label={t('Норма пакування')} value={form.OrderStandard} onChange={(event) => setField('OrderStandard', event.currentTarget.value)} />
              <TextInput label={t('Пакування')} value={form.PackingStandard} onChange={(event) => setField('PackingStandard', event.currentTarget.value)} />
              <TextInput label={t('Синоніми UA')} value={form.SynonymsUA} onChange={(event) => setField('SynonymsUA', event.currentTarget.value)} />
            </SimpleGrid>
          </Card>
          <Card className="app-section-card product-edit-section" withBorder radius="md" padding="sm">
            <Text className="app-section-title" mb={8}>{t('Опис та нотатки')}</Text>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={8} verticalSpacing={8} style={{ alignItems: 'end' }}>
              <Textarea autosize minRows={2} maxRows={5} label={t('Опис')} value={form.Description} onChange={(event) => setField('Description', event.currentTarget.value)} />
              <Textarea autosize minRows={2} maxRows={5} label={t('Опис UA')} value={form.DescriptionUA} onChange={(event) => setField('DescriptionUA', event.currentTarget.value)} />
              <Textarea autosize minRows={2} maxRows={5} label={t('Нотатки')} value={form.Notes} onChange={(event) => setField('Notes', event.currentTarget.value)} />
              <Textarea autosize minRows={2} maxRows={5} label={t('Нотатки UA')} value={form.NotesUA} onChange={(event) => setField('NotesUA', event.currentTarget.value)} />
            </SimpleGrid>
          </Card>
          <Group className="product-edit-flags" gap={12}>
            <Checkbox checked={form.IsForZeroSale} label={t('Нульовий продаж')} onChange={(event) => setField('IsForZeroSale', event.currentTarget.checked)} />
            <Checkbox checked={form.IsForSale} label={t('Для продажу')} onChange={(event) => setField('IsForSale', event.currentTarget.checked)} />
          </Group>
        </div>
        <AppModalFooter>
          <Button variant="default" onClick={onClose} disabled={isSaving}>{t('Скасувати')}</Button>
          <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">{t('Зберегти')}</Button>
        </AppModalFooter>
      </Stack>
    </form>
  )
}

function ProductImagesPanel({ onProductSaved, product }: { onProductSaved: (product: Product | null) => void; product: Product }) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const { images, setImages, files, filePreviews, displayedImages, hasChanges, hasExistingImageChanges,
    makeMain, removeImage, updateSelectedFiles, reset } = useProductImageDraft(product.ProductImages)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null)
  const canSaveChanges =
    (!files.length || hasPermission(PRODUCT_IMAGE_ADD_PERMISSION)) &&
    (!hasExistingImageChanges || hasPermission(PRODUCT_IMAGE_DELETE_PERMISSION))

  function resetImageChanges() {
    reset()
    setPreviewImageUrl(null)
    setError(null)
  }

  async function saveImages() {
    if (!hasChanges || !canSaveChanges) return
    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextProduct = await updateProductWithImages(
        {
          ...product,
          ProductImages: images,
        },
        files,
        files.length > 0 && hasExistingImageChanges
          ? 'upload-and-delete'
          : files.length > 0
            ? 'upload'
            : 'delete',
      )

      onProductSaved(nextProduct)
      if (nextProduct) {
        setImages([...(nextProduct.ProductImages || [])])
      }
      updateSelectedFiles([])
      notifications.show({ color: 'green', message: t('Зображення збережено') })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти зображення'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack className="product-images-panel" gap={8}>
      <Group className="product-images-identity" gap={8} wrap="wrap">
        <TableChip tone="product" value={getProductCode(product)} />
        <Text fw={600} c="dark">{getProductTitle(product)}</Text>
      </Group>

      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}
      <PermissionGate permissionKey={PRODUCT_IMAGE_ADD_PERMISSION}>
        <Card className="app-section-card product-images-upload" withBorder radius="md" p="sm">
          <Text className="app-section-title" mb={8}>{t('Додати зображення')}</Text>
          <FileInput
            multiple
            clearable
            accept="image/*"
            aria-label={t('Додати зображення')}
            leftSection={<ImageIcon size={18} />}
            disabled={isSaving}
            placeholder={t('Оберіть файли')}
            value={files}
            onChange={(nextFiles) => updateSelectedFiles(nextFiles || [])}
          />
        </Card>
      </PermissionGate>
      {displayedImages.length === 0 && filePreviews.length === 0 ? (
        <div className="product-images-empty">
          <ImageIcon size={32} strokeWidth={1.5} aria-hidden="true" />
          <Text fw={600}>{t('Зображень не знайдено')}</Text>
          {hasPermission(PRODUCT_IMAGE_ADD_PERMISSION) && <Text size="sm">{t('Оберіть файли, щоб додати фото товару')}</Text>}
        </div>
      ) : (
        <SimpleGrid className="product-images-gallery" cols={{ base: 1, xs: 2, md: 3 }} spacing={8}>
          {displayedImages.map(({ image, index }) => (
            <Box
              key={`${image.NetUid || image.FileName || index}`}
              className="product-image-card"
              data-deleted={image.Deleted || undefined}
            >
              <Stack gap={8}>
                <button
                  type="button"
                  className="product-image-preview"
                  aria-label={t('Переглянути зображення')}
                  onClick={() => setPreviewImageUrl(toProxiedAssetUrl(image.ImageUrl) || null)}
                >
                  <Image src={toProxiedAssetUrl(image.ImageUrl)} alt={image.FileName || getProductTitle(product)} h={160} fit="contain" radius="sm" />
                </button>
                <Group justify="space-between" gap="xs" wrap="nowrap">
                  <TableChip tone={image.Deleted ? 'danger' : image.IsMainImage ? 'success' : 'neutral'} value={image.Deleted ? t('Буде видалено') : image.IsMainImage ? t('Головне') : t('Зображення')} />
                  <PermissionGate permissionKey={PRODUCT_IMAGE_DELETE_PERMISSION}>
                    <Group gap={4} wrap="nowrap">
                      <Tooltip label={t('Зробити головним')}>
                        <ActionIcon aria-label={t('Зробити головним')} color="gray" variant="subtle" disabled={isSaving || image.Deleted || image.IsMainImage} onClick={() => makeMain(image)}>
                          <Check size={16} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={t('Видалити')}>
                        <ActionIcon aria-label={t('Видалити')} color="red" variant="subtle" disabled={isSaving || image.Deleted} onClick={() => removeImage(image)}>
                          <Trash2 size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  </PermissionGate>
                </Group>
              </Stack>
            </Box>
          ))}
          {filePreviews.map((preview) => (
            <Box key={preview.url} className="product-image-card">
              <Stack gap={8}>
                <button
                  type="button"
                  className="product-image-preview"
                  aria-label={t('Переглянути зображення')}
                  onClick={() => setPreviewImageUrl(preview.url)}
                >
                  <Image src={preview.url} alt={preview.file.name || getProductTitle(product)} h={160} fit="contain" radius="sm" />
                </button>
                <Group justify="space-between" gap="xs" wrap="nowrap">
                  <TableChip tone="document" value={t('Нове')} />
                  <Text size="xs" c="dark" truncate="end">
                    {preview.file.name}
                  </Text>
                </Group>
              </Stack>
            </Box>
          ))}
        </SimpleGrid>
      )}
      <AppModalFooter>
        <Button variant="default" color="gray" disabled={!hasChanges || isSaving} onClick={resetImageChanges}>
          {t('Скасувати')}
        </Button>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} disabled={!hasChanges || !canSaveChanges} onClick={saveImages}>
          {t('Зберегти')}
        </Button>
      </AppModalFooter>
      <ProductImageViewerModal
        imageUrl={previewImageUrl}
        title={getProductTitle(product)}
        onClose={() => setPreviewImageUrl(null)}
      />
    </Stack>
  )
}

function ProductSpecificationPanel({
  onClose,
  onProductSaved,
  product,
}: {
  onClose: () => void
  onProductSaved: (product: Product | null) => void
  product: Product
}) {
  const { t } = useI18n()
  const { user } = useAuth()
  const specifications = useMemo(
    () => dedupeSpecificationsByCodeAndRate(sortSpecificationsByCreatedDesc(product.ProductSpecifications || [])),
    [product.ProductSpecifications],
  )
  const currentSpecification = specifications[0] || null
  const historySpecifications = useMemo(() => specifications.slice(1), [specifications])
  const [draft, setDraft] = useState<ProductSpecificationDraft>({
    CustomsValue: '',
    Duty: '',
    SpecificationCode: '',
    VATValue: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  function updateDraft<K extends keyof ProductSpecificationDraft>(key: K, value: ProductSpecificationDraft[K]) {
    setDraft((currentDraft) => ({
      ...currentDraft,
      [key]: value,
    }))
  }

  async function saveSpecification() {
    const specificationCode = draft.SpecificationCode.trim()

    if (!specificationCode) {
      setError(t('Вкажіть код специфікації'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const updatedProduct = await addProductSpecificationCode(product, {
        AddedBy: user
          ? {
              FirstName: user.FirstName,
              LastName: user.LastName,
            }
          : undefined,
        CustomsValue: toOptionalNumber(draft.CustomsValue),
        Duty: toOptionalNumber(draft.Duty),
        ProductId: product.Id,
        SpecificationCode: specificationCode,
        VATValue: toOptionalNumber(draft.VATValue),
      })

      notifications.show({ color: 'green', message: t('Специфікацію збережено') })
      setDraft({
        CustomsValue: '',
        Duty: '',
        SpecificationCode: '',
        VATValue: '',
      })
      onProductSaved(updatedProduct)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти специфікацію'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <DocumentDetailLayout
        summary={(
          <Group className="product-specification-summary" gap={8}>
            <TableChip tone="product" value={getProductCode(product)} />
            <Text size="sm" fw={600}>{getProductTitle(product)}</Text>
          </Group>
        )}
      >
        <div className="product-specification-content">
          <Stack gap={8}>
            <DocumentDetailSection title={t('Поточна специфікація')} stacked>
              {currentSpecification ? (
                <>
                  <SpecificationCodeChips specification={currentSpecification} />
                  <div className="product-specification-values">
                    {([
                      ['Митна вартість', currentSpecification.CustomsValue],
                      ['Мито', currentSpecification.Duty],
                      ['ПДВ', currentSpecification.VATValue],
                    ] as const).map(([label, value]) => (
                      <DocumentDetailRow key={label} label={t(label)} mono value={displayValue(value)} />
                    ))}
                  </div>
                  <SpecificationMetadata specification={currentSpecification} />
                </>
              ) : (
                <Text size="sm" c="gray.7">{t('Немає поточного коду')}</Text>
              )}
            </DocumentDetailSection>
            <PermissionGate permissionKey={PRODUCT_SPECIFICATION_CHANGE_PERMISSION}>
              <DocumentDetailSection title={t('Змінити специфікацію')} stacked>
                {error && <Alert color="red" icon={<CircleAlert size={18} />} variant="light">{error}</Alert>}
                <TextInput
                  classNames={{ input: 'app-money' }}
                  label={t('Код специфікації')}
                  disabled={isSaving}
                  value={draft.SpecificationCode}
                  onChange={(event) => updateDraft('SpecificationCode', event.currentTarget.value)}
                />
                <div className="product-specification-values">
                  <NumberInput classNames={{ input: 'app-money' }} decimalScale={2} disabled={isSaving} label={t('Митна вартість')} min={0} hideControls
                    value={draft.CustomsValue}
                    onChange={(value) => updateDraft('CustomsValue', typeof value === 'number' ? value : '')} />
                  <NumberInput classNames={{ input: 'app-money' }} decimalScale={2} disabled={isSaving} label={t('Мито')} min={0} hideControls
                    value={draft.Duty}
                    onChange={(value) => updateDraft('Duty', typeof value === 'number' ? value : '')} />
                  <NumberInput classNames={{ input: 'app-money' }} decimalScale={2} disabled={isSaving} label={t('ПДВ')} min={0} hideControls
                    value={draft.VATValue}
                    onChange={(value) => updateDraft('VATValue', typeof value === 'number' ? value : '')} />
                </div>
              </DocumentDetailSection>
            </PermissionGate>
          </Stack>
          <ProductSpecificationHistory items={historySpecifications} hasCurrent={Boolean(currentSpecification)} />
        </div>
      </DocumentDetailLayout>
      <AppModalFooter>
        <Button variant="default" disabled={isSaving} onClick={onClose}>{t('Скасувати')}</Button>
        <PermissionGate permissionKey={PRODUCT_SPECIFICATION_CHANGE_PERMISSION}>
          <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} onClick={() => void saveSpecification()}>
            {t('Зберегти')}
          </Button>
        </PermissionGate>
      </AppModalFooter>
    </>
  )
}

const ProductSpecificationHistory = memo(function ProductSpecificationHistory({ items, hasCurrent }: { items: ProductSpecification[]; hasCurrent: boolean }) {
  const { t } = useI18n()
  return (
    <DocumentDetailSection title={t('Історія')} subtitle={String(items.length)} stacked>
      {items.length === 0 ? (
        <div className="product-specification-empty">
          <Text size="sm">{t(!hasCurrent ? 'Специфікацій не знайдено' : 'Історію не знайдено')}</Text>
        </div>
      ) : (
        <Stack gap={8}>
          {items.map((specification, index) => (
            <Stack className="product-specification-history-item" gap={8} key={specification.NetUid || specification.Id || index}>
              <SpecificationCodeChips specification={specification} />
              <SpecificationMetadata specification={specification} />
            </Stack>
          ))}
        </Stack>
      )}
    </DocumentDetailSection>
  )
})

function SpecificationCodeChips({ specification }: { specification: ProductSpecification }) {
  const { t } = useI18n()
  const code = specification.SpecificationCode?.trim()
  return (
    <Group gap={8}>
      <TableChip tone="warning" value={code || t('Код не вказано')} />
      {code && <TableChip tone="document" value={`${roundSpecificationPercent(getSpecificationDutyPercent(specification))}%`} />}
    </Group>
  )
}

function SpecificationMetadata({ specification }: { specification: ProductSpecification }) {
  const author = formatSpecificationAuthor(specification)
  const created = formatDate(specification.Created)
  return (
    <Group gap={8}>
      {author && author !== '-' && <TableChip tone="warning" value={author} />}
      {created && created !== '-' && (
        <DocumentDetailChip tone="document" icon={<CalendarDays size={13} />}>{created}</DocumentDetailChip>
      )}
    </Group>
  )
}

function InfoRow({ dimmed, label, mono, multiline, value }: { dimmed?: boolean; label: string; mono?: boolean; multiline?: boolean; value?: number | string | null }) {
  const { t } = useI18n()

  return (
    <Group align={multiline ? 'flex-start' : 'center'} justify="space-between" gap="xs" wrap="wrap">
      <Text c="dimmed" size="sm" style={{ flex: '0 0 140px', maxWidth: '100%' }}>
        {t(label)}
      </Text>
      <Text
        c={dimmed ? 'dimmed' : undefined}
        className={mono ? 'app-money' : undefined}
        size="sm"
        style={{
          flex: '1 1 220px',
          minWidth: 0,
          overflowWrap: 'anywhere',
          textAlign: 'right',
          whiteSpace: multiline ? 'pre-wrap' : undefined,
        }}
      >
        {displayValue(value)}
      </Text>
    </Group>
  )
}

function sortSpecificationsByCreatedDesc(specifications: ProductSpecification[]): ProductSpecification[] {
  return specifications.toSorted((first, second) => {
    const firstTime = first.Created ? new Date(first.Created).getTime() : 0
    const secondTime = second.Created ? new Date(second.Created).getTime() : 0

    return secondTime - firstTime
  })
}

function getSpecificationDutyPercent(specification: ProductSpecification): number {
  const stored = Number(specification.DutyPercent)

  if (Number.isFinite(stored)) {
    return stored
  }

  const customsValue = Number(specification.CustomsValue) || 0
  const duty = Number(specification.Duty) || 0

  return customsValue > 0 ? (duty / customsValue) * 100 : 0
}

function roundSpecificationPercent(value: number): number {
  return Math.round(value * 100) / 100
}

function dedupeSpecificationsByCodeAndRate(specifications: ProductSpecification[]): ProductSpecification[] {
  const seen = new Set<string>()
  const result: ProductSpecification[] = []

  specifications.forEach((specification) => {
    const key = `${(specification.SpecificationCode || '').trim()}|${roundSpecificationPercent(getSpecificationDutyPercent(specification))}`

    if (!seen.has(key)) {
      seen.add(key)
      result.push(specification)
    }
  })

  return result
}

function formatSpecificationAuthor(specification: ProductSpecification): string {
  const author = specification.AddedBy

  if (!author) {
    return ''
  }

  return [author.LastName, author.FirstName].filter(Boolean).join(' ')
}

function PriceRow({ price }: { price: CalculatedProductPrice }) {
  const { t } = useI18n()
  const breakdown = getProductPriceBreakdown(price)

  return (
    <Box py={4}>
      <Group justify="space-between" gap="md" wrap="nowrap">
        <Text size="sm">{displayValue(breakdown.pricingName)}</Text>
        <Text className="app-money" size="sm" fw={600}>
          {formatPrice(breakdown.retailPriceEUR)} / {formatPrice(breakdown.retailPriceLocal)}
        </Text>
      </Group>
      {(breakdown.hasBasePrice || breakdown.hasDiscount) ? (
        <Group gap={8} mt={4} wrap="wrap">
          {breakdown.hasBasePrice ? (
            <Text c="dimmed" size="xs">{t('База EUR')}: <span className="app-money app-money-meta">{formatPrice(breakdown.basePriceEUR)}</span></Text>
          ) : null}
          {breakdown.discountPriceEUR !== undefined ? (
            <Text c="teal.8" size="xs" fw={650}>{t('Після знижки EUR')}: <span className="app-money">{formatPrice(breakdown.discountPriceEUR)}</span></Text>
          ) : null}
          {breakdown.discountRate !== undefined ? (
            <Badge size="xs" variant="light" color="teal">{t('Знижка')} {formatAmount(breakdown.discountRate)}%</Badge>
          ) : null}
        </Group>
      ) : null}
    </Box>
  )
}

function createProductEditForm(product: Product): ProductEditForm {
  return {
    NativeIsService: typeof product.NativeIsService === 'boolean' ? product.NativeIsService : null,
    Description: product.Description || '',
    DescriptionUA: product.DescriptionUA || '',
    IsForSale: Boolean(product.IsForSale),
    IsForZeroSale: Boolean(product.IsForZeroSale),
    Notes: product.Notes || '',
    NotesUA: product.NotesUA || '',
    OrderStandard: product.OrderStandard || '',
    PackingStandard: product.PackingStandard || '',
    Size: product.Size || '',
    SynonymsUA: product.SynonymsUA || '',
    Top: product.Top || '',
    Volume: product.Volume || '',
    Weight: typeof product.Weight === 'number' ? product.Weight : null,
  }
}

function toOptionalNumber(value: number | ''): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function getPanelFromQuery(searchParams: URLSearchParams): ProductDetailPanel | null {
  const panel = searchParams.get('panel')

  return panel && panelValues.has(panel as ProductDetailPanel) ? (panel as ProductDetailPanel) : null
}

function getProductPanelKey(product: Product): string {
  return `${product.NetUid || product.Id || 'product'}-${product.Updated || ''}`
}

function getPanelTitle(panel: ProductDetailPanel, t: (key: string) => string): string {
  switch (panel) {
    case 'analytics':
      return t('AI-аналітика товару')
    case 'audit':
      return t('Історія змін полів')
    case 'edit':
      return t('Редагувати товар')
    case 'images':
      return t('Зображення')
    case 'movement':
      return t('Рух товару')
    case 'remains':
      return t('Залишки по партіям')
    case 'specification':
      return t('Специфікація')
    case 'storage-history':
      return t('Історія місця зберігання')
    case 'writeoff':
      return t('Правила списання')
    default:
      return t('Товар')
  }
}

function formatDate(value?: Date | string | null): string {
  if (!value) {
    return '-'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : dateFormatter.format(date)
}
