import { formatLocalInputDateTime } from '../../shared/date/dateTime'
import type {
  ConsumablesOrder,
  ConsumablesOrderItem,
  Currency,
  Organization,
  OutcomePaymentOrder,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
} from './types'
import { OUTCOME_OPERATION_TYPE } from '../outgoing-cashflows/outgoingCreateTypes'

export const MONEY_EPSILON = 0.005

export function buildPaymentPayload({
  amount,
  comment,
  date,
  exchangeRate,
  order,
  selectedCurrencyRegister,
  selectedMovement,
  selectedOrganization,
  selectedRegister,
  time,
}: {
  amount: number
  comment: string
  date: string
  exchangeRate?: number
  order: ConsumablesOrder
  selectedCurrencyRegister: PaymentCurrencyRegister
  selectedMovement: PaymentMovement
  selectedOrganization: Organization
  selectedRegister: PaymentRegister
  time: string
}): OutcomePaymentOrder {
  const supplyOrganization = getPaymentSupplyOrganization(order)
  const supplyAgreement = order.SupplyOrganizationAgreement || null
  const paymentCurrency = selectedCurrencyRegister.Currency || null
  const orderCurrency = supplyAgreement?.Currency || null
  const isCrossCurrency = hasCrossCurrency(paymentCurrency, orderCurrency)
  const effectiveExchangeRate =
    isCrossCurrency && typeof exchangeRate === 'number' && Number.isFinite(exchangeRate) && exchangeRate > 0
      ? exchangeRate
      : undefined
  const amountInOrderCurrency = convertPaymentAmountToOrderCurrency({
    amount,
    exchangeRate: effectiveExchangeRate,
    orderCurrency,
    paymentCurrency,
  })
  const paidOrder = {
    ...order,
    ConsumablesOrderItems: (order.ConsumablesOrderItems || []).map((item) => ({
      ...item,
      ConsumableProductOrganization: order.ConsumableProductOrganization,
    })),
    IsPayed: isPaymentCoveringOutstandingAmount(order, amountInOrderCurrency),
  }

  return {
    Amount: amount,
    Comment: comment.trim(),
    ConsumableProductOrganization: supplyOrganization,
    ...(effectiveExchangeRate ? { ExchangeRate: effectiveExchangeRate } : {}),
    FromDate: toIsoDateTime(date, time),
    IsUnderReport: false,
    OperationType: OUTCOME_OPERATION_TYPE.PaymentToSupplier,
    Organization: selectedOrganization,
    OutcomePaymentOrderConsumablesOrders: [
      {
        ConsumablesOrder: paidOrder,
      },
    ],
    PaymentCurrencyRegister: selectedCurrencyRegister,
    PaymentMovementOperation: {
      PaymentMovement: selectedMovement,
    },
    PaymentRegister: selectedRegister,
    SupplyOrganizationAgreement: supplyAgreement,
  }
}

export function buildConsumableOrderPaymentLinks(
  orders: ConsumablesOrder[],
  paymentAmount: number,
  options?: {
    exchangeRate?: number
    orderCurrency?: Currency | null
    paymentCurrency?: Currency | null
  },
): OutcomePaymentOrder['OutcomePaymentOrderConsumablesOrders'] {
  const convertedPaymentAmount = options
    ? convertPaymentAmountToOrderCurrency({
        amount: paymentAmount,
        exchangeRate: options.exchangeRate,
        orderCurrency: options.orderCurrency,
        paymentCurrency: options.paymentCurrency,
      })
    : paymentAmount
  let remainingPaymentAmount = Math.max(convertedPaymentAmount, 0)

  return orders.map((order) => {
    const orderCurrency = order.SupplyOrganizationAgreement?.Currency || options?.orderCurrency || null
    const effectiveOrderPaymentAmount =
      options && !areSameCurrencies(orderCurrency, options.orderCurrency)
        ? convertPaymentAmountToOrderCurrency({
            amount: paymentAmount,
            exchangeRate: options.exchangeRate,
            orderCurrency,
            paymentCurrency: options.paymentCurrency,
          })
        : null
    const availableAmount = effectiveOrderPaymentAmount !== null && orders.length === 1
      ? Math.max(effectiveOrderPaymentAmount, 0)
      : remainingPaymentAmount
    const outstandingAmount = getRemainingPaymentAmount(order)
    const allocatedAmount = Math.min(availableAmount, outstandingAmount)
    remainingPaymentAmount = Math.max(remainingPaymentAmount - allocatedAmount, 0)

    return {
      ConsumablesOrder: {
        ...order,
        ConsumablesOrderItems: (order.ConsumablesOrderItems || []).map((item) => ({
          ...item,
          ConsumableProductOrganization: order.ConsumableProductOrganization,
        })),
        IsPayed: isPaymentCoveringOutstandingAmount(order, allocatedAmount),
      },
    }
  })
}

export function calculateLocalTotal(items: ConsumablesOrderItem[]): number {
  return items.reduce(
    (total, item) => (item?.Deleted ? total : total + (item.TotalPriceWithVAT || 0)),
    0,
  )
}

export function getPaymentTotalAmount(order: ConsumablesOrder): number {
  return order.TotalAmount || calculateLocalTotal(order.ConsumablesOrderItems || [])
}

export function getPaidAmount(order: ConsumablesOrder): number {
  return order.TotalPaidAmount || 0
}

export function getRemainingPaymentAmount(order: ConsumablesOrder): number {
  return Math.max(getPaymentTotalAmount(order) - getPaidAmount(order), 0)
}

export function getPaymentSupplyOrganization(order: ConsumablesOrder) {
  return order.ConsumableProductOrganization || order.SupplyOrganizationAgreement?.SupplyOrganization || null
}

export function isPaymentCoveringOutstandingAmount(order: ConsumablesOrder, amount: number): boolean {
  return getPaidAmount(order) + amount >= getPaymentTotalAmount(order) - MONEY_EPSILON
}

export function areSameCurrencies(first?: Currency | null, second?: Currency | null): boolean {
  if (!first || !second) {
    return false
  }

  if (first.NetUid && second.NetUid) {
    return first.NetUid === second.NetUid
  }

  if (first.Id && second.Id) {
    return first.Id === second.Id
  }

  const firstCode = (first.Code || '').trim().toUpperCase()
  const secondCode = (second.Code || '').trim().toUpperCase()

  if (firstCode && secondCode) {
    return firstCode === secondCode
  }

  const firstName = (first.Name || '').trim().toLowerCase()
  const secondName = (second.Name || '').trim().toLowerCase()

  return Boolean(firstName && secondName && firstName === secondName)
}

export function hasCrossCurrency(paymentCurrency?: Currency | null, orderCurrency?: Currency | null): boolean {
  if (!hasCurrencyIdentity(paymentCurrency) || !hasCurrencyIdentity(orderCurrency)) {
    return false
  }

  return !areSameCurrencies(paymentCurrency, orderCurrency)
}

export function convertPaymentAmountToOrderCurrency({
  amount,
  exchangeRate,
  orderCurrency,
  paymentCurrency,
}: {
  amount: number
  exchangeRate?: number
  orderCurrency?: Currency | null
  paymentCurrency?: Currency | null
}): number {
  if (!Number.isFinite(amount) || amount <= 0) {
    return 0
  }

  if (!hasCrossCurrency(paymentCurrency, orderCurrency)) {
    return amount
  }

  if (typeof exchangeRate !== 'number' || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    return 0
  }

  const paymentCode = (paymentCurrency?.Code || '').trim().toLowerCase()
  const agreementCode = (orderCurrency?.Code || '').trim().toLowerCase()
  const shouldDivide =
    paymentCode === 'uah' ||
    (paymentCode === 'usd' && agreementCode === 'eur') ||
    (paymentCode === 'pln' && agreementCode !== 'uah')

  const converted = shouldDivide ? amount / exchangeRate : amount * exchangeRate

  return Math.round(converted * 10000) / 10000
}

function hasCurrencyIdentity(currency?: Currency | null): boolean {
  return Boolean(currency && (currency.NetUid || currency.Id || currency.Code || currency.Name))
}

function toIsoDateTime(dateValue: string, timeValue: string): string {
  return formatLocalInputDateTime(dateValue, timeValue || '00:00')
}
