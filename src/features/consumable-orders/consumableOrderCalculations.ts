export type ConsumableOrderItemTotalsInput = {
  PricePerItem?: number
  Qty?: number
  TotalPrice?: number
  TotalPriceWithVAT?: number
  VAT?: number
  VatPercent?: number
}

export type ConsumableOrderItemTotals = {
  PricePerItem: number
  Qty: number
  TotalPrice: number
  TotalPriceWithVAT: number
  VAT: number
  VatPercent: number
}

export function calculateConsumableOrderItemTotals(item: ConsumableOrderItemTotalsInput): ConsumableOrderItemTotals {
  const qty = toFiniteNumber(item.Qty)
  const inputVatPercent = toFiniteNumber(item.VatPercent)
  const pricePerItem = toFiniteNumber(item.PricePerItem)
  const hasExplicitTotalWithoutVat = typeof item.TotalPrice === 'number' && Number.isFinite(item.TotalPrice)
  const hasExplicitVat = typeof item.VAT === 'number' && Number.isFinite(item.VAT)
  let totalWithVat = toFiniteNumber(item.TotalPriceWithVAT)
  let totalWithoutVat = toFiniteNumber(item.TotalPrice)
  let vatAmount = toFiniteNumber(item.VAT)
  let vatPercent = inputVatPercent

  if (pricePerItem > 0 && qty > 0) {
    totalWithVat = roundConsumableMoney(pricePerItem * qty)
    if (hasConsistentExplicitVatSplit(totalWithVat, totalWithoutVat, vatAmount, hasExplicitTotalWithoutVat, hasExplicitVat)) {
      vatAmount = roundConsumableMoney(vatAmount)
      totalWithoutVat = roundConsumableMoney(totalWithVat - vatAmount)
    } else {
      vatAmount = vatPercent > 0 ? roundConsumableMoney((totalWithVat * vatPercent) / (100 + vatPercent)) : 0
      totalWithoutVat = roundConsumableMoney(totalWithVat - vatAmount)
    }
  } else if (totalWithVat > 0) {
    totalWithVat = roundConsumableMoney(totalWithVat)
    if (hasConsistentExplicitVatSplit(totalWithVat, totalWithoutVat, vatAmount, hasExplicitTotalWithoutVat, hasExplicitVat)) {
      vatAmount = roundConsumableMoney(vatAmount)
      totalWithoutVat = roundConsumableMoney(totalWithVat - vatAmount)
      if (vatPercent <= 0 && vatAmount > 0 && totalWithoutVat > 0) {
        vatPercent = roundConsumableMoney((vatAmount / totalWithoutVat) * 100)
      }
    } else if (vatPercent > 0) {
      totalWithoutVat = roundConsumableMoney(totalWithVat / (1 + vatPercent / 100))
      vatAmount = roundConsumableMoney(totalWithVat - totalWithoutVat)
    } else if (vatAmount > 0 && totalWithVat > vatAmount) {
      totalWithoutVat = roundConsumableMoney(totalWithVat - vatAmount)
      vatPercent = roundConsumableMoney((vatAmount / totalWithoutVat) * 100)
    } else {
      totalWithoutVat = totalWithVat
      vatAmount = 0
    }
  }

  return {
    PricePerItem: pricePerItem,
    Qty: qty,
    TotalPrice: totalWithoutVat,
    TotalPriceWithVAT: totalWithVat,
    VAT: vatAmount,
    VatPercent: vatPercent,
  }
}

export function applyManualConsumableOrderItemVat<T extends ConsumableOrderItemTotalsInput>(
  item: T,
  manualVatValue: number = toFiniteNumber(item.VAT),
): T & ConsumableOrderItemTotals {
  const qty = toFiniteNumber(item.Qty)
  const pricePerItem = toFiniteNumber(item.PricePerItem)
  const inputVatPercent = toFiniteNumber(item.VatPercent)
  const rawTotalWithVat =
    pricePerItem > 0 && qty > 0
      ? roundConsumableMoney(pricePerItem * qty)
      : roundConsumableMoney(toFiniteNumber(item.TotalPriceWithVAT))
  const sanitizedManualVat = roundConsumableMoney(Math.max(toFiniteNumber(manualVatValue), 0))
  const vatAmount = rawTotalWithVat > 0 ? Math.min(sanitizedManualVat, rawTotalWithVat) : sanitizedManualVat
  const totalWithoutVat = rawTotalWithVat > 0 ? roundConsumableMoney(Math.max(rawTotalWithVat - vatAmount, 0)) : 0
  const vatPercent =
    vatAmount === 0 && rawTotalWithVat > 0
      ? 0
      : inputVatPercent > 0
        ? inputVatPercent
        : totalWithoutVat > 0 && vatAmount > 0
          ? roundConsumableMoney((vatAmount / totalWithoutVat) * 100)
          : 0

  return {
    ...item,
    PricePerItem: pricePerItem,
    Qty: qty,
    TotalPrice: totalWithoutVat,
    TotalPriceWithVAT: rawTotalWithVat,
    VAT: vatAmount,
    VatPercent: vatPercent,
  }
}

export function hasManualConsumableVatOverride(item: ConsumableOrderItemTotalsInput): boolean {
  const totalWithVat = roundConsumableMoney(toFiniteNumber(item.TotalPriceWithVAT))
  const vatAmount = roundConsumableMoney(toFiniteNumber(item.VAT))
  const vatPercent = toFiniteNumber(item.VatPercent)

  if (totalWithVat <= 0 || vatAmount <= 0 || vatAmount >= totalWithVat || vatPercent <= 0) {
    return false
  }

  const formulaVat = roundConsumableMoney((totalWithVat * vatPercent) / (100 + vatPercent))

  return vatAmount !== formulaVat
}

export function roundConsumableMoney(value: number): number {
  return Math.round(value * 100) / 100
}

function hasConsistentExplicitVatSplit(
  totalWithVat: number,
  totalWithoutVat: number,
  vatAmount: number,
  hasExplicitTotalWithoutVat: boolean,
  hasExplicitVat: boolean,
): boolean {
  if (!hasExplicitTotalWithoutVat || !hasExplicitVat || totalWithVat <= 0) {
    return false
  }

  if (vatAmount < 0 || totalWithoutVat < 0 || vatAmount > totalWithVat) {
    return false
  }

  return roundConsumableMoney(totalWithoutVat + vatAmount) === roundConsumableMoney(totalWithVat)
}

function toFiniteNumber(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}
