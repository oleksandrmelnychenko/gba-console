import { Box, Button, Group, Text } from '@mantine/core'
import { Pencil } from 'lucide-react'
import { memo, useMemo } from 'react'
import { TableChip } from '../../../../shared/ui/TableChip'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { DataTable } from '../../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../../shared/ui/data-table/types'
import {
  displayCartValue,
  wizardPercentFormatter,
  wizardPriceFormatter,
  wizardQtyFormatter,
} from './wizardCartColumns'
import { getWizardCartEditTotals, type WizardCartEditRow } from './wizardCartEditModel'
import type { WizardCartSelection } from './wizardCartMutation'

const CART_EDIT_TABLE_MIN_WIDTH = 1760
const CART_EDIT_TABLE_LAYOUT: DataTableDefaultLayout = {
  columnSizing: {
    autoDiscount: 84,
    basePriceLocal: 100,
    coefficient: 64,
    comment: 136,
    discountedPriceEur: 122,
    discountedPriceLocal: 112,
    index: 44,
    manualDiscount: 84,
    measureUnit: 64,
    name: 260,
    originalNumber: 140,
    qty: 94,
    responsible: 150,
    specificationCode: 116,
    subtotalLocal: 108,
    totalEur: 108,
    totalLocal: 108,
    totalWithoutDiscountsLocal: 122,
    updatedAt: 146,
    vatAmount: 96,
    vatRate: 76,
    vendorCode: 132,
  },
  columnVisibility: { comment: false, originalNumber: false },
  density: 'compact',
}

export const WizardCartEditTable = memo(function WizardCartEditTable({
  busy,
  discountHeader,
  list,
  onEdit,
  rows,
  selectedIndex,
  title,
}: {
  busy: boolean
  discountHeader: string
  list: 'current' | 'split'
  onEdit: (selection: WizardCartSelection) => void
  rows: WizardCartEditRow[]
  selectedIndex: number | null
  title: string
}) {
  const { t } = useI18n()
  const { totalQty, totalAmount, totalAmountLocal } = useMemo(() => getWizardCartEditTotals(rows), [rows])
  const columns: DataTableColumn<WizardCartEditRow>[] = useMemo(() => [
    {
      id: 'index',
      header: '№',
      align: 'right',
      accessor: (row) => row.index + 1,
      cell: (row) => <CartTextCell value={String(row.index + 1)} />,
      width: 44,
      minWidth: 40,
    },
    {
      id: 'vendorCode',
      header: t('Артикул'),
      accessor: (row) => row.vendorCode,
      cell: (row) => <TableChip tone="product" value={displayCartValue(row.vendorCode)} />,
      width: 132,
      minWidth: 112,
    },
    {
      id: 'name',
      header: t('Номенклатура'),
      accessor: (row) => row.name,
      cell: (row) => <CartTextCell className="new-sale-cart-edit__name" strong value={displayCartValue(row.name)} />,
      width: 260,
      minWidth: 200,
      fill: true,
    },
    {
      id: 'specificationCode',
      header: t('Митний код'),
      accessor: (row) => row.specificationCode,
      cell: (row) => <TableChip tone="neutral" value={displayCartValue(row.specificationCode)} />,
      width: 116,
      minWidth: 100,
    },
    {
      id: 'qty',
      header: t('Кількість'),
      align: 'right',
      accessor: (row) => row.qty,
      cell: (row) => (
        <Button
          aria-label={`${t('Редагувати кількість')} · ${row.vendorCode}`}
          disabled={busy}
          onClick={() => onEdit({ list, index: row.index })}
          rightSection={<Pencil size={12} />}
          size="compact-xs"
          variant="subtle"
        >
          {wizardQtyFormatter.format(row.qty)}
        </Button>
      ),
      width: 94,
      minWidth: 80,
    },
    {
      id: 'measureUnit',
      header: t('Од.'),
      accessor: (row) => row.measureUnit,
      cell: (row) => <CartTextCell value={row.measureUnit} />,
      width: 64,
      minWidth: 54,
    },
    {
      id: 'coefficient',
      header: t('К.'),
      align: 'right',
      accessor: (row) => row.coefficient,
      cell: (row) => <CartValueCell value={wizardQtyFormatter.format(row.coefficient)} />,
      width: 64,
      minWidth: 56,
    },
    {
      id: 'basePriceLocal',
      header: t('Ціна'),
      align: 'right',
      accessor: (row) => row.basePriceLocal,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.basePriceLocal)} />,
      width: 100,
      minWidth: 88,
    },
    {
      id: 'totalWithoutDiscountsLocal',
      header: t('Сума без знижок'),
      align: 'right',
      accessor: (row) => row.totalWithoutDiscountsLocal,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.totalWithoutDiscountsLocal)} />,
      width: 122,
      minWidth: 104,
    },
    {
      id: 'autoDiscount',
      header: t('% Авт. зн.'),
      align: 'right',
      accessor: (row) => row.autoDiscount,
      cell: (row) => (
        <CartValueCell
          muted={row.autoDiscount === 0}
          value={row.autoDiscount !== 0 ? wizardPercentFormatter.format(row.autoDiscount) : ''}
        />
      ),
      width: 84,
      minWidth: 76,
    },
    {
      id: 'manualDiscount',
      header: discountHeader,
      align: 'right',
      accessor: (row) => (list === 'current' ? row.manualDiscount : row.discount),
      cell: (row) => {
        const discountValue = list === 'current' ? row.manualDiscount : row.discount

        return (
          <CartValueCell
            muted={discountValue === 0}
            value={discountValue !== 0 ? wizardPercentFormatter.format(discountValue) : ''}
          />
        )
      },
      width: 84,
      minWidth: 76,
    },
    {
      id: 'discountedPriceLocal',
      header: t('Ціна зі зн.'),
      align: 'right',
      className: 'new-sale-cart__cell--discount-local',
      accessor: (row) => row.discountedPriceLocal,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.discountedPriceLocal)} />,
      width: 112,
      minWidth: 96,
    },
    {
      id: 'discountedPriceEur',
      header: t('Ціна зі зн. (EUR)'),
      align: 'right',
      className: 'new-sale-cart__cell--discount-eur',
      accessor: (row) => row.discountedPriceEur,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.discountedPriceEur)} />,
      width: 122,
      minWidth: 104,
    },
    {
      id: 'subtotalLocal',
      header: t('Сума'),
      align: 'right',
      accessor: (row) => row.subtotalLocal,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.subtotalLocal)} />,
      width: 108,
      minWidth: 92,
    },
    {
      id: 'vatRate',
      header: t('% ПДВ'),
      align: 'right',
      accessor: (row) => row.vatRateLabel,
      cell: (row) => <CartTextCell value={row.vatRateLabel} />,
      width: 76,
      minWidth: 68,
    },
    {
      id: 'vatAmount',
      header: t('Сума ПДВ'),
      align: 'right',
      accessor: (row) => row.vatAmount,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.vatAmount)} />,
      width: 96,
      minWidth: 84,
    },
    {
      id: 'totalLocal',
      header: t('Всього'),
      align: 'right',
      accessor: (row) => row.totalLocal,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.totalLocal)} />,
      width: 108,
      minWidth: 92,
    },
    {
      id: 'totalEur',
      header: t('Всього (EUR)'),
      align: 'right',
      accessor: (row) => row.totalEur,
      cell: (row) => <CartValueCell value={wizardPriceFormatter.format(row.totalEur)} />,
      width: 108,
      minWidth: 92,
    },
    {
      id: 'responsible',
      header: t('Відповідальний'),
      accessor: (row) => row.responsible,
      cell: (row) => <CartTextCell value={displayCartValue(row.responsible)} />,
      width: 150,
      minWidth: 120,
    },
    {
      id: 'updatedAt',
      header: t('Дата зміни'),
      accessor: (row) => row.updatedAt,
      cell: (row) => <CartTextCell value={displayCartValue(row.updatedAt)} />,
      width: 146,
      minWidth: 128,
    },
    {
      id: 'comment',
      header: t('Коментар'),
      accessor: (row) => row.comment,
      cell: (row) => <CartTextCell value={displayCartValue(row.comment)} />,
      width: 136,
      minWidth: 108,
    },
    {
      id: 'originalNumber',
      header: t('Ориг. номер'),
      accessor: (row) => row.originalNumber,
      cell: (row) => <TableChip tone="neutral" value={displayCartValue(row.originalNumber)} />,
      width: 140,
      minWidth: 118,
    },
  ], [busy, discountHeader, list, onEdit, t])

  return (
    <Box className="new-sale-cart new-sale-cart-edit">
      {title && (
        <Group className="new-sale-cart-edit__title" gap={8} wrap="nowrap">
          <span />
          <Text>{title}</Text>
        </Group>
      )}

      <Box className="new-sale-cart__table new-sale-cart-edit__table">
        <DataTable
          columns={columns}
          data={rows}
          defaultLayout={CART_EDIT_TABLE_LAYOUT}
          distributeAvailableWidth
          emptyText={t('Немає позицій')}
          getRowId={(row, index) => `${list}-${index}-${row.vendorCode}-${row.originalNumber}`}
          height="100%"
          layoutVersion="new-sale-cart-edit-2"
          minWidth={CART_EDIT_TABLE_MIN_WIDTH}
          rowClassName={(row) => (row.index === selectedIndex ? 'is-selected' : undefined)}
          showDensityToggle={false}
          showLayoutControls
          showToolbar={false}
          tableId={`new-sale-cart-edit-${list}`}
        />
      </Box>

      <div className="new-sale-cart__totals new-sale-cart-edit__totals">
        <div className="new-sale-cart__total">
          <span>{t('К-сть')}</span>
          <strong>{wizardQtyFormatter.format(totalQty)}</strong>
        </div>
        <div className="new-sale-cart__total">
          <span>{t('Вся сума')}</span>
          <strong>{wizardPriceFormatter.format(totalAmount)}</strong>
        </div>
        <div className="new-sale-cart__total is-strong">
          <span>{`${t('Сума в')} UAH`}</span>
          <strong>{wizardPriceFormatter.format(totalAmountLocal)}</strong>
        </div>
      </div>
    </Box>
  )
})

function CartTextCell({
  className = '',
  strong = false,
  value,
}: {
  className?: string
  strong?: boolean
  value: string
}) {
  return (
    <Text className={`new-sale-cart__text-cell ${strong ? 'is-strong' : ''} ${className}`} title={value} truncate>
      {value}
    </Text>
  )
}

function CartValueCell({ muted = false, value }: { muted?: boolean; value: string }) {
  return (
    <Box className={`new-sale-cart__value-cell is-inline ${muted ? 'is-muted' : ''}`}>
      <Text>{value}</Text>
    </Box>
  )
}
