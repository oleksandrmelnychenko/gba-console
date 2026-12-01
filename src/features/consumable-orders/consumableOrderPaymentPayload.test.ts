import { describe, expect, it } from 'vitest'
import { OUTCOME_OPERATION_TYPE } from '../outgoing-cashflows/outgoingCreateTypes'
import {
  buildConsumableOrderPaymentLinks,
  buildPaymentPayload,
  calculateLocalTotal,
  convertPaymentAmountToOrderCurrency,
} from './paymentPayload'
import type { ConsumablesOrder, Organization, PaymentCurrencyRegister, PaymentMovement, PaymentRegister } from './types'

const basePaymentInput = {
  comment: '',
  date: '2026-06-08',
  selectedCurrencyRegister: { NetUid: 'currency-register' } as PaymentCurrencyRegister,
  selectedMovement: { NetUid: 'movement', OperationName: 'Оплата' } as PaymentMovement,
  selectedOrganization: { NetUid: 'organization', Name: 'ТОВ А' } as Organization,
  selectedRegister: { NetUid: 'register', Name: 'Каса' } as PaymentRegister,
  time: '10:00',
}

describe('consumable order payment payload', () => {
  it('does not close an order when the new payment only partially covers the remainder', () => {
    const order = createOrder({ TotalAmount: 100, TotalPaidAmount: 20 })

    const payload = buildPaymentPayload({
      ...basePaymentInput,
      amount: 40,
      order,
    })

    expect(payload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.IsPayed).toBe(false)
  })

  it('closes an order when the new payment covers the full remainder', () => {
    const order = createOrder({ TotalAmount: 100, TotalPaidAmount: 20 })

    const payload = buildPaymentPayload({
      ...basePaymentInput,
      amount: 80,
      order,
    })

    expect(payload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.IsPayed).toBe(true)
  })

  it('passes supplier and agreement from the order to the payment order', () => {
    const supplier = { NetUid: 'supplier-1', Name: 'Supplier' }
    const agreement = { NetUid: 'agreement-1', Name: 'Main agreement', SupplyOrganization: supplier }
    const order = createOrder({
      ConsumableProductOrganization: supplier,
      SupplyOrganizationAgreement: agreement,
      TotalAmount: 100,
      TotalPaidAmount: 0,
    })

    const payload = buildPaymentPayload({
      ...basePaymentInput,
      amount: 100,
      order,
    })

    expect(payload.ConsumableProductOrganization).toBe(supplier)
    expect(payload.OperationType).toBe(OUTCOME_OPERATION_TYPE.PaymentToSupplier)
    expect(payload.SupplyOrganizationAgreement).toBe(agreement)
  })

  it('closes only consumable orders covered by a multi-order payment amount', () => {
    const firstOrder = createOrder({ NetUid: 'order-1', TotalAmount: 100, TotalPaidAmount: 20 })
    const secondOrder = createOrder({ NetUid: 'order-2', TotalAmount: 90, TotalPaidAmount: 0 })

    const links = buildConsumableOrderPaymentLinks([firstOrder, secondOrder], 100)

    expect(links?.[0]?.ConsumablesOrder?.IsPayed).toBe(true)
    expect(links?.[1]?.ConsumablesOrder?.IsPayed).toBe(false)
  })

  it('converts cross-currency UAH register payments to EUR invoice currency before closing invoices and preserves local FromDate', () => {
    const eurCurrency = { Code: 'EUR', Id: 2, NetUid: 'eur-1' }
    const uahCurrency = { Code: 'UAH', Id: 1, NetUid: 'uah-1' }
    const eurOrder = createOrder({
      SupplyOrganizationAgreement: { Currency: eurCurrency, NetUid: 'agreement-eur' },
      TotalAmount: 1000,
      TotalPaidAmount: 0,
    })

    const partialPayload = buildPaymentPayload({
      ...basePaymentInput,
      amount: 1000,
      date: '2026-06-08',
      exchangeRate: 45.5,
      order: eurOrder,
      selectedCurrencyRegister: { Currency: uahCurrency, NetUid: 'uah-reg' } as PaymentCurrencyRegister,
      time: '00:30',
    })

    expect(partialPayload.ExchangeRate).toBe(45.5)
    expect(partialPayload.FromDate).toBe('2026-06-08T00:30:00')
    expect(partialPayload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.IsPayed).toBe(false)

    const fullPayload = buildPaymentPayload({
      ...basePaymentInput,
      amount: 45500,
      exchangeRate: 45.5,
      order: eurOrder,
      selectedCurrencyRegister: { Currency: uahCurrency, NetUid: 'uah-reg' } as PaymentCurrencyRegister,
    })

    expect(fullPayload.OutcomePaymentOrderConsumablesOrders?.[0]?.ConsumablesOrder?.IsPayed).toBe(true)
    expect(
      convertPaymentAmountToOrderCurrency({
        amount: 4550,
        exchangeRate: 45.5,
        orderCurrency: eurCurrency,
        paymentCurrency: uahCurrency,
      }),
    ).toBe(100)
  })

  it('closes only one 100 EUR order when paying 4550 UAH at rate 45.5 across two 100 EUR orders', () => {
    const eurCurrency = { Code: 'EUR', Id: 2, NetUid: 'eur-1' }
    const uahCurrency = { Code: 'UAH', Id: 1, NetUid: 'uah-1' }
    const firstOrder = createOrder({
      NetUid: 'eur-order-1',
      SupplyOrganizationAgreement: { Currency: eurCurrency },
      TotalAmount: 100,
      TotalPaidAmount: 0,
    })
    const secondOrder = createOrder({
      NetUid: 'eur-order-2',
      SupplyOrganizationAgreement: { Currency: eurCurrency },
      TotalAmount: 100,
      TotalPaidAmount: 0,
    })

    const links = buildConsumableOrderPaymentLinks([firstOrder, secondOrder], 4550, {
      exchangeRate: 45.5,
      orderCurrency: eurCurrency,
      paymentCurrency: uahCurrency,
    })

    expect(links?.[0]?.ConsumablesOrder?.IsPayed).toBe(true)
    expect(links?.[1]?.ConsumablesOrder?.IsPayed).toBe(false)
  })

  it('excludes Deleted: true items from calculateLocalTotal', () => {
    expect(
      calculateLocalTotal([
        { TotalPriceWithVAT: 120 },
        { Deleted: true, TotalPriceWithVAT: 300 },
      ]),
    ).toBe(120)
  })
})

function createOrder(patch: ConsumablesOrder): ConsumablesOrder {
  return {
    ConsumablesOrderItems: [
      {
        TotalPriceWithVAT: 100,
      },
    ],
    ...patch,
  }
}
