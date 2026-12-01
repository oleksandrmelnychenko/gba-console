import { useEffect, useReducer, useState } from 'react'
import { getDashboardWorkspaceSummary } from '../api/dashboardWorkspacesApi'
import type { DashboardWorkspaceKey, DashboardWorkspacePeriod, DashboardWorkspaceSummary } from '../types'
import { useI18n } from '../../../shared/i18n/useI18n'

export type WorkspaceSummaryState = {
  error: string | null
  isRefreshing: boolean
  reload: () => void
  summary: DashboardWorkspaceSummary | null
}

export function useWorkspaceSummary(
  workspaceKey: DashboardWorkspaceKey,
  period: DashboardWorkspacePeriod,
): WorkspaceSummaryState {
  const { t } = useI18n()
  const scope = `${workspaceKey}:${period.from}:${period.toExclusive}`
  const [state, setState] = useState<{ scope: string; summary: DashboardWorkspaceSummary } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isRefreshing, setRefreshing] = useState(false)
  const [reloadKey, reload] = useReducer((value: number) => value + 1, 0)
  const summary = state?.scope === scope ? state.summary : null

  useEffect(() => {
    const controller = new AbortController()
    let requestInFlight = false

    async function load() {
      if (requestInFlight) {
        return
      }

      requestInFlight = true
      setRefreshing(true)
      setError(null)

      try {
        const loaded = await getDashboardWorkspaceSummary(workspaceKey, period, controller.signal)

        if (!controller.signal.aborted) {
          setState({ scope, summary: loaded })
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити показники'))
        }
      } finally {
        requestInFlight = false

        if (!controller.signal.aborted) {
          setRefreshing(false)
        }
      }
    }

    void load()

    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load()
      }
    }, getRefreshInterval(workspaceKey))

    return () => {
      window.clearInterval(refreshTimer)
      controller.abort()
    }
  }, [period, reloadKey, scope, t, workspaceKey])

  return { error, isRefreshing, reload, summary }
}

function getRefreshInterval(workspaceKey: DashboardWorkspaceKey): number {
  return workspaceKey === 'accounting' || workspaceKey === 'finance' || workspaceKey === 'executive'
    ? 300_000
    : 60_000
}
