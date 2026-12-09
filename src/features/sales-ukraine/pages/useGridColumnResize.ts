import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTableLayoutKey } from '../../../shared/ui/data-table/tableLayoutOwner'

const MIN_COLUMN_PX = 44

/**
 * Manual column resizing for the hand-rolled CSS-grid sales list (which is not a
 * TanStack DataTable, so it can't use that resize handler). Each column keeps its
 * fluid default until the user drags its header handle, at which point it becomes
 * a fixed px width; the remaining fluid columns keep filling the row. Widths are
 * persisted per storageKey so the layout survives reloads. Double-click a handle
 * to drop the override back to the fluid default.
 */
function formatGridTemplate(defaults: string[], widths: (number | null)[]): string {
  return defaults.map((def, index) => (widths[index] != null ? `${widths[index]}px` : def)).join(' ')
}

export function useGridColumnResize(defaults: string[], tableId: string) {
  const storageKey = useTableLayoutKey(tableId)
  const [widths, setWidths] = useState<(number | null)[]>(() => {
    try {
      const raw = storageKey && localStorage.getItem(storageKey)

      if (raw) {
        const parsed = JSON.parse(raw)

        if (Array.isArray(parsed) && parsed.length === defaults.length) {
          return parsed.map((value) => (typeof value === 'number' && Number.isFinite(value) ? value : null))
        }
      }
    } catch {
      // Ignore malformed / unavailable storage — fall back to fluid defaults.
    }

    return defaults.map(() => null)
  })

  const widthsRef = useRef(widths)
  const defaultsRef = useRef(defaults)

  useEffect(() => {
    widthsRef.current = widths
    defaultsRef.current = defaults
  }, [defaults, widths])

  useEffect(() => {
    try {
      if (storageKey) localStorage.setItem(storageKey, JSON.stringify(widths))
    } catch {
      // Ignore quota / privacy-mode errors — resizing still works in-session.
    }
  }, [storageKey, widths])

  const template = formatGridTemplate(defaults, widths)

  const dragRef = useRef<{ index: number; startX: number; startWidth: number } | null>(null)

  const startResize = useCallback((index: number, event: ReactPointerEvent<HTMLElement>) => {
    event.preventDefault()
    event.stopPropagation()

    const cell = event.currentTarget.parentElement
    const grid = cell?.closest('.sales-grid') as HTMLElement | null
    const startWidth = cell ? cell.getBoundingClientRect().width : 0
    dragRef.current = { index, startWidth, startX: event.clientX }
    let pendingWidths = [...widthsRef.current]
    let dirty = false
    let rafId = 0

    const flushDomTemplate = () => {
      rafId = 0
      if (grid) {
        grid.style.setProperty('--sales-grid-columns', formatGridTemplate(defaultsRef.current, pendingWidths))
      }
    }

    const onMove = (moveEvent: PointerEvent) => {
      const drag = dragRef.current

      if (!drag) {
        return
      }

      const next = Math.max(MIN_COLUMN_PX, Math.round(drag.startWidth + (moveEvent.clientX - drag.startX)))

      if (pendingWidths[drag.index] === next) {
        return
      }

      pendingWidths = [...pendingWidths]
      pendingWidths[drag.index] = next
      dirty = true

      if (grid) {
        if (!rafId) {
          rafId = window.requestAnimationFrame(flushDomTemplate)
        }
      } else {
        setWidths(pendingWidths)
      }
    }

    const finishDrag = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      dragRef.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finishDrag)
      window.removeEventListener('pointercancel', finishDrag)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''

      if (dirty) {
        setWidths(pendingWidths)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finishDrag)
    window.addEventListener('pointercancel', finishDrag)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [])

  const resetColumn = useCallback((index: number) => {
    setWidths((prev) => {
      if (prev[index] == null) {
        return prev
      }

      const copy = [...prev]
      copy[index] = null

      return copy
    })
  }, [])

  return { resetColumn, startResize, template }
}
