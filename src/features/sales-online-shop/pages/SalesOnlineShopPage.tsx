import { useBusyState } from '../../../shared/hooks/useBusyState'
import { saleAgreementLabel, saleAgreementTitle } from '../../../shared/saleAgreementLabel'
import './sales-online-toolbar.css'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Menu,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CircleAlert, Globe, History, Info, Lock, LockOpen, Pencil, Printer, Receipt, ReceiptText, RotateCcw, Search, Tag, TriangleAlert, Truck } from 'lucide-react'
import {
  Fragment,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { useSearchParams } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DEFAULT_PAGINATOR_PAGE_SIZE } from '../../../shared/ui/paginator/paginatorPageSize'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import '../../../shared/ui/console-table-page.css'
import type { SaleAuditStatistic } from '../../../shared/sale-audit'
import {
  confirmSalesUkraineSaleAuditHistory,
  getSalesUkraineSaleAudit,
  getSalesUkraineSaleAuditInvoiceDocument,
  getSalesUkraineSaleAuditShiftedDocument,
} from '../../../shared/sale-audit/saleAuditApi'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import '../../sales-ukraine/pages/sales-grid.css'
import '../../sales-ukraine/pages/sale-detail-sheet.css'
import { usePermissions } from '../../auth/usePermissions'
import {
  acceptSaleForPacking,
  addSalesUkraineConsignmentNoteSetting,
  getSalesUkraineConsignmentNoteSettings,
  getSalesUkraineDeliveryDetails,
  getSalesUkraineEditDetails,
  getSalesUkraineSaleDetails,
  printSalesUkraineConsignmentNoteDocument,
  removeSalesUkraineConsignmentNoteSetting,
  unlockSale,
  updateSalesUkraineConsignmentNoteSetting,
} from '../../sales-ukraine/api/salesUkraineApi'
import { SaleDocumentsMenu, type SaleDocumentsMenuAnchor } from '../../sales-ukraine/components/SaleDocumentsMenu'
import { reuseSaleSnapshots } from '../../sales-ukraine/saleSnapshot'
import { isPackingAcceptanceSaleLifecycle } from '../../sales-ukraine/saleStatus'
import { usePersistentSaleJsonMutationRunner } from '../../sales-ukraine/usePersistentSaleJsonMutation'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../../sales-ukraine/types'
import { getSalesOnlineShop } from '../api/salesOnlineShopApi'
import type {
  SalesOnlineShopFilters,
  SalesOnlineShopSale,
  SalesOnlineShopStatusFilter,
  SalesOnlineShopUserFilter,
} from '../types'
import {
  asUkraineSale,
  displayValue,
  formatAmount,
  formatDate,
  formatTime,
  getNumber,
  getOrderItemCount,
  getPaymentStatusColor,
  getPaymentStatusLabel,
  getRetailClientDetails,
  getRetailPaymentSuffix,
  getSaleClientDisplayName,
  getSaleCurrencyCode,
  getSaleDate,
  getSaleStatusKey,
  getSaleStatusLabel,
  getSaleStatusPillClass,
  getSaleTransporterName,
  getSaleUserName,
  getSecondaryAmount,
  getSecondaryAmountCode,
  getTotalRows,
  isNewOrPackagingStatus,
  isUnpaidSale,
  mergeExpandedSaleDetails,
  needsSaleDetails,
  replaceSaleInList,
  resolveRealtimeSale,
  STATUS_OPTIONS,
} from './salesOnlineShopHelpers'

const LazyConsignmentNoteSettingsDrawer = lazy(() =>
  import('../../sales-ukraine/components/ConsignmentNoteSettingsDrawer').then((m) => ({
    default: m.ConsignmentNoteSettingsDrawer,
  })),
)
const LazyEcommerceImageSearchPanel = lazy(() =>
  import('../components/EcommerceImageSearchPanel').then((m) => ({
    default: m.EcommerceImageSearchPanel,
  })),
)
const LazyOnlineShopSaleDetail = lazy(() =>
  import('../components/OnlineShopSaleDetail').then((m) => ({
    default: m.SaleDetail,
  })),
)
const LazySaleAuditDetail = lazy(() =>
  import('../../../shared/sale-audit/SaleAuditDetail').then((m) => ({
    default: m.SaleAuditDetail,
  })),
)
const LazySaleDetailsDrawer = lazy(() =>
  import('../../sales-ukraine/components/SaleDetailsDrawer').then((m) => ({
    default: m.SaleDetailsDrawer,
  })),
)
const LazySaleDiscountModal = lazy(() =>
  import('../../sales-ukraine/components/SaleDiscountModal').then((m) => ({
    default: m.SaleDiscountModal,
  })),
)
const LazySaleEditorDrawer = lazy(() =>
  import('../../sales-ukraine/components/SaleEditorDrawer').then((m) => ({
    default: m.SaleEditorDrawer,
  })),
)
const LazySaleExpandContent = lazy(() =>
  import('../../sales-ukraine/components/SaleExpandContent').then((m) => ({
    default: m.SaleExpandContent,
  })),
)

type ConfirmState = {
  color?: string
  confirmLabel: string
  message: string
  onConfirm: () => Promise<void>
  permissionKey: string
  title: string
}

type FilterDraft = {
  from: string
  onlyMine: boolean
  status: SalesOnlineShopStatusFilter
  to: string
  value: string
}

type OnlineShopDocumentsMenuState = {
  anchor: SaleDocumentsMenuAnchor
  sale: SalesUkraineSale
}

type OnlineShopActionsMenuState = {
  anchor: SaleDocumentsMenuAnchor
  sale: SalesOnlineShopSale
}

const SALES_ONLINE_SHOP_AUDIT_DOCUMENT_API = {
  confirm: confirmSalesUkraineSaleAuditHistory,
  getInvoice: getSalesUkraineSaleAuditInvoiceDocument,
  getShifted: getSalesUkraineSaleAuditShiftedDocument,
}

const SALES_ONLINE_SHOP_CONSIGNMENT_NOTE_API = {
  add: addSalesUkraineConsignmentNoteSetting,
  getAll: getSalesUkraineConsignmentNoteSettings,
  print: printSalesUkraineConsignmentNoteDocument,
  remove: removeSalesUkraineConsignmentNoteSetting,
  update: updateSalesUkraineConsignmentNoteSetting,
}

function getMenuAnchorFromElement(target: HTMLElement): SaleDocumentsMenuAnchor {
  const rect = target.getBoundingClientRect()
  return { left: rect.right, top: rect.bottom + 4 }
}

export function SalesOnlineShopPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.SystemPages.SalesOnlineShop.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду продажів інтернет-магазину')}
      </Alert>
    )
  }

  return <SalesOnlineShopPageContent />
}

function SalesOnlineShopPageContent() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const workspace = searchParams.get('workspace') === 'image-searches' ? 'image-searches' : 'orders'
  const selectedImageSearchNetUid = searchParams.get('imageSearch')

  function changeWorkspace(value: string) {
    const nextParams = new URLSearchParams(searchParams)

    if (value === 'image-searches') {
      nextParams.set('workspace', 'image-searches')
    } else {
      nextParams.delete('workspace')
      nextParams.delete('imageSearch')
    }

    setSearchParams(nextParams, { replace: true })
  }

  return (
    <Stack className="sales-online-shop-workspace" gap={8}>
      <Card className="app-filter-card sales-online-shop-workspace-switcher" withBorder radius="md" padding={0}>
        <div className="app-filter-bar">
          <div className="app-filter-field">
            <span className="app-filter-label">{t('Інтернет-магазин')}</span>
            <SegmentedControl
              aria-label={t('Режим інтернет-магазину')}
              data={[
                { label: t('Замовлення'), value: 'orders' },
                { label: t('AI-пошук за фото'), value: 'image-searches' },
              ]}
              value={workspace}
              onChange={changeWorkspace}
            />
          </div>
        </div>
      </Card>

      {workspace === 'orders'
        ? <SalesOnlineShopOrdersPage />
        : (
          <Suspense fallback={<Text c="dimmed" size="sm">{t('Завантаження')}</Text>}>
            <LazyEcommerceImageSearchPanel
              key={selectedImageSearchNetUid ?? 'image-search-list'}
              initialSelectionNetUid={selectedImageSearchNetUid}
            />
          </Suspense>
        )}
    </Stack>
  )
}

function SalesOnlineShopOrdersPage() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const runSaleUnlock = usePersistentSaleJsonMutationRunner('sale-unlock')
  const runSaleAcceptForPacking = usePersistentSaleJsonMutationRunner('sale-accept-for-packing')
  const canExportBeforePacking = can(
    PermissionKeys.SalesUkraine.Sale.ExportBeforePacking,
  )
  const canOpenSale = can(PermissionKeys.SalesUkraine.Sale.OpenDetails)
  const canEditSale = can(PermissionKeys.SalesUkraine.Sale.Edit)
  const canOpenDeliveryDetails = can(PermissionKeys.SalesUkraine.Sale.OpenDeliveryDetails)
  const canUnlock = can(PermissionKeys.SalesUkraine.Sale.Unlock)
  const canWillNotShip = can(PermissionKeys.SalesUkraine.Sale.UnlockForShipping)
  const canPrintConsignmentNote = can(PermissionKeys.SalesUkraine.Sale.PrintConsignmentNote)
  const canViewAudit = can(PermissionKeys.SalesUkraine.Sale.ViewAudit)
  const canExportSaleDocuments = can(PermissionKeys.SalesUkraine.Sale.ExportInvoice)
    || can(PermissionKeys.SalesUkraine.Sale.ExportShipmentList)
    || can(PermissionKeys.SalesUkraine.Sale.ExportPaymentInvoice)
    || can(PermissionKeys.SalesUkraine.Sale.ExportPz)
    || can(PermissionKeys.SalesUkraine.Sale.ExportRevisionDocuments)
  const today = useMemo(() => formatLocalDate(new Date()), [])
  const initialDraft = useMemo<FilterDraft>(
    () => ({
      from: today,
      onlyMine: false,
      status: 'all',
      to: today,
      value: '',
    }),
    [today],
  )
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(initialDraft)
  const [activeDraft, setActiveDraft] = useValueState<FilterDraft>(initialDraft)
  const [page, setPage] = useValueState(1)
  const [pageSize, setPageSize] = useValueState(DEFAULT_PAGINATOR_PAGE_SIZE)
  const [sales, setSales] = useValueState<SalesOnlineShopSale[]>([])
  const [expandedKeys, setExpandedKeys] = useValueState<Set<string>>(() => new Set())
  const [selectedSale, setSelectedSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [documentsMenuState, setDocumentsMenuState] = useState<OnlineShopDocumentsMenuState | null>(null)
  const [actionsMenuState, setActionsMenuState] = useState<OnlineShopActionsMenuState | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [confirmState, setConfirmState] = useValueState<ConfirmState | null>(null)
  const [isConfirming, setConfirming, tryStartConfirming] = useBusyState()
  const [discountSale, setDiscountSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [discountOrderItem, setDiscountOrderItem] = useValueState<SalesUkraineOrderItem | null>(null)
  const [detailsSale, setDetailsSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [consignmentSale, setConsignmentSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [editorSale, setEditorSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [auditSale, setAuditSale] = useValueState<SalesOnlineShopSale | null>(null)
  const [auditStatistic, setAuditStatistic] = useValueState<SaleAuditStatistic | null>(null)
  const [auditLoading, setAuditLoading] = useValueState(false)
  const [auditError, setAuditError] = useValueState<string | null>(null)
  const auditRequestRef = useRef(0)
  const sheetRequestRef = useRef(0)
  const discountRequestRef = useRef(0)
  const deliveryRequestRef = useRef(0)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const realtimeReloadRef = useRef<number | null>(null)
  const backgroundReloadRef = useRef(false)
  const salesRef = useRef<SalesOnlineShopSale[]>(sales)
  const expandedKeysRef = useRef<Set<string>>(expandedKeys)
  const searchCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (searchCommitTimerRef.current) {
      clearTimeout(searchCommitTimerRef.current)
    }
  }, [])

  const offset = (page - 1) * pageSize
  const totalRows = getTotalRows(sales)
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))
  const activeFilters = useMemo<SalesOnlineShopFilters>(
    () => ({
      from: activeDraft.from,
      limit: pageSize,
      offset,
      status: activeDraft.status,
      to: activeDraft.to,
      type: activeDraft.onlyMine ? 'Self' : 'All',
      value: activeDraft.value,
    }),
    [activeDraft, offset, pageSize],
  )

  const ensureSaleDetails = useCallback(
    async (
      sale: SalesOnlineShopSale,
      loadSale = getSalesUkraineSaleDetails,
    ): Promise<SalesOnlineShopSale | null> => {
      if (!needsSaleDetails(sale)) {
        return sale
      }

      if (!sale.NetUid) {
        return sale
      }

      try {
        const next = await loadSale(sale.NetUid)

        if (!next) {
          return sale
        }

        const onlineSale = {
          ...(next as unknown as SalesOnlineShopSale),
          HasDetails: true,
          TotalRowsQty: sale.TotalRowsQty,
        }
        setSales((current) => replaceSaleInList(current, onlineSale))

        return onlineSale
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продаж'))

        return null
      }
    },
    [setError, setSales, t],
  )

  const openSaleSheet = useCallback(
    async (sale: SalesOnlineShopSale) => {
      if (!canOpenSale) {
        return
      }

      const requestId = ++sheetRequestRef.current
      const next = await ensureSaleDetails(sale)

      if (sheetRequestRef.current === requestId && next) {
        setSelectedSale(next)
      }
    },
    [canOpenSale, ensureSaleDetails, setSelectedSale],
  )

  const openSaleDiscount = useCallback(
    async (sale: SalesOnlineShopSale, orderItem: SalesUkraineOrderItem | null = null) => {
      if (!canEditSale) {
        return
      }

      const requestId = ++discountRequestRef.current
      const next = await ensureSaleDetails(sale, getSalesUkraineEditDetails)

      if (discountRequestRef.current === requestId && next) {
        setDiscountOrderItem(orderItem)
        setDiscountSale(next)
      }
    },
    [canEditSale, ensureSaleDetails, setDiscountOrderItem, setDiscountSale],
  )

  const openDeliveryDetails = useCallback(
    async (sale: SalesOnlineShopSale) => {
      if (!canOpenDeliveryDetails) {
        return
      }

      const requestId = ++deliveryRequestRef.current
      const next = await ensureSaleDetails(sale, getSalesUkraineDeliveryDetails)
      if (deliveryRequestRef.current === requestId && next) {
        setDetailsSale(next)
      }
    },
    [canOpenDeliveryDetails, ensureSaleDetails, setDetailsSale],
  )

  const openEditor = useCallback((sale: SalesOnlineShopSale) => {
    if (canEditSale) {
      setEditorSale(sale)
    }
  }, [canEditSale, setEditorSale])

  const openConsignment = useCallback((sale: SalesOnlineShopSale) => {
    if (canPrintConsignmentNote) {
      setConsignmentSale(sale)
    }
  }, [canPrintConsignmentNote, setConsignmentSale])

  const toggleSaleExpand = useCallback(
    async (key: string, sale: SalesOnlineShopSale) => {
      if (!canOpenSale) {
        return
      }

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
    [canOpenSale, ensureSaleDetails, expandedKeys, setExpandedKeys],
  )

  const openAudit = useCallback(
    (sale: SalesOnlineShopSale) => {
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

  const closeAudit = useCallback(() => {
    auditRequestRef.current += 1
    setAuditSale(null)
    setAuditStatistic(null)
    setAuditError(null)
    setAuditLoading(false)
  }, [setAuditSale, setAuditStatistic, setAuditError, setAuditLoading])

  const requestUnlock = useCallback(
    (sale: SalesOnlineShopSale) => {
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
        permissionKey: PermissionKeys.SalesUkraine.Sale.Unlock,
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

          notifications.show({ color: 'green', message: t('Продаж розблоковано') })
        },
      })
    },
    [canUnlock, runSaleUnlock, setConfirmState, t],
  )

  const requestWillNotShip = useCallback(
    (sale: SalesOnlineShopSale) => {
      if (!canWillNotShip || !sale.NetUid) {
        return
      }

      const netId = sale.NetUid

      setConfirmState({
        confirmLabel: t('Підтвердити'),
        message: t('Розблокувати продаж для відвантаження?'),
        permissionKey: PermissionKeys.SalesUkraine.Sale.UnlockForShipping,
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

          setSales((current) => current.map((currentSale) => (
            currentSale.NetUid === netId
              ? { ...currentSale, IsAcceptedToPacking: true }
              : currentSale
          )))

          notifications.show({ color: 'green', message: t('Збережено') })
        },
      })
    },
    [canWillNotShip, runSaleAcceptForPacking, setConfirmState, setSales, t],
  )

  const statusSelectData = useMemo(() => STATUS_OPTIONS.map((option) => ({ ...option, label: t(option.label) })), [t])
  const managerSelectData = useMemo(
    () => [
      { value: 'All', label: t('Усі менеджери') },
      { value: 'Self', label: t('Тільки мої') },
    ],
    [t],
  )

  const rowHandlersRef = useRef({
    openAudit,
    openConsignment,
    openDeliveryDetails,
    openEditor,
    openSaleDiscount,
    openSaleSheet,
    requestUnlock,
    requestWillNotShip,
    toggleSaleExpand,
  })

  useLayoutEffect(() => {
    rowHandlersRef.current = {
      openAudit,
      openConsignment,
      openDeliveryDetails,
      openEditor,
      openSaleDiscount,
      openSaleSheet,
      requestUnlock,
      requestWillNotShip,
      toggleSaleExpand,
    }
  }, [
    openAudit,
    openConsignment,
    openDeliveryDetails,
    openEditor,
    openSaleDiscount,
    openSaleSheet,
    requestUnlock,
    requestWillNotShip,
    toggleSaleExpand,
  ])

  const handleRowToggleExpand = useCallback((key: string, sale: SalesOnlineShopSale) => {
    void rowHandlersRef.current.toggleSaleExpand(key, sale)
  }, [])
  const handleRowOpenSale = useCallback((sale: SalesOnlineShopSale) => {
    void rowHandlersRef.current.openSaleSheet(sale)
  }, [])
  const handleRowOpenDiscount = useCallback((sale: SalesOnlineShopSale) => {
    void rowHandlersRef.current.openSaleDiscount(sale, null)
  }, [])
  const handleRowOpenAudit = useCallback((sale: SalesOnlineShopSale) => {
    rowHandlersRef.current.openAudit(sale)
  }, [])
  const handleRowOpenConsignment = useCallback((sale: SalesOnlineShopSale) => {
    rowHandlersRef.current.openConsignment(sale)
  }, [])
  const handleRowOpenDeliveryDetails = useCallback((sale: SalesOnlineShopSale) => {
    void rowHandlersRef.current.openDeliveryDetails(sale)
  }, [])
  const handleRowOpenEditor = useCallback((sale: SalesOnlineShopSale) => {
    rowHandlersRef.current.openEditor(sale)
  }, [])
  const handleRowUnlock = useCallback((sale: SalesOnlineShopSale) => {
    rowHandlersRef.current.requestUnlock(sale)
  }, [])
  const handleRowWillNotShip = useCallback((sale: SalesOnlineShopSale) => {
    rowHandlersRef.current.requestWillNotShip(sale)
  }, [])
  const handleRowItemDiscount = useCallback((sale: SalesUkraineSale, orderItem: SalesUkraineOrderItem) => {
    void rowHandlersRef.current.openSaleDiscount(sale as unknown as SalesOnlineShopSale, orderItem)
  }, [])
  const handleRowOpenDocuments = useCallback((sale: SalesOnlineShopSale, target: HTMLElement) => {
    setActionsMenuState(null)
    setDocumentsMenuState({
      anchor: getMenuAnchorFromElement(target),
      sale: asUkraineSale(sale),
    })
  }, [])
  const handleRowOpenActions = useCallback((sale: SalesOnlineShopSale, target: HTMLElement) => {
    setDocumentsMenuState(null)
    setActionsMenuState({
      anchor: getMenuAnchorFromElement(target),
      sale,
    })
  }, [])

  async function runConfirm() {
    if (!confirmState || !can(confirmState.permissionKey)) {
      setConfirmState(null)
      return
    }

    if (!tryStartConfirming()) {
      return
    }

    try {
      await confirmState.onConfirm()
      setConfirmState(null)
      reload()
    } catch {
      notifications.show({ color: 'red', message: t('Не вдалося виконати дію') })
    } finally {
      setConfirming(false)
    }
  }

  useEffect(() => {
    salesRef.current = sales
  }, [sales])

  useEffect(() => {
    expandedKeysRef.current = expandedKeys
  }, [expandedKeys])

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
    const controller = new AbortController()

    async function loadSales() {
      const isBackgroundReload = backgroundReloadRef.current
      backgroundReloadRef.current = false

      if (!isBackgroundReload) {
        setLoading(true)
        setError(null)
      }

      try {
        const nextSales = await getSalesOnlineShop(activeFilters, controller.signal)

        if (!cancelled) {
          const { sales: mergedSales, rehydrate } = mergeExpandedSaleDetails(
            nextSales,
            salesRef.current,
            expandedKeysRef.current,
          )

          setSales((previous) =>
            reuseSaleSnapshots(
              previous as unknown as SalesUkraineSale[],
              mergedSales as unknown as SalesUkraineSale[],
            ) as unknown as SalesOnlineShopSale[],
          )

          if (canOpenSale) {
            for (const netUid of rehydrate) {
              void getSalesUkraineSaleDetails(netUid)
                .then((fresh) => {
                  if (fresh && !cancelled) {
                    setSales((current) =>
                      replaceSaleInList(current, {
                        ...(fresh as unknown as SalesOnlineShopSale),
                        HasDetails: true,
                      }),
                    )
                  }
                })
                .catch(() => undefined)
            }
          }

          if (isBackgroundReload) {
            setError(null)
          }
        }
      } catch (loadError) {
        if (!cancelled && !isBackgroundReload) {
          setSales([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити продажі інтернет-магазину'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSales()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [activeFilters, canOpenSale, reloadKey, setError, setLoading, setSales, t])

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
    setActiveDraft({
      ...nextDraft,
      value: nextDraft.value.trim(),
    })
  }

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

  return (
    <Stack className="sales-online-shop-page console-table-page" gap={8}>
      <Card className="sales-ukraine-card" withBorder radius="md" padding={0}>
        <Stack className="sales-ukraine-content" gap={0}>
          <div className="sales-filter-bar">
            <div className="app-filter-fields sales-filter-row sales-online-filter-row">
              <ToolbarDateRangeFilter from={filterDraft.from} to={filterDraft.to} onChange={(range) => applyFilters({ ...filterDraft, ...range })} />
              <TextInput
                className="sales-filter-search"
                aria-label={t('Пошук')}
                leftSection={<Search size={16} />}
                placeholder={t('Товар або номер продажу')}
                value={filterDraft.value}
                onChange={(event) => applySearchValue(event.currentTarget.value)}
              />
              <Select
                allowDeselect={false}
                className="sales-filter-control"
                data={statusSelectData}
                label={t('Статус')}
                value={filterDraft.status}
                onChange={(value) =>
                  applyFilters({
                    ...filterDraft,
                    status: (value as SalesOnlineShopStatusFilter | null) || 'all',
                  })
                }
              />
              <Select
                allowDeselect={false}
                className="sales-filter-control"
                data={managerSelectData}
                label={t('Менеджер')}
                value={filterDraft.onlyMine ? 'Self' : 'All'}
                onChange={(value) =>
                  applyFilters({
                    ...filterDraft,
                    onlyMine: ((value as SalesOnlineShopUserFilter | null) || 'All') === 'Self',
                  })
                }
              />
              <div className="app-filter-actions sales-filter-actions">
                <Tooltip label={t('Скинути')}>
                  <ActionIcon
                    aria-label={t('Скинути')}
                    className="sales-filter-reset"
                    color="gray"
                    size={34}
                    variant="light"
                    onClick={resetFilters}
                  >
                    <RotateCcw size={17} />
                  </ActionIcon>
                </Tooltip>
                <Paginator
                  isLoading={isLoading}
                  page={page}
                  pageSize={pageSize}
                  totalPages={totalPages}
                  onPageChange={setPage}
                  onPageSizeChange={(nextPageSize) => {
                    setPage(1)
                    setPageSize(nextPageSize)
                  }}
                  onRefresh={() => reload()}
                />
              </div>
            </div>
          </div>

          {error && (
            <Alert className="sales-grid-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          )}

          <div
            aria-busy={isLoading || undefined}
            className={`sales-grid sales-online-grid${isLoading && sales.length > 0 ? ' is-reloading' : ''}`}
          >
            {isLoading && sales.length === 0 ? (
              <div className="sales-grid-skeleton" aria-label={t('Завантаження продажів')} aria-busy="true">
                {Array.from({ length: 10 }).map((_, rowIndex) => (
                  <div key={rowIndex} className="sales-grid-row sales-grid-skeleton-row">
                    <span className="sales-grid-skeleton-line is-main" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-number" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-icon" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-short" />
                    <span className="sales-grid-skeleton-line is-status" />
                  </div>
                ))}
              </div>
            ) : sales.length === 0 ? (
              <div className="sales-grid-state">{t('Продажів не знайдено')}</div>
            ) : (
              <>
                <div className="sales-grid-head">
                  <span>{t('Продаж / клієнт')}</span>
                  <span>{t('Сума')}</span>
                  <span>{t('Дод. сума')}</span>
                  <span>{t('ПДВ')}</span>
                  <span>{t('Поз.')}</span>
                  <span>{t('Знижка')}</span>
                  <span>{t('Перевізник')}</span>
                  <span>{t('Документи')}</span>
                  <span>{t('Статус')}</span>
                </div>
                <SalesOnlineShopGridRows
                  sales={sales}
                  expandedKeys={expandedKeys}
                  canEditSale={canEditSale}
                  canOpenDeliveryDetails={canOpenDeliveryDetails}
                  canOpenSale={canOpenSale}
                  canExportSaleDocuments={canExportSaleDocuments}
                  canPrintConsignmentNote={canPrintConsignmentNote}
                  canUnlock={canUnlock}
                  canViewAudit={canViewAudit}
                  canWillNotShip={canWillNotShip}
                  canExportBeforePacking={canExportBeforePacking}
                  onToggleExpand={handleRowToggleExpand}
                  onOpenSale={handleRowOpenSale}
                  onOpenEditor={handleRowOpenEditor}
                  onOpenDetails={handleRowOpenDeliveryDetails}
                  onOpenConsignment={handleRowOpenConsignment}
                  onOpenAudit={handleRowOpenAudit}
                  onUnlock={handleRowUnlock}
                  onWillNotShip={handleRowWillNotShip}
                  onOpenDiscount={handleRowOpenDiscount}
                  onOpenDocuments={handleRowOpenDocuments}
                  onOpenActions={handleRowOpenActions}
                  onOpenItemDiscount={handleRowItemDiscount}
                />
              </>
            )}
          </div>
        </Stack>
      </Card>

      {canExportSaleDocuments && (
        <SaleDocumentsMenu
          anchor={documentsMenuState?.anchor ?? null}
          opened={Boolean(documentsMenuState)}
          sale={documentsMenuState?.sale ?? null}
          onMenuClose={() => setDocumentsMenuState(null)}
        />
      )}

      {actionsMenuState && (
        <SalesOnlineShopRowActionsMenu
          anchor={actionsMenuState.anchor}
          sale={actionsMenuState.sale}
          canEditSale={canEditSale}
          canOpenDeliveryDetails={canOpenDeliveryDetails}
          canPrintConsignmentNote={canPrintConsignmentNote}
          canUnlock={canUnlock}
          canViewAudit={canViewAudit}
          canWillNotShip={canWillNotShip}
          canExportBeforePacking={canExportBeforePacking}
          onClose={() => setActionsMenuState(null)}
          onOpenEditor={handleRowOpenEditor}
          onOpenDetails={handleRowOpenDeliveryDetails}
          onOpenConsignment={handleRowOpenConsignment}
          onWillNotShip={handleRowWillNotShip}
          onUnlock={handleRowUnlock}
          onOpenAudit={handleRowOpenAudit}
        />
      )}

      {canOpenSale && selectedSale ? (
        <AppDrawer
          opened
          position="right"
          size="full"
          title={t('Деталі продажу')}
          onClose={() => {
            sheetRequestRef.current += 1
            setSelectedSale(null)
          }}
        >
          <Suspense fallback={null}>
            <LazyOnlineShopSaleDetail sale={selectedSale} />
          </Suspense>
        </AppDrawer>
      ) : null}

      {canEditSale && discountSale ? (
        <Suspense fallback={null}>
          <LazySaleDiscountModal
            loadSale={getSalesUkraineEditDetails}
            orderItem={discountOrderItem}
            sale={asUkraineSale(discountSale)}
            onClose={() => {
              discountRequestRef.current += 1
              setDiscountOrderItem(null)
              setDiscountSale(null)
            }}
            onSaved={() => {
              discountRequestRef.current += 1
              setDiscountOrderItem(null)
              setDiscountSale(null)
              reload()
            }}
          />
        </Suspense>
      ) : null}

      {canOpenDeliveryDetails && detailsSale ? (
        <Suspense fallback={null}>
          <LazySaleDetailsDrawer
            canEdit={canEditSale}
            loadSale={getSalesUkraineDeliveryDetails}
            sale={asUkraineSale(detailsSale)}
            onClose={() => {
              deliveryRequestRef.current += 1
              setDetailsSale(null)
            }}
            onSaved={() => {
              deliveryRequestRef.current += 1
              setDetailsSale(null)
              reload()
            }}
          />
        </Suspense>
      ) : null}

      {canPrintConsignmentNote && consignmentSale ? (
        <Suspense fallback={null}>
          <LazyConsignmentNoteSettingsDrawer
            api={SALES_ONLINE_SHOP_CONSIGNMENT_NOTE_API}
            opened
            sale={asUkraineSale(consignmentSale)}
            onClose={() => setConsignmentSale(null)}
          />
        </Suspense>
      ) : null}

      {canEditSale && editorSale ? (
        <Suspense fallback={null}>
          <LazySaleEditorDrawer
            loadSale={getSalesUkraineEditDetails}
            sale={asUkraineSale(editorSale)}
            onClose={() => setEditorSale(null)}
            onSaved={() => reload()}
          />
        </Suspense>
      ) : null}

      {canViewAudit && auditSale ? (
        <AppDrawer
          opened
          position="right"
          size="min(720px, 100vw)"
          title={t('Історія редагувань')}
          onClose={closeAudit}
        >
          <Suspense fallback={null}>
            <LazySaleAuditDetail
              documentApi={SALES_ONLINE_SHOP_AUDIT_DOCUMENT_API}
              error={auditError}
              isLoading={auditLoading}
              showConfirm={canEditSale}
              statistic={auditStatistic}
              onConfirmed={() => {
                closeAudit()
                reload()
              }}
            />
          </Suspense>
        </AppDrawer>
      ) : null}

      {confirmState ? (
        <AppModal
          centered
          opened
          size="sm"
          title={confirmState.title}
          onClose={() => (isConfirming ? undefined : setConfirmState(null))}
        >
          <Stack className="app-compact-form" gap="md">
            <Text>{confirmState.message}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isConfirming} variant="default" onClick={() => setConfirmState(null)}>
                {t('Скасувати')}
              </Button>
              <Button color={confirmState.color || 'orange'} loading={isConfirming} onClick={runConfirm}>
                {confirmState.confirmLabel}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </Stack>
  )
}

const SalesOnlineShopGridRows = memo(function SalesOnlineShopGridRows({
  sales,
  expandedKeys,
  canEditSale,
  canOpenDeliveryDetails,
  canOpenSale,
  canExportSaleDocuments,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
  canExportBeforePacking,
  onToggleExpand,
  onOpenSale,
  onOpenEditor,
  onOpenDetails,
  onOpenConsignment,
  onOpenAudit,
  onUnlock,
  onWillNotShip,
  onOpenDiscount,
  onOpenDocuments,
  onOpenActions,
  onOpenItemDiscount,
}: {
  sales: SalesOnlineShopSale[]
  expandedKeys: Set<string>
  canEditSale: boolean
  canOpenDeliveryDetails: boolean
  canOpenSale: boolean
  canExportSaleDocuments: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  onToggleExpand: (key: string, sale: SalesOnlineShopSale) => void
  onOpenSale: (sale: SalesOnlineShopSale) => void
  onOpenEditor: (sale: SalesOnlineShopSale) => void
  onOpenDetails: (sale: SalesOnlineShopSale) => void
  onOpenConsignment: (sale: SalesOnlineShopSale) => void
  onOpenAudit: (sale: SalesOnlineShopSale) => void
  onUnlock: (sale: SalesOnlineShopSale) => void
  onWillNotShip: (sale: SalesOnlineShopSale) => void
  onOpenDiscount: (sale: SalesOnlineShopSale) => void
  onOpenDocuments: (sale: SalesOnlineShopSale, target: HTMLElement) => void
  onOpenActions: (sale: SalesOnlineShopSale, target: HTMLElement) => void
  onOpenItemDiscount: (sale: SalesUkraineSale, orderItem: SalesUkraineOrderItem) => void
}) {
  return sales.map((sale, index) => {
    const key = String(sale.NetUid || sale.Id || index)
    const canExpand = canOpenSale && getOrderItemCount(sale) > 0
    const isExpanded = expandedKeys.has(key)

    return (
      <Fragment key={key}>
        <SalesOnlineShopGridRow
          sale={sale}
          saleKey={key}
          canEditSale={canEditSale}
          canOpenDeliveryDetails={canOpenDeliveryDetails}
          canOpenSale={canOpenSale}
          canExportSaleDocuments={canExportSaleDocuments}
          canPrintConsignmentNote={canPrintConsignmentNote}
          canUnlock={canUnlock}
          canViewAudit={canViewAudit}
          canWillNotShip={canWillNotShip}
          canExportBeforePacking={canExportBeforePacking}
          canExpand={canExpand}
          isExpanded={isExpanded}
          onToggleExpand={onToggleExpand}
          onOpenSale={onOpenSale}
          onOpenEditor={onOpenEditor}
          onOpenDetails={onOpenDetails}
          onOpenConsignment={onOpenConsignment}
          onOpenAudit={onOpenAudit}
          onUnlock={onUnlock}
          onWillNotShip={onWillNotShip}
          onOpenDiscount={onOpenDiscount}
          onOpenDocuments={onOpenDocuments}
          onOpenActions={onOpenActions}
        />
        {isExpanded && (
          <div className="sales-grid-expand">
            <Suspense fallback={null}>
              <LazySaleExpandContent
                canEditDiscount={canEditSale}
                sale={asUkraineSale(sale)}
                onOpenItemDiscount={onOpenItemDiscount}
              />
            </Suspense>
          </div>
        )}
      </Fragment>
    )
  })
})

type SalesOnlineShopGridRowProps = {
  sale: SalesOnlineShopSale
  saleKey: string
  canEditSale: boolean
  canOpenDeliveryDetails: boolean
  canOpenSale: boolean
  canExportSaleDocuments: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  canExpand: boolean
  isExpanded: boolean
  onToggleExpand: (key: string, sale: SalesOnlineShopSale) => void
  onOpenSale: (sale: SalesOnlineShopSale) => void
  onOpenEditor: (sale: SalesOnlineShopSale) => void
  onOpenDetails: (sale: SalesOnlineShopSale) => void
  onOpenConsignment: (sale: SalesOnlineShopSale) => void
  onOpenAudit: (sale: SalesOnlineShopSale) => void
  onUnlock: (sale: SalesOnlineShopSale) => void
  onWillNotShip: (sale: SalesOnlineShopSale) => void
  onOpenDiscount: (sale: SalesOnlineShopSale) => void
  onOpenDocuments?: (sale: SalesOnlineShopSale, target: HTMLElement) => void
  onOpenActions?: (sale: SalesOnlineShopSale, target: HTMLElement) => void
}

function getRowActionFlags(
  sale: SalesOnlineShopSale,
  permissions: {
    canEditSale: boolean
    canExportBeforePacking: boolean
    canExportSaleDocuments: boolean
    canOpenDeliveryDetails: boolean
    canPrintConsignmentNote: boolean
    canUnlock: boolean
    canViewAudit: boolean
    canWillNotShip: boolean
  },
) {
  const lifecycleStatusKey = getSaleStatusKey(sale)
  const packingAcceptanceLifecycleEligible = isPackingAcceptanceSaleLifecycle(
    sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name,
  )
  const isPackaging = lifecycleStatusKey === 'Packaging' || lifecycleStatusKey === 'Packaged'
  const isBlockedFromPacking = !sale.IsImported && !sale.IsAcceptedToPacking
  const packingDocumentsRestricted =
    isBlockedFromPacking
    && !permissions.canExportBeforePacking
  const showDocuments = permissions.canExportSaleDocuments && (lifecycleStatusKey === 'New' || !packingDocumentsRestricted)
  const showTtn = permissions.canPrintConsignmentNote && Boolean(sale.TransporterId) && isPackaging && !packingDocumentsRestricted
  const showWillNotShip = packingAcceptanceLifecycleEligible && permissions.canWillNotShip && isBlockedFromPacking
  const showUnlock = permissions.canUnlock && Boolean(sale.IsLocked)
  const showEdit = permissions.canEditSale && (sale.InputSaleMerges?.length ?? 0) === 0
  const showBang = packingAcceptanceLifecycleEligible && isBlockedFromPacking
  const bangClickable = Boolean(sale.ChangedToInvoice) && permissions.canWillNotShip
  const showActions = showEdit
    || permissions.canOpenDeliveryDetails
    || showTtn
    || showWillNotShip
    || showUnlock
    || permissions.canViewAudit

  return {
    bangClickable,
    showActions,
    showBang,
    showDocuments,
    showEdit,
    showTtn,
    showUnlock,
    showWillNotShip,
  }
}

export const SalesOnlineShopGridRow = memo(function SalesOnlineShopGridRow({
  sale,
  saleKey,
  canEditSale,
  canOpenDeliveryDetails,
  canOpenSale,
  canExportSaleDocuments,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
  canExportBeforePacking,
  canExpand,
  isExpanded,
  onToggleExpand,
  onOpenSale,
  onOpenEditor,
  onOpenDetails,
  onOpenConsignment,
  onOpenAudit,
  onUnlock,
  onWillNotShip,
  onOpenDiscount,
  onOpenDocuments,
  onOpenActions,
}: SalesOnlineShopGridRowProps) {
  const { t } = useI18n()
  const date = getSaleDate(sale)
  const clientName = getSaleClientDisplayName(sale)
  const retailClient = getRetailClientDetails(sale)
  const manager = getSaleUserName(sale)
  const contract = saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name)
  const transporter = getSaleTransporterName(sale)
  const localAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const vat = sale.IsVatSale ? getNumber(sale.Order?.TotalVat) : null
  const positions = getOrderItemCount(sale)
  const paymentColor = getPaymentStatusColor(sale)
  const {
    bangClickable,
    showActions,
    showBang,
    showDocuments,
    showEdit,
    showTtn,
    showUnlock,
    showWillNotShip,
  } = getRowActionFlags(sale, {
    canEditSale,
    canExportBeforePacking,
    canExportSaleDocuments,
    canOpenDeliveryDetails,
    canPrintConsignmentNote,
    canUnlock,
    canViewAudit,
    canWillNotShip,
  })
  const discountEditable = canEditSale && isNewOrPackagingStatus(sale) && positions > 0
  const openSale = () => onOpenSale(sale)

  return (
    <div
      className={`sales-grid-row${isExpanded ? ' is-expanded' : ''}`}
      role={canOpenSale ? 'button' : undefined}
      tabIndex={canOpenSale ? 0 : undefined}
      aria-label={canOpenSale ? t('Відкрити продаж') : undefined}
      onClick={(event) => {
        const target = event.target as HTMLElement

        if (!event.currentTarget.contains(target)) {
          return
        }

        if (canOpenSale && !target.closest('[data-row-stop]')) {
          openSale()
        }
      }}
      onKeyDown={(event) => {
        if (canOpenSale && (event.key === 'Enter' || event.key === ' ') && event.target === event.currentTarget) {
          event.preventDefault()
          openSale()
        }
      }}
    >
      <div className="sg-client">
        <div className="sg-client-actions" data-row-stop="true">
          {showEdit && (
            <TableRowAction action="edit" label={t('Відкрити продаж')} onClick={() => onOpenEditor(sale)} />
          )}
          {showBang ? (
            bangClickable ? (
              <TableRowAction
                action="will-not-ship"
                label={t('Розблокувати для відвантаження')}
                onClick={() => onWillNotShip(sale)}
              />
            ) : (
              <Tooltip label={t('Розблокувати для відвантаження')}>
                <span className="sg-bang" style={{ opacity: sale.ChangedToInvoice ? 1 : 0.4 }}>
                  !
                </span>
              </Tooltip>
            )
          ) : (
            <span className="sg-bang sg-bang-placeholder" aria-hidden="true" />
          )}
          {canExpand && (
            <TableRowAction
              action={isExpanded ? 'collapse' : 'expand'}
              label={isExpanded ? t('Згорнути') : t('Розгорнути')}
              onClick={() => onToggleExpand(saleKey, sale)}
            />
          )}
        </div>

        <div className="sg-client-body">
          <div className="sg-client-name">
            {sale.MisplacedSaleId && (
              <Tooltip label={t('Часткова продажа')}>
                <Box c="red" style={{ display: 'inline-flex' }}>
                  <Info size={14} />
                </Box>
              </Tooltip>
            )}
            <Tooltip label={clientName} disabled={!clientName} multiline maw={360}>
              <span className="sg-client-name-text">{displayValue(clientName)}</span>
            </Tooltip>
            {sale.IsVatSale && (
              <Badge color="blue" size="xs" variant="light">
                {t('ПДВ')}
              </Badge>
            )}
            {sale.IsDevelopment && (
              <Badge color="orange" size="xs" variant="light">
                {t('Протокол')}
              </Badge>
            )}
          </div>

          <div className="sg-meta">
            <RowSaleSourceIcon sale={sale} />
            <span className="app-table-chip sg-meta-sale-number is-document">{displayValue(sale.SaleNumber?.Value)}</span>
            {date && (
              <>
                <span className="sg-meta-sep">·</span>
                <span>
                  {formatDate(date)} {formatTime(date)}
                </span>
              </>
            )}
            {manager && (
              <>
                <span className="sg-meta-sep">·</span>
                <span>{manager}</span>
              </>
            )}
            {(retailClient.phone || retailClient.name) && (
              <>
                <span className="sg-meta-sep">·</span>
                <span className="sg-meta-retail-client">
                  {retailClient.phone && (
                    <span className="sg-meta-retail-chip is-phone" title={retailClient.phone}>
                      {retailClient.phone}
                    </span>
                  )}
                  {retailClient.name && (
                    <span className="sg-meta-retail-chip is-name" title={retailClient.name}>
                      {retailClient.name}
                    </span>
                  )}
                </span>
              </>
            )}
            {contract && (
              <>
                <span className="sg-meta-sep">:</span>
                <span className="sg-meta-contract" title={saleAgreementTitle(sale.ClientAgreement?.Agreement?.Name)}>{contract}</span>
              </>
            )}
            {Array.isArray(sale.HistoryInvoiceEdit) && sale.HistoryInvoiceEdit.length > 0 && (
              <Tooltip label={t('Рахунок редаговано')}>
                <Pencil size={12} style={{ color: 'var(--mantine-color-orange-6)' }} />
              </Tooltip>
            )}
            {sale.IsPrinted && (
              <Tooltip label={t('Документи надруковано')}>
                <Printer size={12} style={{ color: 'var(--mantine-color-gray-5)' }} />
              </Tooltip>
            )}
          </div>
        </div>
      </div>

      <div className={`sg-amt${isUnpaidSale(sale) ? ' is-unpaid' : ''}`}>
        <span className="sg-amt-val">{formatAmount(localAmount)}</span>
        <span className="sg-amt-unit">{displayValue(getSaleCurrencyCode(sale))}</span>
      </div>
      <div className="sg-amt">
        <span className="sg-amt-val">{formatAmount(getSecondaryAmount(sale))}</span>
        <span className="sg-amt-unit">{getSecondaryAmountCode(sale)}</span>
      </div>
      <div className="sg-amt">
        <span className="sg-amt-val">{sale.IsVatSale ? formatAmount(vat) : '—'}</span>
        {sale.IsVatSale && <span className="sg-amt-unit">{t('ПДВ')}</span>}
      </div>

      <div className="sg-positions">
        {positions} {t('поз.')}
      </div>

      <div className="sg-slot" data-row-stop="true">
        {discountEditable ? (
          <TableRowAction
            action="discount"
            label={t('Знижка')}
            onClick={() => onOpenDiscount(sale)}
          />
        ) : sale.IsLocked ? (
          <Tooltip label={t('Заблоковано')}>
            <Lock size={14} style={{ color: 'var(--mantine-color-gray-5)' }} />
          </Tooltip>
        ) : null}
      </div>

      <div className="sg-transporter-cell" data-row-stop="true">
        {canOpenDeliveryDetails ? (
          <TableRowAction
            action="delivery"
            label={transporter || t('Перевізник')}
            onClick={() => onOpenDetails(sale)}
          />
        ) : (
          <span>{transporter}</span>
        )}
      </div>

      <div className="sg-doc-actions" data-row-stop="true">
        {canOpenSale && <TableRowAction action="details" label={t('Деталі')} onClick={() => onOpenSale(sale)} />}
        {showDocuments && (
          onOpenDocuments ? (
            <TableRowAction
              action="document"
              aria-haspopup="menu"
              label={t('Документи')}
              onClick={(event) => onOpenDocuments(sale, event.currentTarget)}
            />
          ) : (
            <SaleDocumentsMenu sale={asUkraineSale(sale)} />
          )
        )}
        {showActions && (
          onOpenActions ? (
            <TableRowAction
              action="more"
              aria-haspopup="menu"
              label={t('Дії')}
              onClick={(event) => onOpenActions(sale, event.currentTarget)}
            />
          ) : (
            <Menu position="bottom-end" shadow="md" withinPortal>
              <Menu.Target>
                <TableRowAction action="more" label={t('Дії')} />
              </Menu.Target>
              <Menu.Dropdown>
                <SalesOnlineShopActionMenuItems
                  sale={sale}
                  canOpenDeliveryDetails={canOpenDeliveryDetails}
                  canViewAudit={canViewAudit}
                  showEdit={showEdit}
                  showTtn={showTtn}
                  showWillNotShip={showWillNotShip}
                  showUnlock={showUnlock}
                  onOpenEditor={onOpenEditor}
                  onOpenDetails={onOpenDetails}
                  onOpenConsignment={onOpenConsignment}
                  onWillNotShip={onWillNotShip}
                  onUnlock={onUnlock}
                  onOpenAudit={onOpenAudit}
                />
              </Menu.Dropdown>
            </Menu>
          )
        )}
      </div>

      <div className="sg-status">
        <Badge className={`app-role-pill ${getSaleStatusPillClass(sale)}`} size="sm" variant="light">
          {getSaleStatusLabel(sale)}
        </Badge>
        <span
          className="sg-status-pay"
          style={{ color: paymentColor ? `var(--mantine-color-${paymentColor}-6)` : undefined }}
        >
          {displayValue(`${getPaymentStatusLabel(sale)}${getRetailPaymentSuffix(sale)}`)}
        </span>
      </div>
    </div>
  )
})

function SalesOnlineShopActionMenuItems({
  sale,
  canOpenDeliveryDetails,
  canViewAudit,
  showEdit,
  showTtn,
  showWillNotShip,
  showUnlock,
  onOpenEditor,
  onOpenDetails,
  onOpenConsignment,
  onWillNotShip,
  onUnlock,
  onOpenAudit,
}: {
  sale: SalesOnlineShopSale
  canOpenDeliveryDetails: boolean
  canViewAudit: boolean
  showEdit: boolean
  showTtn: boolean
  showWillNotShip: boolean
  showUnlock: boolean
  onOpenEditor: (sale: SalesOnlineShopSale) => void
  onOpenDetails: (sale: SalesOnlineShopSale) => void
  onOpenConsignment: (sale: SalesOnlineShopSale) => void
  onWillNotShip: (sale: SalesOnlineShopSale) => void
  onUnlock: (sale: SalesOnlineShopSale) => void
  onOpenAudit: (sale: SalesOnlineShopSale) => void
}) {
  const { t } = useI18n()

  return (
    <>
      {showEdit && (
        <Menu.Item leftSection={<Pencil size={16} />} onClick={() => onOpenEditor(sale)}>
          {t('Відкрити продаж')}
        </Menu.Item>
      )}
      {canOpenDeliveryDetails && (
        <Menu.Item leftSection={<Truck size={16} />} onClick={() => onOpenDetails(sale)}>
          {t('Дані доставки')}
        </Menu.Item>
      )}
      {showTtn && (
        <Menu.Item leftSection={<Receipt size={16} />} onClick={() => onOpenConsignment(sale)}>
          {t('Друк ТТН')}
        </Menu.Item>
      )}
      {showWillNotShip && (
        <Menu.Item
          color="orange"
          disabled={!sale.ChangedToInvoice}
          leftSection={<TriangleAlert size={16} />}
          onClick={() => onWillNotShip(sale)}
        >
          {t('Розблокувати для відвантаження')}
        </Menu.Item>
      )}
      {showUnlock && (
        <Menu.Item color="red" leftSection={<LockOpen size={16} />} onClick={() => onUnlock(sale)}>
          {t('Розблокувати')}
        </Menu.Item>
      )}
      {canViewAudit && (
        <Menu.Item leftSection={<History size={16} />} onClick={() => onOpenAudit(sale)}>
          {t('Історія редагувань')}
        </Menu.Item>
      )}
    </>
  )
}

function SalesOnlineShopRowActionsMenu({
  anchor,
  sale,
  canEditSale,
  canOpenDeliveryDetails,
  canPrintConsignmentNote,
  canUnlock,
  canViewAudit,
  canWillNotShip,
  canExportBeforePacking,
  onClose,
  onOpenEditor,
  onOpenDetails,
  onOpenConsignment,
  onWillNotShip,
  onUnlock,
  onOpenAudit,
}: {
  anchor: SaleDocumentsMenuAnchor
  sale: SalesOnlineShopSale
  canEditSale: boolean
  canOpenDeliveryDetails: boolean
  canPrintConsignmentNote: boolean
  canUnlock: boolean
  canViewAudit: boolean
  canWillNotShip: boolean
  canExportBeforePacking: boolean
  onClose: () => void
  onOpenEditor: (sale: SalesOnlineShopSale) => void
  onOpenDetails: (sale: SalesOnlineShopSale) => void
  onOpenConsignment: (sale: SalesOnlineShopSale) => void
  onWillNotShip: (sale: SalesOnlineShopSale) => void
  onUnlock: (sale: SalesOnlineShopSale) => void
  onOpenAudit: (sale: SalesOnlineShopSale) => void
}) {
  const { showEdit, showTtn, showUnlock, showWillNotShip } = getRowActionFlags(sale, {
    canEditSale,
    canExportBeforePacking,
    canExportSaleDocuments: false,
    canOpenDeliveryDetails,
    canPrintConsignmentNote,
    canUnlock,
    canViewAudit,
    canWillNotShip,
  })

  return (
    <Menu
      opened
      position="bottom-end"
      shadow="md"
      withinPortal
      onChange={(nextOpened) => {
        if (!nextOpened) {
          onClose()
        }
      }}
    >
      <Menu.Target>
        <span
          aria-hidden="true"
          style={{
            height: 1,
            left: anchor.left,
            pointerEvents: 'none',
            position: 'fixed',
            top: anchor.top,
            width: 1,
          }}
        />
      </Menu.Target>
      <Menu.Dropdown>
        <SalesOnlineShopActionMenuItems
          sale={sale}
          canOpenDeliveryDetails={canOpenDeliveryDetails}
          canViewAudit={canViewAudit}
          showEdit={showEdit}
          showTtn={showTtn}
          showWillNotShip={showWillNotShip}
          showUnlock={showUnlock}
          onOpenEditor={(targetSale) => {
            onClose()
            onOpenEditor(targetSale)
          }}
          onOpenDetails={(targetSale) => {
            onClose()
            onOpenDetails(targetSale)
          }}
          onOpenConsignment={(targetSale) => {
            onClose()
            onOpenConsignment(targetSale)
          }}
          onWillNotShip={(targetSale) => {
            onClose()
            onWillNotShip(targetSale)
          }}
          onUnlock={(targetSale) => {
            onClose()
            onUnlock(targetSale)
          }}
          onOpenAudit={(targetSale) => {
            onClose()
            onOpenAudit(targetSale)
          }}
        />
      </Menu.Dropdown>
    </Menu>
  )
}

function RowSaleSourceIcon({ sale }: { sale: SalesOnlineShopSale }) {
  const { t } = useI18n()
  const source = sale.Order?.OrderSource
  const lifecycleStatusKey = getSaleStatusKey(sale)
  const isInvoiceStage = lifecycleStatusKey === 'Packaging' || lifecycleStatusKey === 'Packaged'

  const indicator =
    source === 0
      ? { icon: <Globe size={14} />, label: t('Інтернет-магазин') }
      : source === 2
        ? { icon: <Tag size={14} />, label: t('Пропозиція') }
        : isInvoiceStage
          ? { icon: <ReceiptText size={14} />, label: t('Накладна') }
          : { icon: <Receipt size={14} />, label: t('Рахунок') }

  return (
    <span className="sg-source-icon" title={indicator.label} style={{ color: 'var(--mantine-color-gray-6)', display: 'inline-flex' }}>
      {indicator.icon}
    </span>
  )
}
