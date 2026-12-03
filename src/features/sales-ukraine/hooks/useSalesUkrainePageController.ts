import { notifications } from '@mantine/notifications'
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import {
  readInitialUrlSearchParams,
  readUrlBooleanParam,
  readUrlCsvParam,
  readUrlDateParam,
  readUrlEnumParam,
  readUrlPositiveIntParam,
} from '../../../shared/routing/useUrlQuerySync'
import { getSalesUkraineSaleAudit } from '../../../shared/sale-audit/saleAuditApi'
import type { SaleAuditStatistic } from '../../../shared/sale-audit/saleAuditTypes'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import {
  acceptSaleForPacking,
  getSalesUkraine,
  getSalesUkraineDeliveryDetails,
  getSalesUkraineOrganizations,
  getSalesUkraineSaleDetails,
  unlockSale,
} from '../api/salesUkraineApi'
import { findSaleOrderItemByIdentity } from '../components/saleDiscountPayload'
import { useGridColumnResize } from '../pages/useGridColumnResize'
import { reuseSaleSnapshots } from '../saleSnapshot'
import type {
  SalesUkraineFilters,
  SalesUkraineOrderItem,
  SalesUkraineOrganizationOption,
  SalesUkraineSale,
} from '../types'
import { usePersistentSaleJsonMutationRunner } from '../usePersistentSaleJsonMutation'
import {
  getFloatingMenuAnchor,
  getTotalRows,
  isSameSale,
  mergeExpandedSaleDetails,
  replaceSaleInList,
  resolveRealtimeSale,
  SALES_GRID_DEFAULT_COLUMNS,
  STATUS_OPTIONS,
  STATUS_VALUES,
  type ConfirmState,
  type FilterDraft,
  type SaleDocumentsMenuState,
  type SaleRowActionsMenuState,
} from '../utils/salesUkrainePageHelpers'

export type SalesUkrainePagePermissions = {
  canEditSale: boolean
  canExportSaleDocuments: boolean
  canOpenContextMenu: boolean
  canOpenDeliveryDetails: boolean
  canOpenSale: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
}

export function useSalesUkrainePageController({
  canEditSale,
  canExportSaleDocuments,
  canOpenContextMenu,
  canOpenDeliveryDetails,
  canOpenSale,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
}: SalesUkrainePagePermissions) {
  const { t } = useI18n()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const focusedSaleNetId = searchParams.get('saleNetId') || ''
  const runSaleUnlock = usePersistentSaleJsonMutationRunner('sale-unlock')
  const runSaleAcceptForPacking = usePersistentSaleJsonMutationRunner('sale-accept-for-packing')
  const today = useMemo(() => formatLocalDate(new Date()), [])
  // Default the period to the last week (from = today − 7 days) instead of just today.
  const weekAgo = useMemo(() => {
    const date = new Date()
    date.setDate(date.getDate() - 7)

    return formatLocalDate(date)
  }, [])
  const initialDraft = useMemo<FilterDraft>(
    () => ({
      clientId: '',
      forEcommerce: false,
      from: weekAgo,
      onlyMine: false,
      organisationIds: [],
      status: 'all',
      to: today,
      value: '',
    }),
    [today, weekAgo],
  )
  const [urlInitialDraft] = useState<FilterDraft>(() => ({
    clientId: initialSearchParams.get('client') || '',
    forEcommerce: readUrlBooleanParam(initialSearchParams, 'ecom', false),
    from: readUrlDateParam(initialSearchParams, 'from', weekAgo),
    onlyMine: readUrlBooleanParam(initialSearchParams, 'onlyMine', false),
    organisationIds: readUrlCsvParam(initialSearchParams, 'orgs'),
    status: readUrlEnumParam(initialSearchParams, 'status', STATUS_VALUES, 'all'),
    to: readUrlDateParam(initialSearchParams, 'to', today),
    value: initialSearchParams.get('q') || '',
  }))
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(urlInitialDraft)
  const [activeDraft, setActiveDraft] = useValueState<FilterDraft>(urlInitialDraft)
  const [page, setPage] = useValueState(() => readUrlPositiveIntParam(initialSearchParams, 'page', 1))
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [sales, setSales] = useValueState<SalesUkraineSale[]>([])
  const {
    resetColumn: resetGridColumn,
    startResize: startGridColumnResize,
    template: gridColumnsTemplate,
  } = useGridColumnResize(SALES_GRID_DEFAULT_COLUMNS, 'sales-ukraine-grid-columns')
  const [selectedSale, setSelectedSale] = useValueState<SalesUkraineSale | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [organizations, setOrganizations] = useValueState<SalesUkraineOrganizationOption[]>([])
  const [organisationQuery, setOrganisationQuery] = useState('')
  const [confirmState, setConfirmState] = useValueState<ConfirmState | null>(null)
  const [isConfirming, setConfirming, tryStartConfirming] = useBusyState()
  const [discountTarget, setDiscountTarget] = useValueState<{
    orderItem?: SalesUkraineOrderItem
    sale: SalesUkraineSale
  } | null>(null)
  const [detailsSale, setDetailsSale] = useValueState<SalesUkraineSale | null>(null)
  const [consignmentSale, setConsignmentSale] = useValueState<SalesUkraineSale | null>(null)
  const [wizardEditSale, setWizardEditSale] = useValueState<SalesUkraineSale | null>(null)
  const [editShiftSale, setEditShiftSale] = useValueState<SalesUkraineSale | null>(null)
  const [auditSale, setAuditSale] = useValueState<SalesUkraineSale | null>(null)
  const [auditStatistic, setAuditStatistic] = useValueState<SaleAuditStatistic | null>(null)
  const [auditLoading, setAuditLoading] = useValueState(false)
  const [auditError, setAuditError] = useValueState<string | null>(null)
  const auditRequestRef = useRef(0)
  const focusedSaleRequestRef = useRef(0)
  const dismissedFocusedSaleNetIdRef = useRef('')
  const [isNewSaleOpen, setNewSaleOpen] = useValueState(false)
  const [expandedKeys, setExpandedKeys] = useValueState<Set<string>>(() => new Set())
  const [documentsMenuState, setDocumentsMenuState] = useState<SaleDocumentsMenuState | null>(null)
  const [rowActionsMenuState, setRowActionsMenuState] = useState<SaleRowActionsMenuState | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const offset = (page - 1) * pageSize
  const totalRows = getTotalRows(sales)
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))

  const activeFilters = useMemo<SalesUkraineFilters>(
    () => ({
      clientId: activeDraft.clientId,
      forEcommerce: activeDraft.forEcommerce,
      from: activeDraft.from,
      limit: pageSize,
      offset,
      organisationIds: activeDraft.organisationIds.reduce<number[]>((acc, id) => {
        const parsed = Number(id)

        if (Number.isFinite(parsed)) {
          acc.push(parsed)
        }

        return acc
      }, []),
      status: activeDraft.status,
      to: activeDraft.to,
      type: activeDraft.onlyMine ? 'Self' : 'All',
      value: activeDraft.value,
    }),
    [activeDraft, offset, pageSize],
  )

  const closeSelectedSale = useCallback(() => {
    if (focusedSaleNetId && selectedSale?.NetUid === focusedSaleNetId) {
      dismissedFocusedSaleNetIdRef.current = focusedSaleNetId
    }

    focusedSaleRequestRef.current += 1
    setSelectedSale(null)
  }, [focusedSaleNetId, selectedSale?.NetUid, setSelectedSale])

  const openAudit = useCallback(
    (sale: SalesUkraineSale) => {
      if (!canViewAudit) {
        return
      }

      setAuditSale(sale)
      setAuditStatistic(null)
      setAuditError(null)

      if (!sale.NetUid) {
        return
      }

      setAuditLoading(true)
      const requestId = auditRequestRef.current + 1
      auditRequestRef.current = requestId

      void (async () => {
        try {
          const statistic = await getSalesUkraineSaleAudit(sale.NetUid as string)

          if (auditRequestRef.current === requestId) {
            setAuditStatistic(statistic)
          }
        } catch (auditFetchError) {
          if (auditRequestRef.current === requestId) {
            setAuditError(
              auditFetchError instanceof Error ? auditFetchError.message : t('Не вдалося завантажити дані'),
            )
          }
        } finally {
          if (auditRequestRef.current === requestId) {
            setAuditLoading(false)
          }
        }
      })()
    },
    [canViewAudit, setAuditSale, setAuditStatistic, setAuditError, setAuditLoading, t],
  )

  function closeAudit() {
    auditRequestRef.current += 1
    setAuditSale(null)
    setAuditStatistic(null)
    setAuditError(null)
    setAuditLoading(false)
  }

  const realtimeReloadRef = useRef<number | null>(null)
  const backgroundReloadRef = useRef(false)
  const salesRef = useRef<SalesUkraineSale[]>(sales)
  const expandedKeysRef = useRef<Set<string>>(expandedKeys)
  // Debounces the search-text commit (the fetch trigger) — see applySearchValue.
  const searchCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (searchCommitTimerRef.current) {
      clearTimeout(searchCommitTimerRef.current)
    }
  }, [])

  const statusSelectData = useMemo(() => STATUS_OPTIONS.map((option) => ({ ...option, label: t(option.label) })), [t])
  const managerSelectData = useMemo(
    () => [
      { value: 'All', label: t('Усі менеджери') },
      { value: 'Self', label: t('Тільки мої') },
    ],
    [t],
  )

  useEffect(() => {
    salesRef.current = sales
  }, [sales])

  useEffect(() => {
    expandedKeysRef.current = expandedKeys
  }, [expandedKeys])

  const ensureSaleDetails = useCallback(
    async (
      sale: SalesUkraineSale,
      options?: {
        force?: boolean
        load?: typeof getSalesUkraineSaleDetails
      },
    ): Promise<SalesUkraineSale | null> => {
      // force: hydrate even when HasDetails isn't strictly false. Writes that post
      // the whole sale back (e.g. IsAcceptedToPacking) must run on a fresh, fully
      // hydrated record — a stale in-memory row without Order.OrderPackages wipes
      // them server-side on /sales/update (bug #13).
      if (!options?.force && sale.HasDetails !== false) {
        return sale
      }

      if (!sale.NetUid) {
        return sale
      }

      try {
        const loaded = await (options?.load ?? getSalesUkraineSaleDetails)(sale.NetUid)

        if (!loaded) {
          // Return null (not the un-hydrated sale) so callers' guards fire —
          // posting an un-hydrated sale to /sales/update wipes Order packages.
          return null
        }

        const next = { ...loaded, TotalRowsQty: sale.TotalRowsQty }

        setSales((current) => replaceSaleInList(current, next))

        return next
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продаж'))

        return null
      }
    },
    [setError, setSales, t],
  )

  const openSaleSheet = useCallback(
    async (sale: SalesUkraineSale) => {
      if (!canOpenSale) {
        return
      }

      const next = await ensureSaleDetails(sale)

      if (next) {
        setSelectedSale(next)
      }
    },
    [canOpenSale, ensureSaleDetails, setSelectedSale],
  )

  const openSaleDetails = useCallback(
    async (sale: SalesUkraineSale) => {
      if (!canOpenDeliveryDetails) {
        return
      }

      const next = await ensureSaleDetails(sale, {
        force: true,
        load: getSalesUkraineDeliveryDetails,
      })

      if (next) {
        setDetailsSale(next)
      }
    },
    [canOpenDeliveryDetails, ensureSaleDetails, setDetailsSale],
  )

  const openSaleDiscount = useCallback(
    async (sale: SalesUkraineSale, orderItem?: SalesUkraineOrderItem) => {
      if (!canEditSale) {
        return
      }

      const next = await ensureSaleDetails(sale, { force: true })

      if (next) {
        const freshOrderItem = orderItem ? findSaleOrderItemByIdentity(next, orderItem) : null

        if (orderItem && !freshOrderItem) {
          notifications.show({ color: 'red', message: t('Позиція продажу вже змінилася. Оновіть список') })

          return
        }

        setDiscountTarget({ orderItem: freshOrderItem ?? undefined, sale: next })
      }
    },
    [canEditSale, ensureSaleDetails, setDiscountTarget, t],
  )

  const toggleSaleExpand = useCallback(
    async (key: string, sale: SalesUkraineSale) => {
      if (expandedKeys.has(key)) {
        setExpandedKeys((current) => {
          const next = new Set(current)
          next.delete(key)

          return next
        })

        return
      }

      const nextSale = await ensureSaleDetails(sale)

      if (!nextSale) {
        return
      }

      setExpandedKeys((current) => {
        const next = new Set(current)
        next.add(key)

        return next
      })
    },
    [ensureSaleDetails, expandedKeys, setExpandedKeys],
  )

  const requestUnlock = useCallback(
    (sale: SalesUkraineSale) => {
      if (!canUnlock) {
        return
      }

      const netId = sale.NetUid

      if (!netId) {
        return
      }

      setConfirmState({
        color: 'red',
        confirmLabel: t('Розблокувати'),
        message: t('Розблокувати рахунок?'),
        title: t('Розблокування'),
        onConfirm: async () => {
          const attempt = await runSaleUnlock(
            `sale-unlock:${netId.toLowerCase()}`,
            { NetUid: netId },
            (_payload, operation) => unlockSale(netId, operation),
          )

          if (!attempt.completed) {
            throw attempt.error
          }

          setSales((current) => current.map((currentSale) => {
            if (!isSameSale(currentSale, sale)) {
              return currentSale
            }

            const unlockedSale = attempt.result && isSameSale(sale, attempt.result)
              ? attempt.result
              : null

            return {
              ...currentSale,
              ...(unlockedSale ?? {}),
              IsAcceptedToPacking: true,
              IsLocked: false,
              TotalRowsQty: currentSale.TotalRowsQty,
            }
          }))

          notifications.show({ color: 'green', message: t('Продаж розблоковано') })
        },
      })
    },
    [canUnlock, runSaleUnlock, setConfirmState, setSales, t],
  )

  const requestWillNotShip = useCallback(
    (sale: SalesUkraineSale) => {
      if (!canWillNotShip) {
        return
      }

      const netId = sale.NetUid

      if (!netId) {
        return
      }

      setConfirmState({
        confirmLabel: t('Підтвердити'),
        message: t('Розблокувати продаж для відвантаження?'),
        title: t('Підтвердження відвантаження'),
        onConfirm: async () => {
          const attempt = await runSaleAcceptForPacking(
            `sale-accept-for-packing:${netId.toLowerCase()}`,
            { NetUid: netId },
            (_payload, operation) => acceptSaleForPacking(netId, operation),
          )

          if (!attempt.completed) {
            throw attempt.error
          }

          setSales((current) => current.map((currentSale) => {
            if (!isSameSale(currentSale, sale)) {
              return currentSale
            }

            const acceptedSale = attempt.result && isSameSale(sale, attempt.result)
              ? attempt.result
              : null

            return {
              ...currentSale,
              ...(acceptedSale ?? {}),
              IsAcceptedToPacking: true,
              TotalRowsQty: currentSale.TotalRowsQty,
            }
          }))

          notifications.show({ color: 'green', message: t('Збережено') })
        },
      })
    },
    [canWillNotShip, runSaleAcceptForPacking, setConfirmState, setSales, t],
  )

  const handleRowOpenDocuments = useCallback((sale: SalesUkraineSale, target: HTMLElement) => {
    if (!canExportSaleDocuments) {
      return
    }

    setDocumentsMenuState({
      anchor: getFloatingMenuAnchor(target),
      opened: true,
      sale,
    })
  }, [canExportSaleDocuments])

  const handleDocumentsMenuClose = useCallback(() => {
    setDocumentsMenuState((current) => (current ? { ...current, opened: false } : null))
  }, [])

  const handleRowOpenActions = useCallback((sale: SalesUkraineSale, target: HTMLElement) => {
    if (!canOpenContextMenu) {
      return
    }

    setRowActionsMenuState({ anchor: getFloatingMenuAnchor(target), sale })
  }, [canOpenContextMenu])

  const handleRowOpenEditor = useCallback((sale: SalesUkraineSale) => {
    if (canEditSale) {
      setWizardEditSale(sale)
    }
  }, [canEditSale, setWizardEditSale])

  const handleRowOpenEditShift = useCallback((sale: SalesUkraineSale) => {
    if (canEditSale) {
      setEditShiftSale(sale)
    }
  }, [canEditSale, setEditShiftSale])

  const handleRowOpenConsignment = useCallback((sale: SalesUkraineSale) => {
    if (canPrintConsignmentNote) {
      setConsignmentSale(sale)
    }
  }, [canPrintConsignmentNote, setConsignmentSale])

  const handleRowActionsMenuClose = useCallback(() => {
    setRowActionsMenuState(null)
  }, [])

  // Identity-stable row handlers: SaleGridRow is React.memo'd, so its callback
  // props must never change identity. The real handlers capture fresh state each
  // render — route the calls through a ref.
  const rowHandlersRef = useRef({
    openAudit,
    openSaleDetails,
    openSaleDiscount,
    openSaleSheet,
    requestUnlock,
    requestWillNotShip,
    toggleSaleExpand,
  })

  useLayoutEffect(() => {
    rowHandlersRef.current = {
      openAudit,
      openSaleDetails,
      openSaleDiscount,
      openSaleSheet,
      requestUnlock,
      requestWillNotShip,
      toggleSaleExpand,
    }
  }, [openAudit, openSaleDetails, openSaleDiscount, openSaleSheet, requestUnlock, requestWillNotShip, toggleSaleExpand])

  const handleRowToggleExpand = useCallback((key: string, sale: SalesUkraineSale) => {
    void rowHandlersRef.current.toggleSaleExpand(key, sale)
  }, [])
  const handleRowOpenSale = useCallback((sale: SalesUkraineSale) => {
    void rowHandlersRef.current.openSaleSheet(sale)
  }, [])
  const handleRowOpenDetails = useCallback((sale: SalesUkraineSale) => {
    void rowHandlersRef.current.openSaleDetails(sale)
  }, [])
  const handleRowOpenDiscount = useCallback((sale: SalesUkraineSale) => {
    void rowHandlersRef.current.openSaleDiscount(sale)
  }, [])
  const handleRowOpenAudit = useCallback((sale: SalesUkraineSale) => {
    rowHandlersRef.current.openAudit(sale)
  }, [])
  const handleRowUnlock = useCallback((sale: SalesUkraineSale) => {
    rowHandlersRef.current.requestUnlock(sale)
  }, [])
  const handleRowWillNotShip = useCallback((sale: SalesUkraineSale) => {
    rowHandlersRef.current.requestWillNotShip(sale)
  }, [])
  const handleRowItemDiscount = useCallback((sale: SalesUkraineSale, orderItem?: SalesUkraineOrderItem) => {
    void rowHandlersRef.current.openSaleDiscount(sale, orderItem)
  }, [])

  useEffect(() => {
    if (
      !canOpenSale ||
      !focusedSaleNetId ||
      dismissedFocusedSaleNetIdRef.current === focusedSaleNetId ||
      selectedSale?.NetUid === focusedSaleNetId
    ) {
      return
    }

    const currentSale = salesRef.current.find((sale) => sale.NetUid === focusedSaleNetId)

    if (currentSale) {
      void openSaleSheet(currentSale)
      return
    }

    const requestId = focusedSaleRequestRef.current + 1
    focusedSaleRequestRef.current = requestId

    void getSalesUkraineSaleDetails(focusedSaleNetId)
      .then((sale) => {
        if (focusedSaleRequestRef.current === requestId && sale) {
          setSelectedSale(sale)
        }
      })
      .catch((focusedSaleError: unknown) => {
        if (focusedSaleRequestRef.current === requestId) {
          setError(focusedSaleError instanceof Error ? focusedSaleError.message : t('Не вдалося завантажити продаж'))
        }
      })
  }, [canOpenSale, focusedSaleNetId, openSaleSheet, sales, selectedSale?.NetUid, setError, setSelectedSale, t])

  const scheduleRealtimeReload = useCallback(() => {
    if (realtimeReloadRef.current !== null) {
      window.clearTimeout(realtimeReloadRef.current)
    }

    realtimeReloadRef.current = window.setTimeout(() => {
      realtimeReloadRef.current = null
      backgroundReloadRef.current = true
      reload()
    }, 800)
  }, [reload])

  useEffect(
    () => () => {
      if (realtimeReloadRef.current !== null) {
        window.clearTimeout(realtimeReloadRef.current)
      }
    },
    [],
  )

  const handleRealtimeSaleAdded = useCallback(
    (payload: unknown) => {
      const sale = resolveRealtimeSale(payload)
      const number = sale?.SaleNumber?.Value

      if (typeof number === 'string' && number.trim().startsWith('P')) {
        return
      }

      scheduleRealtimeReload()
    },
    [scheduleRealtimeReload],
  )

  const handleRealtimeSaleUpdated = useCallback(
    (payload: unknown) => {
      const sale = resolveRealtimeSale(payload)
      const netId = sale?.NetUid

      if (!netId || salesRef.current.some((current) => current.NetUid === netId)) {
        scheduleRealtimeReload()
      }
    },
    [scheduleRealtimeReload],
  )

  useRealtimeEvent(realtimeEvents.saleAdded, handleRealtimeSaleAdded)
  useRealtimeEvent(realtimeEvents.saleUpdated, handleRealtimeSaleUpdated)

  useEffect(() => {
    let cancelled = false

    async function loadOrganizations() {
      try {
        const next = await getSalesUkraineOrganizations()

        if (!cancelled) {
          setOrganizations(next)
        }
      } catch {
        if (!cancelled) {
          setOrganizations([])
        }
      }
    }

    void loadOrganizations()

    return () => {
      cancelled = true
    }
  }, [setOrganizations])

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    async function loadSales() {
      const isBackgroundReload = backgroundReloadRef.current
      backgroundReloadRef.current = false

      if (!isBackgroundReload) {
        setLoading(true)
        setError(null)
      }

      try {
        const next = await getSalesUkraine(activeFilters, controller.signal)

        if (!cancelled) {
          const { sales: mergedSales, rehydrate } = mergeExpandedSaleDetails(next, salesRef.current, expandedKeysRef.current)

          setSales(current => reuseSaleSnapshots(current, mergedSales))

          for (const netUid of rehydrate) {
            void getSalesUkraineSaleDetails(netUid).then((fresh) => {
              if (fresh && !cancelled) {
                setSales((current) => replaceSaleInList(current, fresh))
              }
            })
          }

          if (isBackgroundReload) {
            setError(null)
          }
        }
      } catch (loadError) {
        if (!cancelled && !isBackgroundReload) {
          setSales([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продажі'))
        }
      } finally {
        // A realtime reload can supersede a foreground post-create reload after
        // it has activated the grid blocker. The latest request must always
        // release that shared state, even when the request itself was silent.
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSales()

    return () => {
      cancelled = true
      // Abort the in-flight request — typing used to leave N concurrent
      // requests racing (only their state writes were guarded).
      controller.abort()
    }
  }, [activeFilters, reloadKey, setError, setLoading, setSales, t])

  function clearSearchCommitTimer() {
    if (searchCommitTimerRef.current) {
      clearTimeout(searchCommitTimerRef.current)
      searchCommitTimerRef.current = null
    }
  }

  function applyFilters(nextDraft: FilterDraft) {
    clearSearchCommitTimer()
    setPage(1)
    setFilterDraft(nextDraft)
    setActiveDraft({ ...nextDraft, value: nextDraft.value.trim() })
  }

  // Search text: the draft (input value) updates per keystroke, but the commit
  // that triggers the fetch waits for a typing pause — typing «motor» used to
  // fire 5 un-aborted requests and swap the grid to a skeleton each time.
  function applySearchValue(value: string) {
    const nextDraft = { ...filterDraft, value }

    setFilterDraft(nextDraft)
    clearSearchCommitTimer()
    searchCommitTimerRef.current = setTimeout(() => {
      searchCommitTimerRef.current = null
      setPage(1)
      setActiveDraft({ ...nextDraft, value: value.trim() })
    }, 300)
  }

  function resetFilters() {
    clearSearchCommitTimer()
    setPage(1)
    setFilterDraft(initialDraft)
    setActiveDraft(initialDraft)
  }

  async function runConfirm() {
    if (!confirmState) {
      return
    }

    if (!tryStartConfirming()) {
      return
    }

    try {
      await confirmState.onConfirm()
      setConfirmState(null)
    } catch (confirmError) {
      notifications.show({ color: 'red', message: confirmError instanceof Error ? confirmError.message : t('Не вдалося виконати дію') })
    } finally {
      setConfirming(false)
    }
  }

  const organizationOptions = useMemo(
    () =>
      organizations.reduce<Array<{ label: string; value: string }>>((acc, organization) => {
        if (typeof organization.Id === 'number' && organization.Name) {
          acc.push({ label: organization.Name || '', value: String(organization.Id) })
        }

        return acc
      }, []),
    [organizations],
  )
  const organisationSummary = useMemo(() => {
    if (filterDraft.organisationIds.length === 0) {
      return t('Усі')
    }

    if (filterDraft.organisationIds.length > 1) {
      return `${t('Обрано')} ${filterDraft.organisationIds.length}`
    }

    return organizationOptions.find((option) => option.value === filterDraft.organisationIds[0])?.label || t('Обрано')
  }, [filterDraft.organisationIds, organizationOptions, t])
  const filteredOrganizationOptions = useMemo(() => {
    const query = organisationQuery.trim().toLowerCase()

    return query ? organizationOptions.filter((option) => option.label.toLowerCase().includes(query)) : organizationOptions
  }, [organisationQuery, organizationOptions])

  return {
    activeDraft,
    applyFilters,
    applySearchValue,
    auditError,
    auditLoading,
    auditSale,
    auditStatistic,
    closeAudit,
    closeSelectedSale,
    confirmState,
    consignmentSale,
    detailsSale,
    discountTarget,
    documentsMenuState,
    editShiftSale,
    error,
    expandedKeys,
    filterDraft,
    filteredOrganizationOptions,
    gridColumnsTemplate,
    handleDocumentsMenuClose,
    handleRowActionsMenuClose,
    handleRowItemDiscount,
    handleRowOpenActions,
    handleRowOpenAudit,
    handleRowOpenConsignment,
    handleRowOpenDetails,
    handleRowOpenDiscount,
    handleRowOpenDocuments,
    handleRowOpenEditShift,
    handleRowOpenEditor,
    handleRowOpenSale,
    handleRowToggleExpand,
    handleRowUnlock,
    handleRowWillNotShip,
    isConfirming,
    isLoading,
    isNewSaleOpen,
    managerSelectData,
    organisationQuery,
    organisationSummary,
    page,
    pageSize,
    reload,
    resetFilters,
    resetGridColumn,
    rowActionsMenuState,
    runConfirm,
    sales,
    selectedSale,
    setConfirmState,
    setConsignmentSale,
    setDetailsSale,
    setDiscountTarget,
    setEditShiftSale,
    setNewSaleOpen,
    setOrganisationQuery,
    setPage,
    setPageSize,
    setSales,
    setSelectedSale,
    setWizardEditSale,
    startGridColumnResize,
    statusSelectData,
    today,
    totalPages,
    weekAgo,
    wizardEditSale,
  }
}
