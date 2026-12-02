import { Alert, Stack, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useReducer, useRef } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOverlayReturnTarget } from '../../../shared/routing/overlayNavigation'
import { useAuth } from '../../auth/useAuth'
import { usePermissions } from '../../auth/usePermissions'
import {
  createPaymentAccount,
  getPaymentAccount,
  getPaymentAccountBanks,
  getPaymentAccountCurrencies,
  getPaymentAccountOrganizations,
  updatePaymentAccount,
} from '../api/paymentAccountsApi'
import {
  createEmptyAccount,
  createInitialPageState,
  getEntityValue,
  hasSkippedCurrencyCode,
  includeEntity,
  isAbortError,
  openRegisterScopedPage,
  toBankOptions,
  toCurrencyDrafts,
  toFormState,
  toPayload,
  toSelectOptions,
  validateForm,
} from '../components/paymentAccountActivityHelpers'
import {
  ACCOUNTS_PATH,
  type CurrencyDraft,
  type LocationState,
  pageStateReducer,
  type PaymentAccountFormHeaderState,
  type PaymentAccountFormState,
} from '../components/paymentAccountFormTypes'
import {
  PaymentAccountFormCard,
  PaymentAccountFormHeader,
  PaymentAccountFormShell,
} from '../components/PaymentAccountFormFields'
import { PaymentAccountActivityPanel, PaymentCurrencyActivityView } from '../components/PaymentAccountActivityPanel'
import { PaymentAccountExchangeModal } from '../components/PaymentAccountExchangeModal'
import { PaymentAccountTransferModal } from '../components/PaymentAccountTransferModal'
import { usePaymentAccountActivity } from '../hooks/usePaymentAccountActivity'
import {
  PAYMENT_ACCOUNTS_PAGE_PERMISSION,
  PAYMENT_ACCOUNT_CREATE_PERMISSION,
  PAYMENT_ACCOUNT_EDIT_PERMISSION,
  PAYMENT_ACCOUNT_EXCHANGE_CANCEL_PERMISSION,
  PAYMENT_ACCOUNT_EXCHANGE_CREATE_PERMISSION,
  PAYMENT_ACCOUNT_TRANSFER_CANCEL_PERMISSION,
  PAYMENT_ACCOUNT_TRANSFER_CREATE_PERMISSION,
} from '../permissions'
import { type Organization, PaymentRegisterType } from '../types'
import './payment-accounts-page.css'

export {
  PaymentAccountActivityPanel,
  PaymentAccountExchangeModal,
  PaymentAccountTransferModal,
  PaymentCurrencyActivityView,
}

export function PaymentAccountFormPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PAYMENT_ACCOUNTS_PAGE_PERMISSION)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду платіжних рахунків')}
      </Alert>
    )
  }

  return <PaymentAccountFormPageContent />
}

function PaymentAccountFormPageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const { id } = useParams<{ id?: string }>()
  const routeLocation = useLocation()
  const navigate = useNavigate()
  const locationState = routeLocation.state as LocationState | null
  const returnPath = locationState?.returnPath || ACCOUNTS_PATH
  const isEditMode = Boolean(id)
  const [pageState, dispatchPageState] = useReducer(pageStateReducer, true, createInitialPageState)
  const [isEditing, setEditing] = useValueState(!isEditMode)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  // Створення редіректить у edit-оверлей, тож список дізнається про мутацію
  // лише при фінальному закритті — прапорець переживає цей проміжок.
  const hasMutatedRef = useRef(false)
  const { account, banks, currencyDrafts, error, form, hiddenCurrencyRegisters, isLoading, organizations } = pageState
  const activity = usePaymentAccountActivity({ account, id, isEditMode, t })
  const canSave = hasPermission(isEditMode ? PAYMENT_ACCOUNT_EDIT_PERMISSION : PAYMENT_ACCOUNT_CREATE_PERMISSION)
  const canCreateTransfer = hasPermission(PAYMENT_ACCOUNT_TRANSFER_CREATE_PERMISSION)
  const canCancelTransfer = hasPermission(PAYMENT_ACCOUNT_TRANSFER_CANCEL_PERMISSION)
  const canCreateExchange = hasPermission(PAYMENT_ACCOUNT_EXCHANGE_CREATE_PERMISSION)
  const canCancelExchange = hasPermission(PAYMENT_ACCOUNT_EXCHANGE_CANCEL_PERMISSION)
  const isFormDisabled = isLoading || isSaving || (isEditMode && !isEditing)

  useEffect(() => {
    const controller = new AbortController()

    dispatchPageState({ error: null, isLoading: true })

    void Promise.all([
      getPaymentAccountCurrencies(),
      getPaymentAccountOrganizations(),
      getPaymentAccountBanks(),
      id ? getPaymentAccount(id) : Promise.resolve(null),
    ])
      .then(([nextCurrencies, nextOrganizations, nextBanks, nextAccount]) => {
        if (controller.signal.aborted) {
          return
        }

        const initialAccount = nextAccount || createEmptyAccount()
        const initialOrganization = initialAccount.Organization || nextOrganizations[0] || null
        dispatchPageState({
          account: initialAccount,
          banks: nextBanks,
          currencyDrafts: toCurrencyDrafts(nextCurrencies, initialAccount.PaymentCurrencyRegisters || []),
          error: null,
          form: toFormState(initialAccount, initialOrganization),
          hiddenCurrencyRegisters: (initialAccount.PaymentCurrencyRegisters || []).filter(hasSkippedCurrencyCode),
          isLoading: false,
          organizations: includeEntity(nextOrganizations, initialOrganization),
        })
      })
      .catch((loadError: unknown) => {
        if (!isAbortError(loadError) && !controller.signal.aborted) {
          dispatchPageState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити рахунок'),
            isLoading: false,
          })
        }
      })

    return () => controller.abort()
  }, [id, t])

  const organizationOptions = useMemo(
    () => toSelectOptions(organizations, (organization) => organization.Name || organization.FullName),
    [organizations],
  )
  const bankOptions = useMemo(
    () => toBankOptions(banks),
    [banks],
  )
  const headerState = useMemo<PaymentAccountFormHeaderState>(
    () => ({
      canSave,
      isEditing,
      isEditMode,
      isLoading,
      isSaving,
    }),
    [canSave, isEditing, isEditMode, isLoading, isSaving],
  )
  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityValue(organization) === form.organizationNetId) || null,
    [form.organizationNetId, organizations],
  )
  if (isEditMode && !id) {
    return <Navigate replace to={ACCOUNTS_PATH} />
  }

  function updateForm(patch: Partial<PaymentAccountFormState>) {
    dispatchPageState((current) => ({ ...current, form: { ...current.form, ...patch } }))
  }

  function cancelEdit() {
    dispatchPageState((current) => {
      const organization = current.account.Organization || current.organizations[0] || null

      return {
        ...current,
        currencyDrafts: toCurrencyDrafts(current.currencyDrafts.map((draft) => draft.currency), current.account.PaymentCurrencyRegisters || []),
        error: null,
        form: toFormState(current.account, organization),
        hiddenCurrencyRegisters: (current.account.PaymentCurrencyRegisters || []).filter(hasSkippedCurrencyCode),
        organizations: includeEntity(current.organizations, organization),
      }
    })
    setEditing(false)
  }

  function setAccountType(value: string) {
    const nextType = Number(value) as PaymentRegisterType

    dispatchPageState((current) => ({
      ...current,
      currencyDrafts: current.currencyDrafts.map((draft) => ({ ...draft, selected: false })),
      form: { ...current.form, type: nextType },
    }))
  }

  function updateCurrency(index: number, patch: Partial<CurrencyDraft>) {
    dispatchPageState((current) => {
      const nextCurrencyDrafts = (() => {
        if (current.form.type === PaymentRegisterType.Cash || !patch.selected) {
          return current.currencyDrafts.map((draft, draftIndex) => (draftIndex === index ? { ...draft, ...patch } : draft))
        }

        return current.currencyDrafts.map((draft, draftIndex) => ({
          ...draft,
          selected: draftIndex === index,
          ...(draftIndex === index ? patch : {}),
        }))
      })()

      return {
        ...current,
        currencyDrafts: nextCurrencyDrafts,
      }
    })
  }

  function handleCancel() {
    if (isSaving) {
      return
    }

    const returnTarget = getOverlayReturnTarget(routeLocation, returnPath)
    navigate(returnTarget.to, { replace: true, state: hasMutatedRef.current ? { mutated: true } : returnTarget.state })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isEditMode && !isEditing) {
      return
    }

    const validationError = validateForm(form, currencyDrafts, selectedOrganization, canSave, isEditMode, t)

    if (validationError) {
      dispatchPageState({ error: validationError })
      return
    }

    const payload = toPayload(account, form, selectedOrganization as Organization, currencyDrafts, hiddenCurrencyRegisters, isEditMode)
    if (!tryStartSaving()) {
      return
    }
    dispatchPageState({ error: null })

    try {
      const savedAccount = isEditMode ? await updatePaymentAccount(payload) : await createPaymentAccount(payload)
      const nextAccount = savedAccount || payload
      dispatchPageState((current) => ({
        ...current,
        account: nextAccount,
        currencyDrafts: toCurrencyDrafts(current.currencyDrafts.map((draft) => draft.currency), nextAccount.PaymentCurrencyRegisters || []),
        form: toFormState(nextAccount, nextAccount.Organization || selectedOrganization),
        hiddenCurrencyRegisters: (nextAccount.PaymentCurrencyRegisters || []).filter(hasSkippedCurrencyCode),
      }))
      setEditing(!isEditMode)
      notifications.show({
        color: 'green',
        message: isEditMode ? t('Рахунок оновлено') : t('Рахунок створено'),
      })
      hasMutatedRef.current = true
      const returnTarget = getOverlayReturnTarget(routeLocation, returnPath)
      navigate(
        isEditMode || !nextAccount.NetUid ? returnTarget.to : `${ACCOUNTS_PATH}/edit/${nextAccount.NetUid}`,
        { replace: true, state: isEditMode || !nextAccount.NetUid ? { mutated: true } : routeLocation.state },
      )
    } catch (saveError) {
      dispatchPageState({
        error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти рахунок'),
      })
    } finally {
      setSaving(false)
    }
  }

  async function reloadAccountAfterActivityMutation() {
    const netId = account.NetUid || id

    if (netId) {
      const nextAccount = await getPaymentAccount(netId)

      if (nextAccount) {
        dispatchPageState((current) => ({
          ...current,
          account: nextAccount,
          currencyDrafts: toCurrencyDrafts(current.currencyDrafts.map((draft) => draft.currency), nextAccount.PaymentCurrencyRegisters || []),
          form: toFormState(nextAccount, nextAccount.Organization || current.account.Organization || null),
          hiddenCurrencyRegisters: (nextAccount.PaymentCurrencyRegisters || []).filter(hasSkippedCurrencyCode),
        }))
      }
    }

    activity.reloadActivity()
  }

  return (
    <PaymentAccountFormShell
      isEditMode={isEditMode}
      title={
        <span style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
          {isEditMode ? t('Редагування рахунку') : t('Новий рахунок')}
        </span>
      }
      onClose={handleCancel}
      footer={
        <PaymentAccountFormHeader
          state={headerState}
          onCancel={handleCancel}
          onCancelEdit={cancelEdit}
          onEdit={() => setEditing(true)}
        />
      }
    >
      <Stack gap="md">
        <PaymentAccountFormCard
          state={{
            account,
            bankOptions,
            banks,
            canSave,
            currencyDrafts,
            error,
            form,
            isEditMode,
            isFormDisabled,
            isLoading,
            isSaving,
            organizationOptions,
          }}
          onChangeCurrency={updateCurrency}
          onChangeForm={updateForm}
          onOpenCurrencyActivity={(register) => {
            activity.setSelectedCurrencyRegisterNetId(getEntityValue(register))
            activity.setActiveActivityTab('currency')
          }}
          onSetAccountType={setAccountType}
          onSubmit={handleSubmit}
        />

        {isEditMode && (
          <PaymentAccountActivityPanel
            account={account}
            activeTab={activity.activeActivityTab}
            canCancelExchange={canCancelExchange}
            canCancelTransfer={canCancelTransfer}
            canCreateExchange={canCreateExchange}
            canCreateTransfer={canCreateTransfer}
            from={activity.activityFrom}
            isLoadingAccount={isLoading}
            selectedCurrencyRegister={activity.selectedCurrencyRegister}
            state={activity.activityState}
            to={activity.activityTo}
            onActiveTabChange={activity.setActiveActivityTab}
            onFromChange={activity.setActivityFrom}
            onOpenIncome={() => openRegisterScopedPage(navigate, '/accounting/income-cashflows', account)}
            onOpenOutgoing={() => openRegisterScopedPage(navigate, '/accounting/outgoing-cashflow', account)}
            onMutationComplete={reloadAccountAfterActivityMutation}
            onRefresh={activity.reloadActivity}
            onSelectedCurrencyChange={activity.setSelectedCurrencyRegisterNetId}
            onToChange={activity.setActivityTo}
          />
        )}
      </Stack>
    </PaymentAccountFormShell>
  )
}
