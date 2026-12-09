import { apiRequest } from '../../../shared/api/apiClient'
import { toDateTimeQuery } from '../../../shared/date/dateTime'
import {
  getSalesMutationOperationHeaders,
  type SalesMutationOperationOptions,
} from '../../sales-ukraine/salesMutationOperation'
import type {
  CreateDirectSalesReturnPayload,
  CreateSalesReturnPayload,
  SalesForReturnSearchParams,
  SalesReturn,
  SalesReturnBatch,
  SalesReturnClient,
  SalesReturnDocument,
  SalesReturnItemStatusValue,
  SalesReturnOrganization,
  SalesReturnProduct,
  SalesReturnsSearchParams,
  SalesReturnSale,
  SalesReturnStorage,
} from '../types'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const CLIENT_SEARCH_LIMIT = 20
const CLIENT_SEARCH_SQL = 'RegionCode.Value/Client.FullName/Client.USREOU'
const PRODUCT_RETURN_SEARCH_MODE = 5
const PRODUCT_RETURN_SORT_MODE = 2
const FILTERED_SALES_FOR_RETURN_LIMIT = 50
const SCOPED_SALES_FOR_RETURN_LIMIT = 20
const UNFILTERED_SALES_FOR_RETURN_LIMIT = 10
export const MIN_SALES_FOR_RETURN_PRODUCT_SEARCH_LENGTH = 4

export async function getSaleReturns(params: SalesReturnsSearchParams): Promise<SalesReturn[]> {
  const result = await apiRequest<unknown>('/sales/returns/all/filtered', {
    query: {
      from: toDateTimeQuery(params.from, 'start'),
      limit: params.limit,
      offset: params.offset,
      to: toDateTimeQuery(params.to, 'end'),
      value: params.value?.trim() || '',
    },
  })

  return readArrayPayload(result, ['Items', 'SaleReturns', 'Returns', 'Data']) as SalesReturn[]
}

export async function exportSaleReturnDocument(netId: string): Promise<SalesReturnDocument> {
  const result = await apiRequest<unknown>('/sales/returns/documents/export/get', {
    query: {
      netId,
    },
  })

  return normalizeDocument(result)
}

export async function exportSaleReturnsReport(params: {
  clientNetId?: string
  forMyClients: boolean
  from: string
  reportType: 0 | 1
  to: string
}): Promise<SalesReturnDocument> {
  const result = await apiRequest<unknown>('/sales/returns/document/export', {
    query: {
      ...params,
      from: toDateTimeQuery(params.from, 'start'),
      to: toDateTimeQuery(params.to, 'end'),
    },
  })

  return normalizeDocument(result)
}

export async function cancelSaleReturn(
  netId: string,
  operation: SalesMutationOperationOptions,
): Promise<SalesReturn | null> {
  const result = await apiRequest<unknown>('/sales/returns/cancel', {
    headers: getSalesMutationOperationHeaders(operation.operationId),
    method: 'PUT',
    query: {
      netId,
    },
    ...(operation.signal ? { signal: operation.signal } : {}),
  })

  return normalizeSaleReturn(result)
}

export async function createSaleReturn(
  payload: CreateSalesReturnPayload,
  operation: SalesMutationOperationOptions,
): Promise<SalesReturn | null> {
  const result = await apiRequest<unknown>('/sales/returns/new', {
    body: payload,
    headers: getSalesMutationOperationHeaders(operation.operationId),
    method: 'POST',
    ...(operation.signal ? { signal: operation.signal } : {}),
  })

  return normalizeSaleReturn(result)
}

export async function createDirectSaleReturn(
  payload: CreateDirectSalesReturnPayload,
  operation: SalesMutationOperationOptions,
): Promise<SalesReturn | null> {
  void payload
  void operation

  throw new Error(
    'Пряме повернення за партією не має серверного контракту. Використайте повернення з проведеного продажу.',
  )
}

export function getSalesForReturnLimit(
  params: Pick<SalesForReturnSearchParams, 'clientNetId' | 'organizationNetId' | 'value'>,
): number {
  if (params.value?.trim()) {
    return FILTERED_SALES_FOR_RETURN_LIMIT
  }

  return params.clientNetId || params.organizationNetId
    ? SCOPED_SALES_FOR_RETURN_LIMIT
    : UNFILTERED_SALES_FOR_RETURN_LIMIT
}

export function isSalesForReturnResultTruncated(
  params: Pick<SalesForReturnSearchParams, 'clientNetId' | 'organizationNetId' | 'value'>,
  salesCount: number,
): boolean {
  return salesCount > 0 && salesCount >= getSalesForReturnLimit(params)
}

export async function getSalesForReturn(
  params: SalesForReturnSearchParams,
  signal?: AbortSignal,
): Promise<SalesReturnSale[]> {
  const value = params.value?.trim() || ''

  if (value && value.length < MIN_SALES_FOR_RETURN_PRODUCT_SEARCH_LENGTH) {
    return []
  }

  const limit = getSalesForReturnLimit(params)

  const result = await apiRequest<unknown>('/sales/all/returns/search', {
    query: {
      includeUnavailable: true,
      from: toDateTimeQuery(params.from, 'start'),
      limit,
      netId: params.clientNetId || '',
      organizationNetId: params.organizationNetId || '',
      to: toDateTimeQuery(params.to, 'end'),
      value,
    },
    ...(signal ? { signal } : {}),
  })

  return readArrayPayload(result, ['Items', 'Sales', 'Data']) as SalesReturnSale[]
}

export async function searchSalesReturnClients(value: string, signal?: AbortSignal): Promise<SalesReturnClient[]> {
  return searchSalesReturnClientsAt('/clients/sales-returns/search', value, signal)
}

export async function searchSalesReturnReportClients(value: string, signal?: AbortSignal): Promise<SalesReturnClient[]> {
  return searchSalesReturnClientsAt('/clients/sales-returns/report/search', value, signal)
}

async function searchSalesReturnClientsAt(
  route: string,
  value: string,
  signal?: AbortSignal,
): Promise<SalesReturnClient[]> {
  const searchValue = value.trim()

  if (!searchValue) {
    return []
  }

  const result = await apiRequest<unknown>(route, {
    query: {
      filterSql: CLIENT_SEARCH_SQL,
      limit: CLIENT_SEARCH_LIMIT,
      offset: 0,
      value: searchValue,
    },
    ...(signal ? { signal } : {}),
  })

  return expandSalesReturnClientOptions(
    readArrayPayload(result, ['Items', 'Clients', 'Data']) as SalesReturnClient[],
  )
}

function expandSalesReturnClientOptions(clients: SalesReturnClient[]): SalesReturnClient[] {
  const options: SalesReturnClient[] = []
  const seen = new Set<string>()

  const append = (client: SalesReturnClient | null | undefined) => {
    if (!client) {
      return
    }

    const key = client.NetUid || (client.Id ? String(client.Id) : '')
    if (!key || seen.has(key)) {
      return
    }

    seen.add(key)
    options.push(client)
  }

  clients.forEach((client) => {
    append(client)
    client.SubClients?.forEach((link) => append(link.SubClient))
  })

  return options
}

export async function getSalesReturnOrganizations(): Promise<SalesReturnOrganization[]> {
  const result = await apiRequest<unknown>('/organizations/all')

  return readArrayPayload(result, ['Items', 'Organizations', 'Data']) as SalesReturnOrganization[]
}

export async function getSalesReturnWarehouses(): Promise<SalesReturnStorage[]> {
  const result = await apiRequest<unknown>('/storages/all/returns')

  return readArrayPayload(result, ['Items', 'Storages', 'Data']) as SalesReturnStorage[]
}

export async function getStoragesByOrganization(
  organizationNetId: string,
  skipDefective = false,
): Promise<SalesReturnStorage[]> {
  const result = await apiRequest<unknown>('/storages/sales-returns/create/filtered', {
    query: {
      organizationNetId,
      skipDefective,
    },
  })

  return readArrayPayload(result, ['Items', 'Storages', 'Data']) as SalesReturnStorage[]
}

export async function getReturnStorages(params: {
  orderItemNetId: string
  organizationNetId: string
  status?: SalesReturnItemStatusValue
}): Promise<SalesReturnStorage[]> {
  const result = await apiRequest<unknown>('/storages/all/returns/filtered', {
    query: {
      orderItemNetId: params.orderItemNetId,
      organizationNetId: params.organizationNetId,
      status: params.status,
    },
  })

  return readArrayPayload(result, ['Items', 'Storages', 'Data']) as SalesReturnStorage[]
}

export async function getReturnVatWarning(orderItemNetId: string): Promise<string> {
  const result = await apiRequest<unknown>('/sales/returns/vat', {
    query: {
      netId: orderItemNetId,
    },
  })

  if (typeof result === 'string') {
    return result
  }

  if (result && typeof result === 'object') {
    const payload = result as Record<string, unknown>
    const message = payload.Message ?? payload.Value ?? payload.Text

    return typeof message === 'string' ? message : ''
  }

  return ''
}

export async function searchReturnProducts(value: string): Promise<SalesReturnProduct[]> {
  const normalizedValue = value.trim()

  if (normalizedValue.length < 4) {
    return []
  }

  const result = await apiRequest<unknown>('/products/search/advanced', {
    query: {
      limit: 10,
      mode: PRODUCT_RETURN_SEARCH_MODE,
      netId: EMPTY_GUID,
      offset: 0,
      sortMode: PRODUCT_RETURN_SORT_MODE,
      value: normalizedValue,
    },
  })

  return readArrayPayload(result, ['Items', 'Products', 'Collection', 'Data']) as SalesReturnProduct[]
}

export async function getReturnProductByNetId(netId: string): Promise<SalesReturnProduct | null> {
  const result = await apiRequest<unknown>('/products/sales-returns/create/details', {
    query: {
      netId,
    },
  })

  return normalizeProduct(result)
}

export async function getIncomeConsignments(params: {
  from: string
  productNetId: string
  to: string
}): Promise<SalesReturnBatch[]> {
  const result = await apiRequest<unknown>('/consignments/info/income/filtered', {
    query: {
      from: params.from,
      productNetId: params.productNetId,
      to: params.to,
    },
  })

  return readArrayPayload(result, ['Items', 'Consignments', 'Data']) as SalesReturnBatch[]
}

function normalizeDocument(result: unknown): SalesReturnDocument {
  if (!result || typeof result !== 'object') {
    return {}
  }

  const payload = result as Record<string, unknown>

  return {
    DocumentURL: readString(payload.DocumentURL),
    PdfDocumentURL: readString(payload.PdfDocumentURL),
    XlsxDocument: readString(payload.XlsxDocument),
    PdfDocument: readString(payload.PdfDocument),
  }
}

function normalizeSaleReturn(result: unknown): SalesReturn | null {
  if (result && typeof result === 'object') {
    return result as SalesReturn
  }

  return null
}

function normalizeProduct(result: unknown): SalesReturnProduct | null {
  if (result && typeof result === 'object') {
    return result as SalesReturnProduct
  }

  return null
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

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}
