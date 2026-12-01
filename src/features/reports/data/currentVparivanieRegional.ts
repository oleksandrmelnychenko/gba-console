import { readPhysicalQuantityExceptions, type PhysicalQuantityException } from '../../../shared/ui/product-movement-history/physicalQuantityExceptions'
import type { ReportDataset, ReportFilterExpression, ReportFilterNode, ReportGroupingItem, ReportRequestBody, ReportSelection, ReportSelectedValue } from '../types'
import { analysisHierarchyIdentity, requestCurrentVparivanieAnalysis } from './currentVparivanieAnalysis'
import { exactId as exactEntityId } from './exactId'
import { readPhysicalCoverage, type PhysicalCoverage } from '../../../shared/ui/product-movement-history/physicalCoverage'
import { isCurrentVparivanieDataset, currentVparivanieFullScope, CURRENT_VPARIVANIE_FULL_NOTE,
  isCurrentVparivanieStockAnchor, type CurrentVparivanieStockAnchor } from './currentVparivanie'
import { CURRENT_VPARIVANIE_V2_COLUMNS, type CurrentVparivanieV2Cell,
  type CurrentVparivanieV2Row } from './currentVparivanieV2'
import { filterTreeEntries, readReportFilterExpression, requestFilterExpression } from './reportFilterExpression'

type CurrentRegionalSummary = {
  HasPeriod: true; IsCurrentSnapshot: false; PeriodFrom: string; PeriodTo: string
  Filters: Array<{ Field: string; Condition: string; Values: string[] }>; Notes: string[]
}
export type CurrentVparivanieRegionalResult = {
  PhysicalCoverage?: PhysicalCoverage[]
  PhysicalQuantityExceptions?: PhysicalQuantityException[]
  FullScopeVersion?: 1
  Version: 3; From: string; To: string; StockAnchor: CurrentVparivanieStockAnchor
  ProductCount: number; StockFacts: number; SaleFacts: number; ReturnFacts: number; CounterpartyFacts: number
  Rows: CurrentVparivanieV2Row[]; Request: CurrentRegionalSummary
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const count = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0
const exactId = (value: unknown): value is string => typeof value === 'string'
  && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n
const text = (value: unknown): value is string | null => value === null
  || typeof value === 'string'
function fail(): never { throw new Error('Сервер повернув неповну регіональну форму «Аналіз залишків і продажів».') }
const displayDate = (date: string) => `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`

// Compare decimal text at an exact common scale; no floating-point quantity is introduced.
function scaledQuantity(value: unknown): bigint | null {
  if (typeof value !== 'string' || value.length > 64 || !/^-?\d+(?:\.\d{1,28})?$/.test(value)) return null
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.')
  return (negative ? -1n : 1n) * BigInt(whole + fraction.padEnd(28, '0'))
}

export const CURRENT_REGIONAL_FILTERS_ERROR = 'Для регіональної форми залиште відбори: товари, одна група товарів або один виробник, покупець, основний менеджер покупця, склади.'

function regionalValue(field: number, value: ReportSelectedValue, kind: 'item' | 'group'): ReportSelectedValue | null {
  const typed = value.Data && typeof value.Data === 'object' ? analysisHierarchyIdentity(field, value.Data) : null
  if (typed) {
    if (typed.world || (kind === 'group') !== typed.group) return null
    return { ...value, Data: { Id: String(typed.id), ...(value.Name ? { Name: value.Name } : {}) } }
  }
  return kind === 'item' && exactEntityId(value.Data) !== null ? value : null
}

function regionalSelection(selection: ReportSelection): ReportSelection | null {
  const field = selection.SelectedField.Type, condition = selection.FilterCondition.Type
  if (field === 60) return selection
  const values = (kind: 'item' | 'group', type = field) => {
    const reduced = selection.Values.map(value => regionalValue(type, value, kind))
    return reduced.every(value => value !== null) ? reduced as ReportSelectedValue[] : null
  }
  if ((field === 1 || field === 4) && [3, 6].includes(condition) && selection.Values.length === 1) {
    const group = values('group', 4)
    return group ? { ...selection, SelectedField: { Type: 4, Name: 'ProductGroup' }, FilterCondition: { Type: 6, Name: 'У групі' }, Values: group } : null
  }
  if ((field === 5 || field === 75) && condition === 0 && selection.Values.length === 1) {
    const items = values('item')
    return items ? { ...selection, Values: items } : null
  }
  if ((field === 1 || field === 21) && [0, 2].includes(condition)) {
    const items = values('item')
    return items ? { ...selection, Values: items } : null
  }
  return null
}

type RegionalMergeTerm = { kind: 1 | 2; children: RegionalMergeTerm[] } | { kind: 3; leaf: ReportSelection }
const REGIONAL_CONDITION_NAMES: Record<number, string> = {
  2: 'У списку',
  3: 'В групі зі списку',
  4: 'Не у списку',
  5: 'Не в групі зі списку',
}
const regionalMergeTarget = (kind: 1 | 2, condition: number) =>
  kind === 2
    ? ([0, 2].includes(condition) ? 2 : [3, 6].includes(condition) ? 3 : null)
    : ([1, 4].includes(condition) ? 4 : [5, 7].includes(condition) ? 5 : null)

function mergeRegionalTerm(term: RegionalMergeTerm): RegionalMergeTerm {
  if (term.kind === 3) return term
  const children = term.children.map(mergeRegionalTerm)
  const merged: RegionalMergeTerm[] = [], taken = new Set<number>()
  children.forEach((child, index) => {
    if (taken.has(index)) return
    const target = child.kind === 3 ? regionalMergeTarget(term.kind, child.leaf.FilterCondition.Type) : null
    if (child.kind !== 3 || target === null) { merged.push(child); return }
    const partners = children.flatMap((other, at) => at > index && !taken.has(at) && other.kind === 3
      && other.leaf.SelectedField.Type === child.leaf.SelectedField.Type
      && regionalMergeTarget(term.kind, other.leaf.FilterCondition.Type) === target ? [at] : [])
    if (!partners.length) { merged.push(child); return }
    partners.forEach(at => taken.add(at))
    const rows = [child.leaf, ...partners.map(at => (children[at] as { leaf: ReportSelection }).leaf)]
    const seen = new Set<string>()
    const Values = rows.flatMap(row => row.Values).filter(value => {
      const key = JSON.stringify(value.Data)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    merged.push({
      kind: 3,
      leaf: {
        ...child.leaf,
        IsChecked: true,
        FilterCondition: { Type: target, Name: REGIONAL_CONDITION_NAMES[target] ?? String(target) },
        Values,
      },
    })
  })
  return merged.length === 1 ? merged[0] : { kind: term.kind, children: merged }
}

function normalizeRegionalFilterInputs(request: ReportRequestBody): {
  selections: ReportSelection[]
  expression: ReportFilterExpression | undefined
  preserveRawExpression: boolean
} {
  const source = request.selections ?? []
  const bothKeys = Object.hasOwn(request, 'filterExpression') && Object.hasOwn(request, 'FilterExpression')
  const raw = requestFilterExpression(request)
  if (bothKeys) return { selections: source, expression: undefined, preserveRawExpression: true }
  if (raw == null) return { selections: source, expression: undefined, preserveRawExpression: false }
  const tree = readReportFilterExpression(raw)
  if (!tree) return { selections: source, expression: undefined, preserveRawExpression: true }
  const leaves = filterTreeEntries(tree).filter(entry => entry.node.Kind === 3)
  const referenced = new Set<number>()
  for (const { node } of leaves) {
    if (node.Kind === 3) {
      if (!source[node.SelectionIndex]) return { selections: source, expression: undefined, preserveRawExpression: true }
      referenced.add(node.SelectionIndex)
    }
  }
  if (source.some((selection, index) => selection?.IsChecked !== false && !referenced.has(index))) {
    return { selections: source, expression: undefined, preserveRawExpression: true }
  }
  const toTerm = (node: ReportFilterNode): RegionalMergeTerm | null => {
    if (node.Kind === 3) {
      const selection = source[node.SelectionIndex]
      return selection && selection.IsChecked !== false ? { kind: 3, leaf: selection } : null
    }
    const children = node.Children.flatMap(child => {
      const term = toTerm(child)
      return term ? [term] : []
    })
    return children.length ? { kind: node.Kind, children } : null
  }
  const parsed = toTerm(tree.Root)
  if (!parsed) return { selections: [], expression: undefined, preserveRawExpression: false }
  const merged = mergeRegionalTerm(parsed)
  if (merged.kind === 3) return { selections: [merged.leaf], expression: undefined, preserveRawExpression: false }
  if (merged.kind === 1 && merged.children.every(child => child.kind === 3)) {
    return {
      selections: merged.children.map(child => (child as { kind: 3; leaf: ReportSelection }).leaf),
      expression: undefined,
      preserveRawExpression: false,
    }
  }
  const selections: ReportSelection[] = []
  const toNode = (term: RegionalMergeTerm): ReportFilterNode => {
    if (term.kind === 3) {
      selections.push(term.leaf)
      return { Kind: 3, SelectionIndex: selections.length - 1 }
    }
    return { Kind: term.kind, Children: term.children.map(toNode) }
  }
  return { selections, expression: { Version: 1, Root: toNode(merged) }, preserveRawExpression: false }
}

function axis(groups: readonly ReportGroupingItem[] | undefined, type: number, key: string, label: string): ReportGroupingItem {
  return groups?.find(group => group.type === type) ?? { key, label, type }
}

export function currentVparivanieRegionalRequest(request: ReportRequestBody): { request: ReportRequestBody; error: string | null } {
  try { if (!requestCurrentVparivanieAnalysis(request)) return { request, error: null } } catch { return { request, error: null } }
  const normalized = normalizeRegionalFilterInputs(request)
  const selections: ReportSelection[] = []
  for (const selection of normalized.selections) {
    if (normalized.preserveRawExpression && selection.IsChecked === false) {
      selections.push(selection)
      continue
    }
    const reduced = regionalSelection(selection)
    if (!reduced) return { request, error: CURRENT_REGIONAL_FILTERS_ERROR }
    selections.push(reduced)
  }
  const sorted = request.sorted
  const data: ReportRequestBody = { ...request, selections, sorted: { ...sorted,
    Row: [axis(sorted.Row, 5, 'Product', 'Товар')],
    Col: [axis(sorted.Col, 74, 'CurrentVparivanieGroup', 'Показник'), axis(sorted.Col, 75, 'CurrentVparivanieCounterparty', 'Покупець (деталізація)')] } }
  if (!normalized.preserveRawExpression) {
    delete (data as Record<string, unknown>).filterExpression
    delete (data as Record<string, unknown>).FilterExpression
    if (normalized.expression) data.filterExpression = normalized.expression
  }
  delete (data as Record<string, unknown>).currentVparivanieAnalysis
  delete (data as Record<string, unknown>).CurrentVparivanieAnalysis
  return { request: data, error: null }
}

export function currentVparivanieRegionalAvailable(dataset: ReportDataset | null | undefined): boolean {
  return !!dataset && isCurrentVparivanieDataset(dataset) && object(dataset.currentVparivanie)
    && dataset.currentVparivanie.CurrentRegionalAvailable === true
    && dataset.currentVparivanie.CurrentRegionalVersion === 3
}

function cell(raw: unknown): CurrentVparivanieV2Cell {
  if (!object(raw) || !CURRENT_VPARIVANIE_V2_COLUMNS.includes(raw.Column as CurrentVparivanieV2Cell['Column'])
    || (raw.Column === 'CounterpartyRegionCode' ? typeof raw.RegionCode !== 'string'
      || raw.RegionCode.length > 0 && raw.RegionCode.trim() === '' : raw.RegionCode !== null)
    || raw.Quantity !== null && scaledQuantity(raw.Quantity) === null
    || raw.UnitId !== null && !exactId(raw.UnitId) || raw.Quantity !== null && raw.UnitId === null
    || !count(raw.FactCount)
    || raw.Column === 'CounterpartyUnknown' && raw.Quantity !== null
    || raw.FactCount === 0 && (raw.Column !== 'Stock' && raw.Column !== 'Sales'
      || raw.Quantity !== null && scaledQuantity(raw.Quantity) !== 0n)) fail()
  return raw as CurrentVparivanieV2Cell
}

function validateCounterpartyPartition(cells: CurrentVparivanieV2Cell[]): void {
  const total = cells.find(value => value.Column === 'CounterpartyTotal')
  const children = cells.filter(value => value.Column === 'CounterpartyRegionCode' || value.Column === 'CounterpartyUnknown')
  if (!total && children.length || total && children.reduce((sum, value) => sum + value.FactCount, 0) !== total.FactCount) fail()
  if (!total || total.Quantity === null) return
  const regions = children.filter(value => value.Column === 'CounterpartyRegionCode')
  if (regions.some(value => value.Quantity === null || value.UnitId !== total.UnitId)) fail()
  if (children.some(value => value.Column === 'CounterpartyUnknown')) return
  if (regions.reduce((sum, value) => sum + scaledQuantity(value.Quantity)!, 0n) !== scaledQuantity(total.Quantity)) fail()
}

export function normalizeCurrentVparivanieRegional(value: unknown,
  request: ReportRequestBody): CurrentVparivanieRegionalResult {
  if (!object(value) || value.Version !== 3 || value.From !== request.from || value.To !== request.to
    || !isCurrentVparivanieStockAnchor(value.StockAnchor) || !count(value.ProductCount)
    || !['StockFacts', 'SaleFacts', 'ReturnFacts', 'CounterpartyFacts'].every(key => count(value[key]))
    || !Array.isArray(value.Rows) || value.Rows.length !== value.ProductCount
    || !object(value.Request) || value.Request.HasPeriod !== true || value.Request.IsCurrentSnapshot !== false
    || value.Request.PeriodFrom !== displayDate(request.from) || value.Request.PeriodTo !== displayDate(request.to)
    || !Array.isArray(value.Request.Notes) || value.Request.Notes.some(note => typeof note !== 'string')
    || !Array.isArray(value.Request.Filters) || value.Request.Filters.some(filter => !object(filter)
      || typeof filter.Field !== 'string' || typeof filter.Condition !== 'string'
      || !Array.isArray(filter.Values) || filter.Values.some(item => typeof item !== 'string'))) fail()
  const full = currentVparivanieFullScope(request)
  if (full ? value.FullScopeVersion !== 1 || !value.Request.Notes.includes(CURRENT_VPARIVANIE_FULL_NOTE)
    : Object.hasOwn(value, 'FullScopeVersion')) fail()
  if (full && value.Rows.length > 500000) fail()
  const products = new Set<string>()
  let stockFacts = 0, salesFacts = 0, counterpartyFacts = 0
  const rows = value.Rows.map(raw => {
    if (!object(raw) || !exactId(raw.ProductId) || products.has(raw.ProductId)
      || !['Article', 'Name', 'Description', 'Group', 'OE', 'Size', 'Top'].every(field => text(raw[field]))
      || !Array.isArray(raw.Cells)) fail()
    products.add(raw.ProductId)
    const cells = raw.Cells.map(cell)
    const keys = cells.map(item => JSON.stringify([item.Column, item.RegionCode]))
    if (new Set(keys).size !== keys.length || cells.filter(item => item.Column === 'Stock').length !== 1
      || cells.filter(item => item.Column === 'Sales').length !== 1) fail()
    validateCounterpartyPartition(cells)
    for (const item of cells) {
      if (item.Column === 'Stock') stockFacts += item.FactCount
      if (item.Column === 'Sales') salesFacts += item.FactCount
      if (item.Column === 'CounterpartyTotal') counterpartyFacts += item.FactCount
    }
    return { ...raw, Cells: cells } as CurrentVparivanieV2Row
  })
  if (stockFacts !== value.StockFacts || salesFacts !== Number(value.SaleFacts) + Number(value.ReturnFacts)
    || counterpartyFacts !== value.CounterpartyFacts || counterpartyFacts > salesFacts) fail()
  if (full) {
    const financial = new Set(rows.flatMap(row => row.Cells.map(item => JSON.stringify([item.Column, item.RegionCode]))))
    // Matrix export carries seven attributes and only actual financial keys.
    const columns = 7 + financial.size
    if (financial.size > 256 || rows.length * columns > 1000000) fail()
  }
  return { ...value, Rows: rows, PhysicalQuantityExceptions: readPhysicalQuantityExceptions(value.PhysicalQuantityExceptions), ...(value.PhysicalCoverage != null
    ? { PhysicalCoverage: readPhysicalCoverage(value.PhysicalCoverage) } : {}) } as CurrentVparivanieRegionalResult
}
