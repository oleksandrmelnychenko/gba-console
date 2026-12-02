import { useCallback, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getBackgroundLocation } from './overlayNavigation'

export type UseUrlTabStateOptions<T extends string> = {
  clearParams?: readonly string[]
  defaultValue: T
  param?: string
  validValues: readonly T[]
}

export function useUrlTabState<T extends string>({
  clearParams,
  param = 'tab',
  validValues,
  defaultValue,
}: UseUrlTabStateOptions<T>): [T, (next: T) => void] {
  const location = useLocation()
  const navigate = useNavigate()
  const effectiveLocation = getBackgroundLocation(location) ?? location

  const activeTab = useMemo(() => {
    const candidate = new URLSearchParams(effectiveLocation.search).get(param)

    if (candidate && validValues.includes(candidate as T)) {
      return candidate as T
    }

    return defaultValue
  }, [defaultValue, effectiveLocation.search, param, validValues])

  const setActiveTab = useCallback(
    (next: T) => {
      if (!validValues.includes(next)) {
        return
      }

      const params = new URLSearchParams(location.search)

      if (params.get(param) === next) {
        return
      }

      params.set(param, next)
      clearParams?.forEach((key) => {
        params.delete(key)
      })
      const nextSearch = params.toString()

      navigate(
        {
          pathname: location.pathname,
          search: nextSearch ? `?${nextSearch}` : '',
          hash: location.hash,
        },
        { replace: true, state: location.state },
      )
    },
    [clearParams, location.hash, location.pathname, location.search, location.state, navigate, param, validValues],
  )

  return [activeTab, setActiveTab]
}
