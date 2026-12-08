import type { NativeReportPreview, NativeReportPreviewAxis, NativeReportPreviewScalar } from './nativeReportPreview'
import type { SalesConstructorProfile } from './salesConstructorProfiles'

type DisplayColumn = { key: string; axis: NativeReportPreviewAxis; position: number; unit?: string | null; unlabelled?: boolean }

function unitOrder(unit: string | null) {
  if (unit === 'шт') return 0
  if (unit === 'компл') return 1
  return unit === null ? 3 : 2
}

export function salesQuantityColumns(preview: NativeReportPreview, profile?: SalesConstructorProfile) {
  const layouts = new Map<number, { units: Set<string | null>; hasUnlabelled: boolean }>()
  if (profile === 'sales' && preview.Request?.DataSource === 'NativeSalesNet') {
    for (const field of preview.valueSemantics ?? []) {
      if (field.measureType === 0 && field.semantics.kind === 'quantity') {
        layouts.set(field.columnSourceIndex, { units: new Set(), hasUnlabelled: false })
      }
    }
    const collect = (cells: NativeReportPreview['Cells']) => {
      for (const { ColumnSourceIndex, Value } of cells) {
        const layout = layouts.get(ColumnSourceIndex)
        if (!layout) continue
        if (Value.QuantityParts) {
          for (const part of Value.QuantityParts) layout.units.add(part.Unit)
        } else {
          layout.hasUnlabelled = true
        }
      }
    }
    if (layouts.size) {
      collect(preview.Cells)
      collect(preview.Totals?.Values ?? [])
      for (const group of preview.Totals?.Groups ?? []) collect(group.Values)
    }
  }

  const columns = preview.Columns.flatMap((axis, position): DisplayColumn[] => {
    const layout = layouts.get(axis.SourceIndex)
    const original = { key: String(axis.SourceIndex), axis, position }
    if (!layout?.units.size) return [original]
    const units = [...layout.units].sort((a, b) => unitOrder(a) - unitOrder(b) || (a ?? '').localeCompare(b ?? '', 'uk'))
    const split = units.map(unit => ({ ...original, key: `${axis.SourceIndex}:${unit ?? ''}`, unit }))
    return layout.hasUnlabelled ? [...split, { ...original, unlabelled: true }] : split
  })

  return columns
}

export function salesQuantityValue(value: NativeReportPreviewScalar | undefined, column: DisplayColumn): NativeReportPreviewScalar | undefined {
  if (column.unit === undefined) return column.unlabelled && value?.QuantityParts ? undefined : value
  const part = value?.QuantityParts?.find(item => item.Unit === column.unit)
  return part && { Kind: 'decimal', Value: part.Amount, Provenance: 'quantityPart' }
}
