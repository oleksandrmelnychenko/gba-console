import type {
  DonutBreakdownInput,
  PeriodComparisonRow,
  RankedBarRow,
} from '../../../shared/ui/charts'
import { truncateChartLabel } from '../../../shared/ui/charts'
import type { PayablesBucket } from '../payablesTypes'
import type {
  DashboardWorkspaceKey,
  DashboardWorkspaceMetric,
  DashboardWorkspaceSummary,
} from '../types'
import { isAttentionMetric } from './metricView'

export type CashFlowChartRow = {
  key: string
  label: string
  value: number
  color: string
  queueKey?: string
}

export type CashFlowChartModel = {
  bars: CashFlowChartRow[]
  expenseRatioPercent: number | null
  hasNegativeNet: boolean
}

export type OperationsChartRow = RankedBarRow & {
  queueKey?: string
  unit: string
  tone: DashboardWorkspaceMetric['tone']
}

export type OperationsChartsModel = {
  barRows: OperationsChartRow[]
  severitySlices: DonutBreakdownInput[]
  documentFlowRows: OperationsChartRow[]
}

function metricMap(summary: DashboardWorkspaceSummary | null): Map<string, DashboardWorkspaceMetric> {
  return new Map((summary?.metrics ?? []).map((metric) => [metric.key, metric]))
}

export function buildRecognizedFinanceBars(
  summary: DashboardWorkspaceSummary | null,
): CashFlowChartRow[] | null {
  const byKey = metricMap(summary)
  const revenue = byKey.get('net-revenue')
  const cogs = byKey.get('recognized-cogs')
  const grossProfit = byKey.get('gross-profit')

  if (
    !revenue?.hasData ||
    !cogs?.hasData ||
    !grossProfit?.hasData ||
    !Number.isFinite(revenue.value) ||
    !Number.isFinite(cogs.value) ||
    !Number.isFinite(grossProfit.value)
  ) {
    return null
  }

  return [
    {
      key: 'net-revenue',
      label: 'Виручка',
      value: revenue.value,
      color: 'teal.6',
      queueKey: revenue.queueKey,
    },
    {
      key: 'recognized-cogs',
      label: 'Собівартість',
      value: Math.abs(cogs.value),
      color: 'orange.6',
      queueKey: cogs.queueKey,
    },
    {
      key: 'gross-profit',
      label: 'Валовий прибуток',
      value: grossProfit.value,
      color: grossProfit.value >= 0 ? 'blue.6' : 'red.6',
      queueKey: grossProfit.queueKey,
    },
  ]
}

const SHORT_METRIC_LABEL: Record<string, string> = {
  'net-revenue': 'Виручка',
  'recognized-cogs': 'Собівартість',
  'gross-profit': 'Валовий прибуток',
  'cash-in': 'Надходження',
  'cash-out': 'Витрати',
  'net-cash-flow': 'Чистий потік',
  'income-documents': 'Прибуткові док.',
  'outcome-documents': 'Видаткові док.',
  'reconciliation-differences': 'Розбіжності',
  'invoice-documents': 'Накладні',
  'return-documents': 'Повернення',
}

export function buildPeriodComparisonRows(
  summary: DashboardWorkspaceSummary | null,
  keys: string[] = ['net-revenue', 'recognized-cogs', 'gross-profit'],
): PeriodComparisonRow[] {
  const byKey = metricMap(summary)

  return keys.flatMap((key) => {
    const metric = byKey.get(key)
    const previousValue = metric?.comparison?.value
    if (
      !metric ||
      !metric.hasData ||
      !Number.isFinite(metric.value) ||
      typeof previousValue !== 'number' ||
      !Number.isFinite(previousValue)
    ) {
      return []
    }

    return [
      {
        key: metric.key,
        label: SHORT_METRIC_LABEL[metric.key] ?? truncateChartLabel(metric.label, 18),
        current: metric.value,
        previous: previousValue,
        deltaPercent: metric.comparison?.deltaPercent ?? null,
        unit: metric.unit,
      },
    ]
  })
}

export function buildCashFlowChartRows(
  summary: DashboardWorkspaceSummary | null,
): CashFlowChartModel {
  const byKey = metricMap(summary)
  const cashIn = byKey.get('cash-in')
  const cashOut = byKey.get('cash-out')
  const net = byKey.get('net-cash-flow')

  const bars: CashFlowChartRow[] = []

  if (cashIn?.hasData && Number.isFinite(cashIn.value)) {
    bars.push({
      key: cashIn.key,
      label: SHORT_METRIC_LABEL[cashIn.key] ?? cashIn.label,
      value: cashIn.value,
      color: 'teal.6',
      queueKey: cashIn.queueKey,
    })
  }
  if (cashOut?.hasData && Number.isFinite(cashOut.value)) {
    bars.push({
      key: cashOut.key,
      label: SHORT_METRIC_LABEL[cashOut.key] ?? cashOut.label,
      value: cashOut.value,
      color: 'orange.6',
      queueKey: cashOut.queueKey,
    })
  }
  if (net?.hasData && Number.isFinite(net.value)) {
    bars.push({
      key: net.key,
      label: SHORT_METRIC_LABEL[net.key] ?? net.label,
      value: net.value,
      color: net.value >= 0 ? 'blue.6' : 'red.6',
      queueKey: net.queueKey,
    })
  }

  const expenseRatioPercent =
    cashIn?.hasData &&
    cashOut?.hasData &&
    Number.isFinite(cashIn.value) &&
    Number.isFinite(cashOut.value) &&
    cashIn.value > 0
      ? Math.round((cashOut.value / cashIn.value) * 100)
      : null

  return {
    bars,
    expenseRatioPercent,
    hasNegativeNet: Boolean(net?.hasData && net.value < 0),
  }
}

export type ReceivablesHealthModel = {
  slices: DonutBreakdownInput[]
  bars: OperationsChartRow[]
  totalKnownEur: number | null
  unknownFxCount: number
}

export function buildReceivablesHealthModel(
  summary: DashboardWorkspaceSummary | null,
): ReceivablesHealthModel {
  const byKey = metricMap(summary)
  const totalMetric = byKey.get('receivables-eur')
  const overdueMetric = byKey.get('overdue-eur')
  const unknownDateMetric = byKey.get('debt-unknown-date-eur')
  const unknownTermsMetric = byKey.get('debt-unknown-terms-eur')
  const unknownFxMetric = byKey.get('debt-unknown-fx')

  const overdueVal = overdueMetric?.hasData ? Math.max(0, overdueMetric.value) : 0
  const unknownDateVal = unknownDateMetric?.hasData ? Math.max(0, unknownDateMetric.value) : 0
  const unknownTermsVal = unknownTermsMetric?.hasData ? Math.max(0, unknownTermsMetric.value) : 0

  const canComputeCurrent =
    Boolean(totalMetric?.hasData) &&
    Boolean(overdueMetric?.hasData) &&
    Number.isFinite(totalMetric?.value)

  const currentVal = canComputeCurrent
    ? Math.max(0, (totalMetric?.value ?? 0) - overdueVal - unknownDateVal - unknownTermsVal)
    : 0

  const slices: DonutBreakdownInput[] = []
  if (currentVal > 0) {
    slices.push({
      key: 'receivables-current',
      name: 'У межах терміну',
      value: Math.round(currentVal * 100) / 100,
      color: 'teal.6',
    })
  }
  if (overdueVal > 0) {
    slices.push({
      key: 'overdue-eur',
      name: 'Прострочений борг',
      value: Math.round(overdueVal * 100) / 100,
      color: 'red.6',
    })
  }
  if (unknownDateVal > 0) {
    slices.push({
      key: 'debt-unknown-date-eur',
      name: 'Без дати оплати',
      value: Math.round(unknownDateVal * 100) / 100,
      color: 'yellow.6',
    })
  }
  if (unknownTermsVal > 0) {
    slices.push({
      key: 'debt-unknown-terms-eur',
      name: 'Невідомий термін',
      value: Math.round(unknownTermsVal * 100) / 100,
      color: 'orange.6',
    })
  }

  const barCandidates: Array<{
    metric: DashboardWorkspaceMetric | undefined
    label: string
    color: string
  }> = [
    { metric: totalMetric, label: 'Загальна дебіторка', color: 'blue.6' },
    { metric: overdueMetric, label: 'Прострочено', color: 'red.6' },
    { metric: unknownTermsMetric, label: 'Невідомий термін', color: 'orange.6' },
    { metric: unknownDateMetric, label: 'Невідома дата', color: 'yellow.6' },
  ]

  const bars: OperationsChartRow[] = barCandidates.flatMap((item) => {
    if (!item.metric?.hasData || !Number.isFinite(item.metric.value)) {
      return []
    }
    return [
      {
        key: item.metric.key,
        label: item.label,
        value: item.metric.value,
        color: item.color,
        queueKey: item.metric.queueKey,
        unit: item.metric.unit,
        tone: item.metric.tone,
      },
    ]
  })

  return {
    slices,
    bars,
    totalKnownEur: totalMetric?.hasData ? totalMetric.value : null,
    unknownFxCount: unknownFxMetric?.hasData ? Math.round(unknownFxMetric.value) : 0,
  }
}

export function buildOperationsChartRows(
  summary: DashboardWorkspaceSummary | null,
  workspaceKey: DashboardWorkspaceKey,
): OperationsChartsModel {
  const metrics = summary?.metrics ?? []
  const byKey = metricMap(summary)

  const documentFlowKeys = ['income-documents', 'outcome-documents', 'reconciliation-differences']
  const documentFlowRows: OperationsChartRow[] =
    workspaceKey === 'accounting'
      ? documentFlowKeys.flatMap((key) => {
          const metric = byKey.get(key)
          if (!metric?.hasData || !Number.isFinite(metric.value)) {
            return []
          }
          return [
            {
              key: metric.key,
              label: SHORT_METRIC_LABEL[metric.key] ?? truncateChartLabel(metric.label, 18),
              value: metric.value,
              color:
                key === 'reconciliation-differences'
                  ? metric.value > 0
                    ? 'orange.6'
                    : 'gray.5'
                  : key === 'income-documents'
                    ? 'teal.6'
                    : 'blue.6',
              queueKey: metric.queueKey,
              unit: metric.unit,
              tone: metric.tone,
            },
          ]
        })
      : []

  const excludeCountUnits = new Set(['EUR', '%', 'qty'])
  const barMetrics = metrics.filter((metric) => {
    if (!metric.hasData || !Number.isFinite(metric.value)) {
      return false
    }
    if (workspaceKey === 'accounting' || workspaceKey === 'finance' || workspaceKey === 'executive') {
      return !excludeCountUnits.has(metric.unit)
    }
    if (workspaceKey === 'warehouse') {
      return metric.unit === 'count'
    }
    return metric.unit === 'count'
  })

  const barRows: OperationsChartRow[] = barMetrics.map((metric) => ({
    key: metric.key,
    label: SHORT_METRIC_LABEL[metric.key] ?? truncateChartLabel(metric.label, 20),
    value: metric.value,
    color: toneToChartColor(metric.tone),
    queueKey: metric.queueKey,
    unit: metric.unit,
    tone: metric.tone,
  }))

  let criticalTotal = 0
  let warningTotal = 0
  let normalTotal = 0

  for (const row of barRows) {
    if (row.value <= 0) continue
    if (row.tone === 'critical') {
      criticalTotal += row.value
    } else if (row.tone === 'warning' || isAttentionMetric({ tone: row.tone, key: row.key, value: row.value } as DashboardWorkspaceMetric)) {
      warningTotal += row.value
    } else {
      normalTotal += row.value
    }
  }

  const severitySlices: DonutBreakdownInput[] = []
  if (normalTotal > 0) {
    severitySlices.push({
      key: 'normal',
      name: 'Поточні операції',
      value: normalTotal,
      color: 'teal.6',
    })
  }
  if (warningTotal > 0) {
    severitySlices.push({
      key: 'warning',
      name: 'Потребують уваги',
      value: warningTotal,
      color: 'orange.6',
    })
  }
  if (criticalTotal > 0) {
    severitySlices.push({
      key: 'critical',
      name: 'Критичні відхилення',
      value: criticalTotal,
      color: 'red.6',
    })
  }

  return {
    barRows,
    severitySlices,
    documentFlowRows,
  }
}

export function buildPayablesCurrencyContractBars(buckets: PayablesBucket[]): RankedBarRow[] {
  return buckets
    .map((bucket) => {
      const confirmedCount = Math.max(0, bucket.rowCount - bucket.unknownRowCount)
      return {
        key: bucket.currencyCode,
        label: bucket.currencyCode,
        value: bucket.rowCount,
        confirmed: confirmedCount,
        unconfirmed: bucket.unknownRowCount,
        color: bucket.unknownRowCount > 0 ? 'orange.6' : 'teal.6',
      }
    })
    .toSorted((left, right) => right.value - left.value)
}

function toneToChartColor(tone: DashboardWorkspaceMetric['tone']): string {
  switch (tone) {
    case 'critical':
      return 'red.6'
    case 'warning':
      return 'orange.6'
    case 'positive':
      return 'teal.6'
    default:
      return 'blue.6'
  }
}
