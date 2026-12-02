import { CreditCard, FileText, Info, Store, Users, Warehouse, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { translate } from '../../shared/i18n/translate'
import type { TranslationKey } from '../../shared/i18n/types'
import { getOrganizationDisplayName } from '../../shared/organizations/organizationDisplayName'
import type {
  OnlineShopClient,
  OnlineShopPaymentRegister,
  OnlineShopStorage,
  SeoContact,
  SeoContactInfoFormValues,
  SeoLocaleEntry,
  SeoPageRow,
  SeoPaymentFormValues,
} from './types'
import { contactToFormValues, displayValue, getSeoContactDisplayName, hasPaymentRecord, pageToFormValues } from './utils'

export type SeoTab = 'pages' | 'info-payment' | 'contacts' | 'shop-clients' | 'bank-cards' | 'warehouses' | 'shop-data'
export type SeoShopDataSearchTarget = 'bank-cards' | 'clients' | 'storages'
export type PaymentCardBrand = 'mastercard' | 'unknown' | 'visa'

export type SeoRosterColumn<TData> = {
  id: string
  header: ReactNode
  accessor?: (row: TData) => unknown
  cell?: (row: TData) => ReactNode
  width?: number
  minWidth?: number
  maxWidth?: number
  align?: 'left' | 'center' | 'right'
  className?: string
  fill?: boolean
  enableHiding?: boolean
  enablePinning?: boolean
  enableReorder?: boolean
  enableResizing?: boolean
  enableSorting?: boolean
}

export const SEO_TABS: { value: SeoTab; label: TranslationKey }[] = [
  { value: 'info-payment', label: 'Загальна інформація та оплата' },
  { value: 'contacts', label: 'Персонал' },
  { value: 'shop-data', label: 'Дані магазину' },
  { value: 'shop-clients', label: 'Інтернет клієнти' },
  { value: 'bank-cards', label: 'Банківські картки' },
  { value: 'warehouses', label: 'Склади' },
]

export const SEO_TAB_ICONS: Record<SeoTab, LucideIcon> = {
  'info-payment': Info, pages: FileText, contacts: Users, 'shop-data': Store,
  'shop-clients': Users, 'bank-cards': CreditCard, warehouses: Warehouse,
}

export const SEO_VISIBLE_TABS = SEO_TABS.filter((tab) => !['shop-clients', 'bank-cards', 'warehouses'].includes(tab.value))

export const SEO_SHOP_DATA_SEARCH_TARGET_OPTIONS: Array<{ value: SeoShopDataSearchTarget; label: TranslationKey }> = [
  { value: 'clients', label: 'Пошук по інтернет клієнтах' },
  { value: 'bank-cards', label: 'Пошук по банківських картах' },
  { value: 'storages', label: 'Пошук по складах' },
]

export const SEO_SHOP_DATA_SEARCH_PLACEHOLDERS: Record<SeoShopDataSearchTarget, TranslationKey> = {
  'bank-cards': 'Рахунок, назва, банк або організація',
  clients: 'Клієнт, договір, номер або статус',
  storages: 'Склад, організація, пріоритет або статус',
}

export const DEFAULT_SEO_TAB: SeoTab = 'info-payment'
export const SEO_TAB_VALUES = new Set<SeoTab>(SEO_TABS.map((tab) => tab.value))
export const SEO_SHOP_DATA_SEARCH_TARGETS: readonly SeoShopDataSearchTarget[] = ['clients', 'bank-cards', 'storages']

export const EMPTY_PAGE_FORM_VALUES = pageToFormValues(null)
export const EMPTY_CONTACT_FORM_VALUES = contactToFormValues(null)

export type SeoGeneralMatrixGroup = 'contact' | 'payment'
export type SeoGeneralContactFieldId = keyof SeoContactInfoFormValues
export type SeoGeneralPaymentFieldId = keyof SeoPaymentFormValues

export type SeoGeneralMatrixField =
  | {
      description: TranslationKey
      group: 'contact'
      id: SeoGeneralContactFieldId
      input: 'text' | 'textarea'
      label: TranslationKey
    }
  | {
      description: TranslationKey
      group: 'payment'
      id: SeoGeneralPaymentFieldId
      input: 'text' | 'textarea'
      label: TranslationKey
    }

export type SeoGeneralMatrixSection = {
  description: TranslationKey
  fields: SeoGeneralMatrixField[]
  group: SeoGeneralMatrixGroup
  label: TranslationKey
}

export const SEO_GENERAL_MATRIX_SECTIONS: SeoGeneralMatrixSection[] = [
  {
    description: 'Адреса, телефон, пошта, сайт і Pixel ID',
    fields: [
      { description: 'Публічна адреса магазину', group: 'contact', id: 'Address', input: 'textarea', label: 'Адреса' },
      { description: 'Основний телефон для клієнтів', group: 'contact', id: 'Phone', input: 'text', label: 'Телефон' },
      { description: 'Поштова скринька магазину', group: 'contact', id: 'Email', input: 'text', label: 'E-mail' },
      { description: 'Посилання на сайт', group: 'contact', id: 'SiteUrl', input: 'text', label: 'Site URL' },
      { description: 'Ідентифікатор рекламного пікселя', group: 'contact', id: 'PixelId', input: 'text', label: 'Pixel ID' },
    ],
    group: 'contact',
    label: 'Загальна інформація',
  },
  {
    description: 'Суми, коментарі та повідомлення оформлення',
    fields: [
      { description: 'Текст або сума передплати', group: 'payment', id: 'LowPrice', input: 'text', label: 'Передплата' },
      { description: 'Текст або сума повної ціни', group: 'payment', id: 'FullPrice', input: 'text', label: 'Повна ціна' },
      { description: 'Коментар для платіжної картки', group: 'payment', id: 'Comment', input: 'textarea', label: 'Коментар для картки' },
      {
        description: 'Текст після швидкого замовлення',
        group: 'payment',
        id: 'FastOrderSuccessMessage',
        input: 'textarea',
        label: 'Повідомлення про успішне замовлення',
      },
      { description: 'Повідомлення для сценарію зі скріншотом', group: 'payment', id: 'ScreenshotMessage', input: 'textarea', label: 'Повідомлення' },
    ],
    group: 'payment',
    label: 'Оплата',
  },
]

export function getOrderedSeoGeneralEntries(entries: SeoLocaleEntry[]) {
  const localeOrder = new Map<string, number>([
    ['uk', 0],
    ['ua', 0],
    ['ru', 1],
  ])

  return entries.toSorted((leftEntry, rightEntry) => {
    const leftLocale = leftEntry.locale.toLowerCase()
    const rightLocale = rightEntry.locale.toLowerCase()
    const leftOrder = localeOrder.get(leftLocale) ?? 10
    const rightOrder = localeOrder.get(rightLocale) ?? 10

    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder
    }

    return leftLocale.localeCompare(rightLocale)
  })
}

export function getSeoGeneralMatrixValue(entry: SeoLocaleEntry, field: SeoGeneralMatrixField) {
  if (field.group === 'contact') {
    const record = entry.settings.EcommerceContactInfo as Partial<Record<SeoGeneralContactFieldId, string>> | null | undefined

    return record?.[field.id] || ''
  }

  const record = entry.settings.RetailPaymentTypeTranslate as Partial<Record<SeoGeneralPaymentFieldId, string>> | null | undefined

  return record?.[field.id] || ''
}

export function isSeoGeneralMatrixFieldEditable(entry: SeoLocaleEntry, field: SeoGeneralMatrixField) {
  return field.group === 'contact' || hasPaymentRecord(entry.settings.RetailPaymentTypeTranslate)
}

export function isSeoTabSlug(slug: string | undefined): slug is SeoTab {
  return Boolean(slug && SEO_TAB_VALUES.has(slug as SeoTab))
}

export function getSeoTabFromSlug(slug: string | undefined): SeoTab {
  if (slug === 'contact-info' || slug === 'payment') {
    return 'info-payment'
  }

  return isSeoTabSlug(slug) ? slug : DEFAULT_SEO_TAB
}

export function getSeoTabHref(tab: SeoTab) {
  return `/online-shop-seo/${tab}`
}

export type SeoCommandSearchConfig = {
  filterLabel?: TranslationKey
  filterOptions?: Array<{ value: string; label: TranslationKey }>
  filterValue?: string
  label: TranslationKey
  placeholder: TranslationKey
  value: string
  onChange: (value: string) => void
  onFilterChange?: (value: string) => void
  onReset: () => void
}

export type SeoCommandSearchState = {
  cardSearchDraft: string
  changeCardSearch: (value: string) => void
  changeClientSearch: (value: string) => void
  changeContactSearch: (value: string) => void
  changePageSearch: (value: string) => void
  changeShopDataSearch: (value: string) => void
  changeStorageSearch: (value: string) => void
  clientSearchDraft: string
  contactSearchDraft: string
  pageSearchDraft: string
  resetCardSearch: () => void
  resetClientSearch: () => void
  resetContactSearch: () => void
  resetPageSearch: () => void
  resetShopDataSearch: () => void
  resetStorageSearch: () => void
  setShopDataSearchTarget: (value: SeoShopDataSearchTarget) => void
  shopDataSearchDraft: string
  shopDataSearchTarget: SeoShopDataSearchTarget
  storageSearchDraft: string
}

export type SeoTabLoadingState = {
  isCardsLoading: boolean
  isClientsLoading: boolean
  isLoading: boolean
  isStoragesLoading: boolean
}

export function getSeoTabLoadingState(activeTab: SeoTab, state: SeoTabLoadingState) {
  switch (activeTab) {
    case 'shop-clients':
      return state.isClientsLoading
    case 'bank-cards':
      return state.isCardsLoading
    case 'warehouses':
      return state.isStoragesLoading
    case 'shop-data':
      return state.isClientsLoading || state.isCardsLoading || state.isStoragesLoading
    case 'pages':
    case 'contacts':
    case 'info-payment':
    default:
      return state.isLoading
  }
}

export function getSeoCommandSearchConfig(
  activeTab: SeoTab,
  state: SeoCommandSearchState,
): SeoCommandSearchConfig | null {
  switch (activeTab) {
    case 'pages':
      return {
        label: 'Пошук',
        placeholder: 'Назва, URL або текст',
        value: state.pageSearchDraft,
        onChange: state.changePageSearch,
        onReset: state.resetPageSearch,
      }
    case 'contacts':
      return {
        label: 'Пошук',
        placeholder: 'Імʼя, телефон або e-mail',
        value: state.contactSearchDraft,
        onChange: state.changeContactSearch,
        onReset: state.resetContactSearch,
      }
    case 'shop-clients':
      return {
        label: 'Пошук',
        placeholder: 'Назва, телефон або e-mail',
        value: state.clientSearchDraft,
        onChange: state.changeClientSearch,
        onReset: state.resetClientSearch,
      }
    case 'bank-cards':
      return {
        label: 'Пошук',
        placeholder: 'Рахунок, назва, банк або організація',
        value: state.cardSearchDraft,
        onChange: state.changeCardSearch,
        onReset: state.resetCardSearch,
      }
    case 'warehouses':
      return {
        label: 'Пошук',
        placeholder: 'Назва або організація',
        value: state.storageSearchDraft,
        onChange: state.changeStorageSearch,
        onReset: state.resetStorageSearch,
      }
    case 'shop-data':
      return {
        filterLabel: 'Шукати по',
        filterOptions: SEO_SHOP_DATA_SEARCH_TARGET_OPTIONS,
        filterValue: state.shopDataSearchTarget,
        label: 'Пошук',
        placeholder: SEO_SHOP_DATA_SEARCH_PLACEHOLDERS[state.shopDataSearchTarget],
        value: state.shopDataSearchDraft,
        onChange: state.changeShopDataSearch,
        onFilterChange: (value) => state.setShopDataSearchTarget(value as SeoShopDataSearchTarget),
        onReset: state.resetShopDataSearch,
      }
    case 'info-payment':
      return null
    default:
      return null
  }
}

export function filterPageRows(rows: SeoPageRow[], searchValue: string) {
  const normalizedSearch = searchValue.trim().toLowerCase()

  if (!normalizedSearch) {
    return rows
  }

  return rows.filter((row) =>
    [row.locale, row.page.PageName, row.page.Title, row.page.Url, row.page.Description, row.page.KeyWords]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  )
}

export function filterContacts(contacts: SeoContact[], searchValue: string) {
  const normalizedSearch = searchValue.trim().toLowerCase()

  if (!normalizedSearch) {
    return contacts
  }

  return contacts.filter((contact) =>
    [getSeoContactDisplayName(contact), contact.FirstName, contact.LastName, contact.MiddleName, contact.Phone, contact.Email, contact.NetUid]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  )
}

export function shortText(value: string | undefined, maxLength: number) {
  const text = value?.trim()

  if (!text) {
    return '-'
  }

  if (text.length <= maxLength) {
    return text
  }

  return `${text.slice(0, maxLength - 1)}…`
}

export function getContactInitials(contact: SeoContact) {
  const name = getSeoContactDisplayName(contact)

  if (!name) {
    return '?'
  }

  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

export function getSeoContactGivenName(contact: SeoContact) {
  const givenName = [contact.FirstName, contact.MiddleName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ')

  return displayValue(givenName)
}

export function getClientInitials(client: OnlineShopClient) {
  const name = getClientDisplayName(client).trim()

  if (!name) {
    return '?'
  }

  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

export function getOnlineShopClientAgreementName(client: OnlineShopClient) {
  return (
    getOnlineShopClientAgreementEntity(client)?.Name ||
    client.AgreementName ||
    ''
  )
}

function getOnlineShopClientAgreementEntity(client: OnlineShopClient) {
  const candidates = [
    client.Agreement,
    !client.ClientAgreement?.Deleted ? client.ClientAgreement?.Agreement : undefined,
    ...(client.ClientAgreements || [])
      .filter((item) => !item.Deleted)
      .map((item) => item.Agreement),
  ].filter((agreement): agreement is NonNullable<typeof agreement> => Boolean(agreement && !agreement.Deleted))

  return candidates.find((agreement) => agreement.IsActive !== false) || candidates[0]
}

export function getOnlineShopClientAgreementOrganizationName(client: OnlineShopClient) {
  return getCompactOrganizationName(getOnlineShopClientAgreementEntity(client)?.Organization || null)
}

export function getOnlineShopClientAgreementCurrencyCode(client: OnlineShopClient) {
  return getOnlineShopClientAgreementEntity(client)?.Currency?.Code || ''
}

export function getOnlineShopClientAgreementPricingName(client: OnlineShopClient) {
  return getOnlineShopClientAgreementEntity(client)?.Pricing?.Name || ''
}

export function getOnlineShopClientAgreementVatMode(client: OnlineShopClient) {
  const agreement = getOnlineShopClientAgreementEntity(client)
  if (!agreement) {
    return ''
  }

  return agreement.WithVATAccounting ? 'З ПДВ' : 'Без ПДВ'
}

export function filterOnlineShopClients(clients: OnlineShopClient[], searchValue: string) {
  const normalizedSearch = searchValue.trim().toLowerCase()

  if (!normalizedSearch) {
    return clients
  }

  return clients.filter((client) =>
    [
      getClientDisplayName(client),
      getOnlineShopClientAgreementName(client),
      getOnlineShopClientAgreementOrganizationName(client),
      getOnlineShopClientAgreementCurrencyCode(client),
      getOnlineShopClientAgreementPricingName(client),
      getOnlineShopClientAgreementVatMode(client),
      getClientPhone(client),
      client.ClientNumber,
      client.EmailAddress,
      client.NetUid,
      client.IsForRetail ? translate('активний') : translate('не активний'),
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  )
}

export function filterPaymentRegisters(registers: OnlineShopPaymentRegister[], searchValue: string) {
  const normalizedSearch = searchValue.trim().toLowerCase()

  if (!normalizedSearch) {
    return registers
  }

  return registers.filter((register) =>
    [
      register.AccountNumber,
      register.IBAN,
      getPaymentRegisterCurrency(register),
      register.Name,
      register.BankName,
      getOrganizationName(register.Organization),
      register.NetUid,
      register.IsSelected ? translate('активна') : translate('не активна'),
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  )
}

export function filterStorages(storages: OnlineShopStorage[], searchValue: string) {
  const normalizedSearch = searchValue.trim().toLowerCase()

  if (!normalizedSearch) {
    return storages
  }

  return storages.filter((storage) =>
    [
      storage.Name,
      storage.RetailPriority,
      getOrganizationName(storage.Organization),
      storage.NetUid,
      storage.ForEcommerce ? translate('активний') : translate('не активний'),
    ]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch)),
  )
}

export function getClientDisplayName(client: OnlineShopClient) {
  return client.Name || client.FullName || ''
}

export function getClientPhone(client: OnlineShopClient) {
  return client.MobileNumber || client.SMSNumber || ''
}

export function getPaymentRegisterCurrency(register: OnlineShopPaymentRegister) {
  return (
    register.DefaultPaymentCurrencyRegister?.Currency?.Code ||
    register.PaymentCurrencyRegisters?.[0]?.Currency?.Code ||
    register.DefaultPaymentCurrencyRegister?.Currency?.Name ||
    register.PaymentCurrencyRegisters?.[0]?.Currency?.Name ||
    ''
  )
}

function getPaymentRegisterNumber(register: OnlineShopPaymentRegister) {
  return register.AccountNumber || register.Name || register.IBAN || ''
}

export function getMaskedPaymentRegisterNumber(register: OnlineShopPaymentRegister) {
  return maskPaymentCardNumber(getPaymentRegisterNumber(register))
}

function maskPaymentCardNumber(value: string) {
  const trimmedValue = value.trim()
  const digits = trimmedValue.replace(/\D/g, '')

  if (digits.length < 8) {
    return trimmedValue
  }

  const maskedNumber = `${digits.slice(0, 4)}${'*'.repeat(digits.length - 8)}${digits.slice(-4)}`

  return maskedNumber.replace(/(.{4})/g, '$1 ').trim()
}

export function getPaymentCardBrand(register: OnlineShopPaymentRegister): PaymentCardBrand {
  const digits = getPaymentRegisterNumber(register).replace(/\D/g, '')
  const firstTwo = Number(digits.slice(0, 2))
  const firstFour = Number(digits.slice(0, 4))

  if (digits.startsWith('4')) {
    return 'visa'
  }

  if ((firstTwo >= 51 && firstTwo <= 55) || (firstFour >= 2221 && firstFour <= 2720)) {
    return 'mastercard'
  }

  return 'unknown'
}

export function getPaymentCardBrandLabel(brand: PaymentCardBrand) {
  switch (brand) {
    case 'mastercard':
      return 'Mastercard'
    case 'visa':
      return 'Visa'
    default:
      return 'Card'
  }
}

export function getOrganizationName(organization?: OnlineShopPaymentRegister['Organization'] | OnlineShopStorage['Organization']) {
  return getOrganizationDisplayName(organization) || organization?.Abbreviation || ''
}

export function getCompactOrganizationName(organization?: OnlineShopPaymentRegister['Organization'] | OnlineShopStorage['Organization']) {
  return organization?.Abbreviation || getOrganizationDisplayName(organization)
}

export function sortStoragesByPriority(storages: OnlineShopStorage[]) {
  return storages.toSorted((firstStorage, secondStorage) => {
    const firstPriority = firstStorage.RetailPriority ?? Number.MAX_SAFE_INTEGER
    const secondPriority = secondStorage.RetailPriority ?? Number.MAX_SAFE_INTEGER

    if (firstPriority !== secondPriority) {
      return firstPriority - secondPriority
    }

    return (firstStorage.Name || '').localeCompare(secondStorage.Name || '', 'uk')
  })
}

export function markEcommerceStorages(storages: OnlineShopStorage[], activeStorages: OnlineShopStorage[]) {
  const activeStorageKeys = new Set<string>()
  activeStorages.forEach((storage) => {
    const key = getEntityKey(storage)

    if (key) {
      activeStorageKeys.add(key)
    }
  })

  return storages.map((storage) => ({
    ...storage,
    ForEcommerce: activeStorageKeys.has(getEntityKey(storage)),
  }))
}

export function isStorageActive(storage: OnlineShopStorage, activeStorages: OnlineShopStorage[]) {
  const storageKey = getEntityKey(storage)

  return Boolean(storageKey && activeStorages.some((activeStorage) => getEntityKey(activeStorage) === storageKey))
}

export function validateStoragePriority(value: string, selectedStorage: OnlineShopStorage, storages: OnlineShopStorage[]) {
  const trimmedValue = value.trim()

  if (!trimmedValue) {
    return translate('Вкажіть пріоритет')
  }

  const priority = Number(trimmedValue)

  if (!Number.isInteger(priority) || priority < 1) {
    return translate('Пріоритет має бути цілим додатним числом')
  }

  const hasDuplicatePriority = storages.some((storage) => {
    const sameStorage = getEntityKey(storage) === getEntityKey(selectedStorage)

    return !sameStorage && Number(storage.RetailPriority) === priority
  })

  return hasDuplicatePriority ? translate('Пріоритет складу не може повторюватися') : null
}

function getEntityKey(entity: Pick<OnlineShopStorage | OnlineShopClient | OnlineShopPaymentRegister, 'Id' | 'NetUid'>) {
  return entity.NetUid || (typeof entity.Id === 'number' ? String(entity.Id) : '')
}

export function isSeoActionCellEventTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest('.seo-table-action-cell'))
}
