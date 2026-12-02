import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  FileInput,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, FileText, Plus, Save, Upload, X } from 'lucide-react'
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { upgradeHttpToHttps } from '../../../shared/url/upgradeHttpToHttps'
import { usePermissions } from '../../auth/usePermissions'
import {
  calculateConsumableOrder,
  createConsumableOrder,
  getConsumableOrder,
  getFinanceDirectorUsers,
  searchConsumableProductCategories,
  searchConsumableProductsByVendorCode,
  searchConsumableStorages,
  searchPaymentCostMovements,
  searchSupplyOrganizations,
  updateConsumableOrder,
} from '../api/consumableOrdersApi'
import {
  applyManualConsumableOrderItemVat,
  hasManualConsumableVatOverride,
  roundConsumableMoney,
} from '../consumableOrderCalculations'
import {
  buildOrderPayload,
  EXISTING_ORDER_MUTATION_DISCLOSURE,
  getConsumableOrderMutationLocks,
  normalizeCalculatedItem,
  normalizeOrderForForm,
  validateItem,
  validateOrderPayload,
  type ConsumableOrderFormState as FormState,
} from './consumableOrderFormModel'
import type {
  ConsumableProduct,
  ConsumableProductCategory,
  ConsumablesOrder,
  ConsumablesOrderDocument,
  ConsumablesOrderItem,
  ConsumablesStorage,
  NamedEntity,
  PaymentCostMovement,
  SupplyOrganization,
  SupplyOrganizationAgreement,
  User,
} from '../types'
import {
  CONSUMABLE_ORDERS_PAGE_PERMISSION,
  CONSUMABLE_ORDER_CREATE_PERMISSION,
  CONSUMABLE_ORDER_EDIT_PERMISSION,
} from '../permissions'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import './consumable-order-form-page.css'

type LocationState = {
  returnPath?: string
}

type ItemEditorState = {
  articleSearch: string
  costMovementSearch: string
  error: string | null
  index: number | null
  item: ConsumablesOrderItem
  mode: 'create' | 'edit'
  opened: boolean
  productSearch: string
}

type SelectOption = {
  label: string
  value: string
}

const ORDERS_PATH = '/accounting/consumable-orders'
const SEARCH_DEBOUNCE_MS = 300

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 3,
})

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function ConsumableOrderFormPage() {
  const { t } = useI18n()
  const { id } = useParams<{ id?: string }>()
  const { can, isLoading } = usePermissions()
  const isEditMode = Boolean(id)
  const canOpenPage = can(CONSUMABLE_ORDERS_PAGE_PERMISSION)
  const canMutate = can(isEditMode ? CONSUMABLE_ORDER_EDIT_PERMISSION : CONSUMABLE_ORDER_CREATE_PERMISSION)

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!canOpenPage || (!isEditMode && !canMutate)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для відкриття прибуткової накладної')}
      </Alert>
    )
  }

  return <ConsumableOrderFormPageContent canMutate={canMutate} />
}

function ConsumableOrderFormPageContent({ canMutate }: { canMutate: boolean }) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { id } = useParams<{ id?: string }>()
  const routeLocation = useLocation()
  const navigate = useNavigate()
  const locationState = routeLocation.state as LocationState | null
  const returnPath = locationState?.returnPath || ORDERS_PATH
  const closeOverlay = useCloseOverlay(returnPath)
  const isEditMode = Boolean(id)
  const [order, setOrder] = useValueState<ConsumablesOrder>(() => createEmptyOrder())
  const [form, setForm] = useValueState<FormState>(() => createEmptyForm())
  const [suppliers, setSuppliers] = useValueState<SupplyOrganization[]>([])
  const [storages, setStorages] = useValueState<ConsumablesStorage[]>([])
  const [responsibleUsers, setResponsibleUsers] = useValueState<User[]>([])
  const [newDocuments, setNewDocuments] = useValueState<File[]>([])
  const [itemEditor, setItemEditor] = useValueState<ItemEditorState>(() => createClosedItemEditor())
  const [productOptions, setProductOptions] = useValueState<ConsumableProduct[]>([])
  const [costMovements, setCostMovements] = useValueState<PaymentCostMovement[]>([])
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isCalculating, setCalculating] = useValueState(false)
  const mutationIdentityRef = useRef<object>({})
  const recalculateRequestRef = useRef(0)
  const searchRequestRef = useRef<Record<string, number>>({})

  const selectedSupplier = useMemo(
    () => suppliers.find((supplier) => getEntityValue(supplier) === form.selectedSupplierValue) || null,
    [form.selectedSupplierValue, suppliers],
  )
  const agreementOptions = useMemo(() => toAgreementOptions(selectedSupplier?.SupplyOrganizationAgreements || []), [selectedSupplier])
  const selectedAgreement = useMemo(
    () =>
      (selectedSupplier?.SupplyOrganizationAgreements || []).find(
        (agreement) => getEntityValue(agreement) === form.selectedAgreementValue,
      ) || null,
    [form.selectedAgreementValue, selectedSupplier],
  )
  const selectedStorage = useMemo(
    () => storages.find((storage) => getEntityValue(storage) === form.selectedStorageValue) || null,
    [form.selectedStorageValue, storages],
  )
  const selectedResponsibleUser = useMemo(
    () => responsibleUsers.find((user) => getEntityValue(user) === form.responsibleUserValue) || null,
    [form.responsibleUserValue, responsibleUsers],
  )
  const activeItems = useMemo(() => order.ConsumablesOrderItems || [], [order.ConsumablesOrderItems])
  const visibleItems = useMemo(() => activeItems.filter((item) => !item.Deleted), [activeItems])
  const totals = useMemo(() => calculateLocalTotals(visibleItems), [visibleItems])
  const isPaid = Boolean(order.IsPayed)
  const isFormLocked = !canMutate || isLoading || isSaving || isCalculating
  const isMutationLocked = !canMutate || isSaving || isCalculating
  const {
    isEconomicMutationLocked,
    isTaskMutationLocked,
  } = getConsumableOrderMutationLocks({ isEditMode, isPaid })
  const canSave = canMutate && !isFormLocked

  useEffect(() => {
    let cancelled = false

    async function loadInitialData() {
      setLoading(true)
      setError(null)

      try {
        const [nextUsers, nextOrder] = await Promise.all([
          getFinanceDirectorUsers(),
          id ? getConsumableOrder(id) : Promise.resolve(null),
        ])

        if (cancelled) {
          return
        }

        const initialOrder = nextOrder || createEmptyOrder()
        const currentSupplier = normalizeSupplyOrganization(initialOrder.ConsumableProductOrganization)
        const currentAgreement = initialOrder.SupplyOrganizationAgreement || null
        const nextSuppliersWithCurrentAgreement = includeSupplierAgreement([], currentSupplier, currentAgreement)
        const initialSupplier =
          (currentSupplier && nextSuppliersWithCurrentAgreement.find((supplier) => getEntityValue(supplier) === getEntityValue(currentSupplier))) ||
          null
        const initialAgreement = currentAgreement || initialSupplier?.SupplyOrganizationAgreements?.[0] || null
        const initialStorage = initialOrder.ConsumablesStorage || null
        const initialResponsibleUser = initialOrder.SupplyPaymentTask?.User || nextUsers[0] || null

        setOrder(normalizeOrderForForm(initialOrder))
        setSuppliers(nextSuppliersWithCurrentAgreement)
        setStorages(initialStorage ? [initialStorage] : [])
        setResponsibleUsers(includeEntity(nextUsers, initialResponsibleUser))
        setForm(toFormState(initialOrder, initialSupplier, initialAgreement, initialStorage, initialResponsibleUser))
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити накладну'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadInitialData()

    return () => {
      cancelled = true
    }
  }, [id, setError, setForm, setLoading, setOrder, setResponsibleUsers, setStorages, setSuppliers, t])

  useEffect(() => {
    const value = form.supplierSearch.trim()
    const requestId = (searchRequestRef.current.supplier || 0) + 1
    searchRequestRef.current.supplier = requestId
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        return
      }

      void searchSupplyOrganizations(value, isEditMode ? 'edit' : 'create').then((nextSuppliers) => {
        if (searchRequestRef.current.supplier === requestId) {
          setSuppliers((current) => includeEntity(nextSuppliers, current.find((item) => getEntityValue(item) === form.selectedSupplierValue) || null))
        }
      }).catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [form.selectedSupplierValue, form.supplierSearch, isEditMode, setSuppliers])

  useEffect(() => {
    const value = form.storageSearch.trim()
    const requestId = (searchRequestRef.current.storage || 0) + 1
    searchRequestRef.current.storage = requestId
    const timeoutId = window.setTimeout(() => {
      void searchConsumableStorages(value).then((nextStorages) => {
        if (searchRequestRef.current.storage === requestId) {
          setStorages((current) => includeEntity(nextStorages, current.find((item) => getEntityValue(item) === form.selectedStorageValue) || null))
        }
      }).catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [form.selectedStorageValue, form.storageSearch, setStorages])

  useEffect(() => {
    if (!itemEditor.opened) {
      return undefined
    }

    const value = itemEditor.productSearch.trim()
    const requestId = (searchRequestRef.current.productName || 0) + 1
    searchRequestRef.current.productName = requestId
    const timeoutId = window.setTimeout(() => {
      void searchConsumableProductCategories(value).then((categories) => {
        if (searchRequestRef.current.productName === requestId) {
          setProductOptions(flattenConsumableProducts(categories))
        }
      }).catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [itemEditor.opened, itemEditor.productSearch, setProductOptions])

  useEffect(() => {
    if (!itemEditor.opened) {
      return undefined
    }

    const value = itemEditor.articleSearch.trim()
    const requestId = (searchRequestRef.current.productArticle || 0) + 1
    searchRequestRef.current.productArticle = requestId
    const timeoutId = window.setTimeout(() => {
      if (!value) {
        return
      }

      void searchConsumableProductsByVendorCode(value).then((nextProducts) => {
        if (searchRequestRef.current.productArticle === requestId) {
          setProductOptions(nextProducts)
        }
      }).catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [itemEditor.articleSearch, itemEditor.opened, setProductOptions])

  useEffect(() => {
    if (!itemEditor.opened) {
      return undefined
    }

    const value = itemEditor.costMovementSearch.trim()
    const requestId = (searchRequestRef.current.costMovement || 0) + 1
    searchRequestRef.current.costMovement = requestId
    const timeoutId = window.setTimeout(() => {
      void searchPaymentCostMovements(value).then((nextMovements) => {
        if (searchRequestRef.current.costMovement === requestId) {
          setCostMovements(nextMovements)
        }
      }).catch(() => undefined)
    }, SEARCH_DEBOUNCE_MS)

    return () => window.clearTimeout(timeoutId)
  }, [itemEditor.costMovementSearch, itemEditor.opened, setCostMovements])

  const recalculateOrder = useCallback(
    async (nextOrder: ConsumablesOrder) => {
      const fallbackOrder = applyLocalOrderTotals(nextOrder)
      const hasVisibleItems = (fallbackOrder.ConsumablesOrderItems || []).some((item) => !item.Deleted)

      if (!hasVisibleItems) {
        recalculateRequestRef.current += 1
        setCalculating(false)
        setOrder(fallbackOrder)
        return
      }

      const requestId = recalculateRequestRef.current + 1
      recalculateRequestRef.current = requestId
      setCalculating(true)

      try {
        const calculationPayload = buildOrderPayload({
          form,
          order: fallbackOrder,
          selectedAgreement,
          selectedResponsibleUser,
          selectedStorage,
          selectedSupplier,
        })
        const calculation = await calculateConsumableOrder(calculationPayload)
        const calculatedOrder = calculation.Collection[0]
        if (recalculateRequestRef.current === requestId) {
          setOrder(
            calculatedOrder
              ? mergeCalculatedOrderPreservingLocalState(calculatedOrder, fallbackOrder)
              : fallbackOrder,
          )
        }
      } catch {
        if (recalculateRequestRef.current === requestId) {
          setOrder(fallbackOrder)
        }
      } finally {
        if (recalculateRequestRef.current === requestId) {
          setCalculating(false)
        }
      }
    },
    [
      form,
      selectedAgreement,
      selectedResponsibleUser,
      selectedStorage,
      selectedSupplier,
      setCalculating,
      setOrder,
    ],
  )

  function updateForm(patch: Partial<FormState>) {
    setForm((current) => ({ ...current, ...patch }))
  }

  function handleCancel() {
    if (isMutationLocked) {
      return
    }

    closeOverlay()
  }

  function handleSupplierSearchChange(value: string) {
    setForm((current) => {
      const currentSelected = suppliers.find((item) => getEntityValue(item) === current.selectedSupplierValue)
      const keepSelected =
        Boolean(currentSelected) &&
        normalizeSearchValue(getEntityLabel(currentSelected)) === normalizeSearchValue(value)

      return {
        ...current,
        selectedAgreementValue: keepSelected ? current.selectedAgreementValue : '',
        selectedSupplierValue: keepSelected ? current.selectedSupplierValue : '',
        supplierSearch: value,
      }
    })
  }

  function handleSupplierSubmit(value: string) {
    const supplier =
      suppliers.find((item) => getEntityValue(item) === value) ||
      suppliers.find((item) => normalizeSearchValue(getEntityLabel(item)) === normalizeSearchValue(value))

    if (!supplier) {
      return
    }

    const nextSupplierValue = getEntityValue(supplier)

    setForm((current) => ({
      ...current,
      selectedAgreementValue: current.selectedSupplierValue === nextSupplierValue ? current.selectedAgreementValue : '',
      selectedSupplierValue: nextSupplierValue,
      supplierSearch: getEntityLabel(supplier),
    }))
  }

  function handleStorageSearchChange(value: string) {
    setForm((current) => {
      const currentSelected = storages.find((item) => getEntityValue(item) === current.selectedStorageValue)
      const keepSelected =
        Boolean(currentSelected) &&
        normalizeSearchValue(getEntityLabel(currentSelected)) === normalizeSearchValue(value)

      return {
        ...current,
        selectedStorageValue: keepSelected ? current.selectedStorageValue : '',
        storageSearch: value,
      }
    })
  }

  function handleStorageSubmit(value: string) {
    const storage =
      storages.find((item) => getEntityValue(item) === value) ||
      storages.find((item) => normalizeSearchValue(getEntityLabel(item)) === normalizeSearchValue(value))

    if (!storage) {
      return
    }

    updateForm({
      selectedStorageValue: getEntityValue(storage),
      storageSearch: getEntityLabel(storage),
    })
  }

  function handleFilesAdded(files: File[] | null) {
    if (!canMutate || !files?.length) {
      return
    }

    setNewDocuments((current) => [...current, ...files])
    setOrder((current) => ({
      ...current,
      ConsumablesOrderDocuments: [
        ...(current.ConsumablesOrderDocuments || []),
        ...files.map((file) => ({
          ContentType: file.type,
          FileName: file.name,
          NetUid: createLocalId(),
        })),
      ],
    }))
  }

  function toggleDocumentDeleted(document: ConsumablesOrderDocument, documentIndex?: number) {
    if (!canMutate) {
      return
    }

    if (!document.Id || document.Id <= 0) {
      setNewDocuments((files) => removeFirstMatchingFile(files, document))
      setOrder((current) => {
        const documents = current.ConsumablesOrderDocuments || []
        let removed = false

        return {
          ...current,
          ConsumablesOrderDocuments: documents.filter((item, index) => {
            if (removed) {
              return true
            }

            const isTarget =
              typeof documentIndex === 'number'
                ? index === documentIndex
                : isSameDocument(item, document)

            if (isTarget) {
              removed = true
              return false
            }

            return true
          }),
        }
      })
      return
    }

    setOrder((current) => {
      const documents = current.ConsumablesOrderDocuments || []

      return {
        ...current,
        ConsumablesOrderDocuments: documents.map((item) =>
          isSameDocument(item, document) ? { ...item, Deleted: !item.Deleted } : item,
        ),
      }
    })
  }

  function openNewItemEditor() {
    if (isEconomicMutationLocked || isMutationLocked) {
      return
    }

    setProductOptions([])
    setCostMovements([])
    setItemEditor({
      ...createClosedItemEditor(),
      item: createEmptyOrderItem(),
      mode: 'create',
      opened: true,
    })
  }

  function openEditItemEditor(item: ConsumablesOrderItem, index: number) {
    if (isEconomicMutationLocked || item.Deleted || isMutationLocked) {
      return
    }

    setProductOptions(item.ConsumableProduct ? [item.ConsumableProduct] : [])
    setCostMovements(item.PaymentCostMovementOperation?.PaymentCostMovement ? [item.PaymentCostMovementOperation.PaymentCostMovement] : [])
    setItemEditor({
      articleSearch: item.ConsumableProduct?.VendorCode || '',
      costMovementSearch: item.PaymentCostMovementOperation?.PaymentCostMovement?.OperationName || '',
      error: null,
      index,
      item: cloneOrderItem(item),
      mode: 'edit',
      opened: true,
      productSearch: item.ConsumableProduct?.Name || '',
    })
  }

  function closeItemEditor() {
    if (isMutationLocked) {
      return
    }

    setItemEditor(createClosedItemEditor())
  }

  async function saveEditorItem() {
    return runActionOnce('saveEditorItem', async () => {
      if (isEconomicMutationLocked || isMutationLocked) {
        return
      }

      const resolvedItem = resolveEditorItemSelections(itemEditor, productOptions, costMovements)
      const validationError = validateItem(resolvedItem, t)

      if (validationError) {
        setItemEditor((current) => ({ ...current, error: validationError, item: resolvedItem }))
        return
      }

      const item = normalizeCalculatedItem(resolvedItem)
      const nextItems = [...activeItems]

      if (itemEditor.mode === 'edit' && itemEditor.index !== null) {
        nextItems[itemEditor.index] = item
      } else {
        nextItems.push({ ...item, Id: -1, NetUid: item.NetUid || createLocalId() })
      }

      const nextOrder = applyLocalOrderTotals({
        ...order,
        ConsumablesOrderItems: nextItems,
      })

      closeItemEditor()
      await recalculateOrder(nextOrder)
    })
  }

  async function toggleItemDeleted(item: ConsumablesOrderItem, index: number) {
    return runActionOnce('toggleItemDeleted', async () => {
      if (isEconomicMutationLocked || isMutationLocked) {
        return
      }

      const nextItems = toggleDeletedItemAtIndex(activeItems, index)

      const nextOrder = applyLocalOrderTotals({
        ...order,
        ConsumablesOrderItems: nextItems,
      })

      if (item.Deleted) {
        await recalculateOrder(nextOrder)
        return
      }

      await recalculateOrder(nextOrder)
    })
  }

  function updateEditorItem(patch: Partial<ConsumablesOrderItem>) {
    setItemEditor((current) => {
      const nextItem = normalizeCalculatedItem({
        ...current.item,
        ...patch,
        TotalPrice: patch.TotalPrice,
        VAT: patch.VAT,
      })

      return {
        ...current,
        error: null,
        item: nextItem,
      }
    })
  }

  function overrideEditorVat(value: number) {
    setItemEditor((current) => ({
      ...current,
      error: null,
      item: applyManualConsumableOrderItemVat(current.item, value),
    }))
  }

  function handleProductSubmit(value: string) {
    const product = findProductBySelection(productOptions, value)

    if (!product) {
      return
    }

    setItemEditor((current) => ({
      ...current,
      articleSearch: product.VendorCode || '',
      error: null,
      item: applyProductToItem(current.item, product),
      productSearch: product.Name || '',
    }))
  }

  function handleCostMovementSubmit(value: string) {
    const movement = findCostMovementBySelection(costMovements, value)

    if (!movement) {
      return
    }

    setItemEditor((current) => ({
      ...current,
      costMovementSearch: movement.OperationName || '',
      error: null,
      item: applyCostMovementToItem(current.item, movement),
    }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canMutate || isMutationLocked) {
      return
    }

    const formDateError = validateFormDates(form, t)

    if (formDateError) {
      setError(formDateError)
      return
    }

    const payload = buildOrderPayload({
      form,
      order,
      selectedAgreement,
      selectedResponsibleUser,
      selectedStorage,
      selectedSupplier,
    })
    const validationError = validateOrderPayload(payload, t)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const savedOrder = isEditMode
        ? await updateConsumableOrder(payload, newDocuments, { identity: mutationIdentityRef.current })
        : await createConsumableOrder(payload, newDocuments, { identity: mutationIdentityRef.current })

      if (savedOrder) {
        setOrder(normalizeOrderForForm(savedOrder))
      }

      notifications.show({
        color: 'green',
        message: isEditMode ? t('Прибуткову накладну оновлено') : t('Прибуткову накладну створено'),
      })
      navigate(getOverlayReturnTarget(routeLocation, returnPath).to, { replace: true, state: { mutated: true } })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти прибуткову накладну'))
    } finally {
      setSaving(false)
    }
  }

  const supplierOptions = useMemo(() => toEntityOptions(suppliers), [suppliers])
  const storageOptions = useMemo(() => toEntityOptions(storages), [storages])
  const responsibleOptions = useMemo(() => toEntityOptions(responsibleUsers), [responsibleUsers])
  const productSelectOptions = useMemo(() => toProductOptions(productOptions), [productOptions])
  const productArticleOptions = useMemo(() => toProductArticleOptions(productOptions), [productOptions])
  const costMovementOptions = useMemo(() => toEntityOptions(costMovements, (item) => item?.OperationName || ''), [costMovements])
  const documentRows = order.ConsumablesOrderDocuments || []
  const currencyLabel = selectedAgreement?.Currency?.Code || selectedAgreement?.Currency?.Name || ''
  const supplierLabel = displayValue(getEntityLabel(selectedSupplier))
  const agreementLabel = displayValue(selectedAgreement?.Name || selectedAgreement?.Number)
  const organizationLabel = displayValue(getOrganizationDisplayName(selectedAgreement?.Organization))
  const storageLabel = displayValue(getEntityLabel(selectedStorage))
  const internalNumberLabel = order.Number ? `№ ${order.Number}` : t('Накладна ще без внутрішнього номера')
  const invoiceNumberLabel = form.invoiceNumber ? `№ ${form.invoiceNumber}` : t('Без номера постачальника')
  const invoiceDateLabel = formatInputDate(form.invoiceDate)
  const totalWithoutVat = order.TotalAmountWithoutVAT ?? totals.totalWithoutVat
  const totalWithVat = order.TotalAmount ?? totals.totalWithVat

  return (
    <AppDrawer
      opened
      position="right"
      size="wide"
      title={
        <span style={{ fontFamily: 'var(--font-mono)' }}>
          {isEditMode ? t('Редагування прибуткової накладної') : t('Нова прибуткова накладна')}
        </span>
      }
      onClose={handleCancel}
      footer={canMutate ? (
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={!canSave}
          form="consumable-order-form"
          leftSection={<Save size={16} />}
          loading={isSaving || isCalculating}
          styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
          type="submit"
        >
          {t('Зберегти')}
        </Button>
      ) : undefined}
    >
      <form className="consumable-order-form" id="consumable-order-form" onSubmit={handleSubmit}>
        <Stack gap="md">
          <section className="consumable-order-form-hero">
            <div className="consumable-order-form-hero__main">
              <div className="consumable-order-form-title">
                <div className="consumable-order-form-title__copy">
                  <strong>{invoiceNumberLabel}</strong>
                  {internalNumberLabel !== invoiceNumberLabel ? <span>{internalNumberLabel}</span> : null}
                </div>
                {isPaid ? (
                  <Badge className="app-role-pill is-green" variant="light">
                    {t('Оплачено')}
                  </Badge>
                ) : null}
              </div>
              <div className="consumable-order-form-meta">
                <span>{supplierLabel}</span>
                {agreementLabel ? (
                  <Badge className="app-role-pill consumable-order-form-meta-badge" variant="light">
                    {agreementLabel}
                  </Badge>
                ) : null}
                <span>{storageLabel}</span>
                <span>{invoiceDateLabel}</span>
              </div>
            </div>

            <div className="consumable-order-form-metrics">
              <OrderFormMetric label={t('Позиції')} value={String(visibleItems.length)} />
              <OrderFormMetric label={t('ПДВ')} meta={currencyLabel} value={formatMoney(totals.vat)} />
              <OrderFormMetric label={t('Разом')} meta={currencyLabel} tone="orange" value={formatMoney(totalWithVat)} />
            </div>
          </section>

          {error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          {isEditMode && (
            <Alert color="orange" icon={<CircleAlert size={18} />} variant="light">
              {canMutate
                ? t(EXISTING_ORDER_MUTATION_DISCLOSURE)
                : t('Режим перегляду: для редагування накладної потрібне окреме право.')}
            </Alert>
          )}

          <section className="consumable-order-form-section">
            <OrderFormSectionHeader title={t('Реквізити накладної')} />
            <div className="consumable-order-form-grid consumable-order-form-grid--requisites">
              <SearchableSelect
                className="consumable-order-form-control is-requisites-supplier"
                data={supplierOptions}
                disabled={isEconomicMutationLocked || isFormLocked}
                label={t('Постачальник послуг')}
                placeholder={t('Почніть вводити назву')}
                value={form.supplierSearch}
                onChange={handleSupplierSearchChange}
                onOptionSubmit={handleSupplierSubmit}
              />
              <Select
                className="consumable-order-form-control is-requisites-agreement"
                data={agreementOptions}
                disabled={isEconomicMutationLocked || !selectedSupplier || isFormLocked}
                label={t('Договір')}
                placeholder={t('Оберіть договір')}
                searchable
                value={form.selectedAgreementValue || null}
                onChange={(value) => updateForm({ selectedAgreementValue: value || '' })}
              />
              <TextInput
                className="consumable-order-form-control is-requisites-organization"
                disabled
                label={t('Організація')}
                value={organizationLabel === '—' ? '' : organizationLabel}
              />
              <TextInput
                className="consumable-order-form-control is-requisites-number"
                disabled={isFormLocked}
                label={t('Номер накладної')}
                value={form.invoiceNumber}
                onChange={(event) => updateForm({ invoiceNumber: event.currentTarget.value })}
              />
              <AppDateInput
                className="consumable-order-form-control is-requisites-date"
                disabled={isFormLocked}
                label={t('Дата входу')}
                type="date"
                value={form.invoiceDate}
                onChange={(event) => updateForm({ invoiceDate: event.currentTarget.value })}
              />
              <TextInput
                className="consumable-order-form-control is-requisites-time"
                disabled={isFormLocked}
                label={t('Час')}
                type="time"
                value={form.invoiceTime}
                onChange={(event) => updateForm({ invoiceTime: event.currentTarget.value })}
              />
              <SearchableSelect
                className="consumable-order-form-control is-requisites-storage"
                data={storageOptions}
                disabled={isEconomicMutationLocked || isFormLocked}
                label={t('Склад')}
                placeholder={t('Почніть вводити склад')}
                value={form.storageSearch}
                onChange={handleStorageSearchChange}
                onOptionSubmit={handleStorageSubmit}
              />
              <Textarea
                autosize
                className="consumable-order-form-control is-requisites-comment"
                disabled={isFormLocked}
                label={t('Коментар')}
                minRows={1}
                value={form.comment}
                onChange={(event) => updateForm({ comment: event.currentTarget.value })}
              />
            </div>
          </section>

          <section className={`consumable-order-form-section${form.paymentTaskEnabled ? ' is-enabled' : ''}`}>
            <OrderFormSectionHeader
              action={
                <Checkbox
                  checked={form.paymentTaskEnabled}
                  className="consumable-order-form-toggle"
                  disabled={isFormLocked || isTaskMutationLocked}
                  label={t('Новий')}
                  onChange={(event) => updateForm({ paymentTaskEnabled: event.currentTarget.checked })}
                />
              }
              title={t('Платіжний протокол')}
            />
            {form.paymentTaskEnabled ? (
              <div className="consumable-order-form-grid">
              <AppDateInput
                className="consumable-order-form-control is-compact"
                disabled={isFormLocked || isTaskMutationLocked}
                label={t('Сплатити до')}
                type="date"
                value={form.paymentTaskPayToDate}
                onChange={(event) => updateForm({ paymentTaskPayToDate: event.currentTarget.value })}
              />
              <Select
                className="consumable-order-form-control"
                data={responsibleOptions}
                disabled={isFormLocked || isTaskMutationLocked}
                label={t('Відповідальний')}
                searchable
                value={form.responsibleUserValue || null}
                onChange={(value) => updateForm({ responsibleUserValue: value || '' })}
              />
              <TextInput
                className="consumable-order-form-control is-wide"
                disabled={isFormLocked || isTaskMutationLocked}
                label={t('Коментар до платежу')}
                value={form.paymentTaskComment}
                onChange={(event) => updateForm({ paymentTaskComment: event.currentTarget.value })}
              />
              </div>
            ) : (
              <div className="consumable-order-form-muted-panel">
                <span>{t('Платіжний протокол не створюється для цієї накладної')}</span>
              </div>
            )}
          </section>

          <section className="consumable-order-form-section">
            <OrderFormSectionHeader
              action={
                <Button
                  className="consumable-order-form-add-button"
                  color={CREATE_ACTION_COLOR}
                  disabled={isEconomicMutationLocked || isFormLocked}
                  leftSection={<Plus size={15} />}
                  size="sm"
                  type="button"
                  onClick={openNewItemEditor}
                >
                  {t('Додати')}
                </Button>
              }
              title={t('Позиції')}
            />
            <div className="consumable-order-form-items">
              <div className="consumable-order-form-items__body">
                {activeItems.length > 0 ? (
                  activeItems.map((item, index) => (
                    <OrderFormItemRow
                      key={getItemKey(item, index)}
                      disabled={isEconomicMutationLocked || isMutationLocked}
                      item={item}
                      onEdit={() => openEditItemEditor(item, index)}
                      onToggleDeleted={() => void toggleItemDeleted(item, index)}
                    />
                  ))
                ) : (
                  <div className="consumable-order-form-empty">
                    <Text c="dimmed" size="sm" ta="center">
                      {t('Позицій немає')}
                    </Text>
                  </div>
                )}
              </div>
            </div>
            <div className="consumable-order-form-totals">
              <OrderFormMetric label={t('Сума')} meta={currencyLabel} value={formatMoney(totalWithoutVat)} />
              <OrderFormMetric label={t('ПДВ')} meta={currencyLabel} value={formatMoney(totals.vat)} />
              <OrderFormMetric label={t('Разом')} meta={currencyLabel} tone="orange" value={formatMoney(totalWithVat)} />
            </div>
          </section>

          <section className="consumable-order-form-section">
            <OrderFormSectionHeader
              action={
                <Badge color="gray" variant="light">
                  {documentRows.length}
                </Badge>
              }
              title={t('Документи')}
            />
            <div className="consumable-order-form-documents">
              <FileInput
                clearable
                className="consumable-order-form-control consumable-order-form-upload"
                disabled={isFormLocked}
                label={t('Додати документи')}
                leftSection={<Upload size={16} />}
                multiple
                placeholder={t('Оберіть файли')}
                onChange={handleFilesAdded}
              />
              <div className="consumable-order-form-document-list">
              {documentRows.length > 0 ? documentRows.map((document, index) => {
                const documentUrl = getDocumentUrl(document)

                return (
                  <div
                    key={getDocumentKey(document, index)}
                    className={`consumable-order-form-document-row${document.Deleted ? ' is-deleted' : ''}`}
                  >
                    <span className="consumable-order-form-document-icon" aria-hidden>
                      <FileText size={15} />
                    </span>
                    <div className="consumable-order-form-document-copy">
                      {documentUrl && !document.Deleted ? (
                        <Anchor href={upgradeHttpToHttps(documentUrl)} rel="noreferrer" size="sm" target="_blank">
                          {displayValue(document.FileName || document.Name)}
                        </Anchor>
                      ) : (
                        <Text size="sm">{displayValue(document.FileName || document.Name)}</Text>
                      )}
                      <Text c="dimmed" size="xs">
                        {document.ContentType || t('Файл')}
                      </Text>
                    </div>
                    <TableRowAction
                      action={document.Deleted ? 'restore' : 'delete'}
                      disabled={isMutationLocked}
                      label={document.Deleted ? t('Відновити файл') : t('Видалити файл')}
                      onClick={() => toggleDocumentDeleted(document, index)}
                    />
                  </div>
                )
              }) : (
                <div className="consumable-order-form-empty is-compact">
                  <Text c="dimmed" size="sm" ta="center">
                    {t('Документів немає')}
                  </Text>
                </div>
              )}
              </div>
            </div>
          </section>
        </Stack>
      </form>

      <AppModal centered opened={itemEditor.opened} size={760} title={itemEditor.mode === 'edit' ? t('Редагувати позицію') : t('Додати позицію')} onClose={closeItemEditor}>
        <Stack className="app-compact-form consumable-order-item-modal" gap="md">
          {itemEditor.error && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {itemEditor.error}
            </Alert>
          )}

          <SimpleGrid className="consumable-order-item-modal__grid" cols={{ base: 1, md: 2 }}>
            <Select
              clearable
              data={productSelectOptions}
              disabled={isMutationLocked}
              label={t('Назва товару / послуги')}
              nothingFoundMessage={t('Нічого не знайдено')}
              searchable
              searchValue={itemEditor.productSearch}
              value={getEntityValue(itemEditor.item.ConsumableProduct) || null}
              onChange={(value) => {
                if (value) {
                  handleProductSubmit(value)
                  return
                }

                setItemEditor((current) => ({
                  ...current,
                  articleSearch: '',
                  item: clearEditorProduct(current.item),
                  productSearch: '',
                }))
              }}
              onSearchChange={(value) => {
                setItemEditor((current) => ({
                  ...current,
                  item: shouldKeepEditorProduct(current.item, value) ? current.item : clearEditorProduct(current.item),
                  productSearch: value,
                }))
              }}
            />
            <Select
              clearable
              data={productArticleOptions}
              disabled={isMutationLocked}
              label={t('Артикул')}
              nothingFoundMessage={t('Нічого не знайдено')}
              searchable
              searchValue={itemEditor.articleSearch}
              value={getEntityValue(itemEditor.item.ConsumableProduct) || null}
              onChange={(value) => {
                if (value) {
                  handleProductSubmit(value)
                  return
                }

                setItemEditor((current) => ({
                  ...current,
                  articleSearch: '',
                  item: clearEditorProduct(current.item),
                  productSearch: '',
                }))
              }}
              onSearchChange={(value) => {
                setItemEditor((current) => ({
                  ...current,
                  articleSearch: value,
                  item: shouldKeepEditorProduct(current.item, value) ? current.item : clearEditorProduct(current.item),
                }))
              }}
            />
            <TextInput
              disabled
              label={t('Категорія')}
              value={itemEditor.item.ConsumableProductCategory?.Name || itemEditor.item.ConsumableProduct?.ConsumableProductCategory?.Name || ''}
            />
            <Select
              clearable
              data={costMovementOptions}
              disabled={isMutationLocked}
              label={t('Стаття витрат')}
              nothingFoundMessage={t('Нічого не знайдено')}
              searchable
              searchValue={itemEditor.costMovementSearch}
              value={getEntityValue(itemEditor.item.PaymentCostMovementOperation?.PaymentCostMovement) || null}
              onChange={(value) => {
                if (value) {
                  handleCostMovementSubmit(value)
                  return
                }

                setItemEditor((current) => ({
                  ...current,
                  costMovementSearch: '',
                  item: clearEditorCostMovement(current.item),
                }))
              }}
              onSearchChange={(value) => {
                setItemEditor((current) => ({
                  ...current,
                  costMovementSearch: value,
                  item: shouldKeepEditorCostMovement(current.item, value) ? current.item : clearEditorCostMovement(current.item),
                }))
              }}
            />
            <NumberInput
              allowNegative={false}
              className="consumable-order-item-quantity-input"
              decimalScale={3}
              disabled={isMutationLocked}
              label={t('Кількість')}
              min={0}
              rightSection={
                itemEditor.item.ConsumableProduct?.MeasureUnit?.Name ? (
                  <span className="consumable-order-item-unit-suffix">{itemEditor.item.ConsumableProduct.MeasureUnit.Name}</span>
                ) : null
              }
              rightSectionPointerEvents="none"
              rightSectionWidth={92}
              value={itemEditor.item.Qty || 0}
              onChange={(value) => updateEditorItem({ Qty: toNumber(value) })}
            />
            <NumberInput
              allowNegative={false}
              decimalScale={3}
              disabled={isMutationLocked}
              label={t('Ціна за одиницю')}
              min={0}
              value={itemEditor.item.PricePerItem || 0}
              onChange={(value) => updateEditorItem({ PricePerItem: toNumber(value), TotalPriceWithVAT: undefined })}
            />
            <NumberInput
              allowNegative={false}
              decimalScale={2}
              disabled={isMutationLocked}
              label={`${t('ПДВ')} %`}
              min={0}
              value={itemEditor.item.VatPercent || 0}
              onChange={(value) => updateEditorItem({ VatPercent: toNumber(value) })}
            />
            <NumberInput
              allowNegative={false}
              decimalScale={2}
              disabled={isMutationLocked}
              label={t('Сума ПДВ')}
              min={0}
              value={itemEditor.item.VAT || 0}
              onChange={(value) => overrideEditorVat(toNumber(value))}
            />
            <NumberInput
              allowNegative={false}
              decimalScale={2}
              disabled={isMutationLocked}
              label={t('Разом з ПДВ')}
              min={0}
              value={itemEditor.item.TotalPriceWithVAT || 0}
              onChange={(value) => updateEditorItem({ PricePerItem: 0, TotalPriceWithVAT: toNumber(value) })}
            />
          </SimpleGrid>

          <AppModalFooter className="consumable-order-item-modal__actions">
            <Button disabled={isMutationLocked} leftSection={<X size={16} />} variant="default" onClick={closeItemEditor}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} disabled={isMutationLocked} leftSection={<Save size={16} />} onClick={() => void saveEditorItem()}>
              {t('Зберегти')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </AppDrawer>
  )
}

function OrderFormMetric({
  label,
  meta,
  tone = 'neutral',
  value,
}: {
  label: string
  meta?: string
  tone?: 'neutral' | 'orange'
  value: string
}) {
  return (
    <div className={`consumable-order-form-metric is-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {meta ? <small>{meta}</small> : null}
    </div>
  )
}

function OrderFormSectionHeader({
  action,
  title,
}: {
  action?: ReactNode
  title: string
}) {
  return (
    <div className="consumable-order-form-section-header">
      <Text className="app-section-title" fw={600} size="sm">
        {title}
      </Text>
      {action ? <div className="consumable-order-form-section-header__action">{action}</div> : null}
    </div>
  )
}

function OrderFormItemRow({
  disabled,
  item,
  onEdit,
  onToggleDeleted,
}: {
  disabled: boolean
  item: ConsumablesOrderItem
  onEdit: () => void
  onToggleDeleted: () => void
}) {
  const { t } = useI18n()
  const productName = displayValue(item.ConsumableProduct?.Name)
  const article = displayValue(item.ConsumableProduct?.VendorCode)
  const category = displayValue(item.ConsumableProductCategory?.Name || item.ConsumableProduct?.ConsumableProductCategory?.Name)
  const costMovement = displayValue(item.PaymentCostMovementOperation?.PaymentCostMovement?.OperationName)
  const unitName = item.ConsumableProduct?.MeasureUnit?.Name || ''

  return (
    <div className={`consumable-order-form-item-row${item.Deleted ? ' is-deleted' : ''}`}>
      <div className="consumable-order-form-item-top">
        <div className="consumable-order-form-product-cell">
          <span className="consumable-order-form-product-copy">
            <span>
              <strong>{productName}</strong>
              {item.Deleted ? (
                <Badge className="app-role-pill is-red" size="xs" variant="light">
                  {t('Буде видалено')}
                </Badge>
              ) : null}
            </span>
            <small>{article}</small>
          </span>
        </div>
        <div className="consumable-order-form-row-actions">
          {!item.Deleted ? (
            <TableRowAction action="edit" disabled={disabled} label={t('Редагувати')} onClick={onEdit} />
          ) : null}
          <TableRowAction
            action={item.Deleted ? 'restore' : 'delete'}
            disabled={disabled}
            label={item.Deleted ? t('Відновити') : t('Видалити')}
            onClick={onToggleDeleted}
          />
        </div>
      </div>
      <div className="consumable-order-form-item-details">
        <div className="consumable-order-form-detail-line">
          <OrderFormMetaPill label={t('Категорія')} value={category} />
          <OrderFormMetaPill label={t('Стаття витрат')} value={costMovement} />
          <div className="consumable-order-form-qty-cell">
            <span>{t('К-сть')}</span>
            <strong>{formatAmount(item.Qty)}</strong>
            {unitName ? <small>{unitName}</small> : null}
          </div>
        </div>
        <div className="consumable-order-form-amounts-cell">
          <OrderFormAmountPill label={t('Ціна')} value={formatMoney(item.PricePerItem)} />
          <OrderFormAmountPill label={t('Сума')} value={formatMoney(item.TotalPrice)} />
          <OrderFormAmountPill label={t('ПДВ %')} value={formatAmount(item.VatPercent)} />
          <OrderFormAmountPill label={t('ПДВ')} value={formatMoney(item.VAT)} />
          <OrderFormAmountPill isTotal label={t('Разом')} value={formatMoney(item.TotalPriceWithVAT)} />
        </div>
      </div>
    </div>
  )
}

function OrderFormMetaPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="consumable-order-form-meta-pill">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function OrderFormAmountPill({ isTotal = false, label, value }: { isTotal?: boolean; label: string; value: string }) {
  return (
    <div className={`consumable-order-form-amount-pill${isTotal ? ' is-total' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function createEmptyOrder(): ConsumablesOrder {
  return {
    ConsumablesOrderDocuments: [],
    ConsumablesOrderItems: [],
    OutcomePaymentOrderConsumablesOrders: [],
  }
}

function createEmptyForm(): FormState {
  return {
    comment: '',
    invoiceDate: formatLocalDate(new Date()),
    invoiceNumber: '',
    invoiceTime: toTimeValue(new Date()),
    paymentTaskComment: '',
    paymentTaskEnabled: false,
    paymentTaskPayToDate: formatLocalDate(new Date()),
    responsibleUserValue: '',
    selectedAgreementValue: '',
    selectedStorageValue: '',
    selectedSupplierValue: '',
    storageSearch: '',
    supplierSearch: '',
  }
}

function createEmptyOrderItem(): ConsumablesOrderItem {
  return normalizeCalculatedItem({
    ConsumableProduct: null,
    ConsumableProductCategory: null,
    PaymentCostMovementOperation: null,
    PricePerItem: 0,
    Qty: 1,
    TotalPrice: 0,
    TotalPriceWithVAT: 0,
    VAT: 0,
    VatPercent: 0,
  })
}

function createClosedItemEditor(): ItemEditorState {
  return {
    articleSearch: '',
    costMovementSearch: '',
    error: null,
    index: null,
    item: createEmptyOrderItem(),
    mode: 'create',
    opened: false,
    productSearch: '',
  }
}

function normalizeSupplyOrganization(entity?: NamedEntity | null): SupplyOrganization | null {
  if (!entity) {
    return null
  }

  return entity as SupplyOrganization
}

function toFormState(
  order: ConsumablesOrder,
  supplier: SupplyOrganization | null,
  agreement: SupplyOrganizationAgreement | null,
  storage: ConsumablesStorage | null,
  responsibleUser: User | null,
): FormState {
  const organizationDate = order.OrganizationFromDate ? new Date(order.OrganizationFromDate) : new Date()
  const paymentTaskDate = order.SupplyPaymentTask?.PayToDate ? new Date(order.SupplyPaymentTask.PayToDate) : new Date()

  return {
    comment: order.Comment || '',
    invoiceDate: formatLocalDate(Number.isNaN(organizationDate.getTime()) ? new Date() : organizationDate),
    invoiceNumber: order.OrganizationNumber || '',
    invoiceTime: toTimeValue(Number.isNaN(organizationDate.getTime()) ? new Date() : organizationDate),
    paymentTaskComment: order.SupplyPaymentTask?.Comment || '',
    paymentTaskEnabled: Boolean(order.SupplyPaymentTask?.Id),
    paymentTaskPayToDate: formatLocalDate(Number.isNaN(paymentTaskDate.getTime()) ? new Date() : paymentTaskDate),
    responsibleUserValue: responsibleUser ? getEntityValue(responsibleUser) : '',
    selectedAgreementValue: agreement ? getEntityValue(agreement) : '',
    selectedStorageValue: storage ? getEntityValue(storage) : '',
    selectedSupplierValue: supplier ? getEntityValue(supplier) : '',
    storageSearch: storage ? getEntityLabel(storage) : '',
    supplierSearch: supplier ? getEntityLabel(supplier) : '',
  }
}

function validateFormDates(form: FormState, t: (value: string) => string): string | null {
  if (!isValidDateInput(form.invoiceDate)) {
    return t('Вкажіть дату входу')
  }

  if (!isValidTimeInput(form.invoiceTime)) {
    return t('Вкажіть час накладної')
  }

  if (form.paymentTaskEnabled && !isValidDateInput(form.paymentTaskPayToDate)) {
    return t('Вкажіть дату оплати')
  }

  return null
}

function resolveEditorItemSelections(
  editor: ItemEditorState,
  products: ConsumableProduct[],
  costMovements: PaymentCostMovement[],
): ConsumablesOrderItem {
  const itemWithProduct = resolveEditorProductSelection(editor, products)

  return resolveEditorCostMovementSelection(editor, itemWithProduct, costMovements)
}

function resolveEditorProductSelection(editor: ItemEditorState, products: ConsumableProduct[]): ConsumablesOrderItem {
  if (editor.item.ConsumableProduct) {
    return editor.item
  }

  const product =
    findProductBySelection(products, editor.productSearch) ||
    findProductBySelection(products, editor.articleSearch)

  return product ? applyProductToItem(editor.item, product) : editor.item
}

function applyProductToItem(item: ConsumablesOrderItem, product: ConsumableProduct): ConsumablesOrderItem {
  return normalizeCalculatedItem({
    ...item,
    ConsumableProduct: product,
    ConsumableProductCategory: product.ConsumableProductCategory || item.ConsumableProductCategory,
  })
}

function findProductBySelection(products: ConsumableProduct[], value: string): ConsumableProduct | null {
  const normalizedValue = normalizeSearchValue(value)

  if (!normalizedValue) {
    return null
  }

  return products.find((product) => productSelectionValues(product).some((candidate) => normalizeSearchValue(candidate) === normalizedValue)) || null
}

function productSelectionValues(product: ConsumableProduct): string[] {
  return [
    getEntityValue(product),
    product.Name || '',
    product.VendorCode || '',
    joinTruthyParts([product.VendorCode, product.Name], ' - '),
  ]
}

function shouldKeepEditorProduct(item: ConsumablesOrderItem, value: string): boolean {
  const product = item.ConsumableProduct
  const normalizedValue = normalizeSearchValue(value)

  if (!product || !normalizedValue) {
    return false
  }

  return productSelectionValues(product).some((candidate) => normalizeSearchValue(candidate) === normalizedValue)
}

function resolveEditorCostMovementSelection(
  editor: ItemEditorState,
  item: ConsumablesOrderItem,
  movements: PaymentCostMovement[],
): ConsumablesOrderItem {
  if (item.PaymentCostMovementOperation?.PaymentCostMovement) {
    return item
  }

  const movement = findCostMovementBySelection(movements, editor.costMovementSearch)

  return movement ? applyCostMovementToItem(item, movement) : item
}

function applyCostMovementToItem(item: ConsumablesOrderItem, movement: PaymentCostMovement): ConsumablesOrderItem {
  return {
    ...item,
    PaymentCostMovementOperation: {
      ...(item.PaymentCostMovementOperation || {}),
      PaymentCostMovement: movement,
    },
  }
}

function findCostMovementBySelection(movements: PaymentCostMovement[], value: string): PaymentCostMovement | null {
  const normalizedValue = normalizeSearchValue(value)

  if (!normalizedValue) {
    return null
  }

  return movements.find((movement) => costMovementSelectionValues(movement).some((candidate) => normalizeSearchValue(candidate) === normalizedValue)) || null
}

function costMovementSelectionValues(movement: PaymentCostMovement): string[] {
  return [
    getEntityValue(movement),
    movement.OperationName || '',
  ]
}

function shouldKeepEditorCostMovement(item: ConsumablesOrderItem, value: string): boolean {
  const movement = item.PaymentCostMovementOperation?.PaymentCostMovement
  const normalizedValue = normalizeSearchValue(value)

  if (!movement || !normalizedValue) {
    return false
  }

  return costMovementSelectionValues(movement).some((candidate) => normalizeSearchValue(candidate) === normalizedValue)
}

function calculateLocalTotals(items: ConsumablesOrderItem[]) {
  return items.reduce(
    (total, item) => ({
      totalWithVat: roundConsumableMoney(total.totalWithVat + (item.TotalPriceWithVAT || 0)),
      totalWithoutVat: roundConsumableMoney(total.totalWithoutVat + (item.TotalPrice || 0)),
      vat: roundConsumableMoney(total.vat + (item.VAT || 0)),
    }),
    { totalWithVat: 0, totalWithoutVat: 0, vat: 0 },
  )
}

function applyLocalOrderTotals(order: ConsumablesOrder): ConsumablesOrder {
  const visibleItems = (order.ConsumablesOrderItems || []).filter((item) => !item.Deleted)
  const localTotals = calculateLocalTotals(visibleItems)

  return {
    ...order,
    TotalAmount: localTotals.totalWithVat,
    TotalAmountWithoutVAT: localTotals.totalWithoutVat,
  }
}

function mergeCalculatedOrderPreservingLocalState(
  calculatedOrder: ConsumablesOrder,
  fallbackOrder: ConsumablesOrder,
): ConsumablesOrder {
  const normalizedCalculated = normalizeOrderForForm(calculatedOrder)
  const fallbackItems = fallbackOrder.ConsumablesOrderItems || []
  const fallbackActiveItems = fallbackItems.filter((item) => !item.Deleted)
  const calculatedItems = normalizedCalculated.ConsumablesOrderItems || []
  let activeCalculatedIndex = 0

  const mergedItems =
    calculatedItems.length === fallbackActiveItems.length
      ? fallbackItems.map((localItem) => {
          if (localItem.Deleted) {
            return localItem
          }

          const calculatedItem = calculatedItems[activeCalculatedIndex]
          activeCalculatedIndex += 1

          if (!calculatedItem) {
            return localItem
          }

          return {
            ...calculatedItem,
            Id: localItem.Id && localItem.Id > 0 ? localItem.Id : localItem.Id ?? -1,
            NetUid: localItem.NetUid || calculatedItem.NetUid,
            ...(hasManualConsumableVatOverride(localItem)
              ? {
                  TotalPrice: localItem.TotalPrice,
                  VAT: localItem.VAT,
                  VatPercent: localItem.VatPercent,
                }
              : {}),
          }
        })
      : calculatedItems

  const mergedVisibleTotals = calculateLocalTotals(mergedItems.filter((item) => !item.Deleted))

  return {
    ...normalizedCalculated,
    ConsumablesOrderDocuments: fallbackOrder.ConsumablesOrderDocuments || [],
    ConsumablesOrderItems: mergedItems,
    TotalAmount:
      typeof normalizedCalculated.TotalAmount === 'number' && Number.isFinite(normalizedCalculated.TotalAmount)
        ? normalizedCalculated.TotalAmount
        : mergedVisibleTotals.totalWithVat,
    TotalAmountWithoutVAT:
      typeof normalizedCalculated.TotalAmountWithoutVAT === 'number' &&
      Number.isFinite(normalizedCalculated.TotalAmountWithoutVAT)
        ? normalizedCalculated.TotalAmountWithoutVAT
        : mergedVisibleTotals.totalWithoutVat,
  }
}

function flattenConsumableProducts(categories: ConsumableProductCategory[]): ConsumableProduct[] {
  const products: ConsumableProduct[] = []

  for (const category of categories) {
    for (const product of category.ConsumableProducts || []) {
      products.push({
        ...product,
        ConsumableProductCategory: product.ConsumableProductCategory || {
          ...category,
          ConsumableProducts: undefined,
        },
      })
    }
  }

  return products
}

function toEntityOptions<T extends NamedEntity>(entities: T[], labelGetter = getEntityLabel): SelectOption[] {
  const options: SelectOption[] = []

  for (const entity of entities) {
    const value = getEntityValue(entity)
    const label = labelGetter(entity) || value

    if (value) {
      options.push({ label, value })
    }
  }

  return options
}

function toProductOptions(products: ConsumableProduct[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const product of products) {
    const value = getEntityValue(product)
    const label = joinTruthyParts([product.VendorCode, product.Name], ' - ') || value

    if (value) {
      options.push({ label, value })
    }
  }

  return options
}

function toProductArticleOptions(products: ConsumableProduct[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const product of products) {
    const value = getEntityValue(product)
    const label = joinTruthyParts([product.VendorCode, product.Name], ' - ') || value

    if (value) {
      options.push({ label, value })
    }
  }

  return options
}

function toAgreementOptions(agreements: SupplyOrganizationAgreement[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const agreement of agreements) {
    const value = getEntityValue(agreement)
    const label =
      joinTruthyParts([agreement.Name || agreement.Number, agreement.Currency?.Code || agreement.Currency?.Name, agreement.Organization?.Name], ' / ') ||
      value

    if (value) {
      options.push({ label, value })
    }
  }

  return options
}

function joinTruthyParts(parts: Array<string | undefined>, separator: string): string {
  const truthyParts: string[] = []

  for (const part of parts) {
    if (part) {
      truthyParts.push(part)
    }
  }

  return truthyParts.join(separator)
}

function toggleDeletedItemAtIndex(items: ConsumablesOrderItem[], index: number): ConsumablesOrderItem[] {
  return items.reduce<ConsumablesOrderItem[]>((nextItems, currentItem, currentIndex) => {
    if (currentIndex !== index) {
      nextItems.push(currentItem)
      return nextItems
    }

    if (!currentItem.Id || currentItem.Id < 0) {
      return nextItems
    }

    nextItems.push({
      ...currentItem,
      Deleted: !currentItem.Deleted,
    })

    return nextItems
  }, [])
}

function includeEntity<T extends NamedEntity>(entities: T[], entity: T | null): T[] {
  if (!entity) {
    return entities
  }

  const entityValue = getEntityValue(entity)

  if (!entityValue || entities.some((item) => getEntityValue(item) === entityValue)) {
    return entities
  }

  return [entity, ...entities]
}

function includeSupplierAgreement(
  suppliers: SupplyOrganization[],
  supplier: SupplyOrganization | null,
  agreement: SupplyOrganizationAgreement | null,
): SupplyOrganization[] {
  if (!supplier) {
    return suppliers
  }

  const supplierValue = getEntityValue(supplier)
  const baseSuppliers = includeEntity(suppliers, supplier)

  if (!agreement) {
    return baseSuppliers
  }

  return baseSuppliers.map((item) => {
    if (getEntityValue(item) !== supplierValue) {
      return item
    }

    const agreements = item.SupplyOrganizationAgreements || []
    const agreementValue = getEntityValue(agreement)

    if (!agreementValue || agreements.some((currentAgreement) => getEntityValue(currentAgreement) === agreementValue)) {
      return item
    }

    return {
      ...item,
      SupplyOrganizationAgreements: [agreement, ...agreements],
    }
  })
}

function cloneOrderItem(item: ConsumablesOrderItem): ConsumablesOrderItem {
  return {
    ...item,
    ConsumableProduct: item.ConsumableProduct ? { ...item.ConsumableProduct } : null,
    ConsumableProductCategory: item.ConsumableProductCategory ? { ...item.ConsumableProductCategory } : null,
    PaymentCostMovementOperation: item.PaymentCostMovementOperation
      ? {
          ...item.PaymentCostMovementOperation,
          PaymentCostMovement: item.PaymentCostMovementOperation.PaymentCostMovement
            ? { ...item.PaymentCostMovementOperation.PaymentCostMovement }
            : null,
        }
      : null,
  }
}

function clearEditorProduct(item: ConsumablesOrderItem): ConsumablesOrderItem {
  return {
    ...item,
    ConsumableProduct: null,
    ConsumableProductCategory: null,
  }
}

function clearEditorCostMovement(item: ConsumablesOrderItem): ConsumablesOrderItem {
  return {
    ...item,
    PaymentCostMovementOperation: null,
  }
}

function normalizeSearchValue(value?: string | null): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk')
}

function getEntityValue(entity?: NamedEntity | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

function getEntityLabel(entity?: NamedEntity | null): string {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code || entity?.Number || ''
}

function getItemKey(item: ConsumablesOrderItem, index: number): string {
  return String(item.NetUid || item.Id || `${item.ConsumableProduct?.NetUid || item.ConsumableProduct?.Id || 'item'}-${index}`)
}

function isSameDocument(first: ConsumablesOrderDocument, second: ConsumablesOrderDocument): boolean {
  if (first.NetUid && second.NetUid) {
    return first.NetUid === second.NetUid
  }

  if (first.Id && second.Id) {
    return first.Id === second.Id
  }

  const firstKey = getDocumentFallbackKey(first)

  return Boolean(firstKey && firstKey === getDocumentFallbackKey(second))
}

function getDocumentKey(document: ConsumablesOrderDocument, index: number): string {
  return String(document.NetUid || document.Id || getDocumentFallbackKey(document) || `document-${index}`)
}

function getDocumentFallbackKey(document: ConsumablesOrderDocument): string {
  return [
    getDocumentUrl(document),
    document.FileName || document.Name,
    document.ContentType,
  ].filter(Boolean).join(':')
}

function getDocumentUrl(document: ConsumablesOrderDocument): string | undefined {
  return (
    document.DocumentUrl ||
    document.DocumentURL ||
    document.PdfDocumentURL ||
    document.PdfDocumentUrl ||
    document.URL ||
    document.Url ||
    document.url
  )
}

function createLocalId(): string {
  return `local-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`
}

function removeFirstMatchingFile(files: File[], document: ConsumablesOrderDocument): File[] {
  let removed = false

  return files.filter((file) => {
    const isMatch =
      !removed &&
      file.name === document.FileName &&
      (!document.ContentType || file.type === document.ContentType)

    if (isMatch) {
      removed = true
      return false
    }

    return true
  })
}

function isValidDateInput(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const date = new Date(`${value}T00:00:00`)

  return !Number.isNaN(date.getTime()) && formatLocalDate(date) === value
}

function isValidTimeInput(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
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

function formatAmount(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? amountFormatter.format(value) : '—'
}

function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '—'
}

function formatInputDate(value: string): string {
  if (!value) {
    return '—'
  }

  const [year, month, day] = value.split('-')

  return year && month && day ? `${day}.${month}.${year.slice(2)}` : value
}

// Empty values render blank (docs/ui-patterns.md §5).
function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value || ''
}
