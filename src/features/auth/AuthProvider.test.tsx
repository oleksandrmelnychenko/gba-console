import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../shared/auth/permissionKeys'
import { AuthProvider } from './AuthProvider'
import { ProtectedRoute } from './components/ProtectedRoute'
import { useAuth } from './useAuth'

const mocks = vi.hoisted(() => ({
  getCurrentUserProfile: vi.fn(),
  getMyPermissions: vi.fn(),
  getServerSession: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  notificationsShow: vi.fn(),
}))

vi.mock('@mantine/notifications', () => ({
  notifications: { show: mocks.notificationsShow },
}))

vi.mock('./api/authApi', () => ({
  getCurrentUserProfile: mocks.getCurrentUserProfile,
  getServerSession: mocks.getServerSession,
  signIn: mocks.signIn,
  signOut: mocks.signOut,
}))

vi.mock('./api/permissionsApi', () => ({
  getMyPermissions: mocks.getMyPermissions,
}))

function AuthStateProbe() {
  const { hasPermission, isPermissionsLoading } = useAuth()

  return (
    <>
      <span data-testid="permissions-loading">{String(isPermissionsLoading)}</span>
      <span data-testid="has-sales-view">{String(hasPermission(PermissionKeys.SalesUkraine.Sale.View))}</span>
    </>
  )
}

function AuthLifecycleProbe() {
  const { isAuthenticated, logout } = useAuth()
  const location = useLocation()

  return (
    <>
      <span data-testid="authenticated">{String(isAuthenticated)}</span>
      <span data-testid="location">{location.pathname}</span>
      <button type="button" onClick={() => void logout()}>logout</button>
    </>
  )
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })

  return { promise, resolve }
}

describe('AuthProvider permission refresh', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    mocks.getCurrentUserProfile.mockReset().mockResolvedValue(null)
    mocks.getMyPermissions.mockReset()
    mocks.getServerSession.mockReset().mockResolvedValue({ csrfToken: 'csrf-token' })
    mocks.signIn.mockReset()
    mocks.signOut.mockReset().mockResolvedValue(undefined)
    mocks.notificationsShow.mockReset()
  })

  it('keeps background permission refresh non-blocking after window regains focus', async () => {
    const refreshedPermissions = deferred<{ catalogVersion: null; permissionKeys: string[] }>()
    mocks.getMyPermissions.mockResolvedValue({
      catalogVersion: null,
      permissionKeys: [PermissionKeys.SalesUkraine.Sale.View],
    })

    render(
      <MemoryRouter>
        <AuthProvider>
          <AuthStateProbe />
        </AuthProvider>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('permissions-loading').textContent).toBe('false')
      expect(screen.getByTestId('has-sales-view').textContent).toBe('true')
    })

    mocks.getMyPermissions.mockClear()
    mocks.getMyPermissions.mockImplementation(() => refreshedPermissions.promise)
    act(() => window.dispatchEvent(new Event('focus')))

    await waitFor(() => expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('permissions-loading').textContent).toBe('false')
    expect(screen.getByTestId('has-sales-view').textContent).toBe('true')

    await act(async () => {
      refreshedPermissions.resolve({ catalogVersion: null, permissionKeys: [] })
      await refreshedPermissions.promise
    })

    await waitFor(() => expect(screen.getByTestId('has-sales-view').textContent).toBe('false'))
  })

  it('keeps the session when explicit logout is not confirmed by the server', async () => {
    mocks.getMyPermissions.mockResolvedValue({ catalogVersion: null, permissionKeys: [] })
    mocks.signOut.mockRejectedValueOnce(new Error('Сервер авторизації недоступний'))

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <AuthLifecycleProbe />
        </AuthProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByTestId('authenticated').textContent).toBe('true'))
    fireEvent.click(screen.getByRole('button', { name: 'logout' }))

    await waitFor(() => expect(mocks.notificationsShow).toHaveBeenCalledOnce())
    expect(screen.getByTestId('authenticated').textContent).toBe('true')
    expect(screen.getByTestId('location').textContent).toBe('/dashboard')
    expect(localStorage.getItem('gba_console_session')).not.toBeNull()
  })

  it('does not clear or redirect until explicit logout is confirmed', async () => {
    const pendingLogout = deferred<void>()
    mocks.getMyPermissions.mockResolvedValue({ catalogVersion: null, permissionKeys: [] })
    mocks.signOut.mockReturnValueOnce(pendingLogout.promise)

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <AuthLifecycleProbe />
        </AuthProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByTestId('authenticated').textContent).toBe('true'))
    fireEvent.click(screen.getByRole('button', { name: 'logout' }))
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledOnce())

    expect(screen.getByTestId('authenticated').textContent).toBe('true')
    expect(screen.getByTestId('location').textContent).toBe('/dashboard')

    await act(async () => {
      pendingLogout.resolve(undefined)
      await pendingLogout.promise
    })

    await waitFor(() => {
      expect(screen.getByTestId('authenticated').textContent).toBe('false')
      expect(screen.getByTestId('location').textContent).toBe('/login')
    })
    expect(localStorage.getItem('gba_console_session')).toBeNull()
  })

  it('rolls back session when /profiles/me fails during login and preserves return path for retry', async () => {
    mocks.getServerSession.mockResolvedValueOnce(null)
    mocks.getMyPermissions.mockResolvedValue({ catalogVersion: null, permissionKeys: [] })
    mocks.signIn.mockResolvedValue({ csrfToken: 'csrf-login', userNetUid: 'user-1' })
    mocks.getCurrentUserProfile
      .mockRejectedValueOnce(new Error('Сервер тимчасово недоступний'))
      .mockResolvedValueOnce({ NetUid: 'user-1', FullName: 'Тест Користувач' })

    sessionStorage.setItem('gba:auth:return-path', '/clients?page=2')

    function LoginFlowProbe() {
      const { isAuthenticated, isLoading, login, user } = useAuth()
      const loc = useLocation()
      const [err, setErr] = useState('')

      return (
        <>
          <span data-testid="auth">{String(isAuthenticated)}</span>
          <span data-testid="loading">{String(isLoading)}</span>
          <span data-testid="user">{user?.FullName ?? 'none'}</span>
          <span data-testid="path">{`${loc.pathname}${loc.search}`}</span>
          <span data-testid="error">{err}</span>
          <button
            type="button"
            onClick={() => {
              void login('u', 'p').catch((e: unknown) => {
                setErr(e instanceof Error ? e.message : 'failed')
              })
            }}
          >
            sign-in
          </button>
        </>
      )
    }

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <LoginFlowProbe />
        </AuthProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'))

    fireEvent.click(screen.getByRole('button', { name: 'sign-in' }))
    await waitFor(() => expect(screen.getByTestId('error').textContent).toBe('Сервер тимчасово недоступний'))

    expect(screen.getByTestId('auth').textContent).toBe('false')
    expect(screen.getByTestId('path').textContent).toBe('/login')
    expect(localStorage.getItem('gba_console_session')).toBeNull()
    expect(sessionStorage.getItem('gba:auth:return-path')).toBe('/clients?page=2')

    fireEvent.click(screen.getByRole('button', { name: 'sign-in' }))
    await waitFor(() => {
      expect(screen.getByTestId('auth').textContent).toBe('true')
      expect(screen.getByTestId('user').textContent).toBe('Тест Користувач')
      expect(screen.getByTestId('path').textContent).toBe('/clients?page=2')
    })
  })

  it('remembers deep-link return path when ProtectedRoute redirects after non-401 session failure', async () => {
    mocks.getServerSession.mockResolvedValueOnce(null)
    mocks.getMyPermissions.mockResolvedValue({ catalogVersion: null, permissionKeys: [] })
    mocks.signIn.mockResolvedValue({ csrfToken: 'csrf-ok', userNetUid: 'user-2' })
    mocks.getCurrentUserProfile.mockResolvedValue({ NetUid: 'user-2', FullName: 'Оператор' })

    function LoginAction() {
      const { login } = useAuth()
      return <button type="button" onClick={() => void login('op', 'pw')}>do-login</button>
    }

    function DeepTarget() {
      const loc = useLocation()
      return <div data-testid="deep-target">{`${loc.pathname}${loc.search}`}</div>
    }

    render(
      <MemoryRouter initialEntries={['/sales/ukraine/all?search=123']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginAction />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/sales/ukraine/all" element={<DeepTarget />} />
            </Route>
          </Routes>
        </AuthProvider>
      </MemoryRouter>,
    )

    const loginBtn = await screen.findByRole('button', { name: 'do-login' })
    expect(sessionStorage.getItem('gba:auth:return-path')).toBe('/sales/ukraine/all?search=123')

    fireEvent.click(loginBtn)
    await waitFor(() => {
      expect(screen.getByTestId('deep-target').textContent).toBe('/sales/ukraine/all?search=123')
    })
  })
})
