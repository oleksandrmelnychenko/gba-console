import { ApiError, apiUrl, expiresAtFromNow, getApiLanguage, withAuthSessionLock } from './apiClient'
import { clearSession, getSessionGeneration, notifyUnauthorized, readSession, saveRefreshedSession } from '../auth/session'
import type { AuthSession } from '../auth/types'
import { getTimeZoneHeader } from '../date/dateTime'

export interface ApiStreamSession { readonly userNetUid: string; readonly csrfToken?: string }
export interface ApiStreamOptions {
  readonly session: ApiStreamSession
  readonly signal: AbortSignal
  readonly method?: 'GET' | 'POST'
  readonly body?: string
}

type SharedStreamRefresh = {
  controller: AbortController
  promise: Promise<AuthSession>
  settled: boolean
  subscribers: number
}

const REFRESHED_ELSEWHERE_MARGIN_MS = 5_000
const refreshes = new Map<string, SharedStreamRefresh>()
const responseGenerations = new WeakMap<Response, string>()
const generation = (session: Pick<AuthSession, 'userNetUid' | 'csrfToken'> | null) => getSessionGeneration(session)

function createAbortError(message = 'The operation was aborted.'): DOMException {
  return new DOMException(message, 'AbortError')
}

function requireGeneration(expected: string): void {
  if (generation(readSession()) !== expected) throw createAbortError('Authentication changed')
}
function discard(response: Response): void { void response.body?.cancel().catch(() => undefined) }
export function assertApiStreamCurrent(response: Response, signal: AbortSignal): void {
  signal.throwIfAborted()
  const expected = responseGenerations.get(response)
  if (!expected) throw createAbortError('Unknown response context')
  requireGeneration(expected)
}
function unauthorized(expected: string, signal: AbortSignal): never {
  signal.throwIfAborted(); requireGeneration(expected)
  clearSession(); notifyUnauthorized()
  throw new ApiError('Сесію завершено. Увійдіть повторно.', 401, null)
}

function wasRefreshedElsewhere(
  current: AuthSession,
  observedCsrfToken: string | undefined,
  observedExpiresAt: string | undefined,
): boolean {
  if (current.csrfToken && observedCsrfToken && current.csrfToken !== observedCsrfToken) {
    return true
  }
  const expiresAt = current.accessTokenExpiresAt
  if (!expiresAt || expiresAt === observedExpiresAt) {
    return false
  }
  const expiresAtMs = Date.parse(expiresAt)
  return Number.isFinite(expiresAtMs) && expiresAtMs - Date.now() > REFRESHED_ELSEWHERE_MARGIN_MS
}

function raceWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  onLateResolve?: (value: T) => void,
): Promise<T> {
  if (signal.aborted) {
    void promise.then((value) => onLateResolve?.(value), () => undefined)
    return Promise.reject(createAbortError())
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false
    const onAbort = () => {
      if (settled) return
      settled = true
      reject(createAbortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        if (settled) {
          onLateResolve?.(value)
          return
        }
        settled = true
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        if (settled) return
        settled = true
        reject(error)
      },
    )
  })
}

/** Refresh is non-financial conventional API JSON, capped independently before parsing. */
async function refreshPayload(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body) throw new ApiError('Некоректна відповідь сесії.', 401, null)
  const reader = response.body.getReader(), bytes = new Uint8Array(16_384)
  const abort = () => { void reader.cancel().catch(() => undefined) }
  signal.addEventListener('abort', abort, { once: true })
  let count = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const next = await reader.read()
      signal.throwIfAborted()
      if (next.done) break
      if (next.value.byteLength > bytes.length - count) throw new ApiError('Некоректна відповідь сесії.', 401, null)
      bytes.set(next.value, count); count += next.value.byteLength
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, count))) as unknown
  } finally { signal.removeEventListener('abort', abort); void reader.cancel().catch(() => undefined); reader.releaseLock() }
}

type RefreshObservation = {
  readonly csrfToken: string | undefined
  readonly expiresAt: string | undefined
}

async function runSharedRefresh(
  captured: ApiStreamSession,
  key: string,
  language: string,
  timezone: Record<string, string>,
  sharedSignal: AbortSignal,
  observed: RefreshObservation,
): Promise<AuthSession> {
  if (
    typeof window !== 'undefined'
    && (typeof navigator === 'undefined' || typeof navigator.locks?.request !== 'function')
  ) {
    unauthorized(key, sharedSignal)
  }

  // Session state the rejected request was sent with: anything newer in storage
  // (this tab or another one) means the token was already refreshed elsewhere.
  const observedCsrfToken = observed.csrfToken ?? captured.csrfToken
  const observedExpiresAt = observed.expiresAt

  return raceWithSignal(
    withAuthSessionLock(async () => {
      sharedSignal.throwIfAborted()
      requireGeneration(key)

      const current = readSession()
      if (!current) {
        throw createAbortError('Authentication changed')
      }
      if (current.userNetUid === captured.userNetUid && wasRefreshedElsewhere(current, observedCsrfToken, observedExpiresAt)) {
        return current
      }

      const csrfHeader = current.csrfToken ?? captured.csrfToken
      if (!csrfHeader) unauthorized(key, sharedSignal)

      const response = await raceWithSignal(
        fetch(apiUrl('/usermanagement/token/refresh', language), {
          method: 'POST', credentials: 'include', cache: 'no-store', redirect: 'error', signal: sharedSignal,
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfHeader, ...timezone }, body: '{}',
        }),
        sharedSignal,
        discard,
      )
      try { sharedSignal.throwIfAborted(); requireGeneration(key) } catch (error) { discard(response); throw error }
      if (!response.ok) { discard(response); unauthorized(key, sharedSignal) }
      let payload: unknown
      try { payload = await refreshPayload(response, sharedSignal) } catch { sharedSignal.throwIfAborted(); unauthorized(key, sharedSignal) }
      sharedSignal.throwIfAborted(); requireGeneration(key)
      const envelope = payload && typeof payload === 'object' ? payload as Record<string, unknown> : null
      const value = envelope && 'Body' in envelope ? envelope.Body : envelope
      const token = value && typeof value === 'object' ? value as Record<string, unknown> : null
      const owner = token?.UserNetUid ?? token?.userNetUid ?? captured.userNetUid
      const csrf = token?.CsrfToken ?? token?.csrfToken
      if (owner !== captured.userNetUid || typeof csrf !== 'string' || !csrf) unauthorized(key, sharedSignal)
      const expiresIn = token?.AccessTokenExpiresIn ?? token?.accessTokenExpiresIn
      const latestBeforeSave = readSession() ?? current
      const next: AuthSession = {
        ...latestBeforeSave,
        userNetUid: captured.userNetUid,
        csrfToken: csrf,
        accessTokenExpiresAt: expiresAtFromNow(typeof expiresIn === 'number' ? expiresIn : undefined),
      }
      sharedSignal.throwIfAborted(); requireGeneration(key)
      saveRefreshedSession(next)
      return next
    }),
    sharedSignal,
  )
}

function subscribeToSharedRefresh(
  entry: SharedStreamRefresh,
  key: string,
  callerSignal: AbortSignal,
): Promise<AuthSession> {
  if (callerSignal.aborted) {
    return Promise.reject(createAbortError())
  }

  entry.subscribers += 1

  return new Promise<AuthSession>((resolve, reject) => {
    let finished = false
    const release = (abortedByCaller: boolean) => {
      if (finished) return
      finished = true
      callerSignal.removeEventListener('abort', onCallerAbort)
      entry.subscribers = Math.max(0, entry.subscribers - 1)
      if (abortedByCaller && entry.subscribers === 0 && !entry.settled && !entry.controller.signal.aborted) {
        if (refreshes.get(key) === entry) {
          refreshes.delete(key)
        }
        entry.controller.abort()
      }
    }
    const onCallerAbort = () => {
      release(true)
      reject(createAbortError())
    }

    callerSignal.addEventListener('abort', onCallerAbort, { once: true })
    entry.promise.then(
      (value) => {
        release(false)
        if (callerSignal.aborted) {
          reject(createAbortError())
          return
        }
        resolve(value)
      },
      (error: unknown) => {
        release(false)
        if (callerSignal.aborted) {
          reject(createAbortError())
          return
        }
        reject(error)
      },
    )
  })
}

async function refreshSession(
  captured: ApiStreamSession,
  language: string,
  timezone: Record<string, string>,
  signal: AbortSignal,
  observed: RefreshObservation,
): Promise<AuthSession> {
  const key = generation(captured)
  signal.throwIfAborted(); requireGeneration(key)
  let entry = refreshes.get(key)
  if (entry && (entry.settled || entry.controller.signal.aborted)) {
    refreshes.delete(key)
    entry = undefined
  }
  if (!entry) {
    const controller = new AbortController()
    const created: SharedStreamRefresh = {
      controller,
      promise: Promise.resolve(null as never),
      settled: false,
      subscribers: 0,
    }
    created.promise = runSharedRefresh(captured, key, language, timezone, controller.signal, observed).finally(() => {
      created.settled = true
      if (refreshes.get(key) === created) refreshes.delete(key)
    })
    // Prevent unhandled rejection when all subscribers abort and detach before promise settles.
    void created.promise.catch(() => undefined)
    refreshes.set(key, created)
    entry = created
  }
  return subscribeToSharedRefresh(entry, key, signal)
}

/** Opt-in uncached response stream. Existing apiRequest/dedupe/refresh behavior is independent. */
export async function apiRequestStream(path: string, options: ApiStreamOptions): Promise<Response> {
  const captured = { userNetUid: options.session.userNetUid, csrfToken: options.session.csrfToken }
  if (!captured.userNetUid) throw new ApiError('Дочекайтеся завантаження користувача.', 401, null)
  const signal = options.signal, method = options.method ?? 'GET', body = options.body
  const language = getApiLanguage(), timezone = { ...getTimeZoneHeader() }, url = apiUrl(path, language)
  let expected = generation(captured), session: ApiStreamSession = captured
  const headers = new Headers({ Accept: 'application/json', ...timezone })
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  for (let attempt = 0; attempt < 2; attempt++) {
    signal.throwIfAborted(); requireGeneration(expected)
    const currentStored = readSession()
    const isSameOwnerStored = currentStored?.userNetUid === captured.userNetUid
    const activeCsrfToken =
      isSameOwnerStored && currentStored.csrfToken
        ? currentStored.csrfToken
        : session.csrfToken
    const observed: RefreshObservation = {
      csrfToken: activeCsrfToken,
      expiresAt: isSameOwnerStored ? currentStored.accessTokenExpiresAt : undefined,
    }
    const requestHeaders = new Headers(headers)
    if (method === 'POST' && activeCsrfToken) requestHeaders.set('X-CSRF-Token', activeCsrfToken)
    let response: Response
    try {
      response = await fetch(url, { method, body, headers: requestHeaders, credentials: 'include', cache: 'no-store', redirect: 'error', signal })
    } catch (error) {
      signal.throwIfAborted(); requireGeneration(expected)
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new ApiError('Сервер недоступний. Спробуйте ще раз пізніше.', 0, null)
    }
    try { signal.throwIfAborted(); requireGeneration(expected) } catch (error) { discard(response); throw error }
    if (response.status === 401 && attempt === 0) {
      discard(response)
      const refreshed = await refreshSession(session, language, timezone, signal, observed)
      signal.throwIfAborted()
      session = { userNetUid: captured.userNetUid, csrfToken: refreshed.csrfToken }
      expected = generation(session)
      requireGeneration(expected)
      continue
    }
    if (!response.ok) {
      discard(response)
      if (response.status === 401) unauthorized(expected, signal)
      throw new ApiError('Не вдалося завантажити дані звіту.', response.status, null, response.headers)
    }
    responseGenerations.set(response, expected)
    return response
  }
  throw new ApiError('Сесію завершено. Увійдіть повторно.', 401, null)
}
