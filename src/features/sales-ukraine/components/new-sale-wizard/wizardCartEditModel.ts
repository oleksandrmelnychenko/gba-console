import { roundMoney } from '../../saleMoney'
import type { SalesUkraineOrderItem } from '../../types'
import { computeOrderItem1CRowMetrics } from './wizardCartColumns'
import { getWizardProductNumber } from './wizardSaleProduct'
import type { WizardSplitOrderItem } from './wizardSplitSale'

export type WizardCartEditRow = {
  index: number
  amountLocal: number
  autoDiscount: number
  basePriceLocal: number
  coefficient: number
  comment: string
  discount: number
  discountedPriceEur: number
  discountedPriceLocal: number
  localPrice: number
  manualDiscount: number
  measureUnit: string
  name: string
  oneTimeDiscount: number
  originalNumber: string
  price: number
  qty: number
  responsible: string
  specificationCode: string
  subtotalLocal: number
  totalAmount: number
  totalEur: number
  totalLocal: number
  totalWithoutDiscountsLocal: number
  updatedAt: string
  user: string
  vatAmount: number
  vatRateLabel: string
  vendorCode: string
}

export type WizardCartEditOptions = {
  isVatSale?: boolean
  useEurToUah?: boolean
}

export function getCurrentCartEditRows(
  items: SalesUkraineOrderItem[],
  options: WizardCartEditOptions = {},
): WizardCartEditRow[] {
  const { isVatSale = false, useEurToUah = true } = options

  return items.map((item, index) => {
    const metrics = computeOrderItem1CRowMetrics(item, { isVatSale, useEurToUah })

    return {
      index,
      amountLocal: metrics.totalLocal,
      autoDiscount: metrics.autoDiscount,
      basePriceLocal: metrics.basePriceLocal,
      coefficient: metrics.coefficient,
      comment: item.Comment || '',
      discount: metrics.autoDiscount,
      discountedPriceEur: metrics.discountedPriceEur,
      discountedPriceLocal: metrics.discountedPriceLocal,
      localPrice: metrics.discountedPriceLocal,
      manualDiscount: metrics.manualDiscount,
      measureUnit: metrics.measureUnit,
      name: item.Product?.NameUA || item.Product?.Name || '',
      oneTimeDiscount: getWizardProductNumber(item.OneTimeDiscount) ?? 0,
      originalNumber: item.Product?.MainOriginalNumber || '',
      price: metrics.discountedPriceEur,
      qty: metrics.qty,
      responsible: metrics.responsible,
      specificationCode: metrics.specificationCode,
      subtotalLocal: metrics.subtotalLocal,
      totalAmount: metrics.totalEur,
      totalEur: metrics.totalEur,
      totalLocal: metrics.totalLocal,
      totalWithoutDiscountsLocal: metrics.totalWithoutDiscountsLocal,
      updatedAt: metrics.updatedAt,
      user: item.User?.LastName || '',
      vatAmount: metrics.vatAmount,
      vatRateLabel: metrics.vatRateLabel,
      vendorCode: metrics.vendorCode,
    }
  }) satisfies WizardCartEditRow[]
}

export function getSplitCartEditRows(
  items: WizardSplitOrderItem[],
  options: WizardCartEditOptions = {},
): WizardCartEditRow[] {
  const { isVatSale = false, useEurToUah = true } = options

  return items.map((item, index) => {
    const oneTimeDiscount = getWizardProductNumber(item.OneTimeDiscount) ?? 0
    const metrics = computeOrderItem1CRowMetrics(item, {
      autoDiscountOverride: oneTimeDiscount,
      isVatSale,
      useEurToUah,
    })

    return {
      index,
      amountLocal: metrics.totalLocal,
      autoDiscount: metrics.autoDiscount,
      basePriceLocal: metrics.basePriceLocal,
      coefficient: metrics.coefficient,
      comment: item.Comment || '',
      discount: oneTimeDiscount,
      discountedPriceEur: metrics.discountedPriceEur,
      discountedPriceLocal: metrics.discountedPriceLocal,
      localPrice: metrics.discountedPriceLocal,
      manualDiscount: oneTimeDiscount,
      measureUnit: metrics.measureUnit,
      name: item.Product.NameUA || item.Product.Name || '',
      oneTimeDiscount,
      originalNumber: item.Product.MainOriginalNumber || '',
      price: metrics.discountedPriceEur,
      qty: metrics.qty,
      responsible: metrics.responsible,
      specificationCode: metrics.specificationCode,
      subtotalLocal: metrics.subtotalLocal,
      totalAmount: metrics.totalEur,
      totalEur: metrics.totalEur,
      totalLocal: metrics.totalLocal,
      totalWithoutDiscountsLocal: metrics.totalWithoutDiscountsLocal,
      updatedAt: metrics.updatedAt,
      user: item.User?.LastName || '',
      vatAmount: metrics.vatAmount,
      vatRateLabel: metrics.vatRateLabel,
      vendorCode: metrics.vendorCode,
    }
  }) satisfies WizardCartEditRow[]
}

export function getWizardCartEditTotals(rows: WizardCartEditRow[]) {
  let totalQty = 0
  let totalAmount = 0
  let totalAmountLocal = 0
  for (const row of rows) {
    totalQty += row.qty
    totalAmount += row.totalAmount
    totalAmountLocal += row.amountLocal
  }
  return { totalQty, totalAmount: roundMoney(totalAmount), totalAmountLocal: roundMoney(totalAmountLocal) }
}
