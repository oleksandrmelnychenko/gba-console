import { Alert, Badge, Button, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, FileDown, RefreshCw, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { ToolbarDateRangeFilter } from '../../../shared/ui/ToolbarDateRangeFilter'
import { upgradeHttpToHttps } from '../../../shared/url/upgradeHttpToHttps'
import {
  ReconciledSaleJsonMutationPayloadChangedError,
  usePersistentSaleJsonMutationRunner,
} from '../../sales-ukraine/usePersistentSaleJsonMutation'
import {
  type AutoShipmentListParams,
  carryOutShipmentList,
  getAutoShipmentList,
  getShipmentCreatePageDocument,
  getShipmentListById,
  getShipmentTransportersByType,
  getShipmentTransporterTypes,
  type ShipmentSaleCommentMutation,
  updateDeliveryRecipient,
  updateDeliveryRecipientAddress,
  updateSaleComment,
  updateShipmentList,
} from '../api/shipmentsApi'
import {
  applyShipmentQtyPlacesEdits,
  buildShipmentCarryOutPayload,
} from '../shipmentQtyPlaces'
import type {
  ShipmentDeliveryRecipient,
  ShipmentDeliveryRecipientAddress,
  ShipmentList,
  ShipmentListItem,
  ShipmentTransporter,
  ShipmentTransporterType,
} from '../shipmentTypes'
import type { WarehouseUkraineExportDocument } from '../types'
import { displayValue, formatDateTime, getDateShiftedByDays, toDateTimeQuery } from './dateHelpers'
import { hasWarehouseDocumentUrl } from './openWarehouseDocument'
import { EditableTextValue, ShipmentSharedModals } from './ShipmentSharedModals'
import {
  type ActiveModal,
  buildIndexMap,
  DEFAULT_SHIPMENT_LOOKBACK_DAYS,
  type FilterDraft,
  getAddressInfo,
  getCashOnDelivery,
  getCashOnDeliveryAmount,
  getClientName,
  getFilterError,
  getRecipientInfo,
  getResponsible,
  getRowId,
  getTtnNumber,
  getTtnPath,
  isRecipientAddressReadOnly,
  isShipmentCarryOutTarget,
  type ShipmentListUpdateRequest,
  TABLE_DEFAULT_LAYOUT,
  toTransporterOptions,
  type WarehouseShipmentPermissions,
} from './shipmentsHelpers'

// Auto-panel («Підбір») filter/selection carried across the panel's unmount (toggle + carry-out).
let lastAutoShipmentFilters: FilterDraft | null = null
let lastAutoShipmentTypeNetId: string | null = null
let lastAutoShipmentTransporterNetId: string | null = null
const autoShipmentLoadsInFlight = new Map<string, Promise<void>>()

function runAfterAutoShipmentLoadInFlight<TResult>(
  context: string,
  load: () => Promise<TResult>,
): Promise<TResult> {
  const inFlight = autoShipmentLoadsInFlight.get(context)
  const current = inFlight ? inFlight.then(load) : load()
  const settled = current.then(
    () => undefined,
    () => undefined,
  )

  autoShipmentLoadsInFlight.set(context, settled)
  void settled.then(() => {
    if (autoShipmentLoadsInFlight.get(context) === settled) {
      autoShipmentLoadsInFlight.delete(context)
    }
  })

  return current
}

type ShipmentsTabModelOptions = {
  canCarryOut: boolean
  canEdit: boolean
  canPrintShipment: boolean
  onCarriedOut?: () => void
}

function useShipmentsTabModel({
  canCarryOut,
  canEdit,
  canPrintShipment,
  onCarriedOut,
}: ShipmentsTabModelOptions) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const runRecipientMutation = usePersistentSaleJsonMutationRunner('sale-recipient')
  const runRecipientAddressMutation = usePersistentSaleJsonMutationRunner('sale-recipient-address')
  const runCommentMutation = usePersistentSaleJsonMutationRunner('sale-comment')
  const runAutoShipmentMutation = usePersistentSaleJsonMutationRunner('shipment-list-auto')
  const runShipmentDocumentMutation = usePersistentSaleJsonMutationRunner(
    'shipment-list-document-create',
  )
  const runShipmentListMutation = usePersistentSaleJsonMutationRunner('shipment-list-update')
  const initialFilters = useMemo<FilterDraft>(
    () =>
      lastAutoShipmentFilters ?? {
        from: getDateShiftedByDays(-DEFAULT_SHIPMENT_LOOKBACK_DAYS),
        to: getDateShiftedByDays(0),
      },
    [],
  )
  const [filterDraft, setFilterDraft] = useValueState<FilterDraft>(initialFilters)
  const [transporterTypes, setTransporterTypes] = useValueState<ShipmentTransporterType[]>([])
  const [selectedTypeNetId, setSelectedTypeNetId] = useValueState<string | null>(
    lastAutoShipmentTypeNetId,
  )
  const [transporters, setTransporters] = useValueState<ShipmentTransporter[]>([])
  const [loadedTypeNetId, setLoadedTypeNetId] = useValueState<string | null>(null)
  const [selectedTransporterNetId, setSelectedTransporterNetId] = useValueState<string | null>(
    lastAutoShipmentTransporterNetId,
  )

  // The auto («Підбір») panel unmounts on every Усі↔Підбір toggle and after carry-out, so persist
  // its date window + transporter selection module-scoped (mirrors legacy's in-memory store; lost
  // on hard reload, like legacy).
  useEffect(() => {
    lastAutoShipmentFilters = filterDraft
  }, [filterDraft])
  useEffect(() => {
    lastAutoShipmentTypeNetId = selectedTypeNetId
  }, [selectedTypeNetId])
  useEffect(() => {
    lastAutoShipmentTransporterNetId = selectedTransporterNetId
  }, [selectedTransporterNetId])

  const [shipmentList, setShipmentList] = useValueState<ShipmentList>({ ShipmentListItems: [] })
  const [qtyEdits, setQtyEdits] = useValueState<Record<string, string>>({})
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [activeModal, setActiveModal] = useState<ActiveModal>(null)
  const [confirmCarryOut, setConfirmCarryOut] = useState(false)
  const [docOpened, setDocOpened] = useState(false)
  const [docLoading, setDocLoading] = useState(false)
  const [docError, setDocError] = useState<string | null>(null)
  const [printDoc, setPrintDoc] = useState<WarehouseUkraineExportDocument | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const filterError = getFilterError(filterDraft.from, filterDraft.to)
  const items = shipmentList.ShipmentListItems
  const itemIndexMap = useMemo(() => buildIndexMap(items), [items])
  const canEditShipment = canEdit && !shipmentList.IsSent && !isSaving

  useEffect(() => {
    let cancelled = false

    async function loadTypes() {
      try {
        const types = await getShipmentTransporterTypes()

        if (cancelled) {
          return
        }

        setTransporterTypes(types)
        setSelectedTypeNetId((current) => {
          if (current && types.some((type) => type.NetUid === current)) {
            return current
          }

          return types[0]?.NetUid || null
        })

        if (types.length === 0) {
          setTransporters([])
          setLoadedTypeNetId(null)
          setSelectedTransporterNetId(null)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      }
    }

    void loadTypes()

    return () => {
      cancelled = true
    }
  }, [
    setError,
    setLoadedTypeNetId,
    setSelectedTransporterNetId,
    setSelectedTypeNetId,
    setTransporters,
    setTransporterTypes,
    t,
  ])

  useEffect(() => {
    if (!selectedTypeNetId) {
      return
    }

    let cancelled = false

    async function loadTransporters(typeNetId: string) {
      try {
        const result = await getShipmentTransportersByType(typeNetId)

        if (cancelled) {
          return
        }

        setTransporters(result)
        setLoadedTypeNetId(typeNetId)
        setSelectedTransporterNetId((current) => {
          if (current && result.some((item) => item.NetUid === current)) {
            return current
          }

          return result[0]?.NetUid || null
        })
      } catch (loadError) {
        if (!cancelled) {
          setTransporters([])
          setLoadedTypeNetId(typeNetId)
          setSelectedTransporterNetId(null)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      }
    }

    void loadTransporters(selectedTypeNetId)

    return () => {
      cancelled = true
    }
  }, [selectedTypeNetId, setError, setLoadedTypeNetId, setSelectedTransporterNetId, setTransporters, t])

  const isTransporterReady = useMemo(
    () =>
      Boolean(
        selectedTypeNetId &&
          loadedTypeNetId === selectedTypeNetId &&
          selectedTransporterNetId &&
          transporters.some((item) => item.NetUid === selectedTransporterNetId),
      ),
    [loadedTypeNetId, selectedTransporterNetId, selectedTypeNetId, transporters],
  )

  useEffect(() => {
    if (!isTransporterReady || !selectedTransporterNetId || filterError) {
      setShipmentList({ ShipmentListItems: [] })

      return
    }

    let cancelled = false
    const transporterNetId = selectedTransporterNetId
    const from = filterDraft.from
    const to = filterDraft.to

    async function loadList() {
      setLoading(true)
      setError(null)

      try {
        const request: AutoShipmentListParams = { transporterNetId, from, to }
        const context = `shipment-list-auto:${transporterNetId}:${from}:${to}`
        const attempt = await runAfterAutoShipmentLoadInFlight(context, async () =>
          cancelled
            ? null
            : runAutoShipmentMutation<AutoShipmentListParams, ShipmentList>(
                context,
                request,
                (payload, operation) => getAutoShipmentList(payload, operation),
              ),
        )

        if (!attempt) {
          return
        }

        if (!attempt.completed) {
          throw attempt.error
        }

        if (!cancelled) {
          setShipmentList(attempt.result)
          setQtyEdits({})
        }
      } catch (loadError) {
        if (!cancelled) {
          setShipmentList({ ShipmentListItems: [] })
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadList()

    return () => {
      cancelled = true
    }
  }, [
    isTransporterReady,
    selectedTransporterNetId,
    filterDraft.from,
    filterDraft.to,
    filterError,
    reloadKey,
    runAutoShipmentMutation,
    setError,
    setLoading,
    setQtyEdits,
    setShipmentList,
    t,
  ])

  function changeSelectedTypeNetId(nextTypeNetId: string | null) {
    if (nextTypeNetId === selectedTypeNetId) {
      return
    }

    setSelectedTypeNetId(nextTypeNetId)
    setTransporters([])
    setLoadedTypeNetId(null)
    setSelectedTransporterNetId(null)
  }

  function refreshList() {
    reload()
  }

  function resetFilters() {
    setFilterDraft(initialFilters)
    setQtyEdits({})
    refreshList()
  }

  function commitQtyPlaces(item: ShipmentListItem, rowId: string, persistImmediately = true) {
    if (!canEditShipment) {
      return
    }

    const draft = qtyEdits[rowId]

    if (draft === undefined) {
      return
    }

    const parsed = Number.parseInt(draft, 10)

    if (!Number.isFinite(parsed)) {
      return
    }

    if (parsed < 0) {
      setError(t('Кількість місць не може бути від’ємною'))
      return
    }

    if (parsed === item.QtyPlaces) {
      return
    }

    const nextShipmentList = applyShipmentQtyPlacesEdits(shipmentList, { [rowId]: draft })

    setShipmentList(nextShipmentList)

    // Clicking «Провести і закрити» blurs the quantity input before the click handler runs.
    // Keep that path atomic: carryOut sends the edited quantity and IsSent together instead of
    // racing an automatic blur-save against a second update with the same concurrency token.
    if (persistImmediately) {
      void saveShipmentList(nextShipmentList)
    }
  }

  async function saveShipmentList(nextShipmentList = shipmentList) {
    if (!canEditShipment) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const request: ShipmentListUpdateRequest = {
        shipmentList: nextShipmentList,
        window: {
          from: toDateTimeQuery(filterDraft.from, 'start'),
          to: toDateTimeQuery(filterDraft.to, 'end'),
        },
      }
      const attempt = await runShipmentListMutation<ShipmentListUpdateRequest, ShipmentList>(
        `shipment-list-update:${nextShipmentList.NetUid ?? nextShipmentList.Id ?? 'unknown'}`,
        request,
        (payload, operation) => updateShipmentList(payload.shipmentList, operation, payload.window),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      setShipmentList(attempt.result)
      setQtyEdits({})
      refreshList()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function carryOut() {
    const shipmentListNetUid = shipmentList.NetUid

    if (!canCarryOut || !shipmentListNetUid || shipmentList.IsSent || items.length === 0) {
      setConfirmCarryOut(false)
      return
    }

    setConfirmCarryOut(false)
    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextShipmentList = buildShipmentCarryOutPayload(shipmentList, qtyEdits)
      const request: ShipmentListUpdateRequest = {
        shipmentList: nextShipmentList,
        window: {
          from: toDateTimeQuery(filterDraft.from, 'start'),
          to: toDateTimeQuery(filterDraft.to, 'end'),
        },
      }
      const context = `shipment-list-update:${shipmentListNetUid}`
      const submitCarryOut = (currentRequest: ShipmentListUpdateRequest) =>
        runShipmentListMutation<ShipmentListUpdateRequest, ShipmentList>(
          context,
          currentRequest,
          (payload, operation) =>
            carryOutShipmentList(payload.shipmentList, operation, payload.window),
        )
      let attempt = await submitCarryOut(request)

      if (
        !attempt.completed &&
        attempt.error instanceof ReconciledSaleJsonMutationPayloadChangedError
      ) {
        const persistedShipmentList = await getShipmentListById(shipmentListNetUid)
        attempt = await submitCarryOut({
          ...request,
          shipmentList: buildShipmentCarryOutPayload(persistedShipmentList, qtyEdits),
        })
      }

      if (!attempt.completed) {
        throw attempt.error
      }

      setShipmentList(attempt.result)
      setQtyEdits({})
      refreshList()
      onCarriedOut?.()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function saveRecipient(recipient: ShipmentDeliveryRecipient) {
    if (activeModal?.kind !== 'recipient') {
      return
    }

    if (!canEditShipment || isRecipientAddressReadOnly(activeModal.item)) {
      return
    }

    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const attempt = await runRecipientMutation<ShipmentDeliveryRecipient, void>(
        `sale-recipient:${saleNetId}`,
        { ...recipient, SaleNetId: saleNetId },
        (payload, operation) => updateDeliveryRecipient(saleNetId, payload, operation),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      setActiveModal(null)
      refreshList()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function saveAddress(address: ShipmentDeliveryRecipientAddress) {
    if (activeModal?.kind !== 'address') {
      return
    }

    if (!canEditShipment || isRecipientAddressReadOnly(activeModal.item)) {
      return
    }

    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const attempt = await runRecipientAddressMutation<ShipmentDeliveryRecipientAddress, void>(
        `sale-recipient-address:${saleNetId}`,
        { ...address, SaleNetId: saleNetId },
        (payload, operation) => updateDeliveryRecipientAddress(saleNetId, payload, operation),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      setActiveModal(null)
      refreshList()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function saveComment(comment: string) {
    if (activeModal?.kind !== 'comment') {
      return
    }

    if (!canEditShipment) {
      return
    }

    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const attempt = await runCommentMutation<ShipmentSaleCommentMutation, void>(
        `sale-comment:${saleNetId}`,
        { Comment: comment, NetUid: saleNetId },
        (payload, operation) => updateSaleComment(payload.NetUid, payload.Comment, operation),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      setActiveModal(null)
      refreshList()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function printShipments() {
    return runActionOnce('printShipments', async () => {
      if (!canPrintShipment || !selectedTransporterNetId || filterError) {
        return
      }

      setDocOpened(true)
      setDocLoading(true)
      setDocError(null)
      setPrintDoc(null)

      try {
        const request: AutoShipmentListParams = {
          transporterNetId: selectedTransporterNetId,
          from: filterDraft.from,
          to: filterDraft.to,
        }
        const attempt = await runShipmentDocumentMutation<
          AutoShipmentListParams,
          WarehouseUkraineExportDocument
        >(
          `shipment-list-document:${request.transporterNetId}:${request.from}:${request.to}`,
          request,
          (payload, operation) => getShipmentCreatePageDocument(payload, operation),
        )

        if (!attempt.completed) {
          throw attempt.error
        }

        const result = attempt.result
        setPrintDoc(hasWarehouseDocumentUrl(result) ? result : null)
        setDocError(hasWarehouseDocumentUrl(result) ? null : t('Немає документів для завантаження'))
      } catch (printError) {
        setDocError(
          printError instanceof Error ? printError.message : t('Не вдалося виконати запит'),
        )
      } finally {
        setDocLoading(false)
      }
    })
  }

  return {
    activeModal,
    canCarryOut,
    canEditShipment,
    canPrintShipment,
    carryOut,
    commitQtyPlaces,
    confirmCarryOut,
    docError,
    docLoading,
    docOpened,
    error,
    filterDraft,
    filterError,
    isLoading,
    isSaving,
    items,
    itemIndexMap,
    printDoc,
    printShipments,
    qtyEdits,
    refreshList,
    resetFilters,
    saveAddress,
    saveComment,
    saveRecipient,
    selectedTransporterNetId,
    selectedTypeNetId,
    setActiveModal,
    setConfirmCarryOut,
    setDocOpened,
    setFilterDraft,
    setQtyEdits,
    setSelectedTransporterNetId,
    setSelectedTypeNetId: changeSelectedTypeNetId,
    shipmentList,
    transporters,
    transporterTypes,
  }
}

export type AutoShipmentsPanelProps = {
  onCarriedOut: () => void
  permissions: WarehouseShipmentPermissions
}

export function AutoShipmentsPanel({ onCarriedOut, permissions }: AutoShipmentsPanelProps) {
  const model = useShipmentsTabModel({
    canCarryOut: permissions.canCarryOut,
    canEdit: permissions.canCreate,
    canPrintShipment: permissions.canPrintShipment,
    onCarriedOut,
  })
  const { t } = useI18n()
  const columns = useShipmentColumns({
    canEditShipment: model.canEditShipment,
    commitQtyPlaces: model.commitQtyPlaces,
    itemIndexMap: model.itemIndexMap,
    qtyEdits: model.qtyEdits,
    setActiveModal: model.setActiveModal,
    setQtyEdits: model.setQtyEdits,
  })
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)

  const typeOptions = useMemo(
    () => toTransporterOptions(model.transporterTypes),
    [model.transporterTypes],
  )
  const transporterOptions = useMemo(
    () => toTransporterOptions(model.transporters),
    [model.transporters],
  )

  const hasShipmentList = Boolean(model.shipmentList.NetUid)

  return (
    <Stack className="warehouse-ukraine-tab" gap={8}>
      <div className="warehouse-ukraine-tab-content">
        <div className="app-filter-bar warehouse-ukraine-filter-bar is-auto-shipments">
          <ToolbarDateRangeFilter
            from={model.filterDraft.from}
            to={model.filterDraft.to}
            onChange={({ from, to }) => model.setFilterDraft({ ...model.filterDraft, from, to })}
          />
          <Select
            classNames={{ dropdown: 'warehouse-ukraine-toolbar-dropdown' }}
            className="warehouse-ukraine-filter-input"
            data={typeOptions}
            label={t('Перевізники')}
            placeholder={t('Перевізники')}
            value={model.selectedTypeNetId}
            onChange={(value) => model.setSelectedTypeNetId(value)}
          />
          <Select
            classNames={{ dropdown: 'warehouse-ukraine-toolbar-dropdown' }}
            className="warehouse-ukraine-filter-input"
            data={transporterOptions}
            label={t('Перевізники')}
            placeholder={t('Перевізники')}
            value={model.selectedTransporterNetId}
            onChange={(value) => model.setSelectedTransporterNetId(value)}
          />
          <div className="app-filter-actions warehouse-ukraine-filter-actions">
            <Button
              className="warehouse-toolbar-icon-action"
              aria-label={t('Скинути')}
              title={t('Скинути')}
              variant="default"
              size="sm"
              leftSection={<RotateCcw size={16} />}
              onClick={model.resetFilters}
            >
              {t('Скинути')}
            </Button>
            <Button
              className="warehouse-toolbar-icon-action"
              aria-label={t('Оновити')}
              title={t('Оновити')}
              variant="default"
              size="sm"
              leftSection={<RefreshCw size={16} />}
              loading={model.isLoading}
              onClick={() => model.refreshList()}
            >
              {t('Оновити')}
            </Button>
          </div>
          <div
            ref={setTableToolbarSlot}
            className="app-filter-table-toolbar-slot warehouse-ukraine-table-toolbar-slot"
          />
          <div className="app-filter-control-group warehouse-ukraine-command-actions">
            {hasShipmentList && (
              <Badge
                className={model.shipmentList.IsSent ? 'app-role-pill is-green' : 'app-role-pill is-gray'}
                variant="light"
              >
                {model.shipmentList.IsSent ? t('Проведено') : t('Не проведено')}
              </Badge>
            )}
            <Button
              color="brand"
              variant="filled"
              size="sm"
              className="app-filter-primary-action"
              data-shipment-carry-out="true"
              disabled={
                !model.canCarryOut ||
                !model.shipmentList.NetUid ||
                !model.canEditShipment ||
                model.items.length === 0
              }
              loading={model.isSaving}
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              onClick={() => model.setConfirmCarryOut(true)}
            >
              {t('Провести і закрити')}
            </Button>
            <Button
              color="gray"
              variant="default"
              size="sm"
              className="warehouse-toolbar-icon-action"
              aria-label={t('Друк PDF')}
              title={t('Друк PDF')}
              disabled={
                !model.canPrintShipment ||
                !model.selectedTransporterNetId ||
                Boolean(model.filterError)
              }
              leftSection={<FileDown size={18} />}
              styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
              onClick={() => model.printShipments()}
            >
              {t('Друк PDF')}
            </Button>
          </div>
        </div>

        {(model.error || model.filterError) && (
          <Alert
            className="console-table-alert"
            color={model.filterError ? 'yellow' : 'red'}
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {model.filterError || model.error}
          </Alert>
        )}

        <div className="warehouse-ukraine-table console-table-body">
          <DataTable
            columns={columns}
            data={model.items}
            defaultLayout={TABLE_DEFAULT_LAYOUT}
            distributeAvailableWidth
            emptyText={`${t('Відвантажень не знайдено')}. ${t('Дані можуть бути поза вибраним періодом. Розширте дати у фільтрі.')}`}
            getRowId={getRowId}
            height="100%"
            isLoading={model.isLoading}
            layoutVersion="warehouse-ukraine-shipments-2"
            minWidth={1800}
            showLayoutControls
            tableId="warehouse-ukraine-shipments"
            toolbarPortalTarget={tableToolbarSlot}
          />
        </div>
      </div>

      <ShipmentSharedModals
        activeModal={model.activeModal}
        docError={model.docError}
        docLoading={model.docLoading}
        docOpened={model.docOpened}
        isSaving={model.isSaving}
        printDoc={model.printDoc}
        onCloseDoc={() => model.setDocOpened(false)}
        onCloseModal={() => model.setActiveModal(null)}
        onSaveAddress={model.saveAddress}
        onSaveComment={model.saveComment}
        onSaveRecipient={model.saveRecipient}
      />

      {model.confirmCarryOut ? (
        <AppModal
          centered
          opened={model.confirmCarryOut}
          title={t('Чи дійсно ви бажаєте провести?')}
          onClose={() => model.setConfirmCarryOut(false)}
        >
          <AppModalFooter>
            <Button color="gray" variant="default" onClick={() => model.setConfirmCarryOut(false)}>
              {t('Ні')}
            </Button>
            <Button
              color="green"
              disabled={!model.canCarryOut}
              loading={model.isSaving}
              onClick={() => model.carryOut()}
            >
              {t('Так')}
            </Button>
          </AppModalFooter>
        </AppModal>
      ) : null}
    </Stack>
  )
}

export default AutoShipmentsPanel

type ShipmentColumnsModel = {
  canEditShipment: boolean
  commitQtyPlaces: (item: ShipmentListItem, rowId: string, persistImmediately?: boolean) => void
  itemIndexMap: Map<ShipmentListItem, number>
  qtyEdits: Record<string, string>
  setActiveModal: (modal: ActiveModal) => void
  setQtyEdits: (updater: (current: Record<string, string>) => Record<string, string>) => void
}

function useShipmentColumns({
  canEditShipment,
  commitQtyPlaces,
  itemIndexMap,
  qtyEdits,
  setActiveModal,
  setQtyEdits,
}: ShipmentColumnsModel): DataTableColumn<ShipmentListItem>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ commitQtyPlaces, setActiveModal, setQtyEdits })

  useEffect(() => {
    handlersRef.current = { commitQtyPlaces, setActiveModal, setQtyEdits }
  })

  return useMemo<DataTableColumn<ShipmentListItem>[]>(() => {
    const rowId = (item: ShipmentListItem) => getRowId(item, (itemIndexMap.get(item) || 1) - 1)

    return [
      {
        id: 'clientName',
        header: t("Повне ім'я"),
        minWidth: 200,
        accessor: (item) => getClientName(item.Sale),
        cell: (item) => displayValue(getClientName(item.Sale)),
      },
      {
        id: 'deliveryRecipient',
        header: t('Одержувач'),
        minWidth: 220,
        accessor: (item) => getRecipientInfo(item.Sale, t),
        cell: (item) => <EditableTextValue text={getRecipientInfo(item.Sale, t)} />,
      },
      {
        id: 'deliveryAddress',
        header: t('Адреса доставки'),
        minWidth: 220,
        accessor: (item) => getAddressInfo(item.Sale, t),
        cell: (item) => <EditableTextValue text={getAddressInfo(item.Sale, t)} />,
      },
      {
        id: 'qtyPlaces',
        header: t('К-сть місць'),
        width: 110,
        minWidth: 90,
        enableSorting: false,
        accessor: (item) => item.QtyPlaces,
        cell: (item) => {
          const id = rowId(item)
          const draft = qtyEdits[id]
          const value =
            draft !== undefined ? draft : item.QtyPlaces === undefined ? '' : String(item.QtyPlaces)

          return (
            <TextInput
              disabled={!canEditShipment}
              size="xs"
              type="number"
              value={value}
              onBlur={(event) =>
                handlersRef.current.commitQtyPlaces(
                  item,
                  id,
                  !isShipmentCarryOutTarget(event.relatedTarget),
                )
              }
              onChange={(event) => {
                const next = event.currentTarget.value
                handlersRef.current.setQtyEdits((current) => ({ ...current, [id]: next }))
              }}
            />
          )
        },
      },
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        width: 160,
        minWidth: 140,
        accessor: (item) => item.Sale.ChangedToInvoice,
        cell: (item) => (
          <span className="warehouse-shipment-cell-mono">
            {formatDateTime(item.Sale.ChangedToInvoice)}
          </span>
        ),
      },
      {
        id: 'saleNumber',
        header: t('Номер'),
        width: 120,
        minWidth: 90,
        accessor: (item) => item.Sale.SaleNumber?.Value,
        cell: (item) => (
          <TableChip
            tone="document"
            value={displayValue(item.Sale.SaleNumber?.Value).toLocaleUpperCase('uk-UA')}
          />
        ),
      },
      {
        id: 'totalAmount',
        header: t('Вся сума'),
        width: 110,
        minWidth: 90,
        align: 'right',
        accessor: (item) => item.Sale.TotalAmountLocal,
        cell: (item) => (
          <Text className="warehouse-shipment-cell-mono" ta="right">
            {displayValue(item.Sale.TotalAmountLocal)}
          </Text>
        ),
      },
      {
        id: 'currency',
        header: t('Валюта'),
        width: 80,
        minWidth: 60,
        accessor: (item) => item.Sale.ClientAgreement?.Agreement?.Currency?.Code,
        cell: (item) => (
          <TableChip
            tone="source"
            value={displayValue(item.Sale.ClientAgreement?.Agreement?.Currency?.Code)}
          />
        ),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 160,
        minWidth: 120,
        accessor: (item) => getResponsible(item.Sale),
        cell: (item) => <TableChip tone="warning" value={displayValue(getResponsible(item.Sale))} />,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        minWidth: 250,
        accessor: (item) => item.Sale.WarehousesShipment?.Comment || item.Sale.Comment,
        cell: (item) => (
          <EditableTextValue text={item.Sale.WarehousesShipment?.Comment || item.Sale.Comment || ''} />
        ),
      },
      {
        id: 'isCashOnDelivery',
        header: t('Наложений платіж'),
        width: 150,
        minWidth: 110,
        accessor: (item) => getCashOnDelivery(item.Sale),
        cell: (item) => (getCashOnDelivery(item.Sale) ? t('Так') : ''),
      },
      {
        id: 'cashOnDeliveryAmount',
        header: t('Сума НП'),
        width: 110,
        minWidth: 80,
        align: 'right',
        accessor: (item) => getCashOnDeliveryAmount(item.Sale),
        cell: (item) => {
          const amount = getCashOnDeliveryAmount(item.Sale)

          return amount === undefined || amount === null ? (
            ''
          ) : (
            <Text className="warehouse-shipment-cell-mono" ta="right">
              {displayValue(amount)}
            </Text>
          )
        },
      },
      {
        id: 'ttnNumber',
        header: t('Номер ТТН'),
        width: 130,
        minWidth: 100,
        accessor: (item) => getTtnNumber(item.Sale),
        cell: (item) => (
          <TableChip
            tone="document"
            value={displayValue(getTtnNumber(item.Sale)).toLocaleUpperCase('uk-UA')}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 140,
        minWidth: 140,
        align: 'center',
        rowActions: true,
        enableSorting: false,
        cell: (item) => {
          const path = getTtnPath(item.Sale)

          return (
            <Group gap={4} justify="center" wrap="nowrap">
              <TableRowAction
                action="edit"
                disabled={!canEditShipment || isRecipientAddressReadOnly(item)}
                label={t('Редагувати одержувача')}
                onClick={() => handlersRef.current.setActiveModal({ kind: 'recipient', item })}
              />
              <TableRowAction
                action="edit"
                disabled={!canEditShipment || isRecipientAddressReadOnly(item)}
                label={t('Редагувати адресу доставки')}
                onClick={() => {
                  if (!item.Sale.DeliveryRecipient) {
                    notifications.show({
                      color: 'yellow',
                      message: t('Додайте одержувача для цієї накладної'),
                    })

                    return
                  }

                  handlersRef.current.setActiveModal({ kind: 'address', item })
                }}
              />
              <TableRowAction
                action="edit"
                disabled={!canEditShipment}
                label={t('Редагувати коментар')}
                onClick={() => handlersRef.current.setActiveModal({ kind: 'comment', item })}
              />
              {path ? (
                <TableRowAction
                  action="download"
                  component="a"
                  href={upgradeHttpToHttps(path)}
                  label={t('Завантажити ТТН')}
                  rel="noreferrer"
                  target="_blank"
                />
              ) : null}
            </Group>
          )
        },
      },
    ]
  }, [canEditShipment, itemIndexMap, qtyEdits, t])
}
