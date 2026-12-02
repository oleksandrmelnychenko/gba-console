import { deskPlural } from '../../../features/reports/data/reportCountPresentation'
import { loadProcurementWithRetry, procurementLoadError, procurementRetryNotice } from '../procurementLoadError'
import {
  Alert,
  Button,
  Card,
  Group,
  NumberInput,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { ChevronUp, CircleAlert } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { AiHistoryLineageNote } from '../../../shared/ai/AiHistoryLineageNote'
import { useI18n } from '../../../shared/i18n/useI18n'
import type { TranslateFunction } from '../../../shared/i18n/types'
import { AppBottomSheet } from '../../../shared/ui/AppBottomSheet'
import type { UrgencySliceInput } from '../../../shared/ui/charts/donutData'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { usePermissions } from '../../auth/usePermissions'
import { getBudgetCartSuppliers } from '../../supply-ukraine-orders/api/supplyUkraineOrdersApi'
import type { Client } from '../../supply-ukraine-orders/types'
import { getBudgetCartPlan } from '../api/procurementApi'
import type { CartOptimizeMethod, CartPlan, ReorderSuggestion } from '../procurementTypes'
import { ProcurementCartFreshnessNote } from './ProcurementCartFreshnessNote'
import { ProcurementCostSnapshot } from './ProcurementCostProof'
import { BudgetCartSummary, type BudgetCartFinancials } from './BudgetCartSummary'
import { BudgetCartTable } from './BudgetCartTable'
import { ProcurementWorkspaceState } from './ProcurementWorkspaceState'
import { AppDateInput } from '../../../shared/ui/AppDateInput'

type BudgetCartState = {
  plan: CartPlan | null
  error: string | null
  isLoading: boolean
}

type BudgetCartAction =
  | { type: 'failed'; error: string }
  | { type: 'loaded'; plan: CartPlan }
  | { type: 'loading' }

type BudgetCartRequest = {
  asOfDate?: string
  budgetEur: number
  method: CartOptimizeMethod
}

const initialState: BudgetCartState = {
  plan: null,
  error: null,
  isLoading: false,
}

function budgetCartReducer(state: BudgetCartState, action: BudgetCartAction): BudgetCartState {
  switch (action.type) {
    case 'failed':
      return { plan: null, error: action.error, isLoading: false }
    case 'loaded':
      return { plan: action.plan, error: null, isLoading: false }
    case 'loading':
      return { ...state, error: null, isLoading: true }
  }
}

const DEFAULT_BUDGET_EUR = 50000
const OPTIMIZE_DEBOUNCE_MS = 500
const budgetFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 0,
})

export function BudgetCartTab() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.SystemPages.BudgetCart.View)) {
    return (
      <Alert color="red" title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду бюджетного кошика')}
      </Alert>
    )
  }

  return <BudgetCartTabContent />
}

function BudgetCartTabContent() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(budgetCartReducer, initialState)
  const [budgetInput, setBudgetInput] = useState<number | ''>(DEFAULT_BUDGET_EUR)
  const [method, setMethod] = useState<CartOptimizeMethod>('greedy')
  const [asOfDate, setAsOfDate] = useState(() => formatLocalDate(new Date()))
  const [request, setRequest] = useState<BudgetCartRequest | null>(null)
  const [hasRequested, setHasRequested] = useState(false)
  const [producers, setProducers] = useState<Client[]>([])
  const [isSheetOpen, setSheetOpen] = useState(false)
  const { plan, error, isLoading } = state

  useEffect(() => {
    let cancelled = false

    async function loadProducers() {
      try {
        const loaded = await getBudgetCartSuppliers()

        if (!cancelled) {
          setProducers(loaded)
        }
      } catch {
        if (!cancelled) {
          setProducers([])
        }
      }
    }

    void loadProducers()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!hasRequested) {
      return
    }

    const budgetEur = typeof budgetInput === 'number' && Number.isFinite(budgetInput) && budgetInput > 0 ? budgetInput : 0

    if (budgetEur <= 0) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      const next = { asOfDate: normalizeDateFilter(asOfDate), budgetEur, method }
      setRequest(current => (
        current && current.asOfDate === next.asOfDate && current.budgetEur === next.budgetEur && current.method === next.method
          ? current
          : next
      ))
    }, OPTIMIZE_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [asOfDate, budgetInput, hasRequested, method])

  useEffect(() => {
    if (!request) {
      return
    }

    let cancelled = false
    const controller = new AbortController()

    async function loadPlan(activeRequest: BudgetCartRequest) {
      dispatch({ type: 'loading' })

      try {
        const loaded = await loadProcurementWithRetry(() => getBudgetCartPlan(
          { asOfDate: activeRequest.asOfDate, budgetEur: activeRequest.budgetEur, method: activeRequest.method },
          controller.signal,
        ), controller.signal, preparing => dispatch({ error: procurementRetryNotice(preparing, t), type: 'failed' }))

        if (!cancelled) {
          dispatch({ plan: loaded, type: 'loaded' })
          setSheetOpen(loaded.items.length > 0)
        }
      } catch (loadError) {
        if (controller.signal.aborted) {
          return
        }

        if (!cancelled) {
          dispatch({
            error: procurementLoadError(loadError, t('Не вдалося сформувати план закупівлі'), t),
            type: 'failed',
          })
        }
      }
    }

    void loadPlan(request)

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [request, t])

  const producerNameById = useMemo(() => buildProducerNameMap(producers), [producers])

  const sortedItems = useMemo(() => (plan ? sortWithinBudgetFirst(plan.items) : []), [plan])

  const utilization = useMemo(() => {
    if (!plan || plan.budget_eur <= 0) {
      return 0
    }

    return Math.min(100, (plan.budget_used_eur / plan.budget_eur) * 100)
  }, [plan])

  const financials = useMemo(() => calculateBudgetCartFinancials(plan), [plan])

  const splitSlices = useMemo<UrgencySliceInput[]>(() => buildSplitSlices(plan, t), [plan, t])

  function triggerOptimize() {
    const budgetEur = typeof budgetInput === 'number' && Number.isFinite(budgetInput) && budgetInput > 0 ? budgetInput : 0

    if (budgetEur <= 0) {
      return
    }

    setHasRequested(true)
    setRequest({ asOfDate: normalizeDateFilter(asOfDate), budgetEur, method })
  }

  const hasPlan = Boolean(plan) && !isLoading
  const isEmpty = hasPlan && sortedItems.length === 0
  const isBudgetValid = typeof budgetInput === 'number' && Number.isFinite(budgetInput) && budgetInput > 0
  const emptyPlanContent = getEmptyPlanContent(plan, t)

  return (
    <Stack className="budget-cart-tab" gap={8}>
      <Card className="app-data-card basket-supply-primary-card" padding={0} radius="md" withBorder>
        <div className="app-filter-bar budget-cart-filter-bar">
          <Group align="flex-end" gap={8} wrap="nowrap" className="app-filter-fields budget-cart-filter-row">
            <Tooltip label={t('Дата історії попиту; поточні запаси та спостереження закупівель мають окремий стан')}>
              <AppDateInput
                aria-label={t('Дата зрізу')}
                size="sm"
                type="date"
                value={asOfDate}
                w={160}
                onChange={(event) => setAsOfDate(event.currentTarget.value)}
              />
            </Tooltip>
            <Tooltip label={t('Ліміт закупівлі')}>
              <NumberInput
                allowNegative={false}
                decimalScale={0}
                label={`${t('Бюджет')} (EUR)`}
                min={0}
                onChange={(value) => setBudgetInput(typeof value === 'number' ? value : '')}
                size="sm"
                step={1000}
                thousandSeparator=" "
                value={budgetInput}
                w={180}
              />
            </Tooltip>
            <Stack className="app-filter-field" gap={4}>
              <Text className="app-filter-label" fw={600} size="xs">
                {t('Метод')}
              </Text>
              <SegmentedControl
                data={[
                  { label: t('Швидкий'), value: 'greedy' },
                  { label: t('Оптимальний'), value: 'milp' },
                ]}
                size="sm"
                onChange={(value) => setMethod(value as CartOptimizeMethod)}
                value={method}
              />
            </Stack>
            <Button
              className="budget-cart-submit"
              color={CREATE_ACTION_COLOR}
              disabled={!isBudgetValid}
              loading={isLoading}
              size="sm"
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              onClick={triggerOptimize}
            >
              {hasRequested ? t('Перерахувати план') : t('Сформувати план')}
            </Button>
          </Group>
        </div>
            <Stack className="budget-cart-filter-note" gap={2}>
              <Text c="gray.8" fw={600} size="sm">
                {t('Бюджет товару без ПДВ, доставки та митних витрат, EUR')}
              </Text>
              <Text c="gray.9" size="xs">
                {getBudgetMethodDescription(method, t)}
              </Text>
            </Stack>
      </Card>

      {error && (
        <Alert color="red" icon={<CircleAlert size={16} />} variant="light">
          <Group gap="sm" justify="space-between" wrap="nowrap">
            <span>{error}</span>
            <Button size="compact-sm" variant="default" onClick={() => setRequest(current => current ? { ...current } : current)}>{t('Повторити')}</Button>
          </Group>
        </Alert>
      )}

      {!hasRequested && !error && (
        <ProcurementWorkspaceState
          description={t('Вкажіть ліміт закупівлі та запустіть розрахунок, щоб розподілити бюджет між позиціями з найбільшою потребою.')}
          facts={[
            {
              label: t('Поточний бюджет'),
              value: typeof budgetInput === 'number'
                ? `${budgetFormatter.format(budgetInput)} EUR`
                : t('Не вказано'),
            },
            { label: t('Метод'), value: getMethodLabel(method, t) },
          ]}
          surface
          title={t('План ще не сформовано')}
        />
      )}

      {hasRequested && isLoading && (
        <ProcurementWorkspaceState
          description={t('Зіставляємо дефіцит, прогноз попиту, правила постачальників і доступний бюджет.')}
          isLoading
          surface
          title={t('Формуємо план закупівлі')}
        />
      )}

      {hasPlan && plan && <ProcurementCartFreshnessNote plan={plan} />}

      {hasPlan && plan && !isEmpty && (
        <>
          <AiHistoryLineageNote lineage={plan} />
          <ProcurementCostSnapshot compact context={plan} />
          <BudgetCartSummary
            financials={financials}
            plan={plan}
            splitSlices={splitSlices}
            utilization={utilization}
          />
        </>
      )}

      {hasPlan && !isEmpty && !isSheetOpen && (
        <Card className="app-section-card" padding="sm" radius="md" withBorder>
          <Group justify="space-between" wrap="nowrap">
            <Text c="gray.8" fw={600} size="sm">
              {t('План закупівлі')} · <Text className="app-money" component="span" size="sm">{sortedItems.length}</Text> {t(deskPlural(sortedItems.length, ['позиція', 'позиції', 'позицій']))}
            </Text>
            <Button
              leftSection={<ChevronUp size={16} />}
              size="xs"
              variant="outline"
              onClick={() => setSheetOpen(true)}
            >
              {t('Показати план')}
            </Button>
          </Group>
        </Card>
      )}

      <AppBottomSheet
        bodyClassName="budget-cart-sheet__body"
        closeLabel={t('Закрити план закупівлі')}
        collapseLabel={t('Згорнути план закупівлі')}
        contentClassName="budget-cart-sheet"
        expandLabel={t('Розгорнути план закупівлі')}
        mediumHeightRatio={0.72}
        opened={isSheetOpen && hasPlan && !isEmpty}
        title={
          <span>
            {t('План закупівлі')} · {sortedItems.length} {t(deskPlural(sortedItems.length, ['позиція', 'позиції', 'позицій']))}
          </span>
        }
        onClose={() => setSheetOpen(false)}
      >
        <BudgetCartTable
          items={sortedItems}
          maxHeight="calc(var(--drawer-size) - 118px - env(safe-area-inset-bottom))"
          producerNameById={producerNameById}
        />
      </AppBottomSheet>

      {isEmpty && (
        <ProcurementWorkspaceState
          action={{
            label: t('Відкрити конструктор закупівель'),
            onClick: () => navigate('/basket-supply-ukraine-order/cockpit'),
          }}
          className="budget-cart-empty-result"
          description={emptyPlanContent.description}
          surface
          title={emptyPlanContent.title}
        />
      )}
    </Stack>
  )
}

function getEmptyPlanContent(
  plan: CartPlan | null,
  t: TranslateFunction,
): { description: string; title: string } {
  if (plan && plan.deferred_count > 0) {
    return {
      description: t('Збільште ліміт або перейдіть до ручного відбору товарів.'),
      title: t('Бюджету недостатньо для плану'),
    }
  }

  return {
    description: t('Поточні запаси покривають прогнозований попит. Можна змінити дату або вибрати товари вручну.'),
    title: t('Закупівля на цю дату не потрібна'),
  }
}

function getBudgetMethodDescription(
  method: CartOptimizeMethod,
  t: TranslateFunction,
): string {
  return method === 'milp'
    ? t('Оптимальний метод максимізує суму ваг терміновості рядків із повністю підтвердженою вартістю')
    : t('Швидкий метод враховує вагу терміновості та підтверджену вартість рядка. Оцінка прибутку недоступна')
}

function getMethodLabel(
  method: CartOptimizeMethod | string | null,
  t: TranslateFunction,
): string {
  if (method === 'milp') {
    return t('Оптимальний')
  }

  if (method === 'greedy') {
    return t('Швидкий')
  }

  return t('Не вказано')
}

function buildProducerNameMap(producers: Client[]): Map<number, string> {
  const map = new Map<number, string>()

  producers.forEach((producer) => {
    const id = producer.Id

    if (typeof id !== 'number' || !Number.isFinite(id)) {
      return
    }

    const label = producer.FullName || producer.Name || producer.Code || ''

    if (label) {
      map.set(id, label)
    }
  })

  return map
}

function sortWithinBudgetFirst(items: ReorderSuggestion[]): ReorderSuggestion[] {
  return items.toSorted((left, right) => {
    const leftDeferred = left.within_budget === false ? 1 : 0
    const rightDeferred = right.within_budget === false ? 1 : 0

    if (leftDeferred !== rightDeferred) {
      return leftDeferred - rightDeferred
    }

    return right.budget_priority_weight - left.budget_priority_weight
  })
}

function buildSplitSlices(plan: CartPlan | null, t: TranslateFunction): UrgencySliceInput[] {
  if (!plan) {
    return []
  }

  const slices: UrgencySliceInput[] = []

  if (plan.selected_count > 0) {
    slices.push({ label: t('В бюджеті'), level: 'low', value: plan.selected_count })
  }

  if (plan.deferred_count > 0) {
    slices.push({ label: t('Відкладено'), level: 'critical', value: plan.deferred_count })
  }

  return slices
}

function calculateBudgetCartFinancials(plan: CartPlan | null): BudgetCartFinancials {
  const selected = plan?.items.filter((item) => item.within_budget === true) ?? []
  const producerIds = new Set<number>()
  selected.forEach((item) => producerIds.add(item.producer_id))
  return { selectedProducerCount: producerIds.size }
}

function normalizeDateFilter(value: string): string | undefined {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined
}
