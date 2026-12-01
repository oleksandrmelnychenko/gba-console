import type { RankedBarRow } from '../../../shared/ui/charts'
import { truncateChartLabel } from '../../../shared/ui/charts'
import type {
  CockpitDashboard,
  CockpitTarget,
  HeadDashboard,
  HeadTeamRow,
} from '../types'
import { headChartManagerLabel } from './headChartManagerLabel'

export type TargetPaceChartRow = {
  metric: string
  fact: number
  expected: number
  target: number
}

export type HeadManagerPlanRow = {
  manager: string
  mtd: number
  expected: number
  target: number
}

export type HeadManagerOutcomesRow = {
  manager: string
  done: number
  sold: number
  dismissed: number
}

export function buildTargetPaceChartRows(target: CockpitTarget | null): TargetPaceChartRow[] {
  if (!target) {
    return []
  }

  return [
    {
      metric: 'Накладні (EUR)',
      fact: Math.round(target.shipped.mtd * 100) / 100,
      expected: Math.round(target.shipped.expected_to_date * 100) / 100,
      target: Math.round(target.shipped.target * 100) / 100,
    },
    {
      metric: 'Оплати (EUR)',
      fact: Math.round(target.paid.mtd * 100) / 100,
      expected: Math.round(target.paid.expected_to_date * 100) / 100,
      target: Math.round(target.paid.target * 100) / 100,
    },
  ]
}

const COMPLETED_STATUS_META: Record<string, { label: string; color: string; order: number }> = {
  done: { label: 'Виконано', color: 'teal.6', order: 0 },
  in_progress: { label: 'В роботі', color: 'blue.6', order: 1 },
  open: { label: 'Доступні у вхідних', color: 'orange.6', order: 2 },
  snoozed: { label: 'Відкладено', color: 'yellow.6', order: 3 },
  dismissed: { label: 'Відхилено', color: 'gray.5', order: 4 },
}

export function buildCompletedVsOpenRows(dashboard: CockpitDashboard | null): RankedBarRow[] {
  if (!dashboard?.completed_vs_open.length) {
    return []
  }

  return dashboard.completed_vs_open
    .filter((entry) => entry.count > 0)
    .toSorted(
      (left, right) =>
        (COMPLETED_STATUS_META[left.status]?.order ?? 99) -
        (COMPLETED_STATUS_META[right.status]?.order ?? 99),
    )
    .map((entry) => {
      const meta = COMPLETED_STATUS_META[entry.status]
      return {
        key: entry.status,
        label: meta?.label ?? entry.status,
        value: entry.count,
        color: meta?.color ?? 'blue.6',
      }
    })
}

export function buildHeadManagerPlanRows(
  rows: HeadTeamRow[],
  metric: 'shipped' | 'paid',
  limit = 10,
): HeadManagerPlanRow[] {
  return rows
    .toSorted((left, right) => right.target[metric].mtd - left.target[metric].mtd)
    .slice(0, limit)
    .map((row) => ({
      manager: truncateChartLabel(row.manager_name?.trim() || `#${row.manager_id}`, 16),
      mtd: Math.round(row.target[metric].mtd * 100) / 100,
      expected: Math.round(row.target[metric].expected_to_date * 100) / 100,
      target: Math.round(row.target[metric].target * 100) / 100,
    }))
}

export function buildHeadManagerOutcomesRows(
  rows: HeadTeamRow[],
  limit = 10,
): HeadManagerOutcomesRow[] {
  return rows
    .toSorted(
      (left, right) =>
        right.tasks.done_month +
        right.tasks.sold_month -
        (left.tasks.done_month + left.tasks.sold_month),
    )
    .slice(0, limit)
    .map((row) => ({
      manager: truncateChartLabel(row.manager_name?.trim() || `#${row.manager_id}`, 16),
      done: row.tasks.done_month,
      sold: row.tasks.sold_month,
      dismissed: row.tasks.dismissed_month,
    }))
}

export function buildHeadDebtRankRows(
  dashboard: HeadDashboard | null,
  teamRows: HeadTeamRow[],
  limit = 8,
): RankedBarRow[] {
  if (!dashboard?.teams.length) {
    return []
  }

  const nameById = new Map<number, string>()
  for (const row of teamRows) {
    const trimmed = row.manager_name?.trim()
    if (trimmed) {
      nameById.set(row.manager_id, trimmed)
    }
  }

  return dashboard.teams
    .filter((team) => team.value_at_risk_eur > 0)
    .toSorted((left, right) => right.value_at_risk_eur - left.value_at_risk_eur)
    .slice(0, limit)
    .map((team) => ({
      key: String(team.manager_id),
      label: truncateChartLabel(headChartManagerLabel(team, nameById), 18),
      value: Math.round(team.value_at_risk_eur * 100) / 100,
      color: 'red.6',
    }))
}
