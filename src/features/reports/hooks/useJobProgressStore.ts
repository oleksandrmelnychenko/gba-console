import { useState } from 'react'
import type { ReportJobProgress } from '../api/reportsApi'
import type { JobProgressStore } from '../utils/reportsStocksHelpers'

export function useJobProgressStore(): JobProgressStore {
  const [store] = useState<JobProgressStore>(() => {
    let current: ReportJobProgress | null = null
    const listeners = new Set<() => void>()
    return {
      get: () => current,
      set: (next) => {
        if (current === next) return
        if (
          current &&
          next &&
          current.state === next.state &&
          current.elapsedSeconds === next.elapsedSeconds &&
          current.queuePosition === next.queuePosition
        ) {
          return
        }
        current = next
        listeners.forEach((listener) => listener())
      },
      subscribe: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    }
  })
  return store
}
