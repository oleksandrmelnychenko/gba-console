import { BarChart3, Factory, ShoppingCart } from 'lucide-react'
import { Stack } from '@mantine/core'
import { lazy, Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { usePermissions } from '../../auth/usePermissions'
import { ProcurementConstructor } from './ProcurementConstructor'
import '../pages/basketSupplyUkraineOrder.css'

const LazyBuyerCockpitTab = lazy(() =>
  import('./BuyerCockpitTab').then((module) => ({ default: module.BuyerCockpitTab })),
)
const LazyProcureDashboardTab = lazy(() =>
  import('./ProcureDashboardTab').then((module) => ({ default: module.ProcureDashboardTab })),
)

export function BuyerWorkspace() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canViewAnalytics = can(PermissionKeys.SystemPages.SupplyDashboard.View)
  const [params] = useSearchParams()
  const [view, setView] = useState(params.has('producerId') ? 'producer' : 'plan')
  const [visited, setVisited] = useState(() => new Set([view]))

  const tabs = useMemo(
    () => [
      { value: 'plan', label: 'Конструктор закупівель', icon: ShoppingCart },
      { value: 'producer', label: 'Умови виробника', icon: Factory },
      ...(canViewAnalytics
        ? [{ value: 'analytics', label: 'Аналітика закупівель', icon: BarChart3 }]
        : []),
    ],
    [canViewAnalytics],
  )

  return (
    <Stack className="buyer-workspace" gap={8}>
      <div className="app-screen-tabs buyer-workspace__tabs" role="tablist" aria-label={t('Розділи закупівель')}>
        {tabs.map((tab) => (
          <button
            aria-selected={view === tab.value}
            className={'app-screen-tab' + (view === tab.value ? ' is-active' : '')}
            key={tab.value}
            onClick={() => {
              setView(tab.value)
              setVisited((previous) => new Set([...previous, tab.value]))
            }}
            role="tab"
            type="button"
          >
            <tab.icon size={16} aria-hidden="true" />{t(tab.label)}
          </button>
        ))}
      </div>
      <div className="buyer-workspace__panel" hidden={view !== 'plan'}>{visited.has('plan') && <ProcurementConstructor />}</div>
      <div className="buyer-workspace__panel" hidden={view !== 'producer'}>
        {visited.has('producer') && (
          <Suspense fallback={null}>
            <LazyBuyerCockpitTab />
          </Suspense>
        )}
      </div>
      {canViewAnalytics && (
        <div className="buyer-workspace__panel" hidden={view !== 'analytics'}>
          {visited.has('analytics') && (
            <Suspense fallback={null}>
              <LazyProcureDashboardTab />
            </Suspense>
          )}
        </div>
      )}
    </Stack>
  )
}
