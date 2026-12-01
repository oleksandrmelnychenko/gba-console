import type { CSSProperties } from 'react'
import type { Column } from '@tanstack/react-table'

export type PinnedColumnOffsets = {
  left: ReadonlyMap<string, number>
  right: ReadonlyMap<string, number>
}

// Shared identity for the unpinned case so memoized consumers don't see a fresh
// object on every render.
const UNPINNED_STYLE: CSSProperties = Object.freeze({})

export function createPinnedColumnOffsets<TData>(
  columns: Column<TData, unknown>[],
  columnWidths: ReadonlyMap<string, number>,
): PinnedColumnOffsets {
  const left = new Map<string, number>()
  const right = new Map<string, number>()

  let leftSum = 0
  for (const column of columns) {
    if (column.getIsPinned() === 'left') {
      left.set(column.id, Math.round(leftSum))
      leftSum += columnWidths.get(column.id) ?? column.getSize()
    }
  }

  let rightSum = 0
  for (let index = columns.length - 1; index >= 0; index -= 1) {
    const column = columns[index]
    if (column.getIsPinned() === 'right') {
      right.set(column.id, Math.round(rightSum))
      rightSum += columnWidths.get(column.id) ?? column.getSize()
    }
  }

  return { left, right }
}

export function getPinnedStyle<TData>(
  column: Column<TData, unknown>,
  zIndex: number,
  leftOffset = 0,
  pinnedOffsets?: PinnedColumnOffsets,
): CSSProperties {
  const pinned = column.getIsPinned()

  if (!pinned) {
    return UNPINNED_STYLE
  }

  const rightOffset =
    pinned === 'right'
      ? (pinnedOffsets?.right.get(column.id) ?? Math.round(column.getAfter('right')))
      : 0
  const startLeft =
    pinned === 'left'
      ? (pinnedOffsets?.left.get(column.id) ?? Math.round(column.getStart('left')))
      : 0

  return {
    background: 'var(--data-table-cell-bg, var(--mantine-color-white))',
    // The outermost right-pinned cell also paints its background 16px further
    // right: the scroll area's thin scrollbar gutter is transparent, and the
    // scrolled columns used to peek through it next to the pinned column.
    boxShadow:
      pinned === 'left'
        ? '1px 0 0 var(--mantine-color-gray-2)'
        : rightOffset === 0
          ? '-1px 0 0 var(--mantine-color-gray-2), 16px 0 0 var(--data-table-cell-bg, var(--mantine-color-white))'
          : '-1px 0 0 var(--mantine-color-gray-2)',
    left:
      pinned === 'left'
        ? `${startLeft + leftOffset}px`
        : undefined,
    position: 'sticky',
    right: pinned === 'right' ? `${rightOffset}px` : undefined,
    zIndex,
  }
}
