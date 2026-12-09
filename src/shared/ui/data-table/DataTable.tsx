import { createPinnedColumnOffsets, getPinnedStyle, type PinnedColumnOffsets } from './dataTablePinning'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Checkbox, Table } from '@mantine/core'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers'
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import {
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnSizingState,
  type Header,
  type OnChangeFn,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table'
import { DataTableBody, type DataTableSelectionConfig } from './DataTableBody'
import {
  clearDataTableLayout,
  createDefaultDataTableLayout,
  normalizeDataTableLayout,
  readCompatibleDataTableLayout,
  writeDataTableLayout,
  type NormalizedDataTableLayout,
} from './dataTableStorage'
import { DataTableHeaderCell } from './DataTableHeaderCell'
import {
  getDataTableActionColumnIds,
  measureActionColumnFitWidth,
  pinDataTableActionsRight,
  prepareDataTableColumns,
} from './dataTableActions'
import {
  createRenderedColumnWidths,
  getFillColumnId,
  getManuallySizedColumnIds,
  preserveRenderedColumnResize,
} from './dataTableSizing'
import { useTableLayoutKey } from './tableLayoutOwner'
import { DataTableToolbar } from './DataTableToolbar'
import { DataTableStickyScrollbar } from './DataTableStickyScrollbar'
import { isDataTableNumericColumn } from './dataTableNumeric'
import { createPortal } from 'react-dom'
import { useElementClientWidth } from './useElementClientWidth'
import { useI18n } from '../../i18n/useI18n'
import type { TranslateFunction } from '../../i18n/types'
import type {
  DataTableColumnMeta,
  DataTableDefaultLayout,
  DataTableExpandColumnLabels,
  DataTableLabels,
  DataTableProps,
} from './types'
import './data-table.css'

const EXPAND_COLUMN_WIDTH = 40
const SELECT_COLUMN_WIDTH = 36
// Module-level sensor & modifier options keep memoization intact across renders.
const POINTER_SENSOR_OPTIONS = { activationConstraint: { distance: 6 } }
const KEYBOARD_SENSOR_OPTIONS = { coordinateGetter: sortableKeyboardCoordinates }
const DND_MODIFIERS = [restrictToHorizontalAxis]

export function DataTable<TData>({
  columns,
  data,
  tableId,
  defaultLayout,
  layoutVersion,
  getRowId,
  isLoading = false,
  scrollRegionLabel,
  minWidth = 960,
  fillAvailableWidth = true,
  distributeAvailableWidth = false,
  height,
  maxHeight,
  emptyText,
  labels: labelsOverride,
  showLayoutControls = true,
  showToolbar = true,
  enablePinning = true,
  showDensityToggle = true,
  density: controlledDensity,
  onDensityChange,
  onVisibleColumnsChange,
  toolbarLeft,
  toolbarRight,
  footer,
  summaryCells,
  toolbarPortalTarget,
  stickyHorizontalScrollbar = false,
  onRowClick,
  rowClassName,
  selection,
  virtualize = true,
  overscan,
  renderFullWidthRow,
  manualSorting = false,
  sorting: controlledSorting,
  onSortingChange,
  pagination,
  renderExpandedRow,
  getRowCanExpand,
  expandColumnLabels,
  renderExpandToggle,
}: DataTableProps<TData>) {
  const layoutKey = useTableLayoutKey(tableId)
  const { t } = useI18n()
  const isExpandable = Boolean(renderExpandedRow)
  const isSelectable = Boolean(selection)
  const expandLabels = useMemo(
    () => createExpandColumnLabels(t, expandColumnLabels),
    [expandColumnLabels, t],
  )
  const [expandedRowIds, setExpandedRowIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const toggleExpandedRow = useCallback((rowId: string) => {
    setExpandedRowIds((current) => {
      const next = new Set(current)

      if (next.has(rowId)) {
        next.delete(rowId)
      } else {
        next.add(rowId)
      }

      return next
    })
  }, [])
  const labels = useMemo(
    () => ({ ...createDefaultLabels(t), ...labelsOverride }),
    [labelsOverride, t],
  )
  const preparedColumns = useMemo(
    () => prepareDataTableColumns(columns),
    [columns],
  )
  const actionColumnIds = useMemo(
    () => getDataTableActionColumnIds(preparedColumns),
    [preparedColumns],
  )
  // Action columns (pinned right) fit the icons they actually render instead
  // of the width a page guessed: measured after render, only ever narrower.
  const [actionFitWidths, setActionFitWidths] = useState<Record<string, number>>({})

  // Prop-firewall: structurally stabilize inline `defaultLayout={{ ... }}` objects
  // so parent re-renders never recreate `manuallySizedColumnIds` or `columnWidths` Map.
  const defaultLayoutKey = defaultLayout ? JSON.stringify(defaultLayout) : ''
  const stableDefaultLayout = useMemo<DataTableDefaultLayout | undefined>(
    () => (defaultLayoutKey ? (JSON.parse(defaultLayoutKey) as DataTableDefaultLayout) : undefined),
    [defaultLayoutKey],
  )
  const effectiveDefaultLayout = useMemo(
    () =>
      enablePinning
        ? stableDefaultLayout
        : {
            ...stableDefaultLayout,
            columnPinning: { left: [], right: [] },
          },
    [enablePinning, stableDefaultLayout],
  )
  const normalizedLayoutVersion = normalizeLayoutVersion(layoutVersion)
  const columnIds = useMemo(
    () => preparedColumns.map((column) => column.id),
    [preparedColumns],
  )
  const [internalSorting, setInternalSorting] = useState<SortingState>([])
  const sorting = controlledSorting ?? internalSorting
  const [scrollNode, setScrollNode] = useState<HTMLDivElement | null>(null)
  const scrollViewportWidth = useElementClientWidth(scrollNode)
  const [layout, setLayout] = useState<NormalizedDataTableLayout>(() =>
    normalizeDataTableLayout(
      readCompatibleDataTableLayout(layoutKey, normalizedLayoutVersion),
      columnIds,
      effectiveDefaultLayout,
    ),
  )
  const columnSignature = useMemo(() => columnIds.join('::'), [columnIds])
  useEffect(() => {
    setLayout((currentLayout) => {
      const nextLayout = normalizeDataTableLayout(
        readCompatibleDataTableLayout(layoutKey, normalizedLayoutVersion),
        columnIds,
        effectiveDefaultLayout,
      )

      return JSON.stringify(nextLayout) === JSON.stringify(currentLayout)
        ? currentLayout
        : nextLayout
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnSignature, normalizedLayoutVersion, layoutKey])
  const normalizedLayout = useMemo(
    () => normalizeDataTableLayout(layout, columnIds, effectiveDefaultLayout),
    [columnIds, effectiveDefaultLayout, layout],
  )
  const manuallySizedColumnIds = useMemo(
    () =>
      getManuallySizedColumnIds(
        normalizedLayout.columnSizing,
        effectiveDefaultLayout?.columnSizing,
      ),
    [effectiveDefaultLayout?.columnSizing, normalizedLayout.columnSizing],
  )
  const baseColumnWidthsRef = useRef<ReadonlyMap<string, number>>(new Map())
  const renderedColumnWidthsRef = useRef<ReadonlyMap<string, number>>(new Map())

  const columnTitles = useMemo(() => {
    return new Map(
      preparedColumns.map((column) => [
        column.id,
        typeof column.header === 'string' ? t(column.header) : column.id,
      ]),
    )
  }, [preparedColumns, t])

  const tableColumns = useMemo<ColumnDef<TData, unknown>[]>(() => {
    return preparedColumns.map((column): ColumnDef<TData, unknown> => {
      const meta: DataTableColumnMeta = {
        align: column.align ?? 'left',
        className: column.className,
        enableReorder: column.enableReorder !== false,
        fill: column.fill,
        numeric: isDataTableNumericColumn(column),
      }

      return {
        id: column.id,
        header: () => (typeof column.header === 'string' ? t(column.header) : column.header),
        accessorFn: column.accessor ?? (() => null),
        cell: (context) =>
          column.cell
            ? column.cell(context.row.original)
            : formatCellValue(context.getValue(), labels),
        enableHiding: column.enableHiding !== false,
        enablePinning: enablePinning && column.enablePinning !== false,
        enableResizing: column.enableResizing !== false,
        enableSorting: column.enableSorting ?? Boolean(column.accessor),
        maxSize: actionFitWidths[column.id] ?? column.maxWidth,
        meta,
        minSize: actionFitWidths[column.id] ?? column.minWidth,
        size: actionFitWidths[column.id] ?? column.width,
      }
    })
  }, [actionFitWidths, preparedColumns, enablePinning, labels, t])

  function updateLayout(
    updater: (currentLayout: NormalizedDataTableLayout) => NormalizedDataTableLayout,
  ) {
    setLayout((currentLayout) => {
      const nextLayout = normalizeDataTableLayout(
        updater(normalizeDataTableLayout(currentLayout, columnIds, effectiveDefaultLayout)),
        columnIds,
        effectiveDefaultLayout,
      )

      writeDataTableLayout(layoutKey, { ...nextLayout, version: normalizedLayoutVersion })

      return nextLayout
    })
  }

  const handleColumnOrderChange: OnChangeFn<ColumnOrderState> = (updater) => {
    updateLayout((currentLayout) => ({
      ...currentLayout,
      columnOrder: resolveStateUpdater(updater, currentLayout.columnOrder),
    }))
  }

  const portalToolbar = toolbarPortalTarget !== undefined
  const hasLayoutRecoveryToolbar =
    showToolbar &&
    showLayoutControls &&
    (!portalToolbar || Boolean(toolbarPortalTarget))

  const handleColumnVisibilityChange: OnChangeFn<VisibilityState> = (updater) => {
    updateLayout((currentLayout) => {
      const nextVisibility = resolveStateUpdater(
        updater,
        currentLayout.columnVisibility,
      )

      if (!hasLayoutRecoveryToolbar) {
        const blockedHide = Object.entries(nextVisibility).some(
          ([columnId, isVisible]) =>
            isVisible === false && currentLayout.columnVisibility[columnId] !== false,
        )

        if (blockedHide) {
          return currentLayout
        }
      }

      return {
        ...currentLayout,
        columnVisibility: nextVisibility,
      }
    })
  }

  const handleColumnPinningChange: OnChangeFn<ColumnPinningState> = (updater) => {
    updateLayout((currentLayout) => ({
      ...currentLayout,
      columnPinning: resolveStateUpdater(updater, currentLayout.columnPinning),
    }))
  }

  const handleColumnSizingChange: OnChangeFn<ColumnSizingState> = (updater) => {
    updateLayout((currentLayout) => ({
      ...currentLayout,
      columnSizing: preserveRenderedColumnResize(
        resolveStateUpdater(updater, currentLayout.columnSizing),
        baseColumnWidthsRef.current,
        renderedColumnWidthsRef.current,
      ),
    }))
  }

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    const nextSorting = resolveStateUpdater(updater, sorting)

    if (!controlledSorting) {
      setInternalSorting(nextSorting)
    }

    onSortingChange?.(nextSorting)
  }

  function handleDensityChange(density: NormalizedDataTableLayout['density']) {
    if (onDensityChange) {
      onDensityChange(density)
      return
    }

    updateLayout((currentLayout) => ({
      ...currentLayout,
      density,
    }))
  }

  const effectiveDensity = controlledDensity ?? normalizedLayout.density
  const effectiveColumnPinning = useMemo(
    () =>
      pinDataTableActionsRight(
        normalizedLayout.columnPinning,
        actionColumnIds,
      ),
    [actionColumnIds, normalizedLayout.columnPinning],
  )

  // Fitted action columns ignore stored widths (they are not user-resizable).
  const effectiveColumnSizing = useMemo(() => {
    const fittedIds = Object.keys(actionFitWidths)
    if (fittedIds.length === 0) return normalizedLayout.columnSizing
    const sizing = { ...normalizedLayout.columnSizing }
    fittedIds.forEach((columnId) => delete sizing[columnId])
    return sizing
  }, [actionFitWidths, normalizedLayout.columnSizing])

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    columns: tableColumns,
    data,
    defaultColumn: {
      maxSize: 4096,
      minSize: 72,
      size: 160,
    },
    getCoreRowModel: getCoreRowModel(),
    getRowId,
    getSortedRowModel: manualSorting ? undefined : getSortedRowModel(),
    getPaginationRowModel: pagination ? getPaginationRowModel() : undefined,
    manualPagination: !pagination,
    autoResetPageIndex: false,
    manualSorting,
    enableColumnPinning: true,
    enableColumnResizing: true,
    columnResizeMode: 'onEnd',
    onColumnOrderChange: handleColumnOrderChange,
    onColumnPinningChange: handleColumnPinningChange,
    onColumnSizingChange: handleColumnSizingChange,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    onSortingChange: handleSortingChange,
    state: {
      columnOrder: normalizedLayout.columnOrder,
      columnPinning: effectiveColumnPinning,
      columnSizing: effectiveColumnSizing,
      columnVisibility: normalizedLayout.columnVisibility,
      sorting,
      ...(pagination ? { pagination } : {}),
    },
  })

  const sensors = useSensors(
    useSensor(PointerSensor, POINTER_SENSOR_OPTIONS),
    useSensor(KeyboardSensor, KEYBOARD_SENSOR_OPTIONS),
  )
  const [isColumnDragActive, setIsColumnDragActive] = useState(false)

  const expandColumnWidth = isExpandable ? EXPAND_COLUMN_WIDTH : 0
  const selectColumnWidth = isSelectable ? SELECT_COLUMN_WIDTH : 0
  const leadingSystemColumnsWidth = expandColumnWidth + selectColumnWidth
  const visibleLeafColumns = table.getVisibleLeafColumns()
  const headerGroups = table.getHeaderGroups()
  useLayoutEffect(() => {
    if (onVisibleColumnsChange) {
      const headers = headerGroups[0]?.headers ?? []
      onVisibleColumnsChange(headers.map(({ column }) => ({ id: column.id, width: Math.round(column.getSize()) })))
    }
  }, [onVisibleColumnsChange, headerGroups, effectiveColumnSizing])
  const firstHeaderGroupColumns = splitRightPinnedHeaders(headerGroups[0]?.headers ?? [])
  const baseTableWidth = table.getTotalSize() + leadingSystemColumnsWidth
  const shouldFillAvailableWidth = fillAvailableWidth || distributeAvailableWidth
  const tableWidth = Math.ceil(
    Math.max(
      minWidth + leadingSystemColumnsWidth,
      baseTableWidth,
      scrollViewportWidth,
    ),
  )
  const renderedColumnTableWidth = shouldFillAvailableWidth ? tableWidth : baseTableWidth
  const { columnWidths, fillColumnId } = useMemo(() => {
    const sizingOptions = {
      distributeAvailableWidth,
      excludedColumnIds: manuallySizedColumnIds,
    }
    const fillId = getFillColumnId(
      visibleLeafColumns,
      renderedColumnTableWidth,
      baseTableWidth,
      sizingOptions,
    )

    return {
      columnWidths: createRenderedColumnWidths(
        visibleLeafColumns,
        fillId,
        renderedColumnTableWidth - baseTableWidth,
        sizingOptions,
      ),
      fillColumnId: fillId,
    }
  }, [
    baseTableWidth,
    distributeAvailableWidth,
    manuallySizedColumnIds,
    renderedColumnTableWidth,
    visibleLeafColumns,
  ])
  const pinnedOffsets = useMemo(
    () => createPinnedColumnOffsets(visibleLeafColumns, columnWidths),
    [columnWidths, visibleLeafColumns],
  )

  const tableRef = useRef(table)
  tableRef.current = table
  useLayoutEffect(() => {
    if (!scrollNode || actionColumnIds.length === 0) return
    setActionFitWidths((current) => {
      let next = current
      actionColumnIds.forEach((columnId) => {
        const fit = measureActionColumnFitWidth(scrollNode, columnId)
        const column = tableRef.current.getColumn(columnId)
        if (fit === null || !column) return
        if (fit < column.getSize() - 1 && current[columnId] !== fit) {
          next = next === current ? { ...current } : next
          next[columnId] = fit
        }
      })
      return next
    })
  }, [actionColumnIds, data, effectiveDensity, isLoading, scrollNode])

  baseColumnWidthsRef.current = new Map(
    visibleLeafColumns.map((column) => [column.id, column.getSize()]),
  )
  renderedColumnWidthsRef.current = columnWidths
  const renderedColumnsWidth = Array.from(columnWidths.values()).reduce(
    (sum, width) => sum + width,
    0,
  )
  const fillerColumnWidth = Math.max(
    0,
    tableWidth - leadingSystemColumnsWidth - renderedColumnsWidth,
  )
  const visibleColumnCount = visibleLeafColumns.length || 1
  const scrollStyle = useMemo(
    () => createScrollStyle(height, maxHeight, scrollViewportWidth > 0),
    [height, maxHeight, scrollViewportWidth],
  )
  const normalizedEmptyText = typeof emptyText === 'string' ? t(emptyText) : emptyText
  const currentRows = table.getRowModel().rows
  const isEmpty = !isLoading && currentRows.length === 0

  // Prop-firewall for `onRowClick`: keeps row callback identity constant across
  // inline parent arrows while preserving exact clickable/non-clickable state.
  const onRowClickRef = useRef(onRowClick)
  onRowClickRef.current = onRowClick
  const hasRowClick = Boolean(onRowClick)
  const stableOnRowClick = useMemo(
    () => (hasRowClick ? (row: TData) => onRowClickRef.current?.(row) : undefined),
    [hasRowClick],
  )

  const renderExpandedRowRef = useRef(renderExpandedRow)
  renderExpandedRowRef.current = renderExpandedRow
  const getRowCanExpandRef = useRef(getRowCanExpand)
  getRowCanExpandRef.current = getRowCanExpand
  const expandConfig = useMemo(
    () =>
      isExpandable
        ? {
            canExpandRow: (row: TData) => getRowCanExpandRef.current?.(row) ?? true,
            collapseLabel: expandLabels.collapseRow,
            expandLabel: expandLabels.expandRow,
            onToggleRow: toggleExpandedRow,
            renderExpandedRow: (row: TData) => renderExpandedRowRef.current?.(row) ?? null,
            renderExpandToggle,
          }
        : undefined,
    [
      expandLabels.collapseRow,
      expandLabels.expandRow,
      isExpandable,
      toggleExpandedRow,
      renderExpandToggle,
    ],
  )

  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const defaultSelectRowLabel = useMemo(() => t('Обрати рядок'), [t])
  const defaultSelectAllLabel = useMemo(() => t('Обрати всі рядки'), [t])
  const selectionConfig = useMemo<DataTableSelectionConfig<TData> | undefined>(
    () =>
      isSelectable
        ? {
            isRowSelectable: (row: TData) => selectionRef.current?.isRowSelectable?.(row) ?? true,
            onToggleRow: (row: TData, rowId: string, checked: boolean) => {
              selectionRef.current?.onToggleRow(row, rowId, checked)
            },
            selectRowLabel: (row: TData) =>
              selectionRef.current?.selectRowLabel?.(row) ?? defaultSelectRowLabel,
          }
        : undefined,
    [defaultSelectRowLabel, isSelectable],
  )

  const headerSelectionState = useMemo(() => {
    if (!selection || !selection.onToggleAll) {
      return null
    }
    const selectableRows = currentRows.filter(
      (row) => selection.isRowSelectable?.(row.original) ?? true,
    )
    const selectedCount = selectableRows.reduce(
      (count, row) => count + (selection.selectedRowIds.has(row.id) ? 1 : 0),
      0,
    )
    const allSelected = selectableRows.length > 0 && selectedCount === selectableRows.length
    const indeterminate = selectedCount > 0 && selectedCount < selectableRows.length
    return {
      allSelected,
      disabled: selectableRows.length === 0,
      indeterminate,
      label: selection.selectAllLabel ?? defaultSelectAllLabel,
      selectableOriginals: selectableRows.map((row) => row.original),
    }
  }, [currentRows, defaultSelectAllLabel, selection])

  function pinGroupOf(columnId: string): 'left' | 'right' | 'center' {
    if ((normalizedLayout.columnPinning.left ?? []).includes(columnId)) {
      return 'left'
    }

    if ((normalizedLayout.columnPinning.right ?? []).includes(columnId)) {
      return 'right'
    }

    return 'center'
  }

  const collisionDetection: CollisionDetection = (args) => {
    const activeGroup = pinGroupOf(String(args.active.id))

    return closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (container) => pinGroupOf(String(container.id)) === activeGroup,
      ),
    })
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    if (!over || active.id === over.id) {
      return
    }

    const activeId = String(active.id)
    const overId = String(over.id)
    const activeGroup = pinGroupOf(activeId)

    if (activeGroup !== 'center' && pinGroupOf(overId) === activeGroup) {
      handleColumnPinningChange((currentPinning) => {
        const pinned = currentPinning[activeGroup] ?? []
        const activeIndex = pinned.indexOf(activeId)
        const overIndex = pinned.indexOf(overId)

        if (activeIndex === -1 || overIndex === -1) {
          return currentPinning
        }

        return { ...currentPinning, [activeGroup]: arrayMove(pinned, activeIndex, overIndex) }
      })
      return
    }

    handleColumnOrderChange((currentOrder) => {
      const activeIndex = currentOrder.indexOf(activeId)
      const overIndex = currentOrder.indexOf(overId)

      if (activeIndex === -1 || overIndex === -1) {
        return currentOrder
      }

      return arrayMove(currentOrder, activeIndex, overIndex)
    })
  }

  function handleResetLayout() {
    clearDataTableLayout(layoutKey)
    setLayout(createDefaultDataTableLayout(columnIds, effectiveDefaultLayout))
  }

  const toolbarNode =
    showToolbar && (showLayoutControls || toolbarLeft || toolbarRight) ? (
      <DataTableToolbar
        columnTitles={columnTitles}
        density={effectiveDensity}
        isColumnDragActive={isColumnDragActive}
        labels={labels}
        showLayoutControls={showLayoutControls}
        showDensityToggle={showDensityToggle && (controlledDensity === undefined || onDensityChange !== undefined)}
        table={table}
        toolbarLeft={toolbarLeft}
        toolbarRight={toolbarRight}
        onDensityChange={handleDensityChange}
        onResetLayout={handleResetLayout}
      />
    ) : null

  return (
    <div className={`data-table data-table-density-${effectiveDensity}`} data-sticky-horizontal-scrollbar={stickyHorizontalScrollbar || undefined}>
      {portalToolbar ? null : toolbarNode}
      {portalToolbar && toolbarPortalTarget && toolbarNode
        ? createPortal(toolbarNode, toolbarPortalTarget)
        : null}

      <div ref={setScrollNode} className="data-table-scroll" style={scrollStyle}
        role={scrollRegionLabel ? 'region' : undefined} aria-label={scrollRegionLabel} tabIndex={scrollRegionLabel ? 0 : undefined}>
        <DndContext
          collisionDetection={collisionDetection}
          modifiers={DND_MODIFIERS}
          sensors={sensors}
          onDragStart={() => setIsColumnDragActive(true)}
          onDragCancel={() => setIsColumnDragActive(false)}
          onDragEnd={(event) => {
            setIsColumnDragActive(false)
            handleDragEnd(event)
          }}
        >
          <Table
            className="data-table-table"
            highlightOnHover={false}
            style={{ minWidth: minWidth + leadingSystemColumnsWidth, width: tableWidth }}
            withTableBorder={false}
          >
            <colgroup>
              {isExpandable ? (
                <col style={{ width: EXPAND_COLUMN_WIDTH }} />
              ) : null}
              {isSelectable ? (
                <col style={{ width: SELECT_COLUMN_WIDTH }} />
              ) : null}
              {firstHeaderGroupColumns.leading.map((header) => (
                <col
                  key={header.id}
                  style={{
                    width: columnWidths.get(header.column.id) ?? header.column.getSize(),
                  }}
                />
              ))}
              {fillerColumnWidth > 0 ? (
                <col style={{ width: fillerColumnWidth }} />
              ) : null}
              {firstHeaderGroupColumns.rightPinned.map((header) => (
                <col
                  key={header.id}
                  style={{
                    width: columnWidths.get(header.column.id) ?? header.column.getSize(),
                  }}
                />
              ))}
            </colgroup>
            <Table.Thead>
              {headerGroups.map((headerGroup) => (
                <DataTableHeaderRow
                  key={headerGroup.id}
                  canHideColumns={hasLayoutRecoveryToolbar}
                  columnWidths={columnWidths}
                  expandColumnWidth={expandColumnWidth}
                  fillerColumnWidth={fillerColumnWidth}
                  fillColumnId={fillColumnId}
                  headerGroupId={headerGroup.id}
                  headerSelectionState={headerSelectionState}
                  headers={headerGroup.headers}
                  isColumnDragActive={isColumnDragActive}
                  isExpandable={isExpandable}
                  isSelectable={isSelectable}
                  labels={labels}
                  leadingSystemColumnsWidth={leadingSystemColumnsWidth}
                  onToggleAll={(checked) => {
                    if (headerSelectionState && selection?.onToggleAll) {
                      selection.onToggleAll(headerSelectionState.selectableOriginals, checked)
                    }
                  }}
                  pinnedOffsets={pinnedOffsets}
                  selectColumnWidth={selectColumnWidth}
                  showLayoutControls={showLayoutControls}
                />
              ))}
            </Table.Thead>
            <DataTableBody
              columnWidths={columnWidths}
              density={effectiveDensity}
              expand={expandConfig}
              expandedRowIds={expandedRowIds}
              fillerColumnWidth={fillerColumnWidth}
              fillColumnId={fillColumnId}
              isLoading={isLoading && (!shouldFillAvailableWidth || scrollViewportWidth > 0)}
              overscan={overscan}
              pinnedLeftOffset={leadingSystemColumnsWidth}
              pinnedOffsets={pinnedOffsets}
              scrollElement={scrollNode}
              selectLeftOffset={expandColumnWidth}
              selectedRowIds={selection?.selectedRowIds}
              selection={selectionConfig}
              table={table}
              virtualize={virtualize}
              visibleColumnCount={visibleColumnCount}
              onRowClick={stableOnRowClick}
              rowClassName={rowClassName}
              renderFullWidthRow={renderFullWidthRow}
            />
            {summaryCells && !isLoading && (
              <Table.Tfoot>
                <Table.Tr>
                  {isExpandable && <Table.Td />}
                  {isSelectable && <Table.Td />}
                  {[
                    ...firstHeaderGroupColumns.leading,
                    ...(fillerColumnWidth > 0 ? [null] : []),
                    ...firstHeaderGroupColumns.rightPinned,
                  ].map((header) => header ? (
                    <Table.Td
                      key={header.column.id}
                      className={(header.column.columnDef.meta as DataTableColumnMeta | undefined)?.numeric ? 'data-table-numeric-cell' : undefined}
                      style={{
                        ...getPinnedStyle(header.column, 1, leadingSystemColumnsWidth, pinnedOffsets),
                        textAlign: (header.column.columnDef.meta as DataTableColumnMeta | undefined)?.align ?? 'left',
                        fontWeight: 700,
                      }}
                    >
                      {summaryCells[header.column.id]}
                    </Table.Td>
                  ) : <Table.Td key="summary-filler" aria-hidden />)}
                </Table.Tr>
              </Table.Tfoot>
            )}
          </Table>
        </DndContext>
        {isEmpty ? (
          <div
            className="data-table-empty"
            style={{ width: scrollViewportWidth ? `${scrollViewportWidth}px` : '100%' }}
          >
            <div className="data-table-empty-content">
              {normalizedEmptyText ?? labels.noData}
            </div>
          </div>
        ) : null}
      </div>
      {stickyHorizontalScrollbar ? <DataTableStickyScrollbar scrollElement={scrollNode} /> : null}
      {footer ? <div className="data-table-footer">{footer}</div> : null}
    </div>
  )
}

function DataTableHeaderRow<TData>({
  canHideColumns,
  columnWidths,
  expandColumnWidth,
  fillerColumnWidth,
  fillColumnId,
  headerGroupId,
  headerSelectionState,
  headers,
  isColumnDragActive,
  isExpandable,
  isSelectable,
  labels,
  leadingSystemColumnsWidth,
  onToggleAll,
  pinnedOffsets,
  selectColumnWidth,
  showLayoutControls,
}: {
  canHideColumns: boolean
  columnWidths: ReadonlyMap<string, number>
  expandColumnWidth: number
  fillerColumnWidth: number
  fillColumnId?: string
  headerGroupId: string
  headerSelectionState: {
    allSelected: boolean
    disabled: boolean
    indeterminate: boolean
    label: string
    selectableOriginals: TData[]
  } | null
  headers: Header<TData, unknown>[]
  isColumnDragActive: boolean
  isExpandable: boolean
  isSelectable: boolean
  labels: Required<DataTableLabels>
  leadingSystemColumnsWidth: number
  onToggleAll: (checked: boolean) => void
  pinnedOffsets: PinnedColumnOffsets
  selectColumnWidth: number
  showLayoutControls: boolean
}) {
  const { leading, rightPinned } = splitRightPinnedHeaders(headers)
  const sortableItems = useMemo(
    () => headers.map((header) => header.column.id),
    [headers],
  )

  function renderHeader(header: Header<TData, unknown>) {
    const pinned = header.column.getIsPinned()

    return (
      <DataTableHeaderCell
        key={header.id}
        canHideColumns={canHideColumns}
        columnWidth={columnWidths.get(header.column.id) ?? header.getSize()}
        header={header}
        isColumnDragActive={isColumnDragActive}
        isFillColumn={header.column.id === fillColumnId}
        isResizing={header.column.getIsResizing()}
        labels={labels}
        pinned={pinned}
        pinnedLeftPx={
          pinned === 'left'
            ? (pinnedOffsets.left.get(header.column.id) ?? Math.round(header.column.getStart('left'))) + leadingSystemColumnsWidth
            : undefined
        }
        pinnedRightPx={
          pinned === 'right'
            ? (pinnedOffsets.right.get(header.column.id) ?? Math.round(header.column.getAfter('right')))
            : undefined
        }
        showLayoutControls={showLayoutControls}
        sorted={header.column.getIsSorted()}
      />
    )
  }

  return (
    <Table.Tr key={headerGroupId}>
      {isExpandable ? (
        <Table.Th
          aria-hidden
          className="data-table-th data-table-expand-th"
          style={{ width: expandColumnWidth, minWidth: expandColumnWidth }}
        />
      ) : null}
      {isSelectable ? (
        <Table.Th
          className="data-table-th data-table-select-th"
          style={{
            left: `${expandColumnWidth}px`,
            minWidth: selectColumnWidth,
            width: selectColumnWidth,
          }}
        >
          {headerSelectionState ? (
            <Checkbox
              aria-label={headerSelectionState.label}
              checked={headerSelectionState.allSelected}
              disabled={headerSelectionState.disabled}
              indeterminate={headerSelectionState.indeterminate}
              size="xs"
              onChange={(event) => onToggleAll(event.currentTarget.checked)}
            />
          ) : null}
        </Table.Th>
      ) : null}
      <SortableContext
        items={sortableItems}
        strategy={horizontalListSortingStrategy}
      >
        {leading.map(renderHeader)}
        {fillerColumnWidth > 0 ? (
          <Table.Th
            aria-hidden
            className="data-table-th data-table-filler-th"
            style={{ width: fillerColumnWidth, minWidth: fillerColumnWidth }}
          />
        ) : null}
        {rightPinned.map(renderHeader)}
      </SortableContext>
    </Table.Tr>
  )
}

function splitRightPinnedHeaders<TData>(headers: Header<TData, unknown>[]) {
  const leading: Header<TData, unknown>[] = []
  const rightPinned: Header<TData, unknown>[] = []

  headers.forEach((header) => {
    if (header.column.getIsPinned() === 'right') {
      rightPinned.push(header)
    } else {
      leading.push(header)
    }
  })

  return { leading, rightPinned }
}

function createScrollStyle(
  height?: string | number,
  maxHeight?: string | number,
  isMeasured = true,
): CSSProperties {
  const measurementStyle: CSSProperties = isMeasured ? {} : { visibility: 'hidden' }

  if (height !== undefined) {
    return { ...measurementStyle, height }
  }

  if (maxHeight !== undefined) {
    return { ...measurementStyle, maxHeight }
  }

  return measurementStyle
}

function resolveStateUpdater<TValue>(
  updater: TValue | ((currentValue: TValue) => TValue),
  currentValue: TValue,
) {
  return typeof updater === 'function'
    ? (updater as (currentValue: TValue) => TValue)(currentValue)
    : updater
}

function normalizeLayoutVersion(layoutVersion?: number | string) {
  return layoutVersion === undefined ? undefined : String(layoutVersion)
}

function createExpandColumnLabels(
  t: TranslateFunction,
  labelsOverride?: DataTableExpandColumnLabels,
): Required<DataTableExpandColumnLabels> {
  return {
    collapseRow: labelsOverride?.collapseRow ?? t('Згорнути рядок'),
    expandRow: labelsOverride?.expandRow ?? t('Розгорнути рядок'),
  }
}

function createDefaultLabels(t: TranslateFunction): Required<DataTableLabels> {
  return {
    columns: t('Колонки'),
    compactDensity: t('Компактно'),
    density: t('Висота рядків'),
    dragColumn: t('Перетягнути колонку'),
    emptyValue: '—',
    hideColumn: t('Приховати колонку'),
    loadingData: t('Завантаження даних'),
    no: t('Ні'),
    noData: t('Даних не знайдено'),
    normalDensity: t('Стандартно'),
    pinnedColumn: t('Закріплена колонка'),
    pinLeft: t('Закріпити зліва'),
    pinRight: t('Закріпити справа'),
    resizeColumn: t('Змінити ширину колонки'),
    resetLayout: t('Скинути вигляд'),
    sortAscending: t('Сортувати за зростанням'),
    sortDescending: t('Сортувати за спаданням'),
    unpin: t('Відкріпити'),
    yes: t('Так'),
  }
}

function formatCellValue(value: unknown, labels: Required<DataTableLabels>) {
  if (value === null || value === undefined || value === '') {
    return labels.emptyValue
  }

  if (typeof value === 'boolean') {
    return value ? labels.yes : labels.no
  }

  return String(value)
}
