import { useCallback, useState, useSyncExternalStore } from 'react'

type Listener = () => void

export type TableDraftStore<TValue = string> = {
  clear: () => void
  delete: (key: string) => void
  get: (key: string) => TValue | undefined
  getSnapshot: () => ReadonlyMap<string, TValue>
  has: (key: string) => boolean
  set: (key: string, value: TValue) => void
  size: () => number
  subscribe: (listener: Listener) => () => void
  subscribeCell: (key: string, listener: Listener) => () => void
}

/**
 * Cell-scoped external draft store for editable table inputs.
 * Typing into one cell notifies only subscribers of that cell key (`O(1)`),
 * preventing full-table and parent-page re-renders on every keystroke.
 */
export function createTableDraftStore<TValue = string>(): TableDraftStore<TValue> {
  let map = new Map<string, TValue>()
  const globalListeners = new Set<Listener>()
  const cellListeners = new Map<string, Set<Listener>>()

  function notifyCell(key: string) {
    const listeners = cellListeners.get(key)
    if (listeners) {
      listeners.forEach((listener) => listener())
    }
    globalListeners.forEach((listener) => listener())
  }

  function notifyAll(changedKeys: Iterable<string>) {
    for (const key of changedKeys) {
      const listeners = cellListeners.get(key)
      if (listeners) {
        listeners.forEach((listener) => listener())
      }
    }
    globalListeners.forEach((listener) => listener())
  }

  return {
    clear() {
      if (map.size === 0) {
        return
      }
      const previousKeys = Array.from(map.keys())
      map = new Map()
      notifyAll(previousKeys)
    },
    delete(key: string) {
      if (!map.has(key)) {
        return
      }
      const next = new Map(map)
      next.delete(key)
      map = next
      notifyCell(key)
    },
    get(key: string) {
      return map.get(key)
    },
    getSnapshot() {
      return map
    },
    has(key: string) {
      return map.has(key)
    },
    set(key: string, value: TValue) {
      if (Object.is(map.get(key), value) && map.has(key)) {
        return
      }
      const next = new Map(map)
      next.set(key, value)
      map = next
      notifyCell(key)
    },
    size() {
      return map.size
    },
    subscribe(listener: Listener) {
      globalListeners.add(listener)
      return () => {
        globalListeners.delete(listener)
      }
    },
    subscribeCell(key: string, listener: Listener) {
      let set = cellListeners.get(key)
      if (!set) {
        set = new Set()
        cellListeners.set(key, set)
      }
      set.add(listener)
      return () => {
        const current = cellListeners.get(key)
        if (!current) {
          return
        }
        current.delete(listener)
        if (current.size === 0) {
          cellListeners.delete(key)
        }
      }
    },
  }
}

export function useTableDraftStore<TValue = string>(): TableDraftStore<TValue> {
  const [store] = useState<TableDraftStore<TValue>>(() => createTableDraftStore<TValue>())
  return store
}

export function useTableCellDraft<TValue = string>(
  store: TableDraftStore<TValue>,
  key: string,
  fallback: TValue,
): [TValue, (nextValue: TValue) => void] {
  const subscribe = useCallback(
    (listener: Listener) => store.subscribeCell(key, listener),
    [key, store],
  )
  const getSnapshot = useCallback(() => {
    const draft = store.get(key)
    return draft !== undefined ? draft : fallback
  }, [fallback, key, store])

  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const setValue = useCallback(
    (nextValue: TValue) => {
      store.set(key, nextValue)
    },
    [key, store],
  )

  return [value, setValue]
}
