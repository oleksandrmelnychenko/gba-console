import { omitDocumentaryAgreementRead } from '../../../../shared/debt/documentaryDebtAging'
import { reuseSaleSnapshot } from '../../saleSnapshot'
import { useSingleFlight } from '../../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../../shared/hooks/useBusyState'
import { ActionIcon, Alert, Box, Button, Center, FileInput, Group, Loader, Stack, Text, UnstyledButton } from '@mantine/core'
import { ArrowRight, Check, ChevronRight, X } from 'lucide-react'
import { notifications } from '@mantine/notifications'
import { Fragment, lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../../shared/ui/page-header-actions/PageHeaderActions'
import { useAuth } from '../../../auth/useAuth'
import {
  addOrderItem,
  getCurrentSaleCart,
  getSaleById,
  getSalesUkraineCreateCurrentCart,
  getSalesUkraineCreateDetails,
  getSalesUkraineEditDetails,
} from '../../api/salesUkraineApi'
import { getSalesPendingMutationUserKey } from '../../pendingSalesMutationRegistry'
import type { Client } from '../../../clients/types'
import { createWizardOperationId } from './wizardMutationOperation'
import type { SaleDocumentResult, SalesUkraineClientAgreement, SalesUkraineProduct, SalesUkraineSale } from '../../types'
import { NewSaleClientStep } from './NewSaleClientStep'
import {
  bumpWizardDebtRefresh,
  canAdvanceToProducts,
  canAdvanceToReview,
  claimWizardSplitRecoveryOwnership,
  clearWizardMergedSale,
  createNewSaleWizardInitialState,
  getCartItemCount,
  getWizardMergedSale,
  getWizardSplitRecovery,
  hydrateWizardSplitRecovery,
  isWizardShellBusy,
  NEW_SALE_REVIEW_INITIAL,
  refreshWizardSplitRecoveryOwnership,
  replaceWizardMergedOrderItems,
  setWizardMergedSale,
  useWizardSplitOrderItems,
  type NewSaleReviewValue,
  type NewSaleWizardState,
} from './newSaleWizardState'
import {
  dispatchWizardKey,
  initializeWizardKeyboard,
  WIZARD_STEP_TITLES,
  type WizardStepIndex,
} from './wizardKeyboard'
import { WizardConfirmModal } from './WizardConfirmModal'
import { WizardClientHeroHeader } from './WizardClientHeroHeader'
import { clearWizardClientContextCache } from './wizardClientContextCache'
import { WizardSaleHeader } from './WizardSaleHeader'

const LazyNewSaleProductsStep = lazy(() =>
  import('./NewSaleProductsStep').then((module) => ({ default: module.NewSaleProductsStep })),
)
const LazyNewSaleReviewStep = lazy(() =>
  import('./NewSaleReviewStep').then((module) => ({ default: module.NewSaleReviewStep })),
)
const LazyWizardDownloadDocumentsModal = lazy(() =>
  import('./WizardDownloadDocumentsModal').then((module) => ({ default: module.WizardDownloadDocumentsModal })),
)
const LazyWizardKeyboardHelp = lazy(() =>
  import('./WizardKeyboardHelp').then((module) => ({ default: module.WizardKeyboardHelp })),
)
import { createWizardAsyncGenerationGuard } from './wizardAsyncGeneration'
import {
  getWizardMutationContextKey,
  restorePersistedWizardSplitRecovery,
  type WizardSplitRecoveryRunResult,
} from './wizardSplitSale'
import {
  confirmLinkedWizardFinalMutationCommitted,
  recoverLinkedWizardFinalMutation,
  type WizardFinalSplitRecoveryResult,
} from './wizardFinalSplitRecovery'
import './new-sale-wizard.css'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'

function getWizardRequestErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message
  }

  return fallback
}

function isSameWizardNetUid(left: string | null | undefined, right: string | null | undefined): boolean {
  const normalizedLeft = left?.trim().toLowerCase() ?? ''

  return normalizedLeft !== '' && normalizedLeft === (right?.trim().toLowerCase() ?? '')
}

type WizardReturnSale = {
  agreementNetId: string | null
  flow: 'create' | 'edit'
  sale: SalesUkraineSale
}

function requireHydratedWizardSale(sale: SalesUkraineSale | null): SalesUkraineSale {
  if (!sale || sale.HasDetails === false || !sale.Order) {
    throw new Error('Не вдалося завантажити повні дані продажу. Перехід заблоковано')
  }

  return { ...sale, HasDetails: true }
}

function createWizardCartReloadCoordinator() {
  let pending: {
    context: string
    promise: Promise<SalesUkraineSale | null>
  } | null = null

  return {
    invalidate() {
      pending = null
    },
    run(
      context: string,
      load: () => Promise<SalesUkraineSale | null>,
    ): Promise<SalesUkraineSale | null> {
      if (pending?.context === context) {
        return pending.promise
      }

      const request = load()
      const shared = request.finally(() => {
        if (pending?.promise === shared) {
          pending = null
        }
      })

      pending = { context, promise: shared }

      return shared
    },
  }
}

export type NewSaleWizardPrefill = {
  agreement?: SalesUkraineClientAgreement | null
  agreementNetId?: string | null
  client?: Client | null
  clientNetId: string
  products?: SalesUkraineProduct[]
}

export function NewSaleWizard({
  opened,
  editSale,
  prefill,
  canOpenDeliveryDetails = true,
  canOpenDetails = true,
  canViewAudit = true,
  canSubmitCreate = true,
  canSubmitEdit = true,
  canConvertMergedToBill = false,
  permissionScopedSalesUkraineApi = false,
  onClose,
  onCreated,
}: {
  editSale?: SalesUkraineSale | null
  canOpenDeliveryDetails?: boolean
  canOpenDetails?: boolean
  canViewAudit?: boolean
  canSubmitCreate?: boolean
  canSubmitEdit?: boolean
  canConvertMergedToBill?: boolean
  onClose: () => void
  onCreated: () => void
  opened: boolean
  prefill?: NewSaleWizardPrefill | null
  permissionScopedSalesUkraineApi?: boolean
}) {
  const { t } = useI18n()
  const { session } = useAuth()
  const [vatDocuments, setVatDocuments] = useState<SaleDocumentResult | null>(null)
  const [splitRecoveryStatus, setSplitRecoveryStatus] = useState<'failed' | 'loading' | 'ready'>('loading')
  const [splitRecoveryError, setSplitRecoveryError] = useState<string | null>(null)
  const [splitRecoveryFile, setSplitRecoveryFile] = useState<File | null>(null)
  const [splitRecoveryNeedsManualConfirmation, setSplitRecoveryNeedsManualConfirmation] = useState(false)
  const [splitRecoveryNeedsFile, setSplitRecoveryNeedsFile] = useState(false)
  const contentBusyRef = useRef(false)
  const splitRecoveryAttemptRef = useRef(0)
  const splitRecoveryUserKey = getSalesPendingMutationUserKey(session)
  const handleContentBusyChange = useCallback((next: boolean) => {
    contentBusyRef.current = next
  }, [])
  const restoreSplit = useCallback(
    () => restorePersistedWizardSplitRecovery(
      splitRecoveryUserKey,
      permissionScopedSalesUkraineApi ? getSalesUkraineCreateDetails : getSaleById,
    ),
    [permissionScopedSalesUkraineApi, splitRecoveryUserKey],
  )
  const runAutomaticSplitRecovery = useCallback(async (recoveryFile: File | null = null) => {
    const attempt = splitRecoveryAttemptRef.current + 1
    splitRecoveryAttemptRef.current = attempt
    const hydratedRecovery = hydrateWizardSplitRecovery(splitRecoveryUserKey)

    if (!hydratedRecovery) {
      contentBusyRef.current = false
      setSplitRecoveryError(null)
      setSplitRecoveryNeedsManualConfirmation(false)
      setSplitRecoveryNeedsFile(false)
      setSplitRecoveryStatus('ready')

      return
    }

    const recovery = claimWizardSplitRecoveryOwnership(hydratedRecovery)

    if (!recovery) {
      const message = t('Це незавершене розділення зараз обробляється в іншій вкладці. Закрийте її або повторіть після звільнення координації')
      contentBusyRef.current = false
      setSplitRecoveryError(message)
      setSplitRecoveryNeedsManualConfirmation(false)
      setSplitRecoveryNeedsFile(false)
      setSplitRecoveryStatus('failed')

      return
    }

    contentBusyRef.current = true
    setSplitRecoveryError(null)
    setSplitRecoveryNeedsManualConfirmation(false)
    setSplitRecoveryNeedsFile(false)
    setSplitRecoveryStatus('loading')
    let finalResult: WizardFinalSplitRecoveryResult

    try {
      finalResult = recovery.finalMutation
        ? await recoverLinkedWizardFinalMutation(recovery, recoveryFile, {
            canSubmitCreate,
            canSubmitEdit,
          })
        : { status: 'not-linked' as const }
    } catch (error) {
      if (splitRecoveryAttemptRef.current !== attempt) {
        return
      }

      const message = getWizardRequestErrorMessage(error, t('Не вдалося звірити фінальну операцію продажу'))
      contentBusyRef.current = false
      setSplitRecoveryError(message)
      setSplitRecoveryNeedsManualConfirmation(false)
      setSplitRecoveryNeedsFile(false)
      setSplitRecoveryStatus('failed')
      notifications.show({ autoClose: false, color: 'red', message })

      return
    }

    if (splitRecoveryAttemptRef.current !== attempt) {
      return
    }

    if (
      finalResult.status === 'pending' ||
      finalResult.status === 'requires-file' ||
      finalResult.status === 'requires-manual-confirmation'
    ) {
      const message = getWizardRequestErrorMessage(
        finalResult.error,
        t('Не вдалося звірити фінальну операцію продажу'),
      )
      contentBusyRef.current = false
      setSplitRecoveryError(message)
      setSplitRecoveryNeedsManualConfirmation(finalResult.status === 'requires-manual-confirmation')
      setSplitRecoveryNeedsFile(finalResult.status === 'requires-file')
      setSplitRecoveryStatus('failed')
      notifications.show({ autoClose: false, color: 'orange', message })

      return
    }

    if (finalResult.status === 'committed') {
      contentBusyRef.current = false
      setSplitRecoveryError(null)
      setSplitRecoveryFile(null)
      setSplitRecoveryNeedsManualConfirmation(false)
      setSplitRecoveryNeedsFile(false)
      setSplitRecoveryStatus('ready')

      if (isSaleDocumentResult(finalResult.result)) {
        setVatDocuments(finalResult.result)
      }

      notifications.show({ color: 'green', message: t('Продаж підтверджено без повторного повернення позицій') })
      onCreated()
      onClose()

      return
    }

    const result = await restoreSplit()

    if (splitRecoveryAttemptRef.current !== attempt) {
      return
    }

    contentBusyRef.current = false

    if (!result.succeeded) {
      const message = getWizardRequestErrorMessage(result.error, t('Не вдалося відновити розділені позиції'))
      setSplitRecoveryError(message)
      setSplitRecoveryNeedsManualConfirmation(false)
      setSplitRecoveryNeedsFile(false)
      setSplitRecoveryStatus('failed')
      notifications.show({ autoClose: false, color: 'red', message })

      return
    }

    setSplitRecoveryError(null)
    setSplitRecoveryFile(null)
    setSplitRecoveryNeedsManualConfirmation(false)
    setSplitRecoveryNeedsFile(false)
    setSplitRecoveryStatus('ready')

    if (result.changed) {
      notifications.show({ color: 'green', message: t('Розділені позиції відновлено у вихідному рахунку') })
    }
  }, [canSubmitCreate, canSubmitEdit, onClose, onCreated, restoreSplit, splitRecoveryUserKey, t])
  const confirmManualSplitDestination = useCallback(async () => {
    const recovery = hydrateWizardSplitRecovery(splitRecoveryUserKey)

    if (
      !recovery?.finalMutation ||
      !await confirmLinkedWizardFinalMutationCommitted(recovery)
    ) {
      const message = t('Не вдалося підтвердити фінальну операцію. Повторіть звірку')
      setSplitRecoveryError(message)
      notifications.show({ autoClose: false, color: 'red', message })

      return
    }

    contentBusyRef.current = false
    setSplitRecoveryError(null)
    setSplitRecoveryFile(null)
    setSplitRecoveryNeedsManualConfirmation(false)
    setSplitRecoveryNeedsFile(false)
    setSplitRecoveryStatus('ready')
    notifications.show({
      color: 'green',
      message: t('Створення продажу підтверджено вручну; позиції у джерело не поверталися'),
    })
    onCreated()
    onClose()
  }, [onClose, onCreated, splitRecoveryUserKey, t])
  const runAutomaticSplitRecoveryEvent = useEffectEvent(runAutomaticSplitRecovery)

  useEffect(() => {
    let cancelled = false

    if (!opened) {
      contentBusyRef.current = false
      splitRecoveryAttemptRef.current += 1
      clearWizardClientContextCache()

      return () => {
        cancelled = true
      }
    }

    queueMicrotask(() => {
      if (!cancelled) {
        void runAutomaticSplitRecoveryEvent()
      }
    })

    return () => {
      cancelled = true
      splitRecoveryAttemptRef.current += 1
    }
  }, [opened])

  useEffect(() => {
    if (!opened) {
      return
    }

    const timer = window.setInterval(() => {
      if (getWizardSplitRecovery()) {
        refreshWizardSplitRecoveryOwnership()
      }
    }, 5_000)

    return () => window.clearInterval(timer)
  }, [opened])

  return (
    <>
      <AppModal
        opened={opened}
        title={null}
        variant="workspace"
        withCloseButton={false}
        closeOnEscape={false}
        closeOnClickOutside={false}
        size="100%"
        padding={0}
        overlayProps={{ backgroundOpacity: 0.25 }}
        transitionProps={{ transition: 'pop', duration: 200 }}
        styles={{
          inner: { padding: 8 },
          content: {
            width: 'calc(100vw - 16px)',
            maxWidth: 'calc(100vw - 16px)',
            height: 'calc(100dvh - 16px)',
            maxHeight: 'calc(100dvh - 16px)',
            borderRadius: 'var(--app-radius-lg)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          },
          body: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
        }}
        onClose={() => {
          if (!contentBusyRef.current) {
            onClose()
          }
        }}
      >
        {opened && splitRecoveryStatus === 'ready' && (
          <NewSaleWizardContent
            canOpenDeliveryDetails={canOpenDeliveryDetails}
            canOpenDetails={canOpenDetails}
            canViewAudit={canViewAudit}
            canSubmitCreate={canSubmitCreate}
            canSubmitEdit={canSubmitEdit}
            canConvertMergedToBill={canConvertMergedToBill}
            initialSale={editSale ?? null}
            permissionScopedSalesUkraineApi={permissionScopedSalesUkraineApi}
            prefill={prefill ?? null}
            onBusyChange={handleContentBusyChange}
            onClose={onClose}
            onCreated={onCreated}
            onRestoreSplit={restoreSplit}
            onVatDocuments={setVatDocuments}
          />
        )}
        {opened && splitRecoveryStatus === 'loading' && (
          <Center style={{ flex: 1 }}>
            <Loader aria-label={t('Відновлення розділених позицій')} />
          </Center>
        )}
        {opened && splitRecoveryStatus === 'failed' && (
          <Center p="md" style={{ flex: 1 }}>
            <Alert color="red" title={t('Не вдалося відновити розділені позиції')} w="min(520px, 100%)">
              <Stack className="app-compact-form" gap="sm">
                <Text size="sm">{splitRecoveryError}</Text>
                {splitRecoveryNeedsFile && (
                  <FileInput
                    clearable
                    label={t('Файл для повторної звірки')}
                    value={splitRecoveryFile}
                    onChange={setSplitRecoveryFile}
                  />
                )}
                <AppModalFooter>
                  <Button variant="default" onClick={onClose}>{t('Закрити без змін')}</Button>
                  {splitRecoveryNeedsManualConfirmation && (
                    <Button color="orange" onClick={confirmManualSplitDestination}>
                      {t('Продаж існує: не повертати позиції')}
                    </Button>
                  )}
                  <Button
                    disabled={splitRecoveryNeedsFile && !splitRecoveryFile}
                    onClick={() => void runAutomaticSplitRecovery(splitRecoveryFile)}
                  >
                    {t('Повторити')}
                  </Button>
                </AppModalFooter>
              </Stack>
            </Alert>
          </Center>
        )}
      </AppModal>

      {vatDocuments ? (
        <Suspense fallback={null}>
          <LazyWizardDownloadDocumentsModal result={vatDocuments} onClose={() => setVatDocuments(null)} />
        </Suspense>
      ) : null}
    </>
  )
}

function isSaleDocumentResult(value: unknown): value is SaleDocumentResult {
  return value !== null && typeof value === 'object' && 'isAcceptedToPacking' in value
}

const WIZARD_STEPS: { index: WizardStepIndex }[] = [{ index: 0 }, { index: 1 }, { index: 2 }]

function NewSaleWizardContent({
  canOpenDeliveryDetails,
  canOpenDetails,
  canViewAudit,
  canSubmitCreate,
  canSubmitEdit,
  canConvertMergedToBill,
  initialSale,
  permissionScopedSalesUkraineApi,
  prefill,
  onBusyChange,
  onClose,
  onCreated,
  onRestoreSplit,
  onVatDocuments,
}: {
  canOpenDeliveryDetails: boolean
  canOpenDetails: boolean
  canViewAudit: boolean
  canSubmitCreate: boolean
  canSubmitEdit: boolean
  canConvertMergedToBill: boolean
  initialSale?: SalesUkraineSale | null
  permissionScopedSalesUkraineApi: boolean
  prefill?: NewSaleWizardPrefill | null
  onBusyChange: (busy: boolean) => void
  onClose: () => void
  onCreated: () => void
  onRestoreSplit: () => Promise<WizardSplitRecoveryRunResult>
  onVatDocuments: (result: SaleDocumentResult) => void
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const [active, setActive] = useState(0)
  const [cartOpened, setCartOpened] = useState(Boolean(initialSale))
  const [permissionFlow, setPermissionFlow] = useState<'create' | 'edit'>(initialSale ? 'edit' : 'create')
  const [state, setState] = useState<NewSaleWizardState>(() => createNewSaleWizardInitialState(prefill))
  // Preserved across step switches so the client step can restore instantly on remount.
  const [selectedClient, setSelectedClient] = useState<Client | null>(() => prefill?.client ?? null)
  const [review, setReview] = useState<NewSaleReviewValue>(NEW_SALE_REVIEW_INITIAL)
  const [busy, setBusy, tryStartBusy] = useBusyState()
  const [reviewBusy, setReviewBusy] = useState(false)
  const [productsBusy, setProductsBusy] = useState(false)
  const [productsPending, setProductsPending] = useState(false)
  const productsBusyRef = useRef(false)
  const productsPendingRef = useRef(false)
  const stateRef = useRef(state)
  const [cartReloadCoordinator] = useState(createWizardCartReloadCoordinator)
  const [reloadGuard] = useState(createWizardAsyncGenerationGuard)
  const [navigationGuard] = useState(createWizardAsyncGenerationGuard)
  const [reassignOpen, setReassignOpen] = useState(false)
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false)
  const returnSaleRef = useRef<WizardReturnSale | null>(null)
  const splitItems = useWizardSplitOrderItems()
  const shellBusy = isWizardShellBusy(busy, productsBusy, reviewBusy)
  const loadCreateCurrentCart = permissionScopedSalesUkraineApi
    ? getSalesUkraineCreateCurrentCart
    : getCurrentSaleCart
  const loadPermissionFlowDetails = permissionScopedSalesUkraineApi
    ? permissionFlow === 'create'
      ? getSalesUkraineCreateDetails
      : getSalesUkraineEditDetails
    : getSaleById

  useLayoutEffect(() => {
    stateRef.current = state
  }, [state])

  const handleProductsBusyChange = useCallback(
    (next: boolean) => {
      productsBusyRef.current = next
      setProductsBusy(next)

      if (next) {
        onBusyChange(true)
      }
    },
    [onBusyChange],
  )

  const handleProductsPendingChange = useCallback((next: boolean) => {
    productsPendingRef.current = next
    setProductsPending(next)
  }, [])

  function isShellBusyNow(): boolean {
    return isWizardShellBusy(busy, productsBusyRef.current, reviewBusy)
  }

  function isNavigationBlockedNow(): boolean {
    return isShellBusyNow() || productsPendingRef.current
  }

  const restoreSplitBeforeAbandonment = useCallback(async (): Promise<boolean> => {
    if (!getWizardSplitRecovery()) {
      return true
    }

    setBusy(true)
    onBusyChange(true)

    try {
      const result = await onRestoreSplit()

      if (!result.succeeded) {
        notifications.show({
          autoClose: false,
          color: 'red',
          message: getWizardRequestErrorMessage(result.error, t('Не вдалося відновити розділені позиції')),
        })

        return false
      }

      if (result.sale && result.source) {
        const current = stateRef.current

        if (current.sale?.NetUid?.trim().toLowerCase() === result.source.saleNetUid) {
          const updated = { ...current, sale: result.sale }
          stateRef.current = updated
          setState(updated)

          if (result.source.origin === 'merged') {
            replaceWizardMergedOrderItems(result.source.saleNetUid, result.sale.Order?.OrderItems ?? [])
          }

          bumpWizardDebtRefresh()
        }
      }

      return true
    } finally {
      setBusy(false)
    }
  }, [onBusyChange, onRestoreSplit, setBusy, t])

  function invalidateCartReloads() {
    cartReloadCoordinator.invalidate()
    reloadGuard.invalidate()
    navigationGuard.invalidate()
  }

  async function closeWizard() {
    if (isShellBusyNow()) {
      return
    }

    if (!(await restoreSplitBeforeAbandonment())) {
      return
    }

    invalidateCartReloads()
    onClose()
  }

  // Clicking the close (X) icon or the step-0 "Скасувати" button now asks for confirmation,
  // mirroring the Esc behaviour inside the steps, instead of discarding the sale immediately.
  function requestExit() {
    if (!isShellBusyNow()) {
      setExitConfirmOpen(true)
    }
  }

  async function confirmExit() {
    return runActionOnce('confirmExit', async () => {
      if (isShellBusyNow()) {
        return
      }

      setExitConfirmOpen(false)
      await closeWizard()
    })
  }
  const reviewSubmitRef = useRef<(() => Promise<void>) | null>(null)

  const registerReviewSubmit = useCallback((submit: (() => Promise<void>) | null) => {
    reviewSubmitRef.current = submit
  }, [])

  useEffect(() => {
    clearWizardMergedSale()

    return () => {
      reloadGuard.invalidate()
      navigationGuard.invalidate()
    }
  }, [navigationGuard, reloadGuard])

  // Opened from the sales grid "Редагування" action: load the given sale and jump straight to
  // the products step (step 2) instead of starting at client selection.
  const editStartedRef = useRef(false)

  useEffect(() => {
    if (initialSale && !editStartedRef.current) {
      editStartedRef.current = true
      void openRegistrySale(initialSale)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Recommendation prefill can provide the resolved client and agreement for an immediate
  // cart seed. Other callers may still provide only clientNetId and use the client-step bootstrap.
  const prefillStartedRef = useRef(Boolean(!initialSale && prefill?.clientNetId))
  const prefillCartAppliedRef = useRef(false)

  useEffect(() => {
    if (!initialSale && prefill?.clientNetId && !prefillStartedRef.current) {
      prefillStartedRef.current = true
      const seeded = createNewSaleWizardInitialState(prefill)
      stateRef.current = seeded
      setState(seeded)
      setSelectedClient(prefill.client ?? null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!prefillStartedRef.current || prefillCartAppliedRef.current) {
      return
    }

    const products = (prefill?.products ?? []).filter((product) => (product.Id ?? 0) > 0 && product.NetUid)

    // Seed only while the wizard is still on the prefilled client — if the user picked
    // another client/agreement before the bootstrap resolved, do nothing.
    if (!prefill?.clientNetId || state.clientNetId !== prefill.clientNetId) {
      return
    }

    if (!state.agreementNetId || !products.length) {
      return
    }

    prefillCartAppliedRef.current = true
    void seedPrefillCart(state.agreementNetId, products)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.agreementNetId, state.clientNetId])

  async function seedPrefillCart(agreementNetId: string, products: SalesUkraineProduct[]) {
    const isCurrentTarget = () =>
      stateRef.current.agreementNetId === agreementNetId &&
      stateRef.current.clientNetId === prefill?.clientNetId
    const failedCodes: string[] = []

    setBusy(true)

    try {
      let sale = await loadCreateCurrentCart(agreementNetId)
      // The draft cart persists between wizard openings — skip products already in it
      // so reopening with the same selection does not duplicate order lines.
      const cartProductNetUids = new Set(
        (sale?.Order?.OrderItems ?? [])
          .filter((item) => !item.Deleted && item.Product?.NetUid)
          .map((item) => item.Product?.NetUid?.toLowerCase() || ''),
      )

      for (const product of products) {
        if (!isCurrentTarget()) {
          return
        }

        const productNetUid = product.NetUid?.toLowerCase() || ''

        if (!productNetUid || cartProductNetUids.has(productNetUid)) {
          continue
        }

        try {
          await addOrderItem(
            agreementNetId,
            sale?.NetUid ?? EMPTY_GUID,
            { Deleted: false, Id: 0, NetUid: EMPTY_GUID, Product: product, Qty: 1 },
            { operationId: createWizardOperationId() },
          )
          cartProductNetUids.add(productNetUid)
        } catch {
          failedCodes.push(product.VendorCode || productNetUid)
        }

        if (!sale?.NetUid) {
          sale = await loadCreateCurrentCart(agreementNetId)
        }
      }
    } catch (seedError) {
      notifications.show({
        color: 'red',
        message: seedError instanceof Error ? t(seedError.message) : t('Не вдалося додати товар'),
      })
    } finally {
      setBusy(false)
    }

    if (failedCodes.length) {
      notifications.show({
        color: 'red',
        message: `${t('Не вдалося додати товар')}: ${failedCodes.join(', ')}`,
      })
    }

    if (isCurrentTarget()) {
      await goToProducts()
    }
  }

  useLayoutEffect(() => {
    onBusyChange(shellBusy)
  }, [onBusyChange, shellBusy])

  useEffect(() => () => onBusyChange(false), [onBusyChange])

  useEffect(() => {
    initializeWizardKeyboard(active as WizardStepIndex)
  }, [active])

  async function reloadCart(): Promise<SalesUkraineSale | null> {
    const requestState = stateRef.current
    const netId = requestState.sale?.NetUid
    const agreementNetId = requestState.agreementNetId
    const context = getWizardMutationContextKey(agreementNetId, netId)

    return cartReloadCoordinator.run(context, async () => {
      const token = reloadGuard.begin(context)
      let next: SalesUkraineSale | null

      try {
        next = netId
          ? await loadPermissionFlowDetails(netId, token.signal)
          : agreementNetId
            ? await loadCreateCurrentCart(agreementNetId, token.signal)
            : null
      } catch (loadError) {
        if (token.signal.aborted) {
          return null
        }

        throw loadError
      }

      const currentContext = getWizardMutationContextKey(
        stateRef.current.agreementNetId,
        stateRef.current.sale?.NetUid,
      )

      if (!reloadGuard.isCurrent(token, currentContext)) {
        return null
      }

      if (netId) {
        if (next) {
          const merged = getWizardMergedSale()

          if (merged?.netUid === netId) {
            replaceWizardMergedOrderItems(netId, next.Order?.OrderItems ?? [])
          }

          const current = stateRef.current
          const updateContext = getWizardMutationContextKey(current.agreementNetId, current.sale?.NetUid)

          if (!reloadGuard.isCurrent(token, updateContext) || current.sale?.NetUid !== netId) {
            return null
          }

          const updated = { ...current, sale: reuseSaleSnapshot(current.sale, next) }
          stateRef.current = updated
          setState(updated)
          bumpWizardDebtRefresh()
        }

        return next
      }

      if (!agreementNetId) {
        return null
      }

      if (next?.NetUid) {
        const current = stateRef.current
        const updateContext = getWizardMutationContextKey(current.agreementNetId, current.sale?.NetUid)

        if (!reloadGuard.isCurrent(token, updateContext) || current.agreementNetId !== agreementNetId) {
          return null
        }

        const updated = { ...current, sale: reuseSaleSnapshot(current.sale, next) }
        stateRef.current = updated
        setState(updated)
        bumpWizardDebtRefresh()
      }

      return next
    })
  }

  async function goToProducts() {
    if (!canAdvanceToProducts(state) || !state.agreementNetId) {
      return
    }

    const agreementNetId = state.agreementNetId
    const remembered = returnSaleRef.current
    const sameAgreement = Boolean(remembered) && isSameWizardNetUid(remembered?.agreementNetId, agreementNetId)
    returnSaleRef.current = null

    if (remembered && sameAgreement && remembered.flow === 'edit') {
      if (!(await openRegistrySale(remembered.sale))) {
        returnSaleRef.current = remembered
      }

      return
    }

    setPermissionFlow('create')
    invalidateCartReloads()
    const token = navigationGuard.begin(`products:${agreementNetId.toLowerCase()}`)
    setBusy(true)

    try {
      const cart = await loadCreateCurrentCart(agreementNetId, token.signal)

      if (
        !navigationGuard.isCurrent(token, token.context) ||
        stateRef.current.agreementNetId !== agreementNetId
      ) {
        return
      }

      clearWizardMergedSale()
      const updated = { ...stateRef.current, sale: cart?.NetUid ? cart : null }
      stateRef.current = updated
      setState(updated)
      bumpWizardDebtRefresh()
      setActive(1)

      if (remembered && !sameAgreement) {
        notifications.show({
          color: 'blue',
          message: cart?.NetUid
            ? t('Клієнта або договір змінено: відкрито поточний рахунок за вибраним договором')
            : t('Клієнта або договір змінено: рахунок за вибраним договором буде створено з першим товаром'),
        })
      } else if (remembered && !isSameWizardNetUid(cart?.NetUid, remembered.sale.NetUid)) {
        notifications.show({
          color: 'orange',
          message: cart?.NetUid
            ? t('Попередній рахунок більше не є поточним за цим договором: відкрито актуальний рахунок')
            : t('Попередній рахунок більше не є поточним за цим договором: новий буде створено з першим товаром'),
        })
      }
    } catch (loadError) {
      if (token.signal.aborted || !navigationGuard.isCurrent(token, token.context)) {
        return
      }

      returnSaleRef.current = remembered
      notifications.show({
        autoClose: 10_000,
        color: 'red',
        id: 'new-sale-wizard-cart-load',
        title: t('Рахунок не завантажено'),
        message: `${getWizardRequestErrorMessage(loadError, t('Не вдалося виконати запит'))}. ${t('Натисніть «Далі», щоб повторити')}`,
      })
    } finally {
      if (navigationGuard.isCurrent(token, token.context)) {
        setBusy(false)
      }
    }
  }

  async function openRegistrySale(sale: SalesUkraineSale): Promise<boolean> {
    if (!(await restoreSplitBeforeAbandonment())) {
      return false
    }

    const agreement = sale.ClientAgreement ?? null
    const targetNetUid = sale.NetUid ?? ''

    invalidateCartReloads()
    const token = navigationGuard.begin(`registry:${targetNetUid.toLowerCase()}`)
    setBusy(true)

    try {
      const fresh = sale.NetUid
        ? await (permissionScopedSalesUkraineApi ? getSalesUkraineEditDetails : getSaleById)(
            sale.NetUid,
            token.signal,
          )
        : null

      if (!navigationGuard.isCurrent(token, token.context)) {
        return false
      }

      const next = requireHydratedWizardSale(fresh)

      clearWizardMergedSale()
      setReview(NEW_SALE_REVIEW_INITIAL)
      setPermissionFlow('edit')
      const current = stateRef.current
      const updated = {
        ...current,
        agreement: agreement ?? current.agreement,
        agreementNetId: agreement?.NetUid ?? current.agreementNetId,
        clientNetId: next.ClientAgreement?.Client?.NetUid ?? agreement?.Client?.NetUid ?? current.clientNetId,
        sale: next,
      }
      stateRef.current = updated
      setState(updated)
      bumpWizardDebtRefresh()
      setActive(1)

      return true
    } catch (loadError) {
      if (token.signal.aborted || !navigationGuard.isCurrent(token, token.context)) {
        return false
      }

      notifications.show({
        color: 'red',
        message: loadError instanceof Error ? t(loadError.message) : t('Не вдалося виконати запит'),
      })

      return false
    } finally {
      if (navigationGuard.isCurrent(token, token.context)) {
        setBusy(false)
      }
    }
  }

  async function openMergedSaleEdit(sale: SalesUkraineSale, unionSale: SalesUkraineSale | null) {
    if (!(await restoreSplitBeforeAbandonment())) {
      return
    }

    const agreement = unionSale?.ClientAgreement ?? null
    const targetNetUid = sale.NetUid ?? ''

    invalidateCartReloads()
    const token = navigationGuard.begin(`merged-edit:${targetNetUid.toLowerCase()}`)
    setBusy(true)

    try {
      const fresh = sale.NetUid
        ? await (permissionScopedSalesUkraineApi ? getSalesUkraineEditDetails : getSaleById)(
            sale.NetUid,
            token.signal,
          )
        : null

      if (!navigationGuard.isCurrent(token, token.context)) {
        return
      }

      const next = requireHydratedWizardSale(fresh)

      setPermissionFlow('edit')
      setReview(NEW_SALE_REVIEW_INITIAL)
      const current = stateRef.current
      const updated = {
        ...current,
        agreement: agreement ?? current.agreement,
        agreementNetId: agreement?.NetUid ?? current.agreementNetId,
        sale: next,
      }
      stateRef.current = updated
      setState(updated)
      setWizardMergedSale(
        sale.NetUid ? { netUid: sale.NetUid, orderItems: next.Order?.OrderItems ?? [], unionSale } : null,
      )
      bumpWizardDebtRefresh()
      setActive(1)
    } catch (loadError) {
      if (token.signal.aborted || !navigationGuard.isCurrent(token, token.context)) {
        return
      }

      notifications.show({
        color: 'red',
        message: loadError instanceof Error ? t(loadError.message) : t('Не вдалося виконати запит'),
      })
    } finally {
      if (navigationGuard.isCurrent(token, token.context)) {
        setBusy(false)
      }
    }
  }

  async function openMergedSaleInvoice(sale: SalesUkraineSale, unionSale: SalesUkraineSale | null) {
    if (!(await restoreSplitBeforeAbandonment())) {
      return
    }

    const agreement = unionSale?.ClientAgreement ?? null

    invalidateCartReloads()
    setPermissionFlow('edit')
    setReview(NEW_SALE_REVIEW_INITIAL)
    setState((current) => ({
      ...current,
      agreement: agreement ?? current.agreement,
      agreementNetId: agreement?.NetUid ?? current.agreementNetId,
      sale,
    }))
    setWizardMergedSale(sale.NetUid ? { netUid: sale.NetUid, orderItems: sale.Order?.OrderItems ?? [], unionSale: null } : null)
    bumpWizardDebtRefresh()
    setActive(2)
  }

  async function startMergedMainClientSale(unionSale: SalesUkraineSale) {
    if (!(await restoreSplitBeforeAbandonment())) {
      return
    }

    const agreement = unionSale.ClientAgreement ?? null

    invalidateCartReloads()
    setPermissionFlow('create')
    clearWizardMergedSale()
    setReview(NEW_SALE_REVIEW_INITIAL)
    setState((current) => ({
      ...current,
      agreement: agreement ?? current.agreement,
      agreementNetId: agreement?.NetUid ?? current.agreementNetId,
      sale: null,
    }))
    bumpWizardDebtRefresh()
    setActive(1)
  }

  async function goToClients() {
    if (!(await restoreSplitBeforeAbandonment())) {
      return
    }

    const leaving = stateRef.current
    returnSaleRef.current = leaving.sale?.NetUid && !getWizardMergedSale()
      ? { agreementNetId: leaving.agreementNetId, flow: permissionFlow, sale: leaving.sale }
      : null
    invalidateCartReloads()
    setPermissionFlow('create')
    clearWizardMergedSale()
    setReview(NEW_SALE_REVIEW_INITIAL)
    setState((current) => ({ ...current, sale: null }))
    setActive(0)
  }

  function goToReview() {
    if (canAdvanceToReview(state)) {
      invalidateCartReloads()
      setActive(2)
    }
  }

  function explainMissingSale() {
    notifications.show(active === 1
      ? {
          color: 'orange',
          id: 'new-sale-wizard-missing-sale',
          message: t('Додайте товар у кошик: рахунок створюється з першою позицією'),
        }
      : {
          color: 'red',
          id: 'new-sale-wizard-missing-sale',
          message: t('Потрібно створити рахунок, або вибрати рахунок'),
        })
  }

  function handleReviewSaved(savedSale: SalesUkraineSale | null) {
    const current = stateRef.current

    if (savedSale) {
      const updated = { ...current, sale: savedSale }
      stateRef.current = updated
      setState(updated)
      setReview((currentReview) => ({
        ...currentReview,
        hasOwnTtn: Boolean(savedSale.CustomersOwnTtn),
        ttnFile: null,
        ttnNumber: savedSale.CustomersOwnTtn?.Number || currentReview.ttnNumber,
      }))
    }

    void reloadCart()
      .then((refreshedSale) => {
        if (refreshedSale) {
          setReview((currentReview) => ({
            ...currentReview,
            hasOwnTtn: Boolean(refreshedSale.CustomersOwnTtn),
            ttnFile: null,
            ttnNumber: refreshedSale.CustomersOwnTtn?.Number || currentReview.ttnNumber,
          }))
        }
      })
      .catch((loadError: unknown) => {
        notifications.show({
          color: 'orange',
          message: loadError instanceof Error
            ? t(loadError.message)
            : t('Зміни збережено, але не вдалося оновити дані продажу'),
        })
      })
  }

  async function handleNext() {
    if (isNavigationBlockedNow()) {
      return
    }

    if (active === 0) {
      await goToProducts()
    } else if (active === 1) {
      goToReview()
    } else {
      const submit = reviewSubmitRef.current

      if (!submit) {
        return
      }

      if (!tryStartBusy()) {
        return
      }

      try {
        await submit()
      } finally {
        setBusy(false)
      }
    }
  }

  function onStepClick(index: number) {
    if (isNavigationBlockedNow()) {
      return
    }

    if (index < active) {
      if (index === 0) {
        void goToClients()
      } else {
        invalidateCartReloads()
        setActive(index)
      }

      return
    }

    if (index === 1) {
      void goToProducts()
    } else if (index === 2) {
      if (canAdvanceToReview(state)) {
        goToReview()
      } else if (canAdvanceToProducts(state)) {
        explainMissingSale()
      }
    }
  }

  const nextDisabled =
    shellBusy || productsPending ||
    (active === 0 && !canAdvanceToProducts(state)) ||
    (active === 1 && getCartItemCount(state.sale) === 0)
  const nextLabel = active === 2 ? t('Створити продаж') : t('Далі')
  const productsCart = useMemo<SalesUkraineSale>(
    () => state.sale ?? {
      ClientAgreement: state.agreement ? omitDocumentaryAgreementRead(state.agreement) : undefined,
      IsVatSale: Boolean(state.agreement?.Agreement?.WithVATAccounting),
      NetUid: EMPTY_GUID,
    },
    [state.agreement, state.sale],
  )

  function handleRootKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const helpTarget = event.target instanceof Element ? event.target.closest('[data-wizard-keyboard-help]') : null
    if (helpTarget && (
      helpTarget.getAttribute('role') === 'dialog' ||
      helpTarget.getAttribute('aria-expanded') === 'true' ||
      event.key === 'Enter' || event.key === ' '
    )) return

    if (productsBusyRef.current) {
      event.preventDefault()

      return
    }

    if (reassignOpen) {
      return
    }

    // Alt+1/2/3 step navigation is handled globally on the document so it works
    // regardless of which element (or none) currently holds focus.
    if (event.altKey) {
      return
    }

    if (event.key === 'F1') {
      event.preventDefault()
      event.stopPropagation()

      return
    }

    if (event.key === 'F2' || event.key === 'F3') {
      dispatchWizardKey(event)
      event.preventDefault()
      event.stopPropagation()

      return
    }

    if (dispatchWizardKey(event)) {
      return
    }

    if (event.ctrlKey && event.key === 'Enter' && !nextDisabled) {
      void handleNext()
    }
  }

  // Keep the latest shortcut handler in a ref so the document listener (registered once)
  // always runs against fresh state without re-binding on every render.
  const altNavigationRef = useRef<(event: KeyboardEvent) => void>(() => {})

  useEffect(() => {
    altNavigationRef.current = (event: KeyboardEvent) => {
      if (reassignOpen || exitConfirmOpen || !event.altKey) {
        return
      }

      if (event.code === 'Digit1') {
        event.preventDefault()

        if (!isNavigationBlockedNow()) {
          void goToClients()
        }
      } else if (event.code === 'Digit2') {
        event.preventDefault()

        if (!isNavigationBlockedNow() && canAdvanceToProducts(state)) {
          if (active > 1) {
            invalidateCartReloads()
            setActive(1)
          } else {
            void goToProducts()
          }
        }
      } else if (event.code === 'Digit3') {
        event.preventDefault()

        if (!isNavigationBlockedNow() && canAdvanceToProducts(state)) {
          if (canAdvanceToReview(state)) {
            goToReview()
          } else {
            explainMissingSale()
          }
        }
      }
    }
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent) => altNavigationRef.current(event)
    document.addEventListener('keydown', listener)

    return () => document.removeEventListener('keydown', listener)
  }, [])

  const withVatAccounting = Boolean(state.agreement?.Agreement?.WithVATAccounting ?? state.sale?.ClientAgreement?.Agreement?.WithVATAccounting)
  const wizardClient = selectedClient ?? state.sale?.ClientAgreement?.Client ?? state.agreement?.Client ?? null
  const wizardHeaderClose = (
    <ActionIcon aria-label={t('Закрити')} color="gray" disabled={shellBusy} size="lg" variant="subtle" onClick={requestExit}>
      <X size={20} />
    </ActionIcon>
  )
  const onSaleReassigned = useCallback((movedSale: SalesUkraineSale | null) => {
    reloadGuard.invalidate()
    returnSaleRef.current = null
    clearWizardMergedSale()
    setState((current) => ({ ...current, sale: movedSale ?? current.sale }))
    bumpWizardDebtRefresh()
    setActive(0)
  }, [reloadGuard])

  // Memoized: this element is passed into every step — rebuilding it each host
  // render re-rendered the 490-line WizardSaleHeader (and the receiving step)
  // on every keystroke that touched host state.
  const wizardHeaderTools = useMemo(
    () => (
      <Group gap={8} justify="flex-end" wrap="nowrap">
        <WizardSaleHeader
          clientNetId={state.clientNetId}
          hideAgreementsAction
          mode="inline"
          permissionFlow={permissionFlow}
          reassignDisabled={shellBusy || productsPending || splitItems.length > 0 || Boolean(getWizardSplitRecovery())}
          sale={state.sale}
          withVatAccounting={withVatAccounting}
          onReassignOpenChange={setReassignOpen}
          onSaleReassigned={onSaleReassigned}
        />
      </Group>
    ),
    [onSaleReassigned, permissionFlow, productsPending, shellBusy, splitItems.length, state.clientNetId, state.sale, withVatAccounting],
  )

  return (
    <Box
      aria-label={t('Майстер нової продажі')}
      className="new-sale-wizard-frame"
      role="group"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
      onKeyDown={handleRootKeyDown}
    >
      <Box className="new-sale-wizard-frame-close">{wizardHeaderClose}</Box>
      {active === 2 && (
        <WizardClientHeroHeader
          activeAgreementNetId={state.agreementNetId}
          client={wizardClient}
          clientNetId={state.clientNetId}
          headerTools={wizardHeaderTools}
          permissionFlow={permissionFlow}
        />
      )}

      <Box
        className="new-sale-wizard-stage"
        style={{
          overflow: active === 0 ? 'visible' : active === 1 ? 'hidden' : 'auto',
        }}
      >
        {active === 0 && (
          <NewSaleClientStep
            canConvertMergedToBill={canConvertMergedToBill}
            canEdit={canSubmitEdit}
            canOpenDeliveryDetails={canOpenDeliveryDetails}
            canOpenDetails={canOpenDetails}
            canViewAudit={canViewAudit}
            clientNetId={state.clientNetId}
            headerTools={wizardHeaderTools}
            initialAgreementNetId={state.agreementNetId}
            initialClient={selectedClient}
            permissionFlow={permissionFlow}
            permissionScopedSalesUkraineApi={permissionScopedSalesUkraineApi}
            onClientResolved={setSelectedClient}
            onAgreementChange={(agreementNetId, agreement) => {
              invalidateCartReloads()
              clearWizardMergedSale()
              setReview(NEW_SALE_REVIEW_INITIAL)
              // Bail on no-change: returning the same object skips the host re-render.
              setState((current) =>
                current.agreementNetId === agreementNetId && current.agreement === agreement
                  ? current
                  : { ...current, agreement, agreementNetId },
              )
            }}
            onClientChange={(clientNetId) => {
              invalidateCartReloads()
              clearWizardMergedSale()
              setReview(NEW_SALE_REVIEW_INITIAL)
              setState((current) => (current.clientNetId === clientNetId ? current : { ...current, clientNetId }))
            }}
            onCreateMergedMainClientSale={(sale) => void startMergedMainClientSale(sale)}
            onEditMergedSale={(sale, unionSale) => void openMergedSaleEdit(sale, unionSale)}
            onInvoiceMergedSale={(sale, unionSale) => void openMergedSaleInvoice(sale, unionSale)}
            onOpenSale={openRegistrySale}
            onRequestClose={requestExit}
          />
        )}
        {active === 1 && (
          <Suspense fallback={null}>
            <LazyNewSaleProductsStep
              agreementNetId={state.agreementNetId}
              cartOpened={cartOpened}
              client={wizardClient}
              clientNetId={state.clientNetId}
              permissionFlow={permissionFlow}
              headerTools={wizardHeaderTools}
              sale={productsCart}
              onBusyChange={handleProductsBusyChange}
              onCartChanged={reloadCart}
              onCartOpenedChange={setCartOpened}
              onPendingMutationChange={handleProductsPendingChange}
              onRequestClose={requestExit}
              onRestoreSplitItems={restoreSplitBeforeAbandonment}
            />
          </Suspense>
        )}
        {active === 2 && (
          <Suspense fallback={null}>
            <LazyNewSaleReviewStep
              canSubmit={permissionFlow === 'create' ? canSubmitCreate : canSubmitEdit}
              canConvertMergedToBill={canConvertMergedToBill}
              submitDeniedReason={permissionFlow === 'create'
                ? t('Недостатньо прав для створення продажу')
                : t('Недостатньо прав для редагування продажу')}
              submitFlow={permissionFlow}
              clientNetId={state.clientNetId}
              sale={state.sale}
              value={review}
              onBusyChange={setReviewBusy}
              onChange={(patch) => setReview((current) => ({ ...current, ...patch }))}
              onClose={() => void closeWizard()}
              onCreated={() => {
                invalidateCartReloads()
                onCreated()
              }}
              onSaved={handleReviewSaved}
              onMergedSubmitted={() => void goToClients()}
              onRegisterSubmit={registerReviewSubmit}
              onRequestClose={requestExit}
              onVatDocuments={onVatDocuments}
              withVatAccounting={withVatAccounting}
            />
          </Suspense>
        )}
      </Box>

      <Box className="new-sale-wizard-footer">
        <Suspense fallback={null}>
          <LazyWizardKeyboardHelp />
        </Suspense>

        <Group component="nav" aria-label={t('Етапи продажу')} className="new-sale-wizard-step-list" gap={4} justify="center" wrap="nowrap">
          {WIZARD_STEPS.map((step, index) => {
            const title = t(WIZARD_STEP_TITLES[step.index])
            const isActive = index === active
            const isDone = index < active

            return (
              <Fragment key={step.index}>
              <UnstyledButton
                type="button"
                aria-current={isActive ? 'step' : undefined}
                aria-label={title}
                className={`new-sale-wizard-step ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                onClick={() => onStepClick(index)}
              >
                {isDone && <Check size={15} aria-hidden="true" />}
                <span className="new-sale-wizard-step__label">{title}</span>
              </UnstyledButton>
              {index < WIZARD_STEPS.length - 1 && <ChevronRight className="new-sale-wizard-step-separator" size={14} aria-hidden="true" />}
              </Fragment>
            )
          })}
        </Group>

        {active !== 2 ? (
          <Group className="new-sale-wizard-footer__actions" gap="xs" justify="flex-end" wrap="nowrap">
            <Button
              className="new-sale-wizard-footer__button"
              color="gray"
              disabled={shellBusy || productsPending}
              variant="default"
              onClick={active === 0 ? requestExit : active === 1 ? () => void goToClients() : () => setActive(1)}
            >
              {active === 0 ? t('Скасувати') : t('Назад')}
            </Button>
            <Button
              className="new-sale-wizard-footer__button"
              color={CREATE_ACTION_COLOR}
              disabled={nextDisabled}
              loading={busy}
              rightSection={<ArrowRight size={16} aria-hidden="true" />}
              onClick={handleNext}
            >
              {nextLabel}
            </Button>
          </Group>
        ) : (
          <Box className="new-sale-wizard-footer__actions" aria-hidden="true" />
        )}
      </Box>

      {exitConfirmOpen ? (
        <WizardConfirmModal
          busy={shellBusy}
          message={t('Закрити вікно?')}
          opened={exitConfirmOpen}
          onCancel={() => setExitConfirmOpen(false)}
          onConfirm={() => void confirmExit()}
        />
      ) : null}
    </Box>
  )
}
