import { deskPlural } from '../../../features/reports/data/reportCountPresentation'
import { loadProcurementWithRetry, procurementLoadError, procurementRetryNotice } from '../procurementLoadError'
import { userErrorText } from '../../../shared/api/userErrorText'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Loader,
  NumberInput,
  Popover,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { Check, CircleAlert, RefreshCw, School, Settings, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { AiHistoryLineageNote } from '../../../shared/ai/AiHistoryLineageNote'
import { useI18n } from '../../../shared/i18n/useI18n'
import { summarizeDraftCost, unpricedLinesNote } from '../procurementTotals'
import type { TranslateFunction } from '../../../shared/i18n/types'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { usePermissions } from '../../auth/usePermissions'
import { getPurchaseCockpitSuppliers } from '../../supply-ukraine-orders/api/supplyUkraineOrdersApi'
import type { Client } from '../../supply-ukraine-orders/types'
import {
  createCockpitDraftOrder,
  getProducerPlan,
  getProducerProfile,
  recordFeedback,
  upsertProducerProfile,
  upsertProductTerms,
} from '../api/procurementApi'
import type {
  CockpitDraftItem,
  FeedbackAction,
  ProcurementUrgency,
  ProducerPlan,
  ReorderSuggestion,
} from '../procurementTypes'
import { ProcurementWorkspaceState } from './ProcurementWorkspaceState'
import { ProcurementProductCell } from './ProcurementProductCell'
import { describeLeadTimeBasis, formatProcurementQuantity } from '../procurementQuantityFormat'
import { ProcurementOrderTermMarkers } from './ProcurementOrderTermMarkers'
import { BuyerPlanChartsDeck } from './BuyerPlanChartsDeck'

type TermsSaveStatus = 'idle' | 'saving' | 'saved'

type FeedbackDecision = 'accepted' | 'dismissed'

type EditFeedbackStatus = 'idle' | 'saving' | 'saved'

type TermsDraft = {
  moq: number | ''
  order_multiple: number | ''
}

type BuyerCockpitState = {
  plan: ProducerPlan | null
  error: string | null
  isLoading: boolean
}

type BuyerCockpitAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; plan: ProducerPlan }
  | { type: 'loading' }
  | {
      type: 'patchItemTerms'
      productId: number
      moq: number | null
      orderMultiple: number | null
      suggestedQty: number
    }
  | { type: 'reset' }

const initialState: BuyerCockpitState = {
  plan: null,
  error: null,
  isLoading: false,
}

function cockpitReducer(state: BuyerCockpitState, action: BuyerCockpitAction): BuyerCockpitState {
  switch (action.type) {
    case 'failed':
      return { plan: null, error: action.error, isLoading: false }
    case 'loaded':
      return { plan: action.plan, error: null, isLoading: false }
    case 'loading':
      return { plan: null, error: null, isLoading: true }
    case 'patchItemTerms':
      if (!state.plan) {
        return state
      }
      return {
        ...state,
        plan: {
          ...state.plan,
          items: state.plan.items.map((planItem) =>
            planItem.product_id === action.productId
              ? {
                  ...planItem,
                  moq: action.moq,
                  moq_basis: action.moq !== null ? 'buyer' : null,
                  order_multiple: action.orderMultiple,
                  suggested_qty: action.suggestedQty,
                }
              : planItem,
          ),
        },
      }
    case 'reset':
      return initialState
  }
}

const URGENCY_LABEL: Record<ProcurementUrgency, string> = {
  critical: 'Критична',
  high: 'Висока',
  normal: 'Звичайна',
  none: 'Достатньо',
}

const URGENCY_BADGE_COLOR: Record<ProcurementUrgency, string> = {
  critical: 'red',
  high: 'orange',
  normal: 'yellow',
  none: 'gray',
}

const URGENCY_PILL_CLASS: Record<ProcurementUrgency, string> = {
  critical: 'app-role-pill is-red',
  high: 'app-role-pill is-orange',
  normal: 'app-role-pill is-yellow',
  none: 'app-role-pill is-gray',
}

const URGENCY_RANK: Record<ProcurementUrgency, number> = {
  critical: 0,
  high: 1,
  normal: 2,
  none: 3,
}

const LEAD_TIME_SOURCE_LABEL: Record<string, string> = {
  empirical: 'за історією',
  geo: 'за геогр.',
  override: 'вручну',
  default: 'за замовч.',
}

const MONO_STYLE = { fontFamily: 'var(--font-mono)', letterSpacing: 0 } as const

const qtyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
})

const countFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

const eurFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const percentFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 1,
})

export function BuyerCockpitTab() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.SystemPages.PurchaseCockpit.View)) {
    return (
      <Alert color="red" title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду панелі закупівель')}
      </Alert>
    )
  }

  return <BuyerCockpitTabContent />
}

function BuyerCockpitTabContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canCreateDraft = can(PermissionKeys.PurchaseCockpit.DraftOrder.Create)
  const canEditProducerProfile = can(PermissionKeys.PurchaseCockpit.ProducerProfile.Edit)
  const canEditProductTerms = can(PermissionKeys.PurchaseCockpit.ProductTerms.Edit)
  const canSubmitFeedback = can(PermissionKeys.PurchaseCockpit.Feedback.Submit)
  const [searchParams] = useSearchParams()
  const routeProducerId = searchParams.get('producerId')
  const routeProductId = searchParams.get('productId')
  const [state, dispatch] = useReducer(cockpitReducer, initialState)
  const [producers, setProducers] = useState<Client[]>([])
  const [producersError, setProducersError] = useState<string | null>(null)
  const [areProducersLoading, setProducersLoading] = useState(true)
  const [selectedProducerId, setSelectedProducerId] = useState<string | null>(() => normalizeRouteId(routeProducerId))
  const [draftQty, setDraftQty] = useState<Record<number, number>>({})
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [termsDraft, setTermsDraft] = useState<Record<number, TermsDraft>>({})
  const [termsStatus, setTermsStatus] = useState<Record<number, TermsSaveStatus>>({})
  const [profileLeadTime, setProfileLeadTime] = useState<number | ''>('')
  const [profileServiceLevel, setProfileServiceLevel] = useState<number | ''>('')
  const [isProfileSaving, setProfileSaving, tryStartProfileSaving] = useBusyState()
  const [feedbackDecision, setFeedbackDecision] = useState<Record<number, FeedbackDecision>>({})
  const [feedbackPending, setFeedbackPending] = useState<Record<number, boolean>>({})
  const [editStatus, setEditStatus] = useState<Record<number, EditFeedbackStatus>>({})
  const lastEditedQty = useRef<Record<number, number>>({})
  const [isConfirmOpen, { open: openConfirm, close: closeConfirm }] = useDisclosure(false)
  const [isCreatingOrder, setCreatingOrder, tryStartCreatingOrder] = useBusyState()
  const { plan, error, isLoading } = state

  const focusedProductId = useMemo(() => normalizeRouteNumber(routeProductId), [routeProductId])

  useEffect(() => {
    let cancelled = false

    async function loadProducers() {
      setProducersLoading(true)
      setProducersError(null)

      try {
        const loaded = await getPurchaseCockpitSuppliers()

        if (!cancelled) {
          setProducers(loaded)
        }
      } catch (loadError) {
        if (!cancelled) {
          setProducers([])
          setProducersError(userErrorText(loadError, t('Не вдалося завантажити виробників')))
        }
      } finally {
        if (!cancelled) {
          setProducersLoading(false)
        }
      }
    }

    void loadProducers()

    return () => {
      cancelled = true
    }
  }, [t])

  useEffect(() => {
    if (selectedProducerId === null) {
      dispatch({ type: 'reset' })
      return
    }

    const producerId = Number(selectedProducerId)

    if (!Number.isFinite(producerId)) {
      dispatch({ type: 'reset' })
      return
    }

    let cancelled = false
    const controller = new AbortController()

    async function loadPlan() {
      dispatch({ type: 'loading' })

      try {
        const loaded = await loadProcurementWithRetry(() => getProducerPlan(producerId, undefined, controller.signal),
          controller.signal, preparing => dispatch({ error: procurementRetryNotice(preparing, t), type: 'failed' }))

        if (!cancelled) {
          setDraftQty(buildDraftQty(loaded.items))
          setTermsDraft(buildTermsDraft(loaded.items))
          setTermsStatus({})
          setFeedbackDecision({})
          setFeedbackPending({})
          setEditStatus({})
          lastEditedQty.current = {}
          dispatch({ plan: loaded, type: 'loaded' })
        }
      } catch (loadError) {
        if (controller.signal.aborted) {
          return
        }

        if (!cancelled) {
          dispatch({
            error: procurementLoadError(loadError, t('Не вдалося завантажити план поповнення'), t),
            type: 'failed',
          })
        }
      }
    }

    void loadPlan()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedProducerId, reloadKey, t])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    const producerId = selectedProducerId === null ? Number.NaN : Number(selectedProducerId)

    function clearProfileInputs() {
      if (!cancelled) {
        setProfileLeadTime('')
        setProfileServiceLevel('')
      }
    }

    async function loadProfile() {
      if (!Number.isFinite(producerId)) {
        clearProfileInputs()
        return
      }

      try {
        const loaded = await getProducerProfile(producerId, controller.signal)

        if (!cancelled) {
          setProfileLeadTime(loaded.lead_time_override_days ?? '')
          setProfileServiceLevel(loaded.service_level_target === null ? '' : loaded.service_level_target * 100)
        }
      } catch {
        if (controller.signal.aborted) {
          return
        }

        clearProfileInputs()
      }
    }

    void loadProfile()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [selectedProducerId, reloadKey])

  const producerOptions = useMemo(() => buildProducerOptions(producers), [producers])

  const sortedItems = useMemo(
    () => (plan ? plan.items.toSorted((left, right) => URGENCY_RANK[left.urgency] - URGENCY_RANK[right.urgency]) : []),
    [plan],
  )

  const urgencyCounts = useMemo(() => buildUrgencyCounts(plan?.items ?? []), [plan])

  const orderableItems = useMemo(
    () =>
      sortedItems.filter((item) => {
        if (feedbackDecision[item.product_id] === 'dismissed') {
          return false
        }

        return getDraftQty(draftQty, item) > 0
      }),
    [sortedItems, draftQty, feedbackDecision],
  )

  const draftCost = useMemo(
    () => summarizeDraftCost(orderableItems, (item) => getDraftQty(draftQty, item)),
    [orderableItems, draftQty],
  )
  const getItemDraftQty = useCallback(
    (item: ReorderSuggestion) => getDraftQty(draftQty, item),
    [draftQty],
  )
  const draftUnpricedNote = unpricedLinesNote(draftCost.unpricedCount, t)

  function updateDraftQty(productId: number, value: number | '') {
    const nextValue = typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0

    setDraftQty((current) => ({ ...current, [productId]: nextValue }))
  }

  function updateTermsDraft(productId: number, field: keyof TermsDraft, value: number | '') {
    setTermsDraft((current) => ({
      ...current,
      [productId]: { ...(current[productId] ?? { moq: '', order_multiple: '' }), [field]: value },
    }))
  }

  const saveTerms = useCallback(
    async (item: ReorderSuggestion, draft: TermsDraft) => {
      if (!can(PermissionKeys.PurchaseCockpit.ProductTerms.Edit)) {
        return
      }

      if (selectedProducerId === null) {
        return
      }

      const producerId = Number(selectedProducerId)

      if (!Number.isFinite(producerId)) {
        return
      }

      const moq = toTermsNumber(draft.moq, item.moq)
      const orderMultiple = toTermsNumber(draft.order_multiple, item.order_multiple)

      if (moq === (item.moq ?? null) && orderMultiple === (item.order_multiple ?? null)) {
        return
      }

      setTermsStatus((current) => ({ ...current, [item.product_id]: 'saving' }))

      try {
        await upsertProductTerms({
          producer_id: producerId,
          product_id: item.product_id,
          moq,
          order_multiple: orderMultiple,
        })

        const nextSuggestedQty = applyTermsToSuggestedQty(item, moq, orderMultiple)
        dispatch({
          type: 'patchItemTerms',
          productId: item.product_id,
          moq,
          orderMultiple,
          suggestedQty: nextSuggestedQty,
        })
        setTermsDraft((current) => ({
          ...current,
          [item.product_id]: {
            moq: moq ?? '',
            order_multiple: orderMultiple ?? '',
          },
        }))
        setDraftQty((current) => {
          const currentDraftQty = current[item.product_id]
          const wasCustomized =
            lastEditedQty.current[item.product_id] !== undefined
            || (typeof currentDraftQty === 'number' && currentDraftQty !== item.suggested_qty)

          if (wasCustomized || feedbackDecision[item.product_id]) {
            return current
          }

          return {
            ...current,
            [item.product_id]: nextSuggestedQty,
          }
        })
        setTermsStatus((current) => ({ ...current, [item.product_id]: 'saved' }))
      } catch (saveError) {
        setTermsStatus((current) => ({ ...current, [item.product_id]: 'idle' }))
        notifications.show({
          color: 'red',
          message: userErrorText(saveError, t('Не вдалося зберегти умови')),
        })
      }
    },
    [can, feedbackDecision, selectedProducerId, t],
  )

  const submitFeedback = useCallback(
    async (item: ReorderSuggestion, action: Extract<FeedbackAction, 'accept' | 'dismiss'>) => {
      if (!can(PermissionKeys.PurchaseCockpit.Feedback.Submit)) {
        return
      }

      if (selectedProducerId === null) {
        return
      }

      const producerId = Number(selectedProducerId)

      if (!Number.isFinite(producerId)) {
        return
      }

      if (feedbackDecision[item.product_id] || feedbackPending[item.product_id]) {
        return
      }

      const finalQty = action === 'dismiss' ? 0 : getDraftQty(draftQty, item)

      setFeedbackPending((current) => ({ ...current, [item.product_id]: true }))

      try {
        await recordFeedback({
          producer_id: producerId,
          product_id: item.product_id,
          suggested_qty: item.suggested_qty,
          final_qty: finalQty,
          action,
          abc: item.abc,
        })

        setFeedbackDecision((current) => ({
          ...current,
          [item.product_id]: action === 'accept' ? 'accepted' : 'dismissed',
        }))
      } catch (feedbackError) {
        notifications.show({
          color: 'red',
          message: userErrorText(feedbackError, t('Не вдалося зберегти рішення')),
        })
      } finally {
        setFeedbackPending((current) => ({ ...current, [item.product_id]: false }))
      }
    },
    [can, draftQty, feedbackDecision, feedbackPending, selectedProducerId, t],
  )

  const submitEditFeedback = useCallback(
    async (item: ReorderSuggestion) => {
      if (!can(PermissionKeys.PurchaseCockpit.Feedback.Submit)) {
        return
      }

      if (selectedProducerId === null) {
        return
      }

      const producerId = Number(selectedProducerId)

      if (!Number.isFinite(producerId)) {
        return
      }

      if (feedbackDecision[item.product_id]) {
        return
      }

      const finalQty = getDraftQty(draftQty, item)

      if (finalQty === item.suggested_qty) {
        return
      }

      if (lastEditedQty.current[item.product_id] === finalQty) {
        return
      }

      lastEditedQty.current[item.product_id] = finalQty
      setEditStatus((current) => ({ ...current, [item.product_id]: 'saving' }))

      try {
        await recordFeedback({
          producer_id: producerId,
          product_id: item.product_id,
          suggested_qty: item.suggested_qty,
          final_qty: finalQty,
          action: 'edit',
          abc: item.abc,
        })

        setEditStatus((current) => ({ ...current, [item.product_id]: 'saved' }))
      } catch (feedbackError) {
        delete lastEditedQty.current[item.product_id]
        setEditStatus((current) => ({ ...current, [item.product_id]: 'idle' }))
        notifications.show({
          color: 'red',
          message: userErrorText(feedbackError, t('Не вдалося зберегти рішення')),
        })
      }
    },
    [can, draftQty, feedbackDecision, selectedProducerId, t],
  )

  async function saveProfile() {
    if (!can(PermissionKeys.PurchaseCockpit.ProducerProfile.Edit)) {
      return
    }

    if (selectedProducerId === null) {
      return
    }

    const producerId = Number(selectedProducerId)

    if (!Number.isFinite(producerId)) {
      return
    }

    if (!tryStartProfileSaving()) {
      return
    }

    try {
      await upsertProducerProfile({
        producer_id: producerId,
        lead_time_override_days: profileLeadTime === '' ? null : profileLeadTime,
        service_level_target: profileServiceLevel === '' ? null : profileServiceLevel / 100,
      })

      notifications.show({ color: 'green', message: t('Налаштування виробника збережено') })
      reload()
    } catch (saveError) {
      notifications.show({
        color: 'red',
        message: userErrorText(saveError, t('Не вдалося зберегти налаштування виробника')),
      })
    } finally {
      setProfileSaving(false)
    }
  }

  async function submitCockpitDraftOrder() {
    if (!can(PermissionKeys.PurchaseCockpit.DraftOrder.Create)) {
      return
    }

    if (selectedProducerId === null || isCreatingOrder) {
      return
    }

    const producerId = Number(selectedProducerId)

    if (!Number.isFinite(producerId)) {
      return
    }

    const items: CockpitDraftItem[] = orderableItems.map((item) => ({
      productId: item.product_id,
      qty: getDraftQty(draftQty, item),
    }))

    if (items.length === 0) {
      return
    }

    if (!tryStartCreatingOrder()) {
      return
    }

    try {
      const created = await createCockpitDraftOrder(producerId, items)
      const orderNumber = readOrderNumber(created)

      notifications.show({
        color: 'green',
        message: orderNumber
          ? `${t('Чернетку замовлення створено')} № ${orderNumber}`
          : t('Чернетку замовлення створено'),
      })
      closeConfirm()
      reload()
    } catch (createError) {
      notifications.show({
        color: 'red',
        message: userErrorText(createError, t('Не вдалося створити чернетку')),
      })
    } finally {
      setCreatingOrder(false)
    }
  }

  const columns = useMemo<Array<DataTableColumn<ReorderSuggestion>>>(
    () => [
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => item.product_name || item.vendor_code || item.product_id,
        cell: (item) => <ProcurementProductCell row={item} t={t} />,
        width: 280,
      },
      {
        id: 'urgency',
        header: t('Терміновість'),
        accessor: (item) => URGENCY_RANK[item.urgency],
        cell: (item) => (
          <Badge className={URGENCY_PILL_CLASS[item.urgency]} size="sm" variant="light">
            {t(URGENCY_LABEL[item.urgency])}
          </Badge>
        ),
        width: 156,
      },
      {
        id: 'quadrant',
        header: t('Квадрант'),
        accessor: (item) => quadrantLabel(item),
        cell: (item) => {
          const label = quadrantLabel(item)

          if (!label) {
            return (
              <Text c="dimmed" size="sm">
                —
              </Text>
            )
          }

          return (
            <Badge className="app-role-pill" size="sm" variant="outline">
              {label}
            </Badge>
          )
        },
        width: 132,
      },
      {
        id: 'suggestedQty',
        header: t('Рекомендовано'),
        accessor: (item) => item.suggested_qty,
        cell: (item) => <SuggestedQtyCell item={item} t={t} />,
        width: 172,
        align: 'right',
        enableSorting: false,
      },
      {
        id: 'terms',
        header: t('Умови'),
        cell: (item) => {
          const draft = termsDraft[item.product_id] ?? { moq: '', order_multiple: '' }

          return (
            <Group gap={4} justify="flex-end" wrap="nowrap">
              <NumberInput
                allowNegative={false}
                aria-label={t('MOQ')}
                disabled={!canEditProductTerms}
                hideControls
                min={0}
                onBlur={() => void saveTerms(item, draft)}
                onChange={(value) => updateTermsDraft(item.product_id, 'moq', typeof value === 'number' ? value : '')}
                placeholder={t('MOQ')}
                size="xs"
                value={draft.moq}
                w={64}
              />
              <NumberInput
                allowNegative={false}
                aria-label={t('Кратність')}
                disabled={!canEditProductTerms}
                hideControls
                min={0}
                onBlur={() => void saveTerms(item, draft)}
                onChange={(value) =>
                  updateTermsDraft(item.product_id, 'order_multiple', typeof value === 'number' ? value : '')
                }
                placeholder="×"
                size="xs"
                value={draft.order_multiple}
                w={64}
              />
              <TermsStatusIndicator status={termsStatus[item.product_id] ?? 'idle'} t={t} />
            </Group>
          )
        },
        width: 180,
        align: 'right',
        enableSorting: false,
      },
      {
        id: 'draftQty',
        header: t('К-сть до замовлення'),
        accessor: (item) => getDraftQty(draftQty, item),
        cell: (item) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <NumberInput
              allowNegative={false}
              disabled={Boolean(feedbackDecision[item.product_id])}
              min={0}
              onBlur={() => void submitEditFeedback(item)}
              onChange={(value) => updateDraftQty(item.product_id, typeof value === 'number' ? value : '')}
              size="xs"
              value={getDraftQty(draftQty, item)}
              w={120}
            />
            <TermsStatusIndicator status={editStatus[item.product_id] ?? 'idle'} t={t} />
          </Group>
        ),
        width: 170,
        align: 'right',
        enableSorting: false,
      },
      {
        id: 'unitCost',
        header: t('Оцінка одиниці, EUR без ПДВ'),
        accessor: (item) => item.unit_cost_eur ?? 0,
        cell: (item) => (item.unit_cost_eur === null ? '' : <span className="app-money">{eurFormatter.format(item.unit_cost_eur)}</span>),
        width: 150,
        align: 'right',
      },
      {
        id: 'serviceLevel',
        header: t('Рівень сервісу'),
        accessor: (item) => item.applied_service_level ?? 0,
        cell: (item) =>
          item.applied_service_level === null ? (
            ''
          ) : (
            <span style={MONO_STYLE}>{`${percentFormatter.format(item.applied_service_level * 100)}%`}</span>
          ),
        width: 130,
        align: 'right',
      },
      {
        id: 'daysOfCover',
        header: t('Днів покриття'),
        accessor: (item) => item.days_of_cover,
        cell: (item) => qtyFormatter.format(item.days_of_cover),
        width: 140,
        align: 'right',
      },
      {
        id: 'cheaperAlt',
        header: '',
        cell: (item) =>
          item.cheaper_alt ? (
            <Tooltip
              label={<>{t('дешевше в історії надходжень, EUR без ПДВ за одиницю')}: <span className="app-money">{eurFormatter.format(item.cheaper_alt.cost_eur)}{'\u00a0EUR'}</span></>}
            >
              <ActionIcon aria-label={t('дешевше в історії надходжень, EUR без ПДВ за одиницю')} color="orange" size="sm" variant="subtle">
                <TriangleAlert size={16} />
              </ActionIcon>
            </Tooltip>
          ) : null,
        width: 56,
        enableSorting: false,
      },
      {
        id: 'action',
        header: t('Дія'),
        cell: (item) => (
          canSubmitFeedback
            ? (
                <FeedbackActionsCell
                  decision={feedbackDecision[item.product_id] ?? null}
                  isPending={Boolean(feedbackPending[item.product_id])}
                  onAccept={() => void submitFeedback(item, 'accept')}
                  onDismiss={() => void submitFeedback(item, 'dismiss')}
                  t={t}
                />
              )
            : null
        ),
        width: 120,
        align: 'center',
        rowActions: true,
        enableSorting: false,
      },
    ],
    [canEditProductTerms, canSubmitFeedback, draftQty, editStatus, feedbackDecision, feedbackPending, saveTerms, submitEditFeedback, submitFeedback, termsDraft, termsStatus, t],
  )

  const hasSelection = selectedProducerId !== null
  const hasPlan = Boolean(plan) && !isLoading
  const leadTimeBasisLabel = plan ? describeLeadTimeBasis(plan.lead_time_basis, plan.lead_time_sample_count, plan.lead_time_statistic) : null
  const hasItems = sortedItems.length > 0

  return (
    <Stack gap={8}>
      <Card className="app-data-card" padding={0} radius="md" withBorder>
      <div className="app-filter-bar basket-supply-command-bar">
        <Select
          clearable
          data={producerOptions}
          disabled={areProducersLoading}
          label={t('Виробник')}
          nothingFoundMessage={t('Нічого не знайдено')}
          placeholder={areProducersLoading ? t('Завантаження…') : t('Оберіть виробника')}
          searchable
          value={selectedProducerId}
          w={360}
          onChange={setSelectedProducerId}
        />
        <div className="app-filter-actions">
          <Button
              aria-label={t('Оновити')}
              disabled={selectedProducerId === null}
              loading={isLoading}
              variant="default"
              onClick={() => reload()}
             color="gray" className="registry-caption-action" title={t('Оновити')} leftSection={<RefreshCw size={17} />}>{t('Оновити')}</Button>
        </div>
      </div>
      <Stack gap="md" p="md">
      {producersError && (
        <Alert color="yellow" icon={<CircleAlert size={16} />} variant="light">
          {producersError}
        </Alert>
      )}

      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />} variant="light">
          <Group gap="sm" justify="space-between" wrap="nowrap">
            <span>{error}</span>
            <Button size="compact-sm" variant="default" onClick={reload}>{t('Повторити')}</Button>
          </Group>
        </Alert>
      )}

      {!hasSelection && !error && (
        <ProcurementWorkspaceState
          className="buyer-cockpit-state"
          description={t('Оберіть виробника у фільтрі, щоб переглянути рекомендовані позиції та підготувати чернетку замовлення.')}
          surface
          title={t('План закупівлі за виробником')}
        />
      )}

      {hasSelection && isLoading && (
        <ProcurementWorkspaceState
          className="buyer-cockpit-state"
          description={t('Збираємо залишки, умови постачання та рекомендації до замовлення.')}
          isLoading
          surface
          title={t('Готуємо план закупівлі')}
        />
      )}

      {hasSelection && hasPlan && plan && (
        <Card className="app-section-card" padding="md" radius="md" withBorder>
          <Stack gap="sm">
            <Group justify="space-between" wrap="wrap">
              <Stack gap={2}>
                <Group gap="xs" wrap="nowrap">
                  <Text className="app-section-title" component="h2" fw={600} size="sm">
                    {plan.producer_name || `#${plan.producer_id ?? ''}`}
                  </Text>
                </Group>
                <Group gap="xs">
                  <Text c="dimmed" size="sm">
                    {t('Час постачання')}: {qtyFormatter.format(plan.lead_time_days)} ±{' '}
                    {qtyFormatter.format(plan.lead_time_std_days)} {t('днів')}
                  </Text>
                  {leadTimeBasisLabel ? (
                    <Badge className="app-role-pill is-gray" data-testid="lead-time-basis" size="sm" variant="light">
                      {t(leadTimeBasisLabel)}
                    </Badge>
                  ) : plan.lead_time_source && (
                    <Badge className="app-role-pill is-gray" size="sm" variant="light">
                      {t(LEAD_TIME_SOURCE_LABEL[plan.lead_time_source] ?? plan.lead_time_source)}
                    </Badge>
                  )}
                </Group>
                <AiHistoryLineageNote lineage={plan} />
              </Stack>
              <Group align="flex-end" gap="md" wrap="nowrap">
                <Stack align="flex-end" gap={2}>
                  <Text c="dimmed" size="xs">
                    {t('Чернетка замовлення, EUR без ПДВ')}
                  </Text>
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <Text className="app-money" fw={600} size="lg">
                      {eurFormatter.format(draftCost.pricedCost)}
                    </Text>
                    <Text className="app-money-meta" size="xs">EUR</Text>
                  </Group>
                  {draftUnpricedNote && (
                    <Text c="orange.8" size="xs">
                      {draftUnpricedNote}
                    </Text>
                  )}
                </Stack>
                {canEditProducerProfile && (
                <Popover position="bottom-end" shadow="none" withinPortal>
                  <Popover.Target>
                    <Button leftSection={<Settings size={16} />} size="xs" variant="default">
                      {t('Налаштування виробника')}
                    </Button>
                  </Popover.Target>
                  <Popover.Dropdown p="md">
                    <Stack gap="sm" w={260}>
                      <Text className="app-section-title" fw={600} size="sm">
                        {t('Налаштування виробника')}
                      </Text>
                      <NumberInput
                        allowNegative={false}
                        description={t('Перевизначення часу постачання')}
                        label={`${t('Час постачання')} (${t('днів')})`}
                        min={0}
                        onChange={(value) => setProfileLeadTime(typeof value === 'number' ? value : '')}
                        placeholder={qtyFormatter.format(plan.lead_time_days)}
                        size="xs"
                        value={profileLeadTime}
                      />
                      <NumberInput
                        allowNegative={false}
                        decimalScale={1}
                        description={t('Цільовий рівень сервісу')}
                        label={`${t('Рівень сервісу')} (%)`}
                        max={100}
                        min={0}
                        onChange={(value) => setProfileServiceLevel(typeof value === 'number' ? value : '')}
                        size="xs"
                        suffix="%"
                        value={profileServiceLevel}
                      />
                      <Divider />
                      <Group justify="flex-end">
                        <Button color={CREATE_ACTION_COLOR} loading={isProfileSaving} onClick={() => void saveProfile()} size="xs">
                          {t('Зберегти')}
                        </Button>
                      </Group>
                    </Stack>
                  </Popover.Dropdown>
                </Popover>
                )}
              </Group>
            </Group>

            <SimpleGrid className="buyer-cockpit-summary" cols={{ base: 2, md: 5 }} spacing={0}>
              <SummaryItem label={t('Позицій')} value={countFormatter.format(plan.item_count)} />
              <SummaryItem
                color={URGENCY_BADGE_COLOR.critical}
                label={t(URGENCY_LABEL.critical)}
                value={countFormatter.format(urgencyCounts.critical)}
              />
              <SummaryItem
                color={URGENCY_BADGE_COLOR.high}
                label={t(URGENCY_LABEL.high)}
                value={countFormatter.format(urgencyCounts.high)}
              />
              <SummaryItem
                color={URGENCY_BADGE_COLOR.normal}
                label={t(URGENCY_LABEL.normal)}
                value={countFormatter.format(urgencyCounts.normal)}
              />
              <SummaryItem
                label={t(URGENCY_LABEL.none)}
                value={countFormatter.format(urgencyCounts.none)}
              />
            </SimpleGrid>
          </Stack>
        </Card>
      )}

      {hasSelection && hasPlan && plan && sortedItems.length > 0 && (
        <BuyerPlanChartsDeck
          getQty={getItemDraftQty}
          orderableItems={orderableItems}
          plan={plan}
        />
      )}

      {hasSelection && hasPlan && (
        <Card className="app-section-card basket-supply-producer-terms" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <DataTable
              columns={columns}
              data={sortedItems}
              emptyText={t('Немає позицій до замовлення')}
              getRowId={(item) => String(item.product_id)}
              isLoading={isLoading}
              maxHeight={560}
              minWidth={1510}
              rowClassName={(item) => (item.product_id === focusedProductId ? 'basket-supply-row-ai-focus' : undefined)}
              tableId="basket-supply-ukraine-order-buyer-cockpit"
            />

            {canCreateDraft && <Group justify="flex-end">
              <Button
                color={CREATE_ACTION_COLOR}
                disabled={orderableItems.length === 0}
                loading={isCreatingOrder}
                onClick={openConfirm}
              >
                {t('Створити замовлення постачальнику')}
              </Button>
            </Group>}

            {hasItems && (
              <Text c="dimmed" size="xs" ta="right">
                {t('Чернетка')}: {countFormatter.format(draftCost.lineCount)} {t(deskPlural(draftCost.lineCount, ['позиція', 'позиції', 'позицій']))} ·{' '}
                <span className="app-money app-money-meta">{eurFormatter.format(draftCost.pricedCost)}{'\u00a0EUR'}</span>
                {draftUnpricedNote ? ` · ${draftUnpricedNote}` : ''}
              </Text>
            )}
          </Stack>
        </Card>
      )}
      </Stack>
      </Card>

      <AppModal
        centered
        opened={canCreateDraft && isConfirmOpen}
        size="sm"
        title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Створити чернетку замовлення?')}</span>}
        onClose={() => {
          if (!isCreatingOrder) {
            closeConfirm()
          }
        }}
      >
        <Stack className="app-compact-form" gap="md">
          <Stack gap={4}>
            <Text size="sm">{plan?.producer_name || `#${plan?.producer_id ?? ''}`}</Text>
            <Text c="dimmed" size="sm">
              {countFormatter.format(draftCost.lineCount)} {t(deskPlural(draftCost.lineCount, ['позиція', 'позиції', 'позицій']))} · {eurFormatter.format(draftCost.pricedCost)}{'\u00a0EUR'}
            </Text>
            {draftUnpricedNote && (
              <Text c="orange.8" size="xs">
                {draftUnpricedNote}
              </Text>
            )}
          </Stack>
          <AppModalFooter>
            <Button color="gray" disabled={isCreatingOrder} variant="default" onClick={closeConfirm}>
              {t('Скасувати')}
            </Button>
            <Button
              color={CREATE_ACTION_COLOR}
              data-autofocus
              disabled={orderableItems.length === 0}
              loading={isCreatingOrder}
              onClick={() => void submitCockpitDraftOrder()}
            >
              {t('Створити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </Stack>
  )
}

function SummaryItem({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <Stack className="buyer-cockpit-summary__item" gap={2}>
      <Text className="buyer-cockpit-summary__label" size="xs">
        {label}
      </Text>
      <Text className="buyer-cockpit-summary__value" c={color} fw={700}>
        {value}
      </Text>
    </Stack>
  )
}

function normalizeRouteNumber(value: string | null): number | null {
  const numericValue = Number(value)

  return Number.isFinite(numericValue) && numericValue > 0 ? numericValue : null
}

function normalizeRouteId(value: string | null): string | null {
  const numericValue = normalizeRouteNumber(value)

  return numericValue === null ? null : String(numericValue)
}

function buildProducerOptions(producers: Client[]) {
  return producers
    .map((producer) => {
      const id = producer.Id

      if (typeof id !== 'number' || !Number.isFinite(id)) {
        return null
      }

      const label = producer.FullName || producer.Name || producer.Code || `#${id}`

      return { label, value: String(id) }
    })
    .filter((option): option is { label: string; value: string } => option !== null)
}

function SuggestedQtyCell({ item, t }: { item: ReorderSuggestion; t: TranslateFunction }) {
  const hasRounding = item.raw_qty !== null && item.raw_qty !== item.suggested_qty

  const learnedFactor = item.learned_factor
  const hasLearned = learnedFactor !== null && learnedFactor !== 1

  return (
    <Stack align="flex-end" gap={2}>
      <Group gap={8} justify="flex-end" wrap="nowrap">
        <Text fw={700} size="sm">
          {formatProcurementQuantity(item.suggested_qty, item.measure_unit, qtyFormatter)}
        </Text>
        {hasRounding && item.raw_qty !== null && (
          <Text c="dimmed" size="xs" td="line-through">
            {qtyFormatter.format(item.raw_qty)}
          </Text>
        )}
      </Group>
      <ProcurementOrderTermMarkers item={item} />
      {hasLearned && (
        <Tooltip label={t('Кількість скориговано на основі попередніх рішень закупівельника')} withinPortal>
          <Badge
            className="app-role-pill is-orange"
            leftSection={<School size={11} />}
            size="xs"
            variant="light"
          >
            {t('навчено')} ×{qtyFormatter.format(learnedFactor)}
          </Badge>
        </Tooltip>
      )}
    </Stack>
  )
}

function TermsStatusIndicator({ status, t }: { status: TermsSaveStatus; t: TranslateFunction }) {
  if (status === 'saving') {
    return <Loader size={14} />
  }

  if (status === 'saved') {
    return (
      <Tooltip label={t('Збережено')}>
        <Check color="var(--mantine-color-green-6)" size={16} />
      </Tooltip>
    )
  }

  return <span style={{ display: 'inline-block', width: 16 }} />
}

function FeedbackActionsCell({
  decision,
  isPending,
  onAccept,
  onDismiss,
  t,
}: {
  decision: FeedbackDecision | null
  isPending: boolean
  onAccept: () => void
  onDismiss: () => void
  t: TranslateFunction
}) {
  if (decision === 'accepted') {
    return (
      <Group gap={4} justify="center" wrap="nowrap">
        <Check color="var(--mantine-color-green-6)" size={16} />
        <Text c="green" size="xs">
          {t('Прийнято')}
        </Text>
      </Group>
    )
  }

  if (decision === 'dismissed') {
    return (
      <Text c="dimmed" size="xs" ta="center">
        {t('Відхилено')}
      </Text>
    )
  }

  return (
    <Group gap={4} justify="center" wrap="nowrap">
      <TableRowAction
        action="approve"
        disabled={isPending}
        label={t('Прийняти')}
        onClick={onAccept}
      />
      <TableRowAction
        action="reject"
        disabled={isPending}
        label={t('Відхилити')}
        onClick={onDismiss}
      />
    </Group>
  )
}

function buildTermsDraft(items: ReorderSuggestion[]): Record<number, TermsDraft> {
  return items.reduce<Record<number, TermsDraft>>((draft, item) => {
    draft[item.product_id] = {
      moq: item.moq ?? '',
      order_multiple: item.order_multiple ?? '',
    }
    return draft
  }, {})
}

function toTermsNumber(value: number | '' | undefined, fallback: number | null): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (value === '') {
    return null
  }

  return fallback
}

function applyTermsToSuggestedQty(
  item: ReorderSuggestion,
  moq: number | null,
  orderMultiple: number | null,
): number {
  const baseQty = item.raw_qty ?? item.suggested_qty

  if (!Number.isFinite(baseQty) || baseQty <= 0) {
    return item.suggested_qty
  }

  let nextQty = baseQty

  if (moq !== null && Number.isFinite(moq) && moq > 0 && nextQty < moq) {
    nextQty = moq
  }

  if (orderMultiple !== null && Number.isFinite(orderMultiple) && orderMultiple > 0) {
    nextQty = Math.ceil(nextQty / orderMultiple) * orderMultiple
  }

  return nextQty
}

function buildDraftQty(items: ReorderSuggestion[]): Record<number, number> {
  return items.reduce<Record<number, number>>((draft, item) => {
    draft[item.product_id] = item.suggested_qty
    return draft
  }, {})
}

function getDraftQty(draftQty: Record<number, number>, item: ReorderSuggestion): number {
  const value = draftQty[item.product_id]

  return typeof value === 'number' && Number.isFinite(value) ? value : item.suggested_qty
}

function buildUrgencyCounts(items: ReorderSuggestion[]): Record<ProcurementUrgency, number> {
  return items.reduce<Record<ProcurementUrgency, number>>(
    (counts, item) => {
      counts[item.urgency] += 1
      return counts
    },
    { critical: 0, high: 0, normal: 0, none: 0 },
  )
}

function quadrantLabel(item: ReorderSuggestion): string {
  if (item.quadrant) {
    return item.quadrant
  }

  const abc = item.abc ?? ''
  const xyz = item.xyz ?? ''
  const label = `${abc}${xyz}`

  return label
}

function readOrderNumber(order: unknown): string {
  if (!order || typeof order !== 'object') {
    return ''
  }

  const record = order as Record<string, unknown>
  const value = record.OrderNumber ?? record.orderNumber ?? record.Number

  if (typeof value === 'string' && value !== '') {
    return value
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value)
  }

  return ''
}
