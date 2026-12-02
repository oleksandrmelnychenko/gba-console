import { Alert, Box, Group, Stack } from '@mantine/core'
import { CircleAlert, ClipboardCheck, ClipboardList, FilePenLine, Files, FileText, Truck, type LucideIcon } from 'lucide-react'
import { TableChip } from '../../../shared/ui/TableChip'
import { lazy, Suspense, useCallback, useEffect, useMemo, type ReactNode } from 'react'
import { useAuth } from '../../auth/useAuth'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useUrlTabState } from '../../../shared/routing/useUrlTabState'
import { usePageBreadcrumb } from '../../../shared/ui/page-header-actions/pageHeaderActionsContext'
import { getTotalActForEditing } from '../api/shellApi'
import { SalesTab } from '../components/SalesTab'
import './warehouse-ukraine-page.css'
import '../../../shared/ui/console-table-page.css'

const DocumentVerificationTab = lazy(() =>
  import('../components/DocumentVerificationTab').then((module) => ({ default: module.DocumentVerificationTab })),
)
const EditingTab = lazy(() =>
  import('../components/EditingTab').then((module) => ({ default: module.EditingTab })),
)
const InvoiceRegisterTab = lazy(() =>
  import('../components/InvoiceRegisterTab').then((module) => ({ default: module.InvoiceRegisterTab })),
)
const OrdersTab = lazy(() =>
  import('../components/OrdersTab').then((module) => ({ default: module.OrdersTab })),
)
const ShipmentsTab = lazy(() =>
  import('../components/ShipmentsTab').then((module) => ({ default: module.ShipmentsTab })),
)

const PKEY_INVOICES = PermissionKeys.Warehouses.Ukraine.Invoices.Open
const PKEY_SHIPMENTS = PermissionKeys.Warehouses.Ukraine.Shipments.Open
const PKEY_UKRAINE_ORDER = PermissionKeys.Warehouses.Ukraine.Orders.Open
const PKEY_EDITING = PermissionKeys.Warehouses.Ukraine.Editing.Open
const PKEY_INVOICE_REGISTER = PermissionKeys.Warehouses.Ukraine.InvoiceRegister.Open
const PKEY_VERIFICATION = PermissionKeys.Warehouses.Ukraine.Verification.Open

const TAB_SALES = 'sales'
const TAB_SHIPMENTS = 'shipments'
const TAB_ORDERS = 'orders'
const TAB_EDITING = 'editing'
const TAB_INVOICE_REGISTER = 'invoice-register'
const TAB_VERIFICATION = 'verification'

const TAB_ICONS: Record<string, LucideIcon> = {
  sales: FileText, shipments: Truck, orders: ClipboardList, editing: FilePenLine,
  'invoice-register': Files, verification: ClipboardCheck,
}
const CLEAR_SUBTAB_PARAMS = ['subtab'] as const

type WarehouseUkraineTab = {
  value: string
  label: string
  permissionKey: string
  showBadge?: boolean
}

export function WarehouseUkrainePage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.Warehouses.Ukraine.Page.View} fallback={<WarehouseUkrainePermissionDenied />}>
      <WarehouseUkrainePageContent />
    </PermissionGate>
  )
}

function WarehouseUkrainePermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати склад Україна.')}
    </Alert>
  )
}

function WarehouseUkrainePageContent() {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [editingTotal, setEditingTotal] = useValueState(0)

  const reloadEditingTotal = useCallback(async () => {
    try {
      setEditingTotal(await getTotalActForEditing())
    } catch {
      setEditingTotal(0)
    }
  }, [setEditingTotal])

  useEffect(() => {
    if (hasPermission(PKEY_EDITING)) {
      void reloadEditingTotal()
    }
  }, [hasPermission, reloadEditingTotal])

  const tabs = useMemo<WarehouseUkraineTab[]>(
    () => [
      {
        value: TAB_SALES,
        label: t('Накладні'),
        permissionKey: PKEY_INVOICES,
      },
      {
        value: TAB_SHIPMENTS,
        label: t('Відвантаження'),
        permissionKey: PKEY_SHIPMENTS,
      },
      {
        value: TAB_ORDERS,
        label: t('Замовлення на Україну'),
        permissionKey: PKEY_UKRAINE_ORDER,
      },
      {
        value: TAB_EDITING,
        label: t('Протокол актів редагування накладних'),
        permissionKey: PKEY_EDITING,
        showBadge: true,
      },
      {
        value: TAB_INVOICE_REGISTER,
        label: t('Реєстр накладних'),
        permissionKey: PKEY_INVOICE_REGISTER,
      },
      {
        value: TAB_VERIFICATION,
        label: t('Звірка'),
        permissionKey: PKEY_VERIFICATION,
      },
    ],
    [t],
  )

  const visibleTabs = useMemo(() => {
    return tabs.filter((tab) => hasPermission(tab.permissionKey))
  }, [hasPermission, tabs])

  const visibleTabValues = useMemo(() => visibleTabs.map((tab) => tab.value), [visibleTabs])
  const defaultTab = visibleTabs[0]?.value ?? ''
  const [activeTab, setActiveTab] = useUrlTabState({
    clearParams: CLEAR_SUBTAB_PARAMS,
    validValues: visibleTabValues,
    defaultValue: defaultTab,
  })
  const [shipmentCreateRequest, setShipmentCreateRequest] = useValueState(0)
  const activeTabItem = visibleTabs.find((tab) => tab.value === activeTab) ?? visibleTabs[0]
  const resolvedActiveValue = activeTabItem?.value ?? ''

  // Keep-alive: a tab is mounted on its first activation and then kept mounted (hidden with CSS) so
  // its filter/grid state survives tab switches — legacy persisted this in redux. Only visited tabs
  // mount, so entering the screen still loads just the default tab (no all-tabs load on open).
  const [mountedTabs, setMountedTabs] = useValueState<Set<string>>(() => new Set(resolvedActiveValue ? [resolvedActiveValue] : []))

  useEffect(() => {
    if (resolvedActiveValue && !mountedTabs.has(resolvedActiveValue)) {
      setMountedTabs((current) => new Set(current).add(resolvedActiveValue))
    }
  }, [resolvedActiveValue, mountedTabs, setMountedTabs])

  usePageBreadcrumb(activeTabItem?.label ?? null)

  const openShipmentCreation = useCallback(() => {
    if (!hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.Create)) {
      return
    }

    setShipmentCreateRequest((current) => current + 1)
    setActiveTab(TAB_SHIPMENTS)
  }, [hasPermission, setActiveTab, setShipmentCreateRequest])

  const renderTab = (tabValue: string): ReactNode => {
    switch (tabValue) {
      case TAB_SALES:
        return (
          <SalesTab
            canCreateShipment={hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.Create)}
            canPrintInvoice={hasPermission(PermissionKeys.Warehouses.Ukraine.Invoice.Print)}
            canPrintEditAct={hasPermission(PermissionKeys.Warehouses.Ukraine.Invoice.PrintEditAct)}
            canUpdatePrintStatus={hasPermission(PermissionKeys.SalesUkraine.Sale.Edit)}
            onCreateShipment={openShipmentCreation}
          />
        )
      case TAB_SHIPMENTS:
        return (
          <Suspense fallback={null}>
            <ShipmentsTab
              key={shipmentCreateRequest}
              createRequest={shipmentCreateRequest}
              permissions={{
                canCarryOut: hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.CarryOut),
                canCreate: hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.Create),
                canEdit: hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.Edit),
                canPrintInvoice: hasPermission(PermissionKeys.Warehouses.Ukraine.Invoice.Print),
                canPrintShipment: hasPermission(PermissionKeys.Warehouses.Ukraine.Shipment.Print),
              }}
            />
          </Suspense>
        )
      case TAB_ORDERS:
        return (
          <Suspense fallback={null}>
            <OrdersTab canOpenPlacement={hasPermission(PermissionKeys.OrdersUkraine.Order.OpenPlacement)} />
          </Suspense>
        )
      case TAB_EDITING:
        return (
          <Suspense fallback={null}>
            <EditingTab canProcess={hasPermission(PermissionKeys.Warehouses.Ukraine.Editing.Process)} onCountChanged={reloadEditingTotal} />
          </Suspense>
        )
      case TAB_INVOICE_REGISTER:
        return (
          <Suspense fallback={null}>
            <InvoiceRegisterTab canExport={hasPermission(PermissionKeys.Warehouses.Ukraine.InvoiceRegister.Export)} />
          </Suspense>
        )
      case TAB_VERIFICATION:
        return (
          <Suspense fallback={null}>
            <DocumentVerificationTab canExport={hasPermission(PermissionKeys.Warehouses.Ukraine.Verification.Export)} />
          </Suspense>
        )
      default:
        return null
    }
  }

  return (
    <Stack className="warehouse-ukraine-page console-table-page" gap={8}>
      <div className="warehouse-ukraine-shell console-table-shell">
        <div className="warehouse-ukraine-tabs pill-tabs app-screen-tabs">
          {visibleTabs.map((tab) => {
            const isActive = tab.value === activeTabItem?.value
            const Icon = TAB_ICONS[tab.value]

            return (
              <button
                key={tab.value}
                type="button"
                className={`pill-tab app-screen-tab${isActive ? ' is-active' : ''}`}
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab.value)}
              >
                <Group gap={8} wrap="nowrap" align="center">
                  <Icon size={16} strokeWidth={1.8} aria-hidden="true" />
                  {tab.label}
                  {tab.showBadge && editingTotal > 0 && (
                    <TableChip value={editingTotal} />
                  )}
                </Group>
              </button>
            )
          })}
        </div>

        {visibleTabs.map((tab) =>
          mountedTabs.has(tab.value) ? (
            <Box
              key={tab.value}
              className="warehouse-ukraine-tab-panel"
              style={tab.value === resolvedActiveValue ? undefined : { display: 'none' }}
            >
              {renderTab(tab.value)}
            </Box>
          ) : null,
        )}
      </div>
    </Stack>
  )
}
