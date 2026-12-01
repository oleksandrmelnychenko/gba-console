import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react'
import { notifications } from '@mantine/notifications'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  getEffectivePermissionKeys,
  hasPermission as checkPermission,
  type RuntimePermissionKeys,
} from '../../shared/auth/permissions'
import { AUTH_PERMISSIONS_CHANGED_EVENT } from '../../shared/auth/permissionEvents'
import {
  AUTH_SESSION_CHANGED_EVENT,
  AUTH_UNAUTHORIZED_EVENT,
  clearSession,
  readSession,
  saveSession,
} from '../../shared/auth/session'
import { startSessionRefreshScheduler } from '../../shared/api/sessionRefreshScheduler'
import { getCurrentUserProfile, getServerSession, signIn, signOut } from './api/authApi'
import { getMyPermissions } from './api/permissionsApi'
import {
  clearAuthReturnPath,
  consumeAuthReturnPath,
  rememberAuthReturnPath,
} from './authReturnPath'
import { AuthContext } from './AuthContext'
import type { AuthContextValue, AuthSession } from './types'

type RefreshPermissionsOptions = {
  blocking?: boolean
  clearOnError?: boolean
}

export function AuthProvider({ children }: PropsWithChildren) {
  const navigate = useNavigate()
  const location = useLocation()
  const [session, setSession] = useState<AuthSession | null>(() => readSession())
  const [isLoading, setLoading] = useState(true)
  const [runtimePermissionKeys, setRuntimePermissionKeys] = useState<RuntimePermissionKeys>(null)
  const [isPermissionsLoading, setPermissionsLoading] = useState(false)
  const permissionRequestRef = useRef(0)
  const isEnrichingRef = useRef(false)
  const locationRef = useRef(location)

  const syncSession = useCallback(() => {
    if (isEnrichingRef.current) {
      return
    }
    setSession(readSession())
  }, [])

  const refreshPermissions = useCallback(async ({
    blocking = false,
    clearOnError = false,
  }: RefreshPermissionsOptions = {}) => {
    const requestId = permissionRequestRef.current + 1
    permissionRequestRef.current = requestId

    if (blocking) {
      setPermissionsLoading(true)
    }

    try {
      const myPermissions = await getMyPermissions()

      if (permissionRequestRef.current === requestId) {
        setRuntimePermissionKeys((current) =>
          arePermissionListsEqual(current, myPermissions.permissionKeys)
            ? current
            : myPermissions.permissionKeys,
        )
      }
    } catch {
      if (clearOnError && permissionRequestRef.current === requestId) {
        setRuntimePermissionKeys(null)
      }
    } finally {
      if (permissionRequestRef.current === requestId) {
        setPermissionsLoading(false)
      }
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      await signOut()
    } catch (error) {
      notifications.show({
        color: 'red',
        message: error instanceof Error
          ? error.message
          : 'Не вдалося вийти. Спробуйте ще раз.',
      })
      return
    }

    clearAuthReturnPath()
    // signOut clears storage while holding the refresh/logout lock; repeat locally so the
    // provider also remains correct if the transport implementation is replaced or mocked.
    clearSession()
    permissionRequestRef.current += 1
    setSession(null)
    setRuntimePermissionKeys(null)
    setPermissionsLoading(false)
    navigate('/login', { replace: true })
  }, [navigate])
  const logoutAfterUnauthorized = useCallback(() => {
    rememberAuthReturnPath(location)

    clearSession()
    permissionRequestRef.current += 1
    setSession(null)
    setRuntimePermissionKeys(null)
    setPermissionsLoading(false)
    navigate('/login', { replace: true })
  }, [location, navigate])
  const syncSessionRef = useRef(syncSession)
  const logoutRef = useRef(logout)
  const unauthorizedLogoutRef = useRef(logoutAfterUnauthorized)

  useEffect(() => {
    locationRef.current = location
    syncSessionRef.current = syncSession
    logoutRef.current = logout
    unauthorizedLogoutRef.current = logoutAfterUnauthorized
  }, [location, logout, logoutAfterUnauthorized, syncSession])

  const enrichSession = useCallback(async (baseSession: AuthSession): Promise<AuthSession> => {
    isEnrichingRef.current = true

    try {
      saveSession(baseSession)

      const [user] = await Promise.all([
        getCurrentUserProfile(baseSession),
        refreshPermissions({ blocking: true, clearOnError: true }),
      ])
      const latestStored = readSession()
      const latestExpiry = latestStored?.accessTokenExpiresAt ?? baseSession.accessTokenExpiresAt
      // A token refresh may have rotated CSRF while the profile was loading; keep
      // the newest token for the same owner instead of reverting to the login one.
      const latestCsrfToken =
        latestStored?.csrfToken
        && (!baseSession.userNetUid || latestStored.userNetUid === baseSession.userNetUid)
          ? latestStored.csrfToken
          : baseSession.csrfToken
      const nextSession = user
        ? {
            ...baseSession,
            accessTokenExpiresAt: latestExpiry,
            csrfToken: latestCsrfToken,
            user,
            userNetUid: baseSession.userNetUid || user.NetUid,
          }
        : { ...baseSession, accessTokenExpiresAt: latestExpiry, csrfToken: latestCsrfToken }

      isEnrichingRef.current = false
      saveSession(nextSession)
      setSession(nextSession)

      return nextSession
    } catch (error) {
      isEnrichingRef.current = false
      throw error
    }
  }, [refreshPermissions])

  useEffect(() => startSessionRefreshScheduler(), [])

  useEffect(() => {
    const handleSessionChanged = () => syncSessionRef.current()
    const handleUnauthorized = () => unauthorizedLogoutRef.current()

    window.addEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChanged)
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized)

    return () => {
      window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, handleSessionChanged)
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized)
    }
  }, [])

  useEffect(() => {
    const refreshCurrentPermissions = () => {
      if (readSession()?.csrfToken) {
        void refreshPermissions()
      }
    }

    window.addEventListener(
      AUTH_PERMISSIONS_CHANGED_EVENT,
      refreshCurrentPermissions,
    )
    window.addEventListener('focus', refreshCurrentPermissions)

    return () => {
      window.removeEventListener(
        AUTH_PERMISSIONS_CHANGED_EVENT,
        refreshCurrentPermissions,
      )
      window.removeEventListener('focus', refreshCurrentPermissions)
    }
  }, [refreshPermissions])

  useEffect(() => {
    let cancelled = false

    async function restoreServerSession() {
      setLoading(true)

      try {
        const serverSession = await getServerSession()

        if (cancelled) {
          return
        }

        if (serverSession) {
          await enrichSession(serverSession)
        } else {
          rememberAuthReturnPath(locationRef.current)
          clearSession()
          permissionRequestRef.current += 1
          setSession(null)
          setRuntimePermissionKeys(null)
          setPermissionsLoading(false)
        }
      } catch {
        if (!cancelled) {
          rememberAuthReturnPath(locationRef.current)
          clearSession()
          permissionRequestRef.current += 1
          setSession(null)
          setRuntimePermissionKeys(null)
          setPermissionsLoading(false)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void restoreServerSession()

    return () => {
      cancelled = true
    }
  }, [enrichSession])

  const permissions = useMemo(
    () => getEffectivePermissionKeys(runtimePermissionKeys),
    [runtimePermissionKeys],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user || null,
      isAuthenticated: Boolean(session?.csrfToken),
      isLoading,
      isPermissionsLoading,
      permissions,
      hasPermission: (permissionKey) => checkPermission(
        permissionKey,
        runtimePermissionKeys,
      ),
      login: async (username, password) => {
        setLoading(true)

        try {
          const nextSession = await enrichSession(await signIn(username, password))
          setSession(nextSession)
          navigate(consumeAuthReturnPath(), { replace: true })
        } catch (error) {
          clearSession()
          permissionRequestRef.current += 1
          setSession(null)
          setRuntimePermissionKeys(null)
          setPermissionsLoading(false)
          throw error
        } finally {
          setLoading(false)
        }
      },
      logout,
    }),
    [enrichSession, isLoading, isPermissionsLoading, logout, navigate, permissions, runtimePermissionKeys, session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

function arePermissionListsEqual(left: RuntimePermissionKeys, right: RuntimePermissionKeys): boolean {
  if (left === right) return true
  if (!left || !right || left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false
  }
  return true
}
