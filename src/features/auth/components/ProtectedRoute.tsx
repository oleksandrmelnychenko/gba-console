import { useLayoutEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { OrbSplash } from '../../../shared/ui/orb/Orb'
import { rememberAuthReturnPath } from '../authReturnPath'
import { useAuth } from '../useAuth'

export function ProtectedRoute() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  useLayoutEffect(() => {
    if (!isLoading && !isAuthenticated) {
      rememberAuthReturnPath(location)
    }
  }, [isAuthenticated, isLoading, location])

  if (isLoading) {
    return <OrbSplash className="app-orb-splash--viewport" label="Завантаження" />
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    )
  }

  return <Outlet />
}
