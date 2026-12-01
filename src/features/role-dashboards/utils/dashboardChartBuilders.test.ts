import { describe, expect, it } from 'vitest'
import type { PayablesBucket } from '../payablesTypes'
import type { DashboardWorkspaceMetric, DashboardWorkspaceSummary } from '../types'
import {
  buildCashFlowChartRows,
  buildOperationsChartRows,
  buildPayablesCurrencyContractBars,
  buildPeriodComparisonRows,
  buildReceivablesHealthModel,
  buildRecognizedFinanceBars,
} from './dashboardChartBuilders'

function makeMetric(overrides: Partial<DashboardWorkspaceMetric> & { key: string }): DashboardWorkspaceMetric {
  return {
    label: overrides.key,
    value: 0,
    hasData: true,
    coveragePercent: null,
    tone: 'neutral',
    unit: 'EUR',
    timeBasis: 'period',
    ...overrides,
  }
}

function makeSummary(
  workspace: DashboardWorkspaceSummary['workspace'],
  metrics: DashboardWorkspaceMetric[],
): DashboardWorkspaceSummary {
  return {
    workspace,
    from: '2026-10-01',
    to: '2026-11-01',
    generatedAtUtc: '2026-10-31T10:00:00Z',
    cacheTtlSeconds: 300,
    dataFreshness: 'live',
    metrics,
  }
}

describe('dashboardChartBuilders', () => {
  it('builds recognized P&L bars only when revenue, cogs and profit all have data', () => {
    const complete = makeSummary('executive', [
      makeMetric({ key: 'net-revenue', value: 12000, queueKey: 'net-revenue' }),
      makeMetric({ key: 'recognized-cogs', value: 8500, queueKey: 'recognized-cogs' }),
      makeMetric({ key: 'gross-profit', value: 3500, queueKey: 'gross-profit' }),
    ])

    expect(buildRecognizedFinanceBars(complete)).toEqual([
      { key: 'net-revenue', label: 'Виручка', value: 12000, color: 'teal.6', queueKey: 'net-revenue' },
      { key: 'recognized-cogs', label: 'Собівартість', value: 8500, color: 'orange.6', queueKey: 'recognized-cogs' },
      { key: 'gross-profit', label: 'Валовий прибуток', value: 3500, color: 'blue.6', queueKey: 'gross-profit' },
    ])

    const negativeProfit = makeSummary('executive', [
      makeMetric({ key: 'net-revenue', value: 5000 }),
      makeMetric({ key: 'recognized-cogs', value: 7000 }),
      makeMetric({ key: 'gross-profit', value: -2000 }),
    ])
    expect(buildRecognizedFinanceBars(negativeProfit)?.[2]?.color).toBe('red.6')

    const partial = makeSummary('executive', [
      makeMetric({ key: 'net-revenue', value: 12000 }),
      makeMetric({ key: 'recognized-cogs', value: 0, hasData: false }),
      makeMetric({ key: 'gross-profit', value: 0, hasData: false }),
    ])

    expect(buildRecognizedFinanceBars(partial)).toBeNull()
  })

  it('builds period-over-period comparison rows only for metrics with comparison baselines', () => {
    const summary = makeSummary('finance', [
      makeMetric({
        key: 'net-revenue',
        value: 15000,
        comparison: { from: '2026-09-01', to: '2026-10-01', value: 12500, delta: 2500, deltaPercent: 20, unknownReason: '' },
      }),
      makeMetric({
        key: 'recognized-cogs',
        value: 9000,
        comparison: { from: '2026-09-01', to: '2026-10-01', value: null, delta: null, deltaPercent: null, unknownReason: 'missing' },
      }),
    ])

    expect(buildPeriodComparisonRows(summary, ['net-revenue', 'recognized-cogs'])).toEqual([
      { key: 'net-revenue', label: 'Виручка', current: 15000, previous: 12500, deltaPercent: 20, unit: 'EUR' },
    ])
  })

  it('builds cash flow rows and expense-to-income ratio accurately', () => {
    const summary = makeSummary('finance', [
      makeMetric({ key: 'cash-in', value: 10000, queueKey: 'cash-in' }),
      makeMetric({ key: 'cash-out', value: 7500, queueKey: 'cash-out' }),
      makeMetric({ key: 'net-cash-flow', value: 2500, queueKey: 'net-cash-flow' }),
    ])

    const model = buildCashFlowChartRows(summary)
    expect(model.expenseRatioPercent).toBe(75)
    expect(model.hasNegativeNet).toBe(false)
    expect(model.bars.map((bar) => [bar.key, bar.value, bar.color])).toEqual([
      ['cash-in', 10000, 'teal.6'],
      ['cash-out', 7500, 'orange.6'],
      ['net-cash-flow', 2500, 'blue.6'],
    ])
  })

  it('separates receivables portfolio slices without negative current balance', () => {
    const summary = makeSummary('finance', [
      makeMetric({ key: 'receivables-eur', value: 5000, queueKey: 'receivables-eur' }),
      makeMetric({ key: 'overdue-eur', value: 2000, queueKey: 'overdue-eur' }),
      makeMetric({ key: 'debt-unknown-date-eur', value: 500, queueKey: 'debt-unknown-date-eur' }),
      makeMetric({ key: 'debt-unknown-terms-eur', value: 300, queueKey: 'debt-unknown-terms-eur' }),
      makeMetric({ key: 'debt-unknown-fx', value: 2, unit: 'count', queueKey: 'debt-unknown-fx' }),
    ])

    const model = buildReceivablesHealthModel(summary)
    expect(model.totalKnownEur).toBe(5000)
    expect(model.unknownFxCount).toBe(2)
    expect(model.slices).toEqual([
      { key: 'receivables-current', name: 'У межах терміну', value: 2200, color: 'teal.6' },
      { key: 'overdue-eur', name: 'Прострочений борг', value: 2000, color: 'red.6' },
      { key: 'debt-unknown-date-eur', name: 'Без дати оплати', value: 500, color: 'yellow.6' },
      { key: 'debt-unknown-terms-eur', name: 'Невідомий термін', value: 300, color: 'orange.6' },
    ])
  })

  it('maps warehouse operations counts and severity breakdown', () => {
    const summary = makeSummary('warehouse', [
      makeMetric({ key: 'receipts', label: 'Приходи', value: 18, unit: 'count', tone: 'neutral', queueKey: 'receipts' }),
      makeMetric({ key: 'awaiting-placement', label: 'Очікують розміщення', value: 4, unit: 'count', tone: 'warning', queueKey: 'awaiting-placement' }),
      makeMetric({ key: 'negative-stock', label: 'Відʼємні залишки', value: 2, unit: 'count', tone: 'critical', queueKey: 'negative-stock' }),
    ])

    const model = buildOperationsChartRows(summary, 'warehouse')
    expect(model.barRows).toHaveLength(3)
    expect(model.severitySlices.map((slice) => [slice.key, slice.value])).toEqual([
      ['normal', 18],
      ['warning', 4],
      ['critical', 2],
    ])
  })

  it('builds per-currency contract count bars without summing amounts across currencies', () => {
    const buckets: PayablesBucket[] = [
      { currencyCode: 'USD', rowCount: 4, goodsRowCount: 4, serviceRowCount: 0, unknownRowCount: 1, payable: 100, advance: 20, signedBalance: -80 },
      { currencyCode: 'EUR', rowCount: 9, goodsRowCount: 9, serviceRowCount: 0, unknownRowCount: 0, payable: 250, advance: 50, signedBalance: -200 },
    ]

    expect(buildPayablesCurrencyContractBars(buckets)).toEqual([
      { key: 'EUR', label: 'EUR', value: 9, confirmed: 9, unconfirmed: 0, color: 'teal.6' },
      { key: 'USD', label: 'USD', value: 4, confirmed: 3, unconfirmed: 1, color: 'orange.6' },
    ])
  })
})
