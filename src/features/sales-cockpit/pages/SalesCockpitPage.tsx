import { userErrorText } from '../../../shared/api/userErrorText'
import { Button, Stack } from '@mantine/core'
import { ClipboardList, FileText, ListPlus, MessagesSquare, RefreshCw, Users } from 'lucide-react'
import { notifications } from '@mantine/notifications'
import { lazy, Suspense, useCallback, useMemo, useReducer, useState } from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useUrlTabState } from '../../../shared/routing/useUrlTabState'
import { PagePermissionBoundary } from '../../auth/components/PagePermissionBoundary'
import { usePermissions } from '../../auth/usePermissions'
import {
  addTaskNote,
  regenerateCockpit,
  setTaskStatus,
} from '../api/salesCockpitApi'
import { CockpitDashboardPanel } from '../components/CockpitDashboardPanel'
import type { ContactClient } from '../contactTypes'
import { MyClientsPanel } from '../components/MyClientsPanel'
import { NoteModal } from '../components/NoteModal'
import type { CockpitTask } from '../types'
import { WorkdayQueue } from '../components/WorkdayQueue'
import { WorkdayPlanPanel } from '../components/WorkdayPlanPanel'
import { useCockpitRealtimeReload } from '../hooks/useCockpitRealtimeReload'
import './sales-cockpit-page.css'

const LazyContactsPanel = lazy(() =>
  import('../components/ContactsPanel').then((module) => ({ default: module.ContactsPanel })),
)
const LazyMyOffersPanel = lazy(() =>
  import('../components/MyOffersPanel').then((module) => ({ default: module.MyOffersPanel })),
)
const LazyWorkdayTaskDetails = lazy(() =>
  import('../components/WorkdayTaskDetails').then((module) => ({ default: module.WorkdayTaskDetails })),
)
const LazyContactModal = lazy(() =>
  import('../components/ContactModal').then((module) => ({ default: module.ContactModal })),
)
const LazySnoozeModal = lazy(() =>
  import('../components/SnoozeModal').then((module) => ({ default: module.SnoozeModal })),
)
const LazyDoneModal = lazy(() =>
  import('../components/DoneModal').then((module) => ({ default: module.DoneModal })),
)
const LazyDismissModal = lazy(() =>
  import('../components/DismissModal').then((module) => ({ default: module.DismissModal })),
)

type CockpitView = 'clients' | 'offers' | 'tasks' | 'contacts'
const COCKPIT_VIEWS: readonly CockpitView[] = ['tasks', 'clients', 'offers', 'contacts']

export function SalesCockpitPage() {
  return (
    <PagePermissionBoundary permissionKey={PermissionKeys.SystemPages.SalesCockpit.View}>
      <SalesCockpitPageContent />
    </PagePermissionBoundary>
  )
}

function SalesCockpitPageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canTakeInProgress = can(PermissionKeys.SalesCockpit.Task.TakeInProgress)
  const canComplete = can(PermissionKeys.SalesCockpit.Task.Complete)
  const canSnooze = can(PermissionKeys.SalesCockpit.Task.Snooze)
  const canDismiss = can(PermissionKeys.SalesCockpit.Task.Dismiss)
  const canAddNote = can(PermissionKeys.SalesCockpit.Task.AddNote)
  const canGenerate = can(PermissionKeys.SalesCockpit.Task.Generate)
  const [isRegenerating, setRegenerating] = useState(false)
  const [pendingTaskKey, setPendingTaskKey] = useState<string | null>(null)
  const [noteTask, setNoteTask] = useState<CockpitTask | null>(null)
  const [snoozeTask, setSnoozeTask] = useState<CockpitTask | null>(null)
  const [doneTask, setDoneTask] = useState<CockpitTask | null>(null)
  const [dismissTask, setDismissTask] = useState<CockpitTask | null>(null)
  const [view, setView] = useUrlTabState<CockpitView>({
    validValues: COCKPIT_VIEWS,
    defaultValue: 'tasks',
  })
  const [taskClient, setTaskClient] = useState<ContactClient | null>(null)
  const [contactClient, setContactClient] = useState<ContactClient | null>(null)
  const [contactsRevision, refreshContacts] = useReducer((key: number) => key + 1, 0)
  const openTaskContact = useCallback((task: CockpitTask) => {
    if (task.client_id) setContactClient({ client_id: task.client_id, client_name: task.client_name || `#${task.client_id}` })
  }, [])
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const triggerReload = useCallback(() => {
    reload()
  }, [])
  const scheduleReload = useCockpitRealtimeReload(triggerReload)

  const busy = Boolean(contactClient || noteTask || snoozeTask || doneTask || dismissTask || pendingTaskKey || isRegenerating)

  const handleDoneSubmit = useCallback(
    async (task: CockpitTask, outcome: { sold: boolean; amount: number | null }) => {
      if (!can(PermissionKeys.SalesCockpit.Task.Complete)) {
        return
      }

      setPendingTaskKey(task.task_key)

      try {
        await setTaskStatus(task.task_key, {
          To: 'done',
          Sold: outcome.sold,
          Amount: outcome.amount ?? undefined,
        })
        notifications.show({ color: 'green', message: t('Завдання виконано') })
        setDoneTask(null)
        scheduleReload()
      } catch (actionError) {
        notifications.show({
          color: 'red',
          message: userErrorText(actionError, t('Не вдалося оновити завдання')),
        })
      } finally {
        setPendingTaskKey(null)
      }
    },
    [can, scheduleReload, t],
  )

  const handleDismissSubmit = useCallback(
    async (task: CockpitTask, reason: string | null) => {
      if (!can(PermissionKeys.SalesCockpit.Task.Dismiss)) {
        return
      }

      setPendingTaskKey(task.task_key)

      try {
        await setTaskStatus(task.task_key, { To: 'dismissed', Reason: reason ?? undefined })
        notifications.show({ color: 'green', message: t('Завдання позначено як неактуальне') })
        setDismissTask(null)
        scheduleReload()
      } catch (actionError) {
        notifications.show({
          color: 'red',
          message: userErrorText(actionError, t('Не вдалося оновити завдання')),
        })
      } finally {
        setPendingTaskKey(null)
      }
    },
    [can, scheduleReload, t],
  )

  const handleTakeInProgress = useCallback(
    async (task: CockpitTask) => {
      if (!can(PermissionKeys.SalesCockpit.Task.TakeInProgress)) {
        return
      }

      setPendingTaskKey(task.task_key)

      try {
        await setTaskStatus(task.task_key, { To: 'in_progress' })
        notifications.show({ color: 'green', message: t('Завдання взято в роботу') })
        scheduleReload()
      } catch (actionError) {
        notifications.show({
          color: 'red',
          message: userErrorText(actionError, t('Не вдалося оновити завдання')),
        })
      } finally {
        setPendingTaskKey(null)
      }
    },
    [can, scheduleReload, t],
  )

  const handleSnoozeSubmit = useCallback(
    async (task: CockpitTask, snoozeUntil: string) => {
      if (!can(PermissionKeys.SalesCockpit.Task.Snooze)) {
        return
      }

      setPendingTaskKey(task.task_key)

      try {
        await setTaskStatus(task.task_key, { To: 'snoozed', SnoozeUntil: snoozeUntil })
        notifications.show({ color: 'green', message: t('Завдання відкладено') })
        setSnoozeTask(null)
        scheduleReload()
      } catch (actionError) {
        notifications.show({
          color: 'red',
          message: userErrorText(actionError, t('Не вдалося відкласти завдання')),
        })
      } finally {
        setPendingTaskKey(null)
      }
    },
    [can, scheduleReload, t],
  )

  const handleNoteSubmit = useCallback(
    async (task: CockpitTask, text: string) => {
      if (!can(PermissionKeys.SalesCockpit.Task.AddNote)) {
        return
      }

      setPendingTaskKey(task.task_key)

      try {
        await addTaskNote(task.task_key, { Text: text })
        notifications.show({ color: 'green', message: t('Нотатку додано') })
        setNoteTask(null)
        scheduleReload()
      } catch (actionError) {
        notifications.show({
          color: 'red',
          message: userErrorText(actionError, t('Не вдалося додати нотатку')),
        })
      } finally {
        setPendingTaskKey(null)
      }
    },
    [can, scheduleReload, t],
  )

  const handleRegenerate = useCallback(async () => {
    if (!can(PermissionKeys.SalesCockpit.Task.Generate)) {
      return
    }

    setRegenerating(true)

    try {
      await regenerateCockpit()
      notifications.show({ color: 'green', message: t('Завдання оновлено') })
      scheduleReload()
    } catch (actionError) {
      notifications.show({
        color: 'red',
        message: userErrorText(actionError, t('Не вдалося згенерувати завдання')),
      })
    } finally {
      setRegenerating(false)
    }
  }, [can, scheduleReload, t])

  const taskActions = useMemo(
    () => ({
      canAddNote,
      canComplete,
      canDismiss,
      canSnooze,
      canTakeInProgress,
      pendingTaskKey,
      onAddNote: setNoteTask,
      onContact: openTaskContact,
      onDismiss: setDismissTask,
      onDone: setDoneTask,
      onSnooze: setSnoozeTask,
      onTakeInProgress: handleTakeInProgress,
    }),
    [
      canAddNote,
      canComplete,
      canDismiss,
      canSnooze,
      canTakeInProgress,
      handleTakeInProgress,
      openTaskContact,
      pendingTaskKey,
    ],
  )

  return (
    <Stack className="cockpit-page" gap={8}>
      <div className="app-screen-tabs" role="tablist" aria-label={t('Розділи кокпіта')}>
        {(
          [
            { label: 'Черга задач', value: 'tasks', icon: ClipboardList },
            { label: 'Мої клієнти', value: 'clients', icon: Users },
            { label: 'Контакти та домовленості', value: 'contacts', icon: MessagesSquare },
            { label: 'Мої пропозиції', value: 'offers', icon: FileText },
          ] as const
        ).map((tab) => (
          <button
            aria-selected={view === tab.value}
            className={`app-screen-tab${view === tab.value ? ' is-active' : ''}`}
            key={tab.value}
            role="tab"
            type="button"
            onClick={() => setView(tab.value)}
          >
            <tab.icon size={16} aria-hidden="true" />
            {t(tab.label)}
          </button>
        ))}
      </div>

      {view === 'contacts' ? (
        <div className="cockpit-page-content">
          <Suspense fallback={null}>
            <LazyContactsPanel onOpen={setContactClient} revision={contactsRevision} />
          </Suspense>
        </div>
      ) : view === 'clients' ? (
        <div className="cockpit-page-content">
          <MyClientsPanel revision={reloadKey} onContact={setContactClient} onTasks={setTaskClient} />
        </div>
      ) : view === 'offers' ? (
        <div className="cockpit-page-content">
          <Suspense fallback={null}>
            <LazyMyOffersPanel />
          </Suspense>
        </div>
      ) : (
        <>
          <div className="cockpit-page-content">
            <WorkdayPlanPanel revision={reloadKey} paused={busy} toolbarActions={<>
              <Button variant="default" leftSection={<RefreshCw size={16} />} onClick={triggerReload}>{t('Оновити')}</Button>
              {canGenerate && <Button leftSection={<ListPlus size={16} />} loading={isRegenerating} onClick={handleRegenerate}>{t('Згенерувати завдання')}</Button>}
            </>} />
            <WorkdayQueue revision={reloadKey} paused={busy} onContact={setContactClient} actions={taskActions} />

            <CockpitDashboardPanel reloadKey={reloadKey} />
          </div>
        </>
      )}

      {taskClient && (
        <Suspense fallback={null}>
          <LazyWorkdayTaskDetails key={taskClient.client_id} row={{ key: `client:${taskClient.client_id}`, client_name: taskClient.client_name, can_contact: true }} actions={taskActions} revision={reloadKey} paused={busy} onClose={() => setTaskClient(null)} />
        </Suspense>
      )}
      {contactClient && (
        <Suspense fallback={null}>
          <LazyContactModal key={contactClient.client_id} client={contactClient} canRecord={canAddNote} onClose={() => setContactClient(null)} onSaved={() => { refreshContacts(); scheduleReload(); notifications.show({ color: 'green', message: t('Контакт збережено') }) }} />
        </Suspense>
      )}

      {canAddNote && noteTask ? (
        <NoteModal
          saving={pendingTaskKey === noteTask.task_key}
          task={noteTask}
          onClose={() => setNoteTask(null)}
          onSubmit={handleNoteSubmit}
        />
      ) : null}

      {canSnooze && snoozeTask ? (
        <Suspense fallback={null}>
          <LazySnoozeModal
            saving={pendingTaskKey === snoozeTask.task_key}
            task={snoozeTask}
            onClose={() => setSnoozeTask(null)}
            onSubmit={handleSnoozeSubmit}
          />
        </Suspense>
      ) : null}

      {canComplete && doneTask ? (
        <Suspense fallback={null}>
          <LazyDoneModal
            saving={pendingTaskKey === doneTask.task_key}
            task={doneTask}
            onClose={() => setDoneTask(null)}
            onSubmit={handleDoneSubmit}
          />
        </Suspense>
      ) : null}

      {canDismiss && dismissTask ? (
        <Suspense fallback={null}>
          <LazyDismissModal
            saving={pendingTaskKey === dismissTask.task_key}
            task={dismissTask}
            onClose={() => setDismissTask(null)}
            onSubmit={handleDismissSubmit}
          />
        </Suspense>
      ) : null}
    </Stack>
  )
}
