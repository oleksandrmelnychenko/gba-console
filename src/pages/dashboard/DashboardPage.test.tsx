import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../shared/i18n/I18nProvider'
import { DashboardPage } from './DashboardPage'

const workspaceSpy = vi.fn()

vi.mock('../../features/role-dashboards/api/dashboardWorkspacesApi', () => ({
  getDashboardWorkspaceCatalog: vi.fn().mockResolvedValue({
    canSwitchWorkspace: false,
    defaultWorkspace: 'finance-director',
    workspaces: [
      {
        group: 'finance',
        isAi: false,
        key: 'finance-director',
        titleKey: 'Фінансовий директор',
      },
    ],
  }),
}))

vi.mock('../../features/role-dashboards/components/RoleDashboardWorkspace', () => ({
  RoleDashboardWorkspace: (props: { period: { from: string; toExclusive: string }; workspaceKey: string }) => {
    workspaceSpy(props)
    return (
      <div data-testid="workspace-period">
        {props.period.from}..{props.period.toExclusive}
      </div>
    )
  },
}))

describe('DashboardPage period controls', () => {
  afterEach(() => {
    workspaceSpy.mockClear()
    vi.useRealTimers()
  })

  it('aligns max date with Kyiv business date past midnight and applies single-day calendar clicks', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 22:30 UTC on Oct 31 is 00:30 Nov 1 in Europe/Kyiv (even when host TZ is west of Kyiv).
    vi.setSystemTime(new Date('2026-10-31T22:30:00Z'))

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <MantineProvider env="test">
          <I18nProvider>
            <DashboardPage />
          </I18nProvider>
        </MantineProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('workspace-period').textContent).toBe('2026-11-01..2026-11-02')
    })

    // Advance time into Nov 2 Kyiv while page remains mounted, then open date range filter and apply Today preset.
    vi.setSystemTime(new Date('2026-11-01T22:30:00Z'))
    const trigger = screen.getByRole('button', { name: /^Період:/ })
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('button', { name: 'Сьогодні' }))
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))

    await waitFor(() => {
      expect(screen.getByTestId('workspace-period').textContent).toBe('2026-11-02..2026-11-03')
    })

    // Open again, click a single calendar day (1), and click Застосувати.
    fireEvent.click(screen.getByRole('button', { name: /^Період:/ }))
    const dayOne = Array.from(document.querySelectorAll<HTMLButtonElement>('.mantine-DatePicker-day:not([disabled])'))
      .find((btn) => btn.textContent?.trim() === '1')!
    fireEvent.click(dayOne)
    fireEvent.click(screen.getByRole('button', { name: 'Застосувати' }))

    await waitFor(() => {
      expect(screen.getByTestId('workspace-period').textContent).toBe('2026-11-01..2026-11-02')
    })
  })
})
