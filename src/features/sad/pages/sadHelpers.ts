import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import type { DocumentExportItem } from '../../../shared/ui/document-export-modal/DocumentExportModal'
import type { DocumentOutcomePaymentSource } from '../../document-outcome-payment/types'
import type {
  Sad,
  SadAgreement,
  SadClient,
  SadClientAgreement,
  SadItem,
  SadOrganization,
  SadOrganizationClient,
  SadOrganizationClientAgreement,
  SadPallet,
  SadPalletItem,
  SadPrintDocument,
  SadProduct,
  SadSpecificationParseConfiguration,
  SadStatham,
  SadStathamCar,
  SadTypeValue,
} from '../types'
import { SAD_TYPES } from '../types'

export const DEFAULT_PAGE_SIZE = 20
export const PAGE_SIZE_OPTIONS = ['20', '40', '60', '100']

export const SAD_LIST_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['fromDate', 'number'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const SAD_LIST_TABLE_CELL_STYLE = {
  display: 'block',
  lineHeight: '18px',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const

export const SAD_LIST_TABLE_CELL_MONO_STYLE = {
  ...SAD_LIST_TABLE_CELL_STYLE,
  fontFamily: 'var(--font-mono)',
  fontWeight: 600,
  letterSpacing: 0,
} as const

export const SAD_ITEMS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['select', 'vendorCode', 'product'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const SAD_SPEC_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'product'],
    right: ['actions'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const numberFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
})

const qtyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})

const sadDateFormatter = new Intl.DateTimeFormat('uk-UA')

export type EditorMode = 'base' | 'sale' | 'tir'

export type SelectOption = {
  label: string
  value: string
}

export type PalletTableRow = SadPalletItem & {
  __pallet: SadPallet
  __rowId: string
}

export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  return String(value)
}

export function buildSadPayload({
  isSend,
  marginAmount,
  sad,
  selectedClient,
  selectedClientAgreement,
  selectedOrganization,
  selectedOrganizationClient,
  selectedOrganizationClientAgreement,
  selectedStatham,
  selectedStathamCar,
}: {
  isSend: boolean
  marginAmount: number | ''
  sad: Sad
  selectedClient?: SadClient | null
  selectedClientAgreement?: SadClientAgreement | null
  selectedOrganization?: SadOrganization | null
  selectedOrganizationClient?: SadOrganizationClient | null
  selectedOrganizationClientAgreement?: SadOrganizationClientAgreement | null
  selectedStatham?: SadStatham | null
  selectedStathamCar?: SadStathamCar | null
}): Sad {
  return {
    ...sad,
    Client: selectedClient || undefined,
    ClientAgreement: selectedClientAgreement || undefined,
    IsSend: isSend,
    MarginAmount: typeof marginAmount === 'number' ? marginAmount : 0,
    Organization: selectedOrganization || sad.Organization,
    OrganizationClient: selectedOrganizationClient || sad.OrganizationClient,
    OrganizationClientAgreement: selectedOrganizationClientAgreement || sad.OrganizationClientAgreement,
    SadItems: (sad.SadItems || []).map((item) => ({
      ...item,
      Qty: item.ChangedQty ?? item.Qty,
    })),
    Statham: selectedStatham || undefined,
    StathamCar: selectedStathamCar || undefined,
  }
}

export function validateSadBeforeSave({
  isSend,
  marginAmount,
  mode,
  sad,
  selectedClient,
  selectedOrganization,
  selectedOrganizationClient,
  selectedStatham,
  selectedStathamCar,
  t,
}: {
  isSend: boolean
  marginAmount: number | ''
  mode: EditorMode
  sad: Sad
  selectedClient?: SadClient | null
  selectedOrganization?: SadOrganization | null
  selectedOrganizationClient?: SadOrganizationClient | null
  selectedStatham?: SadStatham | null
  selectedStathamCar?: SadStathamCar | null
  t: (key: string) => string
}): string | null {
  if (!isSend) {
    return null
  }

  if (!selectedOrganization?.NetUid) {
    return t('Оберіть організацію')
  }

  if (!selectedStatham?.NetUid) {
    return t('Оберіть перевізника')
  }

  if (!selectedStathamCar?.NetUid) {
    return t('Оберіть авто')
  }

  if (mode === 'base' && sad.SadType !== SAD_TYPES.TIR && !selectedClient?.NetUid) {
    return t('Оберіть клієнта')
  }

  if (mode === 'tir' && !sad.IsFromSale && !selectedOrganizationClient?.NetUid) {
    return t('Оберіть клієнта організації')
  }

  if (!sad.IsFromSale && (!marginAmount || marginAmount <= 0)) {
    return t('Вкажіть маржу')
  }

  return null
}

export function shouldUseSaleUpdate(sad: Sad, mode: EditorMode) {
  return Boolean(sad.IsFromSale || mode === 'sale')
}

export function cleanPalletDrafts(sad: Sad): Sad {
  return {
    ...sad,
    SadPallets: (sad.SadPallets || []).map((pallet) => ({
      ...pallet,
      SadPalletItems: (pallet.SadPalletItems || []).map((item) => ({
        ...item,
        IsSelected: false,
        Qty: item.ChangedQty ?? item.Qty,
      })),
    })),
  }
}

export function hasPalletItemErrors(sad: Sad): boolean {
  return (sad.SadPallets || []).some((pallet) =>
    (pallet.SadPalletItems || []).some((item) => Boolean(item.IsError)),
  )
}

export function createDownloadDocumentLinks(document: SadPrintDocument, t: (key: string) => string): DocumentExportItem[] {
  return [
    ...createDownloadDocumentItem('excel', `${t('Фактура')} XLS`, document.FacturaDocumentURL),
    ...createDownloadDocumentItem('pdf', `${t('Фактура')} PDF`, document.FacturaPdfDocumentURL),
    ...createDownloadDocumentItem('excel', `${t('Специфікація')} XLS`, document.SpecificationDocumentURL),
    ...createDownloadDocumentItem('pdf', `${t('Специфікація')} PDF`, document.SpecificationPdfDocumentURL),
    ...createDownloadDocumentItem('excel', `${t('Фактура')} Export XLS`, document.ExportFacturaDocumentURL),
    ...createDownloadDocumentItem('pdf', `${t('Фактура')} Export PDF`, document.ExportFacturaPdfDocumentURL),
    ...createDownloadDocumentItem('excel', `${t('Специфікація')} Export XLS`, document.ExportSpecificationDocumentURL),
    ...createDownloadDocumentItem('pdf', `${t('Специфікація')} Export PDF`, document.ExportSpecificationPdfDocumentURL),
  ]
}

function createDownloadDocumentItem(
  format: DocumentExportItem['format'],
  label: string,
  url?: string,
): DocumentExportItem[] {
  return url ? [{ format, label, url }] : []
}

export function normalizeSpecificationParseConfiguration(
  configuration: SadSpecificationParseConfiguration,
): Record<keyof SadSpecificationParseConfiguration, number> | null {
  const entries = Object.entries(configuration) as Array<[keyof SadSpecificationParseConfiguration, number | '']>
  const normalizedEntries = entries.map(([key, value]) => [key, typeof value === 'number' && value > 0 ? value : null] as const)

  if (normalizedEntries.some(([, value]) => value === null)) {
    return null
  }

  return normalizedEntries.reduce<Record<keyof SadSpecificationParseConfiguration, number>>((result, [key, value]) => {
    result[key] = value || 0
    return result
  }, {
    CustomsValue: 0,
    Duty: 0,
    EndRow: 0,
    SpecificationCode: 0,
    StartRow: 0,
    VATValue: 0,
    VendorCode: 0,
  })
}

export function getSpecificationColumnLabel(key: keyof SadSpecificationParseConfiguration, t: (key: string) => string) {
  const labels: Record<keyof SadSpecificationParseConfiguration, string> = {
    CustomsValue: t('Митна вартість'),
    Duty: t('Мито'),
    EndRow: t('Останній рядок'),
    SpecificationCode: t('Код специфікації'),
    StartRow: t('Перший рядок'),
    VATValue: t('ПДВ'),
    VendorCode: t('Артикул'),
  }

  return labels[key]
}

export function toSelectOptions<TItem extends { NetUid?: string }>(
  items: Array<TItem | null | undefined>,
  getLabel: (item: TItem) => string,
): SelectOption[] {
  const seen = new Set<string>()

  return items.reduce<SelectOption[]>((options, item) => {
    if (!item?.NetUid || seen.has(item.NetUid)) {
      return options
    }

    seen.add(item.NetUid)
    options.push({
      label: getLabel(item) || item.NetUid,
      value: item.NetUid,
    })

    return options
  }, [])
}

export function findByNetUid<TItem extends { NetUid?: string }>(
  items: Array<TItem | null | undefined>,
  netUid?: string | null,
): TItem | null {
  if (!netUid) {
    return null
  }

  return items.find((item) => item?.NetUid === netUid) || null
}

export function getSadEditPath(sad: Sad) {
  const netUid = sad.NetUid || ''
  const basePath = `/sad/edit/${netUid}`

  if (sad.SadType === SAD_TYPES.TIR) {
    return `${basePath}/tir`
  }

  return sad.IsFromSale ? `${basePath}/sale` : basePath
}

export function getSadTypeLabel(value?: SadTypeValue) {
  return value === SAD_TYPES.TIR ? 'TIR' : 'SAD'
}

export function getSadClientName(sad: Sad) {
  return getClientName(sad.Client) || getClientName(sad.OrganizationClient)
}

export function buildSadOutcomeSource(sad: Sad): DocumentOutcomePaymentSource {
  const isOrganizationClient = Boolean(sad.OrganizationClient)

  return {
    amount: sad.TotalVatAmountWithMargin || 0,
    clientAgreement: isOrganizationClient ? null : sad.ClientAgreement,
    clientName: getSadClientName(sad),
    clientNetId: isOrganizationClient ? '' : sad.Client?.NetUid || '',
    counterpartyKind: isOrganizationClient ? 'organization' : 'client',
    documentDate: toIsoDateValue(sad.FromDate) || toIsoDateValue(sad.Created),
    documentNetId: sad.NetUid || '',
    organizationClientAgreement: isOrganizationClient ? sad.OrganizationClientAgreement : null,
    organizationClientAgreements: isOrganizationClient
      ? sad.OrganizationClient?.OrganizationClientAgreements || []
      : [],
    type: 'sad',
  }
}

export function toIsoDateValue(value?: Date | string): string | undefined {
  if (!value) {
    return undefined
  }

  return typeof value === 'string' ? value : value.toISOString()
}

export function getClientName(client?: SadClient | SadOrganizationClient | null) {
  return client?.FullName || client?.Name || client?.Abbreviation || ''
}

export function getClientAgreementName(agreement?: SadClientAgreement | null) {
  const nestedAgreement: SadAgreement | null | undefined = agreement?.Agreement

  return agreement?.FullName
    || nestedAgreement?.FullName
    || nestedAgreement?.Name
    || nestedAgreement?.Number
    || agreement?.NetUid
    || ''
}

export function getOrganizationClientAgreementName(agreement?: SadOrganizationClientAgreement | null) {
  return agreement?.Number || agreement?.NetUid || ''
}

export function getOrganizationName(organization?: SadOrganization | null) {
  return organization?.Name || organization?.FullName || organization?.Abbreviation || ''
}

export function getStathamName(statham?: SadStatham | null) {
  return statham?.FullName || [statham?.LastName, statham?.FirstName].filter(Boolean).join(' ')
}

export function getCarName(car?: SadStathamCar | null) {
  return car?.Number || [car?.Brand, car?.Model].filter(Boolean).join(' ')
}

export function getUserName(user?: { FirstName?: string; FullName?: string; LastName?: string; MiddleName?: string; Name?: string } | null) {
  return user?.FullName || user?.Name || [user?.LastName, user?.FirstName, user?.MiddleName].filter(Boolean).join(' ')
}

export function getItemProduct(item?: SadItem | null) {
  return item?.SupplyOrderUkraineCartItem?.Product || item?.OrderItem?.Product || null
}

export function getLastSpecification(product?: SadProduct | null) {
  const specifications = product?.ProductSpecifications

  return Array.isArray(specifications) && specifications.length > 0 ? specifications[specifications.length - 1] : null
}

export function getEntityKey(entity?: { Id?: number; NetUid?: string } | null) {
  return entity?.NetUid || (entity?.Id ? String(entity.Id) : '')
}

export function formatDate(value?: Date | string) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? String(value) : sadDateFormatter.format(date)
}

export function formatNumber(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? numberFormatter.format(value) : ''
}

export function formatQty(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? qtyFormatter.format(value) : ''
}

export function numberInputValue(value: string | number) {
  const parsedValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(parsedValue) ? parsedValue : 0
}

export function toEditableNumber(value?: number | null): number | '' {
  return typeof value === 'number' && Number.isFinite(value) ? value : ''
}

export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}
