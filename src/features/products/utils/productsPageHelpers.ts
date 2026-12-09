import { notifications } from '@mantine/notifications'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { translate } from '../../../shared/i18n/translate'
import type {
  Product,
  ProductOriginalNumber,
  ProductSearchMode,
  ProductSiblingCard,
  ProductSortMode,
} from '../types'

export const PAGE_SIZE = 20
export const VIRTUAL_PAGE_SIZE = 10
// The server-driven menu links the «Весь асортимент» tab to /products?netId=assortment.
// "assortment" is a tab sentinel, NOT a product NetUid, so it must not be treated as a
// product deep-link (which would fail with «Товар не знайдено»).
export const ROUTE_ASSORTMENT_SENTINEL = 'assortment'
export const SEARCH_DEBOUNCE_MS = 250
export const DETAIL_LOAD_DEBOUNCE_MS = 250
export const DEFAULT_SEARCH_MODE: ProductSearchMode = '5'
export const DEFAULT_SORT_MODE: ProductSortMode = '2'
export const noProductSiblingCards: ProductSiblingCard[] = []

export const SEARCH_MODE_OPTION_VALUES: ProductSearchMode[] = ['0', '1', '2', '3', '4', '5']
export const SORT_MODE_OPTION_VALUES: ProductSortMode[] = ['0', '1', '2']
export const SEARCH_MODE_LABELS: Record<ProductSearchMode, string> = {
  '0': 'Код виробника',
  '1': 'Оригінальний / кросс номер',
  '2': 'Розмір',
  '3': 'Назва',
  '4': 'Опис',
  '5': 'Всі',
}
export const SORT_MODE_LABELS: Record<ProductSortMode, string> = {
  '0': 'Топові',
  '1': 'Код виробника',
  '2': 'Назва',
}
export const PRODUCT_UPLOAD_DOCUMENT_PERMISSION = PermissionKeys.ProductsAssortment.Document.Upload

export type CarouselMode = 'search' | 'selection'
export type ProductSiblingCardsState = {
  cards: ProductSiblingCard[]
  productNetId: string
}
export type ProductInlineTab = 'numbers' | 'analogues' | 'components' | 'links' | 'income' | 'outcome'

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()

  return target.isContentEditable || tagName === 'button' || tagName === 'input' || tagName === 'select' || tagName === 'textarea'
}

// Like isEditableKeyboardTarget but excludes buttons — used to let arrow keys move the caret/options
// inside real text fields and selects while still hijacking arrows everywhere else for product switching.
export function isTextLikeKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }

  const tagName = target.tagName.toLowerCase()

  return target.isContentEditable || tagName === 'input' || tagName === 'select' || tagName === 'textarea'
}

export function applyOriginalNumbersResponse(
  product: Product,
  nextNumbers: ProductOriginalNumber[],
  onProductChanged: (product: Product | null) => void,
) {
  if (nextNumbers.length === 0) {
    onProductChanged(null)
    return
  }

  onProductChanged({
    ...product,
    MainOriginalNumber: getMainOriginalNumberFromList(nextNumbers) || product.MainOriginalNumber,
    ProductOriginalNumbers: nextNumbers,
  })
}

function getMainOriginalNumberFromList(items: ProductOriginalNumber[]): string {
  const mainOriginalNumber = items.find((item) => item.IsMainOriginalNumber)?.OriginalNumber
    || items[0]?.OriginalNumber

  return mainOriginalNumber?.MainNumber?.trim() || mainOriginalNumber?.Number?.trim() || ''
}

export function getProductOriginalNumberIdentity(item: ProductOriginalNumber): string {
  return String(item.NetUid || item.OriginalNumber?.NetUid || item.OriginalNumber?.MainNumber || item.OriginalNumber?.Number || 'original-number')
}

export function getOriginalNumberText(item: ProductOriginalNumber): string {
  return item.OriginalNumber?.Number?.trim() || item.OriginalNumber?.MainNumber?.trim() || ''
}

export function getProductRowKey(product: Product): string {
  return getProductIdentity(product)
}

export function getProductIdentity(product: Product): string {
  return String(product.NetUid || product.Id || product.VendorCode || product.Name || 'product')
}

export function getNextSearchedProducts(product: Product): Product[] {
  const nextProducts = (product as Product & { NextSearchedProducts?: Product[] }).NextSearchedProducts

  return Array.isArray(nextProducts) ? nextProducts : []
}

export function copyToClipboard(value: string) {
  if (!value || !navigator.clipboard) {
    notifications.show({ color: 'red', message: translate('Не вдалося скопіювати') })

    return
  }

  void navigator.clipboard.writeText(value).then(
    () => notifications.show({ color: 'green', message: `${value} — ${translate('скопійовано')}` }),
    () => notifications.show({ color: 'red', message: translate('Не вдалося скопіювати') }),
  )
}

export function getSiblingCountKey(productNetId?: string | null): string {
  return productNetId?.trim().toLowerCase() || ''
}
