import { roundMoney } from '../../saleMoney'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../../types'
import { getOrderItemLocalTotal, getWizardProductNumber } from './wizardSaleProduct'

export type WizardCartTotals = { quantity: number; eur: number; local: number }

export function getWizardCartTotals(
  items: readonly SalesUkraineOrderItem[],
  useEurToUah: boolean,
  sale?: SalesUkraineSale | null,
): WizardCartTotals {
  let quantity = 0
  let eur = 0
  let local = 0
  for (const item of items) {
    quantity += getWizardProductNumber(item.Qty) ?? 0
    eur += getWizardProductNumber(item.TotalAmount) ?? 0
    local += getOrderItemLocalTotal(item, useEurToUah)
  }
  const server = getServerSaleTotals(items, useEurToUah, sale)
  return server
    ? { quantity, eur: roundMoney(server.eur), local: roundMoney(server.local) }
    : { quantity, eur: roundMoney(eur), local: roundMoney(local) }
}

function getServerSaleTotals(
  items: readonly SalesUkraineOrderItem[],
  useEurToUah: boolean,
  sale: SalesUkraineSale | null | undefined,
): { eur: number; local: number } | null {
  const saleItems = sale?.Order?.OrderItems
  if (!sale || !Array.isArray(saleItems) || saleItems.length !== items.length) return null
  const snapshot = new Set<SalesUkraineOrderItem>(saleItems)
  if (!items.every((item) => snapshot.has(item))) return null
  const eur = getWizardProductNumber(sale.TotalAmount)
  const local = getWizardProductNumber(useEurToUah ? sale.TotalAmountEurToUah : sale.TotalAmountLocal)
  return eur == null || local == null ? null : { eur, local }
}
