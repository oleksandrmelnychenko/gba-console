import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { useUrlTabState } from './useUrlTabState'

const VALID_TABS = ['sales', 'orders', 'verification'] as const

function TestTabs() {
  const [tab, setTab] = useUrlTabState({
    validValues: VALID_TABS,
    defaultValue: 'sales',
  })
  const location = useLocation()

  return (
    <div>
      <span data-testid="active-tab">{tab}</span>
      <span data-testid="location-search">{location.search}</span>
      {VALID_TABS.map((value) => (
        <button key={value} type="button" onClick={() => setTab(value)}>
          {value}
        </button>
      ))}
    </div>
  )
}

describe('useUrlTabState', () => {
  it('reads valid tab from URL search params and falls back cleanly on unknown values', () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/warehouse/ukraine?tab=orders']}>
        <TestTabs />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('active-tab').textContent).toBe('orders')
    unmount()

    render(
      <MemoryRouter initialEntries={['/warehouse/ukraine?tab=invalid']}>
        <TestTabs />
      </MemoryRouter>,
    )
    expect(screen.getByTestId('active-tab').textContent).toBe('sales')
  })

  it('updates ?tab in URL while preserving unrelated query parameters', () => {
    render(
      <MemoryRouter initialEntries={['/warehouse/ukraine?foo=bar']}>
        <TestTabs />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'verification' }))
    expect(screen.getByTestId('active-tab').textContent).toBe('verification')
    expect(screen.getByTestId('location-search').textContent).toBe('?foo=bar&tab=verification')
  })

  it('reads backgroundLocation query when an overlay route is rendered on top', () => {
    const backgroundLocation = {
      pathname: '/warehouse/ukraine',
      search: '?tab=orders',
      hash: '',
      state: null,
      key: 'bg',
    }

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/warehouse/ukraine/orders/order-1/placements',
            search: '',
            state: { backgroundLocation },
          },
        ]}
      >
        <TestTabs />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('active-tab').textContent).toBe('orders')
  })

  it('clears specified dependent query parameters when switching tabs', () => {
    const CLEAR_PARAMS = ['subtab'] as const

    function ClearableTabs() {
      const [tab, setTab] = useUrlTabState({
        clearParams: CLEAR_PARAMS,
        defaultValue: 'sales',
        validValues: VALID_TABS,
      })
      const location = useLocation()

      return (
        <div>
          <span data-testid="active-tab">{tab}</span>
          <span data-testid="location-search">{location.search}</span>
          {VALID_TABS.map((value) => (
            <button key={value} type="button" onClick={() => setTab(value)}>
              {value}
            </button>
          ))}
        </div>
      )
    }

    render(
      <MemoryRouter initialEntries={['/warehouse/ukraine?tab=orders&subtab=auto&keep=1']}>
        <ClearableTabs />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'verification' }))
    expect(screen.getByTestId('active-tab').textContent).toBe('verification')
    expect(screen.getByTestId('location-search').textContent).toBe('?tab=verification&keep=1')
  })
})
