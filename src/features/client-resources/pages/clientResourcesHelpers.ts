import { Building, Coins, MapPin, Package, ReceiptText, Ruler, Star, Truck, Users } from 'lucide-react'
import { createContext, type ComponentType, type ReactNode, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { getSortedPricingSourceDefinitions } from '../clientResourcePolicies'
import type {
  ClientResourceClientType,
  ClientResourceClientTypeRole,
  ClientResourceCurrency,
  ClientResourceEntity,
  ClientResourceMeasureUnit,
  ClientResourceOrganization,
  ClientResourcePerfectClient,
  ClientResourcePerfectClientValue,
  ClientResourcePricing,
  ClientResourcePricingType,
  ClientResourceRegion,
  ClientResourceRegionCode,
  ClientResourceStep,
  ClientResourceStorage,
  ClientResourceTaxInspection,
  ClientResourceTranslation,
  ClientResourceTransporter,
  ClientResourceTransporterType,
  ClientResourceValueTranslation,
  ClientResourceVatRate,
} from '../types'
import { CLIENT_RESOURCE_STEPS } from '../types'

export const DEFAULT_STEP: ClientResourceStep = 'regions'
export const ClientResourcesPanelActionContext = createContext<ReactNode>(null)
export const ClientResourcesFilterPatternContext = createContext(false)
export const ClientResourcesLoadingContext = createContext(false)
export const ClientResourcesTableToolbarContext = createContext<{
  setTarget: (target: HTMLDivElement | null) => void
  target: HTMLDivElement | null
} | null>(null)

export const RESOURCE_MONO_STYLE = { fontFamily: 'var(--font-mono)', letterSpacing: 0 } as const
export const BUYER_CLIENT_TYPE = 0
export const PERFECT_CLIENT_CHECKBOX_TYPE = 1
export const PERFECT_CLIENT_TOGGLE_TYPE = 2
export const CLIENT_RESOURCE_PAGE_SIZE = 20
export const PROTECTED_TRANSPORTER_CSS_CLASS = 'self_checkout_item_class'
export const REGION_CREATE_PERMISSION = PermissionKeys.ClientResources.Region.Create
export const REGION_CODE_CREATE_PERMISSION = PermissionKeys.ClientResources.RegionCode.Create
export const REGION_EDIT_PERMISSION = PermissionKeys.ClientResources.Region.Edit
export const REGION_DELETE_PERMISSION = PermissionKeys.ClientResources.Region.Delete
export const ORGANIZATION_CREATE_PERMISSION = PermissionKeys.ClientResources.Organization.Create
export const ORGANIZATION_EDIT_PERMISSION = PermissionKeys.ClientResources.Organization.Edit
export const ORGANIZATION_DELETE_PERMISSION = PermissionKeys.ClientResources.Organization.Delete
export const TAX_INSPECTION_CREATE_PERMISSION = PermissionKeys.ClientResources.TaxInspection.Create
export const TAX_INSPECTION_EDIT_PERMISSION = PermissionKeys.ClientResources.TaxInspection.Edit
export const TAX_INSPECTION_DELETE_PERMISSION = PermissionKeys.ClientResources.TaxInspection.Delete
export const PRICING_CREATE_PERMISSION = PermissionKeys.ClientResources.PricingRule.Create
export const PRICING_EDIT_PERMISSION = PermissionKeys.ClientResources.PricingRule.Edit
export const PRICING_DELETE_PERMISSION = PermissionKeys.ClientResources.PricingRule.Delete
export const PRICING_PRIORITY_PERMISSION = PermissionKeys.ClientResources.PricingRule.SetPriority
export const CURRENCY_CREATE_PERMISSION = PermissionKeys.ClientResources.Currency.Create
export const CURRENCY_EDIT_PERMISSION = PermissionKeys.ClientResources.Currency.Edit
export const CURRENCY_DELETE_PERMISSION = PermissionKeys.ClientResources.Currency.Delete
export const STORAGE_CREATE_PERMISSION = PermissionKeys.ClientResources.Storage.Create
export const STORAGE_EDIT_PERMISSION = PermissionKeys.ClientResources.Storage.Edit
export const STORAGE_DELETE_PERMISSION = PermissionKeys.ClientResources.Storage.Delete
export const MEASURE_UNIT_CREATE_PERMISSION = PermissionKeys.ClientResources.MeasureUnit.Create
export const MEASURE_UNIT_EDIT_PERMISSION = PermissionKeys.ClientResources.MeasureUnit.Edit
export const MEASURE_UNIT_DELETE_PERMISSION = PermissionKeys.ClientResources.MeasureUnit.Delete
export const PERFECT_CLIENT_CREATE_PERMISSION = PermissionKeys.ClientResources.PerfectClient.Create
export const PERFECT_CLIENT_EDIT_PERMISSION = PermissionKeys.ClientResources.PerfectClient.Edit
export const PERFECT_CLIENT_DELETE_PERMISSION = PermissionKeys.ClientResources.PerfectClient.Delete
export const VAT_RATE_CREATE_PERMISSION = PermissionKeys.ClientResources.VatRate.Create
export const TRANSPORTER_CREATE_PERMISSION = PermissionKeys.ClientResources.Transporter.Create
export const TRANSPORTER_EDIT_PERMISSION = PermissionKeys.ClientResources.Transporter.Edit
export const TRANSPORTER_DELETE_PERMISSION = PermissionKeys.ClientResources.Transporter.Delete
export const UKRAINE_CULTURE = 'uk'
export const SKIPPED_TRANSLATION_CULTURES = new Set(['pl'])
export const TYPE_TAXATION_OPTIONS = [
  { value: '0', label: 'Єдиний податок' },
  { value: '1', label: 'Єдиний податок + ПДВ' },
  { value: '2', label: 'Податок на прибуток' },
  { value: '3', label: 'Податок на прибуток + ПДВ' },
  { value: '4', label: 'Не платник' },
]

export type ResourceIcon = ComponentType<{ size?: number; strokeWidth?: number }>

export type ClientResourceSection = {
  description: string
  icon: ResourceIcon
  label: string
  step: ClientResourceStep
}

export type ResourceLoadState<T> = {
  data: T
  error: string | null
  isLoading: boolean
  reload: () => void
}

export type ResourceState<T> = {
  data: T
  error: string | null
  isLoading: boolean
  revision: number
}

export type ResourceAction<T> =
  | { type: 'loadStarted' }
  | { type: 'loadSucceeded'; data: T }
  | { type: 'loadFailed'; error: string }
  | { type: 'reload' }

export const CLIENT_RESOURCE_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {},
  density: 'compact',
} satisfies DataTableDefaultLayout

export type ResourceDataTableProps<TData extends ClientResourceEntity> = {
  columns: DataTableColumn<TData>[]
  data: TData[]
  emptyText?: ReactNode
  fillHeight?: boolean
  layoutVersion?: number | string
  minWidth?: number
  showLayoutControls?: boolean
  portalToolbar?: boolean
  tableId: string
}

export type ClientResourcePagination = {
  page: number
  pageSize: number
  totalPages: number
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
  onReset: () => void
}

export function useClientResourcePagination<T>(items: T[]) {
  const [requestedPage, setRequestedPage] = useState(1)
  const [pageSize, setPageSize] = useState(CLIENT_RESOURCE_PAGE_SIZE)
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
  const page = Math.min(requestedPage, totalPages)

  const data = useMemo(
    () => items.slice((page - 1) * pageSize, page * pageSize),
    [items, page, pageSize],
  )
  const onPageSizeChange = useCallback((nextPageSize: number) => {
    setRequestedPage(1)
    setPageSize(nextPageSize)
  }, [])
  const onReset = useCallback(() => setRequestedPage(1), [])

  return {
    data,
    page,
    pageSize,
    totalPages,
    onPageChange: setRequestedPage,
    onPageSizeChange,
    onReset,
  }
}

export type RegionEditorState = {
  mode: 'create' | 'edit'
  region?: ClientResourceRegion
}

export type RegionCodeEditorState = {
  mode: 'create' | 'edit'
  region: ClientResourceRegion
  regionCode?: ClientResourceRegionCode
}

export type RegionCodeFormValues = {
  City: string
  District: string
  Value: string
}

export type ClientResourceDeleteTarget =
  | {
      type: 'region'
      region: ClientResourceRegion
    }
  | {
      type: 'regionCode'
      regionCode: ClientResourceRegionCode
    }
  | {
      type: 'organization'
      organization: ClientResourceOrganization
    }
  | {
      type: 'taxInspection'
      taxInspection: ClientResourceTaxInspection
    }
  | {
      type: 'pricing'
      pricing: ClientResourcePricing
    }
  | {
      type: 'currency'
      currency: ClientResourceCurrency
    }
  | {
      type: 'storage'
      storage: ClientResourceStorage
    }
  | {
      type: 'measureUnit'
      measureUnit: ClientResourceMeasureUnit
    }
  | {
      type: 'perfectClient'
      perfectClient: ClientResourcePerfectClient
    }
  | {
      type: 'transporter'
      transporter: ClientResourceTransporter
    }

export type OrganizationEditorState = {
  mode: 'create' | 'edit'
  organization?: ClientResourceOrganization
}

export type OrganizationFormValues = {
  Address: string
  Code: string
  CurrencyId: string
  FullName: string
  IsIndividual: boolean
  IsVatAgreements: boolean
  MainPaymentRegisterId: string
  Manager: string
  Name: string
  PFURegistrationDate: string
  PFURegistrationNumber: string
  PhoneNumber: string
  PriceSourceIsAmg: boolean
  RegistrationDate: string
  RegistrationNumber: string
  SROI: string
  StorageId: string
  TIN: string
  TaxInspectionId: string
  TranslationName: string
  TypeTaxation: string
  USREOU: string
  VatRateId: string
}

export type CurrencyEditorState = {
  currency?: ClientResourceCurrency
  mode: 'create' | 'edit'
}

export type CurrencyFormValues = {
  Code: string
  Name: string
}

export type TaxInspectionEditorState = {
  mode: 'create' | 'edit'
  taxInspection?: ClientResourceTaxInspection
}

export type TaxInspectionFormValues = {
  InspectionAddress: string
  InspectionName: string
  InspectionNumber: string
  InspectionRegionCode: string
  InspectionRegionName: string
  InspectionType: string
  InspectionUSREOU: string
}

export type PricingEditorState = {
  mode: 'create' | 'edit'
  pricing?: ClientResourcePricing
}

export type PricingSourceFormValues = {
  BasePricingId: string
  ExtraCharge: string
  ForVat: boolean
  ImportedForAmg: boolean
}

export type PricingFormValues = {
  BasePricingId: string
  Comment: string
  CurrencyId: string
  ExtraCharge: string
  ForVat: boolean
  Name: string
  PriceTypeId: string
  SourceDefinitions: PricingSourceFormValues[]
}

export type StorageEditorState = {
  mode: 'create' | 'edit'
  storage?: ClientResourceStorage
}

export type StorageFormValues = {
  AvailableForReSale: boolean
  ForDefective: boolean
  ForEcommerce: boolean
  ForVatProducts: boolean
  IsResale: boolean
  Name: string
  OrganizationId: string
  RetailPriority: string
}

export type MeasureUnitEditorState = {
  measureUnit?: ClientResourceMeasureUnit
  mode: 'create' | 'edit'
}

export type MeasureUnitFormValues = {
  CodeOneC: string
  Description: string
  Name: string
}

export type PerfectClientEditorState = {
  mode: 'create' | 'edit'
  perfectClient?: ClientResourcePerfectClient
}

export type PerfectClientFormValues = {
  Description: string
  Lable: string
  Name: string
  ToggleValueLeft: string
  ToggleValueRight: string
  Type: string
  Value: string
}

export type ReserveEditorState = {
  role: ClientResourceClientTypeRole
}

export type TransporterEditorState = {
  mode: 'create' | 'edit'
  transporter?: ClientResourceTransporter
}

export type TransporterFormValues = {
  CssClass: string
  ImageUrl: string
  ImageFile: File | null
  Name: string
  Priority: string
}

export const RESOURCE_SECTIONS: ClientResourceSection[] = [
  {
    step: 'regions',
    label: 'Регіони',
    description: 'Регіони та коди регіонів',
    icon: MapPin,
  },
  {
    step: 'perfect-clients',
    label: 'Ідеальний клієнт',
    description: 'Параметри за ролями клієнтів',
    icon: Star,
  },
  {
    step: 'organizations',
    label: 'Організації',
    description: 'Юридичні особи та реквізити',
    icon: Building,
  },
  {
    step: 'tax-inspectation',
    label: 'Податкові інспекції',
    description: 'Довідник інспекцій',
    icon: ReceiptText,
  },
  {
    step: 'pricing',
    label: 'Ціноутворення',
    description: 'Типи цін та націнки',
    icon: Coins,
  },
  {
    step: 'currencies',
    label: 'Валюти',
    description: 'Валютні довідники',
    icon: Coins,
  },
  {
    step: 'storages',
    label: 'Склади',
    description: 'Складські майданчики',
    icon: Package,
  },
  {
    step: 'measure-unit',
    label: 'Одиниці виміру',
    description: 'Коди та назви одиниць',
    icon: Ruler,
  },
  {
    step: 'product-reserve',
    label: 'Резерв товару',
    description: 'Дні резерву за ролями',
    icon: Users,
  },
  {
    step: 'carrier',
    label: 'Перевізники',
    description: 'Типи та записи перевізників',
    icon: Truck,
  },
]

export function normalizeTableIdPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '') || 'table'
}

export function useResourceData<T>(loader: () => Promise<T>, initialData: T): ResourceLoadState<T> {
  const [state, dispatch] = useReducer(resourceReducer<T>, initialData, createInitialResourceState)
  const reload = useCallback(() => dispatch({ type: 'reload' }), [])

  useEffect(() => {
    let ignore = false

    dispatch({ type: 'loadStarted' })

    loader()
      .then((result) => {
        if (!ignore) {
          dispatch({ type: 'loadSucceeded', data: result })
        }
      })
      .catch((loadError: unknown) => {
        if (!ignore) {
          dispatch({ type: 'loadFailed', error: loadError instanceof Error ? loadError.message : translate('Невідома помилка') })
        }
      })

    return () => {
      ignore = true
    }
  }, [loader, state.revision])

  return {
    data: state.data,
    error: state.error,
    isLoading: state.isLoading,
    reload,
  }
}

export function createInitialResourceState<T>(initialData: T): ResourceState<T> {
  return {
    data: initialData,
    error: null,
    isLoading: true,
    revision: 0,
  }
}

export function resourceReducer<T>(state: ResourceState<T>, action: ResourceAction<T>): ResourceState<T> {
  switch (action.type) {
    case 'loadStarted':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    case 'loadSucceeded':
      return {
        ...state,
        data: action.data,
        isLoading: false,
      }
    case 'loadFailed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
      }
    case 'reload':
      return {
        ...state,
        revision: state.revision + 1,
      }
    default:
      return state
  }
}

export function isClientResourceStep(value: string | undefined): value is ClientResourceStep {
  return CLIENT_RESOURCE_STEPS.includes(value as ClientResourceStep)
}

export function getSection(step: ClientResourceStep): ClientResourceSection {
  return RESOURCE_SECTIONS.find((section) => section.step === step) || RESOURCE_SECTIONS[0]
}

export function getBuyerRoles(clientTypes: ClientResourceClientType[]): ClientResourceClientTypeRole[] {
  return clientTypes.find((clientType) => clientType.Type === BUYER_CLIENT_TYPE)?.ClientTypeRoles || []
}

export function toSelectOption(role: ClientResourceClientTypeRole) {
  return {
    value: String(role.Id),
    label: displayValue(role.Name),
  }
}

export function getRoleSelectOptions(roles: ClientResourceClientTypeRole[]) {
  return roles.reduce<Array<{ label: string; value: string }>>((options, role) => {
    if (typeof role.Id === 'number' && role.Id > 0) {
      options.push(toSelectOption(role))
    }

    return options
  }, [])
}

export function pickDefaultTransporterType(types: ClientResourceTransporterType[]): ClientResourceTransporterType | undefined {
  return types.find(isUkraineTransporterType)
}

export function isUkraineTransporterType(type: ClientResourceTransporterType): boolean {
  const name = (type.Name || '').toLowerCase()

  return type.Id === 1 || name.includes('ua') || name.includes('ukraine') || name.includes('укр')
}

export function getEntityKey(entity?: ClientResourceEntity | null, fallback?: number): string {
  return entity?.NetUid || String(entity?.Id ?? fallback ?? '')
}

export function regionCodeToFormValues(regionCode?: ClientResourceRegionCode): RegionCodeFormValues {
  return {
    City: regionCode?.City || '',
    District: regionCode?.District || '',
    Value: regionCode?.Value || '',
  }
}

export function validateRegionName(name: string): string | null {
  const normalizedName = name.trim()

  if (!normalizedName) {
    return translate('Вкажіть назву регіону')
  }

  if (normalizedName.length > 5) {
    return translate('Назва регіону має бути не довша за 5 символів')
  }

  return null
}

export function validateRegionCode(values: RegionCodeFormValues): string | null {
  const value = values.Value.trim()

  if (!value) {
    return translate('Вкажіть код регіону')
  }

  if (value.length > 10) {
    return translate('Код регіону має бути не довший за 10 символів')
  }

  return null
}

export function getDeleteTargetMessage(target: ClientResourceDeleteTarget | null): string {
  if (!target) {
    return translate('Підтвердіть видалення запису.')
  }

  if (target.type === 'region') {
    return `${translate('Видалити регіон')} "${displayValue(target.region.Name)}"?`
  }

  if (target.type === 'regionCode') {
    return `${translate('Видалити код регіону')} "${displayValue(target.regionCode.Value)}"?`
  }

  if (target.type === 'organization') {
    return `${translate('Видалити організацію')} "${displayTranslatedEntity(target.organization.Name, target.organization.OrganizationTranslations)}"?`
  }

  if (target.type === 'taxInspection') {
    return `${translate('Видалити налогову інспекцію')} "${displayValue(target.taxInspection.InspectionName)}"?`
  }

  if (target.type === 'pricing') {
    return `${translate('Видалити правило')} "${displayTranslatedEntity(target.pricing.Name, target.pricing.PricingTranslations)}"?`
  }

  if (target.type === 'currency') {
    return `${translate('Видалити валюту')} "${displayCurrency(target.currency)}"?`
  }

  if (target.type === 'storage') {
    return `${translate('Видалити склад')} "${displayValue(target.storage.Name)}"?`
  }

  if (target.type === 'measureUnit') {
    return `${translate('Видалити одиницю')} "${displayValue(target.measureUnit.Name)}"?`
  }

  if (target.type === 'perfectClient') {
    return `${translate('Видалити параметр')} "${displayTranslatedEntity(target.perfectClient.Name, target.perfectClient.PerfectClientTranslations)}"?`
  }

  return `${translate('Архівувати перевізника')} "${displayValue(target.transporter.Name)}"?`
}

export function perfectClientToFormValues(perfectClient?: ClientResourcePerfectClient): PerfectClientFormValues {
  const toggleValues = perfectClient?.Values || []

  return {
    Description: perfectClient?.Description || '',
    Lable: perfectClient?.Lable || '',
    Name: getTranslatedFormName(perfectClient?.Name, perfectClient?.PerfectClientTranslations),
    ToggleValueLeft: getPerfectClientValueFormText(toggleValues[0]),
    ToggleValueRight: getPerfectClientValueFormText(toggleValues[1]),
    Type: String(perfectClient?.Type || PERFECT_CLIENT_TOGGLE_TYPE),
    Value: perfectClient?.Value || '',
  }
}

export function validatePerfectClientForm(values: PerfectClientFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву параметра')
  }

  if (Number(values.Type) === PERFECT_CLIENT_TOGGLE_TYPE) {
    if (!values.ToggleValueLeft.trim() || !values.ToggleValueRight.trim()) {
      return translate('Вкажіть обидва значення перемикача')
    }
  }

  return null
}

export function buildPerfectClientPayload(
  perfectClient: ClientResourcePerfectClient | undefined,
  values: PerfectClientFormValues,
  role: ClientResourceClientTypeRole,
): ClientResourcePerfectClient {
  const name = values.Name.trim()
  const type = Number(values.Type || PERFECT_CLIENT_TOGGLE_TYPE)
  const isToggle = type === PERFECT_CLIENT_TOGGLE_TYPE

  return {
    ...(perfectClient || {}),
    ClientTypeRole: role,
    ClientTypeRoleId: role.Id,
    Description: values.Description.trim(),
    Lable: values.Lable.trim(),
    Name: name,
    PerfectClientTranslations: buildNameTranslations(perfectClient?.PerfectClientTranslations, name),
    Type: type,
    Value: isToggle ? '' : values.Value.trim(),
    Values: isToggle
      ? buildPerfectClientValues(perfectClient?.Values, values)
      : [],
  }
}

export function buildPerfectClientValues(
  currentValues: ClientResourcePerfectClientValue[] | undefined,
  values: PerfectClientFormValues,
): ClientResourcePerfectClientValue[] {
  return [
    buildPerfectClientValue(currentValues?.[0], values.ToggleValueLeft.trim()),
    buildPerfectClientValue(currentValues?.[1], values.ToggleValueRight.trim()),
  ]
}

export function buildPerfectClientValue(
  currentValue: ClientResourcePerfectClientValue | undefined,
  value: string,
): ClientResourcePerfectClientValue {
  return {
    ...(currentValue || {}),
    Value: value,
    PerfectClientValueTranslations: buildValueTranslations(currentValue?.PerfectClientValueTranslations, value),
  }
}

export function buildValueTranslations(
  translations: ClientResourceValueTranslation[] | undefined,
  value: string,
): ClientResourceValueTranslation[] {
  const currentTranslations = translations || []
  const ukTranslation = currentTranslations.find((translation) => translation.CultureCode === UKRAINE_CULTURE)
  const otherTranslations = currentTranslations.filter(
    (translation) => Boolean(translation.CultureCode) && translation.CultureCode !== UKRAINE_CULTURE,
  )

  return [
    {
      ...(ukTranslation || {}),
      CultureCode: UKRAINE_CULTURE,
      Value: value,
    },
    ...otherTranslations,
  ]
}

export function getPerfectClientValueFormText(value?: ClientResourcePerfectClientValue): string {
  return (
    value?.PerfectClientValueTranslations?.find((translation) => translation.CultureCode === UKRAINE_CULTURE)?.Value?.trim()
    || value?.Value
    || ''
  )
}

export function taxInspectionToFormValues(taxInspection?: ClientResourceTaxInspection): TaxInspectionFormValues {
  return {
    InspectionAddress: taxInspection?.InspectionAddress || '',
    InspectionName: taxInspection?.InspectionName || '',
    InspectionNumber: taxInspection?.InspectionNumber || '',
    InspectionRegionCode: taxInspection?.InspectionRegionCode || '',
    InspectionRegionName: taxInspection?.InspectionRegionName || '',
    InspectionType: taxInspection?.InspectionType || '',
    InspectionUSREOU: taxInspection?.InspectionUSREOU || '',
  }
}

export function buildTaxInspectionPayload(
  taxInspection: ClientResourceTaxInspection | undefined,
  values: TaxInspectionFormValues,
): ClientResourceTaxInspection {
  return {
    ...(taxInspection || {}),
    InspectionAddress: values.InspectionAddress.trim(),
    InspectionName: values.InspectionName.trim(),
    InspectionNumber: values.InspectionNumber.trim(),
    InspectionRegionCode: values.InspectionRegionCode.trim(),
    InspectionRegionName: values.InspectionRegionName.trim(),
    InspectionType: values.InspectionType.trim(),
    InspectionUSREOU: values.InspectionUSREOU.trim(),
  }
}

export function pricingToFormValues(
  pricing?: ClientResourcePricing,
  defaults?: {
    basePricings: ClientResourcePricing[]
    currencies: ClientResourceCurrency[]
    priceTypes: ClientResourcePricingType[]
  },
): PricingFormValues {
  return {
    BasePricingId: toOptionalEntityId(pricing?.BasePricingId ?? pricing?.BasePricing?.Id ?? defaults?.basePricings[0]?.Id),
    Comment: pricing?.Comment || '',
    CurrencyId: toOptionalEntityId(pricing?.CurrencyId ?? pricing?.Currency?.Id ?? defaults?.currencies[0]?.Id),
    ExtraCharge: typeof pricing?.ExtraCharge === 'number' ? String(pricing.ExtraCharge) : '0',
    ForVat: pricing?.ForVat === true,
    Name: getTranslatedFormName(pricing?.Name, pricing?.PricingTranslations),
    PriceTypeId: toOptionalEntityId(pricing?.PriceTypeId ?? pricing?.PriceType?.Id ?? defaults?.priceTypes[0]?.Id),
    SourceDefinitions: pricing?.IsSourceManaged
      ? getSortedPricingSourceDefinitions(pricing).map((definition) => ({
        BasePricingId: toOptionalEntityId(definition.BasePricingId ?? undefined),
        ExtraCharge: String(definition.ExtraCharge ?? 0),
        ForVat: definition.ForVat === true,
        ImportedForAmg: definition.ImportedForAmg === true,
      }))
      : [],
  }
}

export function validatePricingForm(
  values: PricingFormValues,
  priceTypes: ClientResourcePricingType[],
  pricing?: ClientResourcePricing,
): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву правила')
  }

  if (pricing?.IsSourceManaged && values.SourceDefinitions.length > 0) {
    return values.SourceDefinitions.every((definition) => Number.isFinite(Number(definition.ExtraCharge || 0)))
      ? null
      : translate('Вкажіть коректну націнку')
  }

  const extraCharge = Number(values.ExtraCharge || 0)
  const priceTypeSelection = resolveReferenceSelection(
    priceTypes,
    values.PriceTypeId,
    pricing?.PriceType,
    pricing?.PriceTypeId,
  )
  const priceType = priceTypeSelection.entity

  if (shouldShowCalculatedPriceOptions(priceType, pricing) && !values.BasePricingId) {
    return translate('Оберіть базову ціну')
  }

  if (!Number.isFinite(extraCharge)) {
    return translate('Вкажіть коректну націнку')
  }

  if (shouldShowCalculatedPriceOptions(priceType, pricing) && extraCharge === 0) {
    return translate('Вкажіть націнку для розрахункової ціни')
  }

  return null
}

export function buildPricingPayload(
  pricing: ClientResourcePricing | undefined,
  values: PricingFormValues,
  resources: {
    basePricings: ClientResourcePricing[]
    currencies: ClientResourceCurrency[]
    priceTypes: ClientResourcePricingType[]
  },
): ClientResourcePricing {
  const basePricingSelection = resolveReferenceSelection(
    resources.basePricings,
    values.BasePricingId,
    pricing?.BasePricing,
    pricing?.BasePricingId,
  )
  const currencySelection = resolveReferenceSelection(
    resources.currencies,
    values.CurrencyId,
    pricing?.Currency,
    pricing?.CurrencyId,
  )
  const priceTypeSelection = resolveReferenceSelection(
    resources.priceTypes,
    values.PriceTypeId,
    pricing?.PriceType,
    pricing?.PriceTypeId,
  )
  const currency = currencySelection.entity || (!values.CurrencyId ? resources.currencies[0] : undefined)
  const priceType = priceTypeSelection.entity || (!values.PriceTypeId ? resources.priceTypes[0] : undefined)
  const isCalculated = shouldShowCalculatedPriceOptions(priceType, pricing)
  const name = values.Name.trim()

  if (pricing?.IsSourceManaged && values.SourceDefinitions.length > 0) {
    const editable = pricing.SourceFieldsEditable === true
    const original = getSortedPricingSourceDefinitions(pricing)
    const sourceDefinitions = values.SourceDefinitions.map((definition) => {
      const stored = original.find((item) => item.ImportedForAmg === definition.ImportedForAmg)

      return {
        BasePricingId: editable
          ? (definition.BasePricingId ? Number(definition.BasePricingId) : null)
          : stored?.BasePricingId ?? null,
        CalculatedExtraCharge: stored?.CalculatedExtraCharge ?? 0,
        ExtraCharge: Number(definition.ExtraCharge || 0),
        ForVat: editable ? definition.ForVat : stored?.ForVat === true,
        ImportedForAmg: definition.ImportedForAmg,
      }
    })
    const fenix = sourceDefinitions.find((definition) => !definition.ImportedForAmg) || sourceDefinitions[0]

    return {
      ...pricing,
      Comment: values.Comment.trim(),
      Currency: currency,
      CurrencyId: currency?.Id ?? currencySelection.id,
      ExtraCharge: fenix.ExtraCharge,
      Name: name,
      PriceType: priceType,
      PriceTypeId: priceType?.Id ?? priceTypeSelection.id,
      PricingTranslations: buildNameTranslations(pricing.PricingTranslations, name),
      SourceDefinitions: sourceDefinitions,
    }
  }

  return {
    ...(pricing || {}),
    BasePricing: isCalculated ? basePricingSelection.entity : undefined,
    BasePricingId: isCalculated ? (basePricingSelection.entity?.Id ?? basePricingSelection.id) : undefined,
    Comment: values.Comment.trim(),
    Currency: currency,
    CurrencyId: currency?.Id ?? currencySelection.id,
    ExtraCharge: isCalculated ? Number(values.ExtraCharge || 0) : 0,
    ForVat: values.ForVat,
    Name: name,
    PriceType: priceType,
    PriceTypeId: priceType?.Id ?? priceTypeSelection.id,
    PricingTranslations: buildNameTranslations(pricing?.PricingTranslations, name),
  }
}

export function currencyToFormValues(currency?: ClientResourceCurrency): CurrencyFormValues {
  return {
    Code: currency?.Code || '',
    Name: getTranslatedFormName(currency?.Name, currency?.CurrencyTranslations),
  }
}

export function validateCurrencyForm(values: CurrencyFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву валюти')
  }

  return null
}

export function buildCurrencyPayload(
  currency: ClientResourceCurrency | undefined,
  values: CurrencyFormValues,
): ClientResourceCurrency {
  const name = values.Name.trim()

  return {
    ...(currency || {}),
    Code: values.Code.trim(),
    CurrencyTranslations: buildNameTranslations(currency?.CurrencyTranslations, name),
    Name: name,
  }
}

export function storageToFormValues(
  storage?: ClientResourceStorage,
): StorageFormValues {
  return {
    AvailableForReSale: storage?.AvailableForReSale === true,
    ForDefective: storage?.ForDefective === true,
    ForEcommerce: storage?.ForEcommerce === true,
    ForVatProducts: storage?.ForVatProducts === true,
    IsResale: storage?.IsResale === true,
    Name: storage?.Name || '',
    OrganizationId: toOptionalEntityId(storage?.OrganizationId ?? storage?.Organization?.Id),
    RetailPriority: typeof storage?.RetailPriority === 'number' ? String(storage.RetailPriority) : '',
  }
}

export function validateStorageForm(values: StorageFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву складу')
  }

  if (values.RetailPriority && !Number.isFinite(Number(values.RetailPriority))) {
    return translate('Вкажіть коректний пріоритет')
  }

  return null
}

export function buildStoragePayload(
  storage: ClientResourceStorage | undefined,
  values: StorageFormValues,
  organizations: ClientResourceOrganization[],
): ClientResourceStorage {
  const organizationSelection = resolveReferenceSelection(
    organizations,
    values.OrganizationId,
    storage?.Organization,
    storage?.OrganizationId,
  )

  return {
    ...(storage || {}),
    AvailableForReSale: values.ForVatProducts && values.AvailableForReSale,
    ForDefective: values.ForDefective,
    ForEcommerce: values.ForEcommerce,
    ForVatProducts: values.ForVatProducts,
    IsResale: values.IsResale,
    Locale: storage?.Locale || UKRAINE_CULTURE,
    Name: values.Name.trim(),
    Organization: organizationSelection.entity,
    OrganizationId: organizationSelection.entity?.Id ?? organizationSelection.id,
    RetailPriority: values.RetailPriority ? Number(values.RetailPriority) : undefined,
  }
}

export function measureUnitToFormValues(measureUnit?: ClientResourceMeasureUnit): MeasureUnitFormValues {
  return {
    CodeOneC: measureUnit?.CodeOneC || '',
    Description: measureUnit?.Description || '',
    Name: measureUnit?.Name || '',
  }
}

export function validateMeasureUnitForm(values: MeasureUnitFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву одиниці')
  }

  if (!values.Description.trim()) {
    return translate('Вкажіть повну назву одиниці')
  }

  return null
}

export function buildMeasureUnitPayload(
  measureUnit: ClientResourceMeasureUnit | undefined,
  values: MeasureUnitFormValues,
): ClientResourceMeasureUnit {
  return {
    ...(measureUnit || {}),
    CodeOneC: values.CodeOneC.trim(),
    Description: values.Description.trim(),
    Name: values.Name.trim(),
  }
}

export function transporterToFormValues(transporter?: ClientResourceTransporter): TransporterFormValues {
  return {
    CssClass: transporter?.CssClass || '',
    ImageUrl: transporter?.ImageUrl || '',
    ImageFile: null,
    Name: transporter?.Name || '',
    Priority: typeof transporter?.Priority === 'number' ? String(transporter.Priority) : '',
  }
}

export function validateTransporterForm(values: TransporterFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву перевізника')
  }

  if (values.Priority && !Number.isFinite(Number(values.Priority))) {
    return translate('Вкажіть коректний пріоритет')
  }

  return null
}

export function buildTransporterPayload(
  transporter: ClientResourceTransporter | undefined,
  values: TransporterFormValues,
  transporterType: ClientResourceTransporterType,
): FormData {
  const nextTransporter: ClientResourceTransporter = {
    ...(transporter || {}),
    CssClass: values.CssClass.trim(),
    ImageUrl: values.ImageUrl.trim(),
    Name: values.Name.trim(),
    Priority: values.Priority ? Number(values.Priority) : undefined,
    TransporterType: transporterType,
    TransporterTypeId: transporterType.Id,
  }
  const formData = new FormData()

  formData.append('entity', JSON.stringify(nextTransporter))

  if (values.ImageFile) {
    formData.append('image', values.ImageFile)
  }

  return formData
}

export function getTranslatedFormName(baseName?: string, translations?: ClientResourceTranslation[]): string {
  return getUkrainianTranslationName(translations) || baseName || ''
}

export function buildNameTranslations(
  translations: ClientResourceTranslation[] | undefined,
  name: string,
): ClientResourceTranslation[] {
  const currentTranslations = translations || []
  const ukTranslation = currentTranslations.find((translation) => translation.CultureCode === UKRAINE_CULTURE)
  const otherTranslations = currentTranslations.filter(
    (translation) => Boolean(translation.CultureCode) && translation.CultureCode !== UKRAINE_CULTURE,
  )

  return [
    {
      ...(ukTranslation || {}),
      CultureCode: UKRAINE_CULTURE,
      Name: name,
    },
    ...otherTranslations,
  ]
}

export function organizationToFormValues(
  organization?: ClientResourceOrganization,
): OrganizationFormValues {
  return {
    Address: organization?.Address || '',
    Code: organization?.Code || '',
    CurrencyId: toOptionalEntityId(organization?.CurrencyId ?? organization?.Currency?.Id),
    FullName: organization?.FullName || '',
    IsIndividual: organization?.IsIndividual === true,
    IsVatAgreements: organization?.IsVatAgreements === true,
    MainPaymentRegisterId: toOptionalEntityId(
      organization?.MainPaymentRegister?.Id
      ?? organization?.PaymentRegisters?.find((register) => register.IsMain)?.Id
      ?? organization?.PaymentRegisters?.[0]?.Id,
    ),
    Manager: organization?.Manager || '',
    Name: getOrganizationFormName(organization),
    PFURegistrationDate: toDateFieldValue(organization?.PFURegistrationDate),
    PFURegistrationNumber: organization?.PFURegistrationNumber || '',
    PhoneNumber: organization?.PhoneNumber || '',
    PriceSourceIsAmg: organization?.PriceSourceIsAmg === true,
    RegistrationDate: toDateFieldValue(organization?.RegistrationDate),
    RegistrationNumber: organization?.RegistrationNumber || '',
    SROI: organization?.SROI || '',
    StorageId: toOptionalEntityId(organization?.StorageId ?? organization?.Storage?.Id),
    TIN: organization?.TIN || '',
    TaxInspectionId: toOptionalEntityId(
      organization?.TaxInspectionId ?? organization?.TaxInspection?.Id,
    ),
    TranslationName: getAlternativeTranslation(organization)?.Name?.trim() || '',
    TypeTaxation: String(organization?.TypeTaxation ?? 0),
    USREOU: organization?.USREOU || '',
    VatRateId: toOptionalEntityId(organization?.VatRateId ?? organization?.VatRate?.Id),
  }
}

export function validateOrganizationForm(values: OrganizationFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву організації')
  }

  return null
}

export function buildOrganizationPayload(
  organization: ClientResourceOrganization | undefined,
  values: OrganizationFormValues,
  resources: {
    currencies: ClientResourceCurrency[]
    storages: ClientResourceStorage[]
    taxInspections: ClientResourceTaxInspection[]
    vatRates: ClientResourceVatRate[]
  },
): ClientResourceOrganization {
  const currencySelection = resolveReferenceSelection(
    resources.currencies,
    values.CurrencyId,
    organization?.Currency,
    organization?.CurrencyId,
  )
  const storageSelection = resolveReferenceSelection(
    resources.storages,
    values.StorageId,
    organization?.Storage,
    organization?.StorageId,
  )
  const taxInspectionSelection = resolveReferenceSelection(
    resources.taxInspections,
    values.TaxInspectionId,
    organization?.TaxInspection,
    organization?.TaxInspectionId,
  )
  const vatRateSelection = resolveReferenceSelection(
    resources.vatRates,
    values.VatRateId,
    organization?.VatRate,
    organization?.VatRateId,
  )
  const mainPaymentRegister = findEntityById(organization?.PaymentRegisters || [], values.MainPaymentRegisterId)
    || (values.MainPaymentRegisterId && Number(values.MainPaymentRegisterId) === organization?.MainPaymentRegister?.Id
      ? organization?.MainPaymentRegister
      : undefined)

  return {
    ...(organization || {}),
    Address: values.Address.trim(),
    Code: values.Code.trim(),
    Culture: organization?.Culture || UKRAINE_CULTURE,
    Currency: currencySelection.entity,
    CurrencyId: currencySelection.entity?.Id ?? currencySelection.id,
    FullName: values.FullName.trim(),
    IsIndividual: values.IsIndividual,
    IsVatAgreements: values.IsVatAgreements,
    MainPaymentRegister: mainPaymentRegister,
    Manager: values.Manager.trim(),
    Name: values.Name.trim(),
    OrganizationTranslations: buildOrganizationTranslations(organization, values),
    PFURegistrationDate: dateInputToIsoString(values.PFURegistrationDate),
    PFURegistrationNumber: values.PFURegistrationNumber.trim(),
    PhoneNumber: values.PhoneNumber.trim(),
    PriceSourceIsAmg: values.PriceSourceIsAmg,
    RegistrationDate: dateInputToIsoString(values.RegistrationDate),
    RegistrationNumber: values.RegistrationNumber.trim(),
    SROI: values.SROI.trim(),
    Storage: storageSelection.entity,
    StorageId: storageSelection.entity?.Id ?? storageSelection.id,
    TIN: values.TIN.trim(),
    TaxInspection: taxInspectionSelection.entity,
    TaxInspectionId: taxInspectionSelection.entity?.Id ?? taxInspectionSelection.id,
    TypeTaxation: Number(values.TypeTaxation || 0),
    USREOU: values.USREOU.trim(),
    VatRate: vatRateSelection.entity,
    VatRateId: vatRateSelection.entity?.Id ?? vatRateSelection.id,
  }
}

export function buildOrganizationTranslations(
  organization: ClientResourceOrganization | undefined,
  values: OrganizationFormValues,
): ClientResourceTranslation[] {
  const currentTranslations = organization?.OrganizationTranslations || []
  const ukTranslation = currentTranslations.find((translation) => translation.CultureCode === UKRAINE_CULTURE)
  const alternativeTranslation = getAlternativeTranslation(organization)
  const otherTranslations = currentTranslations.filter(
    (translation) => Boolean(translation.CultureCode) && translation.CultureCode !== UKRAINE_CULTURE,
  )
  const nextTranslations: ClientResourceTranslation[] = [
    {
      ...(ukTranslation || {}),
      CultureCode: UKRAINE_CULTURE,
      Name: values.Name.trim(),
    },
  ]

  otherTranslations.forEach((translation) => {
    nextTranslations.push({
      ...translation,
      Name: translation.CultureCode === alternativeTranslation?.CultureCode
        ? values.TranslationName.trim()
        : translation.Name,
    })
  })

  return nextTranslations
}

export function getOrganizationFormName(organization?: ClientResourceOrganization): string {
  return (
    getUkrainianTranslationName(organization?.OrganizationTranslations)
    || organization?.Name
    || ''
  )
}

export function getAlternativeTranslation(organization?: ClientResourceOrganization): ClientResourceTranslation | undefined {
  return organization?.OrganizationTranslations?.find(
    (translation) =>
      Boolean(translation.CultureCode)
      && translation.CultureCode !== UKRAINE_CULTURE
      && !isSkippedTranslationCulture(translation.CultureCode),
  )
}

export function toEntityOptions<T extends ClientResourceEntity>(items: T[], getLabel: (item: T) => string) {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    if (typeof item.Id === 'number') {
      options.push({
        value: String(item.Id),
        label: getLabel(item),
      })
    }

    return options
  }, [])
}

export function findEntityById<T extends ClientResourceEntity>(items: T[], idValue: string): T | undefined {
  const id = Number(idValue)

  if (!Number.isFinite(id)) {
    return undefined
  }

  return items.find((item) => item.Id === id)
}

export function withCurrentEntityOption<T extends ClientResourceEntity>(
  items: T[],
  current?: T,
): T[] {
  if (!current || typeof current.Id !== 'number') {
    return items
  }

  return items.some((item) => item.Id === current.Id) ? items : [current, ...items]
}

function resolveReferenceSelection<T extends ClientResourceEntity>(
  items: T[],
  selectedIdValue: string,
  originalEntity: T | undefined,
  originalScalarId: number | undefined,
): { entity: T | undefined; id: number | undefined } {
  if (!selectedIdValue) {
    return { entity: undefined, id: undefined }
  }

  const matched = findEntityById(items, selectedIdValue)
  if (matched) {
    return { entity: matched, id: matched.Id }
  }

  const selectedId = Number(selectedIdValue)
  const fallbackId = originalScalarId ?? originalEntity?.Id
  if (Number.isFinite(selectedId) && selectedId === fallbackId) {
    return { entity: originalEntity, id: fallbackId }
  }

  return { entity: undefined, id: Number.isFinite(selectedId) ? selectedId : undefined }
}

export function isCalculatedPricingType(priceType?: ClientResourcePricingType): boolean {
  const normalizedName = (priceType?.Name || '').trim().toLocaleLowerCase('uk')

  return (
    normalizedName.includes('розрах')
    || normalizedName.includes('calculat')
    || normalizedName.includes('rozlicz')
  )
}

export function shouldShowCalculatedPriceOptions(
  priceType?: ClientResourcePricingType,
  pricing?: ClientResourcePricing,
): boolean {
  if (isCalculatedPricingType(priceType)) {
    return true
  }

  if (!priceType) {
    return Boolean(
      isCalculatedPricingType(pricing?.PriceType)
      || pricing?.BasePricingId
      || pricing?.BasePricing
      || pricing?.ExtraCharge,
    )
  }

  const currentPriceTypeId = pricing?.PriceTypeId ?? pricing?.PriceType?.Id
  if (!priceType.Id || currentPriceTypeId !== priceType.Id) {
    return false
  }

  return Boolean(pricing?.BasePricingId || pricing?.BasePricing || pricing?.ExtraCharge)
}

export function toOptionalEntityId(id: number | undefined): string {
  return typeof id === 'number' && Number.isFinite(id) ? String(id) : ''
}

export function dateInputToIsoString(value: string): string | undefined {
  if (!value) {
    return undefined
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return undefined
  }

  const [year, month, day] = value.split('-').map(Number)
  const parsedDate = new Date(Date.UTC(year, month - 1, day, 0, 0, 0))

  return Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate.toISOString()
}

export function toDateFieldValue(value: Date | string | undefined): string {
  if (!value) {
    return ''
  }

  if (value instanceof Date) {
    return dateToInputValue(value)
  }

  const trimmedValue = value.trim()

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmedValue)) {
    return trimmedValue.slice(0, 10)
  }

  const parsedValue = new Date(trimmedValue)

  return Number.isNaN(parsedValue.getTime()) ? '' : dateToInputValue(parsedValue)
}

export function dateToInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export function formatVatRate(vatRate: ClientResourceVatRate): string {
  return typeof vatRate.Value === 'number' && Number.isFinite(vatRate.Value)
    ? `${vatRate.Value}%`
    : displayValue(vatRate.Value)
}

// Empty values render blank (docs/ui-patterns.md §5).
export function displayValue(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim() || ''
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  if (typeof value === 'boolean') {
    return value ? translate('Так') : translate('Ні')
  }

  return ''
}

export function displayCurrency(currency?: ClientResourceCurrency): string {
  if (!currency) {
    return '—'
  }

  const translatedName = displayTranslatedEntity(currency.Name, currency.CurrencyTranslations)

  if (currency.Code && translatedName !== '—') {
    return `${currency.Code} · ${translatedName}`
  }

  return currency.Code || translatedName
}

export function displayTranslatedEntity(baseName?: string, translations?: ClientResourceTranslation[]): string {
  return getUkrainianTranslationName(translations) || displayValue(baseName)
}

export function getTranslationNames(translations?: ClientResourceTranslation[]): string[] {
  return (translations || []).reduce<string[]>((names, translation) => {
    if (isSkippedTranslationCulture(translation.CultureCode)) {
      return names
    }

    const name = translation.Name?.trim()

    if (name) {
      names.push(name)
    }

    return names
  }, [])
}

export function getUkrainianTranslationName(translations?: ClientResourceTranslation[]): string {
  return translations?.find((translation) => translation.CultureCode === UKRAINE_CULTURE)?.Name?.trim() || ''
}

export function isSkippedTranslationCulture(cultureCode?: string): boolean {
  const normalizedCulture = cultureCode?.toLowerCase()

  return Boolean(normalizedCulture && (
    SKIPPED_TRANSLATION_CULTURES.has(normalizedCulture) || normalizedCulture.startsWith('pl-')
  ))
}

export function matchesSearch(search: string, values: unknown[]): boolean {
  const query = search.trim().toLowerCase()

  if (!query) {
    return true
  }

  return values.some((value) => {
    if (value === null || typeof value === 'undefined') {
      return false
    }

    return String(value).toLowerCase().includes(query)
  })
}

export function formatPercent(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—'
  }

  return `${value}%`
}
