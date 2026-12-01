import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { theme } from '../../../shared/theme/theme'
import { getTotalDashboard } from '../api/totalDashboardApi'
import { TreasuryPulseSection } from './TreasuryPulseSection'

const { canMock } = vi.hoisted(() => ({
  canMock: vi.fn<(key: string) => boolean>(),
}))

vi.mock('../../auth/usePermissions', () => ({
  usePermissions: () => ({ can: canMock, isLoading: false }),
}))

vi.mock('../api/totalDashboardApi', () => ({
  getTotalDashboard: vi.fn(),
}))

vi.mock('../../../shared/ui/charts', () => ({
  AgingBars: ({ data }: { data: unknown }) => <div data-testid="mock-vat-bars">{JSON.stringify(data)}</div>,
  MetricDonutCard: ({ emptyLabel }: { emptyLabel: string }) => <div data-testid="mock-invoices-donut">{emptyLabel}</div>,
}))

describe('TreasuryPulseSection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    canMock.mockReturnValue(true)
    vi.mocked(getTotalDashboard).mockResolvedValue({
      totalSales: {
        vat: { valueByDay: 200, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 4000, increaseByMonth: null, isIncreaseByMonth: null },
        nonVat: { valueByDay: 50, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 1000, increaseByMonth: null, isIncreaseByMonth: null },
      },
      totalIncomes: {
        vat: { valueByDay: 100, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 2500, increaseByMonth: null, isIncreaseByMonth: null },
        nonVat: { valueByDay: 20, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 500, increaseByMonth: null, isIncreaseByMonth: null },
      },
      totalOutcomes: {
        vat: { valueByDay: 80, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 1200, increaseByMonth: null, isIncreaseByMonth: null },
        nonVat: { valueByDay: 10, increaseByDay: null, isIncreaseByDay: null, valueByMonth: 300, increaseByMonth: null, isIncreaseByMonth: null },
      },
      balanceByCurrency: {
        EUR: 1500,
        Total: 1500,
      },
      totalInvoices: {
        qtyInRoad: 3,
        qtyInSupplier: 2,
        totalQty: 5,
      },
    })
  })

  it('does not fetch treasury totals without PaymentAccounts view permission', () => {
    canMock.mockImplementation((key) => key !== PermissionKeys.FinancialAdministration.PaymentAccounts.Page.View)

    render(
      <I18nProvider>
        <MantineProvider theme={theme}>
          <TreasuryPulseSection />
        </MantineProvider>
      </I18nProvider>,
    )

    expect(screen.queryByTestId('treasury-pulse-section')).toBeNull()
    expect(getTotalDashboard).not.toHaveBeenCalled()
  })

  it('renders currency balances, VAT split toggle, and pending invoices chart', async () => {
    render(
      <I18nProvider>
        <MantineProvider theme={theme}>
          <TreasuryPulseSection />
        </MantineProvider>
      </I18nProvider>,
    )

    expect(await screen.findByTestId('mock-vat-bars')).toBeTruthy()
    expect(screen.getByTestId('mock-vat-bars').textContent).toContain('"vat":4000')

    fireEvent.click(screen.getByText('Сьогодні'))
    expect(screen.getByTestId('mock-vat-bars').textContent).toContain('"vat":200')
    expect(screen.getByTestId('mock-invoices-donut')).toBeTruthy()
  })
})
