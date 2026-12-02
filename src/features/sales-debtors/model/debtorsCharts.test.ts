import { describe, expect, it } from 'vitest'
import { agingFixture } from './debtorAging.testData'
import {
  buildDebtorAgingDonut,
  buildDebtorCurrencyEuroBars,
  buildTopPageDebtorBars,
} from './debtorsCharts'
import type { ClientDebtors, ClientInDebt } from '../types'

describe('debtorsCharts', () => {
  it('separates canonical overdue, current, and unknown-age EUR buckets without reclassifying unknown rows', () => {
    const { rows, omittedCurrencyCount } = buildDebtorCurrencyEuroBars(
      [
        {
          CurrencyCode: 'UAH',
          RemainderDebt: 5000,
          RemainderDebtEuro: 100,
          Aging: agingFixture({
            KnownOverdueEuro: 40,
            KnownNotOverdueEuro: 35,
            UnknownDateDebtEuro: 15,
            UnknownTermsDebtEuro: 10,
          }),
        },
        {
          CurrencyCode: 'PLN',
          RemainderDebt: 400,
          RemainderDebtEuro: null,
          Aging: agingFixture({
            KnownOverdueEuro: null,
            KnownNotOverdueEuro: null,
            UnknownDateDebtEuro: null,
            UnknownTermsDebtEuro: null,
          }),
        },
      ],
      true,
    )

    expect(omittedCurrencyCount).toBe(1)
    expect(rows).toEqual([
      {
        currency: 'UAH',
        overdue: 40,
        current: 35,
        unknown: 25,
      },
    ])
  })

  it('returns empty aging donut when legacy totals are null instead of fabricating zeros', () => {
    const emptyTotals: ClientDebtors = {
      ClientInDebtors: [],
      CurrencyTotals: [],
      TotalMissedDays: null,
      TotalOverdueDebtorsValue: null,
      TotalQtyClients: 1,
      TotalRemainderDebtorsValue: null,
      UnknownEuroDebtCount: 2,
    }

    const donut = buildDebtorAgingDonut(emptyTotals)

    expect(donut.slices).toEqual([])
    expect(donut.totalKnownEur).toBeNull()
    expect(donut.isPartial).toBe(true)
  })

  it('builds canonical 4-slice aging breakdown including unknown buckets', () => {
    const canonical: ClientDebtors = {
      Aging: agingFixture({
        KnownOverdueEuro: 120,
        KnownNotOverdueEuro: 80,
        UnknownDateDebtEuro: 30,
        UnknownTermsDebtEuro: 20,
        HasCompleteAging: false,
      }),
      ClientInDebtors: [],
      CurrencyTotals: [],
      TotalMissedDays: -12,
      TotalOverdueDebtorsValue: 120,
      TotalQtyClients: 2,
      TotalRemainderDebtorsValue: 250,
    }

    const donut = buildDebtorAgingDonut(canonical)

    expect(donut.isPartial).toBe(true)
    expect(donut.totalKnownEur).toBe(250)
    expect(donut.slices.map((s) => [s.key, s.value])).toEqual([
      ['overdue', 120],
      ['not-overdue', 80],
      ['unknown-date', 30],
      ['unknown-terms', 20],
    ])
  })

  it('ranks top debtors by RemainderDebtEuro, skips null valuations, and preserves original clientIndex', () => {
    const rows: ClientInDebt[] = [
      { ClientNetId: 'c1', ClientName: 'Клієнт без EUR', RemainderDebtEuro: null },
      { ClientNetId: 'c2', ClientName: 'ТОВ «Альфа Авто»', RemainderDebtEuro: 400, OverdueDebtEuro: 0 },
      { ClientNetId: 'c3', ClientName: 'ФОП «Бета Запчастини Довга Назва»', RemainderDebtEuro: 1250, OverdueDebtEuro: 350 },
    ]

    const bars = buildTopPageDebtorBars(rows)

    expect(bars.map((row) => [row.key, row.value, row.color, row.clientIndex])).toEqual([
      ['c3', 1250, 'red.6', 2],
      ['c2', 400, 'blue.6', 1],
    ])
    expect(bars[0].label.endsWith('…')).toBe(true)
  })
})
