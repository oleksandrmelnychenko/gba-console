import { useEffect, useReducer } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { usePermissions } from '../../auth/usePermissions'
import { getSupplyDashboardCharts } from '../../basket-supply-ukraine-order/api/procurementApi'
import type { ProcurementCharts } from '../../basket-supply-ukraine-order/procurementTypes'
import { getHeadDashboard, getHeadTeam } from '../../sales-cockpit/api/salesCockpitApi'
import type { HeadDashboard, HeadTeam } from '../../sales-cockpit/types'
import { getDashboardWorkspaceSummary } from '../api/dashboardWorkspacesApi'
import type {
  DashboardWorkspaceKey,
  DashboardWorkspacePeriod,
  DashboardWorkspaceSummary,
} from '../types'

export type PulseModuleState<T> = {
  allowed: boolean
  loading: boolean
  data: T | null
  error: string | null
}

export type ExecutivePulseState = {
  sales: PulseModuleState<{ team: HeadTeam | null; dashboard: HeadDashboard | null }>
  procurement: PulseModuleState<ProcurementCharts>
  warehouse: PulseModuleState<DashboardWorkspaceSummary>
  logistics: PulseModuleState<DashboardWorkspaceSummary>
  reload: () => void
}

type PulseDataState = Omit<ExecutivePulseState, 'reload'>

type PulseAction =
  | { type: 'start'; salesAllowed: boolean; procurementAllowed: boolean; warehouseAllowed: boolean; logisticsAllowed: boolean }
  | {
      type: 'settled'
      sales: PulseModuleState<{ team: HeadTeam | null; dashboard: HeadDashboard | null }>
      procurement: PulseModuleState<ProcurementCharts>
      warehouse: PulseModuleState<DashboardWorkspaceSummary>
      logistics: PulseModuleState<DashboardWorkspaceSummary>
    }

const INITIAL_MODULE = { allowed: false, loading: false, data: null, error: null }

const initialState: PulseDataState = {
  sales: INITIAL_MODULE,
  procurement: INITIAL_MODULE,
  warehouse: INITIAL_MODULE,
  logistics: INITIAL_MODULE,
}

function pulseReducer(state: PulseDataState, action: PulseAction): PulseDataState {
  switch (action.type) {
    case 'start':
      return {
        sales: { ...state.sales, allowed: action.salesAllowed, loading: action.salesAllowed, error: null },
        procurement: { ...state.procurement, allowed: action.procurementAllowed, loading: action.procurementAllowed, error: null },
        warehouse: { ...state.warehouse, allowed: action.warehouseAllowed, loading: action.warehouseAllowed, error: null },
        logistics: { ...state.logistics, allowed: action.logisticsAllowed, loading: action.logisticsAllowed, error: null },
      }
    case 'settled':
      return {
        sales: action.sales,
        procurement: action.procurement,
        warehouse: action.warehouse,
        logistics: action.logistics,
      }
  }
}

export function useExecutivePulse({
  period,
  availableWorkspaces,
  enabled,
}: {
  period: DashboardWorkspacePeriod
  availableWorkspaces: DashboardWorkspaceKey[]
  enabled: boolean
}): ExecutivePulseState {
  const { can } = usePermissions()
  const [reloadKey, reload] = useReducer((value: number) => value + 1, 0)
  const [state, dispatch] = useReducer(pulseReducer, initialState)

  const salesAllowed = enabled && can(PermissionKeys.SystemPages.SalesHeadDashboard.View)
  const procurementAllowed = enabled && can(PermissionKeys.SystemPages.SupplyDashboard.View)
  const warehouseAllowed = enabled && availableWorkspaces.includes('warehouse')
  const logisticsAllowed = enabled && availableWorkspaces.includes('logistics')

  useEffect(() => {
    if (!enabled) {
      return
    }

    const controller = new AbortController()
    let cancelled = false

    async function load() {
      dispatch({
        type: 'start',
        salesAllowed,
        procurementAllowed,
        warehouseAllowed,
        logisticsAllowed,
      })

      const [teamRes, headDashRes, procRes, whRes, logRes] = await Promise.allSettled([
        salesAllowed ? getHeadTeam() : Promise.resolve(null),
        salesAllowed ? getHeadDashboard() : Promise.resolve(null),
        procurementAllowed ? getSupplyDashboardCharts({ topN: 10 }, controller.signal) : Promise.resolve(null),
        warehouseAllowed ? getDashboardWorkspaceSummary('warehouse', period, controller.signal) : Promise.resolve(null),
        logisticsAllowed ? getDashboardWorkspaceSummary('logistics', period, controller.signal) : Promise.resolve(null),
      ])

      if (cancelled || controller.signal.aborted) {
        return
      }

      const teamData = teamRes.status === 'fulfilled' ? teamRes.value : null
      const headDashData = headDashRes.status === 'fulfilled' ? headDashRes.value : null
      const salesError =
        !salesAllowed
          ? null
          : teamRes.status === 'rejected' && headDashRes.status === 'rejected'
            ? 'Не вдалося завантажити дані відділу продажів'
            : null

      const procurementData = procRes.status === 'fulfilled' ? procRes.value : null
      const procurementError =
        procurementAllowed && procRes.status === 'rejected'
          ? 'Не вдалося завантажити аналітику закупівель'
          : null

      const warehouseData = whRes.status === 'fulfilled' ? whRes.value : null
      const warehouseError =
        warehouseAllowed && whRes.status === 'rejected'
          ? 'Не вдалося завантажити показники складу'
          : null

      const logisticsData = logRes.status === 'fulfilled' ? logRes.value : null
      const logisticsError =
        logisticsAllowed && logRes.status === 'rejected'
          ? 'Не вдалося завантажити показники логістики'
          : null

      dispatch({
        type: 'settled',
        sales: {
          allowed: salesAllowed,
          loading: false,
          data: teamData || headDashData ? { team: teamData, dashboard: headDashData } : null,
          error: salesError,
        },
        procurement: {
          allowed: procurementAllowed,
          loading: false,
          data: procurementData,
          error: procurementError,
        },
        warehouse: {
          allowed: warehouseAllowed,
          loading: false,
          data: warehouseData,
          error: warehouseError,
        },
        logistics: {
          allowed: logisticsAllowed,
          loading: false,
          data: logisticsData,
          error: logisticsError,
        },
      })
    }

    void load()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [enabled, logisticsAllowed, period, procurementAllowed, reloadKey, salesAllowed, warehouseAllowed])

  return { ...state, reload }
}
