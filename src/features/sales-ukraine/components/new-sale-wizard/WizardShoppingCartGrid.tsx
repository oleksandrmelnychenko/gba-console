import { TableChip } from '../../../../shared/ui/TableChip'
import { Box, Group, Text } from '@mantine/core'
import { memo, useMemo } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { DataTable } from '../../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../../shared/ui/table-row-action'
import { roundMoney } from '../../saleMoney'
import type { SalesUkraineOrderItem } from '../../types'
import {
  computeOrderItem1CRowMetrics,
  displayCartValue,
  wizardPercentFormatter,
  wizardPriceFormatter,
  wizardQtyFormatter,
  type WizardCart1CRowMetrics,
} from './wizardCartColumns'
import { getWizardCartTotals, type WizardCartTotals } from './wizardCartTotals'
import '../../../../shared/ui/data-table/data-table.css'

const WIZARD_CART_TABLE_MIN_WIDTH = 1760
const WIZARD_CART_TABLE_LAYOUT: DataTableDefaultLayout = {
  columnPinning: {
    right: ['actions'],
  },
  columnSizing: {
    actions: 56,
    autoDiscount: 84,
    basePriceLocal: 100,
    coefficient: 64,
    comment: 128,
    discountedPriceEur: 122,
    discountedPriceLocal: 112,
    index: 44,
    manualDiscount: 84,
    measureUnit: 64,
    name: 240,
    originalNumber: 132,
    qty: 86,
    responsible: 150,
    specificationCode: 114,
    subtotalLocal: 108,
    totalEur: 108,
    totalLocal: 108,
    totalWithoutDiscountsLocal: 122,
    updatedAt: 146,
    vatAmount: 96,
    vatRate: 76,
    vendorCode: 136,
  },
  columnVisibility: { comment: false, originalNumber: false },
  density: 'compact',
}

type WizardCartGridRow = {
  index: number
  item: SalesUkraineOrderItem
  metrics: WizardCart1CRowMetrics
}

export const WizardShoppingCartGrid = memo(function WizardShoppingCartGrid({
  busy = false,
  isVatSale = false,
  items,
  localCurrencyCode,
  useEurToUah,
  toolbarPortalTarget,
  totals: providedTotals,
  onCrossSell,
  onRemove,
  onRowClick,
}: {
  busy?: boolean
  isVatSale?: boolean
  items: SalesUkraineOrderItem[]
  localCurrencyCode: string
  useEurToUah: boolean
  totals?: WizardCartTotals
  toolbarPortalTarget?: Element | null
  onCrossSell?: (item: SalesUkraineOrderItem) => void
  onRemove?: (item: SalesUkraineOrderItem) => void
  onRowClick?: (item: SalesUkraineOrderItem) => void
}) {
  const { t } = useI18n()
  const totals = useMemo(() => providedTotals ?? getWizardCartTotals(items, useEurToUah), [items, useEurToUah, providedTotals])

  const rows = useMemo<WizardCartGridRow[]>(
    () => items.map((item, index) => ({
      index,
      item,
      metrics: computeOrderItem1CRowMetrics(item, { isVatSale, useEurToUah }),
    })),
    [isVatSale, items, useEurToUah],
  )

  const summary = useMemo(() => {
    let totalWithoutDiscounts = 0
    let totalVat = 0

    for (const row of rows) {
      totalWithoutDiscounts += row.metrics.totalWithoutDiscountsLocal
      totalVat += row.metrics.vatAmount
    }

    return {
      totalWithoutDiscounts: roundMoney(totalWithoutDiscounts),
      totalVat: roundMoney(totalVat),
    }
  }, [rows])

  const columns = useMemo<DataTableColumn<WizardCartGridRow>[]>(() => {
    const result: DataTableColumn<WizardCartGridRow>[] = [
      {
        id: 'index',
        header: '№',
        align: 'right',
        accessor: (row) => row.index + 1,
        cell: (row) => <WizardCartTextCell value={String(row.index + 1)} />,
        width: 44,
        minWidth: 40,
      },
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (row) => row.metrics.vendorCode,
        cell: (row) => (
          <Group className="new-sale-cart__product-cell" gap={4} wrap="nowrap">
            {onCrossSell && (
              <TableRowAction
                action="recommend"
                disabled={busy}
                label={t('Кросс-продажі до товару')}
                onClick={(event) => {
                  event.preventDefault()
                  onCrossSell(row.item)
                }}
              />
            )}
            <TableChip tone="product" value={displayCartValue(row.metrics.vendorCode)} />
          </Group>
        ),
        width: 136,
        minWidth: 112,
      },
      {
        id: 'name',
        header: t('Номенклатура'),
        accessor: (row) => row.metrics.name,
        cell: (row) => <WizardCartTextCell strong value={displayCartValue(row.metrics.name)} />,
        width: 240,
        minWidth: 190,
        fill: true,
      },
      {
        id: 'specificationCode',
        header: t('Митний код'),
        accessor: (row) => row.metrics.specificationCode,
        cell: (row) => <TableChip tone="neutral" value={displayCartValue(row.metrics.specificationCode)} />,
        width: 114,
        minWidth: 100,
      },
      {
        id: 'qty',
        header: t('Кількість'),
        align: 'right',
        className: 'new-sale-cart__quantity-column',
        accessor: (row) => row.metrics.qty,
        cell: (row) => <WizardCartValueCell value={wizardQtyFormatter.format(row.metrics.qty)} />,
        width: 86,
        minWidth: 74,
      },
      {
        id: 'measureUnit',
        header: t('Од.'),
        accessor: (row) => row.metrics.measureUnit,
        cell: (row) => <WizardCartTextCell value={row.metrics.measureUnit} />,
        width: 64,
        minWidth: 54,
      },
      {
        id: 'coefficient',
        header: t('К.'),
        align: 'right',
        accessor: (row) => row.metrics.coefficient,
        cell: (row) => <WizardCartValueCell value={wizardQtyFormatter.format(row.metrics.coefficient)} />,
        width: 64,
        minWidth: 56,
      },
      {
        id: 'basePriceLocal',
        header: t('Ціна'),
        align: 'right',
        accessor: (row) => row.metrics.basePriceLocal,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.basePriceLocal)} />,
        width: 100,
        minWidth: 88,
      },
      {
        id: 'totalWithoutDiscountsLocal',
        header: t('Сума без знижок'),
        align: 'right',
        accessor: (row) => row.metrics.totalWithoutDiscountsLocal,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.totalWithoutDiscountsLocal)} />,
        width: 122,
        minWidth: 104,
      },
      {
        id: 'autoDiscount',
        header: t('% Авт. зн.'),
        align: 'right',
        accessor: (row) => row.metrics.autoDiscount,
        cell: (row) => (
          <WizardCartValueCell
            value={row.metrics.autoDiscount !== 0 ? wizardPercentFormatter.format(row.metrics.autoDiscount) : ''}
          />
        ),
        width: 84,
        minWidth: 76,
      },
      {
        id: 'manualDiscount',
        header: t('% Руч. зн.'),
        align: 'right',
        accessor: (row) => row.metrics.manualDiscount,
        cell: (row) => (
          <WizardCartValueCell
            value={row.metrics.manualDiscount !== 0 ? wizardPercentFormatter.format(row.metrics.manualDiscount) : ''}
          />
        ),
        width: 84,
        minWidth: 76,
      },
      {
        id: 'discountedPriceLocal',
        header: t('Ціна зі зн.'),
        align: 'right',
        className: 'new-sale-cart__cell--discount-local',
        accessor: (row) => row.metrics.discountedPriceLocal,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.discountedPriceLocal)} />,
        width: 112,
        minWidth: 96,
      },
      {
        id: 'discountedPriceEur',
        header: t('Ціна зі зн. (EUR)'),
        align: 'right',
        className: 'new-sale-cart__cell--discount-eur',
        accessor: (row) => row.metrics.discountedPriceEur,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.discountedPriceEur)} />,
        width: 122,
        minWidth: 104,
      },
      {
        id: 'subtotalLocal',
        header: t('Сума'),
        align: 'right',
        accessor: (row) => row.metrics.subtotalLocal,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.subtotalLocal)} />,
        width: 108,
        minWidth: 92,
      },
      {
        id: 'vatRate',
        header: t('% ПДВ'),
        align: 'right',
        accessor: (row) => row.metrics.vatRateLabel,
        cell: (row) => <WizardCartTextCell value={row.metrics.vatRateLabel} />,
        width: 76,
        minWidth: 68,
      },
      {
        id: 'vatAmount',
        header: t('Сума ПДВ'),
        align: 'right',
        accessor: (row) => row.metrics.vatAmount,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.vatAmount)} />,
        width: 96,
        minWidth: 84,
      },
      {
        id: 'totalLocal',
        header: t('Всього'),
        align: 'right',
        accessor: (row) => row.metrics.totalLocal,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.totalLocal)} />,
        width: 108,
        minWidth: 92,
      },
      {
        id: 'totalEur',
        header: t('Всього (EUR)'),
        align: 'right',
        accessor: (row) => row.metrics.totalEur,
        cell: (row) => <WizardCartValueCell value={wizardPriceFormatter.format(row.metrics.totalEur)} />,
        width: 108,
        minWidth: 92,
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        accessor: (row) => row.metrics.responsible,
        cell: (row) => <WizardCartTextCell value={displayCartValue(row.metrics.responsible)} />,
        width: 150,
        minWidth: 120,
      },
      {
        id: 'updatedAt',
        header: t('Дата зміни'),
        accessor: (row) => row.metrics.updatedAt,
        cell: (row) => <WizardCartTextCell value={displayCartValue(row.metrics.updatedAt)} />,
        width: 146,
        minWidth: 128,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        accessor: (row) => row.metrics.comment,
        cell: (row) => <WizardCartTextCell value={displayCartValue(row.metrics.comment)} />,
        width: 128,
        minWidth: 104,
      },
      {
        id: 'originalNumber',
        header: t('Ориг. номер'),
        accessor: (row) => row.metrics.originalNumber,
        cell: (row) => <TableChip tone="product" value={displayCartValue(row.metrics.originalNumber)} />,
        width: 132,
        minWidth: 110,
      },
    ]

    if (onRemove) {
      result.push({
        id: 'actions',
        header: '',
        cell: (row) => (
          <Group className="new-sale-cart__actions" gap={2} justify="flex-start" wrap="nowrap">
            <TableRowAction
              action="delete"
              disabled={busy}
              label={t('Видалити')}
              onClick={(event) => {
                event.preventDefault()
                onRemove?.(row.item)
              }}
            />
          </Group>
        ),
        width: 56,
        minWidth: 52,
        enableSorting: false,
      })
    }

    return result
  }, [busy, onCrossSell, onRemove, t])

  return (
    <div className="new-sale-cart">
      <Box className="new-sale-cart__table">
        <DataTable
          columns={columns}
          data={rows}
          defaultLayout={WIZARD_CART_TABLE_LAYOUT}
          distributeAvailableWidth
          emptyText={t('Кошик порожній')}
          getRowId={(row) => String(row.item.NetUid || row.item.Id || row.index)}
          isLoading={busy && rows.length === 0}
          layoutVersion="new-sale-wizard-cart-4"
          height="100%"
          minWidth={WIZARD_CART_TABLE_MIN_WIDTH}
          showDensityToggle
          showLayoutControls
          showToolbar
          toolbarPortalTarget={toolbarPortalTarget}
          tableId="new-sale-wizard-cart"
          onRowClick={onRowClick ? (row) => onRowClick(row.item) : undefined}
        />
      </Box>

      {rows.length > 0 && (
        <div className="new-sale-cart__totals">
          <div className="new-sale-cart__total">
            <span>{t('К-сть')}</span>
            <strong>{wizardQtyFormatter.format(totals.quantity)}</strong>
          </div>
          <div className="new-sale-cart__total">
            <span>{t('Сума без зн.')}</span>
            <strong>{wizardPriceFormatter.format(summary.totalWithoutDiscounts)}</strong>
          </div>
          {isVatSale && (
            <div className="new-sale-cart__total">
              <span>{t('Сума ПДВ')}</span>
              <strong>{wizardPriceFormatter.format(summary.totalVat)}</strong>
            </div>
          )}
          <div className="new-sale-cart__total">
            <span>EUR</span>
            <strong>{wizardPriceFormatter.format(totals.eur)}</strong>
          </div>
          <div className="new-sale-cart__total is-strong">
            <span>{localCurrencyCode}</span>
            <strong>{wizardPriceFormatter.format(totals.local)}</strong>
          </div>
        </div>
      )}
    </div>
  )
})

function WizardCartTextCell({ value, strong = false }: { value: string; strong?: boolean }) {
  return (
    <Text className={strong ? 'new-sale-cart__product-name' : 'new-sale-cart__text-cell'} title={value} truncate>
      {value}
    </Text>
  )
}

function WizardCartValueCell({ value }: { value: string }) {
  return (
    <Box className="new-sale-cart__value-cell is-inline">
      <Text>{value}</Text>
    </Box>
  )
}
