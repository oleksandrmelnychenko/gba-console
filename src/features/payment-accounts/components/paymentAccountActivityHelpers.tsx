import { Box, Button, Tooltip } from '@mantine/core'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { TableChip } from '../../../shared/ui/TableChip'
import { CanceledBadge } from './PaymentAccountSharedCells'
import { exchangeCurrencyCode, exchangeDisplayAmount } from '../exchangePresentation'
import { getTransferCancelUnavailableReason } from '../transferCancelPolicy'
import type {
  BankItem,
  Currency,
  CurrencyTrader,
  NamedEntity,
  Organization,
  PaymentAccount,
  PaymentAccountIncomeOrder,
  PaymentAccountOutcomeOrder,
  PaymentAccountPayload,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegisterCurrencyExchange,
  PaymentRegisterTransfer,
} from '../types'
import { PaymentRegisterTransferType, PaymentRegisterType, TransferOperationType } from '../types'
import {
  type ActivityColumn,
  type CurrencyDraft,
  DEFAULT_EXCHANGE_MOVEMENT_NAME,
  DEFAULT_TRANSFER_MOVEMENT_NAME,
  PAYMENT_COMMENT_MAX_LENGTH,
  type PaymentAccountExchangeDraft,
  type PaymentAccountFormState,
  type PaymentAccountPageState,
  type PaymentAccountTransferDraft,
  SKIPPED_CURRENCY_CODE,
  SQL_MONEY_MAX_VALUE,
} from './paymentAccountFormTypes'

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})
const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function getActivityColumnWidth(key: string): number {
  switch (key) {
    case 'fromDate':
      return 130
    case 'number':
    case 'incomeNumber':
      return 115
    case 'status':
    case 'rate':
      return 96
    case 'currency':
      return 84
    case 'amount':
      return 116
    case 'actions':
      return 104
    case 'comment':
      return 170
    case 'from':
    case 'to':
    case 'organization':
    case 'movement':
    case 'user':
    case 'payer':
    case 'payee':
      return 155
    default:
      return 138
  }
}

export function getActivityColumnMinWidth(key: string): number {
  switch (key) {
    case 'status':
    case 'currency':
    case 'rate':
      return 88
    case 'actions':
    case 'selected':
      return 104
    case 'amount':
      return 108
    default:
      return Math.min(getActivityColumnWidth(key), 130)
  }
}

export function getTransferColumns(
  account: PaymentAccount | null,
  t: (value: string) => string,
  onCancel?: (transfer: PaymentRegisterTransfer) => void,
): ActivityColumn<PaymentRegisterTransfer>[] {
  const columns: ActivityColumn<PaymentRegisterTransfer>[] = [
    { key: 'fromDate', header: t('Дата'), cell: (transfer) => formatDateTime(transfer.FromDate) },
    { key: 'number', header: t('Номер'), cell: (transfer) => displayValue(transfer.Number) },
    { key: 'status', header: t('Статус'), cell: (transfer) => <CanceledBadge canceled={Boolean(transfer.IsCanceled)} /> },
    { key: 'operation', header: t('Операція'), cell: (transfer) => getPaymentRegisterTransferTypeLabel(transfer.Type, t) },
    { key: 'from', header: t('З рахунку'), cell: (transfer) => displayValue(transfer.FromPaymentCurrencyRegister?.PaymentRegister?.Name) },
    { key: 'to', header: t('На рахунок'), cell: (transfer) => displayValue(transfer.ToPaymentCurrencyRegister?.PaymentRegister?.Name) },
    { key: 'type', header: t('Тип операції'), cell: (transfer) => getTransferOperationLabel(transfer, account, t) },
    { key: 'amount', header: t('Сума'), align: 'right', cell: (transfer) => formatMoney(transfer.Amount) },
    { key: 'currency', header: t('Валюта'), cell: (transfer) => renderCurrencyValue(transfer.FromPaymentCurrencyRegister?.Currency?.Code) },
    { key: 'movement', header: t('Стаття руху'), cell: (transfer) => displayValue(getPaymentMovementName(transfer.PaymentMovementOperation)) },
    { key: 'user', header: t('Відповідальний'), cell: (transfer) => displayValue(getPersonName(transfer.User)) },
    { key: 'comment', header: t('Коментар'), cell: (transfer) => displayValue(transfer.Comment) },
  ]

  if (onCancel) {
    columns.push({
      key: 'actions',
      header: '',
      align: 'right',
      rowActions: true,
      width: 116,
      minWidth: 116,
      cell: (transfer) => {
        const cancelUnavailableReason = getEntityValue(transfer)
          ? getTransferCancelUnavailableReason(transfer, t)
          : t('Документ недоступний для скасування')

        return (
          <Tooltip disabled={!cancelUnavailableReason} label={cancelUnavailableReason || ''}>
            <Box component="span">
              <Button
                color="red"
                disabled={Boolean(cancelUnavailableReason)}
                leftSection={<X size={14} />}
                size="xs"
                type="button"
                variant="light"
                onClick={() => onCancel(transfer)}
              >
                {t('Скасувати')}
              </Button>
            </Box>
          </Tooltip>
        )
      },
    })
  }

  return columns
}

export function getExchangeColumns(
  t: (value: string) => string,
  onCancel?: (exchange: PaymentRegisterCurrencyExchange) => void,
): ActivityColumn<PaymentRegisterCurrencyExchange>[] {
  const columns: ActivityColumn<PaymentRegisterCurrencyExchange>[] = [
    { key: 'fromDate', header: t('Дата'), cell: (exchange) => formatDateTime(exchange.FromDate) },
    { key: 'number', header: t('Номер'), cell: (exchange) => displayValue(exchange.Number) },
    { key: 'incomeNumber', header: t('Вхідний номер'), cell: (exchange) => displayValue(exchange.IncomeNumber) },
    { key: 'status', header: t('Статус'), cell: (exchange) => <CanceledBadge canceled={Boolean(exchange.IsCanceled)} /> },
    { key: 'operation', header: t('Операція'), cell: (exchange) => getPaymentRegisterTransferTypeLabel(exchange.Type, t) },
    { key: 'from', header: t('З рахунку'), cell: (exchange) => displayValue(exchange.FromPaymentCurrencyRegister?.PaymentRegister?.Name) },
    { key: 'to', header: t('На рахунок'), cell: (exchange) => displayValue(exchange.ToPaymentCurrencyRegister?.PaymentRegister?.Name) },
    { key: 'amount', header: t('Сума'), align: 'right', cell: (exchange) => formatMoney(exchangeDisplayAmount(exchange)) },
    { key: 'currency', header: t('Валюта'), cell: (exchange) => renderCurrencyValue(exchangeCurrencyCode(exchange)) },
    { key: 'rate', header: t('Курс'), align: 'right', cell: (exchange) => displayValue(exchange.ExchangeRate) },
    { key: 'user', header: t('Відповідальний'), cell: (exchange) => displayValue(getPersonName(exchange.User)) },
    { key: 'comment', header: t('Коментар'), cell: (exchange) => displayValue(exchange.Comment) },
  ]

  if (onCancel) {
    columns.push({
      key: 'actions',
      header: '',
      align: 'right',
      rowActions: true,
      width: 116,
      minWidth: 116,
      cell: (exchange) => {
        const cancelUnavailableReason = getEntityValue(exchange)
          ? getTransferCancelUnavailableReason(exchange, t)
          : t('Документ недоступний для скасування')

        return (
          <Tooltip disabled={!cancelUnavailableReason} label={cancelUnavailableReason || ''}>
            <Box component="span">
              <Button
                color="red"
                disabled={Boolean(cancelUnavailableReason)}
                leftSection={<X size={14} />}
                size="xs"
                type="button"
                variant="light"
                onClick={() => onCancel(exchange)}
              >
                {t('Скасувати')}
              </Button>
            </Box>
          </Tooltip>
        )
      },
    })
  }

  return columns
}

export function getIncomeColumns(t: (value: string) => string): ActivityColumn<PaymentAccountIncomeOrder>[] {
  return [
    { key: 'fromDate', header: t('Дата'), cell: (income) => formatDateTime(income.FromDate) },
    { key: 'number', header: t('Номер'), cell: (income) => displayValue(income.Number) },
    { key: 'status', header: t('Статус'), cell: (income) => <CanceledBadge canceled={Boolean(income.IsCanceled)} /> },
    { key: 'payer', header: t('Платник'), cell: (income) => displayValue(getIncomePayerName(income)) },
    { key: 'amount', header: t('Сума'), align: 'right', cell: (income) => formatMoney(income.Amount) },
    { key: 'currency', header: t('Валюта'), cell: (income) => renderCurrencyValue(income.Currency?.Code) },
    { key: 'movement', header: t('Стаття руху'), cell: (income) => displayValue(getPaymentMovementName(income.PaymentMovementOperation)) },
    { key: 'organization', header: t('Організація'), cell: (income) => <TableChip tone="product" value={getOrganizationDisplayName(income.Organization)} /> },
    { key: 'user', header: t('Відповідальний'), cell: (income) => displayValue(getPersonName(income.User)) },
    { key: 'comment', header: t('Коментар'), cell: (income) => displayValue(income.Comment) },
  ]
}

export function getOutcomeColumns(t: (value: string) => string): ActivityColumn<PaymentAccountOutcomeOrder>[] {
  return [
    { key: 'fromDate', header: t('Дата'), cell: (outcome) => formatDateTime(outcome.FromDate) },
    { key: 'number', header: t('Номер'), cell: (outcome) => displayValue(outcome.Number) },
    { key: 'status', header: t('Статус'), cell: (outcome) => <CanceledBadge canceled={Boolean(outcome.IsCanceled)} /> },
    { key: 'payee', header: t('Одержувач'), cell: (outcome) => displayValue(getOutcomePayeeName(outcome)) },
    { key: 'amount', header: t('Сума'), align: 'right', cell: (outcome) => formatMoney(outcome.Amount) },
    { key: 'currency', header: t('Валюта'), cell: (outcome) => renderCurrencyValue(outcome.PaymentCurrencyRegister?.Currency?.Code) },
    { key: 'movement', header: t('Стаття руху'), cell: (outcome) => displayValue(getPaymentMovementName(outcome.PaymentMovementOperation)) },
    { key: 'organization', header: t('Організація'), cell: (outcome) => <TableChip tone="product" value={getOrganizationDisplayName(outcome.Organization)} /> },
    { key: 'user', header: t('Відповідальний'), cell: (outcome) => displayValue(getPersonName(outcome.User)) },
    { key: 'comment', header: t('Коментар'), cell: (outcome) => displayValue(outcome.Comment) },
  ]
}

export function getCurrencyRegisterOptions(registers: PaymentCurrencyRegister[]): Array<{ label: string; value: string }> {
  return registers.filter((register) => !hasSkippedCurrencyCode(register)).reduce<Array<{ label: string; value: string }>>((options, register) => {
    const value = getEntityValue(register)

    if (value) {
      options.push({
        label: getCurrencyLabel(register),
        value,
      })
    }

    return options
  }, [])
}

export function getVisibleCurrencyRegisters(account: PaymentAccount): PaymentCurrencyRegister[] {
  return (account.PaymentCurrencyRegisters || [])
    .filter((register) => !hasSkippedCurrencyCode(register) && Boolean(getEntityValue(register)))
}

export function createTransferDraft(
  account: PaymentAccount,
  movements: PaymentMovement[] = [],
): PaymentAccountTransferDraft {
  const now = new Date()
  const selectedFromRegister = getVisibleCurrencyRegisters(account)[0] || null
  const selectedMovement = findDefaultPaymentMovement(movements, DEFAULT_TRANSFER_MOVEMENT_NAME)

  return {
    amount: '',
    comment: '',
    fromDate: formatLocalDate(now),
    fromPaymentCurrencyRegisterNetId: getEntityValue(selectedFromRegister),
    movementNetId: getEntityValue(selectedMovement),
    time: toTimeInputValue(now),
    toPaymentCurrencyRegisterNetId: '',
    typeOfOperation: TransferOperationType.FundsTransfer,
  }
}

export function createExchangeDraft(
  account: PaymentAccount,
  movements: PaymentMovement[] = [],
): PaymentAccountExchangeDraft {
  const now = new Date()
  const selectedFromRegister = getVisibleCurrencyRegisters(account)[0] || null
  const selectedToRegister = selectedFromRegister
    ? getExchangeDestinationRegisters([account], selectedFromRegister)[0] || null
    : null
  const selectedMovement = findDefaultPaymentMovement(movements, DEFAULT_EXCHANGE_MOVEMENT_NAME)

  return {
    amount: '',
    comment: '',
    currencyTraderNetId: '',
    exchangeRate: '',
    fromDate: formatLocalDate(now),
    fromPaymentCurrencyRegisterNetId: getEntityValue(selectedFromRegister),
    incomeNumber: '',
    movementNetId: getEntityValue(selectedMovement),
    time: toTimeInputValue(now),
    toPaymentCurrencyRegisterNetId: getEntityValue(selectedToRegister),
  }
}

export function getTransferDestinationRegisters(
  paymentAccounts: PaymentAccount[],
  account: PaymentAccount,
  selectedFromRegister: PaymentCurrencyRegister | null,
): PaymentCurrencyRegister[] {
  if (!selectedFromRegister?.Currency) {
    return []
  }

  const sourceAccountValue = getEntityValue(account)
  const sourceRegisterValue = getEntityValue(selectedFromRegister)
  const sourceOrganizationId = getAccountOrganizationId(account)

  return dedupeCurrencyRegisters(
    paymentAccounts.reduce<PaymentCurrencyRegister[]>((registers, paymentAccount) => {
      if (getEntityValue(paymentAccount) === sourceAccountValue || !canReceiveTransfer(paymentAccount, sourceOrganizationId)) {
        return registers
      }

      getVisibleCurrencyRegisters(paymentAccount).forEach((register) => {
        if (getEntityValue(register) !== sourceRegisterValue && isSameCurrency(register.Currency, selectedFromRegister.Currency)) {
          registers.push({
            ...register,
            PaymentRegister: register.PaymentRegister || paymentAccount,
          })
        }
      })

      return registers
    }, []),
  )
}

function getAccountOrganizationId(account: PaymentAccount): number | null {
  return account.OrganizationId || account.Organization?.Id || null
}

function isWritablePaymentAccount(account: PaymentAccount): boolean {
  switch (account.Type) {
    case PaymentRegisterType.Bank:
      return account.IsActive === true
    case PaymentRegisterType.Card:
      return account.IsSelected === true
    default:
      return true
  }
}

function canReceiveTransfer(account: PaymentAccount, sourceOrganizationId: number | null): boolean {
  if (!isWritablePaymentAccount(account)) {
    return false
  }

  return sourceOrganizationId === null || getAccountOrganizationId(account) === sourceOrganizationId
}

export function getExchangeDestinationRegisters(
  paymentAccounts: PaymentAccount[],
  selectedFromRegister: PaymentCurrencyRegister | null,
): PaymentCurrencyRegister[] {
  if (!selectedFromRegister?.Currency) {
    return []
  }

  const sourceRegisterValue = getEntityValue(selectedFromRegister)

  return dedupeCurrencyRegisters(
    paymentAccounts.reduce<PaymentCurrencyRegister[]>((registers, paymentAccount) => {
      getVisibleCurrencyRegisters(paymentAccount).forEach((register) => {
        if (getEntityValue(register) !== sourceRegisterValue && !isSameCurrency(register.Currency, selectedFromRegister.Currency)) {
          registers.push({
            ...register,
            PaymentRegister: register.PaymentRegister || paymentAccount,
          })
        }
      })

      return registers
    }, []),
  )
}

function dedupeCurrencyRegisters(registers: PaymentCurrencyRegister[]): PaymentCurrencyRegister[] {
  const seen = new Set<string>()

  return registers.filter((register) => {
    const value = getEntityValue(register)

    if (!value || seen.has(value)) {
      return false
    }

    seen.add(value)
    return true
  })
}

export function findCurrencyRegister(registers: PaymentCurrencyRegister[], value: string): PaymentCurrencyRegister | null {
  return findEntity(registers, value)
}

export function findCurrencyTrader(traders: CurrencyTrader[], value: string): CurrencyTrader | null {
  return findEntity(traders, value)
}

export function findEntity<T extends { Id?: number; NetUid?: string }>(items: T[], value: string): T | null {
  if (!value) {
    return null
  }

  return items.find((item) => getEntityValue(item) === value) || null
}

function findDefaultPaymentMovement(movements: PaymentMovement[], defaultName: string): PaymentMovement | null {
  return movements.find((movement) => getPaymentMovementLabel(movement) === defaultName) || null
}

export function toCurrencyRegisterSelectOptions(registers: PaymentCurrencyRegister[]): Array<{ label: string; value: string }> {
  return registers.reduce<Array<{ label: string; value: string }>>((options, register) => {
    const value = getEntityValue(register)

    if (value) {
      const accountName = register.PaymentRegister?.Name
      const amount = typeof register.Amount === 'number' ? ` · ${formatMoney(register.Amount)}` : ''

      options.push({
        label: [getCurrencyLabel(register), accountName].filter(Boolean).join(' · ') + amount,
        value,
      })
    }

    return options
  }, [])
}

export function toCurrencyTraderSelectOptions(
  traders: CurrencyTrader[],
  currencyCode: string,
): Array<{ label: string; value: string }> {
  return traders.reduce<Array<{ label: string; value: string }>>((options, trader) => {
    const value = getEntityValue(trader)
    const rate = getTraderExchangeRate(trader, currencyCode)

    if (value && rate?.ExchangeRate) {
      options.push({
        label: `${getCurrencyTraderName(trader)} · ${rate.CurrencyName || currencyCode} ${formatMoney(rate.ExchangeRate)}`,
        value,
      })
    }

    return options
  }, [])
}

export function getTraderExchangeRate(
  trader: CurrencyTrader | null,
  currencyCode: string,
): NonNullable<CurrencyTrader['CurrencyTraderExchangeRates']>[number] | null {
  if (!trader || !currencyCode) {
    return null
  }

  return (trader.CurrencyTraderExchangeRates || []).find(
    (rate) => rate.CurrencyName?.toLowerCase() === currencyCode.toLowerCase() && typeof rate.ExchangeRate === 'number',
  ) || null
}

function getCurrencyTraderName(trader: CurrencyTrader): string {
  return [trader.FirstName, trader.LastName, trader.MiddleName].filter(Boolean).join(' ') || getEntityValue(trader) || '—'
}

export function getExchangeRateCurrencyCode(
  selectedFromRegister: PaymentCurrencyRegister | null,
  selectedToRegister: PaymentCurrencyRegister | null,
): string {
  const fromCode = selectedFromRegister?.Currency?.Code || ''
  const toCode = selectedToRegister?.Currency?.Code || ''

  return toCode.toLowerCase() === 'uah' ? fromCode : toCode
}

export function toPaymentMovementOptions(movements: PaymentMovement[]): Array<{ label: string; value: string }> {
  return movements.reduce<Array<{ label: string; value: string }>>((options, movement) => {
    const value = getEntityValue(movement)

    if (value) {
      options.push({
        label: getPaymentMovementLabel(movement) || value,
        value,
      })
    }

    return options
  }, [])
}

export function validateTransferDraft(
  draft: PaymentAccountTransferDraft,
  selectedFromRegister: PaymentCurrencyRegister | null,
  selectedToRegister: PaymentCurrencyRegister | null,
  selectedMovement: PaymentMovement | null,
  amount: number,
  t: (value: string) => string,
): string | null {
  if (!selectedFromRegister) {
    return t('Оберіть валюту для списання')
  }

  if (!selectedToRegister) {
    return t('Оберіть рахунок для зарахування')
  }

  if (getEntityValue(selectedFromRegister) === getEntityValue(selectedToRegister)) {
    return t('Оберіть інший рахунок')
  }

  if (!amount || amount <= 0) {
    return t('Вкажіть суму')
  }

  if (amount > SQL_MONEY_MAX_VALUE) {
    return t('Сума перевищує допустиме значення')
  }

  if (typeof selectedFromRegister.Amount === 'number' && amount > selectedFromRegister.Amount) {
    return t('Сума більша за залишок')
  }

  if (draft.comment.length > PAYMENT_COMMENT_MAX_LENGTH) {
    return t('Коментар має бути до 450 символів')
  }

  if (!selectedMovement) {
    return t('Оберіть статтю руху')
  }

  if (!draft.fromDate || !draft.time) {
    return t('Вкажіть дату і час')
  }

  return null
}

export function validateExchangeDraft(
  draft: PaymentAccountExchangeDraft,
  selectedFromRegister: PaymentCurrencyRegister | null,
  selectedToRegister: PaymentCurrencyRegister | null,
  selectedMovement: PaymentMovement | null,
  amount: number,
  exchangeRate: number,
  t: (value: string) => string,
): string | null {
  if (!selectedFromRegister) {
    return t('Оберіть валюту для списання')
  }

  if (!selectedToRegister) {
    return t('Оберіть валюту зарахування')
  }

  if (getEntityValue(selectedFromRegister) === getEntityValue(selectedToRegister) || isSameCurrency(selectedFromRegister.Currency, selectedToRegister.Currency)) {
    return t('Оберіть іншу валюту')
  }

  if (!amount || amount <= 0) {
    return t('Вкажіть суму')
  }

  if (amount > SQL_MONEY_MAX_VALUE || exchangeRate > SQL_MONEY_MAX_VALUE) {
    return t('Сума або курс перевищує допустиме значення')
  }

  if (typeof selectedFromRegister.Amount === 'number' && amount > selectedFromRegister.Amount) {
    return t('Сума більша за залишок')
  }

  if (!exchangeRate || exchangeRate <= 0) {
    return t('Вкажіть курс')
  }

  if (draft.comment.length > PAYMENT_COMMENT_MAX_LENGTH) {
    return t('Коментар має бути до 450 символів')
  }

  if (!selectedMovement) {
    return t('Оберіть статтю руху')
  }

  if (!draft.fromDate || !draft.time) {
    return t('Вкажіть дату і час')
  }

  return null
}

export function toLocalIsoDateTime(date: string, time: string): string {
  return `${date}T${time || '00:00'}:00`
}

function toTimeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function isSameCurrency(left?: Currency | null, right?: Currency | null): boolean {
  const leftValue = getEntityValue(left) || left?.Code || left?.Name
  const rightValue = getEntityValue(right) || right?.Code || right?.Name

  return Boolean(leftValue && rightValue && leftValue === rightValue)
}

function getPaymentMovementLabel(movement?: PaymentMovement | null): string | undefined {
  return movement?.OperationName || movement?.Name
}

export function getCurrencyLabel(register: PaymentCurrencyRegister): string {
  return register.Currency?.Code || register.Currency?.Name || getEntityValue(register) || '—'
}

function getPaymentRegisterTransferTypeLabel(type: PaymentRegisterTransferType | undefined, t: (value: string) => string): string {
  switch (type) {
    case PaymentRegisterTransferType.Income:
      return t('Прихід')
    case PaymentRegisterTransferType.Outcome:
      return t('Розхід')
    case PaymentRegisterTransferType.All:
      return t('Усі')
    default:
      return '—'
  }
}

function getTransferOperationLabel(
  transfer: PaymentRegisterTransfer,
  account: PaymentAccount | null,
  t: (value: string) => string,
): string {
  if (transfer.TypeOfOperation === TransferOperationType.FundsTransfer) {
    return t('Переказ коштів')
  }

  if (transfer.TypeOfOperation === TransferOperationType.PaymentRegisterTransfer) {
    return t('Переказ на інший рахунок')
  }

  if (transfer.TypeOfOperation === TransferOperationType.CashBankTransfer) {
    const fromRegisterNetId = transfer.FromPaymentCurrencyRegister?.PaymentRegister?.NetUid

    return account?.NetUid && fromRegisterNetId === account.NetUid ? t('Зняття готівки з банку') : t('Внесення готівки в банк')
  }

  return '—'
}

function getPaymentMovementName(operation?: PaymentAccountIncomeOrder['PaymentMovementOperation'] | null): string | undefined {
  return operation?.PaymentMovement?.OperationName || operation?.PaymentMovement?.Name
}

function getPersonName(person?: NamedEntity | null): string | undefined {
  return person?.FullName || [person?.FirstName, person?.LastName].filter(Boolean).join(' ') || person?.LastName || person?.Name
}

function getIncomePayerName(income: PaymentAccountIncomeOrder): string | undefined {
  return getPersonName(income.Client) || getPersonName(income.Colleague) || income.SupplyOrganization?.Name
}

function getOutcomePayeeName(outcome: PaymentAccountOutcomeOrder): string | undefined {
  return getPersonName(outcome.Colleague) || outcome.ConsumableProductOrganization?.Name || getPersonName(outcome.ClientAgreement?.Client)
}

export function openRegisterScopedPage(
  navigate: (path: string) => void,
  path: string,
  account: PaymentAccount,
) {
  if (!account.NetUid) {
    return
  }

  const params = new URLSearchParams({ registerNetId: account.NetUid })

  navigate(`${path}?${params.toString()}`)
}

export function createEmptyAccount(): PaymentAccount {
  return {
    PaymentCurrencyRegisters: [],
    Type: PaymentRegisterType.Cash,
  }
}

export function createEmptyForm(): PaymentAccountFormState {
  return {
    accountNumber: '',
    bankName: '',
    city: '',
    fromDate: '',
    iban: '',
    isActive: false,
    isForRetail: false,
    name: '',
    organizationNetId: '',
    sortCode: '',
    swiftCode: '',
    type: PaymentRegisterType.Cash,
  }
}

export function createInitialPageState(isLoading: boolean): PaymentAccountPageState {
  return {
    account: createEmptyAccount(),
    banks: [],
    currencyDrafts: [],
    error: null,
    form: createEmptyForm(),
    hiddenCurrencyRegisters: [],
    isLoading,
    organizations: [],
  }
}

export function toFormState(account: PaymentAccount, organization: Organization | null): PaymentAccountFormState {
  return {
    accountNumber: account.AccountNumber || '',
    bankName: account.BankName || '',
    city: account.City || '',
    fromDate: normalizeDateInput(account.FromDate),
    iban: account.IBAN || '',
    isActive: Boolean(account.IsActive),
    isForRetail: Boolean(account.IsForRetail),
    name: account.Name || '',
    organizationNetId: getEntityValue(organization) || '',
    sortCode: account.SortCode || '',
    swiftCode: account.SwiftCode || '',
    type: account.Type ?? PaymentRegisterType.Cash,
  }
}

export function toCurrencyDrafts(currencies: Currency[], registers: PaymentCurrencyRegister[]): CurrencyDraft[] {
  return currencies.reduce<CurrencyDraft[]>((drafts, currency) => {
    if (hasSkippedCurrencyCode({ Currency: currency })) {
      return drafts
    }

    const original = registers.find((register) => getEntityValue(register.Currency) === getEntityValue(currency))
    const hasOriginalIdentity = Boolean(original?.NetUid || original?.Id)
    const hasOriginalAmount = typeof original?.Amount === 'number' && Number.isFinite(original.Amount) && original.Amount !== 0
    const hasOriginalValue = hasOriginalIdentity || hasOriginalAmount || Boolean(original?.IsSelected)

    drafts.push({
      amount: typeof original?.Amount === 'number' && Number.isFinite(original.Amount) ? String(original.Amount) : '',
      currency,
      original,
      selected: hasOriginalValue,
    })

    return drafts
  }, [])
}

export function toPayload(
  account: PaymentAccount,
  form: PaymentAccountFormState,
  organization: Organization,
  currencyDrafts: CurrencyDraft[],
  hiddenCurrencyRegisters: PaymentCurrencyRegister[],
  isEditMode: boolean,
): PaymentAccountPayload {
  const payloadOrganization = isEditMode && account.Organization ? account.Organization : organization

  return {
    ...account,
    AccountNumber: form.accountNumber.trim(),
    BankName: form.bankName.trim(),
    City: form.city.trim(),
    FromDate: form.type === PaymentRegisterType.Card ? fromMonthInputValue(form.fromDate) : form.fromDate,
    IBAN: form.iban.trim(),
    IsActive: form.isActive,
    IsForRetail: form.isForRetail,
    Name: form.name.trim(),
    Organization: payloadOrganization,
    PaymentCurrencyRegisters: isEditMode
      ? account.PaymentCurrencyRegisters || []
      : [
          ...currencyDrafts.reduce<PaymentCurrencyRegister[]>((registers, draft) => {
            if (draft.selected) {
              registers.push({
                ...draft.original,
                Amount: parseAmount(draft.amount),
                Currency: draft.currency,
                IsSelected: true,
              })
            }

            return registers
          }, []),
          ...hiddenCurrencyRegisters,
        ],
    SortCode: form.sortCode.trim(),
    SwiftCode: form.swiftCode.trim(),
    Type: form.type,
  }
}

export function validateForm(
  form: PaymentAccountFormState,
  currencyDrafts: CurrencyDraft[],
  organization: Organization | null,
  canSave: boolean,
  isEditMode: boolean,
  t: (value: string) => string,
): string | null {
  if (!canSave) {
    return t('Немає прав для збереження рахунку')
  }

  if (!form.name.trim()) {
    return t('Вкажіть назву рахунку')
  }

  if (form.name.trim().length > 100) {
    return t('Назва рахунку має бути до 100 символів')
  }

  if (!organization) {
    return t('Оберіть організацію')
  }

  if (!isEditMode && !currencyDrafts.some((draft) => draft.selected)) {
    return t('Оберіть валюту')
  }

  if (!isEditMode && currencyDrafts.some((draft) => {
    const amount = parseAmount(draft.amount)
    return draft.selected && (amount < 0 || amount > SQL_MONEY_MAX_VALUE)
  })) {
    return t('Сума валюти має бути невідʼємною і в допустимих межах')
  }

  const fieldValidationError = getPaymentRegisterFieldValidationError(form, t)

  if (fieldValidationError) {
    return fieldValidationError
  }

  if (form.type === PaymentRegisterType.Card) {
    if (!form.bankName.trim() || !form.accountNumber.trim() || !form.fromDate.trim()) {
      return t('Заповніть банк, номер картки і термін дії')
    }
  }

  return null
}

function getPaymentRegisterFieldValidationError(form: PaymentAccountFormState, t: (value: string) => string): string | null {
  if (form.bankName.length > 100) {
    return t('Назва банку має бути до 100 символів')
  }

  if (form.sortCode.length > 20) {
    return t('BIC має бути до 20 символів')
  }

  if (form.swiftCode.length > 50) {
    return t('Swift має бути до 50 символів')
  }

  if (form.iban.length > 50) {
    return t('IBAN має бути до 50 символів')
  }

  if (form.city.length > 100) {
    return t('Місто має бути до 100 символів')
  }

  if (form.accountNumber.length > 50) {
    return t('Номер рахунку має бути до 50 символів')
  }

  return null
}

export function includeEntity<T extends { Id?: number; NetUid?: string }>(items: T[], entity?: T | null): T[] {
  const value = getEntityValue(entity)

  if (!entity || !value || items.some((item) => getEntityValue(item) === value)) {
    return items
  }

  return [entity, ...items]
}

export function toSelectOptions<T extends { Id?: number; NetUid?: string }>(items: T[], getLabel: (item: T) => string | undefined) {
  return items.reduce<Array<{ label: string; value: string }>>((options, item) => {
    const value = getEntityValue(item)

    if (value) {
      options.push({
        label: getLabel(item) || value,
        value,
      })
    }

    return options
  }, [])
}

export function toBankOptions(banks: BankItem[]) {
  const seenValues = new Set<string>()

  return banks.reduce<Array<{ label: string; value: string }>>((options, bank) => {
    const value = bank.Name?.trim() || ''

    if (value && !seenValues.has(value)) {
      seenValues.add(value)
      options.push({
        label: value,
        value,
      })
    }

    return options
  }, [])
}

export function getEntityValue(entity?: NamedEntity | null): string {
  return entity?.NetUid || (typeof entity?.Id === 'number' ? String(entity.Id) : '')
}

export function hasSkippedCurrencyCode(register: Pick<PaymentCurrencyRegister, 'Currency'>): boolean {
  return register.Currency?.Code === SKIPPED_CURRENCY_CODE
}

export function shouldShowCurrencyBalance(draft: CurrencyDraft): boolean {
  return Boolean(draft.original?.NetUid || draft.original?.Id || draft.selected || parseAmount(draft.amount) !== 0)
}

export function parseAmount(value: string): number {
  const normalized = value.replace(',', '.')
  const parsed = Number(normalized)

  return Number.isFinite(parsed) ? parsed : 0
}

export function formatMoney(value?: number): string {
  return moneyFormatter.format(typeof value === 'number' && Number.isFinite(value) ? value : 0)
}

export function formatDate(value?: string): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('uk-UA')
}

function formatDateTime(value?: string): string {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : dateTimeFormatter.format(date)
}

function displayValue(value?: ReactNode): ReactNode {
  if (value === null || value === undefined || value === '') {
    return '—'
  }

  return value
}

export function renderCurrencyValue(value?: ReactNode): ReactNode {
  return <span className="payment-account-currency-value">{displayValue(value)}</span>
}

export function getDateShiftedByDays(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() + days)

  return formatLocalDate(date)
}

export function getPaymentRegisterTypeLabel(type: PaymentRegisterType | undefined, t: (value: string) => string): string {
  switch (type) {
    case PaymentRegisterType.Cash:
      return t('Каса')
    case PaymentRegisterType.Card:
      return t('Банківська картка')
    case PaymentRegisterType.Bank:
      return t('Банк')
    default:
      return '—'
  }
}

function normalizeDateInput(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return toDateInputValue(value)
}

export function toDateInputValue(value: string): string {
  if (!value) {
    return ''
  }

  return value.slice(0, 10)
}

export function toMonthInputValue(value: string): string {
  if (!value) {
    return ''
  }

  return value.slice(0, 7)
}

function fromMonthInputValue(value: string): string {
  if (!value || value.length > 7) {
    return value
  }

  return `${value}-01`
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}
