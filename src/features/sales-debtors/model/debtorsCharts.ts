import {
  buildDonutBreakdown,
  truncateChartLabel,
  type DonutBreakdownInput,
  type DonutBreakdownSlice,
  type RankedBarRow,
} from '../../../shared/ui/charts'
import type { ClientDebtors, ClientInDebt, DebtorsCurrencyTotal } from '../types'
import { getKnownOverdueEuro } from './debtorAging'

export type DebtorCurrencyBarRow = {
  currency: string
  overdue: number
  current: number
  unknown: number
}

export type TopDebtorBarRow = RankedBarRow & {
  clientIndex: number
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function isFinitePositive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function buildDebtorCurrencyEuroBars(
  totals: DebtorsCurrencyTotal[] | undefined,
  hasCanonicalAging: boolean,
): { rows: DebtorCurrencyBarRow[]; omittedCurrencyCount: number } {
  const rows: DebtorCurrencyBarRow[] = []
  let omittedCurrencyCount = 0

  for (const item of totals ?? []) {
    const code = item.CurrencyCode?.trim() || '—'

    if (hasCanonicalAging && item.Aging) {
      const hasAgingEuro =
        isFinitePositive(item.Aging.KnownOverdueEuro) ||
        isFinitePositive(item.Aging.KnownNotOverdueEuro) ||
        isFinitePositive(item.Aging.UnknownDateDebtEuro) ||
        isFinitePositive(item.Aging.UnknownTermsDebtEuro)

      if (!hasAgingEuro && !isFinitePositive(item.RemainderDebtEuro)) {
        if ((item.RemainderDebt ?? 0) > 0) {
          omittedCurrencyCount += 1
        }
        continue
      }

      const overdue = isFinitePositive(item.Aging.KnownOverdueEuro) ? round2(item.Aging.KnownOverdueEuro) : 0
      const current = isFinitePositive(item.Aging.KnownNotOverdueEuro) ? round2(item.Aging.KnownNotOverdueEuro) : 0
      const unknownDate = isFinitePositive(item.Aging.UnknownDateDebtEuro) ? item.Aging.UnknownDateDebtEuro : 0
      const unknownTerms = isFinitePositive(item.Aging.UnknownTermsDebtEuro) ? item.Aging.UnknownTermsDebtEuro : 0
      const unknown = round2(unknownDate + unknownTerms)

      if (overdue + current + unknown <= 0) {
        if ((item.RemainderDebt ?? 0) > 0) {
          omittedCurrencyCount += 1
        }
        continue
      }

      rows.push({
        currency: code,
        overdue,
        current,
        unknown,
      })
      continue
    }

    if (!isFinitePositive(item.RemainderDebtEuro)) {
      if ((item.RemainderDebt ?? 0) > 0) {
        omittedCurrencyCount += 1
      }
      continue
    }

    const totalEuro = round2(item.RemainderDebtEuro)
    const rawOverdue = item.OverdueDebtEuro
    const overdue =
      typeof rawOverdue === 'number' && Number.isFinite(rawOverdue) && rawOverdue > 0
        ? Math.min(totalEuro, round2(rawOverdue))
        : 0
    const current = round2(Math.max(0, totalEuro - overdue))

    rows.push({
      currency: code,
      overdue,
      current,
      unknown: 0,
    })
  }

  return {
    rows: rows.toSorted(
      (left, right) =>
        right.overdue + right.current + right.unknown - (left.overdue + left.current + left.unknown),
    ),
    omittedCurrencyCount,
  }
}

export function buildDebtorAgingDonut(debtors: ClientDebtors): {
  slices: DonutBreakdownSlice[]
  totalKnownEur: number | null
  isPartial: boolean
} {
  const hasUnknownFx = (debtors.UnknownEuroDebtCount ?? 0) > 0

  if (debtors.Aging) {
    const aging = debtors.Aging
    const candidates: DonutBreakdownInput[] = []

    if (isFinitePositive(aging.KnownOverdueEuro)) {
      candidates.push({
        key: 'overdue',
        name: 'Відоме прострочення',
        value: round2(aging.KnownOverdueEuro),
        color: 'red.6',
      })
    }
    if (isFinitePositive(aging.KnownNotOverdueEuro)) {
      candidates.push({
        key: 'not-overdue',
        name: 'Не прострочено',
        value: round2(aging.KnownNotOverdueEuro),
        color: 'teal.6',
      })
    }
    if (isFinitePositive(aging.UnknownDateDebtEuro)) {
      candidates.push({
        key: 'unknown-date',
        name: 'Невідома дата',
        value: round2(aging.UnknownDateDebtEuro),
        color: 'yellow.6',
      })
    }
    if (isFinitePositive(aging.UnknownTermsDebtEuro)) {
      candidates.push({
        key: 'unknown-terms',
        name: 'Невідомий строк',
        value: round2(aging.UnknownTermsDebtEuro),
        color: 'gray.5',
      })
    }

    const slices = buildDonutBreakdown(candidates)
    const totalKnownEur =
      slices.length > 0 ? round2(slices.reduce((sum, slice) => sum + slice.value, 0)) : null

    return {
      slices,
      totalKnownEur,
      isPartial: aging.HasCompleteAging !== true || hasUnknownFx,
    }
  }

  const total = debtors.TotalRemainderDebtorsValue
  const overdue = debtors.TotalOverdueDebtorsValue

  if (
    typeof total !== 'number' ||
    !Number.isFinite(total) ||
    total <= 0 ||
    typeof overdue !== 'number' ||
    !Number.isFinite(overdue)
  ) {
    return {
      slices: [],
      totalKnownEur: null,
      isPartial: hasUnknownFx,
    }
  }

  const normalizedTotal = round2(total)
  const normalizedOverdue = Math.min(normalizedTotal, Math.max(0, round2(overdue)))
  const normalizedRest = round2(Math.max(0, normalizedTotal - normalizedOverdue))

  const slices = buildDonutBreakdown([
    {
      key: 'overdue',
      name: 'Прострочено',
      value: normalizedOverdue,
      color: 'red.6',
    },
    {
      key: 'rest',
      name: 'Решта боргу',
      value: normalizedRest,
      color: 'blue.6',
    },
  ])

  return {
    slices,
    totalKnownEur: slices.length > 0 ? normalizedTotal : null,
    isPartial: hasUnknownFx,
  }
}

export function buildTopPageDebtorBars(rows: ClientInDebt[], limit = 6): TopDebtorBarRow[] {
  const candidates: Array<{ row: ClientInDebt; index: number; value: number }> = []

  rows.forEach((row, index) => {
    if (!isFinitePositive(row.RemainderDebtEuro)) {
      return
    }
    candidates.push({
      row,
      index,
      value: round2(row.RemainderDebtEuro),
    })
  })

  return candidates
    .toSorted((left, right) => right.value - left.value)
    .slice(0, limit)
    .map(({ row, index, value }) => {
      const rawName = row.ClientName?.trim() || row.ClientNetId || `#${index + 1}`
      const overdue = getKnownOverdueEuro(row, row.OverdueDebtEuro)

      return {
        key: String(row.ClientNetId || `${rawName}-${index}`),
        label: truncateChartLabel(rawName, 24),
        fullLabel: row.ClientName?.trim() || '',
        value,
        color: typeof overdue === 'number' && overdue > 0 ? 'red.6' : 'blue.6',
        clientIndex: index,
      }
    })
}
