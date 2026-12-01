import { apiRequest } from '../../../shared/api/apiClient'
import {
  executeAccountingMutation,
  type AccountingMutationOperationOptions,
} from '../../../shared/api/accountingMutationOperation'
import { sanitizeConsumableOrderPayload } from '../../consumable-orders/consumableOrderPayload'
import type {
  AdvanceReportConsumablesOrder,
  AdvanceReportConsumablesOrderItem,
  AdvanceReportOrder,
  AdvanceReportOutcomePaymentOrderConsumablesOrder,
  CompanyCarFueling,
  SupplyOrganization,
} from '../advanceReportTypes'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const LOCAL_NET_UID_PREFIX = 'local-'
const SUPPLY_ORGANIZATION_LOOKUP_LIMIT = 20

export async function getAdvanceReportOrder(netId: string): Promise<AdvanceReportOrder | null> {
  const result = await apiRequest<unknown>('/payments/orders/outcome/advanced-reports/details', {
    query: { netId },
  })

  return normalizeAdvanceReportOrder(result)
}

export async function calculateAdvanceReportOrder(order: AdvanceReportOrder): Promise<AdvanceReportOrder | null> {
  const calculated = await calculateAdvanceReportOrderAtEndpoint(
    order,
    '/payments/orders/outcome/advanced-reports/edit/calculate',
  )

  if (!calculated) {
    return null
  }

  return {
    ...calculated,
    ...(typeof order.Amount === 'number' ? { Amount: order.Amount } : {}),
  }
}

export async function calculateIncomeCashflowAdvanceReportOrder(
  order: AdvanceReportOrder,
): Promise<AdvanceReportOrder | null> {
  return calculateAdvanceReportOrderAtEndpoint(
    order,
    '/payments/orders/outcome/income-cashflows/details/advance-report/calculate',
  )
}

async function calculateAdvanceReportOrderAtEndpoint(
  order: AdvanceReportOrder,
  endpoint: string,
): Promise<AdvanceReportOrder | null> {
  const payload = sanitizeAdvanceReportOrderForCalculation(order)
  const result = await apiRequest<unknown>(endpoint, {
    body: payload,
    method: 'POST',
  })

  return restoreCalculationLocalState(normalizeAdvanceReportOrder(result), order)
}

export async function calculateAdvanceReportDocumentStructure(
  order: AdvanceReportOrder,
): Promise<AdvanceReportOrder | null> {
  const result = await apiRequest<unknown>('/payments/orders/outcome/advanced-reports/structure/calculate', {
    method: 'POST',
    body: order,
  })

  return normalizeAdvanceReportOrder(result)
}

export async function updateAdvanceReportOrder(
  createIncomeAutomatically: boolean,
  order: AdvanceReportOrder,
  documentFiles: File[] = [],
  operation?: AccountingMutationOperationOptions,
): Promise<AdvanceReportOrder | null> {
  const payload = sanitizeAdvanceReportOrder(order)

  if (documentFiles.length > 0) {
    const fileMetadata = await Promise.all(
      documentFiles.map(readAccountingDocumentMetadata),
    )
    const result = await executeAccountingMutation({
      identity: order,
      kind: 'outcome-payment:update',
      operation,
      payload: {
        createIncomeAutomatically,
        fileMetadata,
        order: payload,
      },
      request: (snapshot, context) => {
        const formData = new FormData()
        formData.append('order', JSON.stringify(snapshot.order))
        documentFiles.forEach((file) => formData.append('documents', file))

        return apiRequest<unknown>('/payments/orders/outcome/advanced-reports/edit/upload/update', {
          body: formData,
          dedupe: false,
          headers: context.headers,
          method: 'POST',
          query: {
            auto: snapshot.createIncomeAutomatically,
            operationNetUid: context.operationId,
          },
          ...(context.signal ? { signal: context.signal } : {}),
        })
      },
    })

    return normalizeAdvanceReportOrder(result)
  }

  const result = await executeAccountingMutation({
    identity: order,
    kind: 'outcome-payment:update',
    operation,
    payload: {
      createIncomeAutomatically,
      order: payload,
    },
    request: (snapshot, context) => apiRequest<unknown>('/payments/orders/outcome/advanced-reports/edit/update', {
      body: snapshot.order,
      dedupe: false,
      headers: context.headers,
      method: 'POST',
      query: {
        auto: snapshot.createIncomeAutomatically,
        operationNetUid: context.operationId,
      },
      ...(context.signal ? { signal: context.signal } : {}),
    }),
  })

  return normalizeAdvanceReportOrder(result)
}

async function readAccountingDocumentMetadata(file: File) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Браузер не підтримує SHA-256 перевірку файла')
  }

  const bytes = await file.arrayBuffer()
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    bytes,
  )

  return {
    lastModified: file.lastModified,
    name: file.name,
    sha256: Array.from(new Uint8Array(digest))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join(''),
    size: file.size,
    type: file.type,
  }
}

export async function calculateAdvanceReportConsumableOrder(
  order: AdvanceReportConsumablesOrder,
): Promise<AdvanceReportConsumablesOrder | null> {
  const result = await apiRequest<unknown>('/consumables/orders/advanced-reports/edit/calculate', {
    body: [sanitizeConsumableOrderPayload(order)],
    method: 'POST',
  })
  const calculated = readArrayPayload(result, ['Collection', 'Items', 'ConsumablesOrders', 'Data'])[0]
  const normalized = normalizeAdvanceReportConsumablesOrder(calculated)

  if (!normalized) {
    return null
  }

  const sourceItems = order.ConsumablesOrderItems || []
  const calculatedItems = normalized.ConsumablesOrderItems || []
  const restoredItems =
    calculatedItems.length === sourceItems.length
      ? calculatedItems.map((item, itemIndex) => ({
          ...item,
          NetUid: resolveCalculatedNetUid(item.NetUid, sourceItems[itemIndex]?.NetUid),
        }))
      : calculatedItems

  return {
    ...normalized,
    ConsumablesOrderDocuments:
      normalized.ConsumablesOrderDocuments?.length
        ? normalized.ConsumablesOrderDocuments
        : order.ConsumablesOrderDocuments,
    ConsumablesOrderItems: restoredItems,
    NetUid: resolveCalculatedNetUid(normalized.NetUid, order.NetUid),
  }
}

export async function calculateAdvanceReportCompanyCarFueling(
  fueling: CompanyCarFueling,
): Promise<CompanyCarFueling | null> {
  const result = await apiRequest<unknown>('/consumables/company/cars/advanced-reports/edit/fuelings/calculate', {
    body: [fueling],
    method: 'POST',
  })
  const calculated = readArrayPayload(result, ['Collection', 'Items', 'CompanyCarFuelings', 'Fuelings', 'Data'])[0]

  return calculated && typeof calculated === 'object' ? (calculated as CompanyCarFueling) : null
}

export async function searchAdvanceReportSupplyOrganizations(
  value: string,
  organizationNetId?: string,
): Promise<SupplyOrganization[]> {
  const searchValue = value.trim()

  if (!searchValue) {
    return []
  }

  const result = await apiRequest<unknown>('/supplies/organizations/advanced-reports/edit/search', {
    query: {
      limit: SUPPLY_ORGANIZATION_LOOKUP_LIMIT,
      offset: 0,
      organizationNetId: organizationNetId || '',
      value: searchValue,
    },
  })

  return readArrayPayload(result, ['Items', 'SupplyOrganizations', 'Organizations', 'Data'])
    .map(normalizeSupplyOrganization)
    .filter((organization): organization is SupplyOrganization => Boolean(organization))
}

function normalizeAdvanceReportOrder(result: unknown): AdvanceReportOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const order = result as AdvanceReportOrder

  return {
    ...order,
    CompanyCarFuelings: Array.isArray(order.CompanyCarFuelings)
      ? order.CompanyCarFuelings.filter((item): item is CompanyCarFueling => Boolean(item && typeof item === 'object'))
      : [],
    OutcomePaymentOrderConsumablesOrders: Array.isArray(order.OutcomePaymentOrderConsumablesOrders)
      ? order.OutcomePaymentOrderConsumablesOrders
          .map(normalizeConsumablesOrder)
          .filter((item): item is AdvanceReportOutcomePaymentOrderConsumablesOrder => Boolean(item))
      : [],
  }
}

function normalizeConsumablesOrder(
  result: unknown,
): AdvanceReportOutcomePaymentOrderConsumablesOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const item = result as AdvanceReportOutcomePaymentOrderConsumablesOrder
  const order = item.ConsumablesOrder

  return {
    ...item,
    ConsumablesOrder: normalizeAdvanceReportConsumablesOrder(order),
  }
}

function normalizeAdvanceReportConsumablesOrder(result: unknown): AdvanceReportConsumablesOrder | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const order = result as AdvanceReportConsumablesOrder

  return {
    ...order,
    ConsumablesOrderItems: Array.isArray(order.ConsumablesOrderItems)
      ? order.ConsumablesOrderItems.filter(
          (orderItem): orderItem is AdvanceReportConsumablesOrderItem =>
            Boolean(orderItem && typeof orderItem === 'object'),
        )
      : [],
  }
}

function normalizeSupplyOrganization(result: unknown): SupplyOrganization | null {
  if (!result || typeof result !== 'object') {
    return null
  }

  const organization = result as SupplyOrganization

  return {
    ...organization,
    SupplyOrganizationAgreements: Array.isArray(organization.SupplyOrganizationAgreements)
      ? organization.SupplyOrganizationAgreements
      : [],
  }
}

function sanitizeAdvanceReportOrder(order: AdvanceReportOrder): AdvanceReportOrder {
  return stripLocalNetUidFields(order)
}

function sanitizeAdvanceReportOrderForCalculation(order: AdvanceReportOrder): AdvanceReportOrder {
  const activeEntries = Array.isArray(order.OutcomePaymentOrderConsumablesOrders)
    ? order.OutcomePaymentOrderConsumablesOrders
        .filter((entry) => !entry.Deleted && !entry.ConsumablesOrder?.Deleted)
        .map((entry) => ({
          ...entry,
          ConsumablesOrder: entry.ConsumablesOrder
            ? {
                ...entry.ConsumablesOrder,
                ConsumablesOrderItems: (entry.ConsumablesOrder.ConsumablesOrderItems || []).filter(
                  (item) => !item.Deleted,
                ),
                TotalAmount: 0,
                TotalAmountWithoutVAT: 0,
              }
            : entry.ConsumablesOrder,
        }))
    : undefined

  return sanitizeAdvanceReportOrder({
    ...order,
    CompanyCarFuelings: (order.CompanyCarFuelings || []).filter((fueling) => !fueling.Deleted),
    ...(activeEntries !== undefined ? { OutcomePaymentOrderConsumablesOrders: activeEntries } : {}),
  })
}

function restoreCalculationLocalState(
  calculatedOrder: AdvanceReportOrder | null,
  sourceOrder: AdvanceReportOrder,
): AdvanceReportOrder | null {
  if (!calculatedOrder) {
    return null
  }

  const allSourceEntries = sourceOrder.OutcomePaymentOrderConsumablesOrders || []
  const activeSourceEntries = allSourceEntries.filter(
    (entry) => !entry.Deleted && !entry.ConsumablesOrder?.Deleted,
  )
  const deletedSourceEntries = allSourceEntries.filter(
    (entry) => Boolean(entry.Deleted || entry.ConsumablesOrder?.Deleted),
  )
  const calculatedEntries = calculatedOrder.OutcomePaymentOrderConsumablesOrders || []
  const restoredActiveEntries =
    calculatedEntries.length === activeSourceEntries.length
      ? calculatedEntries.map((entry, entryIndex) => {
          const sourceEntry = activeSourceEntries[entryIndex]
          if (!sourceEntry) {
            return entry
          }

          const sourceConsumableOrder = sourceEntry.ConsumablesOrder
          const calculatedConsumableOrder = entry.ConsumablesOrder
          const allSourceItems = sourceConsumableOrder?.ConsumablesOrderItems || []
          const activeSourceItems = allSourceItems.filter((item) => !item.Deleted)
          const deletedSourceItems = allSourceItems.filter((item) => item.Deleted)
          const calculatedItems = calculatedConsumableOrder?.ConsumablesOrderItems || []
          const restoredActiveItems =
            calculatedItems.length === activeSourceItems.length
              ? calculatedItems.map((item, itemIndex) => ({
                  ...item,
                  NetUid: resolveCalculatedNetUid(item.NetUid, activeSourceItems[itemIndex]?.NetUid),
                }))
              : calculatedItems
          const restoredItems =
            deletedSourceItems.length > 0
              ? [...restoredActiveItems, ...deletedSourceItems]
              : restoredActiveItems

          return {
            ...entry,
            NetUid: resolveCalculatedNetUid(entry.NetUid, sourceEntry.NetUid),
            ConsumablesOrder: calculatedConsumableOrder
              ? {
                  ...calculatedConsumableOrder,
                  ConsumablesOrderDocuments:
                    calculatedConsumableOrder.ConsumablesOrderDocuments?.length
                      ? calculatedConsumableOrder.ConsumablesOrderDocuments
                      : sourceConsumableOrder?.ConsumablesOrderDocuments,
                  ConsumablesOrderItems: restoredItems,
                  NetUid: resolveCalculatedNetUid(
                    calculatedConsumableOrder.NetUid,
                    sourceConsumableOrder?.NetUid,
                  ),
                }
              : calculatedConsumableOrder,
          }
        })
      : calculatedEntries
  const restoredEntries =
    deletedSourceEntries.length > 0
      ? [...restoredActiveEntries, ...deletedSourceEntries]
      : restoredActiveEntries

  const activeSourceFuelings = (sourceOrder.CompanyCarFuelings || []).filter((fueling) => !fueling.Deleted)
  const deletedFuelings = (sourceOrder.CompanyCarFuelings || []).filter((fueling) => fueling.Deleted)
  const calculatedFuelings = calculatedOrder.CompanyCarFuelings || []
  const restoredActiveFuelings =
    calculatedFuelings.length === activeSourceFuelings.length
      ? calculatedFuelings.map((fueling, index) => ({
          ...fueling,
          NetUid: resolveCalculatedNetUid(fueling.NetUid, activeSourceFuelings[index]?.NetUid),
        }))
      : calculatedFuelings

  return {
    ...calculatedOrder,
    CompanyCarFuelings:
      deletedFuelings.length > 0
        ? [...restoredActiveFuelings, ...deletedFuelings]
        : restoredActiveFuelings,
    OutcomePaymentOrderConsumablesOrders: restoredEntries,
  }
}

function resolveCalculatedNetUid(calculatedNetUid?: string, sourceNetUid?: string): string | undefined {
  if (calculatedNetUid && calculatedNetUid !== EMPTY_GUID) {
    return calculatedNetUid
  }

  return sourceNetUid
}

function stripLocalNetUidFields<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripLocalNetUidFields(item)) as T
  }

  if (!value || typeof value !== 'object') {
    return value
  }

  const source = value as Record<string, unknown>
  const sanitized: Record<string, unknown> = {}

  for (const [key, item] of Object.entries(source)) {
    if (key === 'NetUid' && isLocalNetUid(item)) {
      continue
    }

    sanitized[key] = stripLocalNetUidFields(item)
  }

  return sanitized as T
}

function isLocalNetUid(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith(LOCAL_NET_UID_PREFIX)
}

function readArrayPayload(result: unknown, keys: string[]): unknown[] {
  if (Array.isArray(result)) {
    return result
  }

  if (!result || typeof result !== 'object') {
    return []
  }

  const payload = result as Record<string, unknown>

  for (const key of keys) {
    if (Array.isArray(payload[key])) {
      return payload[key] as unknown[]
    }
  }

  return []
}
