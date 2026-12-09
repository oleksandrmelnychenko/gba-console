import { useLayoutEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { TableLayoutOwnerContext } from '../../../shared/ui/data-table/tableLayoutOwner'
import { OrbSplash } from '../../../shared/ui/orb/Orb'
import { rememberAuthReturnPath } from '../authReturnPath'
import { useAuth } from '../useAuth'

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, session, user } = useAuth()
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

  const owner = [session?.userNetUid, user?.NetUid]
    .map(netUid => netUid?.trim().toLowerCase())
    .find(netUid => netUid && netUid !== '00000000-0000-0000-0000-000000000000') ?? null
  return (
    <TableLayoutOwnerContext.Provider key={owner} value={owner}>
      <Outlet />
    </TableLayoutOwnerContext.Provider>
  )
}
