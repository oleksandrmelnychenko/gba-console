import { expect, it } from 'vitest'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../../types'
import type { WizardSaleProduct } from './wizardSaleProduct'
import { getWizardCartTotals } from './wizardCartTotals'

it('sums invoiced amounts and rounds once, using the selected local-currency source', () => {
  const items: SalesUkraineOrderItem[] = [
    { Qty: 1.25, TotalAmount: 0.105, TotalAmountLocal: 4.005, TotalAmountEurToUah: 7.005, Product: { CurrentPrice: 100 } as WizardSaleProduct },
    { Qty: 2, TotalAmount: 0.105, TotalAmountLocal: 4.005, TotalAmountEurToUah: 7.005 },
  ]
  expect(getWizardCartTotals(items, false)).toEqual({ quantity: 3.25, eur: 0.21, local: 8.01 })
  expect(getWizardCartTotals(items, true)).toEqual({ quantity: 3.25, eur: 0.21, local: 14.01 })
})

it('handles empty and incomplete positions without substituting another currency total', () => {
  expect(getWizardCartTotals([], false)).toEqual({ quantity: 0, eur: 0, local: 0 })
  expect(getWizardCartTotals([{ Qty: NaN, TotalAmount: Infinity, TotalAmountLocal: 42 }], true))
    .toEqual({ quantity: 0, eur: 0, local: 0 })
})

it('shows the server sale totals for the sale it was read with, not the rounded sum of its lines', () => {
  const items: SalesUkraineOrderItem[] = [
    { Qty: 2, TotalAmount: 27.58, TotalAmountLocal: 1439.87, TotalAmountEurToUah: 1103.2 },
    { Qty: 2, TotalAmount: 153.7, TotalAmountLocal: 8023.4, TotalAmountEurToUah: 6148 },
  ]
  const sale: SalesUkraineSale = { TotalAmount: 181.28, TotalAmountLocal: 9463.28, TotalAmountEurToUah: 7251.2, Order: { OrderItems: items } }
  expect(getWizardCartTotals([...items].reverse(), false, sale)).toEqual({ quantity: 4, eur: 181.28, local: 9463.28 })
  expect(getWizardCartTotals(items, true, sale)).toEqual({ quantity: 4, eur: 181.28, local: 7251.2 })
  expect(getWizardCartTotals(items.slice(0, 1), false, sale)).toEqual({ quantity: 2, eur: 27.58, local: 1439.87 })
  expect(getWizardCartTotals(items.map((item) => ({ ...item })), false, sale)).toEqual({ quantity: 4, eur: 181.28, local: 9463.27 })
})
