import {
  Fragment,
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react'
import { ActionIcon, Checkbox, Table } from '@mantine/core'
import { ChevronRight } from 'lucide-react'
import { flexRender, type Cell, type Column, type Row, type Table as TableInstance } from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { getPinnedStyle, type PinnedColumnOffsets } from './dataTablePinning'
import { hasTextSelectionWithin } from './dataTableRowInteraction'
import type { DataTableColumnMeta, DataTableDensity, DataTableExpandToggleOptions } from './types'

const SKELETON_ROW_COUNT = 9
const SKELETON_LINE_WIDTHS = ['78%', '62%', '46%', '70%', '54%', '84%', '58%', '38%'] as const
const VIRTUALIZATION_ROW_THRESHOLD = 50
const DEFAULT_VIRTUAL_OVERSCAN = 12
const COMPACT_ROW_HEIGHT_ESTIMATE = 32
const NORMAL_ROW_HEIGHT_ESTIMATE = 36
const EXPANDED_ROW_EXTRA_ESTIMATE = 220

export type DataTableExpandConfig<TData> = {
  canExpandRow: (row: TData) => boolean
  collapseLabel: string
  expandLabel: string
  setRowExpanded: (rowId: string, expanded: boolean) => void
  renderExpandedRow: (row: TData) => ReactNode
  renderExpandToggle?: (options: DataTableExpandToggleOptions) => ReactNode
}

export type DataTableSelectionConfig<TData> = {
  isRowSelectable: (row: TData) => boolean
  onToggleRow: (row: TData, rowId: string, checked: boolean) => void
  selectRowLabel: (row: TData) => string
}

type DataTableBodyProps<TData> = {
  columnWidths: ReadonlyMap<string, number>
  density?: DataTableDensity
  expand?: DataTableExpandConfig<TData>
  rowExpansion: ReadonlyMap<string, boolean>
  getRowDefaultExpanded?: (row: TData) => boolean
  fillerColumnWidth: number
  fillColumnId?: string
  isLoading: boolean
  overscan?: number
  pinnedLeftOffset?: number
  pinnedOffsets?: PinnedColumnOffsets
  scrollElement?: HTMLElement | null
  selectLeftOffset?: number
  selectedRowIds?: ReadonlySet<string>
  selection?: DataTableSelectionConfig<TData>
  table: TableInstance<TData>
  virtualize?: boolean
  visibleColumnCount: number
  onRowClick?: (row: TData) => void
  rowClassName?: (row: TData) => string | undefined
  renderFullWidthRow?: (row: TData) => ReactElement | null
}

type DataTableBodyRowProps<TData> = {
  className?: string
  columnWidths: ReadonlyMap<string, number>
  expand?: DataTableExpandConfig<TData>
  fillerColumnWidth: number
  fillColumnId?: string
  /* Boolean per row (not the whole Set) so toggling one row re-renders only it. */
  isEvenRow: boolean
  isExpanded: boolean
  isSelected: boolean
  measureElement?: (node: Element | null) => void
  onRowClick?: (row: TData) => void
  pinnedLeftOffset: number
  pinnedOffsets?: PinnedColumnOffsets
  row: Row<TData>
  rowIndex: number
  selectLeftOffset: number
  selection?: DataTableSelectionConfig<TData>
  totalColumnCount: number
}

/* Row extracted and memoized with lightweight native <tr>/<td> elements
   (preserving .mantine-Table-tr / .mantine-Table-td classes without Mantine Box
   hook overhead per cell). */
function DataTableBodyRowInner<TData>({
  className,
  columnWidths,
  expand,
  fillerColumnWidth,
  fillColumnId,
  isEvenRow,
  isExpanded,
  isSelected,
  measureElement,
  onRowClick,
  pinnedLeftOffset,
  pinnedOffsets,
  row,
  rowIndex,
  selectLeftOffset,
  selection,
  totalColumnCount,
}: DataTableBodyRowProps<TData>) {
  const summaryRowRef = useRef<HTMLTableRowElement | null>(null)
  const expandedObserverRef = useRef<ResizeObserver | null>(null)
  const canExpand = expand ? expand.canExpandRow(row.original) : false
  const isSelectable = selection ? selection.isRowSelectable(row.original) : false
  const { leading, rightPinned } = splitRightPinnedCells(row.getVisibleCells())

  const handleSummaryRowRef = useCallback(
    (node: HTMLTableRowElement | null) => {
      summaryRowRef.current = node
      measureElement?.(node)
    },
    [measureElement],
  )

  const handleExpandedRowRef = useCallback(
    (node: HTMLTableRowElement | null) => {
      expandedObserverRef.current?.disconnect()
      expandedObserverRef.current = null

      if (!node || !measureElement) {
        return
      }

      if (summaryRowRef.current?.isConnected) {
        measureElement(summaryRowRef.current)
      }

      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => {
          if (summaryRowRef.current?.isConnected) {
            measureElement(summaryRowRef.current)
          }
        })
        observer.observe(node)
        expandedObserverRef.current = observer
      }
    },
    [measureElement],
  )

  useLayoutEffect(() => {
    if (measureElement && summaryRowRef.current?.isConnected) {
      measureElement(summaryRowRef.current)
    }
  }, [isExpanded, measureElement, rowIndex])

  useLayoutEffect(
    () => () => {
      expandedObserverRef.current?.disconnect()
      expandedObserverRef.current = null
    },
    [],
  )

  function renderCell(cell: Cell<TData, unknown>) {
    const meta = cell.column.columnDef.meta as
      | DataTableColumnMeta
      | undefined
    const columnWidth = columnWidths.get(cell.column.id) ?? cell.column.getSize()

    return (
      <td
        key={cell.id}
        className={`mantine-Table-td ${createDataCellClassName(meta)}`}
        data-column-id={cell.column.id}
        style={{
          ...getPinnedStyle(cell.column, 1, pinnedLeftOffset, pinnedOffsets),
          width: columnWidth,
          minWidth: cell.column.columnDef.minSize,
          maxWidth: cell.column.id === fillColumnId ? undefined : cell.column.columnDef.maxSize,
          textAlign: meta?.align ?? 'left',
        }}
      >
        {flexRender(cell.column.columnDef.cell, cell.getContext())}
      </td>
    )
  }

  const rowClasses = [
    'mantine-Table-tr',
    'data-table-row',
    isEvenRow ? 'data-table-row-even' : '',
    isSelected ? 'is-selected' : '',
    onRowClick ? 'data-table-row-clickable' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Fragment>
      <tr
        ref={measureElement ? handleSummaryRowRef : undefined}
        className={rowClasses}
        data-index={rowIndex}
        onClick={onRowClick
          ? (event) => {
              if (!hasTextSelectionWithin(event.currentTarget)) {
                onRowClick(row.original)
              }
            }
          : undefined}
      >
        {expand ? (
          <td
            className={`mantine-Table-td data-table-expand-cell ${canExpand ? 'is-expandable' : ''}`}
            onClick={canExpand
              ? (event) => {
                  event.stopPropagation()
                  expand.setRowExpanded(row.id, !isExpanded)
                }
              : undefined}
          >
            {canExpand && expand.renderExpandToggle ? expand.renderExpandToggle({
              isExpanded,
              label: isExpanded ? expand.collapseLabel : expand.expandLabel,
              onToggle: () => expand.setRowExpanded(row.id, !isExpanded),
            }) : canExpand ? (
              <ActionIcon
                aria-expanded={isExpanded}
                aria-label={isExpanded ? expand.collapseLabel : expand.expandLabel}
                className="data-table-expand-toggle"
                color="gray"
                size="sm"
                variant="subtle"
                onClick={(event) => {
                  event.stopPropagation()
                  expand.setRowExpanded(row.id, !isExpanded)
                }}
              >
                <ChevronRight
                  size={16}
                  strokeWidth={2}
                  style={{
                    transform: isExpanded ? 'rotate(90deg)' : undefined,
                    transition: 'transform 120ms ease',
                  }}
                />
              </ActionIcon>
            ) : null}
          </td>
        ) : null}
        {selection ? (
          <td
            className="mantine-Table-td data-table-select-cell"
            style={{ left: `${selectLeftOffset}px` }}
            onClick={(event) => event.stopPropagation()}
          >
            <Checkbox
              aria-label={selection.selectRowLabel(row.original)}
              checked={isSelected}
              disabled={!isSelectable}
              size="xs"
              onChange={(event) => selection.onToggleRow(row.original, row.id, event.currentTarget.checked)}
            />
          </td>
        ) : null}
        {leading.map(renderCell)}
        {fillerColumnWidth > 0 ? (
          <td
            aria-hidden
            className="mantine-Table-td data-table-cell data-table-filler-cell"
            style={{ width: fillerColumnWidth, minWidth: fillerColumnWidth }}
          />
        ) : null}
        {rightPinned.map(renderCell)}
      </tr>
      {expand && canExpand && isExpanded ? (
        <tr
          ref={measureElement ? handleExpandedRowRef : undefined}
          className="mantine-Table-tr data-table-expanded-row"
        >
          <td className="mantine-Table-td data-table-expanded-cell" colSpan={totalColumnCount}>
            <div className="data-table-expanded-content">
              {expand.renderExpandedRow(row.original)}
            </div>
          </td>
        </tr>
      ) : null}
    </Fragment>
  )
}

const DataTableBodyRow = memo(DataTableBodyRowInner) as typeof DataTableBodyRowInner

export function DataTableBody<TData>({
  columnWidths,
  density = 'compact',
  expand,
  rowExpansion,
  getRowDefaultExpanded,
  fillerColumnWidth,
  fillColumnId,
  isLoading,
  overscan = DEFAULT_VIRTUAL_OVERSCAN,
  pinnedLeftOffset = 0,
  pinnedOffsets,
  scrollElement = null,
  selectLeftOffset = 0,
  selectedRowIds,
  selection,
  table,
  virtualize = true,
  visibleColumnCount,
  onRowClick,
  rowClassName,
  renderFullWidthRow,
}: DataTableBodyProps<TData>) {
  const hasFillerColumn = fillerColumnWidth > 0
  const totalColumnCount =
    visibleColumnCount + (expand ? 1 : 0) + (selection ? 1 : 0) + (hasFillerColumn ? 1 : 0)
  const rows = table.getRowModel().rows
  const isRowExpanded = (row: Row<TData>) =>
    Boolean(expand && (rowExpansion.get(row.id) ?? getRowDefaultExpanded?.(row.original) ?? false))
  const baseRowHeight = density === 'normal' ? NORMAL_ROW_HEIGHT_ESTIMATE : COMPACT_ROW_HEIGHT_ESTIMATE
  const shouldVirtualize =
    virtualize &&
    !isLoading &&
    !renderFullWidthRow &&
    rows.length > VIRTUALIZATION_ROW_THRESHOLD &&
    Boolean(scrollElement && scrollElement.clientHeight > 0)

  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? rows.length : 0,
    enabled: shouldVirtualize,
    estimateSize: (index) => {
      const row = rows[index]
      if (row && isRowExpanded(row)) {
        return baseRowHeight + EXPANDED_ROW_EXTRA_ESTIMATE
      }
      return baseRowHeight
    },
    getItemKey: (index) => rows[index]?.id ?? index,
    getScrollElement: () => scrollElement,
    measureElement: (element) => {
      const summaryRow = element.classList.contains('data-table-expanded-row')
        ? element.previousElementSibling
        : element
      const expandedRow = element.classList.contains('data-table-expanded-row')
        ? element
        : element.nextElementSibling?.classList.contains('data-table-expanded-row')
          ? element.nextElementSibling
          : null

      const summaryHeight = getElementBlockSize(summaryRow)
      const expandedHeight = expandedRow ? getElementBlockSize(expandedRow) : 0
      const measured = summaryHeight + expandedHeight

      if (measured > 0) {
        return measured
      }

      return expandedRow ? baseRowHeight + EXPANDED_ROW_EXTRA_ESTIMATE : baseRowHeight
    },
    overscan,
  })

  if (isLoading) {
    const { leading, rightPinned } = splitRightPinnedColumns(table.getVisibleLeafColumns())

    return (
      <Table.Tbody aria-busy="true" className="data-table-skeleton-body">
        {Array.from({ length: SKELETON_ROW_COUNT }, (_, rowIndex) => (
          <tr
            key={`loading-row-${rowIndex}`}
            className={`mantine-Table-tr data-table-row data-table-skeleton-row ${rowIndex % 2 === 1 ? 'data-table-row-even' : ''}`}
          >
            {expand ? (
              <td className="mantine-Table-td data-table-expand-cell data-table-skeleton-cell">
                <span className="data-table-skeleton-line data-table-skeleton-line-icon" />
              </td>
            ) : null}
            {selection ? (
              <td
                className="mantine-Table-td data-table-select-cell data-table-skeleton-cell"
                style={{ left: `${selectLeftOffset}px` }}
              >
                <span className="data-table-skeleton-line data-table-skeleton-line-icon" />
              </td>
            ) : null}
            {leading.map((column, columnIndex) => {
              const meta = column.columnDef.meta as
                | DataTableColumnMeta
                | undefined
              const align = meta?.align ?? 'left'
              const columnWidth = columnWidths.get(column.id) ?? column.getSize()

              return (
                <td
                  key={column.id}
                  className={`mantine-Table-td ${createDataCellClassName(meta)} data-table-skeleton-cell data-table-skeleton-cell-align-${align}`}
                  style={{
                    ...getPinnedStyle(column, 1, pinnedLeftOffset, pinnedOffsets),
                    width: columnWidth,
                    minWidth: column.columnDef.minSize,
                    maxWidth: column.id === fillColumnId ? undefined : column.columnDef.maxSize,
                    textAlign: align,
                  }}
                >
                  <span
                    className={`data-table-skeleton-line ${columnIndex === 0 ? 'data-table-skeleton-line-primary' : ''}`}
                    style={createSkeletonLineStyle(rowIndex, columnIndex)}
                  />
                </td>
              )
            })}
            {hasFillerColumn ? (
              <td
                aria-hidden
                className="mantine-Table-td data-table-cell data-table-filler-cell data-table-skeleton-cell"
                style={{ width: fillerColumnWidth, minWidth: fillerColumnWidth }}
              />
            ) : null}
            {rightPinned.map((column, columnIndex) => {
              const meta = column.columnDef.meta as
                | DataTableColumnMeta
                | undefined
              const align = meta?.align ?? 'left'
              const columnWidth = columnWidths.get(column.id) ?? column.getSize()
              const skeletonColumnIndex = leading.length + columnIndex

              return (
                <td
                  key={column.id}
                  className={`mantine-Table-td ${createDataCellClassName(meta)} data-table-skeleton-cell data-table-skeleton-cell-align-${align}`}
                  style={{
                    ...getPinnedStyle(column, 1, pinnedLeftOffset, pinnedOffsets),
                    width: columnWidth,
                    minWidth: column.columnDef.minSize,
                    maxWidth: column.id === fillColumnId ? undefined : column.columnDef.maxSize,
                    textAlign: align,
                  }}
                >
                  <span
                    className={`data-table-skeleton-line ${skeletonColumnIndex === 0 ? 'data-table-skeleton-line-primary' : ''}`}
                    style={createSkeletonLineStyle(rowIndex, skeletonColumnIndex)}
                  />
                </td>
              )
            })}
          </tr>
        ))}
      </Table.Tbody>
    )
  }

  if (!rows.length) {
    return <Table.Tbody />
  }

  if (shouldVirtualize) {
    const virtualItems = rowVirtualizer.getVirtualItems()
    const totalSize = rowVirtualizer.getTotalSize()
    const paddingTop = virtualItems[0]?.start ?? 0
    const paddingBottom =
      virtualItems.length > 0
        ? Math.max(0, totalSize - virtualItems[virtualItems.length - 1].end)
        : 0

    return (
      <Table.Tbody>
        {paddingTop > 0 ? (
          <tr aria-hidden="true" className="data-table-virtual-spacer">
            <td colSpan={totalColumnCount} style={{ border: 0, height: paddingTop, padding: 0 }} />
          </tr>
        ) : null}
        {virtualItems.map((virtualRow) => {
          const row = rows[virtualRow.index]
          const isExpanded = isRowExpanded(row)
          const isSelected = Boolean(selection && selectedRowIds?.has(row.id))
          const className = rowClassName?.(row.original)

          return (
            <DataTableBodyRow
              key={row.id}
              className={className}
              columnWidths={columnWidths}
              expand={expand}
              fillerColumnWidth={fillerColumnWidth}
              fillColumnId={fillColumnId}
              isEvenRow={virtualRow.index % 2 === 1}
              isExpanded={isExpanded}
              isSelected={isSelected}
              measureElement={expand ? rowVirtualizer.measureElement : undefined}
              onRowClick={onRowClick}
              pinnedLeftOffset={pinnedLeftOffset}
              pinnedOffsets={pinnedOffsets}
              row={row}
              rowIndex={virtualRow.index}
              selectLeftOffset={selectLeftOffset}
              selection={selection}
              totalColumnCount={totalColumnCount}
            />
          )
        })}
        {paddingBottom > 0 ? (
          <tr aria-hidden="true" className="data-table-virtual-spacer">
            <td colSpan={totalColumnCount} style={{ border: 0, height: paddingBottom, padding: 0 }} />
          </tr>
        ) : null}
      </Table.Tbody>
    )
  }

  return (
    <Table.Tbody>
      {rows.map((row, rowIndex) => {
        const content = renderFullWidthRow?.(row.original)
        const className = rowClassName?.(row.original)
        const isSelected = Boolean(selection && selectedRowIds?.has(row.id))

        return content ? (
          <tr
            key={row.id}
            className={`mantine-Table-tr data-table-row ${rowIndex % 2 === 1 ? 'data-table-row-even' : ''} ${className ?? ''}`}
          >
            <td className="mantine-Table-td data-table-cell" colSpan={totalColumnCount}>{content}</td>
          </tr>
        ) : (
          <DataTableBodyRow
            key={row.id}
            className={className}
            columnWidths={columnWidths}
            expand={expand}
            fillerColumnWidth={fillerColumnWidth}
            fillColumnId={fillColumnId}
            isEvenRow={rowIndex % 2 === 1}
            isExpanded={isRowExpanded(row)}
            isSelected={isSelected}
            onRowClick={onRowClick}
            pinnedLeftOffset={pinnedLeftOffset}
            pinnedOffsets={pinnedOffsets}
            row={row}
            rowIndex={rowIndex}
            selectLeftOffset={selectLeftOffset}
            selection={selection}
            totalColumnCount={totalColumnCount}
          />
        )
      })}
    </Table.Tbody>
  )
}

function createDataCellClassName(meta?: DataTableColumnMeta): string {
  return [
    'data-table-cell',
    meta?.numeric ? 'data-table-numeric-cell' : '',
    meta?.className ?? '',
  ]
    .filter(Boolean)
    .join(' ')
}

function splitRightPinnedCells<TData>(cells: Cell<TData, unknown>[]) {
  const leading: Cell<TData, unknown>[] = []
  const rightPinned: Cell<TData, unknown>[] = []

  cells.forEach((cell) => {
    if (cell.column.getIsPinned() === 'right') {
      rightPinned.push(cell)
    } else {
      leading.push(cell)
    }
  })

  return { leading, rightPinned }
}

function splitRightPinnedColumns<TData>(columns: Column<TData, unknown>[]) {
  const leading: Column<TData, unknown>[] = []
  const rightPinned: Column<TData, unknown>[] = []

  columns.forEach((column) => {
    if (column.getIsPinned() === 'right') {
      rightPinned.push(column)
    } else {
      leading.push(column)
    }
  })

  return { leading, rightPinned }
}

function createSkeletonLineStyle(rowIndex: number, columnIndex: number): CSSProperties {
  return {
    '--data-table-skeleton-width': SKELETON_LINE_WIDTHS[
      (rowIndex + columnIndex) % SKELETON_LINE_WIDTHS.length
    ],
  } as CSSProperties
}

function getElementBlockSize(element: Element | null): number {
  if (!element) {
    return 0
  }

  const rectHeight = element.getBoundingClientRect().height
  if (rectHeight > 0) {
    return Math.round(rectHeight)
  }

  return element instanceof HTMLElement ? element.offsetHeight : 0
}
