import { describe, expect, it } from 'vitest'
import type { Location } from 'react-router-dom'
import {
  buildOverlayNavigationState,
  getBackgroundLocation,
  getOverlayReturnTarget,
} from './overlayNavigation'

function makeLocation(overrides: Partial<Location>): Location {
  return {
    pathname: '/orders/ukraine/all',
    search: '',
    hash: '',
    state: null,
    key: 'default',
    ...overrides,
  }
}

describe('overlayNavigation helpers', () => {
  it('stores the current location as backgroundLocation when opening an overlay', () => {
    const listLocation = makeLocation({ pathname: '/orders/ukraine/all', search: '?page=2', state: { from: 'menu' } })
    const state = buildOverlayNavigationState(listLocation, { extraKey: 42 })

    expect(state.backgroundLocation).toBe(listLocation)
    expect(state.extraKey).toBe(42)
  })

  it('preserves the original root backgroundLocation when transitioning between nested overlays', () => {
    const listLocation = makeLocation({ pathname: '/orders/ukraine/all', search: '?supplier=Fenix' })
    const detailOverlayLocation = makeLocation({
      pathname: '/orders/ukraine/all/edit/order-1',
      state: { backgroundLocation: listLocation },
    })

    const nextState = buildOverlayNavigationState(detailOverlayLocation)

    expect(nextState.backgroundLocation).toBe(listLocation)
    expect(getBackgroundLocation({ state: nextState })).toBe(listLocation)
  })

  it('returns to the preserved backgroundLocation path, query, hash, and state on close', () => {
    const bgState = { filter: 'active' }
    const listLocation = makeLocation({
      pathname: '/warehouse/ukraine',
      search: '?tab=orders',
      hash: '#grid',
      state: bgState,
    })
    const overlayLocation = makeLocation({
      pathname: '/warehouse/ukraine/orders/order-1/placements',
      state: { backgroundLocation: listLocation },
    })

    expect(getOverlayReturnTarget(overlayLocation, '/warehouse/ukraine')).toEqual({
      to: '/warehouse/ukraine?tab=orders#grid',
      state: bgState,
    })
  })

  it('falls back to fallbackPath when opened directly by deep URL without backgroundLocation', () => {
    const directOverlayLocation = makeLocation({
      pathname: '/orders/ukraine/all/edit/order-1/specifications',
      state: null,
    })

    expect(getOverlayReturnTarget(directOverlayLocation, '/orders/ukraine/all')).toEqual({
      to: '/orders/ukraine/all',
      state: undefined,
    })
  })
})
