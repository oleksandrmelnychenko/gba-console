import type { AuthSession } from './types'

export const AUTH_SESSION_CHANGED_EVENT = 'gba-console-auth-session-changed'
export const AUTH_UNAUTHORIZED_EVENT = 'gba-console-auth-unauthorized'

const STORAGE_KEY = 'gba_console_session'
/**
 * Companion record binding every CSRF token minted by same-user token refreshes
 * to the login that started the lineage. Persisted next to the session (never
 * inside it, so the stored AuthSession shape is unchanged) because refreshes
 * performed by another tab must not look like a fresh login in this tab.
 */
const LINEAGE_STORAGE_KEY = 'gba_console_session_lineage'
const MAX_LINEAGE_KEYS = 16

type SessionLineage = {
  readonly id: string
  readonly keys: readonly string[]
}

type SessionIdentity = Pick<AuthSession, 'userNetUid' | 'csrfToken'>

function readSessionRaw(): AuthSession | null {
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
      return null
    }
    const session = parsed as AuthSession
    return session.csrfToken || session.userNetUid || session.user ? session : null
  } catch {
    return null
  }
}

function toSessionIdentityKey(session: SessionIdentity | null | undefined): string | null {
  if (!session?.userNetUid && !session?.csrfToken) {
    return null
  }

  return JSON.stringify([session.userNetUid ?? null, session.csrfToken ?? null])
}

function readLineage(): SessionLineage | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(LINEAGE_STORAGE_KEY)
  } catch {
    return null
  }

  if (!raw) {
    return null
  }

  try {
    const value = JSON.parse(raw) as Partial<SessionLineage> | null
    if (
      !value
      || typeof value.id !== 'string'
      || !Array.isArray(value.keys)
      || !value.keys.every((key) => typeof key === 'string')
    ) {
      return null
    }

    return { id: value.id, keys: value.keys }
  } catch {
    return null
  }
}

function writeLineage(lineage: SessionLineage | null): void {
  try {
    if (!lineage) {
      localStorage.removeItem(LINEAGE_STORAGE_KEY)
      return
    }

    localStorage.setItem(LINEAGE_STORAGE_KEY, JSON.stringify(lineage))
  } catch {
    // Ignore storage quota or privacy-mode restrictions so active session state stays usable in memory.
  }
}

function formatGeneration(session: SessionIdentity | null | undefined, lineageId: string): string {
  return JSON.stringify([session?.userNetUid ?? null, `lineage:${lineageId}`])
}

/**
 * Stable identity of the authenticated session for long-lived consumers (streams).
 *
 * Same-user token refreshes (`saveRefreshedSession`) keep the generation, in this
 * tab and in every other tab, while a fresh login (`saveSession` with a new
 * identity) or logout (`clearSession`) yields a different generation. The lineage
 * id is derived from the identity that started it, so tabs that never observed
 * the lineage record still agree on the generation of the stored session.
 */
export function getSessionGeneration(session: SessionIdentity | null | undefined): string {
  const key = toSessionIdentityKey(session)

  if (!key) {
    return JSON.stringify([null, null])
  }

  const lineage = readLineage()
  if (lineage?.keys.includes(key)) {
    return formatGeneration(session, lineage.id)
  }

  if (toSessionIdentityKey(readSessionRaw()) === key) {
    return formatGeneration(session, key)
  }

  return key
}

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
  const previousStoredKey = toSessionIdentityKey(readSessionRaw())
  const nextKey = toSessionIdentityKey(session)

  if (!nextKey) {
    writeLineage(null)
  } else {
    const lineage = readLineage()
    const isSameStoredIdentity = previousStoredKey === nextKey

    if (!isSameStoredIdentity || (lineage && !lineage.keys.includes(nextKey))) {
      writeLineage({ id: nextKey, keys: [nextKey] })
    }
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota or privacy-mode restrictions so active session state stays usable in memory.
  }
  dispatchSessionChanged()
}

export function saveRefreshedSession(session: AuthSession): void {
  const previousStored = readSessionRaw()
  const previousKey = toSessionIdentityKey(previousStored)
  const nextKey = toSessionIdentityKey(session)

  if (
    previousKey
    && nextKey
    && previousStored?.userNetUid
    && previousStored.userNetUid === session.userNetUid
  ) {
    const lineage = readLineage()
    const base: SessionLineage = lineage?.keys.includes(previousKey)
      ? lineage
      : { id: previousKey, keys: [previousKey] }
    const keys = [...base.keys.filter((key) => key !== nextKey), nextKey]

    writeLineage({ id: base.id, keys: keys.slice(-MAX_LINEAGE_KEYS) })
  } else if (nextKey) {
    writeLineage({ id: nextKey, keys: [nextKey] })
  } else {
    writeLineage(null)
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Ignore storage quota or privacy-mode restrictions so active session state stays usable in memory.
  }
  dispatchSessionChanged()
}

export function clearSession(): void {
  writeLineage(null)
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
