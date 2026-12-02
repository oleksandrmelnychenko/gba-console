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
import { createPaymentAccountTransfer, getPaymentAccountPaymentMovements, getPaymentAccounts } from '../api/paymentAccountsApi'
import type { PaymentAccount, PaymentMovement } from '../types'
import { TransferOperationType } from '../types'
import {
  createTransferDraft,
  findCurrencyRegister,
  findEntity,
  getTransferDestinationRegisters,
  getVisibleCurrencyRegisters,
  parseAmount,
  toCurrencyRegisterSelectOptions,
  toLocalIsoDateTime,
  toPaymentMovementOptions,
  validateTransferDraft,
} from './paymentAccountActivityHelpers'
import { PAYMENT_COMMENT_MAX_LENGTH } from './paymentAccountFormTypes'

export function PaymentAccountTransferModal({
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
  const [draft, setDraft] = useValueState(() => createTransferDraft(account))
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isSubmitting, setSubmitting, tryStartSubmitting] = useBusyState()
  const [movements, setMovements] = useValueState<PaymentMovement[]>([])
  const [paymentAccounts, setPaymentAccounts] = useValueState<PaymentAccount[]>([])
  const currencyRegisters = getVisibleCurrencyRegisters(account)
  const selectedFromRegister = findCurrencyRegister(currencyRegisters, draft.fromPaymentCurrencyRegisterNetId)
  const destinationRegisters = getTransferDestinationRegisters(paymentAccounts, account, selectedFromRegister)
  const selectedToRegister = findCurrencyRegister(destinationRegisters, draft.toPaymentCurrencyRegisterNetId)
  const selectedMovement = findEntity(movements, draft.movementNetId)

  useEffect(() => {
    if (!opened || !canCreate) {
      return
    }

    let isActive = true

    setError(null)
    setLoading(true)

    void Promise.all([getPaymentAccounts(), getPaymentAccountPaymentMovements()])
      .then(([accountsResponse, nextMovements]) => {
        if (!isActive) {
          return
        }

        setPaymentAccounts(accountsResponse.paymentRegisters)
        setMovements(nextMovements)
        setDraft(createTransferDraft(account, nextMovements))
      })
      .catch((loadError: unknown) => {
        if (isActive) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані для переказу'))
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
  }, [account, canCreate, opened, setDraft, setError, setLoading, setMovements, setPaymentAccounts, t])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canCreate) {
      setError(t('Немає прав для створення переказу'))
      return
    }

    const amount = parseAmount(draft.amount)
    const validationError = validateTransferDraft(draft, selectedFromRegister, selectedToRegister, selectedMovement, amount, t)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSubmitting()) {
      return
    }
    setError(null)

    try {
      await createPaymentAccountTransfer({
        Amount: amount,
        Comment: draft.comment.trim(),
        FromDate: toLocalIsoDateTime(draft.fromDate, draft.time),
        FromPaymentCurrencyRegister: selectedFromRegister,
        PaymentMovementOperation: {
          PaymentMovement: selectedMovement,
        },
        ToPaymentCurrencyRegister: selectedToRegister,
        TypeOfOperation: draft.typeOfOperation,
      })
      notifications.show({ color: 'green', message: t('Переказ створено') })
      onClose()
      await onMutationComplete()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t('Не вдалося створити переказ'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AppModal className="app-compact-form payment-account-transaction-modal" centered opened={opened} size={840} title={t('Новий переказ')} onClose={onClose}>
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
                  fromPaymentCurrencyRegisterNetId: value || '',
                  toPaymentCurrencyRegisterNetId: '',
                }))}
              />
              <Select
                data={toCurrencyRegisterSelectOptions(destinationRegisters)}
                disabled={!selectedFromRegister || isLoading || isSubmitting}
                label={t('На рахунок')}
                required
                searchable
                value={draft.toPaymentCurrencyRegisterNetId || null}
                onChange={(value) => setDraft((current) => ({ ...current, toPaymentCurrencyRegisterNetId: value || '' }))}
              />
            </div>
            <div className="payment-account-transaction-row">
              <Select
                data={[
                  { label: t('Переказ коштів'), value: String(TransferOperationType.FundsTransfer) },
                  { label: t('Отримання/внесення готівки в банк'), value: String(TransferOperationType.CashBankTransfer) },
                  { label: t('Переказ коштів на інший рахунок'), value: String(TransferOperationType.PaymentRegisterTransfer) },
                ]}
                disabled={isSubmitting}
                label={t('Тип операції')}
                required
                value={String(draft.typeOfOperation)}
                onChange={(value) => setDraft((current) => ({
                  ...current,
                  typeOfOperation: Number(value) as TransferOperationType,
                }))}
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
