import { documentaryAgreementPresentation, indexDocumentaryDebt } from '../../../shared/debt/documentaryDebtAging'
import { DocumentaryDebtNotice } from '../../../shared/debt/DocumentaryDebtNotice'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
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
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  calculateIncomeCashflowExchange,
  createIncomeCashflowPaymentMovementForAccounting,
  createOnlineShopIncomeCashflow,
  getIncomeCashflowPaymentMovements,
  getIncomeCashflowRetailClients,
  getIncomeCashflowRetailClientAgreements,
  getIncomeCashflowRetailClientSales,
  getIncomeCashflowSpecificExchangeRate,
  searchIncomeCashflowPaymentMovements,
  searchIncomeCashflowPaymentRegisters,
  searchIncomeCashflowRetailClients,
} from '../api/incomeCashflowsApi'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import type {
  Client,
  ClientAgreement,
  ClientInDebt,
  Currency,
  Organization,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
  RetailClient,
  Sale,
} from '../types'
import { IncomePaymentOperationType } from '../types'
import { selectDefaultIncomePaymentMovement } from '../incomeCashflowMutationPolicy'
import { getIncomeCashflowDebtTargetValue, selectIncomeCashflowDebtTargets } from '../incomeCashflowDebtTargets'
import {
  INCOME_CASHFLOW_TEXT_LIMITS,
  validateIncomeCashflowContract,
  validateIncomeCashflowMovementName,
} from '../incomeCashflowFormValidation'
import { createLatestRequestGuard } from '../latestRequestGuard'
import { createAutocompleteOptionSubmitGuard } from '../autocompleteOptionSubmitGuard'
import { isSelectedShopPaymentRegister } from '../shopPaymentRegisters'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { IncomeCashflowShopDebtTable } from './IncomeCashflowShopDebtTable'
import {
  type ApplyRetailAgreementsParams,
  buildIncomePaymentOrder,
  collectClientDebts,
  collectOrganizations,
  createExchangeCalculationKey,
  createInitialForm,
  currenciesMatch,
  type ExchangeCalculationState,
  filterClientAgreementsByOrganization,
  filterClientDebts,
  filterUnallocatedShopSales,
  formatMoney,
  type FormState,
  getDebtDocumentNumber,
  getDebtValuesBySaleId,
  getEntityName,
  getEntityValue,
  getRetailClientLabel,
  getShopSaleOutstandingAmount,
  type IncomeCashflowShopDrawerProps,
  includeEntity,
  matchesClientAgreementRouteId,
  matchesDebtSaleId,
  matchesRegister,
  parsePositiveEntityId,
  readDebtTotal,
  readPaymentClient,
  resolveCalculatedValue,
  SEARCH_DEBOUNCE_MS,
  selectClientAgreement,
  selectDefaultClientAgreement,
  selectDefaultRegister,
  toClientAgreementOptions,
  toClientInvoiceOptions,
  toCurrencyOptions,
  toEntityOptions,
  toIsoDateTime,
  toNumber,
  toRetailClientLabels,
  toShopSaleOptions,
  toUniqueLabels,
  validateClientInvoiceSelection,
  validateDebtSelection,
  validateForm,
} from '../utils/incomeCashflowShopDrawerHelpers'
import '../pages/income-cashflows-page.css'

export function IncomeCashflowShopDrawer(props: IncomeCashflowShopDrawerProps) {
  return (
    <PermissionGate
      permissionKey={PermissionKeys.OnlineShopPayment.IncomeOrder.Create}
      fallback={<IncomeCashflowShopPermissionDenied />}
    >
      <IncomeCashflowShopFormPageContent {...props} />
    </PermissionGate>
  )
}

function IncomeCashflowShopPermissionDenied() {
  const { t } = useI18n()

  return <Text c="red" p="md">{t('Доступ заборонено')}</Text>
}

function IncomeCashflowShopFormPageContent({ searchParams, onClose, onSaved }: IncomeCashflowShopDrawerProps) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const retailClientId = searchParams.get('retailClientId') || ''
  const saleId = searchParams.get('saleId') || ''
  const agreementId = searchParams.get('caId') || ''
  const queryAmount = toNumber(searchParams.get('sum') || '')

  const [paymentRegisters, setPaymentRegisters] = useValueState<PaymentRegister[]>([])
  const [paymentMovements, setPaymentMovements] = useValueState<PaymentMovement[]>([])
  const [retailClients, setRetailClients] = useValueState<RetailClient[]>([])
  const [selectedRetailClient, setSelectedRetailClient] = useValueState<RetailClient | null>(null)
  const [retailAgreements, setRetailAgreements] = useValueState<ClientAgreement[]>([])
  const [retailSales, setRetailSales] = useValueState<Sale[]>([])
  const [form, setForm] = useValueState<FormState>(() => createInitialForm(queryAmount))
  const [exchangeCalculation, setExchangeCalculation] = useValueState<ExchangeCalculationState | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isResolvingClient, setResolvingClient] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [retailClientSelectionRequestGuard] = useState(
    () => createLatestRequestGuard<string>(),
  )
  const [retailClientOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const [clientInvoiceOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const [movementOptionSubmitGuard] = useState(
    createAutocompleteOptionSubmitGuard,
  )
  const canCreateMovement = hasPermission(
    PermissionKeys.FinancialAdministration.CashflowArticles.Article.Create,
  )

  const organizations = useMemo(() => collectOrganizations(retailAgreements), [retailAgreements])
  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityValue(organization) === form.organizationValue) || null,
    [form.organizationValue, organizations],
  )
  const filteredPaymentRegisters = useMemo(
    () => paymentRegisters.filter((register) => matchesRegister(register, selectedOrganization)),
    [paymentRegisters, selectedOrganization],
  )
  const selectedRegister = useMemo(
    () => filteredPaymentRegisters.find((register) => getEntityValue(register) === form.paymentRegisterValue) || null,
    [filteredPaymentRegisters, form.paymentRegisterValue],
  )
  const selectedCurrencyRegister = useMemo(
    () =>
      (selectedRegister?.PaymentCurrencyRegisters || []).find(
        (currencyRegister) => getEntityValue(currencyRegister.Currency) === form.selectedCurrencyValue,
      ) || null,
    [form.selectedCurrencyValue, selectedRegister],
  )
  const selectedCurrency = selectedCurrencyRegister?.Currency || null
  const organizationAgreements = useMemo(
    () => (selectedOrganization ? filterClientAgreementsByOrganization(retailAgreements, selectedOrganization) : []),
    [retailAgreements, selectedOrganization],
  )
  const selectedAgreement = useMemo(
    () => organizationAgreements.find((agreement) => getEntityValue(agreement.Agreement) === form.selectedAgreementValue) || null,
    [form.selectedAgreementValue, organizationAgreements],
  )
  const selectedAgreementCurrency = selectedAgreement?.Agreement?.Currency || null
  const selectedPaymentClient = useMemo(
    () => selectedAgreement?.Client || selectedAgreement?.Agreement?.Client || selectedRetailClient?.Client || null,
    [selectedAgreement, selectedRetailClient],
  )
  const documentaryIndex = useMemo(() => indexDocumentaryDebt(selectedAgreement, selectedPaymentClient), [selectedAgreement, selectedPaymentClient])
  const documentaryPresentation = useMemo(() => documentaryAgreementPresentation(documentaryIndex, {
    ...selectedAgreement, ClientId: selectedAgreement?.ClientId ?? selectedPaymentClient?.Id,
  }), [documentaryIndex, selectedAgreement, selectedPaymentClient])
  const allClientDebts = useMemo(
    () => collectClientDebts(selectedPaymentClient, retailAgreements),
    [retailAgreements, selectedPaymentClient],
  )
  const visibleDebts = useMemo(
    () => filterClientDebts(allClientDebts, selectedOrganization, selectedAgreement),
    [allClientDebts, selectedAgreement, selectedOrganization],
  )
  const selectedMovement = useMemo(
    () => paymentMovements.find((movement) => getEntityValue(movement) === form.selectedMovementValue) || null,
    [form.selectedMovementValue, paymentMovements],
  )
  const activeMovement = selectedMovement
  const organizationOptions = useMemo(() => toEntityOptions(organizations, getOrganizationDisplayName), [organizations])
  const registerOptions = useMemo(() => toEntityOptions(filteredPaymentRegisters), [filteredPaymentRegisters])
  const currencyOptions = useMemo(() => toCurrencyOptions(selectedRegister), [selectedRegister])
  const agreementOptions = useMemo(() => toClientAgreementOptions(organizationAgreements), [organizationAgreements])
  const movementOptions = useMemo(() => toUniqueLabels(paymentMovements), [paymentMovements])
  const retailClientOptions = useMemo(() => toRetailClientLabels(retailClients), [retailClients])
  const clientInvoiceOptions = useMemo(() => toClientInvoiceOptions(visibleDebts), [visibleDebts])
  const shopSales = useMemo(
    () => filterUnallocatedShopSales(retailSales, selectedAgreement, visibleDebts),
    [retailSales, selectedAgreement, visibleDebts],
  )
  const shopSaleOptions = useMemo(() => toShopSaleOptions(shopSales), [shopSales])
  const debtTotal = useMemo(() => visibleDebts.reduce((sum, debt) => sum + readDebtTotal(debt), 0), [visibleDebts])
  const exchangeCalculationKey = createExchangeCalculationKey({
    amount: form.amount,
    exchangeRate: form.exchangeRate,
    fromCurrencyId: selectedCurrency?.Id,
    toCurrencyId: selectedAgreementCurrency?.Id,
  })
  const calculatedValue = resolveCalculatedValue({
    amount: form.amount,
    calculation: exchangeCalculation,
    calculationKey: exchangeCalculationKey,
    fromCurrencyId: selectedCurrency?.Id,
    toCurrencyId: selectedAgreementCurrency?.Id,
  })
  const linkedSaleId = matchesClientAgreementRouteId(
    selectedAgreement,
    agreementId,
  )
    ? saleId
    : ''

  const applyRetailAgreements = useCallback(
    ({
      agreements,
      amount,
      autoAllocate,
      paymentRegisters: nextPaymentRegisters,
      retailClient,
      sales,
      selectedAgreementId,
      selectedSaleId,
    }: ApplyRetailAgreementsParams) => {
      const hasLinkedPaymentContext = Boolean(selectedAgreementId || selectedSaleId)
      const nextAgreement = hasLinkedPaymentContext
        ? selectClientAgreement(agreements, selectedAgreementId, selectedSaleId)
        : null
      const nextOrganization = nextAgreement?.Agreement?.Organization || null
      const nextRegister = hasLinkedPaymentContext
        ? selectDefaultRegister(nextPaymentRegisters, nextOrganization, true)
        : null
      const nextCurrency = nextRegister?.PaymentCurrencyRegisters?.[0]?.Currency || null
      const nextDebts = filterClientDebts(collectClientDebts(readPaymentClient(nextAgreement, retailClient), agreements), nextOrganization, nextAgreement)
      const nextSelectedDebtValues = selectedSaleId ? getDebtValuesBySaleId(nextDebts, selectedSaleId) : []
      const nextSelectedDebt = selectedSaleId
        ? nextDebts.find((debt) => matchesDebtSaleId(debt, selectedSaleId)) || null
        : null
      const nextSelectedShopSaleValue = selectedSaleId && !nextSelectedDebt
        ? String(parsePositiveEntityId(selectedSaleId) || '')
        : ''

      setRetailAgreements(agreements)
      setRetailSales(sales)
      setSelectedRetailClient(retailClient || null)
      setForm((current) => ({
        ...current,
        amount: amount || current.amount,
        autoAllocate: Boolean(autoAllocate),
        clientInvoiceSearch: nextSelectedDebt ? getDebtDocumentNumber(nextSelectedDebt) : '',
        exchangeRate: 0,
        organizationValue: nextOrganization ? getEntityValue(nextOrganization) : '',
        paymentRegisterValue: nextRegister ? getEntityValue(nextRegister) : '',
        retailClientSearch: retailClient ? getRetailClientLabel(retailClient) : current.retailClientSearch || retailClientId,
        selectedAgreementValue: nextAgreement?.Agreement ? getEntityValue(nextAgreement.Agreement) : '',
        selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
        selectedDebtValues: nextSelectedDebtValues,
        selectedRetailClientValue: retailClient ? getEntityValue(retailClient) : current.selectedRetailClientValue || retailClientId,
        selectedShopSaleValue: nextSelectedShopSaleValue,
      }))
    },
    [retailClientId, setForm, setRetailAgreements, setRetailSales, setSelectedRetailClient],
  )

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      setLoading(true)
      setError(null)

      try {
        const [allRegisters, nextMovements, nextRetailClients] = await Promise.all([
          searchIncomeCashflowPaymentRegisters(''),
          getIncomeCashflowPaymentMovements(),
          getIncomeCashflowRetailClients().catch(() => []),
        ])

        if (cancelled) {
          return
        }

        const nextRegisters = allRegisters.filter(isSelectedShopPaymentRegister)

        const defaultMovement = selectDefaultIncomePaymentMovement(
          nextMovements,
          IncomePaymentOperationType.ClientPayment,
        )

        setPaymentRegisters(nextRegisters)
        setPaymentMovements(nextMovements)
        setRetailClients(nextRetailClients)
        setForm((current) => ({
          ...current,
          movementSearch: defaultMovement?.OperationName || '',
          selectedMovementValue: defaultMovement ? getEntityValue(defaultMovement) : '',
        }))

        if (retailClientId) {
          const [agreements, sales] = await Promise.all([
            getIncomeCashflowRetailClientAgreements(retailClientId),
            getIncomeCashflowRetailClientSales(retailClientId),
          ])
          const retailClient = nextRetailClients.find(
            (client) => getEntityValue(client) === retailClientId,
          ) || null

          if (!cancelled) {
            applyRetailAgreements({
              agreements,
              amount: queryAmount,
              autoAllocate: Boolean(saleId),
              paymentRegisters: nextRegisters,
              retailClient,
              sales,
              selectedAgreementId: agreementId,
              selectedSaleId: saleId,
            })
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані для оплати магазину'))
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
    agreementId,
    queryAmount,
    retailClientId,
    saleId,
    applyRetailAgreements,
    setError,
    setForm,
    setLoading,
    setPaymentMovements,
    setPaymentRegisters,
    setRetailClients,
    t,
  ])

  useEffect(() => {
    const value = form.retailClientSearch.trim()
    let cancelled = false
    const timeoutId = window.setTimeout(() => {
      if (!value || getRetailClientLabel(selectedRetailClient) === value) {
        return
      }

      void searchIncomeCashflowRetailClients(value)
        .then((nextClients) => {
          if (!cancelled) {
            setRetailClients(nextClients)
          }
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
    }
  }, [form.retailClientSearch, selectedRetailClient, setRetailClients])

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
    const toCurrencyNetId = selectedAgreementCurrency?.NetUid

    if (
      !fromCurrencyNetId
      || !toCurrencyNetId
      || currenciesMatch(selectedCurrency, selectedAgreementCurrency)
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
  }, [form.date, form.time, selectedAgreementCurrency, selectedCurrency, setForm])

  useEffect(() => {
    const amount = form.amount
    const fromCurrencyId = selectedCurrency?.Id
    const toCurrencyId = selectedAgreementCurrency?.Id

    if (!amount || !fromCurrencyId || !toCurrencyId || fromCurrencyId === toCurrencyId) {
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
          setExchangeCalculation({
            key: exchangeCalculationKey,
            value: calculation?.ConvertedAmount || 0,
          })
        }
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [
    exchangeCalculationKey,
    form.amount,
    form.exchangeRate,
    selectedAgreementCurrency?.Id,
    selectedCurrency?.Id,
    setExchangeCalculation,
  ])

  function updateForm(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }))
  }

  function handleRetailClientSearchChanged(value: string) {
    if (retailClientOptionSubmitGuard.consumeChange(value)) {
      updateForm({ retailClientSearch: value })
      return
    }

    if (selectedRetailClient && getRetailClientLabel(selectedRetailClient) === value) {
      updateForm({ retailClientSearch: value })
      return
    }

    retailClientSelectionRequestGuard.invalidate()
    setResolvingClient(false)
    setSelectedRetailClient(null)
    setRetailAgreements([])
    setRetailSales([])
    setForm((current) => ({
      ...current,
      clientInvoiceSearch: '',
      exchangeRate: 0,
      organizationValue: '',
      paymentRegisterValue: '',
      retailClientSearch: value,
      selectedAgreementValue: '',
      selectedCurrencyValue: '',
      selectedDebtValues: [],
      selectedRetailClientValue: '',
      selectedShopSaleValue: '',
    }))
  }

  async function loadRetailAgreements(netId: string, retailClient: RetailClient | null) {
    if (!netId) {
      return
    }

    const request =
      retailClientSelectionRequestGuard.start(netId)

    setResolvingClient(true)
    setError(null)
    setSelectedRetailClient(retailClient)
    setRetailAgreements([])
    setRetailSales([])
    setForm((current) => ({
      ...current,
      clientInvoiceSearch: '',
      exchangeRate: 0,
      organizationValue: '',
      paymentRegisterValue: '',
      selectedAgreementValue: '',
      selectedCurrencyValue: '',
      selectedDebtValues: [],
      selectedShopSaleValue: '',
    }))

    try {
      const [agreements, sales] = await Promise.all([
        getIncomeCashflowRetailClientAgreements(netId),
        getIncomeCashflowRetailClientSales(netId),
      ])

      if (retailClientSelectionRequestGuard.isCurrent(request)) {
        applyRetailAgreements({
          agreements,
          paymentRegisters,
          retailClient,
          sales,
        })
      }
    } catch (loadError) {
      if (retailClientSelectionRequestGuard.isCurrent(request)) {
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити договори retail-клієнта'))
      }
    } finally {
      if (retailClientSelectionRequestGuard.finish(request)) {
        setResolvingClient(false)
      }
    }
  }

  function handleRetailClientSubmit(value: string) {
    const retailClient = retailClients.find((client) => getRetailClientLabel(client) === value) || null
    const netId = getEntityValue(retailClient)

    if (!retailClient || !netId) {
      return
    }

    const label = getRetailClientLabel(retailClient)
    retailClientOptionSubmitGuard.markSubmitted(label)
    setRetailClients((current) => includeEntity(current, retailClient))
    updateForm({
      retailClientSearch: label,
      selectedRetailClientValue: netId,
    })
    void loadRetailAgreements(netId, retailClient)
  }

  function handleOrganizationChanged(value: string | null) {
    const organization = organizations.find((item) => getEntityValue(item) === value) || null
    const agreements = organization ? filterClientAgreementsByOrganization(retailAgreements, organization) : []
    const agreement = selectDefaultClientAgreement(agreements)

    updateForm({
      clientInvoiceSearch: '',
      exchangeRate: 0,
      organizationValue: value || '',
      paymentRegisterValue: '',
      selectedAgreementValue: agreement?.Agreement ? getEntityValue(agreement.Agreement) : '',
      selectedCurrencyValue: '',
      selectedDebtValues: [],
      selectedShopSaleValue: '',
    })
  }

  function handleRegisterChanged(value: string | null) {
    const register = filteredPaymentRegisters.find((item) => getEntityValue(item) === value) || null
    const currency = register?.PaymentCurrencyRegisters?.[0]?.Currency || null

    updateForm({
      exchangeRate: 0,
      paymentRegisterValue: value || '',
      selectedCurrencyValue: currency ? getEntityValue(currency) : '',
    })
  }

  function handleAgreementChanged(value: string | null) {
    updateForm({
      clientInvoiceSearch: '',
      exchangeRate: 0,
      selectedAgreementValue: value || '',
      selectedDebtValues: [],
      selectedShopSaleValue: '',
    })
  }

  function handleAmountChanged(value: string | number) {
    updateForm({ amount: toNumber(value) })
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
    if (!hasPermission(PermissionKeys.FinancialAdministration.CashflowArticles.Article.Create)) {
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
      const createdMovement = await createIncomeCashflowPaymentMovementForAccounting(operationName)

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

  function handleDebtChecked(debt: ClientInDebt, checked: boolean) {
    const debtValue = getIncomeCashflowDebtTargetValue(debt)

    setForm((current) => {
      const selectedDebtValues = checked
        ? Array.from(new Set([...current.selectedDebtValues, debtValue]))
        : current.selectedDebtValues.filter((value) => value !== debtValue)
      const selectedDebts = selectIncomeCashflowDebtTargets(
        visibleDebts,
        selectedDebtValues,
      )

      return {
        ...current,
        amount: currenciesMatch(selectedCurrency, selectedAgreementCurrency)
          ? selectedDebts.reduce(
              (total, selectedDebt) => total + readDebtTotal(selectedDebt),
              0,
            )
          : current.amount,
        clientInvoiceSearch: selectedDebts.length === 1
          ? getDebtDocumentNumber(selectedDebts[0])
          : '',
        selectedDebtValues,
        selectedShopSaleValue: '',
      }
    })
  }

  function handleClientInvoiceSearchChanged(value: string) {
    if (clientInvoiceOptionSubmitGuard.consumeChange(value)) {
      updateForm({ clientInvoiceSearch: value })
      return
    }

    setForm((current) => {
      if (current.selectedDebtValues.length === 1) {
        const selectedDebt = selectIncomeCashflowDebtTargets(
          visibleDebts,
          current.selectedDebtValues,
        )[0]
        if (selectedDebt && getDebtDocumentNumber(selectedDebt) === value) {
          return {
            ...current,
            clientInvoiceSearch: value,
          }
        }
      }

      return {
        ...current,
        clientInvoiceSearch: value,
        selectedDebtValues: [],
        selectedShopSaleValue: '',
      }
    })
  }

  function handleClientInvoiceSubmit(value: string) {
    const debt = visibleDebts.find(
      (item) => getIncomeCashflowDebtTargetValue(item) === value,
    )

    if (!debt) {
      return
    }

    const invoiceLabel = getDebtDocumentNumber(debt)
    clientInvoiceOptionSubmitGuard.markSubmitted(invoiceLabel)
    updateForm({
      amount: currenciesMatch(selectedCurrency, selectedAgreementCurrency)
        ? readDebtTotal(debt)
        : form.amount,
      autoAllocate: false,
      clientInvoiceSearch: invoiceLabel,
      selectedDebtValues: [getIncomeCashflowDebtTargetValue(debt)],
      selectedShopSaleValue: '',
    })
  }

  function handleShopSaleChanged(value: string | null) {
    const sale = shopSales.find((item) => String(item.Id || '') === value) || null
    const outstandingAmount = sale ? getShopSaleOutstandingAmount(sale) : 0

    updateForm({
      amount: sale && outstandingAmount > 0 ? outstandingAmount : form.amount,
      autoAllocate: false,
      clientInvoiceSearch: '',
      selectedDebtValues: [],
      selectedShopSaleValue: sale ? String(sale.Id) : '',
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!hasPermission(PermissionKeys.OnlineShopPayment.IncomeOrder.Create)) {
      return
    }

    const validationError = validateForm({
      activeMovement,
      amount: form.amount,
      selectedAgreement,
      selectedCurrency,
      selectedCurrencyRegister,
      selectedOrganization,
      selectedPaymentClient,
      selectedRegister,
      t,
    }) || validateIncomeCashflowContract(
      {
        amount: form.amount,
        arrivalNumber: form.clientInvoiceSearch,
        comment: form.comment,
        date: form.date,
        time: form.time,
      },
      t,
    ) || validateClientInvoiceSelection({
      clientInvoiceSearch: form.clientInvoiceSearch,
      selectedDebtValues: form.selectedDebtValues,
      t,
    }) || validateDebtSelection({
      autoAllocate: form.autoAllocate,
      linkedSaleId,
      selectedDebtValues: form.selectedDebtValues,
      selectedShopSaleValue: form.selectedShopSaleValue,
      t,
      visibleDebts,
    })

    if (validationError) {
      setError(validationError)
      return
    }

    const payload = buildIncomePaymentOrder({
      activeMovement: activeMovement as PaymentMovement,
      debts: visibleDebts,
      form,
      linkedSaleId,
      sales: shopSales,
      selectedAgreement: selectedAgreement as ClientAgreement,
      selectedCurrency: selectedCurrency as Currency,
      selectedCurrencyRegister: selectedCurrencyRegister as PaymentCurrencyRegister,
      selectedOrganization: selectedOrganization as Organization,
      selectedPaymentClient: selectedPaymentClient as Client,
      selectedRegister: selectedRegister as PaymentRegister,
    })

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await createOnlineShopIncomeCashflow(payload, form.autoAllocate)
      notifications.show({
        color: 'green',
        message: t('Оплату магазину створено'),
      })
      onSaved()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося створити оплату магазину'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      className="income-cashflow-shop-form-drawer income-cashflow-compact-form"
      opened
      position="right"
      size="wide"
      title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Оплата retail-клієнта')}</span>}
      onClose={onClose}
      footer={
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={isLoading || isResolvingClient || isSaving}
          form="income-cashflow-shop-form"
          leftSection={<Save size={16} />}
          loading={isSaving}
          type="submit"
        >
          {t('Зберегти')}
        </Button>
      }
    >
      <form className="income-cashflow-shop-form" id="income-cashflow-shop-form" onSubmit={handleSubmit}>
        <Stack gap="md">
          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          <Stack gap="sm">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Клієнт магазину')}
            </Text>
            <SearchableSelect
              data={retailClientOptions}
              disabled={isLoading || isResolvingClient || isSaving}
              label={t('Retail-клієнт')}
              placeholder={t('Імʼя або телефон')}
              value={form.retailClientSearch}
              onChange={handleRetailClientSearchChanged}
              onOptionSubmit={handleRetailClientSubmit}
            />
          </Stack>

          <Stack gap="sm">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Реквізити оплати')}
            </Text>

            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
            <AppDateInput
              className="cashflow-field-date"
              disabled={isLoading || isSaving}
              label={t('Дата')}
              required
              type="date"
              value={form.date}
              onChange={(event) => updateForm({ date: event.currentTarget.value })}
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
            </SimpleGrid>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
            <Select
              data={organizationOptions}
              disabled={!organizationOptions.length || isLoading || isSaving}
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
              onChange={(value) => updateForm({ exchangeRate: 0, selectedCurrencyValue: value || '' })}
            />
            <Select
              className="cashflow-field-agreement"
              data={agreementOptions}
              disabled={!agreementOptions.length || isLoading || isSaving}
              label={t('Договір')}
              required
              searchable
              value={form.selectedAgreementValue || null}
              onChange={handleAgreementChanged}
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
              className="cashflow-field-rate"
              allowNegative={false}
              decimalScale={6}
              disabled={isLoading || isSaving}
              label={t('Курс')}
              min={0}
              value={form.exchangeRate}
              onChange={(value) => updateForm({ exchangeRate: toNumber(value) })}
            />
            </SimpleGrid>
            <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
              <Group className="cashflow-field-article" align="flex-end" gap="xs" wrap="nowrap">
                <SearchableSelect
                  data={movementOptions}
                  disabled={isLoading || isSaving}
                  label={t('Стаття руху коштів')}
                  maxLength={INCOME_CASHFLOW_TEXT_LIMITS.movementName}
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
            </SimpleGrid>
          </Stack>

          {selectedCurrency && selectedAgreementCurrency && getEntityValue(selectedCurrency) !== getEntityValue(selectedAgreementCurrency) && (
            <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
              {t('Валюта рахунку відрізняється від валюти договору')}
            </Alert>
          )}

          {form.amount > 0 && selectedAgreementCurrency && selectedCurrency && (
            <div className="income-cashflow-client-form__exchange-summary">
              <span>{t('До зарахування')}</span>
              <strong className="app-money">
                {formatMoney(calculatedValue || form.amount)} {selectedAgreementCurrency.Code || selectedAgreementCurrency.Name}
              </strong>
              <small>
                {selectedCurrency.Code || selectedCurrency.Name} → {selectedAgreementCurrency.Code || selectedAgreementCurrency.Name}
              </small>
            </div>
          )}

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

          {selectedPaymentClient && (
            <Stack className="income-cashflow-client-form__debts" gap="sm">
              <Group className="income-cashflow-client-form__debts-header" justify="space-between" wrap="wrap">
                <Text className="app-section-title" fw={600} size="sm">
                  {t('Рахунки клієнта')}
                </Text>
                {(Boolean(selectedAgreement?.CurrentAmount) || debtTotal > 0) && (
                  <div className="income-cashflow-client-form__debt-metrics">
                    {selectedAgreement?.CurrentAmount ? (
                      <div className="income-cashflow-client-form__debt-metric">
                        <span>{t('Баланс договору')}</span>
                        <strong className="app-money">
                          {formatMoney(selectedAgreement.CurrentAmount)} {selectedAgreementCurrency?.Code || ''}
                        </strong>
                      </div>
                    ) : null}
                    {debtTotal > 0 && (
                      <div className="income-cashflow-client-form__debt-metric is-accent">
                        <span>{t('Борг за договором')}</span>
                        <strong className="app-money">{formatMoney(debtTotal)} {selectedAgreementCurrency?.Code || ''}</strong>
                      </div>
                    )}
                  </div>
                )}
              </Group>

              <Select
                clearable
                data={shopSaleOptions}
                disabled={!shopSaleOptions.length || isLoading || isSaving}
                label={t('Продаж магазину')}
                placeholder={t('Оберіть продаж, на який зараховується оплата')}
                searchable
                value={form.selectedShopSaleValue || null}
                onChange={handleShopSaleChanged}
              />

              <SearchableSelect
                data={clientInvoiceOptions}
                disabled={isLoading || isSaving}
                label={t('Рахунок клієнта')}
                maxLength={INCOME_CASHFLOW_TEXT_LIMITS.arrivalNumber}
                placeholder={t('Введіть номер рахунку')}
                value={form.clientInvoiceSearch}
                onChange={handleClientInvoiceSearchChanged}
                onOptionSubmit={handleClientInvoiceSubmit}
              />

              {documentaryPresentation.present && (
                <Stack gap="xs">
                  <Text size="sm">
                    {t('Відоме прострочення')}: {documentaryPresentation.knownOverdue === null ? t('Не визначено') : formatMoney(documentaryPresentation.knownOverdue)} {selectedAgreement?.Agreement?.Currency?.Code || ''}
                    {' · '}{t('Кредитовий залишок')}: {documentaryPresentation.creditBalance === null ? t('Не визначено') : formatMoney(documentaryPresentation.creditBalance)} {selectedAgreement?.Agreement?.Currency?.Code || ''}
                  </Text>
                  <DocumentaryDebtNotice presentation={documentaryPresentation} asOf={documentaryIndex.overlay?.AsOfBusinessDay} />
                </Stack>
              )}

              {visibleDebts.length > 0 ? (
                <>
                  <Checkbox
                    className="income-cashflow-client-form__auto-allocate"
                    checked={form.autoAllocate}
                    disabled={isSaving}
                    label={t('Автоматично рознести оплату по боргах')}
                    onChange={(event) => updateForm({ autoAllocate: event.currentTarget.checked })}
                  />
                  <div className="income-cashflow-client-form__debts-table-shell">
                    <IncomeCashflowShopDebtTable
                      documentaryIndex={documentaryIndex}
                      currencyCode={selectedAgreementCurrency?.Code || ''}
                      debts={visibleDebts}
                      disabled={isSaving}
                      selectedDebtValues={form.selectedDebtValues}
                      onChecked={handleDebtChecked}
                    />
                  </div>
                </>
              ) : (
                <Text className="income-cashflow-client-form__debts-empty" size="sm">
                  {t('По вибраному договору рахунків немає')}
                </Text>
              )}
            </Stack>
          )}
        </Stack>
      </form>
    </AppDrawer>
  )
}
