import type { AuthSession } from './types'

export const AUTH_SESSION_CHANGED_EVENT = 'gba-console-auth-session-changed'
export const AUTH_UNAUTHORIZED_EVENT = 'gba-console-auth-unauthorized'

const STORAGE_KEY = 'gba_console_session'

export function readSession(): AuthSession | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }

  if (!raw) {
    return null
  }

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      clearSession()
      return null
    }
    const candidate = parsed as Partial<AuthSession>
    const validUser = candidate.user && typeof candidate.user === 'object' && !Array.isArray(candidate.user)
      ? candidate.user
      : undefined
    const session: AuthSession = {
      ...candidate,
      user: validUser,
    }
    return (typeof session.csrfToken === 'string' && session.csrfToken.length > 0)
      || (typeof session.userNetUid === 'string' && session.userNetUid.length > 0)
      || Boolean(session.user)
      ? session
      : null
  } catch {
    clearSession()
    return null
  }
}

export function saveSession(session: AuthSession): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota or privacy-mode restrictions so active session state stays usable in memory.
  }
  dispatchSessionChanged()
}

export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Ignore storage access errors when clearing stale state.
  }
  dispatchSessionChanged()
}

export function notifyUnauthorized(): void {
  window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT))
}

function dispatchSessionChanged(): void {
  window.dispatchEvent(new CustomEvent(AUTH_SESSION_CHANGED_EVENT))
}
