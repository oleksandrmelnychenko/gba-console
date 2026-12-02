import { useEffect, useMemo, useReducer } from 'react'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import {
  getPaymentAccountCurrencyActivity,
  getPaymentAccountExchanges,
  getPaymentAccountTransfers,
} from '../api/paymentAccountsApi'
import type { PaymentAccount } from '../types'
import { PaymentRegisterTransferType } from '../types'
import { getDateShiftedByDays, getEntityValue, hasSkippedCurrencyCode } from '../components/paymentAccountActivityHelpers'
import {
  ACTIVITY_RANGE_DAYS,
  activityStateReducer,
  EMPTY_ACTIVITY_STATE,
  type PaymentAccountActivityTab,
} from '../components/paymentAccountFormTypes'

export function usePaymentAccountActivity({
  account,
  id,
  isEditMode,
  t,
}: {
  account: PaymentAccount
  id?: string
  isEditMode: boolean
  t: (value: string) => string
}) {
  const [activeActivityTab, setActiveActivityTab] = useValueState<PaymentAccountActivityTab>('balances')
  const [activityFrom, setActivityFrom] = useValueState(() => getDateShiftedByDays(ACTIVITY_RANGE_DAYS))
  const [activityTo, setActivityTo] = useValueState(() => formatLocalDate(new Date()))
  const [selectedCurrencyRegisterNetId, setSelectedCurrencyRegisterNetId] = useValueState('')
  const [activityState, dispatchActivityState] = useReducer(activityStateReducer, EMPTY_ACTIVITY_STATE)
  const [activityReloadKey, reloadActivity] = useReducer((key: number) => key + 1, 0)
  const visibleCurrencyRegisters = useMemo(
    () => (account.PaymentCurrencyRegisters || []).filter((register) => !hasSkippedCurrencyCode(register)),
    [account.PaymentCurrencyRegisters],
  )
  const selectedCurrencyRegister = useMemo(
    () =>
      visibleCurrencyRegisters.find((register) => getEntityValue(register) === selectedCurrencyRegisterNetId) ||
      visibleCurrencyRegisters.find((register) => register.NetUid) ||
      visibleCurrencyRegisters[0] ||
      null,
    [selectedCurrencyRegisterNetId, visibleCurrencyRegisters],
  )

  useEffect(() => {
    const accountNetId = account.NetUid || id || ''

    if (!isEditMode || !accountNetId) {
      dispatchActivityState({ type: 'reset' })
      return
    }

    let isActive = true

    if (activeActivityTab === 'balances') {
      dispatchActivityState({ type: 'succeeded' })
      return () => {
        isActive = false
      }
    }

    dispatchActivityState({ type: 'loading' })

    async function loadActivity() {
      try {
        if (activeActivityTab === 'transfers') {
          const transfers = await getPaymentAccountTransfers({
            from: activityFrom,
            netId: accountNetId,
            to: activityTo,
            type: PaymentRegisterTransferType.All,
          })

          if (isActive) {
            dispatchActivityState({ transfers, type: 'succeeded' })
          }

          return
        }

        if (activeActivityTab === 'exchanges') {
          const exchanges = await getPaymentAccountExchanges({
            from: activityFrom,
            netId: accountNetId,
            to: activityTo,
          })

          if (isActive) {
            dispatchActivityState({ exchanges, type: 'succeeded' })
          }

          return
        }

        const currencyActivity = selectedCurrencyRegister?.NetUid
          ? await getPaymentAccountCurrencyActivity({
              currencyRegisterNetId: selectedCurrencyRegister.NetUid,
              from: activityFrom,
              to: activityTo,
            })
          : null

        if (isActive) {
          dispatchActivityState({ currencyActivity, type: 'succeeded' })
        }
      } catch (activityError) {
        if (isActive) {
          dispatchActivityState({
            error: activityError instanceof Error ? activityError.message : t('Не вдалося завантажити активність рахунку'),
            type: 'failed',
          })
        }
      }
    }

    void loadActivity()

    return () => {
      isActive = false
    }
  }, [
    account.NetUid,
    activeActivityTab,
    activityFrom,
    activityReloadKey,
    activityTo,
    id,
    isEditMode,
    selectedCurrencyRegister?.NetUid,
    t,
  ])

  return {
    activeActivityTab,
    activityFrom,
    activityState,
    activityTo,
    reloadActivity,
    selectedCurrencyRegister,
    setActiveActivityTab,
    setActivityFrom,
    setActivityTo,
    setSelectedCurrencyRegisterNetId,
  }
}
