import { expect, it } from 'vitest'
import type { SalesUkraineOrderItem } from '../../types'
import { computeOrderItem1CRowMetrics } from './wizardCartColumns'

it('backs the list price out of the discounted price with the two discounts added, as 1C prices a line', () => {
  const item = {
    Qty: 2,
    OneTimeDiscount: 4.615,
    TotalAmountLocal: 152.77,
    Product: { CurrentLocalPrice: 76.385 },
  } as unknown as SalesUkraineOrderItem

  const metrics = computeOrderItem1CRowMetrics(item, { autoDiscountOverride: 19, isVatSale: false, useEurToUah: false })

  expect(metrics.basePriceLocal).toBe(100)
  expect(metrics.totalWithoutDiscountsLocal).toBe(200)
  expect(metrics.totalLocal).toBe(152.77)
})

it('keeps a manual markup as a negative discount added to the automatic one', () => {
  const item = {
    Qty: 2,
    OneTimeDiscount: -2.6,
    TotalAmountLocal: 324.83,
    Product: { CurrentLocalPrice: 162.416 },
  } as unknown as SalesUkraineOrderItem

  const metrics = computeOrderItem1CRowMetrics(item, { autoDiscountOverride: 20, isVatSale: false, useEurToUah: false })

  expect(metrics.basePriceLocal).toBe(196.63)
  expect(metrics.totalLocal).toBe(324.83)
})
