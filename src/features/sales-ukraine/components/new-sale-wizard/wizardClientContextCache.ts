import { formatLocalDate } from '../../../../shared/date/dateTime'
import type { Client, ClientAgreement, ClientInDebt } from '../../../clients/types'
import { getSaleClientDebtTotal } from '../../api/salesUkraineApi'
import type { SaleClientDebtTotal } from '../../types'
import {
  getWizardClientAgreements,
  getWizardClientGroupedDebts,
  getWizardSalesRegister,
  mapWizardSaleRegisterItems,
  WIZARD_SALE_REGISTER_STATUS_ALL,
} from './wizardClientStepApi'
import { getWizardHeaderClient, type WizardSalesPermissionFlow } from './wizardSaleHeaderApi'

const DEFAULT_WIZARD_CONTEXT_TTL_MS = 30_000

type CacheEntry<T> = {
  expiresAt: number
  value: T
}

export type WizardClientContextCacheDeps = {
  getAgreements?: (clientNetId: string) => Promise<ClientAgreement[]>
  getDebtTotal?: (clientNetId: string) => Promise<SaleClientDebtTotal | null>
  getGroupedDebts?: (clientNetId: string) => Promise<ClientInDebt[]>
  getHeaderClient?: (clientNetId: string, flow: WizardSalesPermissionFlow) => Promise<Client | null>
  getRegistryCount?: (clientNetId: string) => Promise<number>
  now?: () => number
  ttlMs?: number
}

function defaultLoadRegistryCount(clientNetId: string): Promise<number> {
  const today = new Date()
  const from = new Date(today)
  from.setDate(today.getDate() - 7)

  return getWizardSalesRegister({
    clientNetId,
    from: formatLocalDate(from),
    to: formatLocalDate(today),
    type: WIZARD_SALE_REGISTER_STATUS_ALL,
    value: '',
  }).then((items) => mapWizardSaleRegisterItems(items).length)
}

export function createWizardClientContextCache(deps: WizardClientContextCacheDeps = {}) {
  const ttlMs = deps.ttlMs ?? DEFAULT_WIZARD_CONTEXT_TTL_MS
  const now = deps.now ?? Date.now
  const loadHeaderClient = deps.getHeaderClient ?? getWizardHeaderClient
  const loadAgreements = deps.getAgreements ?? ((id: string) => getWizardClientAgreements(id))
  const loadGroupedDebts = deps.getGroupedDebts ?? ((id: string) => getWizardClientGroupedDebts(id))
  const loadDebtTotal = deps.getDebtTotal ?? getSaleClientDebtTotal
  const loadRegistryCount = deps.getRegistryCount ?? defaultLoadRegistryCount

  const entries = new Map<string, CacheEntry<unknown>>()
  const inFlight = new Map<string, Promise<unknown>>()

  function readOrLoad<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (ttlMs > 0) {
      const cached = entries.get(key)
      if (cached && cached.expiresAt > now()) {
        return Promise.resolve(cached.value as T)
      }
      if (cached) {
        entries.delete(key)
      }
    }

    const pending = inFlight.get(key)
    if (pending) {
      return pending as Promise<T>
    }

    const request = load()
      .then((value) => {
        if (ttlMs > 0) {
          entries.set(key, {
            expiresAt: now() + ttlMs,
            value,
          })
        }
        return value
      })
      .finally(() => {
        if (inFlight.get(key) === request) {
          inFlight.delete(key)
        }
      })

    inFlight.set(key, request)
    return request
  }

  return {
    clear() {
      entries.clear()
      inFlight.clear()
    },
    getAgreements(clientNetId: string): Promise<ClientAgreement[]> {
      return readOrLoad(`agreements:${clientNetId}`, () => loadAgreements(clientNetId))
    },
    getDebtTotal(clientNetId: string, debtRefreshVersion = 0): Promise<SaleClientDebtTotal | null> {
      return readOrLoad(`debt-total:${clientNetId}:${debtRefreshVersion}`, () => loadDebtTotal(clientNetId))
    },
    getGroupedDebts(clientNetId: string, debtRefreshVersion = 0): Promise<ClientInDebt[]> {
      return readOrLoad(`grouped-debts:${clientNetId}:${debtRefreshVersion}`, () => loadGroupedDebts(clientNetId))
    },
    getHeaderClient(clientNetId: string, flow: WizardSalesPermissionFlow): Promise<Client | null> {
      return readOrLoad(`header-client:${flow}:${clientNetId}`, () => loadHeaderClient(clientNetId, flow))
    },
    getRegistryCount(clientNetId: string, debtRefreshVersion = 0): Promise<number> {
      return readOrLoad(`registry-count:${clientNetId}:${debtRefreshVersion}`, () => loadRegistryCount(clientNetId))
    },
  }
}

const defaultCache = createWizardClientContextCache({
  // In unit tests keep in-flight deduplication active without retaining stale mocks across specs.
  ttlMs: import.meta.env.MODE === 'test' ? 0 : DEFAULT_WIZARD_CONTEXT_TTL_MS,
})

export function clearWizardClientContextCache(): void {
  defaultCache.clear()
}

export function getCachedWizardHeaderClient(
  clientNetId: string,
  flow: WizardSalesPermissionFlow,
): Promise<Client | null> {
  return defaultCache.getHeaderClient(clientNetId, flow)
}

export function getCachedWizardClientAgreements(clientNetId: string): Promise<ClientAgreement[]> {
  return defaultCache.getAgreements(clientNetId)
}

export function getCachedWizardClientGroupedDebts(
  clientNetId: string,
  debtRefreshVersion = 0,
): Promise<ClientInDebt[]> {
  return defaultCache.getGroupedDebts(clientNetId, debtRefreshVersion)
}

export function getCachedSaleClientDebtTotal(
  clientNetId: string,
  debtRefreshVersion = 0,
): Promise<SaleClientDebtTotal | null> {
  return defaultCache.getDebtTotal(clientNetId, debtRefreshVersion)
}

export function getCachedWizardRegistryCount(
  clientNetId: string,
  debtRefreshVersion = 0,
): Promise<number> {
  return defaultCache.getRegistryCount(clientNetId, debtRefreshVersion)
}
