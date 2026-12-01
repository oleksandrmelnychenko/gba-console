import type {
  ConsumableProduct,
  ConsumablesOrderItem,
  ConsumablesStorage,
  DeprecatedConsumableOrder,
  DeprecatedConsumableOrderItem,
  NamedEntity,
  PaymentCostMovement,
  PaymentCostMovementOperation,
} from './types'

export function getStorageRemnantWorthPrice(
  product: ConsumableProduct | null | undefined,
): number | undefined {
  if (!product) {
    return undefined
  }

  const priceTotals = product.PriceTotals

  if (!priceTotals || priceTotals.length === 0) {
    return product.WorthPrice ?? product.PricePerItem
  }

  return priceTotals.reduce(
    (sum, total) => sum + (total.TotalPrice ?? total.Amount ?? 0),
    0,
  )
}

export function getProductAvailableQty(
  product: ConsumableProduct | null | undefined,
): number | undefined {
  return product?.SpecificationQty ?? product?.TotalQty
}

export function getDeprecatedItemAvailableQty(
  item: DeprecatedConsumableOrderItem,
): number | undefined {
  return (
    item.ConsumablesOrderItem?.Qty
    ?? getProductAvailableQty(item.ConsumablesOrderItem?.ConsumableProduct)
  )
}

export function resolveStorageProductUnitPrice(
  product: ConsumableProduct | null | undefined,
  availableQty = getProductAvailableQty(product),
): number {
  if (!product) {
    return 0
  }

  if (product.PricePerItem && product.PricePerItem > 0) {
    return product.PricePerItem
  }

  const worthPrice = getStorageRemnantWorthPrice(product) ?? 0
  if (worthPrice > 0 && availableQty && availableQty > 0) {
    return roundMoney(worthPrice / availableQty)
  }

  return 0
}

export function createPaymentCostMovementOperation(
  movement: PaymentCostMovement | null,
  existing?: PaymentCostMovementOperation | null,
): PaymentCostMovementOperation {
  return {
    ...(existing || {}),
    PaymentCostMovement: movement,
  }
}

export function getDeprecatedItemPaymentCostMovement(
  item: DeprecatedConsumableOrderItem,
): PaymentCostMovement | null {
  return (
    item.PaymentCostMovementOperation?.PaymentCostMovement ||
    item.PaymentCostMovementOperation?.DepreciatedConsumableOrderItem?.PaymentCostMovementOperation?.PaymentCostMovement ||
    item.ConsumablesOrderItem?.PaymentCostMovementOperation?.PaymentCostMovement ||
    null
  )
}

export function getDeprecatedItemCurrency(
  item: DeprecatedConsumableOrderItem,
): NamedEntity | null | undefined {
  return (
    item.Currency ||
    item.ConsumablesOrderItem?.Currency ||
    item.ConsumablesOrderItem?.SupplyOrganizationAgreement?.Currency ||
    item.ConsumablesOrderItem?.ConsumableProduct?.Currency
  )
}

export function getDeprecatedItemPrice(
  item: DeprecatedConsumableOrderItem,
): number | undefined {
  if (item.ConsumablesOrderItem?.PricePerItem && item.ConsumablesOrderItem.PricePerItem > 0) {
    return item.ConsumablesOrderItem.PricePerItem
  }

  const product = item.ConsumablesOrderItem?.ConsumableProduct
  if (product?.PricePerItem && product.PricePerItem > 0) {
    return product.PricePerItem
  }

  const availableQty = getDeprecatedItemAvailableQty(item)
  return product ? resolveStorageProductUnitPrice(product, availableQty) : undefined
}

export function getDeprecatedItemTotal(
  item: DeprecatedConsumableOrderItem,
): number | undefined {
  const price = getDeprecatedItemPrice(item)

  if (typeof price === 'number' && price > 0 && typeof item.Qty === 'number') {
    return roundMoney(price * item.Qty)
  }

  return item.TotalPrice
}

export function createDeprecatedConsumableOrderItemDraft(
  product: ConsumableProduct,
): DeprecatedConsumableOrderItem {
  const availableQty = getProductAvailableQty(product)
  const qty = availableQty && availableQty > 0 ? Math.min(1, availableQty) : 0
  const unitPrice = resolveStorageProductUnitPrice(product, availableQty)
  const consumablesOrderItem: ConsumablesOrderItem = {
    ConsumableProduct: product,
    Currency: product.Currency,
    PaymentCostMovementOperation: null,
    PricePerItem: unitPrice,
    Qty: availableQty ?? undefined,
    TotalPrice: getStorageRemnantWorthPrice(product) ?? product.WorthPrice,
  }

  return {
    ConsumablesOrderItem: consumablesOrderItem,
    Currency: product.Currency,
    PaymentCostMovementOperation: createPaymentCostMovementOperation(null),
    Qty: qty,
    TotalPrice: roundMoney(unitPrice * qty),
  }
}

export function normalizeDeprecatedConsumableOrderPayload(
  draft: DeprecatedConsumableOrder,
  storage: ConsumablesStorage,
): DeprecatedConsumableOrder {
  return {
    ...draft,
    Comment: draft.Comment?.trim(),
    ConsumablesStorage: storage,
    DepreciatedConsumableOrderItems: (draft.DepreciatedConsumableOrderItems || []).map((item) => {
      const movement = getDeprecatedItemPaymentCostMovement(item)
      const qty = item.Qty || 0

      return {
        ...item,
        Currency: getDeprecatedItemCurrency(item),
        PaymentCostMovementOperation: createPaymentCostMovementOperation(
          movement,
          item.PaymentCostMovementOperation,
        ),
        Qty: qty,
        TotalPrice: getDeprecatedItemTotal({ ...item, Qty: qty }),
      }
    }),
  }
}

export function hasDeprecatedConsumableOrderItem(
  order: Pick<DeprecatedConsumableOrder, 'DepreciatedConsumableOrderItems'>,
  orderItem: ConsumablesOrderItem,
): boolean {
  const orderItemKey = getConsumablesOrderItemIdentity(orderItem)
  const productKey = getNamedEntityKey(orderItem.ConsumableProduct)

  return (order.DepreciatedConsumableOrderItems || []).some((item) => {
    const selectedOrderItem = item.ConsumablesOrderItem
    const selectedOrderItemKey = getConsumablesOrderItemIdentity(selectedOrderItem)

    if (orderItemKey && selectedOrderItemKey) {
      return selectedOrderItemKey === orderItemKey
    }

    return Boolean(
      productKey && getNamedEntityKey(selectedOrderItem?.ConsumableProduct) === productKey,
    )
  })
}

export function validateDeprecatedConsumableOrderDraft(
  draft: DeprecatedConsumableOrder,
  t: (value: string) => string,
  initialItemQuantitiesByKey?: ReadonlyMap<string, number>,
): string | null {
  const items = draft.DepreciatedConsumableOrderItems || []

  if (items.length === 0) {
    return t('Додайте хоча б одну позицію для списання')
  }

  if (!draft.DepreciatedTo) {
    return t('Оберіть отримувача списання')
  }

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]

    if (!item.ConsumablesOrderItem?.ConsumableProduct) {
      return t('У списанні є позиція без товару')
    }

    if (!item.Qty || item.Qty <= 0) {
      return t('Вкажіть кількість для кожної позиції')
    }

    const availableQty = getDeprecatedItemAvailableQty(item)
    if (typeof availableQty === 'number') {
      const itemIdentity = item.NetUid || (item.Id ? String(item.Id) : '')
      const initialQty = itemIdentity
        ? (initialItemQuantitiesByKey?.get(itemIdentity) ?? 0)
        : 0
      const maxAllowedQty = Math.max(availableQty, initialQty)

      if (item.Qty > maxAllowedQty + 1e-6) {
        return t('Кількість списання перевищує доступний залишок')
      }
    }

    if (!getDeprecatedItemPaymentCostMovement(item)) {
      return t('Оберіть статтю витрат для кожної позиції')
    }
  }

  return null
}

function getConsumablesOrderItemIdentity(
  orderItem?: ConsumablesOrderItem | null,
): string {
  if (!orderItem) {
    return ''
  }

  return orderItem.NetUid || (orderItem.Id ? String(orderItem.Id) : '')
}

function getNamedEntityKey(entity?: NamedEntity | null): string {
  if (!entity) {
    return ''
  }

  return entity.NetUid || (entity.Id ? String(entity.Id) : '') || entity.Code || entity.Name || ''
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100
}
