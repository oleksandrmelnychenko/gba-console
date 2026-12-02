import { notifications } from '@mantine/notifications'
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getAccountingCashFlowDrilldownRoute } from '../../accounting-cash-flow/cashFlowDrilldown'
import type { AccountingCashFlowHeadItem } from '../../accounting-cash-flow/types'
import { useAuth } from '../../auth/useAuth'
import {
  calculateAvailablePaymentConvertedAmount,
  createAvailablePaymentMovement,
  createAvailablePaymentOutcome,
  getAvailablePaymentAccountingCashFlow,
  getAvailablePaymentExchangeRate,
  getAvailablePaymentMovements,
  getAvailablePaymentTaskByNetId,
  mergeAvailablePaymentTasks,
  searchAvailablePaymentMovements,
  searchAvailablePaymentRegisters,
  setAvailablePaymentTaskToActive,
} from '../api/availablePaymentsApi'
import {
  type AvailablePaymentsDetailDrawerProps,
  buildTaskWithDocumentChanges,
  type CashFlowFilters,
  type CashFlowState,
  createDefaultCashFlowFilters,
  createInitialOutcomeForm,
  findPaymentMovementByLabel,
  formatDate,
  getAvailableOrganizations,
  getDateRangeError,
  getEntityValue,
  getModelPaymentAmount,
  getPaymentMovementLabel,
  includeEntity,
  isRegisterForOrganization,
  type OutcomeFormState,
  type OutcomeOpenOptions,
  resolveTaskDetailTab,
  SEARCH_DEBOUNCE_MS,
  selectOutcomeDefaults,
  type TaskDetailTab,
  toIsoDateTime,
  toQueryDate,
  uniqueOutcomeModels,
} from '../components/availablePaymentDetailHelpers'
import { countActiveDocuments } from '../models/availablePaymentDocuments'
import { uniqueTaskModels, validateAvailablePaymentMerge } from '../models/availablePaymentMerge'
import { createAvailablePaymentOutcomeOperation } from '../models/availablePaymentOutcomeOperation'
import { validateAvailablePaymentOutcomeForm } from '../models/availablePaymentOutcomePolicy'
import { validateAvailablePaymentSelection } from '../models/availablePaymentSelection'
import { getAvailablePaymentSourceRoute } from '../models/availablePaymentSourceRoute'
import { buildTaskModels } from '../models/paymentTaskModelMapper'
import {
  AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION,
  AVAILABLE_PAYMENTS_MOVEMENT_CREATE_PERMISSION,
  AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION,
  AVAILABLE_PAYMENTS_TASK_MARK_AVAILABLE_PERMISSION,
  AVAILABLE_PAYMENTS_TASK_MERGE_PERMISSION,
} from '../permissions'
import type {
  AvailablePaymentCurrencyRegister,
  AvailablePaymentMovement,
  AvailablePaymentOutcomeRequest,
  AvailablePaymentRegister,
  AvailablePaymentTaskModel,
  AvailablePaymentsOrganization,
} from '../types'

export function useAvailablePaymentsDetailDrawerModel({
  filesByTaskId,
  group,
  markedModels,
  markedTaskIds,
  outcomeRequest,
  typePaymentTask,
  onChanged,
  onClearMarked,
  onClose,
  onFilesChanged,
  onTaskUpdated,
  onToggleMarked,
}: AvailablePaymentsDetailDrawerProps) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const canCreateOutcome = hasPermission(AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION)
  const canMergeTasks = hasPermission(AVAILABLE_PAYMENTS_TASK_MERGE_PERMISSION)
  const canMarkTaskAvailable = hasPermission(AVAILABLE_PAYMENTS_TASK_MARK_AVAILABLE_PERMISSION)
  const canOpenCashFlow = hasPermission(AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION)
  const canCreateMovement = hasPermission(AVAILABLE_PAYMENTS_MOVEMENT_CREATE_PERMISSION)
  const models = useMemo(() => buildTaskModels(group, t), [group, t])
  const [activeTabs, setActiveTabs] = useValueState<Record<string, TaskDetailTab>>({})
  const [cashFlows, setCashFlows] = useValueState<Record<string, CashFlowState>>({})
  const [cashFlowFiltersByTaskId, setCashFlowFiltersByTaskId] = useValueState<Record<string, CashFlowFilters>>({})
  const [selectedCashFlowItem, setSelectedCashFlowItem] = useValueState<AccountingCashFlowHeadItem | null>(null)
  const [outcomeModels, setOutcomeModels] = useValueState<AvailablePaymentTaskModel[]>([])
  const [outcomeRequiresDocuments, setOutcomeRequiresDocuments] = useValueState(true)
  const [registers, setRegisters] = useValueState<AvailablePaymentRegister[]>([])
  const [movements, setMovements] = useValueState<AvailablePaymentMovement[]>([])
  const [form, setForm] = useValueState<OutcomeFormState>(() => createInitialOutcomeForm())
  const [isLoadingDictionaries, setLoadingDictionaries] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [error, setError] = useValueState<string | null>(null)
  const [confirmCloseOutcomeOpen, setConfirmCloseOutcomeOpen] = useValueState(false)
  const cashFlowRequestRef = useRef<Record<string, number>>({})
  const handledOutcomeRequestKeyRef = useRef<number | null>(null)
  const movementSearchRequestRef = useRef(0)
  const movementSearchTimeoutRef = useRef<number | null>(null)
  const [outcomeOperation] = useState(createAvailablePaymentOutcomeOperation)

  useEffect(() => {
    let cancelled = false

    void outcomeOperation.reconcile()
      .then((status) => {
        if (cancelled || status !== 'completed') {
          return
        }

        notifications.show({
          color: 'green',
          message: t('Попередній видатковий ордер успішно створено'),
        })
        onClearMarked()
        onChanged()
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [onChanged, onClearMarked, outcomeOperation, t])

  useEffect(() => {
    if (!canCreateOutcome || outcomeModels.length === 0) {
      return
    }

    let cancelled = false

    async function loadDictionaries() {
      setLoadingDictionaries(true)
      setError(null)

      try {
        const [nextRegisters, nextMovements] = await Promise.all([
          searchAvailablePaymentRegisters(''),
          getAvailablePaymentMovements(),
        ])

        if (cancelled) {
          return
        }

        setRegisters(nextRegisters)
        setMovements(nextMovements)
        setForm((current) => selectOutcomeDefaults(current, outcomeModels, nextRegisters))
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники'))
        }
      } finally {
        if (!cancelled) {
          setLoadingDictionaries(false)
        }
      }
    }

    void loadDictionaries()

    return () => {
      cancelled = true
    }
  }, [canCreateOutcome, outcomeModels, setError, setForm, setLoadingDictionaries, setMovements, setRegisters, t])

  useEffect(
    () => () => {
      if (movementSearchTimeoutRef.current) {
        window.clearTimeout(movementSearchTimeoutRef.current)
      }
    },
    [],
  )

  const selectedOrganization = useMemo(
    () =>
      getAvailableOrganizations(outcomeModels, registers).find(
        (organization) => getEntityValue(organization) === form.organizationValue,
      ) || null,
    [form.organizationValue, outcomeModels, registers],
  )
  const filteredRegisters = useMemo(
    () => registers.filter((register) => isRegisterForOrganization(register, selectedOrganization)),
    [registers, selectedOrganization],
  )
  const selectedRegister = useMemo(
    () => filteredRegisters.find((register) => getEntityValue(register) === form.registerValue) || null,
    [filteredRegisters, form.registerValue],
  )
  const selectedCurrencyRegister = useMemo(
    () =>
      (selectedRegister?.PaymentCurrencyRegisters || []).find(
        (currencyRegister) => getEntityValue(currencyRegister) === form.selectedCurrencyValue,
      ) || null,
    [form.selectedCurrencyValue, selectedRegister],
  )
  const selectedMovement = useMemo(
    () =>
      movements.find((movement) => getEntityValue(movement) === form.movementValue)
      || findPaymentMovementByLabel(movements, form.movementSearch),
    [form.movementSearch, form.movementValue, movements],
  )

  const paymentCurrency = selectedCurrencyRegister?.Currency || null
  const taskCurrency = outcomeModels[0]?.currency || null
  const paymentCurrencyNetUid = paymentCurrency?.NetUid || ''
  const paymentCurrencyCode = paymentCurrency?.Code || ''
  const paymentCurrencyId = paymentCurrency?.Id || 0
  const taskCurrencyNetUid = taskCurrency?.NetUid || ''
  const taskCurrencyCode = taskCurrency?.Code || ''
  const taskCurrencyId = taskCurrency?.Id || 0
  const baseOutcomeAmount = useMemo(
    () => uniqueOutcomeModels(outcomeModels).reduce((total, model) => total + getModelPaymentAmount(model), 0),
    [outcomeModels],
  )
  const organizationName = selectedOrganization?.Name || outcomeModels[0]?.organization?.Name || ''
  const exchangeFromDate = form.date

  useEffect(() => {
    if (!canCreateOutcome || outcomeModels.length === 0) {
      return
    }

    if (
      !paymentCurrencyNetUid
      || !taskCurrencyNetUid
      || paymentCurrencyNetUid === taskCurrencyNetUid
      || (Boolean(paymentCurrencyCode) && paymentCurrencyCode === taskCurrencyCode)
    ) {
      setForm((current) => ({
        ...current,
        amount: baseOutcomeAmount,
        exchangeRate: 0,
      }))
      return
    }

    let cancelled = false

    void getAvailablePaymentExchangeRate({
      fromCurrencyNetId: taskCurrencyNetUid,
      fromDate: toQueryDate(exchangeFromDate),
      organizationName,
      toCurrencyNetId: paymentCurrencyNetUid,
    })
      .then((rate) => {
        if (!cancelled) {
          setForm((current) => ({ ...current, exchangeRate: rate }))
        }
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [
    exchangeFromDate,
    baseOutcomeAmount,
    canCreateOutcome,
    organizationName,
    outcomeModels.length,
    paymentCurrencyCode,
    paymentCurrencyNetUid,
    setForm,
    taskCurrencyCode,
    taskCurrencyNetUid,
  ])

  useEffect(() => {
    if (!canCreateOutcome || outcomeModels.length === 0) {
      return
    }

    if (!baseOutcomeAmount || !paymentCurrencyId || !taskCurrencyId) {
      return
    }

    if (
      paymentCurrencyId === taskCurrencyId
      || (Boolean(paymentCurrencyCode) && paymentCurrencyCode === taskCurrencyCode)
    ) {
      setForm((current) => (current.amount === baseOutcomeAmount ? current : { ...current, amount: baseOutcomeAmount }))
      return
    }

    if (form.exchangeRate <= 0) {
      return
    }

    let cancelled = false

    void calculateAvailablePaymentConvertedAmount({
      amount: baseOutcomeAmount,
      exchangeRate: form.exchangeRate,
      fromCurrencyId: taskCurrencyId,
      toCurrencyId: paymentCurrencyId,
    })
      .then((amount) => {
        if (!cancelled && amount > 0) {
          setForm((current) => ({ ...current, amount }))
        }
      })
      .catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [
    baseOutcomeAmount,
    canCreateOutcome,
    form.exchangeRate,
    outcomeModels.length,
    paymentCurrencyCode,
    paymentCurrencyId,
    setForm,
    taskCurrencyCode,
    taskCurrencyId,
  ])

  function updateForm(patch: Partial<OutcomeFormState>) {
    setForm((current) => ({ ...current, ...patch }))
  }

  const resetMovementSearchState = useCallback(() => {
    movementSearchRequestRef.current += 1

    if (movementSearchTimeoutRef.current) {
      window.clearTimeout(movementSearchTimeoutRef.current)
      movementSearchTimeoutRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!canCreateOutcome) {
      resetMovementSearchState()
    }
  }, [canCreateOutcome, resetMovementSearchState])

  function closeOutcomeForm(): boolean {
    if (outcomeOperation.hasPending()) {
      setError(t('Неможливо закрити форму, доки результат попередньої спроби невідомий. Повторіть без змін.'))
      setConfirmCloseOutcomeOpen(false)
      return false
    }

    resetMovementSearchState()
    setOutcomeModels([])
    setOutcomeRequiresDocuments(true)
    setForm(createInitialOutcomeForm())
    setMovements([])
    setRegisters([])
    setLoadingDictionaries(false)
    setConfirmCloseOutcomeOpen(false)

    return true
  }

  function requestDrawerClose() {
    if (isSaving) {
      return
    }

    if (
      outcomeModels.length > 0 &&
      outcomeOperation.hasPending()
    ) {
      setError(t('Неможливо закрити форму, доки результат попередньої спроби невідомий. Повторіть без змін.'))
      return
    }

    if (outcomeModels.length > 0) {
      setConfirmCloseOutcomeOpen(true)
      return
    }

    setSelectedCashFlowItem(null)
    onClose()
  }

  function confirmDrawerClose() {
    if (isSaving) {
      return
    }

    if (!closeOutcomeForm()) {
      return
    }

    setSelectedCashFlowItem(null)
    onClose()
  }

  function handleMovementSearchChange(nextValue: string) {
    if (!hasPermission(AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION)) {
      return
    }

    const selectedMovementLabel = getPaymentMovementLabel(selectedMovement)

    updateForm({
      movementSearch: nextValue,
      movementValue: nextValue === selectedMovementLabel ? form.movementValue : '',
    })

    const value = nextValue.trim()
    const requestId = movementSearchRequestRef.current + 1
    movementSearchRequestRef.current = requestId

    if (movementSearchTimeoutRef.current) {
      window.clearTimeout(movementSearchTimeoutRef.current)
    }

    movementSearchTimeoutRef.current = window.setTimeout(() => {
      const request = value ? searchAvailablePaymentMovements(value) : getAvailablePaymentMovements()

      void request
        .then((nextMovements) => {
          if (movementSearchRequestRef.current === requestId) {
            setMovements(nextMovements)
          }
        })
        .catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)
  }

  const getTaskPaymentProofDocumentCount = useCallback((model: AvailablePaymentTaskModel): number => {
    const taskWithDocuments = buildTaskWithDocumentChanges(
      model,
      filesByTaskId[model.id] || [],
    )

    return countActiveDocuments(taskWithDocuments.SupplyPaymentTaskDocuments)
  }, [filesByTaskId])

  async function handleCreateMovement() {
    if (isSaving) {
      return
    }

    if (
      !hasPermission(AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION) ||
      !hasPermission(AVAILABLE_PAYMENTS_MOVEMENT_CREATE_PERMISSION)
    ) {
      setError(t('Немає права для створення статті руху коштів'))
      return
    }

    const operationName = form.movementSearch.trim()

    if (!operationName) {
      setError(t('Введіть значення статті руху коштів'))
      return
    }

    const existingMovement = findPaymentMovementByLabel(movements, operationName)

    if (existingMovement) {
      updateForm({
        movementSearch: getPaymentMovementLabel(existingMovement),
        movementValue: getEntityValue(existingMovement),
      })
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const createdMovement = await createAvailablePaymentMovement(operationName)

      if (createdMovement) {
        setMovements((current) => includeEntity(current, createdMovement))
        updateForm({
          movementSearch: getPaymentMovementLabel(createdMovement) || operationName,
          movementValue: getEntityValue(createdMovement),
        })
      }
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : t('Не вдалося створити статтю руху коштів'))
    } finally {
      setSaving(false)
    }
  }

  const openOutcomeForm = useCallback((nextModels: AvailablePaymentTaskModel[], options: OutcomeOpenOptions = {}) => {
    if (isSaving) {
      return
    }

    if (!hasPermission(AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION)) {
      setError(t('Немає права для створення видаткового ордера'))
      return
    }

    const payableModels = uniqueOutcomeModels(nextModels)
    const shouldRequireDocuments = options.requireDocuments ?? true

    if (payableModels.length === 0) {
      setError(t('Немає платіжних задач для створення видаткового ордера'))
      return
    }

    const groupValidationError = validateAvailablePaymentSelection(payableModels, t)

    if (groupValidationError) {
      setError(groupValidationError)
      return
    }

    if (
      shouldRequireDocuments &&
      payableModels.some((model) => getTaskPaymentProofDocumentCount(model) === 0)
    ) {
      setError(t('Додайте хоча б один документ до кожної платіжної задачі'))
      return
    }

    resetMovementSearchState()
    setOutcomeModels(payableModels)
    setOutcomeRequiresDocuments(shouldRequireDocuments)
    setForm(createInitialOutcomeForm(payableModels))
    setError(null)
  }, [
    getTaskPaymentProofDocumentCount,
    hasPermission,
    isSaving,
    resetMovementSearchState,
    setError,
    setForm,
    setOutcomeModels,
    setOutcomeRequiresDocuments,
    t,
  ])

  useEffect(() => {
    if (!outcomeRequest || handledOutcomeRequestKeyRef.current === outcomeRequest.key) {
      return
    }

    handledOutcomeRequestKeyRef.current = outcomeRequest.key
    openOutcomeForm(outcomeRequest.models, { requireDocuments: false })
  }, [openOutcomeForm, outcomeRequest])

  async function loadCashFlow(model: AvailablePaymentTaskModel, filters: CashFlowFilters) {
    if (!hasPermission(AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION)) {
      setError(t('Немає права для перегляду руху коштів'))
      return
    }

    if (!model.serviceAgreementNetId) {
      return
    }

    const requestId = (cashFlowRequestRef.current[model.id] || 0) + 1
    cashFlowRequestRef.current[model.id] = requestId
    const isCurrentCashFlowRequest = () => cashFlowRequestRef.current[model.id] === requestId
    const filterError = getDateRangeError(filters.from, filters.to)

    if (filterError) {
      setCashFlows((current) => ({
        ...current,
        [model.id]: { data: null, error: filterError, isLoading: false },
      }))
      return
    }

    setCashFlows((current) => ({
      ...current,
      [model.id]: { data: null, error: null, isLoading: true },
    }))

    try {
      const result = await getAvailablePaymentAccountingCashFlow({
        from: filters.from,
        netId: model.serviceAgreementNetId,
        to: filters.to,
        typePaymentTask,
      })

      if (isCurrentCashFlowRequest()) {
        setCashFlows((current) => ({
          ...current,
          [model.id]: { data: result, error: null, isLoading: false },
        }))
      }
    } catch (cashFlowError) {
      if (isCurrentCashFlowRequest()) {
        setCashFlows((current) => ({
          ...current,
          [model.id]: {
            data: null,
            error: cashFlowError instanceof Error ? cashFlowError.message : t('Не вдалося завантажити рух коштів'),
            isLoading: false,
          },
        }))
      }
    }
  }

  async function handleCashFlowTab(model: AvailablePaymentTaskModel, tab: string | null) {
    if (tab === 'cash-flow' && !hasPermission(AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION)) {
      setError(t('Немає права для перегляду руху коштів'))
      return
    }

    const nextTab = resolveTaskDetailTab(
      model,
      tab,
      canOpenCashFlow,
      canCreateOutcome || canMarkTaskAvailable,
    )
    setActiveTabs((current) => ({ ...current, [model.id]: nextTab }))

    if (nextTab !== 'cash-flow' || !model.serviceAgreementNetId || cashFlows[model.id]?.data) {
      return
    }

    const filters = cashFlowFiltersByTaskId[model.id] || createDefaultCashFlowFilters()

    if (!cashFlowFiltersByTaskId[model.id]) {
      setCashFlowFiltersByTaskId((current) => ({ ...current, [model.id]: filters }))
    }

    await loadCashFlow(model, filters)
  }

  function handleCashFlowFiltersChange(model: AvailablePaymentTaskModel, filters: CashFlowFilters) {
    if (!hasPermission(AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION)) {
      return
    }

    setCashFlowFiltersByTaskId((current) => ({ ...current, [model.id]: filters }))
    setSelectedCashFlowItem(null)
    void loadCashFlow(model, filters)
  }

  async function handleMoveToDone(model: AvailablePaymentTaskModel) {
    if (isSaving) {
      return
    }

    if (!hasPermission(AVAILABLE_PAYMENTS_TASK_MARK_AVAILABLE_PERMISSION)) {
      setError(t('Немає права переводити платіжну задачу в оплату'))
      return
    }

    const localFiles = filesByTaskId[model.id] || []
    const taskWithDocuments = buildTaskWithDocumentChanges(
      model,
      localFiles,
    )

    if (countActiveDocuments(taskWithDocuments.SupplyPaymentTaskDocuments) === 0) {
      setError(t('Додайте хоча б один документ'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await setAvailablePaymentTaskToActive(taskWithDocuments, localFiles)
      notifications.show({ color: 'green', message: t('Платіжну задачу оновлено') })

      const taskNetId = String(model.task.NetUid || '')
      const updatedTask = taskNetId ? await getAvailablePaymentTaskByNetId(taskNetId).catch(() => null) : null

      if (updatedTask) {
        onTaskUpdated(model.id, updatedTask)
      } else {
        onChanged()
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося оновити платіжну задачу'))
    } finally {
      setSaving(false)
    }
  }

  async function handleMergeMarked(models: AvailablePaymentTaskModel[]) {
    if (isSaving) {
      return
    }

    if (!hasPermission(AVAILABLE_PAYMENTS_TASK_MERGE_PERMISSION)) {
      setError(t('Немає права об’єднувати платіжні задачі'))
      return
    }

    const mergeValidationError = validateAvailablePaymentMerge(models, t)

    if (mergeValidationError) {
      setError(mergeValidationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await mergeAvailablePaymentTasks(uniqueTaskModels(models).map((model) => model.task))
      notifications.show({ color: 'green', message: t('Платіжні задачі об’єднано') })
      onClearMarked()
      onChanged()
    } catch (mergeError) {
      setError(mergeError instanceof Error ? mergeError.message : t('Не вдалося об’єднати платіжні задачі'))
    } finally {
      setSaving(false)
    }
  }

  function handleRedirectToSource(model: AvailablePaymentTaskModel) {
    const route = getAvailablePaymentSourceRoute(model)

    if (route) {
      navigate(route)
    }
  }

  function handleCashFlowRowClick(item: AccountingCashFlowHeadItem) {
    if (!hasPermission(AVAILABLE_PAYMENTS_CASH_FLOW_OPEN_PERMISSION)) {
      return
    }

    const route = getAccountingCashFlowDrilldownRoute(item)

    if (route) {
      navigate(route)
      return
    }

    setSelectedCashFlowItem(item)
  }

  async function handleCreateOutcome(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isSaving) {
      return
    }

    if (!hasPermission(AVAILABLE_PAYMENTS_OUTCOME_CREATE_PERMISSION)) {
      setError(t('Немає права для створення видаткового ордера'))
      return
    }

    const validationError = validateAvailablePaymentOutcomeForm({
      amount: form.amount,
      date: form.date,
      outcomeModels,
      selectedCurrencyRegister,
      selectedMovement,
      selectedOrganization,
      selectedRegister,
      t,
      time: form.time,
    })

    if (validationError) {
      setError(validationError)
      return
    }

    const selectionValidationError = validateAvailablePaymentSelection(outcomeModels, t)

    if (selectionValidationError) {
      setError(selectionValidationError)
      return
    }

    if (
      outcomeRequiresDocuments &&
      outcomeModels.some((model) => getTaskPaymentProofDocumentCount(model) === 0)
    ) {
      setError(t('Додайте хоча б один документ до кожної платіжної задачі'))
      return
    }

    const documents = outcomeModels.flatMap((model) => filesByTaskId[model.id] || [])
    const modelsWithDocuments = outcomeModels.map((model) => ({
      ...model,
      task: buildTaskWithDocumentChanges(
        model,
        filesByTaskId[model.id] || [],
      ),
    }))
    const request: AvailablePaymentOutcomeRequest = {
      amount: form.amount,
      comment: form.comment.trim(),
      customNumber: form.customNumber.trim(),
      documents,
      exchangeRate: form.exchangeRate,
      fromDate: toIsoDateTime(form.date, form.time),
      isAccounting: form.isAccounting,
      isManagementAccounting: form.isManagementAccounting,
      models: modelsWithDocuments,
      organization: selectedOrganization as AvailablePaymentsOrganization,
      paymentPurpose: form.paymentPurpose.trim(),
      selectedCurrencyRegister: selectedCurrencyRegister as AvailablePaymentCurrencyRegister,
      selectedMovement: selectedMovement as AvailablePaymentMovement,
      selectedRegister: selectedRegister as AvailablePaymentRegister,
    }
    let operationId: string

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      operationId = await outcomeOperation.getOrCreate(request)
    } catch {
      setError(t('Попередня спроба має невизначений результат. Повторіть її без змін.'))
      setSaving(false)
      return
    }

    try {
      await createAvailablePaymentOutcome(request, { operationId })
      outcomeOperation.complete(operationId)
      notifications.show({ color: 'green', message: t('Видатковий ордер створено') })
      closeOutcomeForm()
      onClearMarked()
      onChanged()
    } catch (saveError) {
      outcomeOperation.handleFailure(operationId, saveError)
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося створити видатковий ордер'))
    } finally {
      setSaving(false)
    }
  }

  const title = group
    ? `${t('Наявні платежі')} - ${formatDate(group.PayToDate)}`
    : outcomeModels.length > 0
      ? t('Створити видатковий')
      : t('Наявні платежі')

  return {
    activeTabs,
    canCreateMovement,
    canCreateOutcome,
    canMarkTaskAvailable,
    canMergeTasks,
    canOpenCashFlow,
    cashFlowFiltersByTaskId,
    cashFlows,
    confirmCloseOutcomeOpen,
    error,
    filesByTaskId,
    filteredRegisters,
    form,
    group,
    isLoadingDictionaries,
    isSaving,
    markedModels,
    markedTaskIds,
    models,
    movements,
    outcomeModels,
    registers,
    selectedCashFlowItem,
    selectedMovement,
    selectedOrganization,
    selectedRegister,
    title,
    closeOutcomeForm,
    confirmDrawerClose,
    handleCashFlowFiltersChange,
    handleCashFlowRowClick,
    handleCashFlowTab,
    handleCreateOutcome,
    handleCreateMovement,
    handleMovementSearchChange,
    handleMergeMarked,
    handleMoveToDone,
    handleRedirectToSource,
    onClearMarked,
    onFilesChanged,
    onToggleMarked,
    openOutcomeForm,
    requestDrawerClose,
    setConfirmCloseOutcomeOpen,
    setSelectedCashFlowItem,
    updateForm,
  }
}

export type AvailablePaymentsDetailDrawerModel = ReturnType<typeof useAvailablePaymentsDetailDrawerModel>
