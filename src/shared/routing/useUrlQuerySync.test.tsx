import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import {
  formatUrlCsvParam,
  readInitialUrlSearchParams,
  readUrlBooleanParam,
  readUrlCsvParam,
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from './useUrlQuerySync'

function TestQuerySync() {
  const location = useLocation()
  const [initialParams] = useState(() => readInitialUrlSearchParams(location))
  const [q, setQ] = useState(() => initialParams.get('q') || '')
  const [status, setStatus] = useState<string | null>(() => initialParams.get('status') || null)

  useUrlQuerySync({
    q: q.trim() || null,
    status: status || null,
  })

  return (
    <div>
      <span data-testid="state-q">{q}</span>
      <span data-testid="state-status">{status ?? 'all'}</span>
      <span data-testid="location-search">{location.search}</span>
      <button type="button" onClick={() => setQ('bosch')}>
        set-q
      </button>
      <button type="button" onClick={() => setStatus('active')}>
        set-status
      </button>
      <button type="button" onClick={() => { setQ(''); setStatus(null) }}>
        reset
      </button>
    </div>
  )
}

describe('useUrlQuerySync', () => {
  it('reads initial params and syncs non-empty params while preserving unrelated query params', () => {
    render(
      <MemoryRouter initialEntries={['/suppliers?keep=1']}>
        <TestQuerySync />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('location-search').textContent).toBe('?keep=1')

    fireEvent.click(screen.getByRole('button', { name: 'set-q' }))
    expect(screen.getByTestId('location-search').textContent).toBe('?keep=1&q=bosch')

    fireEvent.click(screen.getByRole('button', { name: 'set-status' }))
    expect(screen.getByTestId('location-search').textContent).toBe('?keep=1&q=bosch&status=active')
  })

  it('deletes params when reset back to empty/null', () => {
    render(
      <MemoryRouter initialEntries={['/suppliers?keep=1&q=bosch&status=active']}>
        <TestQuerySync />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('state-q').textContent).toBe('bosch')
    expect(screen.getByTestId('state-status').textContent).toBe('active')

    fireEvent.click(screen.getByRole('button', { name: 'reset' }))
    expect(screen.getByTestId('location-search').textContent).toBe('?keep=1')
  })

  it('does not modify URL while backgroundLocation overlay is active and initializes from backgroundLocation', () => {
    const backgroundLocation = {
      pathname: '/suppliers',
      search: '?q=mann',
      hash: '',
      state: null,
      key: 'bg',
    }

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/suppliers/edit/123',
            search: '',
            state: { backgroundLocation },
          },
        ]}
      >
        <TestQuerySync />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('state-q').textContent).toBe('mann')
    expect(screen.getByTestId('location-search').textContent).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'set-status' }))
    expect(screen.getByTestId('location-search').textContent).toBe('')
  })
})

describe('URL query param helpers', () => {
  it('parses valid ISO dates and falls back otherwise', () => {
    const params = new URLSearchParams('from=2026-03-15&bad=15-03-2026')
    expect(readUrlDateParam(params, 'from', '2026-01-01')).toBe('2026-03-15')
    expect(readUrlDateParam(params, 'bad', '2026-01-01')).toBe('2026-01-01')
    expect(readUrlDateParam(params, 'missing', '2026-01-01')).toBe('2026-01-01')
  })

  it('parses enum values strictly', () => {
    const params = new URLSearchParams('mode=compact&bad=other')
    expect(readUrlEnumParam(params, 'mode', ['full', 'compact'] as const, 'full')).toBe('compact')
    expect(readUrlEnumParam(params, 'bad', ['full', 'compact'] as const, 'full')).toBe('full')
    expect(readUrlEnumParam(params, 'missing', ['full', 'compact'] as const, 'full')).toBe('full')
  })

  it('parses boolean flags', () => {
    const params = new URLSearchParams('a=1&b=true&c=0&d=false&e=yes')
    expect(readUrlBooleanParam(params, 'a')).toBe(true)
    expect(readUrlBooleanParam(params, 'b')).toBe(true)
    expect(readUrlBooleanParam(params, 'c', true)).toBe(false)
    expect(readUrlBooleanParam(params, 'd', true)).toBe(false)
    expect(readUrlBooleanParam(params, 'e', true)).toBe(true)
    expect(readUrlBooleanParam(params, 'missing', false)).toBe(false)
  })

  it('parses positive integers only', () => {
    const params = new URLSearchParams('page=4&zero=0&neg=-2&float=1.5&str=abc')
    expect(readUrlPositiveIntParam(params, 'page', 1)).toBe(4)
    expect(readUrlPositiveIntParam(params, 'zero', 1)).toBe(1)
    expect(readUrlPositiveIntParam(params, 'neg', 1)).toBe(1)
    expect(readUrlPositiveIntParam(params, 'float', 1)).toBe(1)
    expect(readUrlPositiveIntParam(params, 'str', 1)).toBe(1)
    expect(readUrlPositiveIntParam(params, 'missing', 1)).toBe(1)
  })

  it('parses and formats deduplicated trimmed CSV lists', () => {
    const params = new URLSearchParams('orgs= a , b , , a , c ')
    expect(readUrlCsvParam(params, 'orgs')).toEqual(['a', 'b', 'c'])
    expect(readUrlCsvParam(params, 'empty')).toEqual([])
    expect(formatUrlCsvParam([' a ', '', 'a', 'b'])).toBe('a,b')
    expect(formatUrlCsvParam(['', '  '])).toBeNull()
  })
})
