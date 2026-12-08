import { Alert, Text } from '@mantine/core'
import { useVirtualizer } from '@tanstack/react-virtual'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { PartialCoverageLine } from '../../../shared/ui/product-movement-history/PartialCoverageLine'
import { PhysicalQuantityExceptionLine } from '../../../shared/ui/product-movement-history/PhysicalQuantityExceptionNotice'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  CURRENT_VPARIVANIE_PRODUCT_CAPTIONS,
  CURRENT_VPARIVANIE_PRODUCT_FIELDS,
  currentVparivanieQuantityText,
} from '../data/currentVparivanie'
import { currentVparivanieSecondTier } from '../data/currentVparivanieColumns'
import {
  isNegativePreviewScalar,
  isPartialColumnWindow,
  isZeroPreviewScalar,
  previewAmountText,
  previewBlanksZero,
  previewCaptionText,
  previewCellText,
  previewColumnWindow,
  previewNegativeRed,
  previewNumberText,
  previewSharedNames,
  type CurrentVparivanieProduct,
  type NativeReportPreview,
  type NativeReportPreviewAxis,
  type NativeReportPreviewCell,
  type NativeReportPreviewFilter,
  type NativeReportPreviewScalar,
} from '../data/nativeReportPreview'
import {
  QUANTITY_BREAKDOWN_PROVENANCE,
  isNegativeSingleUnitQuantity,
  isSingleUnitQuantity,
  quantityBreakdownText,
} from '../data/quantityBreakdown'
import { reportAxisCaption, type ReportCaptionAxisSchema } from '../data/reportAxisCaption'
import { deskCount, deskRowsText } from '../data/reportCountPresentation'
import { compactMeasureCaptions, isMeasureOnlyColumnSchema } from '../data/reportMeasureHeading'
import {
  effectiveConstructorNumberPresentation,
  formatReportDecimal,
  formatReportQuantity,
  moneyScaleLabel,
  reportValueUnit,
} from '../data/reportNumberPresentation'
import { reportQuantityExplanations } from '../data/reportQuantityExplanations'
import { columnWindowText } from '../data/reportWideColumns'
import { reportQuantityColumns, reportQuantityValue } from '../data/reportQuantityColumns'
import type { SalesConstructorProfile } from '../data/salesConstructorProfiles'
import {
  settlementAttributeText,
  type SettlementCounterpartyAttribute,
} from '../data/settlementSourceAttributes'
import { workbookAttributeText, type WorkbookRow } from '../data/workbookPreview'
import { CurrentProductGroupsValue } from './CurrentProductGroupsValue'
import './report-inline-preview.css'
import { ReportTableScrollArea } from './ReportTableScrollArea'

const UNCONFIRMED_CURRENCY_PROVENANCE = 'unconfirmedCurrency'
const WIDE_ROW_HEADER_REM = 12
const VIRTUALIZE_PREVIEW_ROW_THRESHOLD = 60
const ESTIMATED_PREVIEW_ROW_HEIGHT = 34
const PREVIEW_OVERSCAN = 16

type HeaderSlot = {
  header: string
  index: number
  level?: number
  article?: boolean
  tree?: boolean
}
type PreviewTotalGroup = NonNullable<NativeReportPreview['Totals']>['Groups'][number]
type PreviewBodyItem =
  | {
      kind: 'group-total'
      key: string
      group: PreviewTotalGroup
      firstRow: NativeReportPreviewAxis
    }
  | {
      kind: 'data'
      key: string
      row: NativeReportPreviewAxis
      rowIndex: number
    }

const HIERARCHICAL_ROW_SOURCES: ReadonlySet<string> = new Set([
  'NativeSalesNet',
  'NativePurchases',
  'NativeDayOrganizationGrossProfit',
  'NativeSupplierGrossProfit',
  'NativeCashPeriod',
  'NativeSettlementPeriod',
  'NativeSalesByResponsibles',
  'NativeCustomerGroupComparison',
  'NativeStockPeriod',
  'NativePriceComparison',
  'NativeStockCurrent',
  'NativeStockPlacements',
  'NativeStockReservations',
  'NativeStockLotsCurrent',
  'NativeStockAgreementValuation',
])

const isSaleDocumentSchema = (schema: ReportCaptionAxisSchema | undefined) =>
  schema?.Identity === 'SaleDocument' || schema?.Caption?.trim() === 'Документ продажу'

const isSaleReturnDocumentSchema = (schema: ReportCaptionAxisSchema | undefined) =>
  schema?.Identity === 'SaleReturnDocument' || schema?.Caption?.trim() === 'Повернення від клієнта'

const isEmptyReturnAxisValue = (
  value: NativeReportPreviewAxis['Values'][number] | undefined,
  caption?: string,
) => {
  if (!value) return true
  if (value.Identity?.Kind === 'null') return true
  const raw = (caption ?? value.Caption ?? '').trim()
  return raw === '' || raw === 'Без повернення'
}

export const ReportInlinePreview = memo(function ReportInlinePreview({
  preview,
  embedded = false,
  showPageNote = true,
  previewReportProfile,
}: {
  preview: NativeReportPreview
  embedded?: boolean
  showPageNote?: boolean
  previewReportProfile?: SalesConstructorProfile
}) {
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const [hasViewportHeight, setHasViewportHeight] = useState(false)

  const handleViewportRef = useCallback((node: HTMLDivElement | null) => {
    setScrollElement(node)
    setHasViewportHeight(Boolean(node && node.clientHeight > 0))
  }, [])

  useEffect(() => {
    if (!scrollElement || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      setHasViewportHeight(scrollElement.clientHeight > 0)
    })
    observer.observe(scrollElement)
    return () => observer.disconnect()
  }, [scrollElement])

  const indexed = useMemo(() => {
    const cells = new Map(preview.Cells.map((cell) => [`${cell.RowSourceIndex}:${cell.ColumnSourceIndex}`, cell.Value]))
    const products = preview.CurrentVparivanieProducts
    const attributes = preview.SettlementCounterpartyAttributes
    const attributeRows = new Map(attributes?.Rows.map((row) => [row.RowSourceIndex, row]))
    const productRows = new Map(products?.Rows.map((row) => [row.RowSourceIndex, row]))
    const workbook = preview.WorkbookPresentation
    const workbookRows = new Map(workbook?.rows.map((row) => [row.rowSourceIndex, row]))
    const workbookFields = workbook?.fields ?? []
    const workbookColumns = workbookFields.filter((field) => field.placement === 'column')
    const inlineFields = workbookFields.filter((field) => field.placement === 'inline')
    const rowIdentityCaption = dimensionCaptions(preview.RowSchema, preview.Rows)
    const columnIdentityCaption = dimensionCaptions(preview.ColumnSchema, preview.Columns)
    const lastLevel = preview.RowSchema.length - 1
    const rowCaptions = preview.Rows.map((row) =>
      preview.RowSchema.map((_, index) =>
        workbookRowCaption(
          rowIdentityCaption(row, index),
          index === lastLevel,
          workbookRows.get(row.SourceIndex),
          workbookFields,
        ),
      ),
    )
    const rowCaptionsBySource = new Map<number, readonly string[]>()
    preview.Rows.forEach((row, rowIndex) => {
      rowCaptionsBySource.set(row.SourceIndex, rowCaptions[rowIndex])
    })
    const rowCaption = (row: NativeReportPreviewAxis, index: number) =>
      rowCaptionsBySource.get(row.SourceIndex)?.[index] ??
      workbookRowCaption(
        rowIdentityCaption(row, index),
        index === lastLevel,
        workbookRows.get(row.SourceIndex),
        workbookFields,
      )
    const sharedNames = preview.RowSchema.map((_, index) =>
      previewSharedNames(rowCaptions.map((captions) => captions[index])),
    )
    const amountColumns = new Set(
      preview.Columns.filter((column) => isAmountColumn(column)).map((column) => column.SourceIndex),
    )
    const semanticsByColumn = new Map(preview.valueSemantics?.map((item) => [item.columnSourceIndex, item.semantics]))
    const semanticsByMeasure = new Map(preview.valueSemantics?.map((item) => [item.columnSourceIndex, item.measureType]))
    return {
      amountColumns,
      attributeRows,
      attributes,
      cells,
      columnIdentityCaption,
      inlineFields,
      productRows,
      products,
      rowCaption,
      rowCaptions,
      semanticsByColumn,
      semanticsByMeasure,
      sharedNames,
      workbookColumns,
      workbookRows,
    }
  }, [preview])

  const {
    amountColumns,
    attributeRows,
    attributes,
    cells,
    columnIdentityCaption,
    inlineFields,
    productRows,
    products,
    rowCaption,
    rowCaptions,
    semanticsByColumn,
    semanticsByMeasure,
    sharedNames,
    workbookColumns,
    workbookRows,
  } = indexed

  const columns = useMemo(() => reportQuantityColumns(preview), [preview])
  const layout = useMemo(() => {
    const sharedGroup =
      !products &&
      preview.ColumnSchema[0]?.Identity === '$measureGroup' &&
      preview.Columns.length > 1 &&
      preview.Columns.every(
        (column) => column.Values.length > 1 && column.Values[0].Caption === preview.Columns[0].Values[0].Caption,
      )
    const hasCombinedSaleReturnLeaf =
      !products &&
      preview.RowSchema.length >= 2 &&
      isSaleDocumentSchema(preview.RowSchema[preview.RowSchema.length - 2]) &&
      isSaleReturnDocumentSchema(preview.RowSchema[preview.RowSchema.length - 1])
    const leafSchemaCount = hasCombinedSaleReturnLeaf ? 2 : 1
    const headerLevels = products ? 0 : Math.max(0, preview.RowSchema.length - leafSchemaCount)
    const hierarchicalRows =
      !products && HIERARCHICAL_ROW_SOURCES.has(preview.Request?.DataSource ?? '') && headerLevels > 0
    const columnDocumentLayout =
      !products && preview.Request?.DataSource === 'NativeSalesNet' && previewReportProfile !== undefined
    const documentLayout = !hierarchicalRows && columnDocumentLayout
    const totals = preview.Totals
    const rowPositions = new Map(preview.Rows.map((row, position) => [row.SourceIndex, position]))
    const groupTotals = new Map<number, PreviewTotalGroup[]>()
    const rawTotalGroups = totals?.Groups ?? []
    const totalGroups = hierarchicalRows
      ? rawTotalGroups.length > 0
        ? rawTotalGroups.filter((group) => group.Level < headerLevels)
        : preview.Rows.flatMap((row, rowIndex) => {
            const prevRow = rowIndex > 0 ? preview.Rows[rowIndex - 1] : null
            const created: PreviewTotalGroup[] = []
            let parentChanged = prevRow === null
            for (let level = 0; level < headerLevels; level += 1) {
              parentChanged =
                parentChanged ||
                (prevRow !== null &&
                  (rowCaptions[rowIndex][level] !== rowCaptions[rowIndex - 1][level] ||
                    articleText(row, level) !== articleText(prevRow, level) ||
                    (row.Values[level]?.Identity?.Value ?? '') !== (prevRow.Values[level]?.Identity?.Value ?? '')))
              if (parentChanged) {
                created.push({ Level: level, RowSourceIndex: row.SourceIndex, RowCount: 1, Values: [] })
              }
            }
            return created
          })
      : rawTotalGroups.filter((group) => group.Level < preview.RowSchema.length - 1)
    for (const group of totalGroups) {
      const anchor = documentLayout
        ? preview.Rows[Math.min(preview.Rows.length - 1, (rowPositions.get(group.RowSourceIndex) ?? 0) + group.RowCount - 1)]
            .SourceIndex
        : group.RowSourceIndex
      const next = [...(groupTotals.get(anchor) ?? []), group].sort((left, right) =>
        documentLayout ? right.Level - left.Level : left.Level - right.Level,
      )
      groupTotals.set(anchor, next)
    }

    const articleLevel = !products ? preview.RowSchema.findIndex((level) => Boolean(level.ArticleCaption)) : -1
    const hierarchicalHeaderNames = hierarchicalRows
      ? preview.RowSchema.slice(0, hasCombinedSaleReturnLeaf ? -1 : undefined)
          .map((level, index) => {
            const baseCaption = level.Caption || `Рівень ${index + 1}`
            if (index === preview.RowSchema.length - leafSchemaCount && inlineFields.length > 0) {
              return [baseCaption, ...inlineFields.map((field) => field.caption)].join(', ')
            }
            return baseCaption
          })
          .filter(Boolean)
      : []

    const slots: HeaderSlot[] = products
      ? CURRENT_VPARIVANIE_PRODUCT_CAPTIONS.map((header, index) => ({ header, index }))
      : hierarchicalRows
        ? [
            {
              header: hierarchicalHeaderNames.join(' / '),
              index: preview.RowSchema.length - 1,
              level: headerLevels,
              tree: true,
            },
            ...(articleLevel >= 0
              ? [
                  {
                    header: preview.RowSchema[articleLevel].ArticleCaption!,
                    index: articleLevel,
                    level: articleLevel,
                    article: true,
                  },
                ]
              : []),
            ...[...(attributes ? ['Основний менеджер покупця', 'Код по региону'] : []), ...workbookColumns.map((field) => field.caption)].map(
              (header, extra) => ({ header, index: preview.RowSchema.length + extra }),
            ),
          ]
        : [
            ...preview.RowSchema.flatMap((level, index) => [
              {
                header: [
                  level.Caption || `Рівень ${index + 1}`,
                  ...(index === preview.RowSchema.length - 1 ? inlineFields.map((field) => field.caption) : []),
                ].join(', '),
                index,
                level: index,
              },
              ...(level.ArticleCaption ? [{ header: level.ArticleCaption, index, level: index, article: true }] : []),
            ]),
            ...[...(attributes ? ['Основний менеджер покупця', 'Код по региону'] : []), ...workbookColumns.map((field) => field.caption)].map(
              (header, extra) => ({ header, index: preview.RowSchema.length + extra }),
            ),
          ]
    const rowHeaders = slots.map((slot) => slot.header)
    const levelCount = products ? 0 : preview.RowSchema.length
    const totalledLevels = new Set(totalGroups.map((group) => group.Level))

    const sourcePaths = preview.Columns.map((column) =>
      documentMeasurePath(
        preview.Request?.DataSource,
        semanticsByMeasure.get(column.SourceIndex),
        (products ? column.Values.slice(0, 1) : sharedGroup ? column.Values.slice(1) : column.Values)
          .map((value, index) =>
            value.Identity?.Value === 'analysis:na' ? '' : sharedGroup ? value.Caption : columnIdentityCaption(column, index),
          )
          .filter(Boolean),
      ).filter((caption, index, path) => index === 0 || caption !== path[index - 1]),
    )
    const columnPaths = columns.map(({ position, unit }) => {
      const path = sourcePaths[position]
      if (unit === undefined) return path
      const hasMeasureGroup = columnDocumentLayout && !sharedGroup && preview.ColumnSchema.at(-2)?.Identity === '$measureGroup'
        && path.at(-2) === preview.Columns[position].Values.at(-2)?.Caption
      return [...(hasMeasureGroup && path.length > 1 ? path.slice(0, -1) : path), unit ?? 'без одиниці']
    })
    const tiers =
      products ||
      !columnPaths.some(
        (path, position) =>
          position > 0 &&
          path.length > 1 &&
          columnPaths[position - 1].length > 1 &&
          path[0] === columnPaths[position - 1][0],
      )
        ? 1
        : Math.max(1, ...columnPaths.map((path) => path.length))
    const compactCaptions =
      tiers === 1 && !products && isMeasureOnlyColumnSchema(preview.ColumnSchema)
        ? compactMeasureCaptions(columnPaths)
        : null

    const repeated: boolean[][] = new Array(preview.Rows.length)
    for (let rowIndex = 0; rowIndex < preview.Rows.length; rowIndex += 1) {
      const row = preview.Rows[rowIndex]
      const prevRow = rowIndex > 0 ? preview.Rows[rowIndex - 1] : null
      const levelRepeated = new Array<boolean>(preview.RowSchema.length)
      let samePrefix = prevRow !== null
      for (let level = 0; level < preview.RowSchema.length; level += 1) {
        if (samePrefix && prevRow) {
          samePrefix =
            rowCaptions[rowIndex][level] === rowCaptions[rowIndex - 1][level] &&
            articleText(row, level) === articleText(prevRow, level)
        }
        levelRepeated[level] = level < levelCount - 1 && (totalledLevels.has(level) || samePrefix)
      }
      repeated[rowIndex] = levelRepeated
    }

    const organizationLevels = new Set<number>()
    if (!products) {
      preview.RowSchema.forEach((schema, index) => {
        if (/^(Організація|Организация|Організація партії)$/iu.test(schema?.Caption?.trim() ?? '')) {
          organizationLevels.add(index)
        }
      })
    }

    const bodyItems: PreviewBodyItem[] = []
    for (let rowIndex = 0; rowIndex < preview.Rows.length; rowIndex += 1) {
      const row = preview.Rows[rowIndex]
      const groups = groupTotals.get(row.SourceIndex)
      if (!documentLayout && groups) {
        for (const group of groups) {
          const firstRow = preview.Rows[rowPositions.get(group.RowSourceIndex) ?? 0] ?? row
          bodyItems.push({
            kind: 'group-total',
            key: `group-${group.Level}-${group.RowSourceIndex}`,
            group,
            firstRow,
          })
        }
      }
      bodyItems.push({
        kind: 'data',
        key: `row-${row.SourceIndex}`,
        row,
        rowIndex,
      })
      if (documentLayout && groups) {
        for (const group of groups) {
          const firstRow = preview.Rows[rowPositions.get(group.RowSourceIndex) ?? 0] ?? row
          bodyItems.push({
            kind: 'group-total',
            key: `group-${group.Level}-${group.RowSourceIndex}`,
            group,
            firstRow,
          })
        }
      }
    }

    return {
      articleLevel,
      bodyItems,
      columnDocumentLayout,
      columnPaths,
      compactCaptions,
      hasCombinedSaleReturnLeaf,
      headerLevels,
      hierarchicalRows,
      levelCount,
      organizationLevels,
      repeated,
      rowHeaders,
      slots,
      tiers,
    }
  }, [
    attributes,
    columnIdentityCaption,
    columns,
    inlineFields,
    preview,
    previewReportProfile,
    products,
    rowCaptions,
    semanticsByMeasure,
    workbookColumns,
  ])

  const {
    articleLevel,
    bodyItems,
    columnDocumentLayout,
    columnPaths,
    compactCaptions,
    hasCombinedSaleReturnLeaf,
    headerLevels,
    hierarchicalRows,
    levelCount,
    organizationLevels,
    repeated,
    rowHeaders,
    slots,
    tiers,
  } = layout

  const quantityExplanations = useMemo(
    () => reportQuantityExplanations(preview, previewReportProfile),
    [preview, previewReportProfile],
  )
  const numberPresentation = effectiveConstructorNumberPresentation(
    preview.Request?.DataSource,
    previewReportProfile,
    preview.numberPresentation,
  )
  const blanksZero = previewBlanksZero(preview.Request?.DataSource)
  const negativeRed = preview.constructorPresentation?.negativeRed ?? previewNegativeRed(preview.Request?.DataSource)
  const valueClass = (value: NativeReportPreviewScalar | undefined) =>
    value?.Provenance === UNCONFIRMED_CURRENCY_PROVENANCE
      ? 'is-unknown'
      : isQuantityBreakdown(value)
        ? isSingleUnitQuantity(value!.Value!)
          ? negativeRed && isNegativeSingleUnitQuantity(value!.Value!)
            ? 'is-negative'
            : undefined
          : 'is-quantity-breakdown'
        : negativeRed && isNegativePreviewScalar(value)
          ? 'is-negative'
          : undefined
  const totals = preview.Totals
  const grandTotals = preview.constructorPresentation?.grandTotals !== false
  const groupPathLabels = !products && preview.Request?.DataSource === 'NativeSupplierGrossProfit'
  const valueText = (value: NativeReportPreviewScalar | undefined, columnSourceIndex: number) =>
    value?.Kind === 'null'
      ? '—'
      : isQuantityBreakdown(value)
        ? quantityBreakdownText(value!.Value!)
        : blanksZero && isZeroPreviewScalar(value)
          ? ''
          : (numberPresentation || value?.Provenance === 'quantityPart') &&
              semanticsByColumn.has(columnSourceIndex) &&
              value?.Kind === 'decimal' &&
              typeof value.Value === 'string'
            ? formatReportDecimal(
                value.Value,
                value.Provenance === 'quantityPart'
                  ? { ...semanticsByColumn.get(columnSourceIndex)!, defaultDecimalPlaces: 8, defaultMinimumDecimalPlaces: 0 }
                  : semanticsByColumn.get(columnSourceIndex)!,
                numberPresentation ?? { version: 1, moneyScale: 1 },
              )
            : products && value?.Kind === 'decimal' && typeof value.Value === 'string'
              ? previewNumberText(currentVparivanieQuantityText(value.Value))
              : value?.Kind === 'decimal' && typeof value.Value === 'string'
                ? formatReportQuantity(value.Value, semanticsByColumn.get(columnSourceIndex)) ??
                  (amountColumns.has(columnSourceIndex) ? previewAmountText(value.Value) : previewCellText(value))
                : previewCellText(value)
  const quantityDescription = (value: NativeReportPreviewScalar | undefined, column: number) =>
    value?.Kind === 'null' ? quantityExplanations.get(column) : undefined
  const totalCells = (values: NativeReportPreviewCell[]) => {
    const byColumn = new Map(values.map((cell) => [cell.ColumnSourceIndex, cell.Value]))
    return columns.map((display) => {
      const column = display.axis
      const value = reportQuantityValue(byColumn.get(column.SourceIndex), display)
      return (
        <td
          key={display.key}
          className={valueClass(value)}
          title={quantityDescription(value, column.SourceIndex)}
          aria-description={quantityDescription(value, column.SourceIndex)}
        >
          {(columnDocumentLayout || display.unit !== undefined || display.unlabelled) && value === undefined ? '' : valueText(value, column.SourceIndex)}
        </td>
      )
    })
  }

  const columnWindow = previewColumnWindow(preview)
  const wide = isPartialColumnWindow(columnWindow)
  const stickyRowHeader = (index: number) =>
    wide ? { className: 'is-sticky-row-header', style: { left: `${index * WIDE_ROW_HEADER_REM}rem` } } : {}
  const compact = !wide && tiers === 1 && rowHeaders.length + columns.length <= 8
  const totalColumnCount = rowHeaders.length + columns.length

  const columnHeading = (position: number, rowSpan?: number) => {
    const { axis: column, unit, key } = columns[position]
    const path = columnPaths[position]
    const scale = moneyScaleLabel(preview.numberPresentation, semanticsByColumn.get(column.SourceIndex))
    const full = `${path.join(' / ') || `Стовпець ${column.Ordinal + 1}`}${scale ? `, ${scale}` : ''}`
    const leaf =
      tiers > 1 && path.length > 1
        ? `${
            columnDocumentLayout && unit === undefined
              ? documentMeasureCaption(
                  path[path.length - 2],
                  path[path.length - 1],
                  semanticsByMeasure.get(column.SourceIndex),
                )
              : path[path.length - 1]
          }${scale ? `, ${scale}` : ''}`
        : compactCaptions
          ? `${compactCaptions[position]}${scale ? `, ${scale}` : ''}`
          : full
    return (
      <th
        scope="col"
        className="report-inline-preview__value-heading"
        key={key}
        rowSpan={rowSpan && rowSpan > 1 ? rowSpan : undefined}
        aria-label={leaf === full ? undefined : full}
        title={
          semanticsByColumn.has(column.SourceIndex)
            ? reportValueUnit(
                semanticsByColumn.get(column.SourceIndex)!,
                preview.numberPresentation,
                preview.Request?.presentationCurrency?.code,
              )
            : undefined
        }
      >
        {leaf}
      </th>
    )
  }

  const tierCells = (tier: number) => {
    const headings = []
    for (let position = 0; position < columns.length; ) {
      const path = columnPaths[position]
      const leafTier = Math.max(0, path.length - 1)
      if (tier === leafTier) headings.push(columnHeading(position, tiers - tier))
      if (tier >= leafTier) {
        position += 1
        continue
      }
      let end = position
      while (
        end + 1 < columns.length &&
        columnPaths[end + 1].length - 1 > tier &&
        columnPaths[end + 1].slice(0, tier + 1).every((caption, index) => caption === path[index])
      ) {
        end += 1
      }
      headings.push(
        <th
          scope="colgroup"
          className="report-inline-preview__group-heading"
          colSpan={end - position + 1}
          key={`group-${tier}-${columns[position].key}`}
        >
          {path[tier]}
        </th>,
      )
      position = end + 1
    }
    return headings
  }

  const shouldVirtualize =
    bodyItems.length > VIRTUALIZE_PREVIEW_ROW_THRESHOLD && scrollElement !== null && hasViewportHeight

  // eslint-disable-next-line react-hooks/incompatible-library
  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? bodyItems.length : 0,
    enabled: shouldVirtualize,
    estimateSize: () => ESTIMATED_PREVIEW_ROW_HEIGHT,
    getScrollElement: () => scrollElement,
    overscan: PREVIEW_OVERSCAN,
  })

  const virtualItems = shouldVirtualize ? rowVirtualizer.getVirtualItems() : []
  const isVirtualizedRender = shouldVirtualize && virtualItems.length > 0
  const topSpacerHeight = isVirtualizedRender ? virtualItems[0].start : 0
  const bottomSpacerHeight = isVirtualizedRender
    ? Math.max(0, rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end)
    : 0

  const hierarchicalLeafText = (row: NativeReportPreviewAxis, workbookRow: WorkbookRow | undefined) => {
    if (!hasCombinedSaleReturnLeaf) {
      return rowDimensionCaption(preview, levelCount - 1, rowCaption(row, levelCount - 1), sharedNames[levelCount - 1])
    }
    const saleIndex = levelCount - 2
    const returnIndex = levelCount - 1
    const returnVal = row.Values[returnIndex]
    const baseCaption = isEmptyReturnAxisValue(returnVal, rowCaption(row, returnIndex))
      ? rowDimensionCaption(preview, saleIndex, rowCaption(row, saleIndex), sharedNames[saleIndex])
      : rowDimensionCaption(preview, returnIndex, rowCaption(row, returnIndex), sharedNames[returnIndex])
    if (!inlineFields.length || !workbookRow) return baseCaption
    return [
      baseCaption,
      ...inlineFields.map((field) => workbookAttributeText(workbookRow.values.find((v) => v.type === field.type))),
    ].join(', ')
  }

  const renderBodyItem = (
    item: PreviewBodyItem,
    virtualIndex?: number,
    measureElement?: (node: Element | null) => void,
  ) => {
    if (item.kind === 'group-total') {
      const { group, firstRow } = item
      const groupTitle = rowDimensionCaption(
        preview,
        group.Level,
        rowCaption(firstRow, group.Level),
        sharedNames[group.Level],
      )
      return (
        <tr
          key={item.key}
          ref={measureElement}
          data-index={virtualIndex}
          className="report-inline-preview__group-total"
          data-level={group.Level}
        >
          {hierarchicalRows ? (
            slots.map((slot, position) => {
              const sticky = stickyRowHeader(position)
              if (slot.tree) {
                return (
                  <th
                    scope="row"
                    key={position}
                    data-level={group.Level}
                    style={sticky.style}
                    className={sticky.className}
                  >
                    {organizationLevels.has(group.Level) ? (
                      <TableChip tone="product" value={groupTitle} />
                    ) : (
                      groupTitle
                    )}
                  </th>
                )
              }
              if (slot.article) {
                return (
                  <th
                    scope="row"
                    key={position}
                    style={sticky.style}
                    className={['report-inline-preview__tree-article', sticky.className ?? '']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {group.Level === articleLevel ? articleText(firstRow, articleLevel) : ''}
                  </th>
                )
              }
              return (
                <th scope="row" key={position} style={sticky.style} className={sticky.className}>
                  {''}
                </th>
              )
            })
          ) : groupPathLabels ? (
            slots.map((slot, position) => (
              <th scope="row" key={position}>
                {slot.level !== undefined && slot.level <= group.Level
                  ? slot.article
                    ? articleText(firstRow, slot.level)
                    : rowDimensionCaption(
                        preview,
                        slot.level,
                        rowCaption(firstRow, slot.level),
                        sharedNames[slot.level],
                      )
                  : ''}
              </th>
            ))
          ) : (
            <th scope="row" colSpan={rowHeaders.length}>
              {`Підсумок: ${groupTitle}`}
            </th>
          )}
          {totalCells(group.Values)}
        </tr>
      )
    }

    const { row, rowIndex } = item
    const workbookRow = workbookRows.get(row.SourceIndex)
    const productRow = productRows.get(row.SourceIndex)
    const attributeRow = attributeRows.get(row.SourceIndex)
    const rowRepeated = repeated[rowIndex]

    return (
      <tr key={item.key} ref={measureElement} data-index={virtualIndex}>
        {slots.map((slot, position) => {
          const index = slot.index
          const sticky = stickyRowHeader(position)
          if (hierarchicalRows) {
            if (slot.tree) {
              const leafCaption = hierarchicalLeafText(row, workbookRow)
              return (
                <th
                  scope="row"
                  key={position}
                  data-level={headerLevels}
                  style={sticky.style}
                  className={['report-inline-preview__tree-leaf', sticky.className ?? ''].filter(Boolean).join(' ')}
                >
                  {leafCaption}
                </th>
              )
            }
            if (slot.article) {
              const showLeafArticle = !hasCombinedSaleReturnLeaf && articleLevel === levelCount - 1
              return (
                <th scope="row" key={position} style={sticky.style} className={sticky.className}>
                  {showLeafArticle ? articleText(row, articleLevel) : ''}
                </th>
              )
            }
          }
          const caption = slot.article
            ? articleText(row, index)
            : rowHeaderText({
                index,
                row,
                preview,
                products: !!products,
                product: productRow,
                attributes: attributeRow,
                workbookRow,
                workbookColumns,
                sharedNames,
                caption: rowCaption,
              })
          const isOrganization = !slot.article && organizationLevels.has(index)
          const productGroups = !slot.article && workbookColumns[index - preview.RowSchema.length]?.type === 67
          const isRepeated = !hierarchicalRows && Boolean(rowRepeated?.[index])
          return (
            <th
              scope="row"
              key={position}
              data-level={index < levelCount ? index : undefined}
              style={sticky.style}
              className={[isRepeated ? 'is-repeat' : '', sticky.className ?? ''].filter(Boolean).join(' ') || undefined}
            >
              {productGroups ? (
                <CurrentProductGroupsValue value={workbookRow?.values.find((value) => value.type === 67)} />
              ) : isOrganization && !isRepeated ? (
                <TableChip tone="product" value={caption} />
              ) : (
                caption
              )}
            </th>
          )
        })}
        {columns.map((display) => {
          const column = display.axis
          const value = reportQuantityValue(cells.get(`${row.SourceIndex}:${column.SourceIndex}`), display)
          return (
            <td
              key={display.key}
              className={valueClass(value)}
              title={
                quantityDescription(value, column.SourceIndex) ??
                (value === undefined ? 'Клітинка відсутня' : value.Kind === 'null' ? 'Значення не визначено.' : undefined)
              }
              aria-description={quantityDescription(value, column.SourceIndex)}
            >
              {(columnDocumentLayout || display.unit !== undefined || display.unlabelled) && value === undefined ? '' : valueText(value, column.SourceIndex)}
            </td>
          )
        })}
      </tr>
    )
  }

  return (
    <section
      className={
        wide
          ? 'app-section-card report-inline-preview report-inline-preview--wide'
          : compact
            ? 'app-section-card report-inline-preview report-inline-preview--compact'
            : 'app-section-card report-inline-preview'
      }
      aria-label="Попередній перегляд звіту"
    >
      <div className="report-inline-preview__heading">
        {!embedded ? (
          <Text component="h2" fw={600} size="sm" className="report-inline-preview__title">
            Таблиця на екрані
          </Text>
        ) : null}
        <Text size="sm" className="report-inline-preview__count">
          {deskRowsText(preview.Page.ReturnedRows, preview.Page.TotalVisibleRows, preview.Page.HasMore)}
        </Text>
        {wide && columnWindow ? (
          <Text size="sm" className="report-inline-preview__count" data-testid="report-preview-column-window">
            {columnWindowText(columnWindow.ColumnOffset, columnWindow.ReturnedColumns, columnWindow.TotalColumns)}
          </Text>
        ) : null}
      </div>
      <PartialCoverageLine coverage={preview.PhysicalCoverage} />
      {preview.Request?.Warnings?.map((warning) => (
        <Text key={warning} size="sm" c="orange.8" role="status">
          {warning}
        </Text>
      ))}
      <PhysicalQuantityExceptionLine exceptions={preview.PhysicalQuantityExceptions} />
      <IgnoredFilterAttribution filters={preview.Request?.IgnoredFilters ?? null} />
      {preview.Request?.presentationCurrency ? (
        <Text size="sm">Валюта звіту: {preview.Request.presentationCurrency.code}</Text>
      ) : null}
      <ReportTableScrollArea label="Таблиця попереднього перегляду" viewportRef={handleViewportRef}>
        <table className={tiers > 1 ? 'app-static-table report-inline-preview__table--tiered' : 'app-static-table'}>
          <thead>
            <tr>
              {rowHeaders.map((header, index) => (
                <th
                  scope="col"
                  rowSpan={products ? 2 : tiers > 1 ? tiers : undefined}
                  key={`row-${index}`}
                  {...stickyRowHeader(index)}
                >
                  {header}
                </th>
              ))}
              {tiers > 1 ? tierCells(0) : columns.map((_, position) => columnHeading(position))}
            </tr>
            {Array.from({ length: tiers - 1 }, (_, index) => (
              <tr key={`tier-${index + 1}`}>{tierCells(index + 1)}</tr>
            ))}
            {products ? (
              <tr>
                {preview.Columns.map((column) => (
                  <th scope="col" className="report-inline-preview__value-heading" key={column.SourceIndex}>
                    {currentVparivanieSecondTier(column)}
                  </th>
                ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {isVirtualizedRender ? (
              <>
                {topSpacerHeight > 0 ? (
                  <tr aria-hidden="true" className="report-inline-preview__spacer">
                    <td colSpan={totalColumnCount} style={{ height: topSpacerHeight }} />
                  </tr>
                ) : null}
                {virtualItems.map((virtualRow) =>
                  renderBodyItem(bodyItems[virtualRow.index], virtualRow.index, rowVirtualizer.measureElement),
                )}
                {bottomSpacerHeight > 0 ? (
                  <tr aria-hidden="true" className="report-inline-preview__spacer">
                    <td colSpan={totalColumnCount} style={{ height: bottomSpacerHeight }} />
                  </tr>
                ) : null}
              </>
            ) : (
              bodyItems.map((item) => renderBodyItem(item))
            )}
          </tbody>
          {totals && grandTotals ? (
            <tfoot>
              <tr className="report-inline-preview__grand-total">
                <th scope="row" colSpan={rowHeaders.length}>
                  Загальний підсумок
                </th>
                {totalCells(totals.Values)}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </ReportTableScrollArea>
      {showPageNote && preview.Page.HasMore ? (
        <Text size="xs" c="dimmed" className="report-inline-preview__more">
          Показано рядки {deskCount(preview.Page.Offset + 1)}–{deskCount(preview.Page.Offset + preview.Page.ReturnedRows)}.
          Повний результат доступний у Excel або PDF.
          {totals && grandTotals
            ? ` Загальний підсумок — за всіма ${deskCount(preview.Page.TotalVisibleRows)} рядками звіту.`
            : ''}
        </Text>
      ) : null}
      {showPageNote && wide && columnWindow ? (
        <Text size="xs" c="dimmed" className="report-inline-preview__more">
          {columnWindowText(columnWindow.ColumnOffset, columnWindow.ReturnedColumns, columnWindow.TotalColumns)}. Решта
          колонок — у Excel.
        </Text>
      ) : null}
    </section>
  )
})

const articleText = (row: NativeReportPreviewAxis, level: number) => row.Values[level]?.Article ?? ''

const isQuantityBreakdown = (value: NativeReportPreviewScalar | undefined) =>
  value?.Provenance === QUANTITY_BREAKDOWN_PROVENANCE && value.Kind === 'text' && typeof value.Value === 'string'

const DOCUMENT_MEASURE_CAPTIONS: readonly (readonly [string, Readonly<Record<number, string>>])[] = [
  ['Кількість продажу', { 0: 'Кількість' }],
  ['Вартість продажу, ', { 2: 'Без ПДВ', 3: 'ПДВ', 4: 'З ПДВ' }],
  ['Собівартість, ', { 6: 'Без ПДВ', 7: 'ПДВ', 8: 'З ПДВ' }],
  ['Валовий прибуток, ', { 10: 'Без ПДВ', 11: 'ПДВ', 12: 'З ПДВ' }],
  ['Націнка, %', { 14: 'Без ПДВ', 15: 'З ПДВ', 117: 'Без ПДВ', 118: 'З ПДВ' }],
  ['Маржа, %', { 115: 'Без ПДВ', 116: 'З ПДВ' }],
]

const STOCK_PERIOD_GROUPS = ['Початковий залишок', 'Прихід', 'Розхід', 'Кінцевий залишок'] as const
const STOCK_PERIOD_MEASURES = ['Кількість', 'Собівартість без ПДВ, EUR', 'ПДВ, EUR'] as const
const PURCHASE_MEASURES: Readonly<Record<number, string>> = {
  0: 'Кількість',
  2: 'Вартість без ПДВ, EUR',
  3: 'ПДВ, EUR',
  96: 'Вага (нетто), кг',
}

function documentMeasurePath(source: string | undefined, measureType: number | null | undefined, path: string[]): string[] {
  if (measureType == null || path.length < 2) return path
  if (source === 'NativeStockPeriod' && measureType >= 97 && measureType <= 108) {
    return [
      ...path.slice(0, -2),
      STOCK_PERIOD_GROUPS[Math.floor((measureType - 97) / 3)],
      STOCK_PERIOD_MEASURES[(measureType - 97) % 3],
    ]
  }
  if (source === 'NativePurchases' && PURCHASE_MEASURES[measureType] !== undefined) {
    return [...path.slice(0, -2), 'Надходження', PURCHASE_MEASURES[measureType]]
  }
  return path
}

function documentMeasureCaption(parent: string, caption: string, measureType: number | null | undefined): string {
  if (measureType == null) return caption
  return (
    DOCUMENT_MEASURE_CAPTIONS.find(([category, items]) => parent.startsWith(category) && items[measureType] !== undefined)?.[1][
      measureType
    ] ?? caption
  )
}

function encodeAxisPart(text: string | null | undefined): string {
  return text == null ? '-' : `${text.length}:${text}`
}

function axisPathKey(axis: NativeReportPreviewAxis, index: number): string {
  let key = ''
  for (let position = 0; position <= index; position += 1) {
    const value = axis.Values[position]
    key += `${encodeAxisPart(value?.Caption)}|${encodeAxisPart(value?.Article)};`
  }
  return key
}

function dimensionCaptions(schema: readonly { Caption: string; Identity?: string }[], axes: NativeReportPreviewAxis[]) {
  const ambiguous = schema.map((field, index) => {
    const byPath = new Map<string, Map<string, string | null>>()
    if (
      ['Organization', 'Product', 'CustomerName', 'CustomerContract', 'CurrentFinancialDocument'].includes(
        field.Identity ?? '',
      )
    ) {
      for (const axis of axes) {
        const value = axis.Values[index]
        const id = value?.Identity?.Value
        if (value?.Identity) {
          const path = axisPathKey(axis, index)
          byPath.set(path, (byPath.get(path) ?? new Map()).set(`${value.Identity.Kind}:${id}`, id ?? null))
        }
      }
    }
    return new Map(
      [...byPath]
        .filter(([, ids]) => ids.size > 1)
        .map(([path, ids]) => [path, sharedIdentityNamespace([...ids.values()])]),
    )
  })
  return (axis: NativeReportPreviewAxis, index: number) => {
    const value = axis.Values[index]
    if (!value) return '—'
    const disambiguated = ambiguous[index]
    if (disambiguated && disambiguated.size > 0 && typeof value.Identity?.Value === 'string') {
      const path = axisPathKey(axis, index)
      const prefixLength = disambiguated.get(path)?.length
      if (prefixLength !== undefined) {
        return `${value.Caption} [${value.Identity.Value.slice(prefixLength)}]`
      }
    }
    return value.Caption ?? '—'
  }
}

function sharedIdentityNamespace(identities: readonly (string | null)[]): string {
  const namespaces = new Set(identities.map((identity) => /^([A-Za-z]+:)\d+$/.exec(identity ?? '')?.[1] ?? ''))
  return namespaces.size === 1 ? [...namespaces][0] : ''
}

function rowDimensionCaption(
  preview: NativeReportPreview,
  index: number,
  caption: string,
  sharedNames?: ReadonlySet<string>,
): string {
  const schema: readonly ReportCaptionAxisSchema[] = preview.RowSchema
  return reportAxisCaption(preview.Request?.DataSource, schema[index], caption, sharedNames)
}

function rowHeaderText({
  index,
  row,
  preview,
  products,
  product,
  attributes,
  workbookRow,
  workbookColumns,
  sharedNames,
  caption,
}: {
  index: number
  row: NativeReportPreviewAxis
  preview: NativeReportPreview
  products: boolean
  product?: CurrentVparivanieProduct
  attributes?: SettlementCounterpartyAttribute
  workbookRow?: WorkbookRow
  workbookColumns: NonNullable<NativeReportPreview['WorkbookPresentation']>['fields']
  sharedNames: readonly ReadonlySet<string>[]
  caption: (row: NativeReportPreviewAxis, index: number) => string
}): string {
  if (products) return product?.[CURRENT_VPARIVANIE_PRODUCT_FIELDS[index]] ?? '—'
  if (index < preview.RowSchema.length) {
    return rowDimensionCaption(preview, index, caption(row, index), sharedNames[index])
  }
  if (workbookColumns.length) {
    return workbookAttributeText(
      workbookRow?.values.find((value) => value.type === workbookColumns[index - preview.RowSchema.length]?.type),
    )
  }
  return settlementAttributeText(attributes, index === preview.RowSchema.length ? 'manager' : 'region')
}

function workbookRowCaption(
  caption: string,
  last: boolean,
  row: WorkbookRow | undefined,
  fields: NonNullable<NativeReportPreview['WorkbookPresentation']>['fields'],
): string {
  if (!last || !row) return caption
  return [
    caption,
    ...fields
      .filter((field) => field.placement === 'inline')
      .map((field) => workbookAttributeText(row.values.find((value) => value.type === field.type))),
  ].join(', ')
}

function isAmountColumn(column: NativeReportPreviewAxis): boolean {
  const field = column.Values.at(-1)?.Identity
  return field?.Kind === 'reportField' && typeof field.Value === 'string' && !/Quantity|Count/i.test(field.Value)
}

function entries(values: readonly string[]) {
  const occurrences = new Map<string, number>()
  return values.map((text) => {
    const occurrence = (occurrences.get(text) ?? 0) + 1
    occurrences.set(text, occurrence)
    return { key: `${occurrence}:${text}`, text }
  })
}

function filterText(filter: NativeReportPreviewFilter): string {
  const shared = previewSharedNames(filter.Values.map((value) => value.trim()))
  const values = filter.Values.map((value) => {
    if (
      /^(?:\[id=\d+\]|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}|(?:0x)?[\da-f]{32}(?:[\da-f]{32})?)$/i.test(
        value.trim(),
      )
    ) {
      return 'Обране точне значення'
    }
    return previewCaptionText(value.trim(), shared)
  })
  const description = `${filter.Field} ${filter.Condition}: ${values.length ? values.join(', ') : '—'}`
  return filter.IgnoredReason ? `${description} (${filter.IgnoredReason})` : description
}

function IgnoredFilterAttribution({ filters }: { filters: NativeReportPreviewFilter[] | null }) {
  if (!filters?.length) return null
  return (
    <Alert color="yellow" title="Відбори не застосовано">
      <ul>
        {entries(filters.map(filterText)).map((item) => (
          <li key={item.key}>{item.text}</li>
        ))}
      </ul>
    </Alert>
  )
}
