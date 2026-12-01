import { memo, useState, type CSSProperties } from 'react'
import {
  ActionIcon,
  Group,
  Menu,
  Table,
  UnstyledButton,
} from '@mantine/core'
import { ArrowUpNarrowWide, ChevronDown, ChevronUp, EllipsisVertical, EyeOff, Pin, PinOff } from 'lucide-react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { flexRender, type Column, type Header } from '@tanstack/react-table'
import type { DataTableColumnMeta, DataTableLabels } from './types'

type PinnedSide = false | 'left' | 'right'

type DataTableHeaderCellProps<TData> = {
  canHideColumns: boolean
  columnWidth: number
  header: Header<TData, unknown>
  isColumnDragActive: boolean
  isFillColumn: boolean
  isResizing: boolean
  labels: Required<DataTableLabels>
  pinned: PinnedSide
  pinnedLeftPx?: number
  pinnedRightPx?: number
  showLayoutControls: boolean
  sorted: false | 'asc' | 'desc'
}

type DataTableHeaderMenuProps<TData> = {
  canHide: boolean
  column: Column<TData, unknown>
  isColumnDragActive: boolean
  labels: Required<DataTableLabels>
}

/* Lazy-mounted header menu: while closed, renders ONLY a lightweight ActionIcon
   with zero Mantine Menu/Popover/FloatingUI hook instances per column. Mounting
   the Menu only on click eliminates 20-35 idle portal trees per table while
   keeping native target anchoring and keyboard focus management when opened. */
function DataTableHeaderMenuInner<TData>({
  canHide,
  column,
  isColumnDragActive,
  labels,
}: DataTableHeaderMenuProps<TData>) {
  const [opened, setOpened] = useState(false)
  const effectiveOpened = opened && !isColumnDragActive

  if (!effectiveOpened) {
    return (
      <ActionIcon
        aria-expanded={false}
        aria-haspopup="menu"
        aria-label={labels.columns}
        className="data-table-column-menu"
        disabled={isColumnDragActive}
        size="xs"
        variant="subtle"
        onClick={(event) => {
          event.stopPropagation()
          setOpened(true)
        }}
      >
        <EllipsisVertical size={14} strokeWidth={1.8} />
      </ActionIcon>
    )
  }

  return (
    <Menu
      opened={effectiveOpened}
      onChange={setOpened}
      width={180}
      position="bottom-end"
      withArrow
      withinPortal
      /* duration 0 is load-bearing: Mantine's 150ms exit Transition is killed
         when the owning <th> is DOM-moved later among siblings during the exit
         window (drop after a drag, unpin, pin-right) — the portal dropdown then
         NEVER unmounts and haunts the page as a detached phantom. */
      transitionProps={{ duration: 0 }}
      /* hideDetached would display:none the OPEN dropdown whenever the hover-only
         kebab target collapses (pointer travelling to a menu item). */
      hideDetached={false}
    >
      <Menu.Target>
        <ActionIcon
          aria-expanded
          aria-haspopup="menu"
          aria-label={labels.columns}
          className="data-table-column-menu"
          size="xs"
          variant="subtle"
          onClick={(event) => {
            event.stopPropagation()
            setOpened((current) => !current)
          }}
        >
          <EllipsisVertical size={14} strokeWidth={1.8} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {column.getCanPin() ? (
          <>
            <Menu.Item
              leftSection={<Pin size={15} strokeWidth={1.8} />}
              onClick={() => {
                setOpened(false)
                column.pin('left')
              }}
            >
              {labels.pinLeft}
            </Menu.Item>
            <Menu.Item
              leftSection={<Pin size={15} strokeWidth={1.8} />}
              onClick={() => {
                setOpened(false)
                column.pin('right')
              }}
            >
              {labels.pinRight}
            </Menu.Item>
            <Menu.Item
              leftSection={<PinOff size={15} strokeWidth={1.8} />}
              onClick={() => {
                setOpened(false)
                column.pin(false)
              }}
            >
              {labels.unpin}
            </Menu.Item>
          </>
        ) : null}
        {canHide ? (
          <Menu.Item
            color="red"
            leftSection={<EyeOff size={15} strokeWidth={1.8} />}
            onClick={() => {
              setOpened(false)
              column.toggleVisibility(false)
            }}
          >
            {labels.hideColumn}
          </Menu.Item>
        ) : null}
      </Menu.Dropdown>
    </Menu>
  )
}

const DataTableHeaderMenu = memo(DataTableHeaderMenuInner) as typeof DataTableHeaderMenuInner

function createPinnedStyle(
  pinned: PinnedSide,
  pinnedLeftPx: number | undefined,
  pinnedRightPx: number | undefined,
): CSSProperties | undefined {
  if (!pinned) {
    return undefined
  }

  return {
    background: 'var(--data-table-cell-bg, var(--mantine-color-white))',
    // Outermost right-pinned header also covers the transparent scrollbar
    // gutter to its right (see getPinnedStyle).
    boxShadow:
      pinned === 'left'
        ? '1px 0 0 var(--mantine-color-gray-2)'
        : (pinnedRightPx ?? 0) === 0
          ? '-1px 0 0 var(--mantine-color-gray-2), 16px 0 0 var(--data-table-cell-bg, var(--mantine-color-white))'
          : '-1px 0 0 var(--mantine-color-gray-2)',
    left: pinned === 'left' ? `${pinnedLeftPx ?? 0}px` : undefined,
    position: 'sticky',
    right: pinned === 'right' ? `${pinnedRightPx ?? 0}px` : undefined,
    top: 0,
    zIndex: 4,
  }
}

function DataTableHeaderCellInner<TData>({
  canHideColumns,
  columnWidth,
  header,
  isColumnDragActive,
  isFillColumn,
  isResizing,
  labels,
  pinned,
  pinnedLeftPx,
  pinnedRightPx,
  showLayoutControls,
  sorted,
}: DataTableHeaderCellProps<TData>) {
  const meta = header.column.columnDef.meta as DataTableColumnMeta | undefined
  const align = meta?.align ?? 'left'
  const justify = align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start'
  const canReorder = showLayoutControls && meta?.enableReorder !== false
  const canSort = header.column.getCanSort()
  const canHide = canHideColumns && header.column.getCanHide()
  const showHeaderMenu =
    showLayoutControls &&
    (header.column.getCanPin() || canHide)

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: header.column.id,
    disabled: !canReorder,
  })

  const dragStyle: CSSProperties = transform || transition
    ? {
        transform: CSS.Transform.toString(transform),
        transition,
      }
    : undefined!

  const sortLabel =
    sorted === 'asc'
      ? labels.sortAscending
      : sorted === 'desc'
        ? labels.sortDescending
        : labels.sortAscending

  const ariaSort =
    sorted === 'asc'
      ? 'ascending'
      : sorted === 'desc'
        ? 'descending'
        : undefined

  return (
    <Table.Th
      ref={setNodeRef}
      aria-sort={ariaSort}
      ta={align}
      className={`data-table-th ${meta?.className ?? ''} ${isDragging ? 'is-dragging' : ''}`}
      data-align={align}
      style={{
        ...createPinnedStyle(pinned, pinnedLeftPx, pinnedRightPx),
        ...(dragStyle ?? {}),
        width: columnWidth,
        minWidth: header.column.columnDef.minSize,
        maxWidth: isFillColumn ? undefined : header.column.columnDef.maxSize,
        textAlign: align,
      }}
    >
      <Group className="data-table-header-inner" gap={8} wrap="nowrap" justify={justify}>
        <UnstyledButton
          {...(canReorder ? attributes : {})}
          {...(canReorder ? listeners : {})}
          className="data-table-header-button"
          data-reorderable={canReorder ? 'true' : undefined}
          data-sortable={canSort ? 'true' : undefined}
          title={canSort ? sortLabel : canReorder ? labels.dragColumn : undefined}
          onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
        >
          <span className="data-table-header-label">
            {flexRender(header.column.columnDef.header, header.getContext())}
          </span>
          {showLayoutControls && pinned ? (
            <span
              aria-label={labels.pinnedColumn}
              className="data-table-pinned-icon"
              title={labels.pinnedColumn}
            >
              <Pin size={12} strokeWidth={1.8} />
            </span>
          ) : null}
          {canSort ? (
            <span className="data-table-sort-icon" data-sorted={sorted ? 'true' : 'false'} aria-label={sortLabel}>
              {sorted === 'asc' ? (
                <ChevronUp size={14} strokeWidth={2} />
              ) : sorted === 'desc' ? (
                <ChevronDown size={14} strokeWidth={2} />
              ) : (
                <ArrowUpNarrowWide size={14} strokeWidth={1.8} />
              )}
            </span>
          ) : null}
        </UnstyledButton>

        {showHeaderMenu ? (
          <DataTableHeaderMenu
            canHide={canHide}
            column={header.column}
            isColumnDragActive={isColumnDragActive}
            labels={labels}
          />
        ) : null}
      </Group>

      {header.column.getCanResize() ? (
        <button
          aria-label={labels.resizeColumn}
          className={`data-table-resizer ${isResizing ? 'is-resizing' : ''}`}
          type="button"
          onDoubleClick={() => header.column.resetSize()}
          onMouseDown={header.getResizeHandler()}
          onTouchStart={header.getResizeHandler()}
        />
      ) : null}
    </Table.Th>
  )
}

/* Memoized: header identity is stable across unrelated renders (TanStack caches
   header groups per state), and every dynamic bit the cell renders arrives as a
   primitive prop (sorted / isResizing / pinned offsets / width). */
export const DataTableHeaderCell = memo(DataTableHeaderCellInner) as typeof DataTableHeaderCellInner
