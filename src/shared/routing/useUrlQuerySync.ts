import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate, type Location } from 'react-router-dom'
import { getBackgroundLocation } from './overlayNavigation'

export function readInitialUrlSearchParams(
  location: Pick<Location, 'search' | 'state'>,
): URLSearchParams {
  const effectiveLocation = getBackgroundLocation(location) ?? location
  return new URLSearchParams(effectiveLocation.search)
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function readUrlDateParam(
  params: URLSearchParams,
  key: string,
  fallback: string,
): string {
  const value = params.get(key)?.trim()
  return value && ISO_DATE_RE.test(value) ? value : fallback
}

export function readUrlEnumParam<T extends string>(
  params: URLSearchParams,
  key: string,
  validValues: readonly T[],
  fallback: T,
): T {
  const value = params.get(key)
  return value !== null && validValues.includes(value as T) ? (value as T) : fallback
}

export function readUrlBooleanParam(
  params: URLSearchParams,
  key: string,
  fallback = false,
): boolean {
  const value = params.get(key)?.trim().toLowerCase()
  if (value === '1' || value === 'true') return true
  if (value === '0' || value === 'false') return false
  return fallback
}

export function readUrlPositiveIntParam(
  params: URLSearchParams,
  key: string,
  fallback: number,
): number {
  const raw = params.get(key)?.trim()
  if (!raw) return fallback
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function readUrlCsvParam(
  params: URLSearchParams,
  key: string,
): string[] {
  const raw = params.get(key)
  if (!raw) return []
  const seen = new Set<string>()
  for (const part of raw.split(',')) {
    const trimmed = part.trim()
    if (trimmed) {
      seen.add(trimmed)
    }
  }
  return [...seen]
}

export function formatUrlCsvParam(values: readonly string[]): string | null {
  const seen = new Set<string>()
  for (const value of values) {
    const trimmed = value.trim()
    if (trimmed) {
      seen.add(trimmed)
    }
  }
  return seen.size > 0 ? [...seen].join(',') : null
}

export function useUrlQuerySync(
  entries: Record<string, string | null | undefined>,
): void {
  const location = useLocation()
  const navigate = useNavigate()
  const entriesKey = JSON.stringify(entries)
  const serializedEntries = useMemo(
    () => JSON.parse(entriesKey) as Record<string, string | null | undefined>,
    [entriesKey],
  )

  useEffect(() => {
    if (getBackgroundLocation(location)) {
      return
    }

    const current = new URLSearchParams(location.search)
    const next = new URLSearchParams(location.search)

    Object.entries(serializedEntries).forEach(([key, value]) => {
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
    })

    if (next.toString() === current.toString()) {
      return
    }

    const nextSearch = next.toString()
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
        hash: location.hash,
      },
      { replace: true, state: location.state },
    )
  }, [
    location,
    navigate,
    serializedEntries,
  ])
}
