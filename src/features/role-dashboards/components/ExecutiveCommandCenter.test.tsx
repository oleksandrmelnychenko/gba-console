import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { theme } from '../../../shared/theme/theme'
import { getSupplyDashboardCharts } from '../../basket-supply-ukraine-order/api/procurementApi'
import { fixtureCostContext } from '../../basket-supply-ukraine-order/procurementCostTestFixtures'
import { getHeadDashboard, getHeadTeam } from '../../sales-cockpit/api/salesCockpitApi'
import { getDashboardWorkspaceSummary } from '../api/dashboardWorkspacesApi'
import type { WorkspaceSummaryState } from '../hooks/useWorkspaceSummary'
import { ExecutiveCommandCenter } from './ExecutiveCommandCenter'

const { canMock } = vi.hoisted(() => ({
  canMock: vi.fn<(key: string) => boolean>(),
}))

vi.mock('../../auth/usePermissions', () => ({
  usePermissions: () => ({ can: canMock, isLoading: false }),
}))

vi.mock('../../sales-cockpit/api/salesCockpitApi', () => ({
  getHeadTeam: vi.fn(),
  getHeadDashboard: vi.fn(),
}))

vi.mock('../../basket-supply-ukraine-order/api/procurementApi', () => ({
  getSupplyDashboardCharts: vi.fn(),
}))

vi.mock('../api/dashboardWorkspacesApi', () => ({
  getDashboardWorkspaceSummary: vi.fn(),
}))

vi.mock('./PayablesSnapshotPanel', () => ({
  PayablesSnapshotPanel: () => <div data-testid="mock-payables-panel" />,
}))

vi.mock('./OperationsWorkspace', () => ({
  OperationsWorkspace: () => <div data-testid="mock-operations-workspace" />,
}))

vi.mock('./WorkspaceQueueModal', () => ({
  WorkspaceQueueModal: () => null,
}))

vi.mock('./TreasuryPulseSection', () => ({
  TreasuryPulseSection: () => null,
}))

vi.mock('../../../shared/ui/charts', () => ({
  AgingBars: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-aging-bars">{emptyLabel}</div>,
  ChartEmpty: ({ label }: { label: string }) => <div>{label}</div>,
  HorizontalRankBars: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-rank-bars">{emptyLabel}</div>,
  MarginWaterfall: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-waterfall">{emptyLabel}</div>,
  MetricDonutCard: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-donut">{emptyLabel}</div>,
  PeriodComparisonBars: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-comparison">{emptyLabel}</div>,
  UrgencyDonut: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-urgency-donut">{emptyLabel}</div>,
  truncateChartLabel: (label: string) => label,
}))

const summaryState: WorkspaceSummaryState = {
  error: null,
  isRefreshing: false,
  reload: vi.fn(),
  summary: {
    workspace: 'executive',
    from: '2026-10-01',
    to: '2026-11-01',
    generatedAtUtc: new Date().toISOString(),
    cacheTtlSeconds: 300,
    dataFreshness: 'live',
    metrics: [
      { key: 'cash-in', label: 'Надходження', value: 12000, hasData: true, coveragePercent: null, tone: 'neutral', unit: 'EUR', timeBasis: 'period' },
      { key: 'cash-out', label: 'Витрати', value: 8000, hasData: true, coveragePercent: null, tone: 'neutral', unit: 'EUR', timeBasis: 'period' },
      { key: 'net-cash-flow', label: 'Чистий потік', value: 4000, hasData: true, coveragePercent: null, tone: 'neutral', unit: 'EUR', timeBasis: 'period' },
    ],
  },
}

describe('ExecutiveCommandCenter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    canMock.mockReturnValue(true)
    vi.mocked(getHeadTeam).mockResolvedValue({
      is_head: true,
      as_of: '2026-10-31',
      expected_manager_count: 1,
      returned_manager_count: 1,
      team: [],
      totals: {
        shipped_target: 50000,
        shipped_mtd: 42000,
        paid_target: 40000,
        paid_mtd: 35000,
        generated_month: 10,
        done_month: 8,
        sold_month: 3,
        dismissed_month: 1,
        revenue_month: 9000,
        close_rate: 0.8,
        conversion_rate: 0.3,
      },
    })
    vi.mocked(getHeadDashboard).mockResolvedValue({
      is_head: true,
      as_of: '2026-10-31',
      escalated_count: 2,
      total_value_at_risk_eur: 1400,
      teams: [],
    })
    vi.mocked(getSupplyDashboardCharts).mockResolvedValue({
      ...fixtureCostContext('2026-07-25'),
      as_of_date: '2026-07-25',
      source_history_start: '2025-01-01',
      effective_start: '2025-07-25',
      effective_history_days: 365,
      history_complete: true,
      history_not_applicable: [],
      model_version: 'test',
      producer_id: null,
      top_n: 10,
      urgency_mix: [{ urgency: 'critical', count: 4 }, { urgency: 'normal', count: 10 }],
      days_of_cover_hist: [{ bucket: '0–7', count: 4 }],
      top_items: [],
      demand_series: [],
    })
    vi.mocked(getDashboardWorkspaceSummary).mockResolvedValue({
      workspace: 'warehouse',
      from: '2026-10-01',
      to: '2026-11-01',
      generatedAtUtc: new Date().toISOString(),
      cacheTtlSeconds: 60,
      dataFreshness: 'live',
      metrics: [
        { key: 'receipts', label: 'Приходи', value: 12, hasData: true, coveragePercent: 100, tone: 'neutral', unit: 'count', timeBasis: 'period' },
      ],
    })
  })

  it('does not fetch sales or procurement data when permissions are missing', async () => {
    canMock.mockImplementation((key) =>
      key !== PermissionKeys.SystemPages.SalesHeadDashboard.View &&
      key !== PermissionKeys.SystemPages.SupplyDashboard.View,
    )

    render(
      <MemoryRouter>
        <I18nProvider>
          <MantineProvider theme={theme}>
            <ExecutiveCommandCenter
              availableWorkspaces={['executive', 'warehouse']}
              period={{ from: '2026-10-01', toExclusive: '2026-11-01' }}
              summaryState={summaryState}
            />
          </MantineProvider>
        </I18nProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(getDashboardWorkspaceSummary).toHaveBeenCalledWith('warehouse', expect.any(Object), expect.any(AbortSignal)))
    expect(getHeadTeam).not.toHaveBeenCalled()
    expect(getHeadDashboard).not.toHaveBeenCalled()
    expect(getSupplyDashboardCharts).not.toHaveBeenCalled()
    expect(screen.queryByTestId('ceo-pulse-sales')).toBeNull()
    expect(screen.queryByTestId('ceo-pulse-procurement')).toBeNull()
    expect(screen.getByTestId('ceo-pulse-warehouse')).toBeTruthy()
  })

  it('keeps other CEO module panels operational when one module fails and allows workspace navigation', async () => {
    vi.mocked(getSupplyDashboardCharts).mockRejectedValue(new Error('Service unavailable'))
    const onSelectWorkspace = vi.fn()

    render(
      <MemoryRouter>
        <I18nProvider>
          <MantineProvider theme={theme}>
            <ExecutiveCommandCenter
              availableWorkspaces={['executive', 'sales-head', 'buyer-head', 'warehouse', 'logistics']}
              period={{ from: '2026-10-01', toExclusive: '2026-11-01' }}
              summaryState={summaryState}
              onSelectWorkspace={onSelectWorkspace}
            />
          </MantineProvider>
        </I18nProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Не вдалося завантажити аналітику закупівель')).toBeTruthy()
    expect(screen.getByTestId('ceo-pulse-sales')).toBeTruthy()
    expect(screen.getByTestId('ceo-pulse-warehouse')).toBeTruthy()

    const warehouseCard = screen.getByTestId('ceo-pulse-warehouse')
    fireEvent.click(warehouseCard.querySelector('button')!)
    expect(onSelectWorkspace).toHaveBeenCalledWith('warehouse')
  })
})
