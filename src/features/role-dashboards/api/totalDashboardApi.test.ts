import { describe, expect, it } from 'vitest'
import { normalizeTotalDashboardSnapshot } from './totalDashboardApi'

describe('totalDashboardApi', () => {
  it('normalizes PascalCase payloads and preserves null balance valuation without inventing zero', () => {
    const normalized = normalizeTotalDashboardSnapshot({
      TotalSales: {
        VatItem: { ValueByDay: 1200, IncreaseByDay: 10, IsIncreaseByDay: true, ValueByMonth: 25000, IncreaseByMonth: 5, IsIncreaseByMonth: true },
        NotVatItem: { ValueByDay: 800, IncreaseByDay: null, IsIncreaseByDay: null, ValueByMonth: 15000, IncreaseByMonth: null, IsIncreaseByMonth: null },
      },
      TotalIncomes: {
        VatItem: { ValueByDay: 1000, ValueByMonth: 19000 },
        NotVatItem: { ValueByDay: 400, ValueByMonth: 9000 },
      },
      TotalOutcomes: {
        VatItem: { ValueByDay: 500, ValueByMonth: 11000 },
        NotVatItem: { ValueByDay: 200, ValueByMonth: 4500 },
      },
      BalanceByCurrency: {
        EUR: 10500.25,
        USD: 3200,
        Total: null,
      },
      TotalInvoices: {
        QtyInRoad: 4,
        QtyInSupplier: 7,
      },
    })

    expect(normalized.totalSales.vat.valueByMonth).toBe(25000)
    expect(normalized.totalSales.nonVat.valueByDay).toBe(800)
    expect(normalized.balanceByCurrency).toEqual({
      EUR: 10500.25,
      USD: 3200,
      Total: null,
    })
    expect(normalized.totalInvoices).toEqual({
      qtyInRoad: 4,
      qtyInSupplier: 7,
      totalQty: 11,
    })
  })
})
