import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getDashboardWorkspaceSummary } from '../api/dashboardWorkspacesApi'
import type { DashboardWorkspaceSummary } from '../types'
import { formatMetricValue } from '../utils/metricView'
import { useWorkspaceSummary } from './useWorkspaceSummary'

vi.mock('../api/dashboardWorkspacesApi', () => ({
  getDashboardWorkspaceSummary: vi.fn(),
}))

const translate = (key: string) => key

vi.mock('../../../shared/i18n/useI18n', () => ({
  useI18n: () => ({ t: translate }),
}))

const sampleSummary: DashboardWorkspaceSummary = {
  cacheTtlSeconds: 60,
  dataFreshness: 'fresh',
  from: '2026-11-01T00:00:00Z',
  generatedAtUtc: '2026-11-30T12:00:00Z',
  metrics: [{
    coveragePercent: 100,
    hasData: true,
    key: 'open-debts',
    label: 'Відкрита дебіторка',
    timeBasis: 'current',
    tone: 'neutral',
    unit: 'USD',
    value: 1234.56,
  }],
  to: '2026-12-01T00:00:00Z',
  workspace: 'finance',
}

describe('useWorkspaceSummary and multi-currency metric formatting', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('formats USD and PLN metrics with two decimals and preserves currency unit', () => {
    expect(formatMetricValue({
      coveragePercent: 100,
      hasData: true,
      key: 'open-debts',
      label: 'USD KPI',
      timeBasis: 'current',
      tone: 'neutral',
      unit: 'USD',
      value: 1234.5,
    })).toEqual({
      unit: 'USD',
      value: new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(1234.5),
    })

    expect(formatMetricValue({
      coveragePercent: 100,
      hasData: true,
      key: 'open-debts',
      label: 'PLN KPI',
      timeBasis: 'current',
      tone: 'neutral',
      unit: 'PLN',
      value: 98.76,
    })).toEqual({
      unit: 'PLN',
      value: new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(98.76),
    })
  })

  it('retains existing KPI summary when a manual reload fails transiently', async () => {
    vi.mocked(getDashboardWorkspaceSummary)
      .mockResolvedValueOnce(sampleSummary)
      .mockRejectedValueOnce(new Error('Тимчасова помилка мережі'))

    const period = { from: '2026-11-01', toExclusive: '2026-12-01' }
    const { result } = renderHook(() => useWorkspaceSummary('finance', period))

    await waitFor(() => expect(result.current.summary).toEqual(sampleSummary))
    expect(result.current.error).toBeNull()

    act(() => {
      result.current.reload()
    })

    await waitFor(() => expect(result.current.error).toBe('Тимчасова помилка мережі'))
    expect(result.current.summary).toEqual(sampleSummary)
  })
})
