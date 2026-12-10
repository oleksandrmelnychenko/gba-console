import type { ReactNode } from 'react'
import type {
  BankItem,
  Currency,
  Organization,
  PaymentAccount,
  PaymentCurrencyRegister,
  PaymentRegisterCurrencyExchange,
  PaymentRegisterTransfer,
  PaymentRegisterType,
  TransferOperationType,
} from '../types'

export type LocationState = {
  returnPath?: string
}

export type CurrencyDraft = {
  amount: string
  currency: Currency
  original?: PaymentCurrencyRegister
  selected: boolean
}

export type PaymentAccountFormState = {
  accountNumber: string
  bankName: string
  city: string
  fromDate: string
  isActive: boolean
  isForRetail: boolean
  name: string
  organizationNetId: string
  sortCode: string
  swiftCode: string
  type: PaymentRegisterType
  iban: string
}

export type PaymentAccountPageState = {
  account: PaymentAccount
  banks: BankItem[]
  currencyDrafts: CurrencyDraft[]
  error: string | null
  form: PaymentAccountFormState
  hiddenCurrencyRegisters: PaymentCurrencyRegister[]
  isLoading: boolean
  organizations: Organization[]
}

export type PaymentAccountPageStateAction =
  | Partial<PaymentAccountPageState>
  | ((state: PaymentAccountPageState) => PaymentAccountPageState)

export type PaymentAccountFormHeaderState = {
  canSave: boolean
  isEditing: boolean
  isEditMode: boolean
  isLoading: boolean
  isSaving: boolean
}

export type PaymentAccountFormCardState = {
  account: PaymentAccount
  bankOptions: Array<{ label: string; value: string }>
  banks: BankItem[]
  canSave: boolean
  currencyDrafts: CurrencyDraft[]
  error: string | null
  form: PaymentAccountFormState
  isEditMode: boolean
  isFormDisabled: boolean
  isLoading: boolean
  isSaving: boolean
  organizationOptions: Array<{ label: string; value: string }>
}

export type PaymentAccountActivityTab = 'balances' | 'transfers' | 'exchanges' | 'currency'

export type PaymentAccountActivityState = {
  currencyActivity: PaymentCurrencyRegister | null
  error: string | null
  exchanges: PaymentRegisterCurrencyExchange[]
  isLoading: boolean
  transfers: PaymentRegisterTransfer[]
}

export type ActivityColumn<T> = {
  align?: 'left' | 'right'
  cell: (item: T) => ReactNode
  enableSorting?: boolean
  fill?: boolean
  header: string
  key: string
  maxWidth?: number
  minWidth?: number
  rowActions?: boolean
  width?: number
}

export type PaymentAccountTransferDraft = {
  amount: string
  comment: string
  fromDate: string
  fromPaymentCurrencyRegisterNetId: string
  movementNetId: string
  time: string
  toPaymentCurrencyRegisterNetId: string
  typeOfOperation: TransferOperationType
}

export type PaymentAccountExchangeDraft = {
  amount: string
  comment: string
  currencyTraderNetId: string
  exchangeRate: string
  fromDate: string
  fromPaymentCurrencyRegisterNetId: string
  incomeNumber: string
  movementNetId: string
  time: string
  toPaymentCurrencyRegisterNetId: string
}

export type PaymentAccountActivityStateAction =
  | { type: 'failed'; error: string }
  | { type: 'loading' }
  | { type: 'reset' }
  | {
      type: 'succeeded'
      currencyActivity?: PaymentCurrencyRegister | null
      error?: string | null
      exchanges?: PaymentRegisterCurrencyExchange[]
      transfers?: PaymentRegisterTransfer[]
    }

export const ACCOUNTS_PATH = '/accounting/payment-accounts'
export const SKIPPED_CURRENCY_CODE = ['P', 'L', 'N'].join('')
export const ACTIVITY_RANGE_DAYS = -7
export const DEFAULT_TRANSFER_MOVEMENT_NAME = 'Внутрішня перекидка'
export const DEFAULT_EXCHANGE_MOVEMENT_NAME = 'Конвертація валюти'
export const PAYMENT_COMMENT_MAX_LENGTH = 450
export const SQL_MONEY_MAX_VALUE = 922_337_203_685_477
export const EMPTY_ACTIVITY_STATE: PaymentAccountActivityState = {
  currencyActivity: null,
  error: null,
  exchanges: [],
  isLoading: false,
  transfers: [],
}

export function pageStateReducer(
  state: PaymentAccountPageState,
  action: PaymentAccountPageStateAction,
): PaymentAccountPageState {
  if (typeof action === 'function') {
    return action(state)
  }

  return {
    ...state,
    ...action,
  }
}

export function activityStateReducer(
  state: PaymentAccountActivityState,
  action: PaymentAccountActivityStateAction,
): PaymentAccountActivityState {
  switch (action.type) {
    case 'failed':
      return {
        ...state,
        error: action.error,
        isLoading: false,
      }
    case 'loading':
      return {
        ...state,
        error: null,
        isLoading: true,
      }
    case 'reset':
      return EMPTY_ACTIVITY_STATE
    case 'succeeded':
      return {
        currencyActivity: 'currencyActivity' in action ? action.currencyActivity || null : state.currencyActivity,
        error: action.error || null,
        exchanges: action.exchanges || state.exchanges,
        isLoading: false,
        transfers: action.transfers || state.transfers,
      }
    default:
      return state
  }
}
