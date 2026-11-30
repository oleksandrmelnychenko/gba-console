import { beforeEach, describe, expect, it } from 'vitest'
import { clearSession, readSession, saveSession } from './session'

const STORAGE_KEY = 'gba_console_session'

describe('auth session storage resilience', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('returns null when no session is stored', () => {
    expect(readSession()).toBeNull()
  })

  it('clears and ignores malformed or non-object JSON payloads in localStorage', () => {
    for (const corrupted of ['{not-json', 'null', '123', '"text"', '[1,2,3]']) {
      localStorage.setItem(STORAGE_KEY, corrupted)
      expect(readSession()).toBeNull()
    }
  })

  it('strips non-object user payloads while preserving valid csrfToken session', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ csrfToken: 'csrf-1', user: 'corrupted-user' }))
    expect(readSession()).toEqual({ csrfToken: 'csrf-1', user: undefined })
  })

  it('round-trips a valid session and clears it cleanly', () => {
    saveSession({ csrfToken: 'csrf-ok', userNetUid: 'uid-1' })
    expect(readSession()).toEqual({ csrfToken: 'csrf-ok', userNetUid: 'uid-1', user: undefined })
    clearSession()
    expect(readSession()).toBeNull()
  })
})
