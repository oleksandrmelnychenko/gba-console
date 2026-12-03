import { Badge, Checkbox, NumberInput } from '@mantine/core'
import { useMemo } from 'react'
import { TableChip } from '../../../shared/ui/TableChip'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PriorityBadge } from '../components/BasketSupplySharedParts'
import type { BasketSale, SupplyOrderUkraineCartItem } from '../types'
import {
  canMoveCartItem,
  formatAmount,
  formatDate,
  formatDateTime,
  formatQty,
  getBasketSaleKey,
  getCartItemKey,
  MONO_STYLE,
  toNumber,
  toPositiveNumber,
} from '../utils/basketSupplyUkraineHelpers'

export function useBasketSalesColumns({
  canOpen,
  onOpen,
  selectedIds,
  t,
  toggleSelected,
}: {
  canOpen: boolean
  onOpen: (sale: BasketSale) => void
  selectedIds: ReadonlySet<string>
  t: (key: string) => string
  toggleSelected: (sale: BasketSale) => void
}) {
  return useMemo<Array<DataTableColumn<BasketSale>>>(
    () => [
      {
        id: 'select',
        header: '',
        cell: (sale) => (
          <Checkbox
            aria-label={t('Обрати')}
            checked={selectedIds.has(getBasketSaleKey(sale))}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation()
              toggleSelected(sale)
            }}
          />
        ),
        width: 56,
        enableSorting: false,
      },
      {
        id: 'date',
        header: t('Від якої дати'),
        accessor: (sale) => formatDateTime(sale.ChangedToInvoice || sale.FromDate),
        cell: (sale) => <span style={MONO_STYLE}>{formatDateTime(sale.ChangedToInvoice || sale.FromDate)}</span>,
        width: 150,
      },
      {
        id: 'number',
        header: t('Номер'),
        accessor: (sale) => sale.SaleNumber?.Value || sale.NetUid || '',
        cell: (sale) => <TableChip tone="document" value={sale.SaleNumber?.Value || sale.NetUid || ''} />,
        width: 140,
      },
      {
        id: 'client',
        header: t('Клієнт'),
        accessor: (sale) => sale.ClientAgreement?.Client?.FullName || '',
        minWidth: 240,
      },
      {
        id: 'positions',
        header: t('К-сть позицій'),
        accessor: (sale) => sale.Order?.OrderItems?.length || 0,
        width: 120,
        align: 'right',
      },
      {
        id: 'eur',
        header: `${t('Вартість Брутто')} (EUR)`,
        accessor: (sale) => toNumber(sale.TotalAmount),
        cell: (sale) => <span className="app-money">{formatAmount(sale.TotalAmount)}</span>,
        width: 150,
        align: 'right',
      },
      {
        id: 'pln',
        header: `${t('Вартість Брутто')} (PLN)`,
        accessor: (sale) => toNumber(sale.TotalAmountLocal),
        cell: (sale) => <span className="app-money">{formatAmount(sale.TotalAmountLocal)}</span>,
        width: 150,
        align: 'right',
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        accessor: (sale) => sale.User?.LastName || sale.User?.FullName || '',
        width: 160,
      },
      {
        id: 'actions',
        header: '',
        cell: (sale) => canOpen ? (
          <TableRowAction
            action="view"
            label={t('Переглянути')}
            onClick={(event) => {
              event.stopPropagation()
              onOpen(sale)
            }}
          />
        ) : null,
        width: 72,
        enableSorting: false,
      },
    ],
    [canOpen, onOpen, selectedIds, t, toggleSelected],
  )
}

export function useCartSourceColumns({
  canEditReservation,
  openReserveModal,
  selectedIds,
  t,
  toggleSelected,
}: {
  canEditReservation: boolean
  openReserveModal: (item: SupplyOrderUkraineCartItem) => void
  selectedIds: ReadonlySet<string>
  t: (key: string) => string
  toggleSelected: (item: SupplyOrderUkraineCartItem) => void
}) {
  return useMemo<Array<DataTableColumn<SupplyOrderUkraineCartItem>>>(
    () => [
      {
        id: 'select',
        header: '',
        cell: (item) => (
          <Checkbox
            aria-label={t('Обрати')}
            checked={selectedIds.has(getCartItemKey(item))}
            disabled={!canMoveCartItem(item)}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation()
              toggleSelected(item)
            }}
          />
        ),
        width: 56,
        enableSorting: false,
      },
      {
        id: 'priority',
        header: '',
        cell: (item) => <PriorityBadge priority={item.ItemPriority} />,
        width: 58,
      },
      {
        id: 'vendorCode',
        header: t('Код Виробника'),
        accessor: (item) => item.Product?.VendorCode || '',
        cell: (item) => <TableChip tone="product" value={item.Product?.VendorCode || ''} />,
        width: 140,
      },
      {
        id: 'reservedQty',
        header: t('Зарезервована К-сть'),
        accessor: (item) => toNumber(item.ReservedQty),
        cell: (item) => formatQty(item.ReservedQty),
        width: 130,
        align: 'right',
      },
      {
        id: 'availableQty',
        header: t('Доступна К-сть'),
        accessor: (item) => toNumber(item.AvailableQty),
        cell: (item) => formatQty(item.AvailableQty),
        width: 130,
        align: 'right',
      },
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        accessor: (item) => formatDate(item.FromDate),
        cell: (item) => <span style={MONO_STYLE}>{formatDate(item.FromDate)}</span>,
        width: 130,
      },
      {
        id: 'productName',
        header: t('Назва товару'),
        accessor: (item) => item.Product?.Name || '',
        minWidth: 280,
      },
      {
        id: 'actions',
        header: '',
        cell: (item) => canEditReservation ? (
          <TableRowAction
            action="edit"
            disabled={Boolean(item.IsDirty)}
            label={t('Резерв')}
            onClick={(event) => {
              event.stopPropagation()
              openReserveModal(item)
            }}
          />
        ) : null,
        width: 72,
        enableSorting: false,
      },
    ],
    [canEditReservation, openReserveModal, selectedIds, t, toggleSelected],
  )
}

export function useCartDestinationColumns({
  selectedIds,
  t,
  toggleSelected,
  updateQty,
}: {
  selectedIds: ReadonlySet<string>
  t: (key: string) => string
  toggleSelected: (item: SupplyOrderUkraineCartItem) => void
  updateQty: (item: SupplyOrderUkraineCartItem, qty: number | '') => void
}) {
  return useMemo<Array<DataTableColumn<SupplyOrderUkraineCartItem>>>(
    () => [
      {
        id: 'select',
        header: '',
        cell: (item) => (
          <Checkbox
            aria-label={t('Обрати')}
            checked={selectedIds.has(getCartItemKey(item))}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation()
              toggleSelected(item)
            }}
          />
        ),
        width: 56,
        enableSorting: false,
      },
      {
        id: 'vendorCode',
        header: t('Код Виробника'),
        accessor: (item) => item.Product?.VendorCode || '',
        cell: (item) => <TableChip tone="product" value={item.Product?.VendorCode || ''} />,
        width: 140,
      },
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        accessor: (item) => formatDate(item.FromDate),
        cell: (item) => <span style={MONO_STYLE}>{formatDate(item.FromDate)}</span>,
        width: 130,
      },
      {
        id: 'productName',
        header: t('Назва товару'),
        accessor: (item) => item.Product?.Name || '',
        minWidth: 280,
      },
      {
        id: 'changedQty',
        header: t('К-сть'),
        cell: (item) => (
          <NumberInput
            allowDecimal={false}
            disabled={Boolean(item.IsFromFile)}
            max={toNumber(item.ReservedQty)}
            min={1}
            size="xs"
            value={item.ChangedQty || item.ReservedQty || ''}
            onChange={(value) => updateQty(item, toPositiveNumber(value))}
            onClick={(event) => event.stopPropagation()}
          />
        ),
        accessor: (item) => toNumber(item.ChangedQty || item.ReservedQty),
        width: 150,
        align: 'right',
      },
      {
        id: 'source',
        header: t('Джерело'),
        cell: (item) => (
          <Badge className={item.IsFromFile ? 'app-role-pill is-orange' : 'app-role-pill is-gray'} variant="light">
            {item.IsFromFile ? t('Файл') : t('Кошик')}
          </Badge>
        ),
        width: 120,
      },
    ],
    [selectedIds, t, toggleSelected, updateQty],
  )
}
