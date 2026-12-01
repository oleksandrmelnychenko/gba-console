import { readSession } from '../../../shared/auth/session'

const STORAGE_KEY_PREFIX = 'gba:product-groups:create:v1'
const LEDGER_STATE_HEADER = 'X-ProductGroup-Create-Ledger-State'
const LEDGER_STATE_COMPLETED = 'completed'
const LEDGER_STATE_DEFINITIVE_NO_WRITE = 'definitive-no-write'
const LEDGER_STATE_UNKNOWN = 'unknown'
const GUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type PendingProductGroupCreateDraft = {
  Description: string
  FullName: string
  IsActive: boolean
  Name: string
  RootNetUid: string | null
}

type PendingProductGroupCreateOperation = {
  draft?: PendingProductGroupCreateDraft
  fingerprint: string
  operationNetUid: string
}

export class ProductGroupCreateRetryConflictError extends Error {
  constructor() {
    super(
      'Попереднє створення групи має невідомий результат. Повторіть незмінений запит перед створенням іншої групи.',
    )
    this.name = 'ProductGroupCreateRetryConflictError'
  }
}

export class ProductGroupCreateOperationStorageError extends Error {
  constructor() {
    super('Не вдалося безпечно зберегти ідентифікатор операції створення групи.')
    this.name = 'ProductGroupCreateOperationStorageError'
  }
}

export function acquireProductGroupCreateOperation(
  request: unknown,
): PendingProductGroupCreateOperation {
  const storage = getStorage()
  const storageKey = getStorageKey()
  const fingerprint = stableSerialize(canonicalizeCreateRequest(request))
  const persisted = readPendingOperation(storage, storageKey)

  if (persisted) {
    if (persisted.fingerprint !== fingerprint) {
      throw new ProductGroupCreateRetryConflictError()
    }

    return persisted
  }

  const draft = extractCreateDraft(request)
  const pending: PendingProductGroupCreateOperation = {
    ...(draft ? { draft } : {}),
    fingerprint,
    operationNetUid: createOperationNetUid(),
  }

  try {
    storage.setItem(storageKey, JSON.stringify(pending))
    const confirmed = readPendingOperation(storage, storageKey)

    if (
      !confirmed
      || confirmed.operationNetUid !== pending.operationNetUid
      || confirmed.fingerprint !== pending.fingerprint
    ) {
      throw new ProductGroupCreateOperationStorageError()
    }
  } catch (error) {
    if (error instanceof ProductGroupCreateOperationStorageError) {
      throw error
    }

    throw new ProductGroupCreateOperationStorageError()
  }

  return pending
}

export function clearProductGroupCreateOperation(
  operationNetUid: string,
) {
  try {
    const storage = getStorage()
    const storageKey = getStorageKey()
    const persisted = readPendingOperation(storage, storageKey)

    if (persisted?.operationNetUid === operationNetUid) {
      storage.removeItem(storageKey)
    }
  } catch {
    // A confirmed server response remains authoritative if local cleanup fails.
  }
}

export function readPendingProductGroupCreateOperation(): {
  draft?: PendingProductGroupCreateDraft
  operationNetUid: string
} | null {
  try {
    const storage = getStorage()
    const storageKey = getStorageKey()
    const persisted = readPendingOperation(storage, storageKey)

    if (!persisted) {
      return null
    }

    return {
      ...(persisted.draft ? { draft: persisted.draft } : {}),
      operationNetUid: persisted.operationNetUid,
    }
  } catch {
    return null
  }
}

export function discardPendingProductGroupCreateOperation(): void {
  try {
    const storage = getStorage()
    const storageKey = getStorageKey()
    storage.removeItem(storageKey)
  } catch {
    // Ignore storage removal errors when resetting from UI.
  }
}

export function isDefinitiveProductGroupCreateFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('status' in error)) {
    return false
  }

  const ledgerState = readLedgerState(error)

  if (ledgerState === LEDGER_STATE_UNKNOWN) {
    return false
  }

  if (
    ledgerState === LEDGER_STATE_COMPLETED
    || ledgerState === LEDGER_STATE_DEFINITIVE_NO_WRITE
  ) {
    return true
  }

  const status = Number(error.status)
  return Number.isInteger(status) && status >= 400 && status < 500 && status !== 408
}

function getStorage(): Storage {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      throw new ProductGroupCreateOperationStorageError()
    }

    return globalThis.localStorage
  } catch {
    throw new ProductGroupCreateOperationStorageError()
  }
}

function getStorageKey(): string {
  const userNetUid = readSession()?.userNetUid?.trim().toLowerCase()

  if (!userNetUid || !GUID_PATTERN.test(userNetUid)) {
    throw new ProductGroupCreateOperationStorageError()
  }

  return `${STORAGE_KEY_PREFIX}:${userNetUid}`
}

function readPendingOperation(
  storage: Storage,
  storageKey: string,
): PendingProductGroupCreateOperation | null {
  let raw: string | null

  try {
    raw = storage.getItem(storageKey)
  } catch {
    throw new ProductGroupCreateOperationStorageError()
  }

  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<PendingProductGroupCreateOperation>

    if (
      typeof parsed.fingerprint !== 'string'
      || typeof parsed.operationNetUid !== 'string'
      || !GUID_PATTERN.test(parsed.operationNetUid)
    ) {
      throw new ProductGroupCreateOperationStorageError()
    }

    return {
      ...(isPendingDraft(parsed.draft) ? { draft: parsed.draft } : {}),
      fingerprint: parsed.fingerprint,
      operationNetUid: parsed.operationNetUid.toLowerCase(),
    }
  } catch (error) {
    if (error instanceof ProductGroupCreateOperationStorageError) {
      throw error
    }

    throw new ProductGroupCreateOperationStorageError()
  }
}

function stableSerialize(value: unknown): string {
  if (typeof value === 'undefined') {
    return '"<undefined>"'
  }

  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString())
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).sort().join(',')}]`
  }

  const record = value as Record<string, unknown>
  const properties = Object.keys(record)
    .filter((key) => typeof record[key] !== 'undefined')
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)

  return `{${properties.join(',')}}`
}

function createOperationNetUid(): string {
  const cryptoApi = globalThis.crypto
  const generated = cryptoApi?.randomUUID?.()

  if (generated && GUID_PATTERN.test(generated)) {
    return generated.toLowerCase()
  }

  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new ProductGroupCreateOperationStorageError()
  }

  const bytes = new Uint8Array(16)
  cryptoApi.getRandomValues(bytes)

  if (bytes.every((value) => value === 0)) {
    throw new ProductGroupCreateOperationStorageError()
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}

function readLedgerState(error: object): string | null {
  if (!('headers' in error)) {
    return null
  }

  try {
    return new Headers(error.headers as HeadersInit)
      .get(LEDGER_STATE_HEADER)
      ?.trim()
      .toLowerCase() || null
  } catch {
    return null
  }
}

function canonicalizeCreateRequest(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value
  }

  const record = value as Record<string, unknown>

  return {
    ...record,
    RootProductGroups: Array.isArray(record.RootProductGroups)
      ? record.RootProductGroups.map(canonicalizeRelation)
      : record.RootProductGroups,
    SubProductGroups: Array.isArray(record.SubProductGroups)
      ? record.SubProductGroups.map(canonicalizeRelation)
      : record.SubProductGroups,
  }
}

function canonicalizeRelation(relation: unknown): unknown {
  if (!relation || typeof relation !== 'object' || Array.isArray(relation)) {
    return relation
  }

  const record = relation as Record<string, unknown>
  const rootGroup = asObject(record.RootProductGroup)
  const subGroup = asObject(record.SubProductGroup)

  return {
    Deleted: record.Deleted === true,
    RootProductGroupId: readEntityId(record.RootProductGroupId) ?? readEntityId(rootGroup?.Id) ?? 0,
    RootProductGroupNetUid: readEntityNetUid(rootGroup?.NetUid),
    SubProductGroupId: readEntityId(record.SubProductGroupId) ?? readEntityId(subGroup?.Id) ?? 0,
    SubProductGroupNetUid: readEntityNetUid(subGroup?.NetUid),
  }
}

function extractCreateDraft(value: unknown): PendingProductGroupCreateDraft | undefined {
  const record = asObject(value)

  if (!record) {
    return undefined
  }

  const rootRelations = Array.isArray(record.RootProductGroups) ? record.RootProductGroups : []
  const activeRoot = rootRelations.find((item) => {
    const rel = asObject(item)
    return rel && rel.Deleted !== true && Boolean(asObject(rel.RootProductGroup)?.NetUid)
  })
  const rootNetUid = asObject(asObject(activeRoot)?.RootProductGroup)?.NetUid

  return {
    Description: typeof record.Description === 'string' ? record.Description : '',
    FullName: typeof record.FullName === 'string' ? record.FullName : '',
    IsActive: record.IsActive !== false,
    Name: typeof record.Name === 'string' ? record.Name : '',
    RootNetUid: typeof rootNetUid === 'string' && rootNetUid.trim() ? rootNetUid.trim() : null,
  }
}

function isPendingDraft(value: unknown): value is PendingProductGroupCreateDraft {
  const record = asObject(value)

  return Boolean(
    record &&
      typeof record.Name === 'string' &&
      typeof record.FullName === 'string' &&
      typeof record.Description === 'string' &&
      typeof record.IsActive === 'boolean' &&
      (record.RootNetUid === null || typeof record.RootNetUid === 'string'),
  )
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function readEntityId(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function readEntityNetUid(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}
