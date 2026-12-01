import { TableChip } from '../../../shared/ui/TableChip'
import { useMemo, useState } from 'react'
import { Anchor, Badge, Stack, Text } from '@mantine/core'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout, DataTableExpandToggleOptions } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ProductCardModal } from '../../products/components/ProductCardModal'
import { WizardProductPhoto } from '../../sales-ukraine/components/new-sale-wizard/WizardProductPhoto'
import { useI18n } from '../../../shared/i18n/useI18n'
import type { CartReserveOrderItem, ShoppingCartReserveItem } from '../types'
import {
  formatCartDate,
  formatCartTime,
  formatExchangeRate,
  formatMoney,
  formatQty,
  getCartClientName,
  getCartCurrencyCode,
  getCartKey,
  getCartLocalCurrencyCode,
  getCartUahAmount,
  getDaysRemaining,
  getOrderItemAmount,
  getOrderItemAmountCurrency,
  getOrderItemKey,
} from '../utils'

const TABLE_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

function renderReserveExpandToggle({ isExpanded, label, onToggle }: DataTableExpandToggleOptions) {
  return (
    <TableRowAction
      action={isExpanded ? 'collapse' : 'expand'}
      aria-expanded={isExpanded}
      label={label}
      onClick={onToggle}
    />
  )
}

type CartReserveTableProps = {
  canOpenClient?: boolean
  canOpenProductDetails?: boolean
  carts: ShoppingCartReserveItem[]
  isLoading: boolean
  onOpenClient: (cart: ShoppingCartReserveItem) => void
}

export function CartReserveTable({
  canOpenClient = true,
  canOpenProductDetails = true,
  carts,
  isLoading,
  onOpenClient,
}: CartReserveTableProps) {
  const { t } = useI18n()
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)
  const columns = useCartColumns(onOpenClient, canOpenClient)

  return (
    <div className="cart-reserve-table">
      <DataTable
        columns={columns}
        data={carts}
        defaultLayout={TABLE_LAYOUT}
        distributeAvailableWidth
        emptyText={t('Кошиків не знайдено')}
        expandColumnLabels={{
          collapseRow: t('Згорнути позиції'),
          expandRow: t('Розгорнути позиції'),
        }}
        getRowCanExpand={(cart) => Boolean(cart.OrderItems?.length)}
        getRowId={getCartKey}
        isLoading={isLoading}
        layoutVersion="shopping-cart-reserve-summary-1"
        minWidth={880}
        showDensityToggle={false}
        showLayoutControls={false}
        tableId="shopping-cart-reserve-summary"
        renderExpandedRow={(cart) => (
          <CartReserveItems
            canOpenProductDetails={canOpenProductDetails}
            cart={cart}
            onOpenProductCard={(netId) => {
              if (canOpenProductDetails) {
                setProductCardNetId(netId)
              }
            }}
          />
        )}
        renderExpandToggle={renderReserveExpandToggle}
      />
      {canOpenProductDetails && (
        <ProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
      )}
    </div>
  )
}

function useCartColumns(onOpenClient: (cart: ShoppingCartReserveItem) => void, canOpenClient: boolean) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ShoppingCartReserveItem>[]>(
    () => [
      {
        id: 'client',
        header: t('Клієнт'),
        width: 430,
        minWidth: 280,
        fill: true,
        accessor: (cart) => getCartClientName(cart),
        cell: (cart) => {
          const clientName = getCartClientName(cart)

          return canOpenClient ? (
            <Anchor
              className="cart-reserve-client-link"
              component="button"
              type="button"
              underline="never"
              onClick={(event) => {
                event.stopPropagation()
                onOpenClient(cart)
              }}
            >
              {clientName || t('Без назви')}
            </Anchor>
          ) : (
            <Text className="cart-reserve-client-link">{clientName || t('Без назви')}</Text>
          )
        },
      },
      {
        id: 'validUntil',
        header: t('Дійсно до'),
        width: 150,
        minWidth: 130,
        accessor: (cart) => cart.ValidUntil ? new Date(cart.ValidUntil).getTime() : 0,
        cell: (cart) => <Text className="cart-reserve-validity">{formatCartDate(cart.ValidUntil) || '—'}</Text>,
      },
      {
        id: 'amount',
        header: `${t('Сума')}, ${getCartCurrencyCode()}`,
        width: 170,
        minWidth: 150,
        align: 'right',
        accessor: (cart) => cart.TotalAmount ?? 0,
        cell: (cart) => (
          <Text className="app-money cart-reserve-summary-amount">
            {formatMoney(cart.TotalAmount)} <TableChip tone="source" value={getCartCurrencyCode()} />
          </Text>
        ),
      },
      {
        id: 'localAmount',
        header: `${t('Сума')}, UAH`,
        width: 180,
        minWidth: 160,
        align: 'right',
        accessor: (cart) => getCartUahAmount(cart) ?? Number.MIN_SAFE_INTEGER,
        cell: (cart) => (
          <Text className="app-money cart-reserve-summary-amount">
            {formatMoney(getCartUahAmount(cart))} <TableChip tone="source" value="UAH" />
          </Text>
        ),
      },
      {
        id: 'daysRemaining',
        header: t('Залишилось днів'),
        width: 145,
        minWidth: 130,
        align: 'center',
        accessor: (cart) => getDaysRemaining(cart.ValidUntil) ?? Number.MIN_SAFE_INTEGER,
        cell: (cart) => {
          const daysRemaining = getDaysRemaining(cart.ValidUntil)

          return (
            <Badge className={`app-role-pill ${getDaysPillClass(daysRemaining)}`} variant="light">
              {daysRemaining == null ? '—' : daysRemaining}
            </Badge>
          )
        },
      },
    ],
    [canOpenClient, onOpenClient, t],
  )
}

function CartReserveItems({
  canOpenProductDetails,
  cart,
  onOpenProductCard,
}: {
  canOpenProductDetails: boolean
  cart: ShoppingCartReserveItem
  onOpenProductCard: (productNetId: string) => void
}) {
  const { t } = useI18n()
  const localCurrencyCode = getCartLocalCurrencyCode(cart)
  const allColumns = useCartItemColumns(localCurrencyCode, onOpenProductCard, canOpenProductDetails)
  const items = cart.OrderItems || []
  const columns = allColumns.filter((column) => {
    if (column.id === 'seller') return items.some((item) => item.User?.LastName?.trim())
    if (column.id === 'specificationCode') return items.some((item) => item.AssignedSpecification?.SpecificationCode?.trim())
    return true
  })

  return (
    <div className="cart-reserve-items-frame">
      <div className="cart-reserve-items-heading">
        <Text className="cart-reserve-items-title">{t('Позиції')}</Text>
        <Badge className="app-role-pill is-gray" variant="light">
          {cart.OrderItems?.length || 0}
        </Badge>
      </div>
      <DataTable
        columns={columns}
        data={items}
        defaultLayout={TABLE_LAYOUT}
        distributeAvailableWidth
        emptyText={t('Позицій не знайдено')}
        getRowId={getOrderItemKey}
        layoutVersion="shopping-cart-reserve-items-6"
        minWidth={columns.reduce((width, column) => width + (column.width || 0), 0)}
        showDensityToggle={false}
        showLayoutControls={false}
        tableId={`shopping-cart-reserve-items-${cart.NetUid || 'cart'}`}
      />
    </div>
  )
}

function getDaysPillClass(daysRemaining: number | null): string {
  if (daysRemaining == null) {
    return 'is-gray'
  }

  if (daysRemaining <= 0) {
    return 'is-red'
  }

  if (daysRemaining <= 3) {
    return 'is-orange'
  }

  return 'is-green'
}

function useCartItemColumns(
  localCurrencyCode: string,
  onOpenProductCard: (productNetId: string) => void,
  canOpenProductDetails: boolean,
) {
  return useMemo<DataTableColumn<CartReserveOrderItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: 'Код виробника',
        width: 130,
        minWidth: 120,
        accessor: (item) => item.Product?.VendorCode || '',
        cell: (item) => {
          const netId = item.Product?.NetUid
          const code = item.Product?.VendorCode || ''

          return netId && canOpenProductDetails ? (
            <Anchor
              className="cart-reserve-code-link"
              component="button"
              title={code}
              type="button"
              underline="never"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
              }}
            >
              <TableChip tone="product" value={code} />
            </Anchor>
          ) : (
            <TableChip tone="product" value={code} />
          )
        },
      },
      {
        id: 'name',
        header: 'Назва',
        width: 280,
        minWidth: 240,
        accessor: (item) => item.Product?.Name || '',
        cell: (item) => (
          <div className="cart-reserve-product-cell">
            {item.Product && (
              <WizardProductPhoto
                className="cart-reserve-product-photo"
                product={item.Product}
              />
            )}
            <Stack className="cart-reserve-product-copy" gap={2}>
              {item.Product?.NetUid && canOpenProductDetails ? (
                <Anchor
                  className="cart-reserve-product-link"
                  component="button"
                  title={item.Product?.Name || ''}
                  type="button"
                  underline="never"
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpenProductCard(item.Product?.NetUid as string)
                  }}
                >
                  {item.Product?.Name || ''}
                </Anchor>
              ) : (
                <Text className="cart-reserve-product-name" title={item.Product?.Name || ''}>{item.Product?.Name || ''}</Text>
              )}
              {item.Comment ? (
                <Text className="cart-reserve-comment" lineClamp={1} title={item.Comment}>
                  {item.Comment}
                </Text>
              ) : null}
            </Stack>
          </div>
        ),
      },
      {
        id: 'originalNumber',
        header: 'Оригінальний номер',
        width: 165,
        minWidth: 140,
        accessor: (item) => item.Product?.MainOriginalNumber || '',
        cell: (item) => <TableChip tone="warning" value={item.Product?.MainOriginalNumber || ''} />,
      },
      {
        id: 'created',
        header: 'Дата',
        width: 125,
        minWidth: 115,
        accessor: (item) => (item.Created ? new Date(item.Created).getTime() : 0),
        cell: (item) => (
          <Stack gap={0}>
            <Text className="cart-reserve-date-cell">{formatCartDate(item.Created) || ''}</Text>
            <Text className="cart-reserve-time-cell">{formatCartTime(item.Created)}</Text>
          </Stack>
        ),
      },
      {
        id: 'seller',
        header: 'Продавець',
        width: 130,
        minWidth: 120,
        accessor: (item) => item.User?.LastName || '',
        cell: (item) => item.User?.LastName || '',
      },
      {
        id: 'specificationCode',
        header: 'Код специфікації',
        width: 140,
        minWidth: 130,
        accessor: (item) => item.AssignedSpecification?.SpecificationCode || '',
        cell: (item) => <TableChip tone="neutral" value={item.AssignedSpecification?.SpecificationCode || ''} />,
      },
      {
        id: 'qty',
        header: 'К-сть',
        width: 70,
        minWidth: 65,
        align: 'right',
        accessor: (item) => item.Qty ?? 0,
        cell: (item) => <Text className="cart-reserve-number-cell">{formatQty(item)}</Text>,
      },
      {
        id: 'amount',
        header: 'Сума',
        width: 220,
        minWidth: 210,
        align: 'right',
        accessor: (item) => getOrderItemAmount(item, localCurrencyCode),
        cell: (item) => (
          <Stack className="cart-reserve-item-amounts" gap={2} align="flex-end">
            <Text className="app-money cart-reserve-summary-amount">
              {formatMoney(item.TotalAmountLocal)} <TableChip tone="source" value={localCurrencyCode} />
            </Text>
            <Text className="app-money cart-reserve-summary-amount">
              {formatMoney(getOrderItemAmount(item, localCurrencyCode))} <TableChip tone="source" value={getOrderItemAmountCurrency(localCurrencyCode)} />
            </Text>
            <span className="cart-reserve-exchange-rate">
              <TableChip
                tone="neutral"
                title="Курс EUR → UAH"
                value={`EUR → UAH · ${formatExchangeRate(item.Product?.CurrentEurToUahExchangeRate)}`}
              />
            </span>
          </Stack>
        ),
      },
    ],
    [canOpenProductDetails, localCurrencyCode, onOpenProductCard],
  )
}
