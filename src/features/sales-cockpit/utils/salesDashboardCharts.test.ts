import { describe, expect, it } from 'vitest'
import type { CockpitDashboard, CockpitTarget, HeadDashboard, HeadTeamRow } from '../types'
import {
  buildCompletedVsOpenRows,
  buildHeadDebtRankRows,
  buildHeadManagerOutcomesRows,
  buildHeadManagerPlanRows,
  buildTargetPaceChartRows,
} from './salesDashboardCharts'

describe('salesDashboardCharts', () => {
  it('builds target pace rows for shipped and paid metrics', () => {
    const target: CockpitTarget = {
      as_of: '2026-10-20',
      source_history_start: '2025-01-01',
      effective_start: '2026-10-01',
      history_complete: true,
      working_days: 22,
      working_days_elapsed: 15,
      shipped: { target: 100000, mtd: 65000, expected_to_date: 68181.82, daily_pace: 4333, gap: -3181, today_needed: 5000, attainment_pct: 65, pace_status: 'behind' },
      paid: { target: 80000, mtd: 60000, expected_to_date: 54545.45, daily_pace: 4000, gap: 5454, today_needed: 2857, attainment_pct: 75, pace_status: 'ahead' },
    }

    expect(buildTargetPaceChartRows(target)).toEqual([
      { metric: 'Накладні (EUR)', fact: 65000, expected: 68181.82, target: 100000 },
      { metric: 'Оплати (EUR)', fact: 60000, expected: 54545.45, target: 80000 },
    ])
  })

  it('orders completed_vs_open bars by workflow progression and skips zeroes', () => {
    const dash = {
      completed_vs_open: [
        { status: 'dismissed', count: 3 },
        { status: 'open', count: 12 },
        { status: 'done', count: 8 },
        { status: 'snoozed', count: 0 },
      ],
    } as CockpitDashboard

    expect(buildCompletedVsOpenRows(dash).map((row) => [row.key, row.value])).toEqual([
      ['done', 8],
      ['open', 12],
      ['dismissed', 3],
    ])
  })

  it('ranks head managers by shipped MTD, outcomes, and overdue debt', () => {
    const metric = (mtd: number, target: number) => ({
      target,
      mtd,
      expected_to_date: target * 0.5,
      attainment_pct: target > 0 ? Math.round((mtd / target) * 100) : 0,
      pace_status: 'on' as const,
    })

    const rows: HeadTeamRow[] = [
      {
        manager_id: 1,
        manager_name: 'Іван Петренко',
        target: { shipped: metric(40000, 50000), paid: metric(30000, 40000) },
        tasks: { active: 5, generated_month: 20, done_month: 10, sold_month: 4, dismissed_month: 2, revenue_month: 12000, close_rate: 0.7, conversion_rate: 0.4 },
      },
      {
        manager_id: 2,
        manager_name: 'Марія Коваль',
        target: { shipped: metric(60000, 70000), paid: metric(50000, 60000) },
        tasks: { active: 3, generated_month: 22, done_month: 16, sold_month: 6, dismissed_month: 1, revenue_month: 21000, close_rate: 0.85, conversion_rate: 0.5 },
      },
    ]

    expect(buildHeadManagerPlanRows(rows, 'shipped').map((row) => row.manager)).toEqual([
      'Марія Коваль',
      'Іван Петренко',
    ])
    expect(buildHeadManagerOutcomesRows(rows)[0]).toEqual({
      manager: 'Марія Коваль',
      done: 16,
      sold: 6,
      dismissed: 1,
    })

    const headDash: HeadDashboard = {
      is_head: true,
      escalated_count: 1,
      total_value_at_risk_eur: 1500,
      teams: [
        { manager_id: 1, open_tasks: 5, critical: 1, value_at_risk_eur: 1500 },
        { manager_id: 2, open_tasks: 3, critical: 0, value_at_risk_eur: 0 },
      ],
    }

    expect(buildHeadDebtRankRows(headDash, rows)).toEqual([
      { key: '1', label: 'Іван Петренко', value: 1500, color: 'red.6' },
    ])
  })
})
