import { describe, expect, it } from 'vitest'
import type { TotalDashboardSnapshot } from '../api/totalDashboardApi'
import {
  buildSupplyInvoicesSlices,
  buildTreasuryBalances,
  buildVatSplitBarRows,
} from './totalDashboardCharts'

const snapshot: TotalDashboardSnapshot = {
  totalSales: {
    vat: { valueByDay: 1500, increaseByDay: 12, isIncreaseByDay: true, valueByMonth: 42000, increaseByMonth: 8, isIncreaseByMonth: true },
    nonVat: { valueByDay: 500, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 12000, increaseByMonth: null, isIncreaseByMonth: null },
  },
  totalIncomes: {
    vat: { valueByDay: 1000, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 35000, increaseByMonth: null, isIncreaseByMonth: null },
    nonVat: { valueByDay: 300, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 9000, increaseByMonth: null, isIncreaseByMonth: null },
  },
  totalOutcomes: {
    vat: { valueByDay: 700, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 21000, increaseByMonth: null, isIncreaseByMonth: null },
    nonVat: { valueByDay: 100, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 6000, increaseByMonth: null, isIncreaseByMonth: null },
  },
  balanceByCurrency: {
    UAH: 150000,
    EUR: 12000,
    PLN: 4000,
    Total: null,
  },
  totalInvoices: {
    qtyInRoad: 5,
    qtyInSupplier: 9,
    totalQty: 14,
  },
}

describe('totalDashboardCharts', () => {
  it('separates native currency balances from Total and flags incomplete EUR valuation when Total is null', () => {
    const model = buildTreasuryBalances(snapshot)
    expect(model.totalEur).toBeNull()
    expect(model.hasIncompleteValuation).toBe(true)
    expect(model.currencies.map((item) => item.code)).toEqual(['EUR', 'UAH', 'PLN'])
  })

  it('builds VAT vs non-VAT bar rows for month and day horizons', () => {
    expect(buildVatSplitBarRows(snapshot, 'month').map((row) => [row.metric, row.vat, row.nonVat])).toEqual([
      ['Продажі', 42000, 12000],
      ['Надходження', 35000, 9000],
      ['Витрати', 21000, 6000],
    ])
    expect(buildVatSplitBarRows(snapshot, 'day').map((row) => [row.metric, row.vat, row.nonVat])).toEqual([
      ['Продажі', 1500, 500],
      ['Надходження', 1000, 300],
      ['Витрати', 700, 100],
    ])
  })

  it('maps pending supply invoices into positive donut slices', () => {
    expect(buildSupplyInvoicesSlices(snapshot)).toEqual({
      totalQty: 14,
      slices: [
        { key: 'in-road', name: 'У дорозі', value: 5, color: 'blue.6' },
        { key: 'in-supplier', name: 'У постачальника', value: 9, color: 'orange.6' },
      ],
    })
  })
})
