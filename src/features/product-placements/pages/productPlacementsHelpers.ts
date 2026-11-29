import { formatLocalDate } from '../../../shared/date/dateTime'
import { translate } from '../../../shared/i18n/translate'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import type {
  ProductPlacementParseConfiguration,
  ProductPlacementRow,
  ProductPlacementStorageLocation,
} from '../types'

export const SEARCH_DEBOUNCE_MS = 200

export const PLACEMENTS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['created', 'vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

export const RETURNED_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['vendorCode', 'productName'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})
const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export type PlacementsListState = {
  isLoading: boolean
  placements: ProductPlacementRow[]
  total?: number
}

export type PlacementImportForm = ProductPlacementParseConfiguration & {
  file: File | null
  storageId: string
}

export function buildStorageOptions(
  storages: ProductPlacementStorageLocation[],
): { label: string; value: string }[] {
  return storages.reduce<Array<{ label: string; value: string }>>((options, storage) => {
    if (typeof storage.Id === 'number' && Number.isFinite(storage.Id)) {
      options.push({
        label: storage.Name || translate('Без назви'),
        value: String(storage.Id),
      })
    }

    return options
  }, [])
}

export function parseStorageIds(storageIds: string[]): number[] {
  const parsedStorageIds: number[] = []

  for (const storageId of storageIds) {
    const parsedStorageId = Number(storageId)

    if (Number.isFinite(parsedStorageId)) {
      parsedStorageIds.push(parsedStorageId)
    }
  }

  return parsedStorageIds
}

export function getStorageIds(storages: ProductPlacementStorageLocation[]): string[] {
  const storageIds: string[] = []

  for (const storage of storages) {
    if (typeof storage.Id === 'number' && Number.isFinite(storage.Id)) {
      storageIds.push(String(storage.Id))
    }
  }

  return storageIds
}

export function getVendorCode(row: ProductPlacementRow): string | undefined {
  return row.VendorCode || row.Product?.VendorCode
}

export function getProductName(row: ProductPlacementRow): string | undefined {
  return row.Product?.NameUA || row.Product?.Name
}

export function getResponsibleName(row: ProductPlacementRow): string | undefined {
  return row.Responsible?.FullName || row.Responsible?.Name || row.Responsible?.LastName
}

export function getDefaultDateTo(): string {
  return formatLocalDate(new Date())
}

export function toEndOfDayIso(dateValue: string): string {
  return new Date(`${dateValue}T23:59:59.999`).toISOString()
}

export function getFilterError(dateTo: string, selectedStorageIds: string[]): string | null {
  if (!dateTo) {
    return translate('Вкажіть дату завершення')
  }

  if (selectedStorageIds.length === 0) {
    return translate('Оберіть принаймні один склад')
  }

  return null
}

export function formatDateTime(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

export function formatAmount(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ''
  }

  return amountFormatter.format(value)
}

export function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value || ''
}

export function toInteger(value: number | string, fallback: number): number {
  const parsedValue = typeof value === 'number' ? value : Number(value)

  return Number.isFinite(parsedValue) ? Math.max(1, Math.trunc(parsedValue)) : fallback
}

export function getReturnedRowIndex(row: ProductPlacementRow): number {
  return row.__returnedIndex ?? 0
}
