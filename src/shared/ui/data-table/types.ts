import type { ReactElement, ReactNode } from 'react'
import type {
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingState,
  PaginationState,
  SortingState,
  VisibilityState,
} from '@tanstack/react-table'

export type DataTableSortingState = SortingState
export type DataTableDensity = 'compact' | 'normal'
export type DataTableVisibleColumn = { id: string; width: number }
export type DataTableDefaultLayout = {
  columnOrder?: ColumnOrderState
  columnVisibility?: VisibilityState
  columnPinning?: ColumnPinningState
  columnSizing?: ColumnSizingState
  density?: DataTableDensity
}

export type DataTableColumn<TData> = {
  id: string
  header: ReactNode
  accessor?: (row: TData) => unknown
  cell?: (row: TData) => ReactNode
  width?: number
  minWidth?: number
  maxWidth?: number
  align?: 'left' | 'center' | 'right'
  className?: string
  /**
   * Uses the shared tabular mono font for the cell value. When omitted,
   * DataTable infers monetary and currency columns from their header and id.
   * Set to false for categorical columns whose names contain monetary terms
   * (for example, "Тип ціни" or "Статус оплати").
   */
  numeric?: boolean
  /** Preferred stretch target when DataTable is allowed to grow a data column. */
  fill?: boolean
  /** Marks a column as row controls. Row-control columns are merged and fixed at the far right. */
  rowActions?: boolean
  enableSorting?: boolean
  enableHiding?: boolean
  enablePinning?: boolean
  enableReorder?: boolean
  enableResizing?: boolean
}

export type DataTableLabels = {
  columns?: string
  dragColumn?: string
  compactDensity?: string
  density?: string
  hideColumn?: string
  loadingData?: string
  noData?: string
  normalDensity?: string
  pinnedColumn?: string
  pinLeft?: string
  pinRight?: string
  resizeColumn?: string
  resetLayout?: string
  sortAscending?: string
  sortDescending?: string
  unpin?: string
  emptyValue?: string
  no?: string
  yes?: string
}

export type DataTableSelection<TData> = {
  selectedRowIds: ReadonlySet<string>
  onToggleRow: (row: TData, rowId: string, checked: boolean) => void
  onToggleAll?: (rows: TData[], checked: boolean) => void
  isRowSelectable?: (row: TData) => boolean
  selectAllLabel?: string
  selectRowLabel?: (row: TData) => string
}

export type DataTableProps<TData> = {
  columns: DataTableColumn<TData>[]
  data: TData[]
  tableId: string
  defaultLayout?: DataTableDefaultLayout
  layoutVersion?: number | string
  getRowId?: (row: TData, index: number) => string
  isLoading?: boolean
  /** Names the keyboard-focusable scrolling region when supplied. */
  scrollRegionLabel?: string
  minWidth?: number
  /** When true, one content column stretches to fill the viewport. Defaults to true; pass false for an intentional fixed-width table. */
  fillAvailableWidth?: boolean
  /** Spreads the extra viewport width across regular columns instead of growing a single fill column. */
  distributeAvailableWidth?: boolean
  height?: string | number
  maxHeight?: string | number
  emptyText?: ReactNode
  loadingText?: ReactNode
  labels?: DataTableLabels
  showLayoutControls?: boolean
  /** Hides the toolbar without disabling layout controls in column headers. Defaults to true. */
  showToolbar?: boolean
  /** Allows table columns to be pinned left/right. Defaults to true. */
  enablePinning?: boolean
  /** Shows a built-in compact/normal density toggle in the toolbar. Defaults to true. */
  showDensityToggle?: boolean
  /** Controlled row density. When set, overrides the stored/default layout density. */
  density?: DataTableDensity
  onDensityChange?: (density: DataTableDensity) => void
  onVisibleColumnsChange?: (columns: DataTableVisibleColumn[]) => void
  toolbarLeft?: ReactNode
  toolbarRight?: ReactNode
  footer?: ReactNode
  /** Summary cells keyed by column ID, aligned with visible/reordered columns. */
  summaryCells?: Record<string, ReactNode>
  /** Render the toolbar into this element (via portal) instead of inline above the
   *  table — used to lift the columns/density controls into a page's own toolbar. */
  toolbarPortalTarget?: Element | null
  stickyHorizontalScrollbar?: boolean
  onRowClick?: (row: TData) => void
  rowClassName?: (row: TData) => string | undefined
  /** First-class row selection state so checkbox toggles only re-render the affected row. */
  selection?: DataTableSelection<TData>
  /** Enables automatic row virtualization when row count exceeds threshold and scroll container has bounded height. Defaults to true. */
  virtualize?: boolean
  /** Extra rows rendered above and below the visible scroll window when virtualized. Defaults to 12. */
  overscan?: number
  /** Groups and inline states may span the visible columns. Return null for a regular row. */
  renderFullWidthRow?: (row: TData) => ReactElement | null
  manualSorting?: boolean
  sorting?: DataTableSortingState
  onSortingChange?: (sorting: DataTableSortingState) => void
  /** Optional controlled client pagination, applied after sorting. The caller owns page changes and resets; pageIndex is zero-based. */
  pagination?: PaginationState
  renderExpandedRow?: (row: TData) => ReactNode
  getRowCanExpand?: (row: TData) => boolean
  getRowDefaultExpanded?: (row: TData) => boolean
  expandColumnLabels?: DataTableExpandColumnLabels
  /** Optional expansion control. Keep its label, expanded state, and click handling accessible. */
  renderExpandToggle?: (options: DataTableExpandToggleOptions) => ReactNode
}

export type DataTableExpandToggleOptions = {
  isExpanded: boolean
  label: string
  onToggle: () => void
}

export type DataTableExpandColumnLabels = {
  collapseRow?: string
  expandRow?: string
}

export type DataTableColumnMeta = {
  align?: 'left' | 'center' | 'right'
  className?: string
  enableReorder?: boolean
  fill?: boolean
  numeric?: boolean
}
