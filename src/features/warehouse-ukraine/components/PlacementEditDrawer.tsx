import { TableChip } from '../../../shared/ui/TableChip'
import { Button, Checkbox, Group, NumberInput, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { useMemo } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import type {
  DynamicProductPlacement,
  DynamicProductPlacementRow,
  PlacementOrderItem,
  PlacementProductPlacement,
  PlacementStorage,
} from '../placementsTypes'

type PlacementEditDrawerProps = {
  opened: boolean
  item: PlacementOrderItem | null
  row: DynamicProductPlacementRow | null
  selectedStorage: PlacementStorage | null
  onClose: () => void
  onApply: (placements: DynamicProductPlacement[]) => void
}

type PlacementDraftState = {
  editing: DynamicProductPlacement | null
  useNewAddress: boolean
  storageNumber: string
  rowNumber: string
  cellNumber: string
  selectedAddress: string
  qty: number
}

const MAX_PLACEMENT_NAME_LENGTH = 5

function buildAddress(placement: PlacementProductPlacement): string {
  return placement.StorageNumber + '-' + (placement.RowNumber ? placement.RowNumber + '-' : '') + placement.CellNumber
}

function sumQty(placements: DynamicProductPlacement[]): number {
  return placements.reduce((total, placement) => total + (placement.Qty || 0), 0)
}

function sumQtyExcept(placements: DynamicProductPlacement[], excluded: DynamicProductPlacement): number {
  return placements.reduce((total, placement) => total + (placement === excluded ? 0 : placement.Qty || 0), 0)
}

function isPlaceholderPlacement(placement: DynamicProductPlacement): boolean {
  return !placement.IsApplied
    && (placement.StorageNumber || 'N') === 'N'
    && (placement.RowNumber || 'N') === 'N'
    && (placement.CellNumber || 'N') === 'N'
}

function completePlacementsToRowQty(
  placements: DynamicProductPlacement[],
  rowQty: number,
): DynamicProductPlacement[] {
  const placedQty = sumQty(placements)
  const remainderQty = rowQty - placedQty

  if (remainderQty <= 0) {
    return placements
  }

  const placeholder = placements.find(isPlaceholderPlacement)

  if (placeholder) {
    return placements.map((placement) =>
      placement === placeholder ? { ...placement, Qty: (placement.Qty || 0) + remainderQty } : placement,
    )
  }

  return [
    ...placements,
    { StorageNumber: 'N', RowNumber: 'N', CellNumber: 'N', Qty: remainderQty, IsApplied: false },
  ]
}

function placementKey(placement: DynamicProductPlacement, index: number): string {
  if (placement.NetUid || placement.Id) {
    return String(placement.NetUid || placement.Id)
  }

  return `${placement.StorageNumber || 'N'}-${placement.RowNumber || 'N'}-${placement.CellNumber || 'N'}-${placement.Qty || 0}-${index}`
}

export function PlacementEditDrawer({
  opened,
  item,
  row,
  selectedStorage,
  onClose,
  onApply,
}: PlacementEditDrawerProps) {
  const { t } = useI18n()
  const [placements, setPlacements] = useValueState<DynamicProductPlacement[]>(() =>
    row ? row.DynamicProductPlacements.map((placement) => ({ ...placement })) : [],
  )
  const [draft, setDraft] = useValueState<PlacementDraftState | null>(null)
  const [error, setError] = useValueState<string | null>(null)

  const rowQty = row?.Qty || 0
  const product = item?.Product
  const availableAddresses = useMemo<PlacementProductPlacement[]>(() => {
    const productPlacements = product?.ProductPlacements || []

    return productPlacements.reduce<PlacementProductPlacement[]>((addresses, placement) => {
      if (selectedStorage && placement.Storage?.NetUid !== selectedStorage.NetUid) {
        return addresses
      }

      addresses.push({ ...placement, Address: buildAddress(placement) })
      return addresses
    }, [])
  }, [product, selectedStorage])

  const placedQty = sumQty(placements)
  const canAddPlacements = rowQty > placedQty

  function openDraft(placement: DynamicProductPlacement | null) {
    const excludedQty = placement ? sumQtyExcept(placements, placement) : placedQty
    const defaultQty = placement?.Qty || Math.max(rowQty - excludedQty, 0)
    const hasAddresses = availableAddresses.length > 0
    const isExistingCustomOrKnownPlacement = Boolean(placement && !isPlaceholderPlacement(placement))
    const matchedAddress = isExistingCustomOrKnownPlacement && placement
      ? availableAddresses.find(
          (address) =>
            ((address.StorageNumber || '') === (placement.StorageNumber || '') &&
              (address.RowNumber || '') === (placement.RowNumber || '') &&
              (address.CellNumber || '') === (placement.CellNumber || '')) ||
            address.Address === buildAddress(placement),
        )
      : undefined

    setError(null)
    setDraft({
      editing: placement,
      useNewAddress: isExistingCustomOrKnownPlacement ? !matchedAddress : !hasAddresses,
      storageNumber: isExistingCustomOrKnownPlacement ? placement?.StorageNumber || '' : '',
      rowNumber: isExistingCustomOrKnownPlacement ? placement?.RowNumber || '' : '',
      cellNumber: isExistingCustomOrKnownPlacement ? placement?.CellNumber || '' : '',
      selectedAddress: matchedAddress?.Address || (hasAddresses ? availableAddresses[0].Address || '' : ''),
      qty: defaultQty,
    })
  }

  function removePlacement(placement: DynamicProductPlacement) {
    setPlacements((current) => current.filter((entry) => entry !== placement))
  }

  function acceptDraft() {
    if (!draft) {
      return
    }

    const excludedQty = draft.editing ? sumQtyExcept(placements, draft.editing) : placedQty

    if (!draft.qty || draft.qty <= 0 || draft.qty % 1 !== 0) {
      setError(t('Доступна Кількість 0'))
      return
    }

    if (draft.qty + excludedQty > rowQty) {
      setError(t('Невірна кількість'))
      return
    }

    if (
      draft.useNewAddress &&
      (draft.storageNumber.length > MAX_PLACEMENT_NAME_LENGTH ||
        draft.rowNumber.length > MAX_PLACEMENT_NAME_LENGTH ||
        draft.cellNumber.length > MAX_PLACEMENT_NAME_LENGTH)
    ) {
      setError(t('Текст не може перевищувати 5 символів'))
      return
    }

    let storageNumber = draft.storageNumber
    let rowNumber = draft.rowNumber
    let cellNumber = draft.cellNumber

    if (!draft.useNewAddress) {
      const target = availableAddresses.find((address) => address.Address === draft.selectedAddress)

      if (target) {
        storageNumber = target.StorageNumber || 'N'
        rowNumber = target.RowNumber || 'N'
        cellNumber = target.CellNumber || 'N'
      }
    } else {
      storageNumber = storageNumber || 'N'
      rowNumber = rowNumber || 'N'
      cellNumber = cellNumber || 'N'
    }

    setPlacements((current) => {
      if (draft.editing) {
        return current.map((entry) =>
          entry === draft.editing
            ? { ...entry, Qty: draft.qty, StorageNumber: storageNumber, RowNumber: rowNumber, CellNumber: cellNumber }
            : entry,
        )
      }

      return [
        ...current,
        { Qty: draft.qty, StorageNumber: storageNumber, RowNumber: rowNumber, CellNumber: cellNumber, IsApplied: false },
      ]
    })
    setDraft(null)
    setError(null)
  }

  function handleApply() {
    if (placedQty > rowQty) {
      setError(t('Невірна кількість'))
      return
    }

    onApply(completePlacementsToRowQty(placements, rowQty).map((placement) => ({ ...placement })))
  }

  const headerText = product
    ? `${product.VendorCode || ''} ${product.NameUA || product.Name || ''} ${rowQty} ${t('шт')}`.trim()
    : ''

  return (
    <AppDrawer
      opened={opened}
      size="lg"
      title={t('Розміщення')}
      onClose={onClose}
      footer={
        draft ? null : (
          <>
            <Button color="gray" variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} onClick={handleApply}>
              {t('Зберегти')}
            </Button>
          </>
        )
      }
    >
      <Stack gap={8}>
        <Text fw={600}>{headerText}</Text>
        <Text c="dimmed" size="sm">
          {`${t('Доступна К-сть')} ${Math.max(rowQty - placedQty, 0)}`}
        </Text>

        {(product?.ProductPlacements?.length ?? 0) > 0 && (
          <Stack gap={4}>
            <Text c="dimmed" fw={600} size="xs">
              {t('Наявні розміщення товару')}
            </Text>
            <Table.ScrollContainer minWidth={480}>
            <Table className="app-static-table" withTableBorder withColumnBorders>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t('Склад')}</Table.Th>
                  <Table.Th>{t('Ряд')}</Table.Th>
                  <Table.Th>{t('Полиця')}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {(product?.ProductPlacements || []).map((placement, index) => (
                  <Table.Tr key={placement.Id ?? index}>
                    <Table.Td><TableChip tone="storage" value={placement.StorageNumber || placement.Storage?.Name || ''} /></Table.Td>
                    <Table.Td>{placement.RowNumber || ''}</Table.Td>
                    <Table.Td>{placement.CellNumber || ''}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            </Table.ScrollContainer>
          </Stack>
        )}

        <Table.ScrollContainer minWidth={480}>
            <Table className="app-static-table" withTableBorder withColumnBorders>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>#</Table.Th>
              <Table.Th>{t('Склад')}</Table.Th>
              <Table.Th>{t('Ряд')}</Table.Th>
              <Table.Th>{t('Полиця')}</Table.Th>
              <Table.Th>{t('К-сть')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {placements.map((placement, index) => (
              <Table.Tr
                key={placementKey(placement, index)}
                style={{ cursor: placement.IsApplied ? 'default' : 'pointer' }}
                onClick={() => !placement.IsApplied && openDraft(placement)}
              >
                <Table.Td>{index + 1}</Table.Td>
                <Table.Td><TableChip tone="storage" value={placement.StorageNumber} /></Table.Td>
                <Table.Td>{placement.RowNumber}</Table.Td>
                <Table.Td>{placement.CellNumber}</Table.Td>
                <Table.Td className="app-table-number">{placement.Qty}</Table.Td>
                <Table.Td>
                  {!placement.IsApplied && (
                    <TableRowAction
                      action="delete"
                      label={t('Видалити')}
                      onClick={() => removePlacement(placement)}
                    />
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
            </Table.ScrollContainer>

        {!draft && (
          <Group>
              <Button color={CREATE_ACTION_COLOR} disabled={!canAddPlacements} onClick={() => openDraft(null)}>
              {t('Додати')}
            </Button>
          </Group>
        )}

        {draft && (
          <Stack gap={8}>
            <Text fw={600}>{t('Оприходування')}</Text>
            <TextInput w={220} maw="100%" readOnly label={t('Код Виробника')} value={product?.VendorCode || ''} />

            {availableAddresses.length > 0 && (
              <Checkbox
                checked={draft.useNewAddress}
                label={t('Нова адреса')}
                onChange={(event) => setDraft({ ...draft, useNewAddress: event.currentTarget.checked })}
              />
            )}

            {draft.useNewAddress ? (
              <Group align="end" gap={8}>
                <TextInput
                  w={140} maw="100%"
                  label={t('Склад')}
                  value={draft.storageNumber}
                  onChange={(event) => setDraft({ ...draft, storageNumber: event.currentTarget.value })}
                />
                <TextInput
                  w={140} maw="100%"
                  label={t('Ряд')}
                  value={draft.rowNumber}
                  onChange={(event) => setDraft({ ...draft, rowNumber: event.currentTarget.value })}
                />
                <TextInput
                  w={140} maw="100%"
                  label={t('Полиця')}
                  value={draft.cellNumber}
                  onChange={(event) => setDraft({ ...draft, cellNumber: event.currentTarget.value })}
                />
              </Group>
            ) : (
              <Select
                data={availableAddresses.map((address) => address.Address || '')}
                w={440} maw="100%"
                label={t('На адресу')}
                value={draft.selectedAddress}
                onChange={(value) => setDraft({ ...draft, selectedAddress: value || '' })}
              />
            )}

            <NumberInput w={140} maw="100%"
              allowDecimal={false}
              label={t('Кількість')}
              min={1}
              value={draft.qty}
              onChange={(value) => setDraft({ ...draft, qty: typeof value === 'number' ? value : Number(value) || 0 })}
            />

            {error && (
              <Text c="red" size="sm">
                {error}
              </Text>
            )}

            <Group justify="flex-end">
              <Button color="gray" variant="default" onClick={() => setDraft(null)}>
                {t('Скасувати')}
              </Button>
              <Button onClick={acceptDraft}>{t('Зберегти')}</Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </AppDrawer>
  )
}
