import { formatLocalDate, SYNC_DATA_RANGE_START } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import type { DocumentOutcomePaymentSource } from '../../document-outcome-payment/types'
import type { Statham, StathamPassport, TaxFreeDocument } from '../types'
import { TaxFreeStatus } from '../types'
import {
  getPersonName,
  getTaxFreeClient,
  getTaxFreeResponsible,
  getTaxFreeStatusLabel,
} from '../utils'

export const FILTER_STORAGE_KEY = 'taxFreeDocumentFilters:v2'

export const TAX_FREE_DOCUMENT_DETAILS_FORM_ID = 'tax-free-document-details-form'
export const TAX_FREE_DOCUMENT_STATUS_FORM_ID = 'tax-free-document-status-form'

export const DOCUMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['packListNumber', 'number'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const TAX_FREE_TABLE_CELL_STYLE = {
  display: 'block',
  lineHeight: '18px',
  maxWidth: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
} as const

/* §5.1: numbers/codes/dates/sums render in mono 600. */
export const TAX_FREE_TABLE_CELL_MONO_STYLE = {
  ...TAX_FREE_TABLE_CELL_STYLE,
  fontFamily: 'var(--font-mono)',
  fontWeight: 600,
  letterSpacing: 0,
} as const

export const ITEMS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['index', 'vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export type TaxFreeDocumentRow = {
  carrier?: string
  client?: string
  document: TaxFreeDocument
  packListNumber?: string
  responsible?: string
  status?: string
}

export type DocumentsListState = {
  documents: TaxFreeDocument[]
  isLoading: boolean
  total?: number
}

export type StoredFilters = {
  carrierNetId: string
  from: string
  status: string
  to: string
  value: string
}

export type TaxFreeStatusDateField = 'ClosedDate' | 'DateOfIssue' | 'DateOfPrint' | 'DateOfTabulation' | 'FormedDate' | 'ReturnedDate'
export type TaxFreeAccountingAction = 'income' | 'outcome'
export type TaxFreeDocumentDrawerTab = 'details' | 'status' | 'items'
export type TaxFreeDocumentDetailsCarrierState = {
  carrierError: string | null
  isLoadingCarrier: boolean
  selectedCarrier: Statham | null
  selectedPassportId: string
}

/* Empty values render blank (§5), never a dash. */
export function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return ''
  }

  return String(value)
}

export function buildTaxFreeOutcomeSource(document: TaxFreeDocument): DocumentOutcomePaymentSource {
  const client = document.TaxFreePackList?.Client

  return {
    amount: document.VatAmountPl || 0,
    clientName: getTaxFreeClient(document),
    clientNetId: client?.NetUid || '',
    documentDate: document.FormedDate || document.Created,
    documentNetId: document.NetUid || '',
    type: 'taxfree',
  }
}

export function getTaxFreeAccountingAvailability(document: TaxFreeDocument, t: (key: string) => string) {
  const packList = document.TaxFreePackList

  if (!document.NetUid) {
    return {
      canOpen: false,
      label: t('Немає NetUid Tax Free'),
    }
  }

  if (!packList) {
    return {
      canOpen: false,
      label: t('Немає пакувального листа'),
    }
  }

  if (!packList.IsSent) {
    return {
      canOpen: false,
      label: t('Пакувальний лист не відправлено'),
    }
  }

  if (!packList.ClientId && !packList.Client?.Id && !packList.Client?.NetUid) {
    return {
      canOpen: false,
      label: t('Немає клієнта'),
    }
  }

  if (!packList.ClientAgreementId) {
    return {
      canOpen: false,
      label: t('Немає договору'),
    }
  }

  return {
    canOpen: true,
    label: t('Створити бухгалтерський документ'),
  }
}

export function mapTaxFreeDocumentRow(document: TaxFreeDocument): TaxFreeDocumentRow {
  return {
    carrier: getPersonName(document.Statham),
    client: getTaxFreeClient(document),
    document,
    packListNumber: document.TaxFreePackList?.Number,
    responsible: getTaxFreeResponsible(document),
    status: getTaxFreeStatusLabel(document.TaxFreeStatus),
  }
}

export function getDefaultFilters(): StoredFilters {
  const to = new Date()

  return {
    carrierNetId: '',
    from: SYNC_DATA_RANGE_START,
    status: 'all',
    to: formatLocalDate(to),
    value: '',
  }
}

export function readStoredFilters(): StoredFilters {
  const defaults = getDefaultFilters()

  try {
    const parsedFilters = JSON.parse(window.localStorage.getItem(FILTER_STORAGE_KEY) || 'null') as Partial<StoredFilters> | null

    return {
      carrierNetId: parsedFilters?.carrierNetId || defaults.carrierNetId,
      from: parsedFilters?.from || defaults.from,
      status: parsedFilters?.status || defaults.status,
      to: parsedFilters?.to || defaults.to,
      value: parsedFilters?.value || defaults.value,
    }
  } catch {
    return defaults
  }
}

export function writeStoredFilters(filters: StoredFilters) {
  window.localStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(filters))
}

export function getFilterError(from: string, to: string) {
  if (!from || !to) {
    return 'Оберіть початкову та кінцеву дату'
  }

  if (from > to) {
    return 'Початкова дата має бути не пізніше кінцевої'
  }

  return null
}

export function buildCarrierOptions(carriers: Statham[], selectedCarrierNetId: string) {
  const options: Array<{ label: string; value: string }> = []

  for (const carrier of carriers) {
    if (!carrier.NetUid) {
      continue
    }

    options.push({
      label: getPersonName(carrier) || carrier.NetUid || '',
      value: carrier.NetUid || '',
    })
  }

  if (selectedCarrierNetId && !options.some((option) => option.value === selectedCarrierNetId)) {
    options.push({
      label: selectedCarrierNetId,
      value: selectedCarrierNetId,
    })
  }

  return options
}

export function mergeCarrierSelectOption(options: { label: string; value: string }[], carrier?: Statham | null) {
  if (!carrier?.NetUid || options.some((option) => option.value === carrier.NetUid)) {
    return options
  }

  return [
    ...options,
    {
      label: getPersonName(carrier) || carrier.NetUid,
      value: carrier.NetUid,
    },
  ]
}

export function buildPassportOptions(passports?: StathamPassport[]) {
  const options: Array<{ label: string; value: string }> = []

  for (const passport of passports || []) {
    if (!passport.Id) {
      continue
    }

    options.push({
      label: [passport.PassportSeria, passport.PassportNumber].filter(Boolean).join(' ') || String(passport.Id),
      value: String(passport.Id),
    })
  }

  return options
}

export function mergeCarriers(currentCarriers: Statham[], nextCarriers: Statham[]) {
  const carriersById = new Map<string, Statham>()

  currentCarriers.forEach((carrier) => {
    if (carrier.NetUid) {
      carriersById.set(carrier.NetUid, carrier)
    }
  })
  nextCarriers.forEach((carrier) => {
    if (carrier.NetUid) {
      carriersById.set(carrier.NetUid, carrier)
    }
  })

  return [...carriersById.values()]
}

/* §4 status pill: green success, orange attention, gray neutral (no blue/cyan). */
export function getStatusPillClass(status?: TaxFreeStatus): string {
  switch (status) {
    case TaxFreeStatus.Closed:
      return 'is-green'
    case TaxFreeStatus.Returned:
    case TaxFreeStatus.Formed:
      return 'is-orange'
    case TaxFreeStatus.Tabulated:
    case TaxFreeStatus.Printed:
    case TaxFreeStatus.NotFormed:
    default:
      return 'is-gray'
  }
}

export function canAdvanceTaxFreeStatus(document: TaxFreeDocument): boolean {
  return (document.TaxFreeStatus ?? TaxFreeStatus.NotFormed) >= TaxFreeStatus.Printed
}

export function getNextStatus(status?: TaxFreeStatus): TaxFreeStatus {
  const currentStatus = typeof status === 'number' ? status : TaxFreeStatus.NotFormed
  const nextStatus = currentStatus + 1

  return isTaxFreeStatus(nextStatus) ? nextStatus : TaxFreeStatus.Closed
}

function isTaxFreeStatus(status: number): status is TaxFreeStatus {
  return Object.values(TaxFreeStatus).includes(status as TaxFreeStatus)
}

export function getStatusDateField(status: TaxFreeStatus): TaxFreeStatusDateField {
  switch (status) {
    case TaxFreeStatus.Formed:
      return 'DateOfIssue'
    case TaxFreeStatus.Printed:
      return 'DateOfPrint'
    case TaxFreeStatus.Tabulated:
      return 'DateOfTabulation'
    case TaxFreeStatus.Returned:
      return 'ReturnedDate'
    case TaxFreeStatus.Closed:
      return 'ClosedDate'
    case TaxFreeStatus.NotFormed:
    default:
      return 'FormedDate'
  }
}

export function getStatusTimeline(document: TaxFreeDocument) {
  const statuses = [
    TaxFreeStatus.Formed,
    TaxFreeStatus.Printed,
    TaxFreeStatus.Tabulated,
    TaxFreeStatus.Returned,
    TaxFreeStatus.Closed,
  ]

  return statuses.map((status) => ({
    active: document.TaxFreeStatus === status,
    date: document[getStatusDateField(status)],
    status,
  }))
}

export function getDocumentKey(document: TaxFreeDocument) {
  return document.NetUid || document.Id || document.Number
}

export function getTaxFreeDocumentDetailsKey(document: TaxFreeDocument) {
  return [
    getDocumentKey(document) || '',
    document.Updated || '',
    document.CustomCode || '',
    getTaxFreeDocumentAmountPayedStatham(document),
    document.Statham?.NetUid || '',
    document.Statham?.Updated || '',
    getTaxFreeDocumentPassportId(document),
    document.StathamPassport?.Updated || '',
  ].join('|')
}

export function getTaxFreeDocumentAmountPayedStatham(document: TaxFreeDocument) {
  return typeof document.AmountPayedStatham === 'number' ? String(document.AmountPayedStatham) : ''
}

export function getTaxFreeDocumentPassportId(document: TaxFreeDocument) {
  return String(document.StathamPassportId || document.StathamPassport?.Id || '')
}

export function getDrawerTitle(document: TaxFreeDocument | null, t: (key: string) => string) {
  if (!document) {
    return t('Tax Free')
  }

  return `${t('Tax Free')}: ${document.Number || ''}`
}

export function formatDateTime(value?: string) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : dateTimeFormatter.format(date)
}

export function formatAmount(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : ''
}

export function formatMoney(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : ''
}

export function toDateTimeInputValue(date: Date) {
  const offset = date.getTimezoneOffset()
  const localDate = new Date(date.getTime() - offset * 60 * 1000)

  return localDate.toISOString().slice(0, 16)
}
