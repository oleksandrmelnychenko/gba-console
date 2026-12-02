import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, Save } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { formatLocalDate, formatLocalInputDateTime } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  createIncomeCashflow,
  createIncomeCashflowPaymentMovement,
  getCurrentEuroExchangeRate,
  getIncomeCashflowOrganizations,
  getIncomeCashflowPaymentMovements,
  getIncomeCashflowSpecificExchangeRate,
  searchOtherIncomeCashflowCounterparties,
  searchIncomeCashflowPaymentMovements,
  searchIncomeCashflowPaymentRegisters,
} from '../api/incomeCashflowsApi'
import type {
  Currency,
  IncomePaymentOrder,
  NamedEntity,
  Organization,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
} from '../types'
import { IncomeCounterpartySearchType, IncomePaymentOperationType, PaymentRegisterType } from '../types'
import {
  resolveIncomePaymentOrderType,
  selectDefaultIncomePaymentMovement,
} from '../incomeCashflowMutationPolicy'
import {
  INCOME_CASHFLOW_TEXT_LIMITS,
  validateIncomeCashflowContract,
  validateIncomeCashflowMovementName,
} from '../incomeCashflowFormValidation'
import { createAutocompleteOptionSubmitGuard } from '../autocompleteOptionSubmitGuard'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  getIncomeCreatePermissionByOperationType,
  INCOME_CASHFLOWS_MOVEMENT_CREATE_PERMISSION,
} from '../permissions'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import './income-cashflows-page.css'

type FormState = {
  amount: number
  comment: string
  counterpartySearch: string
  counterpartyValue: string
  date: string
  entranceNumber: string
  isAccounting: boolean
  isManagementAccounting: boolean
  movementSearch: string
  organizationValue: string
  paymentPurpose: string
  paymentRegisterValue: string
  searchType: IncomeCounterpartySearchType
  selectedCurrencyValue: string
  selectedMovementValue: string
  time: string
  vatAmount: number
  vatRate: number
}

type SelectOption = {
  label: string
  value: string
}

const INCOME_CASHFLOWS_PATH = '/accounting/income-cashflows'
const SEARCH_DEBOUNCE_MS = 300

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function IncomeCashflowConversionFormPage() {
  const { t } = useI18n()
  const permissionKey = getIncomeCreatePermissionByOperationType(
    IncomePaymentOperationType.OtherIncome,
  )

  return (
    <PermissionGate
      fallback={<Alert color="red">{t('Немає права створювати інше надходження')}</Alert>}
      permissionKey={permissionKey}
    >
      <IncomeCashflowConversionFormPageContent />
    </PermissionGate>
  )
}

function IncomeCashflowConversionFormPageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const closeOverlay = useCloseOverlay(INCOME_CASHFLOWS_PATH)
  const [searchParams] = useSearchParams()
  const registerType = parseRegisterType(searchParams.get('type'))
  const isBankIncome = registerType === PaymentRegisterType.Bank
  const createPermission = getIncomeCreatePermissionByOperationType(
    IncomePaymentOperationType.OtherIncome,
  )
  const canCreateMovement = hasPermission(
    INCOME_CASHFLOWS_MOVEMENT_CREATE_PERMISSION,
  )
  const [organizations, setOrganizations] = useValueState<Organization[]>([])
  const [paymentRegisters, setPaymentRegisters] = useValueState<PaymentRegister[]>([])
  const [paymentMovements, setPaymentMovements] = useValueState<PaymentMovement[]>([])
  const [counterparties, setCounterparties] = useValueState<NamedEntity[]>([])
  const [form, setForm] = useValueState<FormState>(() => createInitialForm())
  const [euroExchangeRate, setEuroExchangeRate] = useValueState(0)
  const [specificExchangeRate, setSpecificExchangeRate] = useValueState(0)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [counterpartyOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const [movementOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )

  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityValue(organization) === form.organizationValue) || null,
    [form.organizationValue, organizations],
  )
  const filteredPaymentRegisters = useMemo(
    () => paymentRegisters.filter((register) => matchesRegister(register, selectedOrganization, registerType)),
    [paymentRegisters, registerType, selectedOrganization],
  )
  const selectedRegister = useMemo(
    () => paymentRegisters.find((register) => getEntityValue(register) === form.paymentRegisterValue) || null,
    [form.paymentRegisterValue, paymentRegisters],
  )
  const selectedCurrencyRegister = useMemo(
    () =>
      (selectedRegister?.PaymentCurrencyRegisters || []).find(
        (currencyRegister) => getEntityValue(currencyRegister.Currency) === form.selectedCurrencyValue,
      ) || null,
    [form.selectedCurrencyValue, selectedRegister],
  )
  const selectedCurrency = selectedCurrencyRegister?.Currency || null
  const euroCurrency = useMemo(
    () => findEuroCurrency(paymentRegisters),
    [paymentRegisters],
  )
  const selectedMovement = useMemo(
    () => paymentMovements.find((movement) => getEntityValue(movement) === form.selectedMovementValue) || null,
    [form.selectedMovementValue, paymentMovements],
  )
  const activeMovement = selectedMovement
  const selectedCounterparty = useMemo(
    () => counterparties.find((counterparty) => getEntityValue(counterparty) === form.counterpartyValue) || null,
    [counterparties, form.counterpartyValue],
  )
  const activeCounterparty = selectedCounterparty
  const organizationOptions = useMemo(() => toEntityOptions(organizations, getOrganizationDisplayName), [organizations])
  const registerOptions = useMemo(() => toEntityOptions(filteredPaymentRegisters), [filteredPaymentRegisters])
  const currencyOptions = useMemo(() => toCurrencyOptions(selectedRegister), [selectedRegister])
  const movementOptions = useMemo(() => toUniqueLabels(paymentMovements), [paymentMovements])
  const counterpartyOptions = useMemo(() => toUniqueLabels(counterparties), [counterparties])
  const title = isBankIncome ? t('Інші надходження на рахунок') : t('Інший касовий прихід')

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      setLoading(true)
      setError(null)

      try {
        const [nextOrganizations, nextRegisters, nextMovements, nextEuroRate] = await Promise.all([
          getIncomeCashflowOrganizations(),
          searchIncomeCashflowPaymentRegisters(''),
          getIncomeCashflowPaymentMovements(),
          getCurrentEuroExchangeRate(),
        ])

        if (cancelled) {
          return
        }

        setEuroExchangeRate(nextEuroRate)

        const defaultOrganization = nextOrganizations[0] || null
        const defaultRegister = selectDefaultRegister(nextRegisters, defaultOrganization, registerType)
        const defaultCurrency = getRegisterCurrencies(defaultRegister)[0] || null
        const defaultMovement = selectDefaultIncomePaymentMovement(
          nextMovements,
          IncomePaymentOperationType.OtherIncome,
        )

        setOrganizations(nextOrganizations)
        setPaymentRegisters(nextRegisters)
        setPaymentMovements(nextMovements)
        setCounterparties([])
        setForm((current) => ({
          ...current,
          counterpartySearch: '',
          counterpartyValue: '',
          organizationValue: defaultOrganization ? getEntityValue(defaultOrganization) : '',
          paymentRegisterValue: defaultRegister ? getEntityValue(defaultRegister) : '',
          searchType: IncomeCounterpartySearchType.Client,
          selectedCurrencyValue: defaultCurrency ? getEntityValue(defaultCurrency) : '',
          selectedMovementValue: defaultMovement ? getEntityValue(defaultMovement) : '',
          movementSearch: defaultMovement?.OperationName || '',
        }))
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники для прибуткового ордера'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadData()

    return () => {
      cancelled = true
    }
  }, [registerType, setCounterparties, setError, setEuroExchangeRate, setForm, setLoading, setOrganizations, setPaymentMovements, setPaymentRegisters, t])

  useEffect(() => {
    const value = form.movementSearch.trim()
    let cancelled = false
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        return
      }

      void searchIncomeCashflowPaymentMovements(value)
        .then((nextMovements) => {
          if (!cancelled) {
            setPaymentMovements(nextMovements)
          }
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
    }
  }, [form.movementSearch, setPaymentMovements])

  useEffect(() => {
    if (!isBankIncome) {
      return
    }

    const value = form.counterpartySearch.trim()
    let cancelled = false
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        setCounterparties([])
        return
      }

      void searchOtherIncomeCashflowCounterparties(
        value,
        form.searchType,
        controller.signal,
      )
        .then((nextCounterparties) => {
          if (!cancelled) {
            setCounterparties((current) => {
              const retained = current.find(
                (item) => getEntityValue(item) === form.counterpartyValue,
              )
              return retained ? includeEntity(nextCounterparties, retained) : nextCounterparties
            })
          }
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [form.counterpartySearch, form.counterpartyValue, form.searchType, isBankIncome, setCounterparties])

  useEffect(() => {
    const fromCurrencyNetId = selectedCurrency?.NetUid
    const toCurrencyNetId = euroCurrency?.NetUid
    const selectedCode = selectedCurrency?.Code?.trim().toUpperCase() || ''

    if (!fromCurrencyNetId || !toCurrencyNetId || selectedCode === 'EUR' || fromCurrencyNetId === toCurrencyNetId) {
      return
    }

    let cancelled = false

    void getIncomeCashflowSpecificExchangeRate({
      fromCurrencyNetId,
      fromDate: toIsoDateTime(form.date, form.time),
      toCurrencyNetId,
    })
      .then((nextRate) => {
        if (!cancelled) {
          setSpecificExchangeRate(nextRate > 0 ? nextRate : 0)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSpecificExchangeRate(0)
        }
      })

    return () => {
      cancelled = true
    }
  }, [euroCurrency?.NetUid, form.date, form.time, selectedCurrency?.Code, selectedCurrency?.NetUid, setSpecificExchangeRate])

  function updateForm(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }))
  }

  function handleModeChanged(value: string) {
    navigate(`${INCOME_CASHFLOWS_PATH}/new/conversion?type=${value}`, {
      replace: true,
      state: location.state,
    })
  }

  function handleOrganizationChanged(value: string | null) {
    const organization = organizations.find((item) => getEntityValue(item) === value) || null
    const nextRegister = selectDefaultRegister(paymentRegisters, organization, registerType)
    const nextCurrency = getRegisterCurrencies(nextRegister)[0] || null

    setSpecificExchangeRate(0)
    updateForm({
      organizationValue: value || '',
      paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
      selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
    })
  }

  function handleRegisterChanged(value: string | null) {
    const register = paymentRegisters.find((item) => getEntityValue(item) === value) || null
    const currency = getRegisterCurrencies(register)[0] || null

    setSpecificExchangeRate(0)
    updateForm({
      paymentRegisterValue: value || '',
      selectedCurrencyValue: currency ? getEntityValue(currency) : '',
    })
  }

  function handleVatRateChanged(value: string | number) {
    const vatRate = toNumber(value)

    updateForm({
      vatAmount: calculateVatAmount(form.amount, vatRate),
      vatRate,
    })
  }

  function handleAmountChanged(value: string | number) {
    const amount = toNumber(value)

    updateForm({
      amount,
      vatAmount: calculateVatAmount(amount, form.vatRate),
    })
  }

  function handleMovementSubmit(value: string) {
    const movement = paymentMovements.find((item) => getEntityName(item) === value)

    if (!movement) {
      return
    }

    const label = getEntityName(movement)
    movementOptionSubmitGuard.markSubmitted(label)
    setPaymentMovements((current) => includeEntity(current, movement))
    updateForm({
      movementSearch: label,
      selectedMovementValue: getEntityValue(movement),
    })
  }

  function handleMovementSearchChanged(value: string) {
    if (movementOptionSubmitGuard.consumeChange(value)) {
      updateForm({ movementSearch: value })
      return
    }

    if (activeMovement && getEntityName(activeMovement) === value) {
      updateForm({ movementSearch: value })
      return
    }

    updateForm({
      movementSearch: value,
      selectedMovementValue: '',
    })
  }

  async function handleCreateMovement() {
    if (!hasPermission(INCOME_CASHFLOWS_MOVEMENT_CREATE_PERMISSION)) {
      setError(t('Немає права створювати статтю руху коштів'))
      return
    }

    const operationName = form.movementSearch.trim()

    if (!operationName) {
      return
    }

    const validationError = validateIncomeCashflowMovementName(operationName, t)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const createdMovement = await createIncomeCashflowPaymentMovement(operationName)

      if (createdMovement) {
        setPaymentMovements((current) => includeEntity(current, createdMovement))
        updateForm({
          movementSearch: getEntityName(createdMovement) || operationName,
          selectedMovementValue: getEntityValue(createdMovement),
        })
      }
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : t('Не вдалося створити статтю руху коштів'))
    } finally {
      setSaving(false)
    }
  }

  function handleSearchTypeChanged(value: string) {
    counterpartyOptionSubmitGuard.clear()
    updateForm({
      counterpartySearch: '',
      counterpartyValue: '',
      searchType: Number(value) as IncomeCounterpartySearchType,
    })
    setCounterparties([])
  }

  function handleCounterpartySubmit(value: string) {
    const counterparty = counterparties.find((item) => getEntityName(item) === value)

    if (!counterparty) {
      return
    }

    const label = getEntityName(counterparty)
    counterpartyOptionSubmitGuard.markSubmitted(label)
    setCounterparties((current) => includeEntity(current, counterparty))
    updateForm({
      counterpartySearch: label,
      counterpartyValue: getEntityValue(counterparty),
    })
  }

  function handleCounterpartySearchChanged(value: string) {
    if (counterpartyOptionSubmitGuard.consumeChange(value)) {
      updateForm({ counterpartySearch: value })
      return
    }

    if (activeCounterparty && getEntityName(activeCounterparty) === value) {
      updateForm({ counterpartySearch: value })
      return
    }

    updateForm({
      counterpartySearch: value,
      counterpartyValue: '',
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!hasPermission(createPermission)) {
      setError(t('Немає права створювати інше надходження'))
      return
    }

    const validationError = validateForm({
      activeCounterparty,
      activeMovement,
      amount: form.amount,
      counterpartySearch: form.counterpartySearch,
      isBankIncome,
      selectedCurrency,
      selectedCurrencyRegister,
      selectedOrganization,
      selectedRegister,
      t,
    }) || validateIncomeCashflowContract(
      {
        amount: form.amount,
        arrivalNumber: form.entranceNumber,
        comment: form.comment,
        date: form.date,
        paymentPurpose: form.paymentPurpose,
        time: form.time,
        vatAmount: form.vatAmount,
        vatRate: form.vatRate,
      },
      t,
    )

    if (validationError) {
      setError(validationError)
      return
    }

    const exchangeRate = resolveConversionExchangeRate({
      date: form.date,
      euroCurrency,
      euroExchangeRate,
      selectedCurrency: selectedCurrency as Currency,
      specificExchangeRate,
    })

    const payload = buildIncomePaymentOrder({
      counterparty: isBankIncome ? activeCounterparty : null,
      exchangeRate,
      form,
      selectedCurrency: selectedCurrency as Currency,
      selectedCurrencyRegister: selectedCurrencyRegister as PaymentCurrencyRegister,
      selectedMovement: activeMovement as PaymentMovement,
      selectedOrganization: selectedOrganization as Organization,
      selectedRegister: selectedRegister as PaymentRegister,
    })

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await createIncomeCashflow(payload, false)
      notifications.show({
        color: 'green',
        message: t('Прибутковий ордер створено'),
      })
      navigate(getOverlayReturnTarget(location, INCOME_CASHFLOWS_PATH).to, {
        replace: true,
        state: { mutated: true },
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося створити прибутковий ордер'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppModal
      className="income-cashflow-conversion-form-drawer income-cashflow-compact-form"
      opened
      size={960}
      title={(
        <Group className="income-cashflow-client-form__titlebar" gap="sm" justify="space-between" wrap="nowrap">
          <span className="income-cashflow-client-form__title" style={{ fontFamily: 'var(--font-mono)' }}>{title}</span>
          <div className="income-cashflow-client-form__tabs-scroll">
            <SegmentedControl
              className="income-cashflow-client-form__tabs"
              data={[
                { label: t('Каса'), value: String(PaymentRegisterType.Cash) },
                { label: t('Банк'), value: String(PaymentRegisterType.Bank) },
              ]}
              disabled={isLoading || isSaving}
              value={String(registerType)}
              onChange={handleModeChanged}
            />
          </div>
        </Group>
      )}
      onClose={closeOverlay}
    >
      <form className="income-cashflow-conversion-form" id="income-cashflow-conversion-form" onSubmit={handleSubmit}>
        <Stack gap="md">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          {isBankIncome && (
            <Stack gap="sm">
              <Text className="app-section-title" fw={600} size="sm">
                {t('Платник')}
              </Text>
              <SimpleGrid cols={{ base: 1, md: 2 }} style={{ alignItems: 'end' }}>
                <SegmentedControl
                  className="income-cashflow-client-form__tabs"
                  data={[
                    { label: t('Клієнти'), value: String(IncomeCounterpartySearchType.Client) },
                    { label: t('Постачальники'), value: String(IncomeCounterpartySearchType.Supplier) },
                    { label: t('Виробники'), value: String(IncomeCounterpartySearchType.Manufacturer) },
                  ]}
                  disabled={isLoading || isSaving}
                  style={{ alignSelf: 'end' }}
                  value={String(form.searchType)}
                  onChange={handleSearchTypeChanged}
                />
                <SearchableSelect
                  data={counterpartyOptions}
                  disabled={isLoading || isSaving}
                  label={t('Платник')}
                  placeholder={t('Почніть вводити назву')}
                  value={form.counterpartySearch}
                  onChange={handleCounterpartySearchChanged}
                  onOptionSubmit={handleCounterpartySubmit}
                />
              </SimpleGrid>
            </Stack>
          )}

          <Stack gap="sm">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Реквізити надходження')}
            </Text>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
              <AppDateInput
                className="cashflow-field-date"
                disabled={isLoading || isSaving}
                label={t('Дата')}
                required
                type="date"
                value={form.date}
                onChange={(event) => {
                  setSpecificExchangeRate(0)
                  updateForm({ date: event.currentTarget.value })
                }}
              />
              <TextInput
                className="cashflow-field-time"
                disabled={isLoading || isSaving}
                label={t('Час')}
                required
                type="time"
                value={form.time}
                onChange={(event) => updateForm({ time: event.currentTarget.value })}
              />
              <TextInput
                className="cashflow-field-number"
                disabled={isLoading || isSaving}
                label={t('Вхідний номер')}
                maxLength={INCOME_CASHFLOW_TEXT_LIMITS.arrivalNumber}
                value={form.entranceNumber}
                onChange={(event) => updateForm({ entranceNumber: event.currentTarget.value })}
              />
            </SimpleGrid>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
              <Select
                data={organizationOptions}
                disabled={isLoading || isSaving}
                label={t('Організація')}
                required
                searchable
                value={form.organizationValue || null}
                onChange={handleOrganizationChanged}
              />
              <Select
                data={registerOptions}
                disabled={!selectedOrganization || isLoading || isSaving}
                label={t('Каса / рахунок')}
                required
                searchable
                value={form.paymentRegisterValue || null}
                onChange={handleRegisterChanged}
              />
              <Select
                className="cashflow-field-currency"
                data={currencyOptions}
                disabled={!selectedRegister || isLoading || isSaving}
                label={t('Валюта')}
                required
                searchable
                value={form.selectedCurrencyValue || null}
                onChange={(value) => {
                  setSpecificExchangeRate(0)
                  updateForm({ selectedCurrencyValue: value || '' })
                }}
              />
            </SimpleGrid>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
              <NumberInput
                className="cashflow-field-amount"
                allowNegative={false}
                decimalScale={2}
                disabled={isLoading || isSaving}
                label={t('Сума')}
                min={0}
                required
                value={form.amount}
                onChange={handleAmountChanged}
              />
              <NumberInput
                className="cashflow-field-vat"
                allowNegative={false}
                decimalScale={2}
                disabled={isLoading || isSaving}
                label={t('Ставка ПДВ')}
                max={100}
                min={0}
                value={form.vatRate}
                onChange={handleVatRateChanged}
              />
              <NumberInput
                className="cashflow-field-amount"
                allowNegative={false}
                decimalScale={2}
                disabled={isLoading || isSaving}
                label={t('Сума ПДВ')}
                max={form.amount}
                min={0}
                value={form.vatAmount}
                onChange={(value) => updateForm({ vatAmount: toNumber(value) })}
              />
            </SimpleGrid>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
              <Group className="cashflow-field-article" align="flex-end" gap="xs" wrap="nowrap">
                <SearchableSelect
                  data={movementOptions}
                  disabled={isLoading || isSaving}
                  label={t('Стаття руху коштів')}
                  maxLength={INCOME_CASHFLOW_TEXT_LIMITS.movementName}
                  required
                  style={{ flex: 1 }}
                  value={form.movementSearch}
                  onChange={handleMovementSearchChanged}
                  onOptionSubmit={handleMovementSubmit}
                />
                {canCreateMovement && (
                  <Tooltip label={t('Створити статтю')} withArrow>
                    <ActionIcon
                      aria-label={t('Створити статтю')}
                      color={CREATE_ACTION_COLOR}
                      disabled={Boolean(activeMovement) || !form.movementSearch.trim() || isLoading || isSaving}
                      size={36}
                      type="button"
                      variant="outline"
                      onClick={() => void handleCreateMovement()}
                    >
                      <Plus size={17} />
                    </ActionIcon>
                  </Tooltip>
                )}
              </Group>
              <TextInput
                className="cashflow-field-purpose"
                disabled={isLoading || isSaving}
                label={t('Призначення платежу')}
                maxLength={INCOME_CASHFLOW_TEXT_LIMITS.paymentPurpose}
                value={form.paymentPurpose}
                onChange={(event) => updateForm({ paymentPurpose: event.currentTarget.value })}
              />
            </SimpleGrid>
          </Stack>

          <Stack gap="sm">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Деталі та облік')}
            </Text>
            <Textarea
              autosize
              disabled={isLoading || isSaving}
              label={t('Коментар')}
              maxLength={INCOME_CASHFLOW_TEXT_LIMITS.comment}
              maxRows={4}
              minRows={1}
              value={form.comment}
              onChange={(event) => updateForm({ comment: event.currentTarget.value })}
            />
            <Group className="income-cashflow-client-form__accounting-flags" gap="lg">
              <Checkbox
                checked={form.isManagementAccounting}
                disabled={isLoading || isSaving}
                label={t('Управлінський облік')}
                onChange={(event) => updateForm({ isManagementAccounting: event.currentTarget.checked })}
              />
              <Checkbox
                checked={form.isAccounting}
                disabled={isLoading || isSaving}
                label={t('Бухгалтерський облік')}
                onChange={(event) => updateForm({ isAccounting: event.currentTarget.checked })}
              />
            </Group>
          </Stack>
        </Stack>
      </form>
      <AppModalFooter>
        <Button color="gray" variant="default" onClick={closeOverlay}>{t('Скасувати')}</Button>

        <Button
          color={CREATE_ACTION_COLOR}
          disabled={isLoading || isSaving}
          form="income-cashflow-conversion-form"
          leftSection={<Save size={16} />}
          loading={isSaving}
          type="submit"
        >
          {t('Зберегти')}
        </Button>
      </AppModalFooter>
    </AppModal>
  )
}

function createInitialForm(): FormState {
  const now = new Date()

  return {
    amount: 0,
    comment: '',
    counterpartySearch: '',
    counterpartyValue: '',
    date: formatLocalDate(now),
    entranceNumber: '',
    isAccounting: false,
    isManagementAccounting: true,
    movementSearch: '',
    organizationValue: '',
    paymentPurpose: '',
    paymentRegisterValue: '',
    searchType: IncomeCounterpartySearchType.Client,
    selectedCurrencyValue: '',
    selectedMovementValue: '',
    time: toTimeValue(now),
    vatAmount: 0,
    vatRate: 0,
  }
}

function buildIncomePaymentOrder({
  counterparty,
  exchangeRate,
  form,
  selectedCurrency,
  selectedCurrencyRegister,
  selectedMovement,
  selectedOrganization,
  selectedRegister,
}: {
  counterparty: NamedEntity | null
  exchangeRate: number
  form: FormState
  selectedCurrency: Currency
  selectedCurrencyRegister: PaymentCurrencyRegister
  selectedMovement: PaymentMovement
  selectedOrganization: Organization
  selectedRegister: PaymentRegister
}): IncomePaymentOrder {
  const order: IncomePaymentOrder = {
    Amount: form.amount,
    ArrivalNumber: form.entranceNumber.trim(),
    Comment: form.comment.trim(),
    Currency: selectedCurrency,
    ExchangeRate: exchangeRate > 0 ? exchangeRate : undefined,
    FromDate: toIsoDateTime(form.date, form.time),
    IncomePaymentOrderType: resolveIncomePaymentOrderType(
      selectedRegister.Type,
    ),
    IsAccounting: form.isAccounting,
    IsManagementAccounting: form.isManagementAccounting,
    OperationType: IncomePaymentOperationType.OtherIncome,
    Organization: selectedOrganization,
    PaymentCurrencyRegister: selectedCurrencyRegister,
    PaymentMovementOperation: {
      PaymentMovement: selectedMovement,
    },
    PaymentPurpose: form.paymentPurpose.trim(),
    PaymentRegister: selectedRegister,
    VAT: form.vatAmount,
    VatPercent: form.vatRate,
  }

  if (counterparty) {
    if (form.searchType === IncomeCounterpartySearchType.Supplier) {
      order.SupplyOrganization = counterparty
    } else {
      order.Client = counterparty
    }
  }

  return order
}

function validateForm({
  activeCounterparty,
  activeMovement,
  amount,
  counterpartySearch,
  isBankIncome,
  selectedCurrency,
  selectedCurrencyRegister,
  selectedOrganization,
  selectedRegister,
  t,
}: {
  activeCounterparty: NamedEntity | null
  activeMovement: PaymentMovement | null
  amount: number
  counterpartySearch: string
  isBankIncome: boolean
  selectedCurrency: Currency | null
  selectedCurrencyRegister: PaymentCurrencyRegister | null
  selectedOrganization: Organization | null
  selectedRegister: PaymentRegister | null
  t: (value: string) => string
}): string | null {
  if (!selectedOrganization) {
    return t('Оберіть організацію')
  }

  if (!selectedRegister) {
    return t('Оберіть касу або рахунок')
  }

  if (!selectedCurrency || !selectedCurrencyRegister) {
    return t('Оберіть валюту')
  }

  if (isBankIncome && counterpartySearch.trim() && !activeCounterparty) {
    return t('Оберіть платника зі списку')
  }

  if (!activeMovement) {
    return t('Оберіть статтю руху коштів')
  }

  if (!amount || amount <= 0) {
    return t('Сума має бути більшою за нуль')
  }

  return null
}

function findEuroCurrency(registers: PaymentRegister[]): Currency | null {
  for (const register of registers) {
    for (const currencyRegister of register.PaymentCurrencyRegisters || []) {
      const currency = currencyRegister.Currency
      if (currency?.Code?.trim().toUpperCase() === 'EUR') {
        return currency
      }
    }
  }

  return null
}

function resolveConversionExchangeRate({
  date,
  euroCurrency,
  euroExchangeRate,
  selectedCurrency,
  specificExchangeRate,
}: {
  date: string
  euroCurrency: Currency | null
  euroExchangeRate: number
  selectedCurrency: Currency
  specificExchangeRate: number
}): number {
  const code = selectedCurrency.Code?.trim().toUpperCase() || ''

  if (code === 'EUR') {
    return 1
  }

  if (specificExchangeRate > 0) {
    return specificExchangeRate
  }

  if (
    !euroCurrency?.NetUid
    && code === 'UAH'
    && date === formatLocalDate(new Date())
    && euroExchangeRate > 0
  ) {
    return euroExchangeRate
  }

  return 0
}

function selectDefaultRegister(
  paymentRegisters: PaymentRegister[],
  organization: Organization | null,
  registerType: PaymentRegisterType,
): PaymentRegister | null {
  return paymentRegisters.find((register) => matchesRegister(register, organization, registerType)) || null
}

function matchesRegister(register: PaymentRegister, organization: Organization | null, registerType: PaymentRegisterType): boolean {
  if (Number(register.Type) !== registerType) {
    return false
  }

  if (!organization) {
    return true
  }

  return getEntityValue(register.Organization) === getEntityValue(organization) || register.OrganizationId === organization.Id
}

function getRegisterCurrencies(register?: PaymentRegister | null): Currency[] {
  const currencies: Currency[] = []

  for (const currencyRegister of register?.PaymentCurrencyRegisters || []) {
    const currency = currencyRegister.Currency

    if (currency && getEntityValue(currency)) {
      currencies.push(currency)
    }
  }

  return currencies
}

function toEntityOptions<T extends NamedEntity>(entities: T[], getLabel: (entity: T) => string | undefined = getEntityName): SelectOption[] {
  const options: SelectOption[] = []

  for (const entity of entities) {
    const value = getEntityValue(entity)

    if (!value) {
      continue
    }

    options.push({
      label: getLabel(entity) || value,
      value,
    })
  }

  return options
}

function toCurrencyOptions(register?: PaymentRegister | null): SelectOption[] {
  const options: SelectOption[] = []

  for (const currencyRegister of register?.PaymentCurrencyRegisters || []) {
    const currency = currencyRegister.Currency
    const value = getEntityValue(currency)
    const balance = typeof currencyRegister.Amount === 'number' ? ` (${moneyFormatter.format(currencyRegister.Amount)})` : ''

    if (!value) {
      continue
    }

    options.push({
      label: `${currency?.Code || currency?.Name || value}${balance}`,
      value,
    })
  }

  return options
}

function toUniqueLabels<T extends NamedEntity>(entities: T[]): string[] {
  const labels: string[] = []
  const seenLabels = new Set<string>()

  for (const entity of entities) {
    const label = getEntityName(entity)

    if (!label || seenLabels.has(label)) {
      continue
    }

    seenLabels.add(label)
    labels.push(label)
  }

  return labels
}

function includeEntity<T extends NamedEntity>(entities: T[], entity: T): T[] {
  const entityValue = getEntityValue(entity)

  if (!entityValue || entities.some((item) => getEntityValue(item) === entityValue)) {
    return entities
  }

  return [entity, ...entities]
}

function parseRegisterType(value: string | null): PaymentRegisterType {
  return value === String(PaymentRegisterType.Bank) ? PaymentRegisterType.Bank : PaymentRegisterType.Cash
}

function calculateVatAmount(amount: number, vatRate: number): number {
  if (!amount || !vatRate) {
    return 0
  }

  return Math.round((amount * vatRate * 100) / (100 + vatRate)) / 100
}

function getEntityValue(entity?: NamedEntity | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

function getEntityName(entity?: NamedEntity | null): string {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code || entity?.Number || ''
}

function toIsoDateTime(dateValue: string, timeValue: string): string {
  return formatLocalInputDateTime(dateValue, timeValue || '00:00')
}

function toTimeValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}

function toNumber(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value.replace(',', '.'))

  return Number.isFinite(parsed) ? parsed : 0
}
