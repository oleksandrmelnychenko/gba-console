import {
  Alert,
  Box,
  Button,
  Group,
  Image,
  Loader,
  NumberInput,
  Popover,
  ScrollArea,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { ChevronRight, CircleAlert, Plus, RefreshCw, Save, SquarePen } from 'lucide-react'
import { memo, useCallback, useEffect, useEffectEvent, useMemo, useReducer, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  getProductByNetId,
  groupProductPlacementsForEditing,
  updateProductPlacements,
} from '../api/productsApi'
import { PRODUCT_PLACEMENT_EDIT_PERMISSION } from '../permissions'
import type {
  Product,
  ProductAvailability,
  ProductPlacement,
  ProductReservation,
} from '../types'
import { displayValue, formatAmount } from '../utils'

export type ProductDetailPanel =
  | 'analytics'
  | 'audit'
  | 'edit'
  | 'images'
  | 'movement'
  | 'remains'
  | 'specification'
  | 'storage-history'
  | 'writeoff'

type ProductPlacementGroup = {
  count: number
  key: string
  label: string
  qty: number
}

const PLACEMENT_QUANTITY_TOLERANCE = 1e-9
const ONE_C_PLACEMENT_UPDATE_HINT = 'Потрібно ще оновити розміщення після синхронізації з 1с'

type PlacementAvailability = ProductAvailability & { Amount: number }

type ProductPlacementDraft = ProductPlacement & {
  DraftKey: string
}

export function ProductImageViewerModal({
  imageUrl,
  onClose,
  title,
}: {
  imageUrl: string | null
  onClose: () => void
  title: string
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={Boolean(imageUrl)} size="min(1100px, 96vw)" title={displayValue(title)} onClose={onClose}>
      {imageUrl ? (
        <Box
          style={{
            alignItems: 'center',
            display: 'flex',
            justifyContent: 'center',
            minHeight: 360,
          }}
        >
          <Image loading="lazy" decoding="async" src={imageUrl} alt={displayValue(title)} fit="contain" mah="calc(100vh - 220px)" w="100%" />
        </Box>
      ) : (
        <Text c="dimmed" size="sm">
          {t('Зображення недоступне')}
        </Text>
      )}
    </AppModal>
  )
}

export const ProductStockSummary = memo(function ProductStockSummary({
  combinedStockQty,
  onProductSaved,
  product,
  reservation,
  reservationError,
  reservationLoading = false,
  onRetryReservation,
}: {
  combinedStockQty?: number | null
  onProductSaved?: (product: Product | null) => void
  product: Product
  reservation: ProductReservation
  reservationError: string | null
  reservationLoading?: boolean
  onRetryReservation?: () => Promise<void>
}) {
  const { t } = useI18n()
  const availabilityItems = product.ProductAvailabilities || []
  const warehousesTotal = availabilityItems.reduce((total, item) => total + (Number(item.Amount) || 0), 0)

  return (
    <Stack gap="xs">
      {reservationError && (
        <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
          <Stack gap="xs">
            <Text size="sm">{reservationError}</Text>
            {onRetryReservation && <Button size="xs" variant="light" loading={reservationLoading} onClick={onRetryReservation} style={{ alignSelf: 'flex-start' }}>
              {t('Повторити завантаження резервів')}
            </Button>}
          </Stack>
        </Alert>
      )}
      {reservationLoading && !reservationError && <Group gap="xs" role="status"><Loader size="xs" /><Text size="sm">{t('Завантаження резервів')}</Text></Group>}
      <div className="product-stock-bar">
        <TotalQtyTile label={t('В рахунку в ресейлі')} value={reservation.TotalProductReSaleQty} />
        <TotalQtyTile label={t('В рахунках в Україні')} value={reservation.TotalReservedUK} />
        <TotalQtyTile label={`${t('Резерв в корзині')} UK`} value={reservation.TotalCartReservedUK} />
        {availabilityItems.map((availability, index) => (
          <ProductAvailabilityPlacementRow
            availability={availability}
            key={`${product.NetUid}:${availability.StorageId || availability.Storage?.Name || index}`}
            productNetId={product.NetUid}
            onProductSaved={onProductSaved}
          />
        ))}
        <TotalQtyTile label={t('Всього')} value={warehousesTotal} />
        {typeof combinedStockQty === 'number' ? (
          <TotalQtyTile label={t('Разом на складах')} value={combinedStockQty} />
        ) : null}
      </div>
    </Stack>
  )
})

function ProductAvailabilityPlacementRow({
  availability,
  productNetId,
  onProductSaved,
}: {
  availability: ProductAvailability
  productNetId?: string | null
  onProductSaved?: (product: Product | null) => void
}) {
  const { t } = useI18n()
  const [opened, setOpened] = useState(false)
  const placements = availability.Storage?.ProductPlacements || []
  const canOpenPlacements = placements.length > 0 || Boolean(productNetId)
  const amount = Number(availability.Amount) || 0
  const needsOneCPlacementUpdate = hasOneCPlacementToUpdate(placements)
  const content = (
    <Stack gap={0} style={{ cursor: canOpenPlacements ? 'pointer' : 'default', minWidth: 0 }}>
      <Group gap={8} align="center" wrap="nowrap">
        <Text className="app-money" size="xl" fw={700} lh={1.05}>
          {formatAmount(availability.Amount)}
        </Text>
        {needsOneCPlacementUpdate && <OneCPlacementUpdateMark />}
        {amount > 0 && <span className="product-stock-dot" aria-hidden="true" />}
      </Group>
      <Text size="xs" c="dimmed">{t('Вільно')}</Text>
      <Text size="xs" c="dimmed" lh={1.2} lineClamp={2} title={displayValue(availability.Storage?.Name)}>
        {displayValue(availability.Storage?.Name)}
      </Text>
      {canOpenPlacements && (
        <Group className="product-stock-warehouse-hint" gap={4} wrap="nowrap">
          <Text size="xs">{t('Місця зберігання')}</Text>
          <ChevronRight size={13} aria-hidden="true" />
        </Group>
      )}
    </Stack>
  )

  if (!canOpenPlacements) {
    return content
  }

  return (
    <Popover offset={2} opened={opened} position="bottom-start" shadow="md" width={760} withinPortal onChange={setOpened}>
      <Popover.Target>
        <Box className="product-stock-warehouse" title={t('Місця зберігання')} role="button" tabIndex={0} aria-expanded={opened} aria-haspopup="dialog" aria-label={`${displayValue(availability.Storage?.Name)}: ${t('Місця зберігання')}`} onClick={() => setOpened((currentOpened) => !currentOpened)} onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setOpened((currentOpened) => !currentOpened)
          }
        }}>
          {content}
        </Box>
      </Popover.Target>
      <Popover.Dropdown className="product-placement-popover" role="dialog" aria-label={t('Місця зберігання')}>
        {opened && <FreshProductPlacements
          availability={availability}
          productNetId={productNetId}
          onClose={() => setOpened(false)}
          onProductSaved={onProductSaved}
        />}
      </Popover.Dropdown>
    </Popover>
  )
}

function FreshProductPlacements({ availability, productNetId, onClose, onProductSaved }: {
  availability: ProductAvailability
  productNetId?: string | null
  onClose: () => void
  onProductSaved?: (product: Product | null) => void
}) {
  const { t } = useI18n()
  const [snapshot, setSnapshot] = useState<PlacementAvailability | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revision, bumpRevision] = useReducer((value: number) => value + 1, 0)
  function refresh() {
    setSnapshot(null)
    setError(null)
    bumpRevision()
  }
  const storageId = availability.StorageId ?? availability.Storage?.Id
  const refreshCardAmount = useEffectEvent((product: Product, amount: number) => {
    if (availability.Amount !== amount) onProductSaved?.(product)
  })

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    async function load() {
      try {
        if (!productNetId || !storageId) throw new Error(t('Не вдалося визначити товар або склад'))
        const product = await getProductByNetId(productNetId, controller.signal)
        const current = product?.ProductAvailabilities?.find(item => (item.StorageId ?? item.Storage?.Id) === storageId)
        if (product?.NetUid !== productNetId || !current) throw new Error(t('Склад більше не доступний у даних товару. Оновіть картку.'))
        const amount = current.Amount
        if (!isPlacementQuantity(amount)) throw new Error(t('Некоректний залишок складу'))
        const rows = current.Storage?.ProductPlacements
        if (!Array.isArray(rows)) throw new Error(t('Некоректні дані розміщень складу'))
        const editableRows = rows.map(row => {
          const qty = row.EditableQty ?? row.Qty
          if (!isPlacementQuantity(row.Qty) || !isPlacementQuantity(qty) || qty - row.Qty > PLACEMENT_QUANTITY_TOLERANCE) {
            throw new Error(t('Некоректні дані розміщень складу'))
          }
          return { ...row, Qty: qty }
        })
        if (sumProductPlacementQty(editableRows) - amount > PLACEMENT_QUANTITY_TOLERANCE) {
          throw new Error(t('Кількість за місцями перевищує вільний залишок на складі'))
        }
        if (!cancelled) {
          setSnapshot({ ...current, Amount: amount, Storage: { ...current.Storage, ProductPlacements: editableRows } })
          refreshCardAmount(product, amount)
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : t('Не вдалося оновити розміщення'))
      }
    }
    void load()
    return () => { cancelled = true; controller.abort() }
  }, [productNetId, storageId, revision, t])

  if (error) return <Stack gap="sm">
    <Alert color="red">{t('Не вдалося оновити розміщення. Редагування недоступне.')}{' '}{error}</Alert>
    <Button variant="default" onClick={refresh}>{t('Повторити')}</Button>
  </Stack>
  if (!snapshot) return <Group role="status"><Loader size="sm" /><Text>{t('Оновлення розміщень')}</Text></Group>
  const placements = snapshot.Storage?.ProductPlacements ?? []
  return <Stack gap="sm">
    <Group gap={8} align="center" wrap="nowrap">
      <Text>{t('Вільно на складі')}: {formatAmount(snapshot.Amount)}</Text>
      {hasOneCPlacementToUpdate(placements) && <OneCPlacementUpdateMark />}
    </Group>
    {placements.length === 0 ? <Stack gap="xs">
      <Text>{t('Розміщення не записані')}</Text>
      <Button variant="default" onClick={refresh}>{t('Оновити розміщення')}</Button>
    </Stack> : <ProductPlacementEditor
      availability={snapshot}
      key={`${revision}:${getProductPlacementsKey(placements)}`}
      placements={placements}
      onClose={onClose}
      onProductSaved={onProductSaved}
      onRefresh={refresh}
    />}
  </Stack>
}

function ProductPlacementEditor({
  onRefresh,
  availability,
  onClose,
  onProductSaved,
  placements,
}: {
  availability: PlacementAvailability
  onClose: () => void
  onProductSaved?: (product: Product | null) => void
  placements: ProductPlacement[]
  onRefresh: () => void
}) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [drafts, setDrafts] = useState<ProductPlacementDraft[]>(() => cloneProductPlacements(placements))
  const [error, setError] = useState<string | null>(null)
  const [isEditing, setEditing] = useState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const draftTotal = useMemo(() => sumProductPlacementQty(drafts), [drafts])
  const exceedsAvailability = draftTotal - availability.Amount > PLACEMENT_QUANTITY_TOLERANCE
  const groupedPlacements = useMemo(() => isEditing ? [] : groupProductPlacements(drafts), [drafts, isEditing])
  const canEditPlacements = hasPermission(PRODUCT_PLACEMENT_EDIT_PERMISSION)

  function startEditing() {
    if (!canEditPlacements) {
      return
    }

    setDrafts(cloneProductPlacements(placements))
    setError(null)
    setEditing(true)
  }

  function cancelEditing() {
    setDrafts(cloneProductPlacements(placements))
    setError(null)
    setEditing(false)
  }

  function addPlacement() {
    setDrafts((currentDrafts) => [
      ...currentDrafts,
      {
        CellNumber: '',
        DraftKey: createProductPlacementDraftKey(),
        ProductId: availability.ProductId,
        Qty: 0,
        RowNumber: '',
        StorageId: availability.StorageId || availability.Storage?.Id,
        StorageNumber: '',
      },
    ])
  }

  const updatePlacementDraft = useCallback((index: number, field: keyof ProductPlacement, value: string | number) => {
    setDrafts((currentDrafts) =>
      currentDrafts.map((draft, draftIndex) => (
        draftIndex === index
          ? {
              ...draft,
              [field]: value,
            }
          : draft
      )),
    )
  }, [])

  const removeLocalPlacement = useCallback((index: number) => {
    setDrafts((currentDrafts) => currentDrafts.filter((draft, draftIndex) => draftIndex !== index || isPersistedPlacement(draft)))
  }, [])

  async function savePlacements() {
    if (!canEditPlacements) {
      return
    }

    if (exceedsAvailability) return

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const savedPlacements = await updateProductPlacements(drafts.map(stripProductPlacementDraft))
      setDrafts(cloneProductPlacements(savedPlacements))
      notifications.show({ color: 'green', message: t('Місця зберігання збережено') })
      setEditing(false)
      onClose()
      onProductSaved?.(null)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти місця зберігання'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack className="product-placement-editor" gap="sm">
      <Group className="product-placement-editor__header" justify="space-between" gap="sm" wrap="nowrap">
        <Group gap={8} style={{ minWidth: 0 }}>
          <TableChip tone="storage" value={displayValue(availability.Storage?.Name)} />
          <TableChip tone="product" value={displayValue(availability.Storage?.Organization?.Name)} />
        </Group>
        <Group gap="xs" wrap="nowrap">
          {!isEditing && <Button size="xs" variant="default" leftSection={<RefreshCw size={14} />} onClick={onRefresh}>{t('Оновити розміщення')}</Button>}
          {!isEditing ? (
            <PermissionGate permissionKey={PRODUCT_PLACEMENT_EDIT_PERMISSION}>
              <Button color={CREATE_ACTION_COLOR} size="xs" variant="default" leftSection={<SquarePen size={14} />} onClick={startEditing}>
                {t('Редагувати')}
              </Button>
            </PermissionGate>
          ) : null}
        </Group>
      </Group>

      {exceedsAvailability || error ? (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {exceedsAvailability ? t('Кількість за місцями перевищує вільний залишок на складі') : error}
        </Alert>
      ) : null}

      {isEditing && canEditPlacements ? (
        <Stack className="product-placement-editor__edit-shell" gap="xs">
          <ScrollArea.Autosize className="product-placement-editor__scroll" mah="min(320px, calc(100vh - 360px))" type="auto">
            <Table className="app-static-table product-placement-editor__table" miw={680}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Стелаж')}</Table.Th>
                  <Table.Th>{t('Ряд')}</Table.Th>
                  <Table.Th>{t('Комірка')}</Table.Th>
                  <Table.Th ta="right">{t('Кількість')}</Table.Th>
                  <Table.Th w={44} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {drafts.map((placement, index) => (
                  <ProductPlacementDraftRow key={placement.DraftKey} placement={placement} index={index} isSaving={isSaving} onChange={updatePlacementDraft} onRemove={removeLocalPlacement} />
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          <Group className="product-placement-editor__footer" justify="space-between" gap="sm">
            <Button color={CREATE_ACTION_COLOR} size="xs" leftSection={<Plus size={14} />} disabled={isSaving} onClick={addPlacement}>
              {t('Додати місце')}
            </Button>
            <Group gap="xs">
              <Button size="xs" color="gray" variant="default" disabled={isSaving} onClick={cancelEditing}>
                {t('Скасувати')}
              </Button>
              <Button size="xs" color={CREATE_ACTION_COLOR} leftSection={<Save size={14} />} disabled={exceedsAvailability} loading={isSaving} onClick={() => void savePlacements()}>
                {t('Зберегти')}
              </Button>
            </Group>
          </Group>
        </Stack>
      ) : (
        <ScrollArea.Autosize className="product-placement-editor__scroll" mah="min(300px, calc(100vh - 320px))" type="auto">
          <Table className="app-static-table product-placement-editor__table product-placement-editor__table--readonly" miw={540}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('Місце')}</Table.Th>
                <Table.Th ta="right">{t('Кількість')}</Table.Th>
                <Table.Th ta="right">{t('Партій')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {groupedPlacements.map((placementGroup) => (
                <Table.Tr key={placementGroup.key}>
                  <Table.Td><TableChip tone="storage" value={placementGroup.label} /></Table.Td>
                  <Table.Td className="app-table-number" ta="right">{formatAmount(placementGroup.qty)}</Table.Td>
                  <Table.Td className="app-table-number" ta="right">{placementGroup.count}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea.Autosize>
      )}
    </Stack>
  )
}

const ProductPlacementDraftRow = memo(function ProductPlacementDraftRow({ placement, index, isSaving, onChange, onRemove }: {
  placement: ProductPlacementDraft
  index: number
  isSaving: boolean
  onChange: (index: number, field: keyof ProductPlacement, value: string | number) => void
  onRemove: (index: number) => void
}) {
  const { t } = useI18n()
  return (
    <Table.Tr>
      <Table.Td>
        <TextInput
          disabled={isSaving}
          className="product-placement-editor__field"
          maxLength={5}
          size="xs"
          value={placement.StorageNumber || ''}
          onChange={(event) => onChange(index, 'StorageNumber', event.currentTarget.value)}
        />
      </Table.Td>
      <Table.Td>
        <TextInput
          disabled={isSaving}
          className="product-placement-editor__field"
          maxLength={5}
          size="xs"
          value={placement.RowNumber || ''}
          onChange={(event) => onChange(index, 'RowNumber', event.currentTarget.value)}
        />
      </Table.Td>
      <Table.Td>
        <TextInput
          disabled={isSaving}
          className="product-placement-editor__field"
          maxLength={5}
          size="xs"
          value={placement.CellNumber || ''}
          onChange={(event) => onChange(index, 'CellNumber', event.currentTarget.value)}
        />
      </Table.Td>
      <Table.Td className="app-table-number">
        <NumberInput
          disabled={isSaving}
          className="product-placement-editor__field product-placement-editor__field--qty"
          hideControls
          min={0}
          size="xs"
          value={placement.Qty || 0}
          onChange={(value) => onChange(index, 'Qty', readPlacementNumber(value))}
        />
      </Table.Td>
      <Table.Td>
        <TableRowAction
          action="delete"
          disabled={isSaving || isPersistedPlacement(placement)}
          label={t('Видалити новий рядок')}
          onClick={() => onRemove(index)}
        />
      </Table.Td>
    </Table.Tr>
  )
})

function OneCPlacementUpdateMark() {
  const { t } = useI18n()
  const hint = t(ONE_C_PLACEMENT_UPDATE_HINT)
  return (
    <Tooltip label={hint} withArrow withinPortal>
      <span className="product-placement-onec-mark" role="img" aria-label={hint} title={hint}>
        <CircleAlert size={16} aria-hidden="true" />
      </span>
    </Tooltip>
  )
}

function hasOneCPlacementToUpdate(placements: ProductPlacement[]): boolean {
  return placements.some((placement) => placement.NeedsUpdateAfterOneCSync === true)
}

function TotalQtyTile({ label, value }: { label: string; value?: number | null }) {
  const numeric = Number(value) || 0

  return (
    <Stack gap={0} style={{ minWidth: 0 }}>
      <Group gap={8} align="center" wrap="nowrap">
        <Text className="app-money" size="xl" fw={700} lh={1.05}>
          {formatAmount(value)}
        </Text>
        {numeric > 0 && <span className="product-stock-dot" aria-hidden="true" />}
      </Group>
      <Text size="xs" c="dimmed" lh={1.2} lineClamp={2}>
        {label}
      </Text>
    </Stack>
  )
}

function cloneProductPlacements(placements: ProductPlacement[]): ProductPlacementDraft[] {
  return groupProductPlacementsForEditing(placements).map((placement) => ({
    ...placement,
    DraftKey: createProductPlacementDraftKey(placement),
  }))
}

function createProductPlacementDraftKey(placement?: ProductPlacement): string {
  if (placement?.NetUid) {
    return placement.NetUid
  }

  if (placement?.Id) {
    return String(placement.Id)
  }

  return `new-${Math.random().toString(36).slice(2)}`
}

function stripProductPlacementDraft(placement: ProductPlacementDraft): ProductPlacement {
  const { DraftKey: _draftKey, ...payload } = placement
  void _draftKey

  return payload
}

function getProductPlacementsKey(placements: ProductPlacement[]): string {
  return placements.map((placement, index) => `${placement.NetUid || placement.Id || index}:${placement.Qty || 0}`).join('|')
}

function isPlacementQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function sumProductPlacementQty(placements: ProductPlacement[]): number {
  return placements.reduce((total, placement) => total + readPlacementNumber(placement.Qty || 0), 0)
}

function groupProductPlacements(placements: ProductPlacement[]): ProductPlacementGroup[] {
  const groups = new Map<string, ProductPlacementGroup>()

  placements.forEach((placement) => {
    const storageNumber = placement.StorageNumber?.trim() || '-'
    const rowNumber = placement.RowNumber?.trim() || '-'
    const cellNumber = placement.CellNumber?.trim() || '-'
    const key = `${storageNumber}|${rowNumber}|${cellNumber}`
    const currentGroup = groups.get(key)

    if (currentGroup) {
      currentGroup.count += 1
      currentGroup.qty += readPlacementNumber(placement.Qty || 0)
      return
    }

    groups.set(key, {
      count: 1,
      key,
      label: `${storageNumber} / ${rowNumber} / ${cellNumber}`,
      qty: readPlacementNumber(placement.Qty || 0),
    })
  })

  return Array.from(groups.values())
}

function isPersistedPlacement(placement: ProductPlacement): boolean {
  return Boolean(placement.Id || placement.NetUid)
}

function readPlacementNumber(value: number | string): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  const parsedValue = Number(value)

  return Number.isFinite(parsedValue) ? parsedValue : 0
}
