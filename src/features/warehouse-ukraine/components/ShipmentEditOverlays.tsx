import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, FileDown, Plus, RefreshCw, Save, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { usePersistentSaleJsonMutationRunner } from '../../sales-ukraine/usePersistentSaleJsonMutation'
import {
  getManualShipmentSales,
  getShipmentDocument,
  getShipmentListById,
  getShipmentListForSaleDocument,
  type ShipmentSaleCommentMutation,
  updateDeliveryRecipient,
  updateDeliveryRecipientAddress,
  updateSaleComment,
  updateShipmentList,
} from '../api/shipmentsApi'
import {
  appendManualShipmentSales,
  getShipmentSaleKey,
  isValidManualQtyPlaces,
  toManualShipmentQueryDate,
} from '../shipmentManualSelection'
import type {
  ShipmentDeliveryRecipient,
  ShipmentDeliveryRecipientAddress,
  ShipmentList,
  ShipmentListItem,
  ShipmentSale,
} from '../shipmentTypes'
import type { WarehouseUkraineExportDocument } from '../types'
import { displayValue, formatDateTime, getDateShiftedByDays } from './dateHelpers'
import { hasWarehouseDocumentUrl } from './openWarehouseDocument'
import { EditableTextValue, ShipmentSharedModals } from './ShipmentSharedModals'
import {
  type ActiveModal,
  cloneShipmentList,
  DEFAULT_SHIPMENT_LOOKBACK_DAYS,
  EDIT_SHIPMENT_TABLE_DEFAULT_LAYOUT,
  type FilterDraft,
  getAddressInfo,
  getChangedTransporterDecoration,
  getClientName,
  getFilterError,
  getManualSaleRowId,
  getRecipientInfo,
  getResponsible,
  getRowId,
  getShipmentListTransporterNetId,
  hasShipmentListChanges,
  isRecipientAddressReadOnly,
  MANUAL_SHIPMENT_SALES_TABLE_DEFAULT_LAYOUT,
  parseOptionalNumber,
  type ShipmentListUpdateRequest,
  toDateTimeLocalValue,
  updateShipmentListItem,
  type WarehouseShipmentPermissions,
} from './shipmentsHelpers'

// Keep the operator's last-used manual date range across drawer openings.
let lastManualShipmentFilters: FilterDraft | null = null

export type ShipmentEditOverlaysProps = {
  filterWindow?: FilterDraft
  onClose: () => void
  onSaved: () => void
  permissions: WarehouseShipmentPermissions
  shipment: ShipmentList
}

export function ShipmentEditOverlays({
  onClose,
  onSaved,
  permissions,
  shipment,
}: ShipmentEditOverlaysProps) {
  const { t } = useI18n()
  const runRecipientMutation = usePersistentSaleJsonMutationRunner('sale-recipient')
  const runRecipientAddressMutation = usePersistentSaleJsonMutationRunner('sale-recipient-address')
  const runCommentMutation = usePersistentSaleJsonMutationRunner('sale-comment')
  const runShipmentListMutation = usePersistentSaleJsonMutationRunner('shipment-list-update')

  const [selectedShipment, setSelectedShipment] = useValueState<ShipmentList>(shipment)
  const [shipmentDraft, setShipmentDraft] = useValueState<ShipmentList>(() =>
    cloneShipmentList(shipment),
  )
  const [activeModal, setActiveModal] = useState<ActiveModal>(null)
  const [confirmCloseShipment, setConfirmCloseShipment] = useState(false)
  const [manualPickerOpen, setManualPickerOpen] = useState(false)
  const [manualFilterDraft, setManualFilterDraft] = useValueState<FilterDraft>(
    () =>
      lastManualShipmentFilters ?? {
        from: getDateShiftedByDays(-DEFAULT_SHIPMENT_LOOKBACK_DAYS),
        to: getDateShiftedByDays(0),
      },
  )
  const [manualSales, setManualSales] = useValueState<ShipmentSale[]>([])
  const [manualSelectedSaleKeys, setManualSelectedSaleKeys] = useState<Record<string, boolean>>({})
  const [manualQtyPlaces, setManualQtyPlaces] = useState<Record<string, string>>({})
  const [manualError, setManualError] = useValueState<string | null>(null)
  const [isManualLoading, setManualLoading] = useValueState(false)
  const [editError, setEditError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [docOpened, setDocOpened] = useState(false)
  const [docLoading, setDocLoading] = useState(false)
  const [docError, setDocError] = useState<string | null>(null)
  const [printDoc, setPrintDoc] = useState<WarehouseUkraineExportDocument | null>(null)

  useEffect(() => {
    lastManualShipmentFilters = manualFilterDraft
  }, [manualFilterDraft])

  const draftItems = useMemo(() => shipmentDraft.ShipmentListItems || [], [shipmentDraft])
  const draftSaleKeys = useMemo(
    () =>
      new Set(
        draftItems.flatMap((item) => {
          const saleKey = getShipmentSaleKey(item.Sale)

          return saleKey ? [saleKey] : []
        }),
      ),
    [draftItems],
  )
  const manualSelectedCount = useMemo(
    () => Object.values(manualSelectedSaleKeys).filter(Boolean).length,
    [manualSelectedSaleKeys],
  )
  const manualFilterError = getFilterError(manualFilterDraft.from, manualFilterDraft.to)
  const hasShipmentDraftChanges = useMemo(
    () => hasShipmentListChanges(selectedShipment, shipmentDraft),
    [selectedShipment, shipmentDraft],
  )
  // Legacy kept carried-out (IsSent) shipments fully editable — post-dispatch TTN/declaration/qty
  // entry happens precisely on the «Усі» list — and the update endpoint persists regardless of IsSent.
  const canEditShipment = permissions.canEdit

  async function loadManualSales(
    nextFilter = manualFilterDraft,
    transporterNetId = getShipmentListTransporterNetId(shipmentDraft),
  ) {
    if (!transporterNetId) {
      setManualError(t('Не вдалося визначити перевізника відвантаження'))
      return
    }

    const nextFilterError = getFilterError(nextFilter.from, nextFilter.to)

    if (nextFilterError) {
      setManualError(nextFilterError)
      return
    }

    setManualLoading(true)
    setManualError(null)

    try {
      const result = await getManualShipmentSales({
        transporterNetId,
        from: toManualShipmentQueryDate(nextFilter.from),
        to: toManualShipmentQueryDate(nextFilter.to, 'end'),
      })

      setManualSales(result)
      setManualSelectedSaleKeys({})
      setManualQtyPlaces({})
    } catch (loadError) {
      setManualSales([])
      setManualError(
        loadError instanceof Error ? loadError.message : t('Не вдалося виконати запит'),
      )
    } finally {
      setManualLoading(false)
    }
  }

  function openManualPicker() {
    if (!canEditShipment) {
      return
    }

    const transporterNetId = getShipmentListTransporterNetId(shipmentDraft)

    if (!transporterNetId) {
      setEditError(t('Не вдалося визначити перевізника відвантаження'))
      return
    }

    setManualSales([])
    setManualSelectedSaleKeys({})
    setManualQtyPlaces({})
    setManualError(null)
    setManualPickerOpen(true)
    void loadManualSales(manualFilterDraft, transporterNetId)
  }

  function closeManualPicker() {
    if (isManualLoading) {
      return
    }

    setManualPickerOpen(false)
    setManualError(null)
  }

  function appendManualSelectedSalesToDraft() {
    if (!canEditShipment) {
      return
    }

    const selectedSales = manualSales.filter((sale) => {
      const saleKey = getShipmentSaleKey(sale)

      return saleKey && manualSelectedSaleKeys[saleKey]
    })

    if (!selectedSales.length) {
      setManualError(t('Виберіть накладні для додавання'))
      return
    }

    const invalidQtySale = selectedSales.find(
      (sale) => !isValidManualQtyPlaces(manualQtyPlaces[getShipmentSaleKey(sale)]),
    )

    if (invalidQtySale) {
      setManualError(t('Кількість місць не може бути від’ємною'))
      return
    }

    const result = appendManualShipmentSales(shipmentDraft, selectedSales, manualQtyPlaces)

    if (!result.appendedCount) {
      setManualError(
        result.skippedDuplicateCount > 0
          ? t('Вибрані накладні вже є у відвантаженні')
          : t('Не вдалося додати накладні'),
      )
      return
    }

    setShipmentDraft(result.shipmentList)
    setManualPickerOpen(false)
    setManualError(null)
    notifications.show({
      color: result.skippedDuplicateCount > 0 ? 'yellow' : 'green',
      message:
        result.skippedDuplicateCount > 0
          ? t('Додано тільки нові накладні, дублікати пропущено')
          : t('Накладні додано до відвантаження'),
    })
  }

  function closeShipment() {
    setEditError(null)
    setConfirmCloseShipment(false)
    setManualPickerOpen(false)
    setManualError(null)
    onClose()
  }

  function requestCloseShipment() {
    if (isSaving) {
      return
    }

    if (hasShipmentDraftChanges) {
      setConfirmCloseShipment(true)
      return
    }

    closeShipment()
  }

  function updateDraftField(field: 'Comment' | 'FromDate', value: string) {
    if (!canEditShipment) {
      return
    }

    setShipmentDraft((current) => ({ ...current, [field]: value }))
  }

  function updateDraftItem(
    item: ShipmentListItem,
    updater: (currentItem: ShipmentListItem) => ShipmentListItem,
  ) {
    if (!canEditShipment) {
      return
    }

    setShipmentDraft((current) => ({
      ...current,
      ShipmentListItems: current.ShipmentListItems.map((currentItem) =>
        currentItem === item ? updater(currentItem) : currentItem,
      ),
    }))
  }

  function patchShipmentDraftItem(
    item: ShipmentListItem,
    updater: (currentItem: ShipmentListItem) => ShipmentListItem,
  ) {
    setShipmentDraft((current) => updateShipmentListItem(current, item, updater))
    setSelectedShipment((current) => updateShipmentListItem(current, item, updater))
  }

  function removeDraftItem(item: ShipmentListItem) {
    if (!canEditShipment) {
      return
    }

    setShipmentDraft((current) => {
      if (current.ShipmentListItems.length <= 1) {
        setEditError(t('Відвантаження має містити хоча б одну накладну'))

        return current
      }

      setEditError(null)

      return {
        ...current,
        ShipmentListItems: current.ShipmentListItems.filter((currentItem) => currentItem !== item),
      }
    })
  }

  async function reloadSelectedShipment(shipmentNetId: string) {
    const result = await getShipmentListById(shipmentNetId)

    setSelectedShipment(result)
    setShipmentDraft(cloneShipmentList(result))
    onSaved()
  }

  async function saveSelectedShipment() {
    if (!canEditShipment) {
      setEditError(t('Відвантаження доступне тільки для перегляду'))

      return
    }

    if (
      shipmentDraft.ShipmentListItems.some(
        (item) =>
          typeof item.QtyPlaces === 'number' &&
          Number.isFinite(item.QtyPlaces) &&
          item.QtyPlaces < 0,
      )
    ) {
      setEditError(t('Кількість місць не може бути від’ємною'))

      return
    }

    const fromDateRaw =
      typeof shipmentDraft.FromDate === 'string'
        ? shipmentDraft.FromDate.trim()
        : shipmentDraft.FromDate

    if (!fromDateRaw || Number.isNaN(new Date(fromDateRaw).getTime())) {
      setEditError(t('Вкажіть коректну дату'))

      return
    }

    if (!tryStartSaving()) {
      return
    }
    setEditError(null)

    try {
      const request: ShipmentListUpdateRequest = {
        shipmentList: shipmentDraft,
      }
      const attempt = await runShipmentListMutation<ShipmentListUpdateRequest, ShipmentList>(
        `shipment-list-update:${shipmentDraft.NetUid ?? shipmentDraft.Id ?? 'unknown'}`,
        request,
        (payload, operation) => updateShipmentList(payload.shipmentList, operation, payload.window),
      )

      if (!attempt.completed) {
        throw attempt.error
      }

      if (shipmentDraft.NetUid) {
        await reloadSelectedShipment(shipmentDraft.NetUid)
      } else {
        closeShipment()
        onSaved()
      }
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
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

    const currentItem = activeModal.item
    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setEditError(null)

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
      patchShipmentDraftItem(currentItem, (item) => ({
        ...item,
        Sale: {
          ...item.Sale,
          DeliveryRecipient: { ...recipient, SaleNetId: saleNetId },
        },
      }))
      onSaved()
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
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

    const currentItem = activeModal.item
    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setEditError(null)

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
      patchShipmentDraftItem(currentItem, (item) => ({
        ...item,
        Sale: {
          ...item.Sale,
          DeliveryRecipientAddress: { ...address, SaleNetId: saleNetId },
        },
      }))
      onSaved()
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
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

    const currentItem = activeModal.item
    const saleNetId = activeModal.item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setEditError(null)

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
      patchShipmentDraftItem(currentItem, (item) => ({
        ...item,
        Sale: {
          ...item.Sale,
          Comment: comment,
          WarehousesShipment: item.Sale.WarehousesShipment
            ? {
                ...item.Sale.WarehousesShipment,
                Comment: comment,
              }
            : item.Sale.WarehousesShipment,
        },
      }))
      onSaved()
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }

  async function openDocument(loader: () => Promise<WarehouseUkraineExportDocument>) {
    setDocOpened(true)
    setDocLoading(true)
    setDocError(null)
    setPrintDoc(null)

    try {
      const result = await loader()
      setPrintDoc(hasWarehouseDocumentUrl(result) ? result : null)
      setDocError(hasWarehouseDocumentUrl(result) ? null : t('Немає документів для завантаження'))
    } catch (printError) {
      setDocError(
        printError instanceof Error ? printError.message : t('Не вдалося виконати запит'),
      )
    } finally {
      setDocLoading(false)
    }
  }

  function printSelectedShipment() {
    if (!permissions.canPrintShipment) {
      return
    }

    const shipmentNetId = shipmentDraft.NetUid

    if (!shipmentNetId) {
      return
    }

    void openDocument(() => getShipmentDocument(shipmentNetId))
  }

  function printShipmentForSale(item: ShipmentListItem) {
    if (!permissions.canPrintInvoice) {
      return
    }

    const saleNetId = item.Sale.NetUid

    if (!saleNetId) {
      return
    }

    void openDocument(() => getShipmentListForSaleDocument(saleNetId))
  }

  const editColumns = useEditShipmentColumns({
    canEdit: canEditShipment,
    canPrintSale: permissions.canPrintInvoice,
    onEditAddress: (item) => {
      if (!item.Sale.DeliveryRecipient) {
        notifications.show({
          color: 'yellow',
          message: t('Додайте одержувача для цієї накладної'),
        })

        return
      }

      setActiveModal({ kind: 'address', item })
    },
    onEditComment: (item) => setActiveModal({ kind: 'comment', item }),
    onEditRecipient: (item) => setActiveModal({ kind: 'recipient', item }),
    onPrintSale: printShipmentForSale,
    onRemoveItem: removeDraftItem,
    updateItem: updateDraftItem,
  })

  const manualSelectableSaleKeys = useMemo(
    () =>
      manualSales
        .map((sale) => getShipmentSaleKey(sale))
        .filter((key): key is string => Boolean(key) && !draftSaleKeys.has(key)),
    [manualSales, draftSaleKeys],
  )

  const manualColumns = useManualShipmentSalesColumns({
    existingSaleKeys: draftSaleKeys,
    qtyPlaces: manualQtyPlaces,
    selectableSaleKeys: manualSelectableSaleKeys,
    selectedSaleKeys: manualSelectedSaleKeys,
    setQtyPlaces: setManualQtyPlaces,
    setSelectedSaleKeys: setManualSelectedSaleKeys,
  })

  const activeShipmentNumber = shipmentDraft.Number || selectedShipment.Number || ''
  const printSelectedShipmentDisabledReason = !permissions.canPrintShipment
    ? t('Немає права друкувати відвантаження')
    : !shipmentDraft.NetUid
      ? t('Збережіть відвантаження перед друком')
      : hasShipmentDraftChanges
        ? t('Збережіть зміни перед друком')
        : isSaving
          ? t('Дочекайтесь завершення операції')
          : null

  return (
    <>
      <AppDrawer
        footer={
          <>
            <Button
              color="gray"
              leftSection={<X size={18} />}
              variant="default"
              onClick={requestCloseShipment}
            >
              {t('Скасувати')}
            </Button>
            <Button
              color={CREATE_ACTION_COLOR}
              leftSection={<Save size={18} />}
              disabled={!canEditShipment || !hasShipmentDraftChanges}
              loading={isSaving}
              onClick={saveSelectedShipment}
            >
              {t('Зберегти')}
            </Button>
          </>
        }
        opened
        size="wide"
        title={
          <span className="warehouse-shipment-edit-title">
            {activeShipmentNumber
              ? `${t('Відвантаження')} ${activeShipmentNumber}`
              : t('Відвантаження')}
          </span>
        }
        onClose={requestCloseShipment}
      >
        <Stack className="warehouse-shipment-edit-shell" gap={12}>
          <div className="app-filter-bar warehouse-shipment-edit-toolbar">
            <Badge
              className={`app-role-pill warehouse-shipment-status-pill ${shipmentDraft.IsSent ? 'is-green' : 'is-gray'}`}
              variant="light"
            >
              {shipmentDraft.IsSent ? t('Проведено') : t('Не проведено')}
            </Badge>
            <TextInput
              className="warehouse-ukraine-filter-input warehouse-shipment-edit-comment"
              disabled={!canEditShipment || isSaving}
              label={t('Коментар')}
              value={shipmentDraft.Comment || ''}
              onChange={(event) => updateDraftField('Comment', event.currentTarget.value)}
            />
            <AppDateInput
              className="warehouse-ukraine-filter-input warehouse-shipment-edit-date"
              disabled={!canEditShipment || isSaving}
              label={t('Дата від')}
              type="datetime-local"
              value={toDateTimeLocalValue(shipmentDraft.FromDate)}
              onChange={(event) => updateDraftField('FromDate', event.currentTarget.value)}
            />
            <div className="app-filter-actions warehouse-shipment-edit-actions">
              <Button
                color={CREATE_ACTION_COLOR}
                leftSection={<Plus size={16} />}
                onClick={openManualPicker}
                disabled={!canEditShipment || isSaving}
              >
                {t('Додати накладні')}
              </Button>
              <Tooltip
                disabled={!printSelectedShipmentDisabledReason}
                label={printSelectedShipmentDisabledReason || ''}
              >
                <Box component="span">
                  <Button
                    color={CREATE_ACTION_COLOR}
                    leftSection={<FileDown size={16} />}
                    variant="outline"
                    onClick={printSelectedShipment}
                    disabled={Boolean(printSelectedShipmentDisabledReason)}
                  >
                    {t('Друк PDF')}
                  </Button>
                </Box>
              </Tooltip>
            </div>
          </div>

          {editError && (
            <Alert
              className="console-table-alert warehouse-shipment-edit-alert"
              color="red"
              icon={<CircleAlert size={18} />}
              variant="light"
            >
              {editError}
            </Alert>
          )}

          <div className="warehouse-shipment-edit-table console-table-body">
            <DataTable
              columns={editColumns}
              data={draftItems}
              defaultLayout={EDIT_SHIPMENT_TABLE_DEFAULT_LAYOUT}
              emptyText={t('Накладних не знайдено')}
              getRowId={getRowId}
              height="100%"
              layoutVersion="warehouse-ukraine-edit-shipment-2"
              minWidth={1650}
              showToolbar={false}
              tableId="warehouse-ukraine-edit-shipment"
            />
          </div>
        </Stack>
      </AppDrawer>

      {manualPickerOpen ? (
        <AppDrawer
          footer={
            <>
              <Button
                color="gray"
                disabled={isManualLoading}
                variant="default"
                onClick={closeManualPicker}
              >
                {t('Скасувати')}
              </Button>
              <Button
                disabled={isManualLoading || manualSelectedCount === 0}
                leftSection={<Plus size={18} />}
                onClick={appendManualSelectedSalesToDraft}
              >
                {t('Додати')}
              </Button>
            </>
          }
          opened={manualPickerOpen}
          size="wide"
          title={t('Додати накладні до відвантаження')}
          onClose={closeManualPicker}
        >
          <Stack gap="md">
            <Card withBorder radius="md" padding="md">
              <Group align="end" gap="sm" wrap="wrap">
                <div className="app-filter-date-range">
                  <AppDateInput
                    label={t('Від')}
                    max={manualFilterDraft.to || undefined}
                    type="date"
                    value={manualFilterDraft.from}
                    onChange={(event) =>
                      setManualFilterDraft({
                        ...manualFilterDraft,
                        from: event.currentTarget.value,
                      })
                    }
                  />
                  <AppDateInput
                    label={t('До')}
                    min={manualFilterDraft.from || undefined}
                    type="date"
                    value={manualFilterDraft.to}
                    onChange={(event) =>
                      setManualFilterDraft({
                        ...manualFilterDraft,
                        to: event.currentTarget.value,
                      })
                    }
                  />
                </div>
                <Button
                  disabled={Boolean(manualFilterError) || isManualLoading}
                  leftSection={<RefreshCw size={18} />}
                  loading={isManualLoading}
                  variant="outline"
                  onClick={() => void loadManualSales(manualFilterDraft)}
                >
                  {t('Оновити')}
                </Button>
                <Text c="dimmed" size="sm">
                  {t('Вибрано')}: {manualSelectedCount}
                </Text>
              </Group>
            </Card>

            {(manualError || manualFilterError) && (
              <Alert
                color={manualFilterError ? 'yellow' : 'red'}
                icon={<CircleAlert size={18} />}
                variant="light"
              >
                {manualFilterError || manualError}
              </Alert>
            )}

            <DataTable
              columns={manualColumns}
              data={manualSales}
              defaultLayout={MANUAL_SHIPMENT_SALES_TABLE_DEFAULT_LAYOUT}
              emptyText={`${t('Накладних не знайдено')}. ${t('Дані можуть бути поза вибраним періодом. Розширте дати у фільтрі.')}`}
              getRowId={getManualSaleRowId}
              isLoading={isManualLoading}
              layoutVersion="warehouse-ukraine-manual-shipment-sales-1"
              maxHeight="calc(100vh - 360px)"
              minWidth={980}
              tableId="warehouse-ukraine-manual-shipment-sales"
              onRowClick={(sale) => {
                const saleKey = getShipmentSaleKey(sale)

                if (!saleKey || draftSaleKeys.has(saleKey)) {
                  return
                }

                setManualSelectedSaleKeys((current) => ({
                  ...current,
                  [saleKey]: !current[saleKey],
                }))
              }}
            />
          </Stack>
        </AppDrawer>
      ) : null}

      <ShipmentSharedModals
        activeModal={activeModal}
        docError={docError}
        docLoading={docLoading}
        docOpened={docOpened}
        isSaving={isSaving || !canEditShipment}
        printDoc={printDoc}
        onCloseDoc={() => setDocOpened(false)}
        onCloseModal={() => setActiveModal(null)}
        onSaveAddress={saveAddress}
        onSaveComment={saveComment}
        onSaveRecipient={saveRecipient}
      />

      {confirmCloseShipment ? (
        <AppModal
          centered
          opened={confirmCloseShipment}
          title={t('Закрити без збереження?')}
          onClose={() => setConfirmCloseShipment(false)}
        >
          <Stack className="app-compact-form" gap="md">
            <Text size="sm">{t('Незбережені зміни у відвантаженні буде втрачено.')}</Text>
            <AppModalFooter>
              <Button
                color="gray"
                variant="default"
                onClick={() => setConfirmCloseShipment(false)}
              >
                {t('Ні')}
              </Button>
              <Button color="red" onClick={closeShipment}>
                {t('Так')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </>
  )
}

export default ShipmentEditOverlays

type ManualShipmentSalesColumnsModel = {
  existingSaleKeys: Set<string>
  selectableSaleKeys: string[]
  qtyPlaces: Record<string, string>
  selectedSaleKeys: Record<string, boolean>
  setQtyPlaces: (updater: (current: Record<string, string>) => Record<string, string>) => void
  setSelectedSaleKeys: (
    updater: (current: Record<string, boolean>) => Record<string, boolean>,
  ) => void
}

function useManualShipmentSalesColumns({
  existingSaleKeys,
  qtyPlaces,
  selectableSaleKeys,
  selectedSaleKeys,
  setQtyPlaces,
  setSelectedSaleKeys,
}: ManualShipmentSalesColumnsModel): DataTableColumn<ShipmentSale>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ShipmentSale>[]>(() => {
    const selectableCount = selectableSaleKeys.length
    const selectedCount = selectableSaleKeys.filter((key) => selectedSaleKeys[key]).length
    const allSelected = selectableCount > 0 && selectedCount === selectableCount

    return [
      {
        id: 'select',
        header: (
          <Checkbox
            aria-label={t('Обрати всі')}
            checked={allSelected}
            disabled={selectableCount === 0}
            indeterminate={selectedCount > 0 && !allSelected}
            onChange={(event) => {
              const checked = event.currentTarget.checked

              setSelectedSaleKeys((current) => {
                const next = { ...current }
                selectableSaleKeys.forEach((key) => {
                  next[key] = checked
                })

                return next
              })
            }}
          />
        ),
        width: 54,
        minWidth: 48,
        align: 'center',
        enableSorting: false,
        accessor: getShipmentSaleKey,
        cell: (sale) => {
          const saleKey = getShipmentSaleKey(sale)
          const disabled = !saleKey || existingSaleKeys.has(saleKey)

          return (
            // Isolate from onRowClick — clicking the box must toggle only via its
            // own onChange, not also flip the row-click selection (double toggle).
            <div
              className="warehouse-shipment-select-wrap"
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <Checkbox
                checked={Boolean(saleKey && selectedSaleKeys[saleKey])}
                disabled={disabled}
                onChange={(event) => {
                  if (!saleKey) {
                    return
                  }

                  const checked = event.currentTarget.checked

                  setSelectedSaleKeys((current) => ({
                    ...current,
                    [saleKey]: checked,
                  }))
                }}
              />
            </div>
          )
        },
      },
      {
        id: 'saleNumber',
        header: t('Номер'),
        width: 140,
        minWidth: 110,
        accessor: (sale) => sale.SaleNumber?.Value,
        cell: (sale) => (
          <Text
            className={`warehouse-shipment-cell-mono is-strong ${existingSaleKeys.has(getShipmentSaleKey(sale)) ? 'is-muted' : ''}`}
            fw={700}
          >
            {displayValue(sale.SaleNumber?.Value).toLocaleUpperCase('uk-UA')}
          </Text>
        ),
      },
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        width: 160,
        minWidth: 140,
        accessor: (sale) => sale.ChangedToInvoice,
        cell: (sale) => (
          <span className="warehouse-shipment-cell-mono">
            {formatDateTime(sale.ChangedToInvoice)}
          </span>
        ),
      },
      {
        id: 'client',
        header: t('Клієнт'),
        minWidth: 220,
        accessor: getClientName,
        cell: (sale) => displayValue(getClientName(sale)),
      },
      {
        id: 'qtyPlaces',
        header: t('К-сть місць'),
        width: 120,
        minWidth: 100,
        enableSorting: false,
        accessor: getShipmentSaleKey,
        cell: (sale) => {
          const saleKey = getShipmentSaleKey(sale)
          const disabled = !saleKey || existingSaleKeys.has(saleKey)

          return (
            // Stop the click/focus from bubbling to the DataTable row's onRowClick
            // (which toggles selection) — otherwise focusing the field re-toggled
            // the row, the input jumped and the digit didn't register.
            <div
              className="warehouse-shipment-inline-number-wrap"
              onClick={(event) => event.stopPropagation()}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <TextInput
                className="warehouse-shipment-inline-number"
                disabled={disabled}
                error={saleKey ? !isValidManualQtyPlaces(qtyPlaces[saleKey]) : false}
                size="xs"
                type="number"
                value={saleKey ? qtyPlaces[saleKey] || '' : ''}
                onChange={(event) => {
                  if (!saleKey) {
                    return
                  }

                  const value = event.currentTarget.value

                  setQtyPlaces((current) => ({
                    ...current,
                    [saleKey]: value,
                  }))
                  setSelectedSaleKeys((current) => ({
                    ...current,
                    [saleKey]: true,
                  }))
                }}
              />
            </div>
          )
        },
      },
      {
        id: 'totalAmount',
        header: t('Сума в EUR'),
        width: 120,
        minWidth: 100,
        align: 'right',
        accessor: (sale) => sale.TotalAmount,
        cell: (sale) => (
          <Text className="warehouse-shipment-cell-mono" ta="right">
            {displayValue(sale.TotalAmount)}
          </Text>
        ),
      },
      {
        id: 'responsible',
        header: t('Відповідальний'),
        width: 160,
        minWidth: 120,
        accessor: getResponsible,
        cell: (sale) => <TableChip tone="warning" value={displayValue(getResponsible(sale))} />,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        minWidth: 240,
        accessor: (sale) => sale.WarehousesShipment?.Comment || sale.Comment,
        cell: (sale) => displayValue(sale.WarehousesShipment?.Comment || sale.Comment),
      },
      {
        id: 'status',
        header: t('Стан'),
        width: 130,
        minWidth: 110,
        accessor: getShipmentSaleKey,
        cell: (sale) =>
          existingSaleKeys.has(getShipmentSaleKey(sale)) ? (
            <Badge className="app-role-pill is-gray" size="sm" variant="light">
              {t('Вже додано')}
            </Badge>
          ) : (
            ''
          ),
      },
    ]
  }, [existingSaleKeys, qtyPlaces, selectableSaleKeys, selectedSaleKeys, setQtyPlaces, setSelectedSaleKeys, t])
}

type EditShipmentColumnsModel = {
  canEdit: boolean
  canPrintSale: boolean
  onEditAddress: (item: ShipmentListItem) => void
  onEditComment: (item: ShipmentListItem) => void
  onEditRecipient: (item: ShipmentListItem) => void
  onPrintSale: (item: ShipmentListItem) => void
  onRemoveItem: (item: ShipmentListItem) => void
  updateItem: (
    item: ShipmentListItem,
    updater: (currentItem: ShipmentListItem) => ShipmentListItem,
  ) => void
}

function useEditShipmentColumns({
  canEdit,
  canPrintSale,
  onEditAddress,
  onEditComment,
  onEditRecipient,
  onPrintSale,
  onRemoveItem,
  updateItem,
}: EditShipmentColumnsModel): DataTableColumn<ShipmentListItem>[] {
  const { t } = useI18n()
  const handlersRef = useRef({
    onEditAddress,
    onEditComment,
    onEditRecipient,
    onPrintSale,
    onRemoveItem,
    updateItem,
  })

  useEffect(() => {
    handlersRef.current = {
      onEditAddress,
      onEditComment,
      onEditRecipient,
      onPrintSale,
      onRemoveItem,
      updateItem,
    }
  })

  return useMemo<DataTableColumn<ShipmentListItem>[]>(
    () => [
      {
        id: 'client',
        header: t('Клієнт'),
        minWidth: 220,
        accessor: (item) => getClientName(item.Sale),
        cell: (item) => (
          <Text size="sm" td={getChangedTransporterDecoration(item)} truncate>
            {displayValue(getClientName(item.Sale))}
          </Text>
        ),
      },
      {
        id: 'recipient',
        header: t('Одержувач'),
        minWidth: 220,
        accessor: (item) => getRecipientInfo(item.Sale, t),
        cell: (item) => (
          <EditableTextValue
            isCrossed={Boolean(getChangedTransporterDecoration(item))}
            text={getRecipientInfo(item.Sale, t)}
          />
        ),
      },
      {
        id: 'address',
        header: t('Адреса доставки'),
        minWidth: 220,
        accessor: (item) => getAddressInfo(item.Sale, t),
        cell: (item) => (
          <EditableTextValue
            isCrossed={Boolean(getChangedTransporterDecoration(item))}
            text={getAddressInfo(item.Sale, t)}
          />
        ),
      },
      {
        id: 'fromDate',
        header: t('Від якої дати'),
        width: 160,
        minWidth: 140,
        accessor: (item) => item.Sale.ChangedToInvoice,
        cell: (item) => (
          <Text
            className="warehouse-shipment-cell-mono"
            size="sm"
            td={getChangedTransporterDecoration(item)}
          >
            {formatDateTime(item.Sale.ChangedToInvoice)}
          </Text>
        ),
      },
      {
        id: 'editing',
        header: '',
        width: 76,
        minWidth: 70,
        accessor: (item) => Boolean(item.Sale.HistoryInvoiceEdit?.length),
        cell: (item) =>
          item.Sale.HistoryInvoiceEdit?.length ? (
            <Badge className="app-role-pill is-yellow" size="sm" variant="light">
              {t('Змінено')}
            </Badge>
          ) : (
            ''
          ),
      },
      {
        id: 'saleNumber',
        header: t('Номер'),
        width: 140,
        minWidth: 110,
        accessor: (item) => item.Sale.SaleNumber?.Value,
        cell: (item) => (
          <Text
            className="warehouse-shipment-cell-mono is-strong"
            fw={700}
            td={getChangedTransporterDecoration(item)}
          >
            {displayValue(item.Sale.SaleNumber?.Value).toLocaleUpperCase('uk-UA')}
          </Text>
        ),
      },
      {
        id: 'qtyPlaces',
        header: t('К-сть місць'),
        width: 120,
        minWidth: 100,
        enableSorting: false,
        accessor: (item) => item.QtyPlaces,
        cell: (item) => (
          <TextInput
            className="warehouse-shipment-inline-number"
            size="xs"
            disabled={!canEdit}
            type="number"
            value={item.QtyPlaces == null ? '' : String(item.QtyPlaces)}
            onChange={(event) => {
              const value = event.currentTarget.value
              handlersRef.current.updateItem(item, (currentItem) => ({
                ...currentItem,
                IsDirty: true,
                QtyPlaces: parseOptionalNumber(value),
              }))
            }}
          />
        ),
      },
      {
        id: 'declarationAmount',
        header: t('Сума декларації'),
        width: 150,
        minWidth: 130,
        enableSorting: false,
        accessor: (item) => item.Sale.ShippingAmount,
        cell: (item) => (
          <TextInput
            className="warehouse-shipment-inline-money"
            size="xs"
            disabled={!canEdit}
            type="number"
            value={item.Sale.ShippingAmount == null ? '' : String(item.Sale.ShippingAmount)}
            onChange={(event) => {
              const value = event.currentTarget.value
              handlersRef.current.updateItem(item, (currentItem) => ({
                ...currentItem,
                IsDirty: true,
                Sale: {
                  ...currentItem.Sale,
                  ShippingAmount: parseOptionalNumber(value),
                },
              }))
            }}
          />
        ),
      },
      {
        id: 'declarationNumber',
        header: t('ТТН'),
        width: 150,
        minWidth: 120,
        enableSorting: false,
        accessor: (item) => item.Sale.TTN,
        cell: (item) => (
          <TextInput
            className="warehouse-shipment-inline-code"
            size="xs"
            disabled={!canEdit}
            value={item.Sale.TTN || ''}
            onChange={(event) => {
              const value = event.currentTarget.value
              handlersRef.current.updateItem(item, (currentItem) => ({
                ...currentItem,
                IsDirty: true,
                Sale: {
                  ...currentItem.Sale,
                  TTN: value,
                },
              }))
            }}
          />
        ),
      },
      {
        id: 'comment',
        header: t('Коментар'),
        minWidth: 240,
        accessor: (item) => item.Sale.WarehousesShipment?.Comment || item.Sale.Comment,
        cell: (item) => (
          <EditableTextValue
            text={item.Sale.WarehousesShipment?.Comment || item.Sale.Comment || ''}
            isCrossed={Boolean(getChangedTransporterDecoration(item))}
          />
        ),
      },
      {
        id: 'actions',
        header: '',
        width: 172,
        minWidth: 172,
        align: 'center',
        rowActions: true,
        enableSorting: false,
        cell: (item) => (
          <Group gap={4} justify="center" wrap="nowrap">
            <TableRowAction
              action="edit"
              disabled={!canEdit || isRecipientAddressReadOnly(item)}
              label={t('Редагувати одержувача')}
              onClick={() => handlersRef.current.onEditRecipient(item)}
            />
            <TableRowAction
              action="edit"
              disabled={!canEdit || isRecipientAddressReadOnly(item)}
              label={t('Редагувати адресу доставки')}
              onClick={() => handlersRef.current.onEditAddress(item)}
            />
            <TableRowAction
              action="edit"
              disabled={!canEdit}
              label={t('Редагувати коментар')}
              onClick={() => handlersRef.current.onEditComment(item)}
            />
            {item.Sale.IsVatSale ? (
              <TableRowAction
                action="print"
                disabled={!canPrintSale}
                label={t('Друк PDF')}
                onClick={() => handlersRef.current.onPrintSale(item)}
              />
            ) : null}
            <TableRowAction
              action="delete"
              disabled={!canEdit}
              label={t('Видалити')}
              onClick={() => handlersRef.current.onRemoveItem(item)}
            />
          </Group>
        ),
      },
    ],
    [canEdit, canPrintSale, t],
  )
}
