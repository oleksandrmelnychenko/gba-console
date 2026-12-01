import { Group, Loader, Stack } from '@mantine/core'
import { lazy, Suspense } from 'react'
import type { DashboardWorkspaceKey, DashboardWorkspacePeriod } from '../types'
import { useWorkspaceSummary } from '../hooks/useWorkspaceSummary'
import { WorkspaceSummary } from './WorkspaceSummary'

const LazySalesCockpitPage = lazy(() =>
  import('../../sales-cockpit/pages/SalesCockpitPage').then((module) => ({ default: module.SalesCockpitPage })),
)
const LazyHeadDashboardPage = lazy(() =>
  import('../../sales-cockpit/pages/HeadDashboardPage').then((module) => ({ default: module.HeadDashboardPage })),
)
const LazyBuyerWorkspace = lazy(() =>
  import('../../basket-supply-ukraine-order/components/BuyerWorkspace').then((module) => ({ default: module.BuyerWorkspace })),
)
const LazyProcureDashboardTab = lazy(() =>
  import('../../basket-supply-ukraine-order/components/ProcureDashboardTab').then((module) => ({ default: module.ProcureDashboardTab })),
)
const LazyOperationsWorkspace = lazy(() =>
  import('./OperationsWorkspace').then((module) => ({ default: module.OperationsWorkspace })),
)
const LazySystemWorkspace = lazy(() =>
  import('./SystemWorkspace').then((module) => ({ default: module.SystemWorkspace })),
)
const LazyPayablesSnapshotPanel = lazy(() =>
  import('./PayablesSnapshotPanel').then((module) => ({ default: module.PayablesSnapshotPanel })),
)
const LazyWorkspaceQueueModal = lazy(() =>
  import('./WorkspaceQueueModal').then((module) => ({ default: module.WorkspaceQueueModal })),
)
const LazyWorkspaceAnalyticsSection = lazy(() =>
  import('./WorkspaceAnalyticsSection').then((module) => ({ default: module.WorkspaceAnalyticsSection })),
)
const LazyExecutiveCommandCenter = lazy(() =>
  import('./ExecutiveCommandCenter').then((module) => ({ default: module.ExecutiveCommandCenter })),
)
const LazyTreasuryPulseSection = lazy(() =>
  import('./TreasuryPulseSection').then((module) => ({ default: module.TreasuryPulseSection })),
)

type WorkspaceProps = {
  availableWorkspaces?: DashboardWorkspaceKey[]
  onSelectWorkspace?: (key: DashboardWorkspaceKey) => void
  period: DashboardWorkspacePeriod
  toolbarTarget?: HTMLElement | null
  workspaceKey: DashboardWorkspaceKey
}

function WorkspaceFallback() {
  return (
    <Group justify="center" py="xl">
      <Loader size="sm" />
    </Group>
  )
}

export function RoleDashboardWorkspace(props: WorkspaceProps) {
  switch (props.workspaceKey) {
    case 'sales-manager':
      return (
        <Suspense fallback={<WorkspaceFallback />}>
          <LazySalesCockpitPage />
        </Suspense>
      )
    case 'sales-head':
      return (
        <Suspense fallback={<WorkspaceFallback />}>
          <LazyHeadDashboardPage />
        </Suspense>
      )
    case 'buyer':
      return (
        <Suspense fallback={<WorkspaceFallback />}>
          <LazyBuyerWorkspace />
        </Suspense>
      )
    case 'buyer-head':
      return (
        <Suspense fallback={<WorkspaceFallback />}>
          <LazyProcureDashboardTab />
        </Suspense>
      )
      default:
      return <SummaryWorkspace {...props} />
  }
}

function SummaryWorkspace({
  availableWorkspaces,
  onSelectWorkspace,
  period,
  toolbarTarget,
  workspaceKey,
}: WorkspaceProps) {
  const state = useWorkspaceSummary(workspaceKey, period)

  if (workspaceKey === 'executive') {
    return (
      <Suspense fallback={<WorkspaceFallback />}>
        <LazyExecutiveCommandCenter
          availableWorkspaces={availableWorkspaces}
          period={period}
          summaryState={state}
          toolbarTarget={toolbarTarget}
          onSelectWorkspace={onSelectWorkspace}
        />
      </Suspense>
    )
  }

  const summary = <WorkspaceSummary state={state} toolbarTarget={toolbarTarget} />

  if (workspaceKey === 'gba') {
    return (
      <Stack className="role-dashboard-gba-workspace" gap={8}>
        {summary}
        <Suspense fallback={<WorkspaceFallback />}>
          <LazySystemWorkspace showDirectory />
        </Suspense>
      </Stack>
    )
  }

  if (workspaceKey === 'system') {
    return (
      <Stack gap={8}>
        {summary}
        <Suspense fallback={<WorkspaceFallback />}>
          <LazySystemWorkspace />
        </Suspense>
      </Stack>
    )
  }

  return (
    <Stack gap={8}>
      {summary}
      <Suspense fallback={null}>
        <LazyWorkspaceAnalyticsSection
          isLoading={state.isRefreshing && !state.summary}
          summary={state.summary}
          workspaceKey={workspaceKey}
        />
      </Suspense>
      {workspaceKey === 'finance' && (
        <Suspense fallback={null}>
          <LazyTreasuryPulseSection />
        </Suspense>
      )}
      {workspaceKey === 'finance' && (
        <Suspense fallback={null}>
          <LazyPayablesSnapshotPanel key={workspaceKey} workspace={workspaceKey} />
        </Suspense>
      )}
      <Suspense fallback={<WorkspaceFallback />}>
        <LazyOperationsWorkspace error={state.error} summary={state.summary} workspaceKey={workspaceKey} />
      </Suspense>
      <Suspense fallback={null}>
        <LazyWorkspaceQueueModal workspace={workspaceKey} />
      </Suspense>
    </Stack>
  )
}
