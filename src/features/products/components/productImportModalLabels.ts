import type { ProductFileUploadColumnForm } from '../productFileUpload'
import type { ProductPlacementStorage } from '../types'

export type ProductUploadDocumentForm = {
  article: string
  file: File | null
  from: number
  isCleanBeforeLoading: boolean
  quantity: number
  to: number
  vendorCode: string
}

export type ProductPlacementStorageCorrectionState = {
  rows: ProductPlacementStorage[]
  storageId: string | null
}

export type ProductPlacementStorageCorrectionStateUpdater = (
  value:
    | ProductPlacementStorageCorrectionState
    | ((state: ProductPlacementStorageCorrectionState) => ProductPlacementStorageCorrectionState),
) => void

export const productUploadDocumentLabels = {
  analogues: {
    articleLabel: 'Артикул аналога',
    button: 'Завантажити аналоги',
    title: 'Завантаження аналогів',
  },
  components: {
    articleLabel: 'Артикул комплектуючої',
    button: 'Завантажити комплектуючі',
    title: 'Завантаження комплектуючих',
  },
  originalNumbers: {
    articleLabel: 'Оригінальний номер',
    button: 'Завантажити номери',
    title: 'Завантаження оригінальних номерів',
  },
} as const

export const productFileUploadModeOptions: Array<{ label: string; value: string }> = [
  { label: 'Додати', value: '0' },
  { label: 'Оновити', value: '1' },
  { label: 'Видалити', value: '2' },
]

export const productFileUploadFieldLabels: Array<{
  field: keyof ProductFileUploadColumnForm
  label: string
  required?: boolean
}> = [
  { field: 'startRow', label: 'З', required: true },
  { field: 'endRow', label: 'По', required: true },
  { field: 'vendorCode', label: 'Код виробника', required: true },
  { field: 'newVendorCode', label: 'Новий код виробника' },
  { field: 'nameRU', label: 'Назва RU' },
  { field: 'nameUA', label: 'Назва UA' },
  { field: 'descriptionRU', label: 'Опис RU' },
  { field: 'descriptionUA', label: 'Опис UA' },
  { field: 'productGroup', label: 'Група товару' },
  { field: 'measureUnit', label: 'Одиниця' },
  { field: 'weight', label: 'Вага' },
  { field: 'mainOriginalNumber', label: 'Оригінальний номер' },
  { field: 'top', label: 'Top' },
  { field: 'orderStandard', label: 'Норма пакування' },
  { field: 'packingStandard', label: 'Пакування' },
  { field: 'size', label: 'Розмір' },
  { field: 'volume', label: 'Обʼєм' },
  { field: 'ucgfea', label: 'УКТЗЕД' },
  { field: 'isForWeb', label: 'Сайт' },
  { field: 'isForSale', label: 'Продаж' },
]
