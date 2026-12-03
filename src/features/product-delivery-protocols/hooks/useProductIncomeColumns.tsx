import { ActionIcon, Group, Stack, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { BetweenVerticalEnd, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { ProductIncomeNumericCell } from '../components/ProtocolIncomeSections'
import type { ProtocolIncomeModel } from '../hooks/useProtocolIncomeModel'
import type { DynamicProductPlacementRow, IncomeGridRow } from '../productIncomeTypes'
import {
  columnHasAppliedPlacements,
  columnKey,
  formatDate,
  formatIncomeNumber,
  formatIncomeQty,
  lastSpecificationNumberProp,
  lastSpecificationProp,
  PRODUCT_INCOME_QTY_COLUMN_WIDTH,
} from '../utils/protocolIncomeHelpers'

type ProductIncomeColumnsParams = {
  canEditPlacements: boolean
  canUseIncome: boolean
  isPlaced: boolean
  model: ProtocolIncomeModel
}

export function useProductIncomeColumns({
  canEditPlacements,
  canUseIncome,
  isPlaced,
  model,
}: ProductIncomeColumnsParams): DataTableColumn<IncomeGridRow>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<IncomeGridRow>[]>(() => {
    const fixedColumns: DataTableColumn<IncomeGridRow>[] = [
      {
        id: 'name',
        header: t('Назва'),
        minWidth: 220,
        cell: (gridRow) =>
          gridRow.item.SupplyInvoiceOrderItem?.Product?.Name ||
          gridRow.item.SupplyInvoiceOrderItem?.Product?.NameUA ||
          '-',
      },
      {
        id: 'vendorCode',
        header: t('Код Виробника'),
        width: 160,
        cell: (gridRow) => <TableChip tone="product" value={gridRow.item.SupplyInvoiceOrderItem?.Product?.VendorCode || '-'} />,
      },
      {
        id: 'qty',
        header: t('К-сть'),
        accessor: (gridRow) => gridRow.item.Qty ?? 0,
        width: PRODUCT_INCOME_QTY_COLUMN_WIDTH,
        minWidth: PRODUCT_INCOME_QTY_COLUMN_WIDTH,
        maxWidth: PRODUCT_INCOME_QTY_COLUMN_WIDTH,
        align: 'right',
        enableResizing: false,
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeQty(gridRow.item.Qty ?? 0)}</ProductIncomeNumericCell>,
      },
      {
        id: 'measureUnit',
        header: t('Одиниця виміру'),
        width: 110,
        cell: (gridRow) => gridRow.item.SupplyInvoiceOrderItem?.Product?.MeasureUnit?.Name || '-',
      },
      {
        id: 'netWeight',
        header: t('Вага Нетто'),
        width: 120,
        align: 'right',
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeNumber(gridRow.item.NetWeight || 0, 3)}</ProductIncomeNumericCell>,
      },
      {
        id: 'grossWeight',
        header: t('Вага Брутто'),
        width: 120,
        align: 'right',
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeNumber(gridRow.item.GrossWeight || 0, 3)}</ProductIncomeNumericCell>,
      },
      {
        id: 'specificationCode',
        header: t('Митний код'),
        width: 140,
        cell: (gridRow) => <TableChip tone="neutral" value={lastSpecificationProp(gridRow.item, 'SpecificationCode') || '-'} />,
      },
      {
        id: 'customsRate',
        header: t('Мито %'),
        width: 90,
        align: 'right',
        cell: (gridRow) => {
          const value = lastSpecificationNumberProp(gridRow.item, 'DutyPercent')

          return value == null ? '-' : <ProductIncomeNumericCell>{formatIncomeNumber(value, 2)}</ProductIncomeNumericCell>
        },
      },
      {
        id: 'customsValue',
        header: t('Митна вартість'),
        width: 130,
        align: 'right',
        cell: (gridRow) => {
          const value = lastSpecificationNumberProp(gridRow.item, 'CustomsValue')

          return value == null ? '-' : <ProductIncomeNumericCell>{formatIncomeNumber(value, 2)}</ProductIncomeNumericCell>
        },
      },
      {
        id: 'unitPrice',
        header: t('Ціна за одиницю нетто'),
        width: 140,
        align: 'right',
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeNumber(gridRow.item.UnitPrice || 0, 2)}</ProductIncomeNumericCell>,
      },
      {
        id: 'isPlaced',
        header: t('Оприходуваний'),
        width: 120,
        align: 'center',
        cell: (gridRow) => (
          <TableChip tone={gridRow.item.IsPlaced ? 'success' : 'danger'} value={gridRow.item.IsPlaced ? t('Так') : t('Ні')} />
        ),
      },
      {
        id: 'isImported',
        header: t('Імпорт'),
        width: 90,
        align: 'center',
        cell: (gridRow) => (
          <span className={`app-role-pill ${gridRow.item.ProductIsImported ? 'is-orange' : 'is-gray'}`}>
            {gridRow.item.ProductIsImported ? t('Так') : '-'}
          </span>
        ),
      },
      {
        id: 'totalNetPrice',
        header: t('Заг. вартість нетто'),
        width: 140,
        align: 'right',
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeNumber(gridRow.item.TotalNetPrice || 0, 2)}</ProductIncomeNumericCell>,
      },
      {
        id: 'placedQty',
        header: t('К-сть оприходуваних'),
        width: 160,
        align: 'right',
        cell: (gridRow) => <ProductIncomeNumericCell>{formatIncomeQty(gridRow.item.PlacedQty || 0)}</ProductIncomeNumericCell>,
      },
    ]

    const dynamicColumns: DataTableColumn<IncomeGridRow>[] = (
      model.packingList?.DynamicProductPlacementColumns || []
    ).map((column) => {
      const key = columnKey(column)
      const canDelete = canEditPlacements && canUseIncome && !isPlaced && !columnHasAppliedPlacements(column)

      return {
        id: `dynamic-${key}`,
        width: 220,
        minWidth: 180,
        enableSorting: false,
        header: (
          <Group gap="xs" justify="space-between" wrap="nowrap">
            <Text size="sm">{formatDate(column.FromDate)}</Text>
            <Group gap={4} wrap="nowrap">
              {canEditPlacements && (
                <Tooltip label={t(columnHasAppliedPlacements(column) ? 'Для решти товару додайте нову колонку: ця колонка вже містить оприбутковані розміщення' : 'Перемістити залишки')}>
                  <ActionIcon
                    aria-label={t('Перемістити залишки')}
                    color="gray"
                    disabled={!canUseIncome || isPlaced || model.isDirty || model.isSaving || columnHasAppliedPlacements(column)}
                    size="sm"
                    variant="subtle"
                    onClick={() => model.handleMoveRemnants(column)}
                  >
                    <BetweenVerticalEnd size={16} />
                  </ActionIcon>
                </Tooltip>
              )}
              {canDelete && (
                <Tooltip label={t('Видалити')}>
                  <ActionIcon
                    aria-label={t('Видалити')}
                    color="red"
                    disabled={!canUseIncome || isPlaced || model.isDirty || model.isSaving}
                    size="sm"
                    variant="subtle"
                    onClick={() => model.setColumnToRemove(column)}
                  >
                    <Trash2 size={16} />
                  </ActionIcon>
                </Tooltip>
              )}
            </Group>
          </Group>
        ),
        cell: (gridRow) => {
          // Legacy contract: the cell does NOT edit the qty inline — clicking it
          // opens the placements panel (add/remove/edit cells + quantities) and
          // the row qty is derived from the placements sum. Items without a row
          // in this column get a synthetic empty row so placements can be added.
          const row: DynamicProductPlacementRow = gridRow.rowsByColumn.get(key) || {
            Qty: 0,
            PackingListPackageOrderItemId: gridRow.item.Id,
            DynamicProductPlacements: [],
          }
          const canOpen = canEditPlacements && canUseIncome && !isPlaced && !model.isSaving

          return (
            <UnstyledButton
              disabled={!canOpen}
              data-testid="placement-cell"
              data-item-id={gridRow.item.Id}
              data-placed-qty={row.Qty || 0}
              style={{ cursor: canOpen ? 'pointer' : 'default', display: 'block', width: '100%' }}
              onClick={() => canOpen && model.handleOpenPlacements(gridRow, key, row)}
            >
              <Stack gap={2}>
                <ProductIncomeNumericCell>{formatIncomeQty(row.Qty || 0)}</ProductIncomeNumericCell>
                {/* Legacy cell text: Storage-Row-Cell - Qty per placement */}
                {row.DynamicProductPlacements.map((placement, placementIndex) => (
                  <Text
                    key={placement.NetUid || placement.Id || placementIndex}
                    c={placement.IsApplied ? 'teal' : 'dimmed'}
                    size="xs"
                  >
                    {`${placement.StorageNumber || 'N'}-${placement.RowNumber ? `${placement.RowNumber}-` : ''}${placement.CellNumber || 'N'} - ${placement.Qty || 0}`}
                  </Text>
                ))}
              </Stack>
            </UnstyledButton>
          )
        },
      }
    })

    return [...fixedColumns, ...dynamicColumns]
  }, [canEditPlacements, canUseIncome, isPlaced, model, t])
}
