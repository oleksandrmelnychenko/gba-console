import type { SalesUkraineOrderItem, SalesUkraineProduct } from '../../types'

export type WizardSaleProduct = SalesUkraineProduct & {
  AnalogueProducts?: WizardProductAnalogue[]
  AvailableQtyPl?: number
  BaseSetProducts?: WizardBaseSetProduct[]
  ComponentProducts?: WizardComponentProduct[]
  CurrentLocalPrice?: number
  CurrentLocalPriceReSale?: number
  CurrentPrice?: number
  CurrentPriceEurToUah?: number
  CurrentPriceReSale?: number
  CurrentPriceReSaleEurToUah?: number
  Description?: string
  HasAnalogue?: boolean
  HasComponent?: boolean
  Image?: string
  LinkComment?: string
  MeasureUnit?: { Name?: string } | null
  NextSearchedProducts?: WizardSaleProduct[]
  ProductAvailabilities?: { Amount?: number }[]
  Size?: string
}

export type WizardProductAnalogue = {
  AnalogueProduct?: WizardSaleProduct
}

export type WizardComponentProduct = {
  ComponentProduct?: WizardSaleProduct
  SetComponentsQty?: number
}

export type WizardBaseSetProduct = {
  BaseProduct?: WizardSaleProduct
  SetComponentsQty?: number
}

export type WizardCarouselEntry = {
  product: WizardSaleProduct
  setQty?: number
}

export type WizardProductAvailability = Partial<Pick<
  WizardSaleProduct,
  'AvailableQtyPl' | 'AvailableQtyUk' | 'AvailableQtyUkReSale' | 'AvailableQtyUkVAT'
>>

const WIZARD_PRODUCT_AVAILABILITY_KEYS = [
  'AvailableQtyPl',
  'AvailableQtyUk',
  'AvailableQtyUkReSale',
  'AvailableQtyUkVAT',
] as const

export function normalizeWizardProductAvailability(
  value: WizardProductAvailability | null | undefined,
  isVatSale: boolean,
): WizardProductAvailability | null {
  if (!value) {
    return null
  }

  const normalized: WizardProductAvailability = {}

  for (const key of WIZARD_PRODUCT_AVAILABILITY_KEYS) {
    const raw = value[key]

    if (raw == null) {
      continue
    }

    const amount = getWizardProductNumber(raw)

    if (amount === null || amount < 0) {
      return null
    }

    normalized[key] = amount
  }

  if (isVatSale) {
    return normalized.AvailableQtyUkVAT == null ? null : normalized
  }

  return normalized.AvailableQtyUk == null || normalized.AvailableQtyUkReSale == null
    ? null
    : normalized
}

export function patchWizardProductAvailability(
  product: WizardSaleProduct,
  productNetUid: string,
  availability: WizardProductAvailability,
): WizardSaleProduct {
  const targetNetUid = normalizeProductNetUid(productNetUid)

  if (!targetNetUid) {
    return product
  }

  const matchesTarget = normalizeProductNetUid(product.NetUid) === targetNetUid
  let changed = matchesTarget

  const nextSearchedProducts = product.NextSearchedProducts?.map((child) => {
    const next = patchWizardProductAvailability(child, targetNetUid, availability)
    changed ||= next !== child

    return next
  })
  const analogueProducts = product.AnalogueProducts?.map((entry) => {
    const child = entry.AnalogueProduct

    if (!child) {
      return entry
    }

    const next = patchWizardProductAvailability(child, targetNetUid, availability)

    if (next === child) {
      return entry
    }

    changed = true

    return { ...entry, AnalogueProduct: next }
  })
  const componentProducts = product.ComponentProducts?.map((entry) => {
    const child = entry.ComponentProduct

    if (!child) {
      return entry
    }

    const next = patchWizardProductAvailability(child, targetNetUid, availability)

    if (next === child) {
      return entry
    }

    changed = true

    return { ...entry, ComponentProduct: next }
  })
  const baseSetProducts = product.BaseSetProducts?.map((entry) => {
    const child = entry.BaseProduct

    if (!child) {
      return entry
    }

    const next = patchWizardProductAvailability(child, targetNetUid, availability)

    if (next === child) {
      return entry
    }

    changed = true

    return { ...entry, BaseProduct: next }
  })

  if (!changed) {
    return product
  }

  return {
    ...product,
    ...(matchesTarget ? availability : {}),
    ...(nextSearchedProducts ? { NextSearchedProducts: nextSearchedProducts } : {}),
    ...(analogueProducts ? { AnalogueProducts: analogueProducts } : {}),
    ...(componentProducts ? { ComponentProducts: componentProducts } : {}),
    ...(baseSetProducts ? { BaseSetProducts: baseSetProducts } : {}),
  }
}

export function getWizardProductNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value === 'string') {
    const parsed = Number(value)

    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function normalizeProductNetUid(value?: string): string {
  return value?.trim().toLowerCase() ?? ''
}

export function getWizardStorageQty(product: WizardSaleProduct, isVatSale: boolean): number | undefined {
  const availableQty = isVatSale ? product.AvailableQtyUkVAT : product.AvailableQtyUk

  return getWizardProductNumber(availableQty) ?? undefined
}

export function getWizardSellableQty(product: WizardSaleProduct, isVatSale: boolean): number | undefined {
  const uk = getWizardStorageQty(product, isVatSale)

  if (isVatSale) {
    return uk
  }

  const reSale = getWizardProductNumber(product.AvailableQtyUkReSale)

  if (uk == null && reSale === null) {
    return undefined
  }

  return (uk ?? 0) + (reSale ?? 0)
}

export function getWizardDisplayQty(product: WizardSaleProduct, isVatSale: boolean): number {
  return getWizardStorageQty(product, isVatSale) ?? 0
}

export type WizardRelatedAvailabilityStatus = 'available' | 'on_way' | 'unavailable'

export function getWizardRelatedAvailabilityStatus(
  product: WizardSaleProduct,
  isVatSale: boolean,
): {
  status: WizardRelatedAvailabilityStatus
  rank: 0 | 1 | 2
  qty: number
} {
  const sellable = getWizardSellableQty(product, isVatSale) ?? 0

  if (sellable > 0) {
    return { status: 'available', rank: 0, qty: sellable }
  }

  const road = getWizardProductNumber(product.AvailableQtyRoad) ?? 0

  if (road > 0) {
    return { status: 'on_way', rank: 1, qty: road }
  }

  return { status: 'unavailable', rank: 2, qty: 0 }
}

export function compareWizardRelatedProducts(
  a: WizardSaleProduct,
  b: WizardSaleProduct,
  isVatSale: boolean,
): number {
  const statusA = getWizardRelatedAvailabilityStatus(a, isVatSale)
  const statusB = getWizardRelatedAvailabilityStatus(b, isVatSale)

  if (statusA.rank !== statusB.rank) {
    return statusA.rank - statusB.rank
  }

  if (statusA.rank !== 2 && statusB.qty !== statusA.qty) {
    return statusB.qty - statusA.qty
  }

  const keyA = a.VendorCode || a.Articul || a.NameUA || a.Name || ''
  const keyB = b.VendorCode || b.Articul || b.NameUA || b.Name || ''

  return keyA.localeCompare(keyB, 'uk')
}

export function getOrderItemDiscount(item: SalesUkraineOrderItem): number {
  const product = (item.Product ?? {}) as WizardSaleProduct
  const top = product.Top?.trim()

  if (top === 'Х9' || top === 'X9' || product.IsForZeroSale || product.IsForSale) {
    return 0
  }

  return getWizardProductNumber(item.Discount) ?? 0
}

export function getOrderItemLocalPrice(item: SalesUkraineOrderItem, useEurToUah: boolean): number {
  const product = (item.Product ?? {}) as WizardSaleProduct

  return (useEurToUah ? getWizardProductNumber(product.CurrentPriceEurToUah) : getWizardProductNumber(product.CurrentLocalPrice)) ?? 0
}

export function getOrderItemLocalTotal(item: SalesUkraineOrderItem, useEurToUah: boolean): number {
  return (useEurToUah ? getWizardProductNumber(item.TotalAmountEurToUah) : getWizardProductNumber(item.TotalAmountLocal)) ?? 0
}

export function getComponentCarouselEntries(parent: WizardSaleProduct | null): {
  entries: WizardCarouselEntry[]
  isBaseSet: boolean
} {
  if (!parent) {
    return { entries: [], isBaseSet: false }
  }

  const componentEntries = (parent.ComponentProducts ?? [])
    .filter((item) => item.ComponentProduct)
    .map((item) => ({ product: item.ComponentProduct as WizardSaleProduct, setQty: item.SetComponentsQty }))

  if (componentEntries.length > 0) {
    return { entries: componentEntries, isBaseSet: false }
  }

  const baseSetEntries = (parent.BaseSetProducts ?? [])
    .filter((item) => item.BaseProduct)
    .map((item) => ({ product: item.BaseProduct as WizardSaleProduct, setQty: item.SetComponentsQty }))

  return { entries: baseSetEntries, isBaseSet: true }
}
