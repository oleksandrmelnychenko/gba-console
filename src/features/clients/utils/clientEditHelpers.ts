import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import type { ClientFormRole } from '../components/form/GeneralInfoFields'
import type { ClientFormErrors } from '../components/form/validateClientForm'
import type { DiscountsTreeDraft } from '../components/pricing/DiscountsTree'
import type { useClientFormLookups } from '../hooks/useClientFormLookups'
import {
  EDIT_CLIENT_ECOMMERCE_PERMISSION,
  EDIT_CLIENT_PRICING_PERMISSION,
} from '../permissions'
import type {
  Client,
  ClientContractDocument,
  Currency,
  Manager,
  Region,
} from '../types'

export const CLIENT_TYPE_BUYER = 0
export const CLIENT_TYPE_PROVIDER = 1
export const DEFAULT_UKRAINIAN_REGION_CODE = 'XM007'
export const DEFAULT_POLAND_REGION_CODE = 'PL007'
export const INFORMATION_NOTICE_TIMEOUT_MS = 3_000
export const ROOT_SHARED_EDIT_STEPS = new Set([
  'general-information',
  'contact-information',
  'bank-details',
  'analysts',
  'structural-units',
  'subclients',
])

export type EditStep = {
  isAi?: boolean
  label: string
  value: string
}

export type SetClientField = <K extends keyof Client>(key: K, value: Client[K]) => void
export type SetClientBankField = (key: 'BranchCode' | 'Swift' | 'BankAndBranch' | 'BankAddress', value: string) => void

export type ClientEditRouteState = {
  returnPath?: string
}

export type EditStepContentProps = {
  allowSourceOverride: boolean
  canChangeEcommercePassword: boolean
  canCreateClient: boolean
  canCreateCountry: boolean
  canCreateIncoterm: boolean
  canCreatePerfectClientDefinition: boolean
  canCreateRegion: boolean
  canEditClient: boolean
  canEditContract: boolean
  canOpenClientDetails: boolean
  client: Client
  errors: ClientFormErrors
  role: ClientFormRole
  isLoadingRegionCode: boolean
  isUploadingDocuments: boolean
  lookups: ReturnType<typeof useClientFormLookups>['lookups']
  setAccountNumber: (value: string) => void
  setAccountNumberCurrency: (currency: Currency | null) => void
  setBankField: SetClientBankField
  setField: SetClientField
  setIbanNumber: (value: string) => void
  setIbanNumberCurrency: (currency: Currency | null) => void
  onRegionChange: (region: Region | null) => void
  onRegionCodeFieldChange: (key: 'Value' | 'City' | 'District', value: string) => void
  onAddDocuments: (files: File[]) => void
  onRemoveDocument: (document: ClientContractDocument) => void
  onSaveDocuments: () => void
  onCreateIncoterm: (name: string) => void
  onCreateCountry: (name: string, code: string) => void
  onCreateRegion: (name: string) => void
  onClientChange: (client: Client) => void
  onPendingDiscountDraftChange: (draft: DiscountsTreeDraft | null) => void
  onSetMainManager: (client: Client, manager: Manager) => Promise<void>
  onSetMainClient: (client: Client, mainClientNetUid: string | null) => Promise<void>
  step: string
  productNetId?: string
}

export function getClientRole(client: Client | null): ClientFormRole {
  const type = client?.ClientInRole?.ClientType?.Type
  return {
    isProvider: type === CLIENT_TYPE_PROVIDER,
    isBuyer: Boolean(client) && type !== CLIENT_TYPE_PROVIDER,
    isSubClient: Boolean(client?.IsSubClient || client?.IsTradePoint),
  }
}

export function buildEditSteps(client: Client | null, hasPermission: (permissionKey: string) => boolean): EditStep[] {
  const steps: EditStep[] = [
    { value: 'general-information', label: translate('Загальна інформація') },
    { value: 'contact-information', label: translate('Контакти') },
    { value: 'bank-details', label: translate('Банківські дані') },
  ]

  if (hasPermission(EDIT_CLIENT_PRICING_PERMISSION)) {
    steps.push(
      { value: 'analysts', label: translate('Аналітики') },
      { value: 'agreements', label: translate('Договори') },
    )
  }

  if (getClientType(client) === CLIENT_TYPE_BUYER) {
    if (hasPermission(PermissionKeys.Clients.Structure.Open)) {
      steps.push(
        { value: 'structural-units', label: translate('Структурні підрозділи') },
        { value: 'subclients', label: translate('Сабклієнти') },
      )
    }

    if (hasPermission(PermissionKeys.SalesUkraine.Sale.View)) {
      steps.push({ value: 'sales', label: translate('Продажі') })
    }

    steps.push({ value: 'perfect-client', label: translate('Ідеальний клієнт') })

    if (hasPermission(PermissionKeys.Clients.Structure.Open)) {
      steps.push({ value: 'client-types', label: translate('Структура клієнта') })
    }

    if (hasPermission(EDIT_CLIENT_ECOMMERCE_PERMISSION)) {
      steps.push({ value: 'e-commerce', label: translate('Інтернет-магазин') })
    }

    steps.push({ isAi: true, value: 'most-purchased-products', label: translate('Рекомендації') })
    steps.push({ isAi: true, value: 'solvency', label: translate('Платоспроможність') })
  }

  return steps
}

export function getClientType(client: Client | null): number | undefined {
  return client?.ClientInRole?.ClientType?.Type
}

export function isLookupBackedEditStep(step: string): boolean {
  return step === 'general-information' || step === 'bank-details'
}

export function isRootSharedEditStep(step: string): boolean {
  return ROOT_SHARED_EDIT_STEPS.has(step)
}

export function formatFolderClientLabel(code: string | undefined, name: string): string {
  return code ? `${code} — ${name}` : name
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function getClientDisplayName(client: Client): string {
  const fullName = client.FullName?.trim() || client.Name?.trim()

  if (fullName) {
    return fullName
  }

  return [client.FirstName, client.LastName, client.MiddleName].filter(Boolean).join(' ') || translate('Без назви')
}

export function displayValue(value?: number | string | null): string {
  if (typeof value === 'number') {
    return String(value)
  }

  const normalized = value?.trim()
  return normalized || '-'
}
