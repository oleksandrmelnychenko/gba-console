import { notifications } from '@mantine/notifications'
import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { documentaryAgreementPresentation, indexDocumentaryDebt } from '../../../shared/debt/documentaryDebtAging'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { useAuth } from '../../auth/useAuth'
import {
  calculateIncomeCashflowExchange,
  createIncomeCashflow,
  createIncomeCashflowPaymentMovement,
  getIncomeCashflowClientAgreements,
  getIncomeCashflowClientDebtTotal,
  getIncomeCashflowOrganizations,
  getIncomeCashflowPaymentMovements,
  getIncomeCashflowSpecificExchangeRate,
  getIncomeCashflowSupplyOrganizationAgreements,
  searchIncomeCashflowClientPayers,
  searchIncomeCashflowCounterpartiesForOperation,
  searchIncomeCashflowPaymentMovements,
  searchIncomeCashflowPaymentRegisters,
} from '../api/incomeCashflowsApi'
import { createAutocompleteOptionSubmitGuard } from '../autocompleteOptionSubmitGuard'
import { buildIncomeCashflowCurrencyOptions } from '../incomeCashflowCurrencyOptions'
import {
  findIncomeCashflowCounterpartyByOption,
  getIncomeCashflowCounterpartyLabel,
  getIncomeCashflowCounterpartyOptions,
  getIncomeCashflowCounterpartySearchValue,
} from '../incomeCashflowCounterpartyOptions'
import { getIncomeCashflowDebtTargetValue } from '../incomeCashflowDebtTargets'
import {
  validateIncomeCashflowContract,
  validateIncomeCashflowMovementName,
} from '../incomeCashflowFormValidation'
import {
  resolveIncomeCounterpartyPayloadKind,
  selectDefaultIncomePaymentMovement,
} from '../incomeCashflowMutationPolicy'
import { createLatestRequestGuard } from '../latestRequestGuard'
import { getPaymentPurposeSuggestionScope } from '../paymentPurposeSuggestionScope'
import {
  getIncomeCreatePermissionByOperationType,
  INCOME_CASHFLOWS_MOVEMENT_CREATE_PERMISSION,
} from '../permissions'
import type {
  Client,
  ClientAgreement,
  ClientDebtTotal,
  ClientInDebt,
  Currency,
  Organization,
  OrganizationWithDefaults,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
  SupplyOrganization,
  SupplyOrganizationAgreement,
} from '../types'
import { IncomeCounterpartySearchType, IncomePaymentOperationType } from '../types'
import {
  type AgreementsLoadState,
  buildIncomePaymentOrder,
  calculateVatAmount,
  collectClientDebts,
  createInitialForm,
  currenciesMatch,
  filterClientAgreementsByOrganization,
  filterClientDebts,
  filterSupplyAgreementsByOrganization,
  type FormState,
  getEntityName,
  getEntityValue,
  getOperationOptions,
  getSearchTypeOptions,
  getTitle,
  INCOME_CASHFLOWS_PATH,
  includeEntity,
  isAmgOrganization,
  matchesRegister,
  parseOperationType,
  parseRegisterType,
  type PendingIncomeCashflowSubmission,
  pickOrganizationsByClientAgreements,
  pickOrganizationsBySupplyAgreements,
  SEARCH_DEBOUNCE_MS,
  selectDefaultClientAgreement,
  selectDefaultRegister,
  selectPreferredOrganization,
  summarizeClientDebts,
  toClientAgreementOptions,
  toEntityOptions,
  toIsoDateTime,
  toSupplyAgreementOptions,
  toUniqueLabels,
  validateDebtSelection,
  validateForm,
} from '../utils/incomeCashflowClientFormHelpers'

export function useIncomeCashflowClientFormController() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const closeOverlay = useCloseOverlay(INCOME_CASHFLOWS_PATH)
  const [searchParams] = useSearchParams()
  const registerType = parseRegisterType(searchParams.get('type'))
  const operationType = parseOperationType(searchParams.get('operationType'))
  const createPermission = getIncomeCreatePermissionByOperationType(operationType)
  const canCreateMovement = hasPermission(
    INCOME_CASHFLOWS_MOVEMENT_CREATE_PERMISSION,
  )
  const [organizations, setOrganizations] = useValueState<OrganizationWithDefaults[]>([])
  const [availableOrganizations, setAvailableOrganizations] = useValueState<OrganizationWithDefaults[]>([])
  const [paymentRegisters, setPaymentRegisters] = useValueState<PaymentRegister[]>([])
  const [paymentMovements, setPaymentMovements] = useValueState<PaymentMovement[]>([])
  const [counterparties, setCounterparties] = useValueState<Client[]>([])
  const [payerClients, setPayerClients] = useValueState<Client[]>([])
  const [selectedClient, setSelectedClient] = useValueState<Client | null>(null)
  const [selectedSupplyOrganization, setSelectedSupplyOrganization] = useValueState<SupplyOrganization | null>(null)
  const [clientAgreements, setClientAgreements] = useValueState<ClientAgreement[]>([])
  const [supplyOrganizationAgreements, setSupplyOrganizationAgreements] = useValueState<SupplyOrganizationAgreement[]>([])
  const [clientDebtTotal, setClientDebtTotal] = useValueState<ClientDebtTotal | null>(null)
  const [agreementsLoadState, setAgreementsLoadState] =
    useValueState<AgreementsLoadState>('idle')
  const [form, setForm] = useValueState<FormState>(() => createInitialForm(operationType))
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isResolvingCounterparty, setResolvingCounterparty] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [pendingSubmission, setPendingSubmission] =
    useValueState<PendingIncomeCashflowSubmission | null>(null)
  const [counterpartySelectionRequestGuard] = useState(
    () => createLatestRequestGuard<string>(),
  )
  const [counterpartyOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const [payerOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const [movementOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )

  const counterpartyPayloadKind = resolveIncomeCounterpartyPayloadKind(
    operationType,
    form.searchType,
  )
  const isSupplierSearch = counterpartyPayloadKind === 'supplier'
  const selectedOrganization = useMemo(
    () => availableOrganizations.find((organization) => getEntityValue(organization) === form.organizationValue) || null,
    [availableOrganizations, form.organizationValue],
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
  const selectedClientAgreement = useMemo(
    () => clientAgreements.find((agreement) => getEntityValue(agreement.Agreement) === form.selectedAgreementValue) || null,
    [clientAgreements, form.selectedAgreementValue],
  )
  const selectedSupplyAgreement = useMemo(
    () => supplyOrganizationAgreements.find((agreement) => getEntityValue(agreement) === form.selectedAgreementValue) || null,
    [form.selectedAgreementValue, supplyOrganizationAgreements],
  )
  const agreementCurrency = isSupplierSearch ? selectedSupplyAgreement?.Currency || null : selectedClientAgreement?.Agreement?.Currency || null
  const selectedMovement = useMemo(
    () => paymentMovements.find((movement) => getEntityValue(movement) === form.selectedMovementValue) || null,
    [form.selectedMovementValue, paymentMovements],
  )
  const activeMovement = selectedMovement
  const counterpartySearchValue = useMemo(
    () => getIncomeCashflowCounterpartySearchValue(
      counterparties,
      form.counterpartySearch,
    ),
    [counterparties, form.counterpartySearch],
  )
  const paymentPurposeSuggestionScope = getPaymentPurposeSuggestionScope({
    clientAgreementNetId: selectedClientAgreement?.NetUid,
    clientNetId: selectedClient?.NetUid,
    counterpartySearch: form.counterpartySearch,
    selectedClientAliases: selectedClient ? [getEntityName(selectedClient)] : [],
    selectedClientName: selectedClient
      ? getIncomeCashflowCounterpartyLabel(selectedClient)
      : '',
  })
  const visibleDebts = useMemo(() => {
    if (!selectedClient || !selectedClientAgreement?.Agreement) {
      return []
    }

    return filterClientDebts(selectedClient.ClientInDebts || [], selectedOrganization, selectedClientAgreement)
  }, [selectedClient, selectedClientAgreement, selectedOrganization])
  const documentaryIndex = useMemo(() => indexDocumentaryDebt(selectedClientAgreement, selectedClient), [selectedClientAgreement, selectedClient])
  const documentaryPresentation = useMemo(() => documentaryAgreementPresentation(documentaryIndex, {
    ...selectedClientAgreement, ClientId: selectedClientAgreement?.ClientId ?? selectedClient?.Id,
  }), [documentaryIndex, selectedClientAgreement, selectedClient])
  const debtSummary = useMemo(() => summarizeClientDebts(visibleDebts), [visibleDebts])
  const totalDebt = debtSummary.totalDebt
  const maxOverdueDays = debtSummary.maxOverdueDays
  const title = getTitle(operationType, registerType, t)
  const operationOptions = useMemo(() => getOperationOptions(registerType, t), [registerType, t])
  const searchTypeOptions = useMemo(() => getSearchTypeOptions(operationType, t), [operationType, t])
  const organizationOptions = useMemo(() => toEntityOptions(availableOrganizations, getOrganizationDisplayName), [availableOrganizations])
  const registerOptions = useMemo(() => toEntityOptions(filteredPaymentRegisters), [filteredPaymentRegisters])
  const currencyOptions = useMemo(
    () => buildIncomeCashflowCurrencyOptions(selectedRegister),
    [selectedRegister],
  )
  const agreementOptions = useMemo(
    () => (isSupplierSearch ? toSupplyAgreementOptions(supplyOrganizationAgreements) : toClientAgreementOptions(clientAgreements)),
    [clientAgreements, isSupplierSearch, supplyOrganizationAgreements],
  )
  const counterpartyOptions = useMemo(
    () => getIncomeCashflowCounterpartyOptions(counterparties),
    [counterparties],
  )
  const payerOptions = useMemo(() => toUniqueLabels(payerClients), [payerClients])
  const movementOptions = useMemo(() => toUniqueLabels(paymentMovements), [paymentMovements])

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      setLoading(true)
      setError(null)

      try {
        const [nextOrganizations, nextRegisters, nextMovements] = await Promise.all([
          getIncomeCashflowOrganizations(),
          searchIncomeCashflowPaymentRegisters(''),
          getIncomeCashflowPaymentMovements(),
        ])

        if (cancelled) {
          return
        }

        const defaultOrganization = (nextOrganizations[0] as OrganizationWithDefaults | undefined) || null
        const defaultRegister = selectDefaultRegister(nextRegisters, defaultOrganization, registerType)
        const defaultCurrency = defaultRegister?.PaymentCurrencyRegisters?.[0]?.Currency || null
        const defaultMovement = selectDefaultIncomePaymentMovement(
          nextMovements,
          operationType,
        )

        setOrganizations(nextOrganizations as OrganizationWithDefaults[])
        setAvailableOrganizations(nextOrganizations as OrganizationWithDefaults[])
        setPaymentRegisters(nextRegisters)
        setPaymentMovements(nextMovements)
        setForm(() => ({
          ...createInitialForm(operationType),
          isAccounting: isAmgOrganization(defaultOrganization),
          organizationValue: defaultOrganization ? getEntityValue(defaultOrganization) : '',
          paymentRegisterValue: defaultRegister ? getEntityValue(defaultRegister) : '',
          selectedCurrencyValue: defaultCurrency ? getEntityValue(defaultCurrency) : '',
          selectedMovementValue: defaultMovement ? getEntityValue(defaultMovement) : '',
          movementSearch: defaultMovement?.OperationName || '',
        }))
        setSelectedClient(null)
        setSelectedSupplyOrganization(null)
        setClientAgreements([])
        setSupplyOrganizationAgreements([])
        setClientDebtTotal(null)
        setAgreementsLoadState('idle')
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
  }, [
    operationType,
    registerType,
    setAvailableOrganizations,
    setClientAgreements,
    setClientDebtTotal,
    setError,
    setForm,
    setLoading,
    setOrganizations,
    setPaymentMovements,
    setPaymentRegisters,
    setSelectedClient,
    setSelectedSupplyOrganization,
    setAgreementsLoadState,
    setSupplyOrganizationAgreements,
    t,
  ])

  useEffect(() => {
    const value = counterpartySearchValue
    let cancelled = false
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        setCounterparties((current) => {
          const retained: Client[] = []
          if (!isSupplierSearch && selectedClient) {
            return includeEntity(retained, selectedClient)
          }
          if (isSupplierSearch && selectedSupplyOrganization) {
            return includeEntity(retained, selectedSupplyOrganization)
          }
          const matched = findIncomeCashflowCounterpartyByOption(
            current,
            form.counterpartySearch,
          )
          return matched ? includeEntity(retained, matched) : []
        })
        return
      }

      void searchIncomeCashflowCounterpartiesForOperation(
        value,
        form.searchType,
        operationType,
        controller.signal,
      )
        .then((nextCounterparties) => {
          if (!cancelled) {
            setCounterparties((current) => {
              let merged = nextCounterparties
              const matched = findIncomeCashflowCounterpartyByOption(
                current,
                form.counterpartySearch,
              )
              if (matched) {
                merged = includeEntity(merged, matched)
              }
              if (!isSupplierSearch && selectedClient) {
                merged = includeEntity(merged, selectedClient)
              } else if (isSupplierSearch && selectedSupplyOrganization) {
                merged = includeEntity(merged, selectedSupplyOrganization)
              }
              return merged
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
  }, [
    counterpartySearchValue,
    form.counterpartySearch,
    form.searchType,
    isSupplierSearch,
    operationType,
    selectedClient,
    selectedSupplyOrganization,
    setCounterparties,
  ])

  useEffect(() => {
    if (operationType !== IncomePaymentOperationType.ClientPayment) {
      return
    }

    const value = form.payerSearch.trim()
    let cancelled = false
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        setPayerClients([])
        return
      }

      void searchIncomeCashflowClientPayers(value, 'client-payment', controller.signal)
        .then((nextPayers) => {
          if (!cancelled) {
            setPayerClients(nextPayers)
          }
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      controller.abort()
      window.clearTimeout(timeoutId)
    }
  }, [form.payerSearch, operationType, setPayerClients])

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
    const fromCurrencyNetId = selectedCurrency?.NetUid
    const toCurrencyNetId = agreementCurrency?.NetUid

    if (
      !fromCurrencyNetId
      || !toCurrencyNetId
      || currenciesMatch(selectedCurrency, agreementCurrency)
    ) {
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
          setForm((current) => ({
            ...current,
            exchangeRate: nextRate > 0 ? nextRate : 0,
          }))
        }
      })
      .catch(() => {
        if (!cancelled) {
          setForm((current) => ({ ...current, exchangeRate: 0 }))
        }
      })

    return () => {
      cancelled = true
    }
  }, [agreementCurrency, form.date, form.time, selectedCurrency, setForm])

  useEffect(() => {
    const amount = form.amount
    const fromCurrencyId = selectedCurrency?.Id
    const toCurrencyId = agreementCurrency?.Id

    if (
      !amount
      || !fromCurrencyId
      || !toCurrencyId
      || currenciesMatch(selectedCurrency, agreementCurrency)
    ) {
      return
    }

    let cancelled = false

    void calculateIncomeCashflowExchange({
      amount,
      exchangeRate: form.exchangeRate || undefined,
      fromCurrencyId,
      toCurrencyId,
    })
      .then((calculation) => {
        if (!cancelled) {
          setForm((current) => ({ ...current, calculatedValue: calculation?.ConvertedAmount || 0 }))
        }
      })
      .catch(() => {
        if (!cancelled) {
          setForm((current) => ({ ...current, calculatedValue: 0 }))
        }
      })

    return () => {
      cancelled = true
    }
  }, [agreementCurrency, form.amount, form.exchangeRate, selectedCurrency, setForm])

  function updateForm(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }))
  }

  function handleRegisterTypeChanged(value: string) {
    counterpartyOptionSubmitGuard.clear()
    payerOptionSubmitGuard.clear()
    counterpartySelectionRequestGuard.invalidate()
    setResolvingCounterparty(false)
    navigate(`${INCOME_CASHFLOWS_PATH}/new/client?type=${value}&operationType=${operationType}`, {
      replace: true,
      state: location.state,
    })
  }

  function handleOperationChanged(value: string) {
    counterpartyOptionSubmitGuard.clear()
    payerOptionSubmitGuard.clear()
    counterpartySelectionRequestGuard.invalidate()
    setResolvingCounterparty(false)
    navigate(`${INCOME_CASHFLOWS_PATH}/new/client?type=${registerType}&operationType=${value}`, {
      replace: true,
      state: location.state,
    })
  }

  function handleSearchTypeChanged(value: string) {
    counterpartyOptionSubmitGuard.clear()
    payerOptionSubmitGuard.clear()
    setCounterparties([])
    setPayerClients([])
    clearCounterpartySelection({
      counterpartySearch: '',
      payerSearch: '',
      searchType: Number(value) as IncomeCounterpartySearchType,
    })
  }

  function handleCounterpartySearchChanged(value: string) {
    if (counterpartyOptionSubmitGuard.consumeChange(value)) {
      updateForm({ counterpartySearch: value })
      return
    }

    const activeCounterparty = isSupplierSearch
      ? selectedSupplyOrganization
      : selectedClient
    if (
      activeCounterparty
      && getIncomeCashflowCounterpartyLabel(activeCounterparty) === value
    ) {
      updateForm({ counterpartySearch: value })
      return
    }

    clearCounterpartySelection({
      counterpartySearch: value,
      payerSearch: '',
    })
  }

  function handlePayerSearchChanged(value: string) {
    if (payerOptionSubmitGuard.consumeChange(value)) {
      updateForm({ payerSearch: value })
      return
    }

    if (selectedClient && getEntityName(selectedClient) === value) {
      updateForm({ payerSearch: value })
      return
    }

    clearCounterpartySelection({
      counterpartySearch: '',
      payerSearch: value,
    })
  }

  function clearCounterpartySelection(patch: Partial<FormState> = {}) {
    counterpartyOptionSubmitGuard.clear()
    payerOptionSubmitGuard.clear()
    counterpartySelectionRequestGuard.invalidate()
    setResolvingCounterparty(false)
    setSelectedClient(null)
    setSelectedSupplyOrganization(null)
    setClientAgreements([])
    setSupplyOrganizationAgreements([])
    setClientDebtTotal(null)
    setAgreementsLoadState('idle')
    setAvailableOrganizations(organizations)
    setForm((current) => ({
      ...current,
      calculatedValue: 0,
      exchangeRate: 0,
      selectedAgreementValue: '',
      selectedDebtValues: [],
      ...patch,
    }))
  }

  async function handleCounterpartySubmit(value: string) {
    return runActionOnce('handleCounterpartySubmit', async () => {
      const directCounterparty = findIncomeCashflowCounterpartyByOption(
        counterparties,
        value,
      )
      const payerCounterparty = directCounterparty
        ? undefined
        : payerClients.find((item) => getEntityName(item) === value)
      const counterparty = directCounterparty || payerCounterparty

      if (!counterparty) {
        return
      }

      const payloadKind = resolveIncomeCounterpartyPayloadKind(
        operationType,
        form.searchType,
      )
      const counterpartyLabel = getIncomeCashflowCounterpartyLabel(counterparty) || value

      if (payerCounterparty) {
        payerOptionSubmitGuard.markSubmitted(value)
      }

      if (payloadKind === 'supplier') {
        counterpartyOptionSubmitGuard.markSubmitted(counterpartyLabel)
        setCounterparties((current) => includeEntity(current, counterparty))
        await selectSupplyOrganization(counterparty as SupplyOrganization, counterpartyLabel)
      } else if (payloadKind === 'client') {
        counterpartyOptionSubmitGuard.markSubmitted(counterpartyLabel)
        setCounterparties((current) => includeEntity(current, counterparty))
        await selectClient(counterparty, counterpartyLabel)
      }
    })
  }

  async function selectClient(client: Client, label: string) {
    const clientNetId = client.NetUid
    const request = counterpartySelectionRequestGuard.start(
      `client:${getEntityValue(client)}`,
    )

    setResolvingCounterparty(true)
    setAgreementsLoadState('loading')
    setError(null)
    setSelectedClient(null)
    setSelectedSupplyOrganization(null)
    setClientAgreements([])
    setSupplyOrganizationAgreements([])
    setClientDebtTotal(null)
    setForm((current) => ({
      ...current,
      calculatedValue: 0,
      counterpartySearch: label,
      exchangeRate: 0,
      selectedAgreementValue: '',
      selectedDebtValues: [],
    }))

    try {
      const [nextAgreements, nextDebtTotal] = await Promise.all([
        clientNetId
          ? getIncomeCashflowClientAgreements(clientNetId)
          : Promise.resolve(client.ClientAgreements || []),
        clientNetId ? getIncomeCashflowClientDebtTotal(clientNetId).catch(() => null) : Promise.resolve(null),
      ])

      if (!counterpartySelectionRequestGuard.isCurrent(request)) {
        return
      }

      const debts = collectClientDebts(client, nextAgreements)
      const nextOrganizations = pickOrganizationsByClientAgreements(organizations, nextAgreements)
      const organizationCandidates = nextOrganizations.length ? nextOrganizations : organizations
      const nextOrganization = selectPreferredOrganization(
        organizationCandidates,
        form.organizationValue,
      )
      const nextClientAgreements = nextOrganization ? filterClientAgreementsByOrganization(nextAgreements, nextOrganization) : nextAgreements
      const nextAgreement = selectDefaultClientAgreement(nextClientAgreements)
      const nextRegister = selectDefaultRegister(paymentRegisters, nextOrganization, registerType)
      const nextCurrency = nextRegister?.PaymentCurrencyRegisters?.[0]?.Currency || null

      setSelectedClient({
        ...client,
        ClientAgreements: nextAgreements,
        ClientInDebts: debts,
      })
      setSelectedSupplyOrganization(null)
      setClientAgreements(nextClientAgreements)
      setSupplyOrganizationAgreements([])
      setAvailableOrganizations(nextOrganizations.length ? nextOrganizations : organizations)
      setClientDebtTotal(nextDebtTotal)
      setAgreementsLoadState('loaded')
      setForm((current) => ({
        ...current,
        calculatedValue: 0,
        counterpartySearch: label,
        exchangeRate: 0,
        isAccounting: isAmgOrganization(nextOrganization),
        organizationValue: nextOrganization ? getEntityValue(nextOrganization) : '',
        paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
        selectedAgreementValue: nextAgreement?.Agreement ? getEntityValue(nextAgreement.Agreement) : '',
        selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
        selectedDebtValues: [],
      }))
    } catch (selectError) {
      if (counterpartySelectionRequestGuard.isCurrent(request)) {
        setAgreementsLoadState('failed')
        setError(selectError instanceof Error ? selectError.message : t('Не вдалося завантажити контрагента'))
      }
    } finally {
      if (counterpartySelectionRequestGuard.finish(request)) {
        setResolvingCounterparty(false)
      }
    }
  }

  async function selectSupplyOrganization(supplyOrganization: SupplyOrganization, label: string) {
    const request = counterpartySelectionRequestGuard.start(
      `supplier:${getEntityValue(supplyOrganization)}`,
    )

    setResolvingCounterparty(true)
    setAgreementsLoadState('loading')
    setError(null)
    setSelectedClient(null)
    setSelectedSupplyOrganization(null)
    setClientAgreements([])
    setSupplyOrganizationAgreements([])
    setClientDebtTotal(null)
    setForm((current) => ({
      ...current,
      calculatedValue: 0,
      counterpartySearch: label,
      exchangeRate: 0,
      selectedAgreementValue: '',
      selectedDebtValues: [],
    }))

    try {
      const nextAgreements = supplyOrganization.Id
        ? await getIncomeCashflowSupplyOrganizationAgreements(supplyOrganization.Id)
        : supplyOrganization.SupplyOrganizationAgreements || []

      if (!counterpartySelectionRequestGuard.isCurrent(request)) {
        return
      }

      const nextOrganizations = pickOrganizationsBySupplyAgreements(organizations, nextAgreements)
      const organizationCandidates = nextOrganizations.length ? nextOrganizations : organizations
      const nextOrganization = selectPreferredOrganization(
        organizationCandidates,
        form.organizationValue,
      )
      const nextSupplyAgreements = nextOrganization ? filterSupplyAgreementsByOrganization(nextAgreements, nextOrganization) : nextAgreements
      const nextAgreement = nextSupplyAgreements[0] || null
      const nextRegister = selectDefaultRegister(paymentRegisters, nextOrganization, registerType)
      const nextCurrency = nextRegister?.PaymentCurrencyRegisters?.[0]?.Currency || null

      setSelectedSupplyOrganization({
        ...supplyOrganization,
        SupplyOrganizationAgreements: nextAgreements,
      })
      setSelectedClient(null)
      setClientAgreements([])
      setSupplyOrganizationAgreements(nextSupplyAgreements)
      setAvailableOrganizations(nextOrganizations.length ? nextOrganizations : organizations)
      setClientDebtTotal(null)
      setAgreementsLoadState('loaded')
      setForm((current) => ({
        ...current,
        calculatedValue: 0,
        counterpartySearch: label,
        exchangeRate: 0,
        isAccounting: isAmgOrganization(nextOrganization),
        organizationValue: nextOrganization ? getEntityValue(nextOrganization) : '',
        paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
        selectedAgreementValue: nextAgreement ? getEntityValue(nextAgreement) : '',
        selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
        selectedDebtValues: [],
      }))
    } catch (selectError) {
      if (counterpartySelectionRequestGuard.isCurrent(request)) {
        setAgreementsLoadState('failed')
        setError(selectError instanceof Error ? selectError.message : t('Не вдалося завантажити постачальника'))
      }
    } finally {
      if (counterpartySelectionRequestGuard.finish(request)) {
        setResolvingCounterparty(false)
      }
    }
  }

  function handleOrganizationChanged(value: string | null) {
    const organization = availableOrganizations.find((item) => getEntityValue(item) === value) || null
    const nextRegister = selectDefaultRegister(paymentRegisters, organization, registerType)
    const nextCurrency = nextRegister?.PaymentCurrencyRegisters?.[0]?.Currency || null

    if (isSupplierSearch) {
      const nextAgreements = organization ? filterSupplyAgreementsByOrganization(selectedSupplyOrganization?.SupplyOrganizationAgreements || [], organization) : []
      const nextAgreement = nextAgreements[0] || null

      setSupplyOrganizationAgreements(nextAgreements)
      updateForm({
        calculatedValue: 0,
        exchangeRate: 0,
        isAccounting: isAmgOrganization(organization),
        organizationValue: value || '',
        paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
        selectedAgreementValue: nextAgreement ? getEntityValue(nextAgreement) : '',
        selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
      })
      return
    }

    const sourceAgreements = selectedClient?.ClientAgreements || clientAgreements
    const nextClientAgreements = organization ? filterClientAgreementsByOrganization(sourceAgreements, organization) : []
    const nextAgreement = selectDefaultClientAgreement(nextClientAgreements)

    setClientAgreements(nextClientAgreements)
    updateForm({
      calculatedValue: 0,
      exchangeRate: 0,
      isAccounting: isAmgOrganization(organization),
      organizationValue: value || '',
      paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
      selectedAgreementValue: nextAgreement?.Agreement ? getEntityValue(nextAgreement.Agreement) : '',
      selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
      selectedDebtValues: [],
    })
  }

  function handleRegisterChanged(value: string | null) {
    const register = paymentRegisters.find((item) => getEntityValue(item) === value) || null
    const currency = register?.PaymentCurrencyRegisters?.[0]?.Currency || null

    updateForm({
      calculatedValue: 0,
      exchangeRate: 0,
      paymentRegisterValue: value || '',
      selectedCurrencyValue: currency ? getEntityValue(currency) : '',
    })
  }

  function handleAgreementChanged(value: string | null) {
    if (isSupplierSearch) {
      updateForm({
        calculatedValue: 0,
        exchangeRate: 0,
        selectedAgreementValue: value || '',
      })
      return
    }

    updateForm({
      calculatedValue: 0,
      exchangeRate: 0,
      selectedAgreementValue: value || '',
      selectedDebtValues: [],
    })
  }

  function handleAmountChanged(value: string | number) {
    const amount = Number(value) || 0

    updateForm({
      amount,
      ...(amount <= 0 ? { calculatedValue: 0 } : {}),
      vatAmount: calculateVatAmount(amount, form.vatRate),
    })
  }

  function handleVatRateChanged(value: string | number) {
    const vatRate = Number(value) || 0

    updateForm({
      vatAmount: calculateVatAmount(form.amount, vatRate),
      vatRate,
    })
  }

  function handleDebtChecked(debt: ClientInDebt, checked: boolean) {
    const debtValue = getIncomeCashflowDebtTargetValue(debt)
    const selectedDebtValues = checked
      ? Array.from(new Set([...form.selectedDebtValues, debtValue]))
      : form.selectedDebtValues.filter((value) => value !== debtValue)

    updateForm({
      selectedDebtValues,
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    return runActionOnce('handleSubmit', async () => {
      if (!hasPermission(createPermission)) {
        setError(t('Немає права створювати цей прибутковий ордер'))
        return
      }

      const paymentAmountInDebtCurrency = currenciesMatch(
        selectedCurrency,
        agreementCurrency,
      )
        ? form.amount
        : null

      const validationError = validateForm({
        activeMovement,
        agreementsLoadState,
        amount: form.amount,
        operationType,
        searchType: form.searchType,
        selectedClient,
        selectedClientAgreement,
        selectedCurrency,
        selectedOrganization,
        selectedRegister,
        selectedSupplyAgreement,
        selectedSupplyOrganization,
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
      ) || validateDebtSelection({
        autoAllocate: form.autoAllocate,
        operationType,
        paymentAmountInDebtCurrency,
        selectedDebtValues: form.selectedDebtValues,
        t,
        visibleDebts,
      })

      if (validationError) {
        setError(validationError)
        return
      }

      const payload = buildIncomePaymentOrder({
        debts: visibleDebts,
        form,
        counterpartyPayloadKind,
        operationType,
        paymentAmountInDebtCurrency,
        registerType,
        selectedClient,
        selectedClientAgreement,
        selectedCurrency: selectedCurrency as Currency,
        selectedCurrencyRegister: selectedCurrencyRegister as PaymentCurrencyRegister,
        selectedMovement: activeMovement as PaymentMovement,
        selectedOrganization: selectedOrganization as Organization,
        selectedRegister: selectedRegister as PaymentRegister,
        selectedSupplyAgreement,
        selectedSupplyOrganization,
      })

      setError(null)
      setPendingSubmission({
        autoAllocate:
          operationType === IncomePaymentOperationType.ClientPayment &&
          form.autoAllocate,
        payload,
      })
    })
  }

  async function confirmSubmission() {
    if (!pendingSubmission || isSaving) {
      return
    }

    const submission = pendingSubmission
    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await createIncomeCashflow(submission.payload, submission.autoAllocate)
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
      setPendingSubmission(null)
    }
  }

  return {
    activeMovement,
    agreementCurrency,
    agreementOptions,
    canCreateMovement,
    clientDebtTotal,
    closeOverlay,
    confirmSubmission,
    counterpartyOptions,
    currencyOptions,
    documentaryIndex,
    documentaryPresentation,
    error,
    form,
    handleAgreementChanged,
    handleAmountChanged,
    handleCounterpartySearchChanged,
    handleCounterpartySubmit,
    handleCreateMovement,
    handleDebtChecked,
    handleMovementSearchChanged,
    handleMovementSubmit,
    handleOperationChanged,
    handleOrganizationChanged,
    handlePayerSearchChanged,
    handleRegisterChanged,
    handleRegisterTypeChanged,
    handleSearchTypeChanged,
    handleSubmit,
    handleVatRateChanged,
    isLoading,
    isResolvingCounterparty,
    isSaving,
    isSupplierSearch,
    maxOverdueDays,
    movementOptions,
    operationOptions,
    operationType,
    organizationOptions,
    payerOptions,
    paymentPurposeSuggestionScope,
    pendingSubmission,
    registerOptions,
    registerType,
    searchTypeOptions,
    selectedClient,
    selectedClientAgreement,
    selectedCurrency,
    selectedOrganization,
    selectedRegister,
    setPendingSubmission,
    title,
    totalDebt,
    updateForm,
    visibleDebts,
  }
}
