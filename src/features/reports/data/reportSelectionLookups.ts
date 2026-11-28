import type { TranslateFunction } from '../../../shared/i18n/types'
import { searchCurrentFinancialBuyerManagers } from '../api/currentFinancialBuyerManagerLookup'
import { searchCurrentFinancialDocuments } from '../api/currentFinancialDocumentLookup'
import {
  salesDocumentKey,
  salesDocumentSelectedEntity,
  searchNativeSalesDocuments,
  usesSalesDocumentLookup,
} from '../api/nativeSalesDocumentLookup'
import {
  getReportBuyerManagers,
  getReportClientTypes,
  getReportOrganizations,
  getReportPricings,
  getReportProductGroups,
  getReportProductTop,
  getReportRegions,
  searchDatasetReportValues,
  searchReportBuyers,
  searchReportManufacturers,
  searchReportProducts,
  searchReportRegionCodes,
  searchReportUsers,
  searchSaleReturnReportDocuments,
  searchSalesReportDocuments,
} from '../api/reportsApi'
import type { DirectoryFilter } from '../pages/ReportCounterpartyDirectory'
import type {
  ReportDataset,
  ReportEntity,
  ReportFilterCondition,
  ReportFilterField,
  ReportGroupingItem,
  ReportRequestBody,
  ReportSearchParams,
  ReportSelectedValue,
  ReportSelection,
} from '../types'
import { getEntityDisplayName } from '../utils'
import {
  financialBuyerManagerEntityReference,
  financialBuyerManagerReference,
  financialBuyerManagerSelectedEntity,
} from './currentFinancialBuyerManagerFilter'
import {
  financialDocumentEntityReference,
  financialDocumentKey,
  financialDocumentReference,
  financialDocumentSelectedEntity,
} from './currentFinancialDocumentFilter'
import { currentVparivanieFilterConditions } from './currentVparivanie'
import {
  analysisConditionUnavailableReason,
  analysisHierarchy,
  analysisListCondition,
  currentVparivanieAnalysisCapability,
  type AnalysisFieldDescriptor,
  type AnalysisHierarchyStatus,
} from './currentVparivanieAnalysis'
import { customerGroupOrganizationError } from './customerGroupOrganization'
import { customerGroupRegionError } from './customerGroupRegion'
import { customerGroupSelectionsError } from './customerGroupSelections'
import { savedValueCaptions } from './distinctCaptions'
import { isNativePriceFilterField, nativePriceFilterSelectionError } from './nativePriceFilterLookup'
import { usesNativeReportLookup } from './nativeReportProfiles'
import { appendBeforeDocumentDetail } from './reportDocumentDetails'
import {
  COUNTERPARTY_FILTER_SECTION,
  REPORT_COUNTERPARTY_ROLES,
  canonicalFilterField,
  type ReportCounterpartyRole,
} from './reportFilterFields'
import {
  REPORT_FILTER_CONDITIONS,
  REPORT_FILTER_FIELD_TYPES,
  isMultiValueReportCondition,
} from './reportOptions'
import { reportSelectionConditions, reportSelectionListCondition } from './reportSelectionPolicy'

export const LOOKUP_SEARCH_LIMIT = 30
export const MANUFACTURER_PAGE_SIZE = 50
export const REPORT_MIN_DATE = '2000-01-01'

export const PERIOD_SCOPED_FILTER_FIELD_TYPES = new Set<number>([
  REPORT_FILTER_FIELD_TYPES.saleDocument,
  REPORT_FILTER_FIELD_TYPES.saleDocumentNumberDate,
])

const RETURN_DOCUMENT_CATALOGUE_PAGE_SIZE = 500
const RETURN_DOCUMENT_CATALOGUE_MAX_ITEMS = 200_000
const RETURN_DOCUMENT_CATALOGUE_TTL_MS = 5 * 60_000

export const SALE_DOCUMENT_STATUS_OPTIONS: ReadonlyArray<{ label: string; value: string }> = [
  { value: 'All', label: 'Всі' },
  { value: 'New', label: 'SaleLifeCycleNew' },
  { value: 'Packaging', label: 'SaleLifeCyclePackaging' },
  { value: 'InvoiceChanged', label: 'InvoiceChanged' },
  { value: 'TransporterChanged', label: 'TransporterChanged' },
  { value: 'OrderClosed', label: 'OrderClosed' },
]

export type GroupingOption = {
  path?: string[]
  assignedTo: Array<'rows' | 'columns'>
  label: string
  value: string
}

export type FilterFieldOption = {
  field: ReportFilterField
  label: string
  value: string
}

export type SaleDocumentLookupFilters = {
  organisationIds: number[]
  status: string
  type: 'All' | 'Self'
}

const defaultCondition = REPORT_FILTER_CONDITIONS[0]

export function createEmptySelection(): ReportSelection {
  return {
    IsChecked: true,
    SelectedField: {
      Name: '',
      Type: 0,
    },
    FilterCondition: {
      Name: defaultCondition.Name,
      Type: defaultCondition.Type,
    },
    Values: [],
  }
}

export function addGrouping(current: ReportGroupingItem[], item: ReportGroupingItem): ReportGroupingItem[] {
  const isTaken = current.some((group) => group.type === item.type)
  return isTaken ? current : appendBeforeDocumentDetail(current, item)
}

export function scopedSelectionValueError(source: number, selection: ReportSelection, dataset?: ReportDataset) {
  return (
    nativePriceFilterSelectionError(source, [selection], dataset) ??
    customerGroupSelectionsError(source, [selection], dataset)
  )
}

export function selectionConfigurationError(
  source: number,
  selections: ReportSelection[],
  dataset: ReportDataset | undefined,
) {
  return (
    customerGroupOrganizationError(source, selections) ??
    customerGroupRegionError(source, selections) ??
    customerGroupSelectionsError(source, selections, dataset) ??
    nativePriceFilterSelectionError(source, selections, dataset)
  )
}

export function counterpartyRoleForField(source: number, field: ReportFilterField) {
  const { section, label } = canonicalFilterField(source, field.Type, field.Name)
  return section === COUNTERPARTY_FILTER_SECTION
    ? REPORT_COUNTERPARTY_ROLES.find((role) => role.label === label)?.key
    : undefined
}

export function counterpartyListRole(
  source: number,
  selection: ReportSelection,
  options: FilterFieldOption[],
  analysis: ReturnType<typeof currentVparivanieAnalysisCapability>,
) {
  const field = selection.SelectedField
  const available = analysis
    ? analysis.filters.some(
        (item) =>
          item.type === field.Type &&
          item.available !== false &&
          item.conditions.includes(selection.FilterCondition.Type),
      )
    : options.some((option) => option.field.Type === field.Type)
  if (!field.Name || ![0, 1, 2, 4].includes(selection.FilterCondition.Type) || !available) {
    return undefined
  }
  return counterpartyRoleForField(source, field)
}

export function counterpartyChoiceFilter(
  selection: ReportSelection,
  listCondition: ReportFilterCondition | undefined,
  onChange: (selection: ReportSelection) => void,
): DirectoryFilter {
  return {
    choice: { all: selection.IsChecked === false, values: selection.Values },
    multiple: !!listCondition || isMultiValueReportCondition(selection.FilterCondition.Type),
    onApply: ({ all, values }) =>
      onChange({
        ...selection,
        IsChecked: !all,
        Values: values,
        FilterCondition: values.length > 1 && listCondition ? listCondition : selection.FilterCondition,
      }),
  }
}

export function fieldDirectoryFilter(
  role: ReportCounterpartyRole,
  source: number,
  dataset: ReportDataset | undefined,
  request: ReportRequestBody | undefined,
  options: FilterFieldOption[],
  selection: ReportSelection,
  onChange: (selection: ReportSelection) => void,
): DirectoryFilter | undefined {
  const analysis = currentVparivanieAnalysisCapability(dataset)
  const descriptor = analysis?.filters.find(
    (item) => item.available !== false && counterpartyRoleForField(source, { Type: item.type, Name: item.name }) === role,
  )
  const field = analysis
    ? descriptor && { Type: descriptor.type, Name: descriptor.name }
    : options.find((option) => counterpartyRoleForField(source, option.field) === role)?.field
  if (!field) return undefined
  const allowed = descriptor ? new Set(descriptor.conditions) : reportSelectionConditions(source, dataset, request, field.Type)
  const conditions = (
    source === 39 && !descriptor ? currentVparivanieFilterConditions(field.Type) : REPORT_FILTER_CONDITIONS
  ).filter((condition) => !allowed || allowed.has(condition.Type))
  if (!conditions.length) return undefined
  const sameFilter =
    selection.SelectedField.Type === field.Type &&
    conditions.some((item) => item.Type === selection.FilterCondition.Type)
  const target = sameFilter
    ? { ...selection, SelectedField: { ...selection.SelectedField, ...field } }
    : { SelectedField: field, FilterCondition: conditions[0], Values: [], IsChecked: true }
  const listCondition = descriptor
    ? analysisListCondition(target.FilterCondition.Type, descriptor)
    : reportSelectionListCondition(source, dataset, request, target)
  return counterpartyChoiceFilter(target, listCondition, onChange)
}

export function withCurrentGroupCondition(
  conditions: ReportFilterCondition[],
  selection: ReportSelection | null | undefined,
): ReportFilterCondition[] {
  const current = selection?.FilterCondition
  return current && [3, 5, 6, 7].includes(current.Type) && !conditions.some((condition) => condition.Type === current.Type)
    ? [...conditions, current].sort((a, b) => a.Type - b.Type)
    : conditions
}

export function needsHierarchyStatus(descriptor: AnalysisFieldDescriptor | undefined): boolean {
  const hierarchy = analysisHierarchy(descriptor)
  return !!hierarchy && hierarchy.groupKind !== 'productGroup'
}

export function hierarchyStatusError(
  descriptor: AnalysisFieldDescriptor | undefined,
  condition: number,
  status: AnalysisHierarchyStatus | null,
): string | null {
  return status ? analysisConditionUnavailableReason(descriptor, condition, status) : null
}

export function groupConditionsNotice(
  descriptor: AnalysisFieldDescriptor | undefined,
  condition?: number,
): string | undefined {
  if (!analysisHierarchy(descriptor) && condition !== undefined && [3, 5, 6, 7].includes(condition)) {
    return 'Сервер не підтвердив групи для цього поля. Збережену умову не змінено; виберіть доступну умову або вимкніть відбір.'
  }
  return undefined
}

export function cloneReportSelection(selection: ReportSelection, dataSource: number): ReportSelection {
  if (isNativePriceFilterField(dataSource, selection.SelectedField.Type)) return structuredClone(selection)
  return {
    ...selection,
    FilterCondition: { ...selection.FilterCondition },
    SelectedField: { ...selection.SelectedField },
    Values: selection.Values.map((value) => {
      if (dataSource === 44) return { ...value, Data: structuredClone(value.Data) }
      const reference =
        dataSource === 35 && selection.SelectedField.Type === 60
          ? financialBuyerManagerReference(value.Data)
          : selection.SelectedField.Type === 12
            ? financialDocumentReference(value.Data)
            : null
      return {
        ...value,
        Data: dataSource === 2 && selection.SelectedField.Type === 64 ? value.Data : reference ?? { ...value.Data },
      }
    }),
  }
}

export function getSelectionValuesSummary(selection: ReportSelection, t: TranslateFunction) {
  if (!selection.Values.length) {
    return t('Значення не вибрано')
  }

  const visibleValues = savedValueCaptions(selection.Values).slice(0, 2).join(', ')
  const hiddenCount = selection.Values.length - 2

  return hiddenCount > 0 ? `${visibleValues} · +${hiddenCount}` : visibleValues
}

export function getSelectionFieldSummary(
  selection: ReportSelection,
  filterFieldOptions: FilterFieldOption[],
  t: TranslateFunction,
) {
  const label = filterFieldOptions.find((option) => option.value === String(selection.SelectedField.Type))?.label

  if (!label) {
    return t('Поле не вибрано')
  }

  const separatorIndex = label.indexOf(':')

  if (separatorIndex === -1) {
    return label
  }

  const groupLabel = label.slice(0, separatorIndex).trim()
  const fieldLabel = label.slice(separatorIndex + 1).trim()

  return groupLabel === fieldLabel ? fieldLabel : label
}

export function usesPurchaseReceiptWarehouseLookup(dataSource: number, fieldType: number): boolean {
  return dataSource === 3 && fieldType === REPORT_FILTER_FIELD_TYPES.warehouse
}

export function usesSalesAgreementCatalogue(dataSource: number, fieldType: number): boolean {
  return dataSource === 2 && fieldType === REPORT_FILTER_FIELD_TYPES.customerContract
}

export function usesSharedProductTopLookup(dataSource: number, fieldType: number): boolean {
  return (dataSource === 3 || dataSource === 45) && fieldType === REPORT_FILTER_FIELD_TYPES.productTop
}

export function getSelectionLookupMode(fieldType: number): 'manual' | 'search' | 'static' | 'dependent' {
  switch (fieldType) {
    case REPORT_FILTER_FIELD_TYPES.organization:
    case REPORT_FILTER_FIELD_TYPES.customer:
    case REPORT_FILTER_FIELD_TYPES.customerRegion:
    case REPORT_FILTER_FIELD_TYPES.customerPriceType:
    case REPORT_FILTER_FIELD_TYPES.productTop:
    case REPORT_FILTER_FIELD_TYPES.saleReturnDocument:
      return 'static'
    case REPORT_FILTER_FIELD_TYPES.customerContract:
      return 'dependent'
    case REPORT_FILTER_FIELD_TYPES.product:
    case REPORT_FILTER_FIELD_TYPES.productArticle:
    case REPORT_FILTER_FIELD_TYPES.productGroup:
    case REPORT_FILTER_FIELD_TYPES.customerName:
    case REPORT_FILTER_FIELD_TYPES.customerRegionCode:
    case REPORT_FILTER_FIELD_TYPES.saleDocument:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentNumberDate:
    case REPORT_FILTER_FIELD_TYPES.supplier:
    case REPORT_FILTER_FIELD_TYPES.supplierContract:
    case REPORT_FILTER_FIELD_TYPES.purchaseDocument:
    case REPORT_FILTER_FIELD_TYPES.productMeasureUnit:
    case REPORT_FILTER_FIELD_TYPES.warehouse:
    case REPORT_FILTER_FIELD_TYPES.customerManager:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentManagerInput:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentManagerPosted:
    case REPORT_FILTER_FIELD_TYPES.productManufacturer:
      return 'search'
    default:
      return 'manual'
  }
}

export function getSelectionLookupMinLength(fieldType: number): number {
  if (
    fieldType === REPORT_FILTER_FIELD_TYPES.productGroup ||
    fieldType === REPORT_FILTER_FIELD_TYPES.productMeasureUnit ||
    fieldType === REPORT_FILTER_FIELD_TYPES.warehouse ||
    fieldType === REPORT_FILTER_FIELD_TYPES.supplier ||
    fieldType === REPORT_FILTER_FIELD_TYPES.supplierContract ||
    fieldType === REPORT_FILTER_FIELD_TYPES.purchaseDocument ||
    fieldType === REPORT_FILTER_FIELD_TYPES.productManufacturer ||
    fieldType === REPORT_FILTER_FIELD_TYPES.customerManager
  ) {
    return 0
  }
  return fieldType === REPORT_FILTER_FIELD_TYPES.product || fieldType === REPORT_FILTER_FIELD_TYPES.productArticle
    ? 2
    : 1
}

export function getDependentClientNetId(selections: ReportSelection[]): string {
  const customerNameSelection = selections.find(
    (selection) => selection.IsChecked && selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customerName,
  )

  const clientValue = customerNameSelection?.Values.find((value) => value.Data && value.Data.NetUid)

  return clientValue?.Data.NetUid ? String(clientValue.Data.NetUid) : ''
}

export function searchCounterpartyFilterValues(
  source: number,
  field: number,
  params: ReportSearchParams,
  signal?: AbortSignal,
  sourceWorld?: number,
  profitReadMode?: 0 | 1,
) {
  if (field === 6 && ![2, 44, 46].includes(source) && !usesNativeReportLookup(source)) {
    return searchReportBuyers(params, signal)
  }
  if ((source === 35 || source === 38) && profitReadMode !== undefined) {
    return searchDatasetReportValues(source, field, params, signal, undefined, undefined, undefined, profitReadMode)
  }
  if ([23, 24, 25, 28].includes(source)) {
    return searchDatasetReportValues(source, field, params, signal, sourceWorld)
  }
  return searchDatasetReportValues(source, field, params, signal)
}

export async function loadSelectionLookupOptions(
  dataSource: number,
  fieldType: number,
  value: string,
  from: string,
  to: string,
  signal?: AbortSignal,
  saleDocumentFilters?: SaleDocumentLookupFilters,
  lookupSourceWorld?: number,
  lookupProfitReadMode?: 0 | 1,
  nativeSalesDocument = usesSalesDocumentLookup(dataSource, fieldType),
  manufacturerSuppliers: readonly number[] = [],
): Promise<ReportEntity[]> {
  if (usesSharedProductTopLookup(dataSource, fieldType)) return getReportProductTop()
  if (nativeSalesDocument) {
    return searchNativeSalesDocuments(fieldType, from, to, { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
  }
  if (
    fieldType === REPORT_FILTER_FIELD_TYPES.customerName ||
    fieldType === REPORT_FILTER_FIELD_TYPES.supplier ||
    (dataSource === 39 && fieldType === REPORT_FILTER_FIELD_TYPES.customer)
  ) {
    return searchCounterpartyFilterValues(
      dataSource,
      fieldType,
      { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value },
      signal,
      lookupSourceWorld,
      lookupProfitReadMode,
    )
  }
  if (dataSource === 35 && fieldType === 60) {
    if (lookupProfitReadMode !== 0) throw new Error('Менеджери покупця доступні лише для поточного розрахунку GBA.')
    return searchCurrentFinancialBuyerManagers({ limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
  }
  if (dataSource === 35 && fieldType === 12) {
    if (lookupProfitReadMode !== 0) throw new Error('Документи доступні лише для поточного розрахунку GBA.')
    return searchCurrentFinancialDocuments(from, to, { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
  }
  if (dataSource === 46 && [0, 1, 2, 9, 20].includes(fieldType)) {
    return searchDatasetReportValues(dataSource, fieldType, { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
  }
  if (fieldType === REPORT_FILTER_FIELD_TYPES.productManufacturer) {
    return searchReportManufacturers(
      dataSource,
      { limit: MANUFACTURER_PAGE_SIZE, offset: 0, value },
      manufacturerSuppliers,
      signal,
    )
  }
  if (
    ((dataSource === 2 || dataSource === 44) && [1, 2, 21, 64].includes(fieldType)) ||
    usesSalesAgreementCatalogue(dataSource, fieldType)
  ) {
    return searchDatasetReportValues(dataSource, fieldType, { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
  }
  if (usesNativeReportLookup(dataSource) || usesPurchaseReceiptWarehouseLookup(dataSource, fieldType)) {
    const params = { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }
    if ((dataSource === 35 || dataSource === 38) && lookupProfitReadMode !== undefined) {
      return searchDatasetReportValues(
        dataSource,
        fieldType,
        params,
        signal,
        undefined,
        undefined,
        undefined,
        lookupProfitReadMode,
      )
    }
    if (dataSource === 41 && [60, 61].includes(fieldType)) {
      return searchDatasetReportValues(dataSource, fieldType, params, signal, lookupSourceWorld)
    }
    return [23, 24, 25, 28].includes(dataSource)
      ? searchDatasetReportValues(dataSource, fieldType, params, signal, lookupSourceWorld)
      : searchDatasetReportValues(dataSource, fieldType, params, signal)
  }
  switch (fieldType) {
    case REPORT_FILTER_FIELD_TYPES.organization:
      return getReportOrganizations()
    case REPORT_FILTER_FIELD_TYPES.customer:
      return getReportClientTypes()
    case REPORT_FILTER_FIELD_TYPES.customerRegion:
      return getReportRegions()
    case REPORT_FILTER_FIELD_TYPES.customerRegionCode:
      return searchReportRegionCodes({ limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
    case REPORT_FILTER_FIELD_TYPES.customerPriceType:
      return getReportPricings()
    case REPORT_FILTER_FIELD_TYPES.productTop:
      return getReportProductTop()
    case REPORT_FILTER_FIELD_TYPES.productGroup:
      return getReportProductGroups(value)
    case REPORT_FILTER_FIELD_TYPES.product:
    case REPORT_FILTER_FIELD_TYPES.productArticle:
      return searchReportProducts({ limit: LOOKUP_SEARCH_LIMIT, offset: 0, value })
    case REPORT_FILTER_FIELD_TYPES.customerManager:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentManagerInput:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentManagerPosted:
      return fieldType === REPORT_FILTER_FIELD_TYPES.customerManager && !value
        ? getReportBuyerManagers()
        : searchReportUsers({ limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
    case REPORT_FILTER_FIELD_TYPES.saleReturnDocument:
      return loadSaleReturnDocumentCatalogue(signal)
    case REPORT_FILTER_FIELD_TYPES.supplierContract:
    case REPORT_FILTER_FIELD_TYPES.purchaseDocument:
    case REPORT_FILTER_FIELD_TYPES.productMeasureUnit:
      return searchDatasetReportValues(dataSource, fieldType, { limit: LOOKUP_SEARCH_LIMIT, offset: 0, value }, signal)
    case REPORT_FILTER_FIELD_TYPES.saleDocument:
    case REPORT_FILTER_FIELD_TYPES.saleDocumentNumberDate:
      return searchSalesReportDocuments(
        {
          from,
          limit: LOOKUP_SEARCH_LIMIT,
          offset: 0,
          organisationIds: saleDocumentFilters?.organisationIds ?? [],
          status: saleDocumentFilters?.status ?? 'All',
          to,
          type: saleDocumentFilters?.type ?? 'All',
          value,
        },
        signal,
      )
    default:
      return []
  }
}

let cachedReturnCatalogue: { yearEnd: string; expiresAt: number; items: ReportEntity[] } | null = null
let inflightReturnCatalogue: { yearEnd: string; promise: Promise<ReportEntity[]> } | null = null

export async function loadSaleReturnDocumentCatalogue(signal?: AbortSignal): Promise<ReportEntity[]> {
  const yearEnd = `${new Date().getFullYear()}-12-31`
  const canUseCache = import.meta.env.MODE !== 'test'

  if (canUseCache && cachedReturnCatalogue && cachedReturnCatalogue.yearEnd === yearEnd && cachedReturnCatalogue.expiresAt > Date.now()) {
    return cachedReturnCatalogue.items
  }
  if (canUseCache && !signal && inflightReturnCatalogue?.yearEnd === yearEnd) {
    return inflightReturnCatalogue.promise
  }

  const run = async (): Promise<ReportEntity[]> => {
    let offset = 0
    const documents: ReportEntity[] = []
    const seen = new Set<string>()

    while (offset < RETURN_DOCUMENT_CATALOGUE_MAX_ITEMS) {
      signal?.throwIfAborted()
      const page = await searchSaleReturnReportDocuments(
        {
          from: REPORT_MIN_DATE,
          limit: RETURN_DOCUMENT_CATALOGUE_PAGE_SIZE,
          offset,
          to: yearEnd,
          value: '',
        },
        signal,
      )

      if (!page.length) {
        break
      }

      let addedCount = 0
      for (const entity of page) {
        const key = getReportEntityKey(entity, getEntityDisplayName(entity))
        if (!seen.has(key)) {
          seen.add(key)
          documents.push(entity)
          addedCount += 1
        }
      }

      if (addedCount === 0 || page.length < RETURN_DOCUMENT_CATALOGUE_PAGE_SIZE) {
        break
      }

      offset += page.length
    }

    if (canUseCache && !signal?.aborted) {
      cachedReturnCatalogue = {
        yearEnd,
        expiresAt: Date.now() + RETURN_DOCUMENT_CATALOGUE_TTL_MS,
        items: documents,
      }
    }

    return documents
  }

  const promise = run().finally(() => {
    if (inflightReturnCatalogue?.promise === promise) {
      inflightReturnCatalogue = null
    }
  })

  if (canUseCache && !signal) {
    inflightReturnCatalogue = { yearEnd, promise }
  }

  return promise
}

export function mergeReportEntities(entities: ReportEntity[]): ReportEntity[] {
  const seen = new Set<string>()
  const result: ReportEntity[] = []

  for (const entity of entities) {
    const key = getReportEntityKey(entity, getEntityDisplayName(entity))
    if (!seen.has(key)) {
      seen.add(key)
      result.push(entity)
    }
  }

  return result
}

export function financialSelectionEntity(
  value: ReportSelectedValue,
  dataSource: number,
  field: number,
  nativeSalesDocument = usesSalesDocumentLookup(dataSource, field),
): ReportEntity {
  if (nativeSalesDocument) return salesDocumentSelectedEntity(value, field)
  if (dataSource !== 35) return value.Data
  if (field === 60) return financialBuyerManagerSelectedEntity(value)
  return field === 12 ? financialDocumentSelectedEntity(value) : value.Data
}

export function createSelectedValue(
  entity: ReportEntity,
  dataSource?: number,
  field?: number,
  nativeSalesDocument = usesSalesDocumentLookup(dataSource ?? -1, field ?? -1),
): ReportSelectedValue {
  const reference =
    dataSource === 35 && field === 60
      ? financialBuyerManagerEntityReference(entity)
      : dataSource === 35 && field === 12
        ? financialDocumentEntityReference(entity)
        : null
  return {
    Data: nativeSalesDocument ? { Id: entity.Id } : reference ?? entity,
    Name: getEntityDisplayName(entity),
    Value: dataSource === 39 || dataSource === 41 ? 0 : getReportEntityNumericValue(entity),
  }
}

export function getReportEntityKey(entity: ReportEntity, fallback = ''): string {
  const salesDocument = salesDocumentKey(entity)
  if (salesDocument) return salesDocument
  const manager = financialBuyerManagerEntityReference(entity)
  if (manager) return manager.Id
  const document = financialDocumentEntityReference(entity)
  if (document) return financialDocumentKey(document)
  return [
    entity.NetUid,
    entity.Id,
    entity.Code,
    entity.Value,
    entity.Name,
    entity.FullName,
    fallback,
  ]
    .filter((value) => value !== undefined && value !== null && value !== '')
    .join(':')
}

export function getReportEntityNumericValue(entity: ReportEntity): number {
  if (typeof entity.Value === 'number') {
    return entity.Value
  }

  if (typeof entity.Id === 'number') {
    return entity.Id
  }

  return 0
}

export function getSelectionRenderKey(selection: ReportSelection, index: number): string {
  const values = selection.Values.map((value) => getReportEntityKey(value.Data, value.Name)).join('|')

  return [
    selection.SelectedField.ParentType,
    selection.SelectedField.Name,
    selection.SelectedField.Type,
    selection.FilterCondition.Type,
    values,
    index,
  ]
    .filter((value) => value !== undefined && value !== null && value !== '')
    .join(':')
}
