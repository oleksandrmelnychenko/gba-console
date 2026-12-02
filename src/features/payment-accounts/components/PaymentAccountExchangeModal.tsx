import { Alert, Button, Card, Select, Stack, TextInput } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { ArrowLeftRight, CircleAlert } from 'lucide-react'
import { type FormEvent, useEffect } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import {
  calculatePaymentAccountExchange,
  createPaymentAccountExchange,
  getPaymentAccountCurrencyTraders,
  getPaymentAccountPaymentMovements,
  getPaymentAccountsByBank,
} from '../api/paymentAccountsApi'
import type { CurrencyTrader, PaymentAccount, PaymentMovement } from '../types'
import {
  createExchangeDraft,
  findCurrencyRegister,
  findCurrencyTrader,
  findEntity,
  formatMoney,
  getEntityValue,
  getExchangeDestinationRegisters,
  getExchangeRateCurrencyCode,
  getTraderExchangeRate,
  getVisibleCurrencyRegisters,
  parseAmount,
  toCurrencyRegisterSelectOptions,
  toCurrencyTraderSelectOptions,
  toLocalIsoDateTime,
  toPaymentMovementOptions,
  validateExchangeDraft,
} from './paymentAccountActivityHelpers'
import { InfoCell } from './PaymentAccountSharedCells'
import { PAYMENT_COMMENT_MAX_LENGTH } from './paymentAccountFormTypes'

export function PaymentAccountExchangeModal({
  account,
  canCreate,
  opened,
  onClose,
  onMutationComplete,
}: {
  account: PaymentAccount
  canCreate: boolean
  opened: boolean
  onClose: () => void
  onMutationComplete: () => Promise<void>
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useValueState(() => createExchangeDraft(account))
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isSubmitting, setSubmitting, tryStartSubmitting] = useBusyState()
  const [isLoadingTraders, setLoadingTraders] = useValueState(false)
  const [isCalculatingExchange, setCalculatingExchange] = useValueState(false)
  const [bankAccounts, setBankAccounts] = useValueState<PaymentAccount[]>([])
  const [movements, setMovements] = useValueState<PaymentMovement[]>([])
  const [currencyTraders, setCurrencyTraders] = useValueState<CurrencyTrader[]>([])
  const currencyRegisters = getVisibleCurrencyRegisters(account)
  const selectedFromRegister = findCurrencyRegister(currencyRegisters, draft.fromPaymentCurrencyRegisterNetId)
  const destinationRegisters = getExchangeDestinationRegisters([account, ...bankAccounts], selectedFromRegister)
  const selectedToRegister = findCurrencyRegister(destinationRegisters, draft.toPaymentCurrencyRegisterNetId)
  const selectedFromRegisterNetId = getEntityValue(selectedFromRegister)
  const selectedToRegisterNetId = getEntityValue(selectedToRegister)
  const traderLookupRegisterNetId = selectedToRegisterNetId || selectedFromRegisterNetId
  const selectedMovement = findEntity(movements, draft.movementNetId)
  const selectedTrader = findCurrencyTrader(currencyTraders, draft.currencyTraderNetId)
  const amount = parseAmount(draft.amount)
  const exchangeRate = parseAmount(draft.exchangeRate)
  const exchangeCurrencyCode = selectedFromRegister?.Currency?.Code || ''
  const exchangeRateCurrencyCode = getExchangeRateCurrencyCode(selectedFromRegister, selectedToRegister)
  const exchangeTraderOptions = toCurrencyTraderSelectOptions(currencyTraders, exchangeRateCurrencyCode)
  const [convertedAmount, setConvertedAmount] = useValueState<number | null>(null)
  const convertedAmountLabel = isCalculatingExchange
    ? t('Рахується')
    : convertedAmount !== null
      ? formatMoney(convertedAmount)
      : '—'

  useEffect(() => {
    if (!opened || !canCreate) {
      return
    }

    let isActive = true

    setError(null)
    setLoading(true)

    void Promise.all([
      account.NetUid ? getPaymentAccountsByBank(account.NetUid) : Promise.resolve([]),
      getPaymentAccountPaymentMovements(),
    ])
      .then(([nextBankAccounts, nextMovements]) => {
        if (!isActive) {
          return
        }

        setBankAccounts(nextBankAccounts)
        setMovements(nextMovements)
        setCurrencyTraders([])
        setDraft(createExchangeDraft(account, nextMovements))
      })
      .catch((loadError: unknown) => {
        if (isActive) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані для обміну'))
        }
      })
      .finally(() => {
        if (isActive) {
          setLoading(false)
        }
      })

    return () => {
      isActive = false
    }
  }, [account, canCreate, opened, setBankAccounts, setCurrencyTraders, setDraft, setError, setLoading, setMovements, t])

  useEffect(() => {
    if (!opened || !canCreate) {
      return
    }

    if (!traderLookupRegisterNetId) {
      setCurrencyTraders([])
      return
    }

    let isActive = true

    setLoadingTraders(true)

    void getPaymentAccountCurrencyTraders(traderLookupRegisterNetId)
      .then((traders) => {
        if (!isActive) {
          return
        }

        setCurrencyTraders(traders)
        setDraft((current) => {
          if (!current.currencyTraderNetId || traders.some((trader) => getEntityValue(trader) === current.currencyTraderNetId)) {
            return current
          }

          return { ...current, currencyTraderNetId: '' }
        })
      })
      .catch((loadError: unknown) => {
        if (isActive) {
          setCurrencyTraders([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити курси трейдерів'))
        }
      })
      .finally(() => {
        if (isActive) {
          setLoadingTraders(false)
        }
      })

    return () => {
      isActive = false
    }
  }, [
    canCreate,
    opened,
    setCurrencyTraders,
    setDraft,
    setError,
    setLoadingTraders,
    t,
    traderLookupRegisterNetId,
  ])

  useEffect(() => {
    if (!opened || !canCreate || !amount || amount <= 0 || !exchangeRate || exchangeRate <= 0 || !exchangeCurrencyCode) {
      setConvertedAmount(null)
      setCalculatingExchange(false)
      return
    }

    let isActive = true

    setCalculatingExchange(true)

    void calculatePaymentAccountExchange({
      amount,
      currencyCode: exchangeCurrencyCode,
      exchangeRate,
    })
      .then((nextAmount) => {
        if (isActive) {
          setConvertedAmount(nextAmount)
        }
      })
      .catch((calculateError: unknown) => {
        if (isActive) {
          setConvertedAmount(null)
          setError(calculateError instanceof Error ? calculateError.message : t('Не вдалося перерахувати суму після конвертації'))
        }
      })
      .finally(() => {
        if (isActive) {
          setCalculatingExchange(false)
        }
      })

    return () => {
      isActive = false
    }
  }, [
    amount,
    canCreate,
    exchangeCurrencyCode,
    exchangeRate,
    opened,
    setCalculatingExchange,
    setConvertedAmount,
    setError,
    t,
  ])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canCreate) {
      setError(t('Немає прав для створення обміну валют'))
      return
    }

    const validationError = validateExchangeDraft(draft, selectedFromRegister, selectedToRegister, selectedMovement, amount, exchangeRate, t)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSubmitting()) {
      return
    }
    setError(null)

    try {
      await createPaymentAccountExchange({
        Amount: amount,
        Comment: draft.comment.trim(),
        CurrencyTrader: selectedTrader,
        ExchangeRate: exchangeRate,
        FromDate: toLocalIsoDateTime(draft.fromDate, draft.time),
        FromPaymentCurrencyRegister: selectedFromRegister,
        IncomeNumber: draft.incomeNumber.trim(),
        PaymentMovementOperation: {
          PaymentMovement: selectedMovement,
        },
        ToPaymentCurrencyRegister: selectedToRegister,
      })
      notifications.show({ color: 'green', message: t('Обмін валют створено') })
      onClose()
      await onMutationComplete()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t('Не вдалося створити обмін валют'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppModal className="app-compact-form payment-account-transaction-modal" centered opened={opened} size={840} title={t('Новий обмін валют')} onClose={onClose}>
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}
          <Card className="app-section-card" withBorder padding={12} radius="md">
            <div className="payment-account-transaction-row">
              <Select
                data={toCurrencyRegisterSelectOptions(currencyRegisters)}
                disabled={isLoading || isSubmitting}
                label={t('З валюти')}
                required
                searchable
                value={draft.fromPaymentCurrencyRegisterNetId || null}
                onChange={(value) => setDraft((current) => ({
                  ...current,
                  currencyTraderNetId: '',
                  exchangeRate: '',
                  fromPaymentCurrencyRegisterNetId: value || '',
                  toPaymentCurrencyRegisterNetId: '',
                }))}
              />
              <Select
                data={toCurrencyRegisterSelectOptions(destinationRegisters)}
                disabled={!selectedFromRegister || isLoading || isSubmitting}
                label={t('У валюту')}
                required
                searchable
                value={draft.toPaymentCurrencyRegisterNetId || null}
                onChange={(value) => setDraft((current) => ({
                  ...current,
                  currencyTraderNetId: '',
                  exchangeRate: '',
                  toPaymentCurrencyRegisterNetId: value || '',
                }))}
              />
            </div>
            <div className="payment-account-transaction-row">
              <TextInput
                maw={160}
                classNames={{ input: 'app-money' }}
                disabled={isSubmitting}
                inputMode="decimal"
                label={t('Сума')}
                required
                value={draft.amount}
                onChange={(event) => {
                  const nextAmount = event.currentTarget.value
                  setDraft((current) => ({ ...current, amount: nextAmount }))
                }}
              />
              <Select
                data={exchangeTraderOptions}
                disabled={!selectedFromRegister || !selectedToRegister || isLoading || isLoadingTraders || isSubmitting}
                label={t('Курс трейдера')}
                searchable
                value={draft.currencyTraderNetId || null}
                onChange={(value) => {
                  const nextTrader = findCurrencyTrader(currencyTraders, value || '')
                  const nextRate = getTraderExchangeRate(nextTrader, exchangeRateCurrencyCode)

                  setDraft((current) => ({
                    ...current,
                    currencyTraderNetId: value || '',
                    exchangeRate: nextRate ? String(nextRate.ExchangeRate) : current.exchangeRate,
                  }))
                }}
              />
              <TextInput
                maw={160}
                disabled={isSubmitting}
                inputMode="decimal"
                label={t('Курс')}
                required
                value={draft.exchangeRate}
                onChange={(event) => {
                  const nextExchangeRate = event.currentTarget.value
                  setDraft((current) => ({
                    ...current,
                    currencyTraderNetId: '',
                    exchangeRate: nextExchangeRate,
                  }))
                }}
              />
              <InfoCell label={t('Сума після конвертації')} mono value={convertedAmountLabel} />
            </div>
            <div className="payment-account-transaction-row">
              <TextInput
                disabled={isSubmitting}
                label={t('Вхідний номер')}
                value={draft.incomeNumber}
                onChange={(event) => {
                  const nextIncomeNumber = event.currentTarget.value
                  setDraft((current) => ({ ...current, incomeNumber: nextIncomeNumber }))
                }}
              />
              <AppDateInput
                maw={170}
                disabled={isSubmitting}
                label={t('Дата')}
                required
                type="date"
                value={draft.fromDate}
                onChange={(event) => {
                  const nextFromDate = event.currentTarget.value
                  setDraft((current) => ({ ...current, fromDate: nextFromDate }))
                }}
              />
              <TextInput
                maw={110}
                disabled={isSubmitting}
                label={t('Час')}
                required
                type="time"
                value={draft.time}
                onChange={(event) => {
                  const nextTime = event.currentTarget.value
                  setDraft((current) => ({ ...current, time: nextTime }))
                }}
              />
              <Select
                data={toPaymentMovementOptions(movements)}
                disabled={isLoading || isSubmitting}
                label={t('Стаття руху')}
                required
                searchable
                value={draft.movementNetId || null}
                onChange={(value) => setDraft((current) => ({ ...current, movementNetId: value || '' }))}
              />
            </div>
            <div className="payment-account-transaction-row">
              <TextInput
                disabled={isSubmitting}
                label={t('Коментар')}
                maxLength={PAYMENT_COMMENT_MAX_LENGTH}
                value={draft.comment}
                onChange={(event) => {
                  const nextComment = event.currentTarget.value
                  setDraft((current) => ({ ...current, comment: nextComment }))
                }}
              />
            </div>
          </Card>
          <AppModalFooter>
            <Button color="gray" disabled={isSubmitting} type="button" variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} disabled={!canCreate} leftSection={<ArrowLeftRight size={16} />} loading={isSubmitting} type="submit">
              {t('Створити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}
