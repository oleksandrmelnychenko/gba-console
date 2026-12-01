import type { DonutBreakdownInput } from '../../../shared/ui/charts'
import type { TotalDashboardSnapshot, TotalVatSplitItem } from '../api/totalDashboardApi'

export type TreasuryCurrencyBalance = {
  code: string
  amount: number | null
}

export type TreasuryBalancesModel = {
  currencies: TreasuryCurrencyBalance[]
  totalEur: number | null
  hasIncompleteValuation: boolean
}

export type VatSplitBarRow = {
  metric: string
  vat: number
  nonVat: number
}

const CURRENCY_ORDER = ['EUR', 'USD', 'UAH', 'PLN']

export function buildTreasuryBalances(snapshot: TotalDashboardSnapshot): TreasuryBalancesModel {
  let totalEur: number | null = null
  let sawTotalKey = false
  const currencies: TreasuryCurrencyBalance[] = []

  for (const [code, amount] of Object.entries(snapshot.balanceByCurrency)) {
    if (code.toLowerCase() === 'total') {
      sawTotalKey = true
      totalEur = amount
      continue
    }
    currencies.push({ code, amount })
  }

  currencies.sort((left, right) => {
    const leftIdx = CURRENCY_ORDER.indexOf(left.code.toUpperCase())
    const rightIdx = CURRENCY_ORDER.indexOf(right.code.toUpperCase())
    if (leftIdx !== -1 && rightIdx !== -1) return leftIdx - rightIdx
    if (leftIdx !== -1) return -1
    if (rightIdx !== -1) return 1
    return left.code.localeCompare(right.code)
  })

  const hasIncompleteValuation =
    (sawTotalKey && totalEur === null) ||
    currencies.some((entry) => entry.amount === null)

  return {
    currencies,
    totalEur,
    hasIncompleteValuation,
  }
}

export function buildVatSplitBarRows(
  snapshot: TotalDashboardSnapshot,
  horizon: 'month' | 'day',
): VatSplitBarRow[] {
  const items: Array<{ metric: string; source: TotalVatSplitItem }> = [
    { metric: 'Продажі', source: snapshot.totalSales },
    { metric: 'Надходження', source: snapshot.totalIncomes },
    { metric: 'Витрати', source: snapshot.totalOutcomes },
  ]

  return items.map(({ metric, source }) => {
    const vatValue = horizon === 'month' ? source.vat.valueByMonth : source.vat.valueByDay
    const nonVatValue = horizon === 'month' ? source.nonVat.valueByMonth : source.nonVat.valueByDay
    return {
      metric,
      vat: Math.round((vatValue ?? 0) * 100) / 100,
      nonVat: Math.round((nonVatValue ?? 0) * 100) / 100,
    }
  })
}

export function buildSupplyInvoicesSlices(snapshot: TotalDashboardSnapshot): {
  slices: DonutBreakdownInput[]
  totalQty: number
} {
  const { qtyInRoad, qtyInSupplier, totalQty } = snapshot.totalInvoices
  const slices: DonutBreakdownInput[] = []

  if (qtyInRoad > 0) {
    slices.push({
      key: 'in-road',
      name: 'У дорозі',
      value: qtyInRoad,
      color: 'blue.6',
    })
  }
  if (qtyInSupplier > 0) {
    slices.push({
      key: 'in-supplier',
      name: 'У постачальника',
      value: qtyInSupplier,
      color: 'orange.6',
    })
  }

  return { slices, totalQty }
}
