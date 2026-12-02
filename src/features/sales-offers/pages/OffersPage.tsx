import { userErrorText } from '../../../shared/api/userErrorText'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { Alert, Button, Stack, Text, Tooltip } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, RefreshCw, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import {
  readInitialUrlSearchParams,
  readUrlDateParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { PagePermissionBoundary } from '../../auth/components/PagePermissionBoundary'
import { usePermissions } from '../../auth/usePermissions'
import { createWizardOperationId } from '../../sales-ukraine/components/new-sale-wizard/wizardMutationOperation'
import { getOffers, getPublicOfferLink, processOffer, restartOfferValidity } from '../api/salesOffersApi'
import { NewOfferModal } from '../components/NewOfferModal'
import { OfferCard } from '../components/OfferCard'
import { OfferReasonDrawer } from '../components/OfferReasonDrawer'
import type { ClientShoppingCart, OfferOrderItem, OffersFilters } from '../types'
import './offers-page.css'

type FilterDraft = {
  from: string
  to: string
}

type ConfirmState = {
  confirmLabel: string
  message: string
  onConfirm: () => Promise<void>
  title: string
}

function buildInitialFilters(): FilterDraft {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 7)

  return { from: formatLocalDate(from), to: formatLocalDate(to) }
}

function toFilters(draft: FilterDraft): OffersFilters {
  return { from: new Date(`${draft.from}T00:00:00`), to: new Date(`${draft.to}T00:00:00`) }
}

export function OffersPage() {
  return (
    <PagePermissionBoundary permissionKey={PermissionKeys.SystemPages.SalesUkraineOffers.View}>
      <OffersPageContent />
    </PagePermissionBoundary>
  )
}

function OffersPageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [defaultFilters] = useState<FilterDraft>(buildInitialFilters)
  const [urlInitialFilters] = useState<FilterDraft>(() => ({
    from: readUrlDateParam(initialSearchParams, 'from', defaultFilters.from),
    to: readUrlDateParam(initialSearchParams, 'to', defaultFilters.to),
  }))
  const canCreate = can(PermissionKeys.SalesUkraineOffers.Offer.Create)
  const canEdit = can(PermissionKeys.SalesUkraineOffers.Offer.Edit)
  const canDelete = can(PermissionKeys.SalesUkraineOffers.Offer.Delete)
  const canExtendValidity = can(PermissionKeys.SalesUkraineOffers.Offer.ExtendValidity)
  const [draft, setDraft] = useValueState<FilterDraft>(urlInitialFilters)
  const [applied, setApplied] = useValueState<FilterDraft>(urlInitialFilters)

  useUrlQuerySync({
    from: applied.from !== defaultFilters.from ? applied.from : null,
    to: applied.to !== defaultFilters.to ? applied.to : null,
  })
  const [offers, setOffers] = useValueState<ClientShoppingCart[]>([])
  const [isLoading, setLoading] = useValueState(true)
  const [error, setError] = useValueState<string | null>(null)
  const [expandedNetId, setExpandedNetId] = useValueState<string | null>(null)
  const [reasonOffer, setReasonOffer] = useValueState<ClientShoppingCart | null>(null)
  const [reasonItem, setReasonItem] = useValueState<OfferOrderItem | null>(null)
  const [isReasonOpen, setReasonOpen] = useValueState(false)
  const [isNewOpen, setNewOpen] = useValueState(false)
  const [confirmState, setConfirmState] = useValueState<ConfirmState | null>(null)
  const [isConfirming, setConfirming, tryStartConfirming] = useBusyState()
  const operationIdsRef = useRef(new Map<string, string>())

  function getOperationId(key: string): string {
    const existing = operationIdsRef.current.get(key)

    if (existing) {
      return existing
    }

    const operationId = createWizardOperationId()
    operationIdsRef.current.set(key, operationId)

    return operationId
  }

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const next = await getOffers(toFilters(applied))

        if (!cancelled) {
          setOffers(next)
        }
      } catch {
        if (!cancelled) {
          setError(t('Не вдалося завантажити пропозиції'))
          setOffers([])
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [applied, setError, setLoading, setOffers, t])

  function resetFilters() {
    setDraft(defaultFilters)
    setApplied({ ...defaultFilters })
  }

  function refresh() {
    setApplied((current) => ({ ...current }))
  }

  function toggle(offer: ClientShoppingCart) {
    setExpandedNetId((current) => (current === offer.NetUid ? null : offer.NetUid ?? null))
  }

  function openReason(offer: ClientShoppingCart) {
    if (!can(PermissionKeys.SalesUkraineOffers.Offer.Edit)) {
      return
    }

    setReasonItem(null)
    setReasonOffer(offer)
    setReasonOpen(true)
  }

  function openItemReason(offer: ClientShoppingCart, item: OfferOrderItem) {
    if (!can(PermissionKeys.SalesUkraineOffers.Offer.Edit)) {
      return
    }

    setReasonItem(item)
    setReasonOffer(offer)
    setReasonOpen(true)
  }

  async function copyLink(offer: ClientShoppingCart) {
    if (!offer.NetUid) {
      return
    }

    try {
      await navigator.clipboard.writeText(getPublicOfferLink(offer.NetUid))
      notifications.show({ color: 'green', message: t('Посилання скопійовано') })
    } catch {
      notifications.show({ color: 'red', message: t('Не вдалося скопіювати посилання') })
    }
  }

  async function restart(offer: ClientShoppingCart) {
    if (!can(PermissionKeys.SalesUkraineOffers.Offer.ExtendValidity) || !offer.NetUid) {
      return
    }

    const operationKey = `restart:${offer.NetUid}`

    try {
      await restartOfferValidity(offer.NetUid, { operationId: getOperationId(operationKey) })
      operationIdsRef.current.delete(operationKey)
      notifications.show({ color: 'green', message: t('Пропозицію перезапущено') })
      refresh()
    } catch (error) {
      notifications.show({
        color: 'red',
        message: userErrorText(error, t('Не вдалося перезапустити пропозицію')),
      })
    }
  }

  function requestDelete(offer: ClientShoppingCart) {
    if (!can(PermissionKeys.SalesUkraineOffers.Offer.Delete)) {
      return
    }

    setConfirmState({
      confirmLabel: t('Видалити'),
      message: t('Ви впевнені, що бажаєте видалити?'),
      title: t('Видалення пропозиції'),
      onConfirm: async () => {
        if (!can(PermissionKeys.SalesUkraineOffers.Offer.Delete)) {
          return
        }

        const operationKey = `delete:${offer.NetUid ?? offer.Id ?? 'unknown'}`

        await processOffer(
          { ...offer, Deleted: true },
          { operationId: getOperationId(operationKey) },
        )
        operationIdsRef.current.delete(operationKey)
        notifications.show({ color: 'green', message: t('Пропозицію успішно видалено') })
        refresh()
      },
    })
  }

  async function runConfirm() {
    if (!can(PermissionKeys.SalesUkraineOffers.Offer.Delete) || !confirmState) {
      return
    }

    if (!tryStartConfirming()) {
      return
    }

    try {
      await confirmState.onConfirm()
      setConfirmState(null)
    } catch {
      notifications.show({ color: 'red', message: t('Не вдалося виконати запит') })
    } finally {
      setConfirming(false)
    }
  }

  return (
    <Stack className="offers-page" gap={0}>
      <div className="sales-dashboard-tab-content offers-card">
        <div className="app-filter-bar offers-filter-bar">
          <ToolbarDateRangeFilter
            from={draft.from}
            to={draft.to}
            onChange={(range) => {
              setDraft(range)
              setApplied({ ...range })
            }}
          />
          <div className="app-filter-actions offers-filter-actions">
            <Tooltip label={t('Скинути')}>
              <Button className="offers-secondary-action" aria-label={t('Скинути')} variant="default" leftSection={<RotateCcw size={17} />} onClick={resetFilters}>
                {t('Скинути')}
              </Button>
            </Tooltip>
            <Tooltip label={t('Оновити')}>
              <Button className="offers-secondary-action" aria-label={t('Оновити')} variant="default" loading={isLoading} leftSection={<RefreshCw size={17} />} onClick={refresh}>
                {t('Оновити')}
              </Button>
            </Tooltip>
          </div>
          {canCreate && (
            <div className="offers-create-actions">
              <Button color={CREATE_ACTION_COLOR} size="sm" leftSection={<Plus size={16} />} onClick={() => setNewOpen(true)}>
                {t('Створити пропозицію')}
              </Button>
            </div>
          )}
        </div>

        <Stack className="offers-page__content" gap="md" p="md">
          {error && (
            <Alert color="red" icon={<CircleAlert size={16} />} title={t('Помилка')}>
              {error}
            </Alert>
          )}

          {isLoading ? (
            <div className="offers-skeleton" aria-label={t('Завантаження пропозицій')} aria-busy="true">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="offers-skeleton-card">
                  <span className="offers-skeleton-line is-title" />
                  <span className="offers-skeleton-line" />
                  <span className="offers-skeleton-line is-short" />
                </div>
              ))}
            </div>
          ) : offers.length === 0 ? (
            <Text c="dimmed">{t('Пропозиції відсутні')}</Text>
          ) : (
            <Stack gap="sm">
              {offers.map((offer) => (
                <OfferCard
                  canDelete={canDelete}
                  canEdit={canEdit}
                  canExtendValidity={canExtendValidity}
                  key={offer.NetUid}
                  expanded={expandedNetId === offer.NetUid}
                  offer={offer}
                  onCopyLink={copyLink}
                  onDelete={requestDelete}
                  onOpenItemReason={openItemReason}
                  onOpenReason={openReason}
                  onRestart={restart}
                  onToggle={toggle}
                />
              ))}
            </Stack>
          )}
        </Stack>
      </div>

      <OfferReasonDrawer
        offer={reasonOffer}
        opened={canEdit && isReasonOpen}
        targetItem={reasonItem}
        onClose={() => {
          setReasonOpen(false)
          setReasonItem(null)
        }}
        onSaved={() => {
          setReasonOpen(false)
          setReasonItem(null)
          refresh()
        }}
      />

      <NewOfferModal
        opened={canCreate && isNewOpen}
        onClose={() => setNewOpen(false)}
        onCreated={() => {
          setNewOpen(false)
          refresh()
        }}
      />

      <AppModal
        centered
        className="offers-confirm-modal"
        opened={canDelete && Boolean(confirmState)}
        size="sm"
        title={<span className="offers-confirm-modal__title">{confirmState?.title ?? ''}</span>}
        onClose={() => (isConfirming ? undefined : setConfirmState(null))}
      >
        {confirmState && (
          <Stack className="app-compact-form" gap="md">
            <Text>{confirmState.message}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isConfirming} variant="default" onClick={() => setConfirmState(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" loading={isConfirming} onClick={runConfirm}>
                {confirmState.confirmLabel}
              </Button>
            </AppModalFooter>
          </Stack>
        )}
      </AppModal>
    </Stack>
  )
}
