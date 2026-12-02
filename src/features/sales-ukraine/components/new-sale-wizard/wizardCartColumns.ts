import { roundMoney } from '../../saleMoney'
import type { SalesUkraineOrderItem, SalesUkraineUser } from '../../types'
import {
  getOrderItemDiscount,
  getOrderItemLocalPrice,
  getOrderItemLocalTotal,
  getWizardProductNumber,
  type WizardSaleProduct,
} from './wizardSaleProduct'
import type { WizardSplitOrderItem } from './wizardSplitSale'

export const wizardQtyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
  minimumFractionDigits: 3,
})

export const wizardPriceFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export const wizardPercentFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export type WizardCart1CRowMetrics = {
  vendorCode: string
  name: string
  specificationCode: string
  qty: number
  measureUnit: string
  coefficient: number
  basePriceLocal: number
  totalWithoutDiscountsLocal: number
  autoDiscount: number
  manualDiscount: number
  discountedPriceLocal: number
  discountedPriceEur: number
  subtotalLocal: number
  vatRateLabel: string
  vatAmount: number
  totalLocal: number
  totalEur: number
  responsible: string
  updatedAt: string
  comment: string
  originalNumber: string
}

export function displayCartValue(value: unknown): string {
  const text = value == null ? '' : String(value).trim()

  return text || '-'
}

export function getOrderItemCustomsCode(item: Pick<SalesUkraineOrderItem, 'AssignedSpecification' | 'Product'>): string {
  return (
    item.AssignedSpecification?.SpecificationCode?.trim() ||
    item.Product?.UCGFEA?.trim() ||
    ''
  )
}

export function getOrderItemMeasureUnit(item: Pick<SalesUkraineOrderItem, 'Product'>): string {
  return (item.Product as WizardSaleProduct | undefined)?.MeasureUnit?.Name?.trim() || 'шт'
}

export function getOrderItemResponsibleName(user?: SalesUkraineUser | null): string {
  if (!user) {
    return ''
  }

  if (user.FullName?.trim()) {
    return user.FullName.trim()
  }

  const parts = [user.LastName, user.FirstName, user.MiddleName]
    .map((part) => part?.trim())
    .filter(Boolean)

  if (parts.length > 0) {
    return parts.join(' ')
  }

  return user.Name?.trim() || ''
}

export function formatOrderItemDateTime(value?: Date | string): string {
  if (!value) {
    return ''
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const pad = (part: number) => String(part).padStart(2, '0')

  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function computeBaseUnitPrice(discountedPrice: number, autoDiscount: number, manualDiscount: number): number {
  if (discountedPrice <= 0) {
    return 0
  }

  if (autoDiscount === 0 && manualDiscount === 0) {
    return discountedPrice
  }

  const autoFactor = 1 - autoDiscount / 100
  const manualFactor = 1 - manualDiscount / 100
  const combinedFactor = autoFactor * manualFactor

  if (combinedFactor <= 0) {
    return discountedPrice
  }

  return roundMoney(discountedPrice / combinedFactor)
}

export function computeOrderItem1CRowMetrics(
  item: SalesUkraineOrderItem | WizardSplitOrderItem,
  options: {
    autoDiscountOverride?: number
    isVatSale: boolean
    useEurToUah: boolean
  },
): WizardCart1CRowMetrics {
  const { autoDiscountOverride, isVatSale, useEurToUah } = options
  const product = (item.Product ?? {}) as WizardSaleProduct
  const qty = getWizardProductNumber(item.Qty) ?? 0
  const totalEur = getWizardProductNumber(item.TotalAmount) ?? 0
  const totalLocalRaw = getOrderItemLocalTotal(item, useEurToUah)

  const discountedPriceEur =
    getWizardProductNumber(product.CurrentPrice) ??
    (qty > 0 && totalEur > 0 ? totalEur / qty : getWizardProductNumber(item.PricePerItem) ?? 0)

  const productLocalPrice = getOrderItemLocalPrice(item, useEurToUah)
  const discountedPriceLocal =
    productLocalPrice > 0 || qty <= 0 ? productLocalPrice : totalLocalRaw / qty

  const totalLocal =
    totalLocalRaw > 0 || qty <= 0
      ? totalLocalRaw
      : roundMoney(discountedPriceLocal * qty)

  const finalTotalEur =
    totalEur > 0 || qty <= 0
      ? totalEur
      : roundMoney(discountedPriceEur * qty)

  const autoDiscount = autoDiscountOverride ?? getOrderItemDiscount(item)
  const manualDiscount = getWizardProductNumber(item.OneTimeDiscount) ?? 0
  const basePriceLocal = computeBaseUnitPrice(discountedPriceLocal, autoDiscount, manualDiscount)
  const totalWithoutDiscountsLocal = roundMoney(basePriceLocal * qty)

  const explicitVat = getWizardProductNumber((item as SalesUkraineOrderItem).TotalVat)
  const vatAmount = explicitVat != null
    ? roundMoney(explicitVat)
    : isVatSale
      ? roundMoney(totalLocal * (20 / 120))
      : 0

  return {
    vendorCode: product.VendorCode?.trim() || product.Articul?.trim() || '',
    name: product.NameUA?.trim() || product.Name?.trim() || '',
    specificationCode: getOrderItemCustomsCode(item),
    qty,
    measureUnit: getOrderItemMeasureUnit(item),
    coefficient: 1,
    basePriceLocal,
    totalWithoutDiscountsLocal,
    autoDiscount,
    manualDiscount,
    discountedPriceLocal,
    discountedPriceEur,
    subtotalLocal: totalLocal,
    vatRateLabel: isVatSale ? '20%' : 'Без ПДВ',
    vatAmount,
    totalLocal,
    totalEur: finalTotalEur,
    responsible: getOrderItemResponsibleName(item.User),
    updatedAt: formatOrderItemDateTime(item.Updated ?? item.Created),
    comment: item.Comment?.trim() || '',
    originalNumber: product.MainOriginalNumber?.trim() || '',
  }
}
