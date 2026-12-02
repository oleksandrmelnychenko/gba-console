import { Alert, Box, Card, Group, Loader, SegmentedControl, Select, Stack } from '@mantine/core'
import { CircleAlert, LayoutDashboard } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AiFeatureBadge } from '../../shared/ai/AiFeatureBadge'
import { formatKyivBusinessDate } from '../../shared/date/dateTime'
import { useI18n } from '../../shared/i18n/useI18n'
import { PageHeaderTitle } from '../../shared/ui/page-header-actions/PageHeaderActions'
import { ToolbarDateRangeFilter } from '../../shared/ui/ToolbarDateRangeFilter'
import { RoleDashboardWorkspace } from '../../features/role-dashboards/components/RoleDashboardWorkspace'
import { getDashboardWorkspaceCatalog } from '../../features/role-dashboards/api/dashboardWorkspacesApi'
import type { DashboardWorkspaceCatalog } from '../../features/role-dashboards/types'
import {
  groupDashboardWorkspaceOptions,
  resolveDashboardWorkspace,
} from '../../features/role-dashboards/utils/dashboardWorkspaceSelection'
import '../../features/role-dashboards/role-dashboards.css'

type PeriodPreset = 'today' | '7d' | '30d' | 'month' | 'custom'
type SelectablePeriodPreset = Exclude<PeriodPreset, 'custom'>

const LAST_GBA_WORKSPACE_KEY = 'gba_console_last_dashboard_workspace'
const VALID_PRESETS: readonly SelectablePeriodPreset[] = ['today', '7d', '30d', 'month']
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function DashboardPage() {
  const { t } = useI18n()
  const [searchParams, setSearchParams] = useSearchParams()
  const [catalog, setCatalog] = useState<DashboardWorkspaceCatalog | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [today, setToday] = useState(() => formatKyivBusinessDate())
  const [initialPeriod] = useState(() => parseInitialPeriod(searchParams, today))
  const [from, setFrom] = useState(initialPeriod.from)
  const [to, setTo] = useState(initialPeriod.to)
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>(initialPeriod.periodPreset)
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    const syncToday = () => {
      const nextToday = formatKyivBusinessDate()
      setToday((current) => (current === nextToday ? current : nextToday))
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncToday()
      }
    }

    window.addEventListener('focus', syncToday)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.removeEventListener('focus', syncToday)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadCatalog() {
      setError(null)

      try {
        const loaded = await getDashboardWorkspaceCatalog(controller.signal)

        if (!controller.signal.aborted) {
          setCatalog(loaded)
        }
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дашборд'))
        }
      }
    }

    void loadCatalog()
    return () => controller.abort()
  }, [t])

  const selectedWorkspace = catalog
    ? resolveDashboardWorkspace(catalog, searchParams.get('view') ?? readLastWorkspace())
    : null
  const selectedDescriptor = catalog?.workspaces.find((workspace) => workspace.key === selectedWorkspace)
  const showsSharedPeriod = selectedWorkspace ? !['sales-manager', 'sales-head', 'buyer', 'buyer-head'].includes(selectedWorkspace) : false
  const usesInternalScroll = selectedWorkspace ? ['sales-manager', 'sales-head', 'buyer'].includes(selectedWorkspace) : false
  const period = useMemo(() => ({ from, toExclusive: addDays(to, 1) }), [from, to])
  const selectOptions = useMemo(
    () => catalog ? groupDashboardWorkspaceOptions(catalog, t) : [],
    [catalog, t],
  )
  const availableWorkspaces = useMemo(
    () => catalog?.workspaces.map((workspace) => workspace.key) ?? [],
    [catalog],
  )

  function selectWorkspace(value: string | null) {
    if (!catalog?.canSwitchWorkspace || !value || !catalog.workspaces.some((workspace) => workspace.key === value)) {
      return
    }

    localStorage.setItem(LAST_GBA_WORKSPACE_KEY, value)

    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.set('view', value)
      return next
    }, { replace: true })
  }

  function refreshToday(): string {
    const nextToday = formatKyivBusinessDate()
    setToday((current) => (current === nextToday ? current : nextToday))
    return nextToday
  }

  function applyPeriodPreset(value: string) {
    if (!isSelectablePeriodPreset(value)) {
      return
    }

    const nextTo = refreshToday()
    const range = computePresetRange(value, nextTo)

    setFrom(range.from)
    setTo(range.to)
    setPeriodPreset(value)
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('from')
      next.delete('to')

      if (value === 'month') {
        next.delete('preset')
      } else {
        next.set('preset', value)
      }

      return next
    }, { replace: true })
  }

  function applyCustomPeriod(range: { from: string; to: string }) {
    const nextFrom = range.from || range.to
    const nextTo = range.to || range.from

    if (!nextFrom || !nextTo) {
      return
    }

    refreshToday()
    setFrom(nextFrom)
    setTo(nextTo)
    setPeriodPreset('custom')
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('preset')
      next.set('from', nextFrom)
      next.set('to', nextTo)
      return next
    }, { replace: true })
  }

  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={17} />} title={t('Дашборд недоступний')} variant="light">
        {error}
      </Alert>
    )
  }

  if (!catalog) {
    return <Group justify="center" py="xl"><Loader size="sm" /></Group>
  }

  if (!selectedWorkspace || !selectedDescriptor || catalog.workspaces.length === 0) {
    return (
      <Alert color="gray" icon={<LayoutDashboard size={17} />} title={t('Дашборд не налаштовано')} variant="light">
        {t('Для цієї ролі немає доступного робочого дашборда')}
      </Alert>
    )
  }

  return (
    <Stack className={`role-dashboard-page${usesInternalScroll ? ' role-dashboard-page--bounded' : ''}`} gap={8}>
      <PageHeaderTitle>
        <Box className="role-dashboard-title">
          <h1 className="console-subnav-pill console-subnav-item is-active role-dashboard-heading" aria-current="page">
            <span className="role-dashboard-heading-label">{t('Робочий простір')}</span>
            {selectedDescriptor.isAi && <AiFeatureBadge compact tooltip={t('AI-функція')} />}
          </h1>
        </Box>
      </PageHeaderTitle>
      {(catalog.canSwitchWorkspace || showsSharedPeriod) && (
      <Card className="app-filter-card role-dashboard-toolbar-card" withBorder radius="md" padding={0}>
        <Group className="app-filter-bar app-filter-bar--compact role-dashboard-toolbar" wrap="nowrap">
          {catalog.canSwitchWorkspace && (
            <div className="role-dashboard-selector-group">
              <span aria-hidden="true" className="role-dashboard-icon-badge">
                <LayoutDashboard size={16} strokeWidth={1.75} />
              </span>
              <Select
                aria-label={t('Вибрати дашборд')}
                className="role-dashboard-selector"
                data={selectOptions}
                searchable
                value={selectedWorkspace}
                onChange={selectWorkspace}
              />
            </div>
          )}

          {catalog.canSwitchWorkspace && showsSharedPeriod && (
            <span aria-hidden="true" className="role-dashboard-toolbar-divider" />
          )}

          {showsSharedPeriod && (
            <Group
              className="role-dashboard-period"
              gap={8}
              wrap="nowrap"
              onFocusCapture={refreshToday}
              onPointerDownCapture={refreshToday}
            >
              <div className="role-dashboard-period-presets">
                <SegmentedControl
                  aria-label={t('Період')}
                  data={[
                    { label: t('Сьогодні'), value: 'today' },
                    { label: t('7 днів'), value: '7d' },
                    { label: t('30 днів'), value: '30d' },
                    { label: t('Місяць'), value: 'month' },
                  ]}
                  size="xs"
                  value={periodPreset}
                  onChange={applyPeriodPreset}
                />
              </div>
              <div className={`role-dashboard-period-trigger${periodPreset === 'custom' ? ' is-custom' : ''}`}>
                <ToolbarDateRangeFilter
                  required
                  from={from}
                  max={today}
                  to={to}
                  trigger="range"
                  onChange={applyCustomPeriod}
                />
              </div>
            </Group>
          )}
          <div className="role-dashboard-toolbar-slot" ref={setToolbarSlot} />
        </Group>
      </Card>
      )}

      <Box className={`role-dashboard-content${usesInternalScroll ? ' role-dashboard-content--bounded' : ''}`}>
        <RoleDashboardWorkspace
          availableWorkspaces={availableWorkspaces}
          period={period}
          toolbarTarget={catalog.canSwitchWorkspace || showsSharedPeriod ? toolbarSlot : undefined}
          workspaceKey={selectedWorkspace}
          onSelectWorkspace={catalog.canSwitchWorkspace ? selectWorkspace : undefined}
        />
      </Box>
    </Stack>
  )
}

function readLastWorkspace(): string | null {
  try {
    return localStorage.getItem(LAST_GBA_WORKSPACE_KEY)
  } catch {
    return null
  }
}

function isSelectablePeriodPreset(value: string | null): value is SelectablePeriodPreset {
  return Boolean(value && VALID_PRESETS.includes(value as SelectablePeriodPreset))
}

function computePresetRange(preset: SelectablePeriodPreset, baseDate: string): { from: string; to: string } {
  if (preset === '7d') {
    return { from: addDays(baseDate, -6), to: baseDate }
  }

  if (preset === '30d') {
    return { from: addDays(baseDate, -29), to: baseDate }
  }

  if (preset === 'month') {
    return { from: firstDayOfMonth(baseDate), to: baseDate }
  }

  return { from: baseDate, to: baseDate }
}

function parseInitialPeriod(
  searchParams: URLSearchParams,
  today: string,
): { from: string; to: string; periodPreset: PeriodPreset } {
  const presetParam = searchParams.get('preset')

  if (isSelectablePeriodPreset(presetParam)) {
    return {
      ...computePresetRange(presetParam, today),
      periodPreset: presetParam,
    }
  }

  const fromParam = searchParams.get('from')
  const toParam = searchParams.get('to')

  if (
    fromParam &&
    toParam &&
    ISO_DATE_PATTERN.test(fromParam) &&
    ISO_DATE_PATTERN.test(toParam) &&
    fromParam <= toParam
  ) {
    return {
      from: fromParam,
      to: toParam,
      periodPreset: 'custom',
    }
  }

  return {
    ...computePresetRange('month', today),
    periodPreset: 'month',
  }
}

function firstDayOfMonth(dateValue: string): string {
  return `${dateValue.slice(0, 8)}01`
}

function addDays(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}
