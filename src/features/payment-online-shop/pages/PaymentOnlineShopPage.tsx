import { useBusyState } from '../../../shared/hooks/useBusyState'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Button,
  Alert,
  Badge,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { CircleAlert, RotateCcw, Search } from 'lucide-react'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { useLocation } from 'react-router-dom'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  readUrlPositiveIntParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { useAuth } from '../../auth/useAuth'
import {
  addPaymentImage,
  editPaymentImage,
  getPaymentShopItemForRefresh,
  getPaymentShopItemsPage,
  reconcilePaymentImageAdd,
} from '../api/paymentOnlineShopApi'
import { PaymentImageEditModal } from '../components/PaymentImageEditModal'
import { PaymentShopDetailDrawer } from '../components/PaymentShopDetailDrawer'
import {
  classifyRetailPaymentImageMutationFailure,
  createAddPaymentImageMutationPayload,
  ensurePaymentImageReplayFileMatches,
  getRetailPaymentImageConcurrencyCode,
  isDefinitiveRetailPaymentImageConcurrencyConflict,
  isSameAddPaymentImageMutation,
  RETAIL_PAYMENT_IMAGE_ITEM_VERSION_CONFLICT,
} from '../paymentImageMutation'
import { RetailPaymentStatusType } from '../types'
import { getRetailPaymentStatusPresentation } from '../retailPaymentStatus'
import type {
  AddPaymentImagePayload,
  PaymentShopFilters,
  PaymentShopItem,
  PaymentTypeValue,
  RetailClientPaymentImageItem,
} from '../types'
import {
  SalesPendingMutationRecoveredError,
  usePersistentSalesMutation,
  usePersistentSalesMutationReconciliation,
  type PersistentSalesMutationReconciliation,
} from '../../sales-ukraine/persistentSalesMutation'
import type { AddPaymentImageMutationPayload } from '../paymentImageMutation'
import './payment-online-shop-page.css'

const LazyIncomeCashflowShopDrawer = lazy(() =>
  import('../../income-cashflows/components/IncomeCashflowShopDrawer').then((module) => ({
    default: module.IncomeCashflowShopDrawer,
  })),
)

const EMPTY_FILTERS: PaymentShopFilters = {
  saleDateFrom: '',
  saleDateTo: '',
  saleNumber: '',
  phoneNumber: '',
}

const PAYMENT_SHOP_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['create', 'saleCreate', 'saleNumber'],
    right: ['incomeCashOrder', 'view'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', { dateStyle: 'short', timeStyle: 'short' })
const priceFormatter = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function usePaymentOnlineShopModel() {
  const { t } = useI18n()
  const { hasPermission, user } = useAuth()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [urlInitialFilters] = useState<PaymentShopFilters>(() => ({
    phoneNumber: initialSearchParams.get('phone') || '',
    saleDateFrom: readUrlDateParam(initialSearchParams, 'from', ''),
    saleDateTo: readUrlDateParam(initialSearchParams, 'to', ''),
    saleNumber: initialSearchParams.get('q') || '',
  }))
  const [incomeOrderParams, setIncomeOrderParams] = useState<URLSearchParams | null>(null)
  const [filterDraft, setFilterDraft] = useValueState<PaymentShopFilters>(urlInitialFilters)
  const [activeFilters, setActiveFilters] = useValueState<PaymentShopFilters>(urlInitialFilters)
  const [items, setItems] = useValueState<PaymentShopItem[]>([])
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))

  useUrlQuerySync({
    from: activeFilters.saleDateFrom || null,
    to: activeFilters.saleDateTo || null,
    q: activeFilters.saleNumber.trim() || null,
    phone: activeFilters.phoneNumber.trim() || null,
    page: page > 1 ? String(page) : null,
  })
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [totalRowsQty, setTotalRowsQty] = useValueState(0)
  const [selectedItem, setSelectedItem] = useValueState<PaymentShopItem | null>(null)
  const [editItem, setEditItem] = useValueState<RetailClientPaymentImageItem | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [createError, setCreateError] = useValueState<string | null>(null)
  const [createNotice, setCreateNotice] = useValueState<string | null>(null)
  const [editError, setEditError] = useValueState<string | null>(null)
  const [editNotice, setEditNotice] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isCreating, setCreating, tryStartCreating] = useBusyState()
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isRefreshingEdit, setRefreshingEdit] = useValueState(false)
  const isEditOpenRef = useRef(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const runAddPaymentMutation = usePersistentSalesMutation(
    'retail-payment-image-add',
    `payment-online-shop:add:${selectedItem?.Id ?? 'closed'}`,
    classifyRetailPaymentImageMutationFailure,
  )
  const reconcileLegacyAddPaymentMutation =
    usePersistentSalesMutationReconciliation(
      'retail-payment-image-add',
      'payment-online-shop:add',
    )
  const reconcileCurrentAddPaymentMutation =
    usePersistentSalesMutationReconciliation(
      'retail-payment-image-add',
      `payment-online-shop:add:${selectedItem?.Id ?? 'closed'}`,
    )
  const runEditPaymentMutation = usePersistentSalesMutation(
    'retail-payment-image-update',
    `payment-online-shop:update:${editItem?.Id ?? 'closed'}`,
    classifyRetailPaymentImageMutationFailure,
  )
  const canCreatePayment = hasPermission(PermissionKeys.OnlineShopPayment.Payment.Create)
  const canEditPayment = hasPermission(PermissionKeys.OnlineShopPayment.Payment.Edit)
  const canCreateIncomeOrder = hasPermission(PermissionKeys.OnlineShopPayment.IncomeOrder.Create)

  usePaymentShopLoader({ activeFilters, page, pageSize, reloadKey, setError, setItems, setLoading, setTotalRowsQty })

  const [debouncedSaleNumber] = useDebouncedValue(filterDraft.saleNumber, 400)
  const [debouncedPhoneNumber] = useDebouncedValue(filterDraft.phoneNumber, 400)

  useEffect(() => {
    if (debouncedSaleNumber !== filterDraft.saleNumber || debouncedPhoneNumber !== filterDraft.phoneNumber) {
      return
    }

    if (debouncedSaleNumber === activeFilters.saleNumber && debouncedPhoneNumber === activeFilters.phoneNumber) {
      return
    }

    setPage(1)
    setActiveFilters((current) => ({ ...current, phoneNumber: debouncedPhoneNumber, saleNumber: debouncedSaleNumber }))
  }, [
    activeFilters.phoneNumber,
    activeFilters.saleNumber,
    debouncedPhoneNumber,
    debouncedSaleNumber,
    filterDraft.phoneNumber,
    filterDraft.saleNumber,
    setActiveFilters,
    setPage,
  ])

  const openDetail = useCallback(
    (item: PaymentShopItem) => {
      setCreateError(null)
      setCreateNotice(null)
      setSelectedItem(item)
    },
    [setCreateError, setCreateNotice, setSelectedItem],
  )

  const closeDetail = useCallback(() => {
    setSelectedItem(null)
    setCreateError(null)
    setCreateNotice(null)
    reload()
  }, [setCreateError, setCreateNotice, setSelectedItem])

  const createIncomeOrder = useCallback(
    (item: PaymentShopItem) => {
      if (!hasPermission(PermissionKeys.OnlineShopPayment.IncomeOrder.Create)) {
        return
      }

      setIncomeOrderParams(buildIncomeOrderParams(item))
    },
    [hasPermission],
  )

  const openEditItem = useCallback(
    (item: RetailClientPaymentImageItem) => {
      if (!hasPermission(PermissionKeys.OnlineShopPayment.Payment.Edit)) {
        return
      }

      isEditOpenRef.current = true
      setEditError(null)
      setEditNotice(null)
      setEditItem(item)
    },
    [hasPermission, setEditError, setEditItem, setEditNotice],
  )

  const closeEditItem = useCallback(() => {
    isEditOpenRef.current = false
    setRefreshingEdit(false)
    setEditError(null)
    setEditNotice(null)
    setEditItem(null)
  }, [setEditError, setEditItem, setEditNotice, setRefreshingEdit])

  function applyFilters() {
    setPage(1)
    setActiveFilters(filterDraft)
  }

  function resetFilters() {
    setPage(1)
    setFilterDraft(EMPTY_FILTERS)
    setActiveFilters(EMPTY_FILTERS)
  }

  function changeSaleDate(range: { from: string; to: string }) {
    const next = { ...filterDraft, saleDateFrom: range.from, saleDateTo: range.to }
    setFilterDraft(next)

    if (next.saleDateFrom && next.saleDateTo && next.saleDateFrom > next.saleDateTo) {
      return
    }

    setPage(1)
    setActiveFilters((current) => ({ ...current, saleDateFrom: next.saleDateFrom, saleDateTo: next.saleDateTo }))
  }

  async function handleAddPayment(
    payload: Omit<AddPaymentImagePayload, 'paymentImageId' | 'user'>,
  ): Promise<boolean> {
    if (!hasPermission(PermissionKeys.OnlineShopPayment.Payment.Create) || !selectedItem?.Id) {
      return false
    }

    setCreateError(null)
    setCreateNotice(null)
    if (!tryStartCreating()) {
      return false
    }

    try {
      const requestPayload: AddPaymentImagePayload = {
        ...payload,
        paymentImageId: selectedItem.Id,
        user: user,
      }
      const mutationPayload =
        await createAddPaymentImageMutationPayload(requestPayload)

      const processReconciliation = async (
        reconciliation: PersistentSalesMutationReconciliation<
          AddPaymentImageMutationPayload,
          PaymentShopItem
        > | null,
      ): Promise<'continue' | 'review' | 'satisfied'> => {
        if (!reconciliation || reconciliation.status === 'not-found') {
          return 'continue'
        }

        if (reconciliation.status === 'pending') {
          throw new Error(
            t(
              'Попередня оплата ще обробляється сервером. Оновіть список і повторіть звірення.',
            ),
          )
        }

        const recoveredPayment = reconciliation.result

        if (
          recoveredPayment.Id !==
          reconciliation.payload.paymentImageId
        ) {
          throw new Error(
            t(
              'Сервер повернув оплату іншого продажу. Новий платіж не створено.',
            ),
          )
        }

        setItems((current) =>
          replacePaymentShopItem(current, recoveredPayment),
        )
        reload()

        if (
          isSameAddPaymentImageMutation(
            reconciliation.payload,
            mutationPayload,
          )
        ) {
          setSelectedItem(null)
          notifications.show({
            color: 'green',
            message: t('Платіж уже створено та звірено'),
          })
          await openConfirmedIncomeOrder(recoveredPayment)
          return 'satisfied'
        }

        if (
          reconciliation.payload.paymentImageId ===
          mutationPayload.paymentImageId
        ) {
          const notice = t(
            'Попередню оплату цього продажу звірено. Поточні введені дані ще не надсилалися; перевірте оновлену суму.',
          )
          setSelectedItem(recoveredPayment)
          setCreateNotice(notice)
          notifications.show({ color: 'yellow', message: notice })
          return 'review'
        }

        return 'continue'
      }

      const legacyOutcome = await processReconciliation(
        await reconcileLegacyAddPaymentMutation<
          AddPaymentImageMutationPayload,
          PaymentShopItem
        >(reconcilePaymentImageAdd),
      )

      if (legacyOutcome === 'satisfied') {
        return true
      }

      if (legacyOutcome === 'review') {
        return false
      }

      const currentOutcome = await processReconciliation(
        await reconcileCurrentAddPaymentMutation<
          AddPaymentImageMutationPayload,
          PaymentShopItem
        >(reconcilePaymentImageAdd),
      )

      if (currentOutcome === 'satisfied') {
        return true
      }

      if (currentOutcome === 'review') {
        return false
      }

      const createdPayment = await runAddPaymentMutation(
        mutationPayload,
        async (persistedPayload, operation) => {
          ensurePaymentImageReplayFileMatches(
            persistedPayload.file,
            mutationPayload.file,
          )

          return addPaymentImage(
            {
              amount: persistedPayload.amount,
              comment: persistedPayload.comment,
              image: requestPayload.image,
              paymentImageId: persistedPayload.paymentImageId,
              paymentType: persistedPayload.paymentType,
              user: persistedPayload.user,
            },
            operation,
          )
        },
      )

      if (
        !createdPayment ||
        createdPayment.Id !== requestPayload.paymentImageId
      ) {
        throw new Error(
          t(
            'Сервер не повернув поточну оплату магазину. Результат потрібно звірити перед повтором.',
          ),
        )
      }

      setItems((current) =>
        replacePaymentShopItem(current, createdPayment),
      )
      setSelectedItem(null)
      reload()
      notifications.show({ color: 'green', message: t('Платіж створено') })
      await openConfirmedIncomeOrder(createdPayment)
      return true
    } catch (addError) {
      if (addError instanceof SalesPendingMutationRecoveredError) {
        reload()
        setCreateNotice(t(addError.message))
        notifications.show({
          color: 'yellow',
          message: t(addError.message),
        })
        return false
      }

      if (isDefinitiveRetailPaymentImageConcurrencyConflict(addError)) {
        const conflictMessage = t(
          'Статус оплати змінився під час збереження. Ми оновили платіж; введені сума, тип, коментар і файл залишилися у формі. Перевірте дані та повторіть дію.',
        )
        const refreshed = await refreshSelectedPaymentForCreate(
          conflictMessage,
        )

        notifications.show({
          color: refreshed ? 'yellow' : 'red',
          message: conflictMessage,
        })
        return false
      }

      setCreateError(addError instanceof Error ? addError.message : t('Сталася помилка, заповніть поля!'))
      return false
    } finally {
      setCreating(false)
    }
  }

  async function openConfirmedIncomeOrder(payment: PaymentShopItem): Promise<void> {
    if (!hasPermission(PermissionKeys.OnlineShopPayment.IncomeOrder.Create)) return

    // Confirmation has already committed. A refresh failure must not invite
    // resubmitting it or open an order with the stale pre-confirmation balance.
    try {
      if (!payment.Id) throw new Error('Payment identity missing')
      const fresh = await getPaymentShopItemForRefresh(payment.Id, payment.Sale?.SaleNumber?.Value || '')
      if (!fresh) throw new Error('Payment no longer available')
      if (isIncomeOrderAvailable(fresh)) {
        createIncomeOrder(fresh)
      }
    } catch {
      notifications.show({
        color: 'yellow',
        message: t('Підтвердження збережено, але дані для прибуткового ордера не вдалося оновити. Оновіть список і відкрийте ордер вручну; повторно підтверджувати оплату не потрібно.'),
      })
    }
  }

  async function refreshSelectedPaymentForCreate(
    successMessage: string,
  ): Promise<boolean> {
    const paymentImageId = selectedItem?.Id
    const saleNumber = selectedItem?.Sale?.SaleNumber?.Value || ''

    if (!paymentImageId || !saleNumber) {
      setCreateError(
        t('Не вдалося визначити платіж для оновлення. Закрийте форму та відкрийте її повторно.'),
      )
      return false
    }

    try {
      const freshPayment = await getPaymentShopItemForRefresh(
        paymentImageId,
        saleNumber,
      )

      if (!freshPayment) {
        setSelectedItem(null)
        setCreateNotice(null)
        setCreateError(
          t('Оплату вже видалено або вона недоступна. Список оновлено.'),
        )
        reload()
        return false
      }

      setSelectedItem(freshPayment)
      setItems((current) => replacePaymentShopItem(current, freshPayment))
      setCreateError(null)
      setCreateNotice(successMessage)
      return true
    } catch (refreshError) {
      setCreateError(
        refreshError instanceof Error
          ? refreshError.message
          : t('Не вдалося оновити дані оплати'),
      )
      return false
    }
  }

  async function refreshEditingPayment(
    successMessage = t(
      'Актуальні дані завантажено. Перевірте введені значення та повторіть збереження.',
    ),
  ): Promise<boolean> {
    const paymentImageId = selectedItem?.Id
    const paymentImageItemId = editItem?.Id
    const saleNumber = selectedItem?.Sale?.SaleNumber?.Value || ''

    if (!paymentImageId || !paymentImageItemId || !saleNumber) {
      setEditError(
        t('Не вдалося визначити платіж для оновлення. Закрийте форму та відкрийте її повторно.'),
      )
      return false
    }

    if (!isEditOpenRef.current) {
      return false
    }

    setRefreshingEdit(true)

    try {
      const freshPayment = await getPaymentShopItemForRefresh(
        paymentImageId,
        saleNumber,
      )
      const freshItem = freshPayment?.RetailClientPaymentImageItems?.find(
        (item) => item.Id === paymentImageItemId,
      )

      if (!isEditOpenRef.current) {
        return false
      }

      if (!freshPayment || !freshItem) {
        isEditOpenRef.current = false
        setEditItem(null)
        setEditNotice(null)
        setEditError(
          t('Підтвердження оплати вже видалено або недоступне. Список оновлено.'),
        )
        reload()
        return false
      }

      setSelectedItem(freshPayment)
      setItems((current) => replacePaymentShopItem(current, freshPayment))

      if (freshItem.IsLocked) {
        isEditOpenRef.current = false
        setEditItem(null)
        setEditNotice(null)
        notifications.show({
          color: 'yellow',
          message: t(
            'Оплату вже проведено бухгалтерією. Редагування більше недоступне.',
          ),
        })
        return false
      }

      // The edit form key is the stable item identity, not RowVersion, so the
      // user's amount/comment draft survives while the concurrency token and
      // server summary are refreshed underneath it.
      setEditItem(freshItem)
      setEditError(null)
      setEditNotice(successMessage)
      return true
    } catch (refreshError) {
      setEditError(
        refreshError instanceof Error
          ? refreshError.message
          : t('Не вдалося оновити дані оплати'),
      )
      return false
    } finally {
      setRefreshingEdit(false)
    }
  }

  async function handleEditPayment(
    amount: number,
    comment: string,
    paymentType: PaymentTypeValue,
  ) {
    if (!hasPermission(PermissionKeys.OnlineShopPayment.Payment.Edit) || !editItem || !selectedItem?.Id) {
      return
    }

    if (!editItem.RowVersion) {
      setEditError(t('Дані платежу застаріли. Оновіть список перед редагуванням.'))
      return
    }

    setEditError(null)
    if (!tryStartSaving()) {
      return
    }

    try {
      const requestPayload = {
        amount,
        comment,
        item: editItem,
        paymentImageId: selectedItem.Id,
        paymentType,
        user: user,
      }
      const updatedItem = await runEditPaymentMutation(
        requestPayload,
        editPaymentImage,
      )

      if (updatedItem?.RetailClientPaymentImageItems) {
        setSelectedItem(updatedItem)
        setItems((current) => replacePaymentShopItem(current, updatedItem))
      } else {
        // Never keep the stale RowVersion after a committed update.
        setSelectedItem(null)
      }
      setEditItem(null)
      isEditOpenRef.current = false
      setEditNotice(null)
      reload()
    } catch (saveError) {
      if (saveError instanceof SalesPendingMutationRecoveredError) {
        const notice = t(saveError.message)
        setEditNotice(notice)
        await refreshEditingPayment(notice)
        notifications.show({
          color: 'yellow',
          message: notice,
        })
        return
      }
      if (isDefinitiveRetailPaymentImageConcurrencyConflict(saveError)) {
        const conflictCode = getRetailPaymentImageConcurrencyCode(saveError)
        const conflictMessage =
          conflictCode === RETAIL_PAYMENT_IMAGE_ITEM_VERSION_CONFLICT
            ? t(
                'Це підтвердження оплати змінив інший користувач. Ми завантажили актуальну версію; ваші введені значення збережено у формі.',
              )
            : t(
                'Загальний статус оплати змінився під час збереження. Ми оновили платіж; перевірте дані та повторіть дію.',
              )

        setEditError(null)
        setEditNotice(conflictMessage)
        await refreshEditingPayment(conflictMessage)
        notifications.show({
          color: 'yellow',
          message: conflictMessage,
        })
        return
      }

      const message =
        saveError instanceof Error
          ? saveError.message
          : t('Не вдалося виконати запит')
      setEditError(message)
    } finally {
      setSaving(false)
    }
  }

  const columns = usePaymentShopColumns(
    openDetail,
    canCreateIncomeOrder ? createIncomeOrder : undefined,
  )
  const totalPages = totalRowsQty > 0 ? Math.max(1, Math.ceil(totalRowsQty / pageSize)) : undefined
  const hasNext = totalPages ? page < totalPages : items.length === pageSize

  return {
    activeFilters, applyFilters, canCreatePayment, changeSaleDate, canEditPayment, closeDetail, closeEditItem, columns, createError, createNotice, editError, editItem, editNotice,
    error, filterDraft, handleAddPayment, handleEditPayment, hasNext, isCreating, isLoading, isRefreshingEdit,
    isSaving, items, openDetail, openEditItem, page, pageSize, refreshEditingPayment, reload, resetFilters,
    selectedItem, setFilterDraft, setPage, setPageSize,
    totalPages, incomeOrderParams, setIncomeOrderParams,
  }
}

function usePaymentShopLoader({
  activeFilters,
  page,
  pageSize,
  reloadKey,
  setError,
  setItems,
  setLoading,
  setTotalRowsQty,
}: {
  activeFilters: PaymentShopFilters
  page: number
  pageSize: number
  reloadKey: number
  setError: (value: string | null) => void
  setItems: (value: PaymentShopItem[]) => void
  setLoading: (value: boolean) => void
  setTotalRowsQty: (value: number) => void
}) {
  const { t } = useI18n()

  useEffect(() => {
    let cancelled = false

    async function loadItems() {
      setLoading(true)
      setError(null)

      try {
        const nextPage = await getPaymentShopItemsPage({
          ...activeFilters,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        })

        if (!cancelled) {
          setItems(nextPage.items)
          setTotalRowsQty(nextPage.totalRowsQty ?? 0)
        }
      } catch (loadError) {
        if (!cancelled) {
          setItems([])
          setTotalRowsQty(0)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadItems()

    return () => {
      cancelled = true
    }
  }, [activeFilters, page, pageSize, reloadKey, setError, setItems, setLoading, setTotalRowsQty, t])
}

export function PaymentOnlineShopPage() {
  return (
    <PermissionGate
      permissionKey={PermissionKeys.SystemPages.OnlineShopPayment.View}
      fallback={<PaymentOnlineShopPermissionDenied />}
    >
      <PaymentOnlineShopPageContent />
    </PermissionGate>
  )
}

function PaymentOnlineShopPermissionDenied() {
  const { t } = useI18n()

  return <Text c="red" p="md">{t('Доступ заборонено')}</Text>
}

function PaymentOnlineShopPageContent() {
  const model = usePaymentOnlineShopModel()

  return (
    <Stack className="payment-online-shop-page" gap={8}>
      <PaymentShopTableCard model={model} />
      {model.incomeOrderParams && (
        <Suspense fallback={null}>
          <LazyIncomeCashflowShopDrawer
            searchParams={model.incomeOrderParams}
            onClose={() => model.setIncomeOrderParams(null)}
            onSaved={() => { model.setIncomeOrderParams(null); model.reload() }}
          />
        </Suspense>
      )}
      <PaymentShopDetailDrawer
        canCreatePayment={model.canCreatePayment}
        canEditPayment={model.canEditPayment}
        createError={model.createError}
        createNotice={model.createNotice}
        isCreating={model.isCreating}
        item={model.selectedItem}
        onAddPayment={model.handleAddPayment}
        onClose={model.closeDetail}
        onEditItem={model.openEditItem}
      />
      <PaymentImageEditModal
        editError={model.editError}
        editNotice={model.editNotice}
        isRefreshing={model.isRefreshingEdit}
        isSaving={model.isSaving}
        item={model.canEditPayment ? model.editItem : null}
        onClose={model.closeEditItem}
        onConfirm={model.handleEditPayment}
        onRefresh={() => void model.refreshEditingPayment()}
      />
    </Stack>
  )
}

function PaymentShopTableCard({ model }: { model: ReturnType<typeof usePaymentOnlineShopModel> }) {
  const { t } = useI18n()
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const {
    applyFilters, changeSaleDate, columns, error, filterDraft, hasNext, isLoading, items, openDetail, page, pageSize, reload,
    resetFilters, setFilterDraft, setPage, setPageSize, totalPages,
  } = model

  return (
    <Card className="app-data-card payment-online-shop-card" withBorder radius="md" padding={0}>
      <div className="app-filter-bar payment-online-shop-filter-bar">
        <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields payment-online-shop-filter-row">
          <ToolbarDateRangeFilter from={filterDraft.saleDateFrom} to={filterDraft.saleDateTo} onChange={(range) => changeSaleDate(range)} />
          <TextInput
            size="sm"
            label={t('Продаж')}
            placeholder={t('Номер')}
            value={filterDraft.saleNumber}
            onChange={(event) => setFilterDraft({ ...filterDraft, saleNumber: event.currentTarget.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                applyFilters()
              }
            }}
          />
          <TextInput
            size="sm"
            label={t('Клієнт')}
            placeholder={t('Телефон')}
            value={filterDraft.phoneNumber}
            onChange={(event) => setFilterDraft({ ...filterDraft, phoneNumber: event.currentTarget.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                applyFilters()
              }
            }}
          />
          <div className="app-filter-actions">
            <Tooltip label={t('Пошук')}>
              <Button aria-label={t('Пошук')} onClick={applyFilters} className="finance-toolbar-action" variant="default" leftSection={<Search size={17} />} title={t('Пошук')}>{t('Пошук')}</Button>
            </Tooltip>
            <Tooltip label={t('Скинути')}>
              <Button aria-label={t('Скинути')} onClick={resetFilters} className="finance-toolbar-action" variant="default" leftSection={<RotateCcw size={17} />} title={t('Скинути')}>{t('Скинути')}</Button>
            </Tooltip>
            <Paginator
              hasNext={hasNext}
              isLoading={isLoading}
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={(nextPageSize) => {
                setPage(1)
                setPageSize(nextPageSize)
              }}
              onRefresh={reload}
            />
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
        </Group>
      </div>

      <Stack className="payment-online-shop-card__body" gap={0}>
        {error && (
          <Alert className="payment-online-shop-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <div className="payment-online-shop-page__table">
          <DataTable
            columns={columns}
            data={items}
            defaultLayout={PAYMENT_SHOP_TABLE_DEFAULT_LAYOUT}
            emptyText={t('Замовлень магазину не знайдено')}
            getRowId={(item, index) => String(item.NetUid || item.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="payment-online-shop-table-1"
            loadingText={t('Завантаження')}
            minWidth={1620}
            showLayoutControls
            tableId="payment-online-shop"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={openDetail}
          />
        </div>
      </Stack>
    </Card>
  )
}

function usePaymentShopColumns(
  onOpenDetail: (item: PaymentShopItem) => void,
  onCreateIncomeOrder?: (item: PaymentShopItem) => void,
) {
  const { t } = useI18n()

  return useMemo<DataTableColumn<PaymentShopItem>[]>(
    () => [
      {
        id: 'create',
        header: t('Створення оплати'),
        width: 168,
        minWidth: 148,
        accessor: (item) => getDateTime(item.Created),
        cell: (item) => <Text fw={600}>{formatDateTime(item.Created)}</Text>,
      },
      {
        id: 'saleCreate',
        header: t('Створення продажі'),
        width: 168,
        minWidth: 148,
        accessor: (item) => getDateTime(item.Sale?.Created),
        cell: (item) => <Text fw={600}>{formatDateTime(item.Sale?.Created)}</Text>,
      },
      {
        id: 'saleNumber',
        header: t('Номер'),
        width: 160,
        minWidth: 120,
        accessor: (item) => item.Sale?.SaleNumber?.Value,
        cell: (item) => <TableChip tone="document" value={displayValue(item.Sale?.SaleNumber?.Value)} />,
      },
      {
        id: 'agreement',
        header: t('Договір'),
        minWidth: 220,
        accessor: (item) => formatAgreement(item),
        cell: (item) => <TableChip tone="neutral" value={displayValue(formatAgreement(item))} />,
      },
      {
        id: 'retailClient',
        header: t('Роздрібний клієнт'),
        width: 300,
        minWidth: 220,
        accessor: (item) => item.RetailClient?.Name,
        cell: (item) => (
          <Text size="sm">
            {item.RetailClient?.Name || ''}
            {item.RetailClient?.PhoneNumber ? ` (${item.RetailClient.PhoneNumber})` : ''}
          </Text>
        ),
      },
      {
        id: 'amountSale',
        header: t('Сума продажу'),
        width: 160,
        minWidth: 130,
        accessor: (item) => item.Sale?.Order?.TotalAmountLocal,
        cell: (item) => (
          <Text size="sm">
            {displayValue(item.Sale?.Order?.TotalAmountLocal)} ({(item.Sale?.Order?.OrderItems || []).length}шт)
          </Text>
        ),
      },
      {
        id: 'paymentType',
        header: '',
        width: 56,
        minWidth: 48,
        align: 'center',
        enableSorting: false,
        accessor: (item) => Boolean(item.Sale?.IsFullPayment),
        cell: (item) => (
          <Tooltip label={item.Sale?.IsFullPayment ? t('Повна оплата') : t('Часткова оплата')} position="left">
            <Text fw={700} size="sm">
              {item.Sale?.IsFullPayment ? 'ПО' : 'ЧО'}
            </Text>
          </Tooltip>
        ),
      },
      {
        id: 'status',
        header: t('Статус оплати'),
        width: 210,
        minWidth: 190,
        accessor: (item) => item.RetailPaymentStatus?.RetailPaymentStatusType,
        cell: (item) => {
          const status = getRetailPaymentStatusPresentation(
            item.RetailPaymentStatus?.RetailPaymentStatusType,
          )

          return (
            <Badge color={status.color} variant="light">
              {t(status.label)}
            </Badge>
          )
        },
      },
      {
        id: 'paid',
        header: t('Оплачено'),
        width: 160,
        minWidth: 130,
        numeric: true,
        accessor: (item) => sumImageAmounts(item),
        cell: (item) => (
          <Text size="sm">
            {formatPrice(sumImageAmounts(item))} ({t('UAH')})
          </Text>
        ),
      },
      {
        id: 'paidAmount',
        header: t('Оплата (Бухгалтерія)'),
        width: 168,
        minWidth: 130,
        accessor: (item) => item.RetailPaymentStatus?.PaidAmount,
        cell: (item) => (
          <Text size="sm">
            {formatPrice(item.RetailPaymentStatus?.PaidAmount)} ({t('UAH')})
          </Text>
        ),
      },
      {
        id: 'incomeCashOrder',
        header: '',
        width: 56,
        minWidth: 56,
        maxWidth: 56,
        align: 'center',
        rowActions: true,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (item) =>
          onCreateIncomeOrder && isIncomeOrderAvailable(item) ? (
            <TableRowAction
              action="receipt"
              label={t('Новий прибутковий ордер')}
              tone="success"
              onClick={() => onCreateIncomeOrder(item)}
            />
          ) : null,
      },
      {
        id: 'view',
        header: '',
        width: 56,
        minWidth: 56,
        maxWidth: 56,
        align: 'center',
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (item) => (
          <TableRowAction action="details" label={t('Деталі')} onClick={() => onOpenDetail(item)} />
        ),
      },
    ],
    [onCreateIncomeOrder, onOpenDetail, t],
  )
}

function isIncomeOrderAvailable(item: PaymentShopItem): boolean {
  const statusType = item.RetailPaymentStatus?.RetailPaymentStatusType
  const hasRouteParams = Boolean((item.RetailClient?.NetUid || item.RetailClientId) && (item.SaleId || item.Sale?.Id) && item.Sale?.ClientAgreementId)

  return hasRouteParams &&
    (
      statusType === RetailPaymentStatusType.Confirmed ||
      statusType === RetailPaymentStatusType.ChangedToInvoice ||
      statusType === RetailPaymentStatusType.PartialPaid
    ) &&
    getOutstandingSaleAmount(item) > 0
}

function buildIncomeOrderParams(item: PaymentShopItem): URLSearchParams {
  const retailClientId = item.RetailClient?.NetUid || item.RetailClientId || ''
  const saleId = item.SaleId || item.Sale?.Id || ''
  const amountToPay = getOutstandingSaleAmount(item)
  const clientAgreementId = item.Sale?.ClientAgreementId || ''
  const params = new URLSearchParams({
    caId: String(clientAgreementId),
    retailClientId: String(retailClientId),
    saleId: String(saleId),
    sum: String(amountToPay > 0 ? amountToPay : 0),
  })

  return params
}

function getOutstandingSaleAmount(item: PaymentShopItem): number {
  const saleTotal = Number(item.Sale?.Order?.TotalAmountLocal)
  const confirmedAmount = Number(item.RetailPaymentStatus?.Amount)
  const accountingAmount = Number(item.RetailPaymentStatus?.PaidAmount)

  if (
    !Number.isFinite(saleTotal) ||
    saleTotal <= 0 ||
    !Number.isFinite(confirmedAmount) ||
    confirmedAmount < 0 ||
    !Number.isFinite(accountingAmount) ||
    accountingAmount < 0
  ) {
    return 0
  }

  const outstandingCents = Math.round(saleTotal * 100) -
    Math.round(confirmedAmount * 100) -
    Math.round(accountingAmount * 100)

  return Math.max(0, outstandingCents) / 100
}

function formatAgreement(item: PaymentShopItem): string {
  const agreement = item.Sale?.ClientAgreement?.Agreement

  if (!agreement) {
    return ''
  }

  return [agreement.Name, agreement.Currency?.Code, agreement.Organization?.Name].filter(Boolean).join(' ')
}

function sumImageAmounts(item: PaymentShopItem): number {
  return (item.RetailClientPaymentImageItems || []).reduce((sum, image) => sum + (image.Amount || 0), 0)
}

function replacePaymentShopItem(items: PaymentShopItem[], nextItem: PaymentShopItem): PaymentShopItem[] {
  return items.map((item) => (isSamePaymentShopItem(item, nextItem) ? nextItem : item))
}

function isSamePaymentShopItem(first: PaymentShopItem, second: PaymentShopItem): boolean {
  return Boolean((first.NetUid && first.NetUid === second.NetUid) || (first.Id && first.Id === second.Id))
}

function formatPrice(value: number | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '0.00'
  }

  return priceFormatter.format(value)
}

function getDateTime(value: unknown): number {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  }

  if (typeof value !== 'string' || !value) {
    return 0
  }

  const parsed = new Date(value)

  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
}

function formatDateTime(value?: Date | string): string {
  if (!value) {
    return '-'
  }

  const date = value instanceof Date ? value : new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return dateTimeFormatter.format(date)
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '-'
  }

  return String(value)
}
