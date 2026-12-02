import { useCallback } from 'react'
import { useLocation, useNavigate, type Location } from 'react-router-dom'

export type OverlayLocationState = {
  backgroundLocation?: Location
}

export function getBackgroundLocation(location: Pick<Location, 'state'>): Location | undefined {
  const state = location.state as OverlayLocationState | null | undefined

  return state?.backgroundLocation
}

export function buildOverlayNavigationState(
  location: Location,
  extra?: Record<string, unknown>,
): OverlayLocationState & Record<string, unknown> {
  return {
    ...extra,
    backgroundLocation: getBackgroundLocation(location) ?? location,
  }
}

export function getOverlayReturnTarget(
  location: Pick<Location, 'state'>,
  fallbackPath: string,
): { to: string; state: unknown } {
  const backgroundLocation = getBackgroundLocation(location)

  if (backgroundLocation) {
    return {
      to: `${backgroundLocation.pathname}${backgroundLocation.search}${backgroundLocation.hash}`,
      state: backgroundLocation.state,
    }
  }

  return {
    to: fallbackPath,
    state: undefined,
  }
}

export function useCloseOverlay(fallbackPath: string): () => void {
  const location = useLocation()
  const navigate = useNavigate()

  return useCallback(() => {
    const target = getOverlayReturnTarget(location, fallbackPath)
    navigate(target.to, { replace: true, state: target.state })
  }, [fallbackPath, location, navigate])
}
