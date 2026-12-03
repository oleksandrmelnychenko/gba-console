import { notifications } from '@mantine/notifications'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { formatLocalDate } from '../../../shared/date/dateTime'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useAuth } from '../../auth/useAuth'
import { hasArrivedDeliveryProtocolForInvoice } from '../../supply-ukraine-orders/directOrderActions'
import { getDirectSupplyOrderForProductIncome } from '../../supply-ukraine-orders/api/supplyUkraineOrdersApi'
import { getProtocolForProductIncome } from '../api/productDeliveryProtocolsApi'
import {
  addDynamicPlacementRow,
  createProductIncomeFromPackingListDynamic,
  getOrganizationStorages,
  getPackingListSpecificationProducts,
  getPzDocumentBySupplyInvoiceId,
  getProductIncomeByDeliveryProtocolNetId,
  getProductIncomeBySupplyOrderNetId,
  getSupplyOrderInvoiceItems,
  markAllItemsReadyToPlace,
  updateDynamicPlacementRow,
  updatePackingListInInvoice,
  updateVatOfPackListInvoiceItems,
} from '../api/protocolProductIncomeApi'
import {
  createIncomeDynamicPlacementColumn,
  createPackingListPlacementMutationPayload,
  getPlacementRowCapacity,
  getProductIncomePlacementState,
  isInvoiceAllNotPlaced,
  mergeSavedPlacementRow,
  selectIncomePackingList,
} from '../productIncomePlacementState'
import type {
  DynamicProductPlacement,
  DynamicProductPlacementColumn,
  DynamicProductPlacementRow,
  IncomeGridRow,
  IncomePackingList,
  IncomeProductIncome,
  IncomeProtocol,
  IncomeStorage,
  IncomeSupplyInvoice,
} from '../productIncomeTypes'
import {
  buildGridRows,
  CLOSED_DOWNLOAD_STATE,
  columnHasAppliedPlacements,
  columnKey,
  DEFAULT_VAT_PERCENT,
  type DownloadState,
  type DrawerState,
  findRowForItem,
  getProductIncomePermissions,
  isPlacementLocked,
  isValidDateInputValue,
  normalizeDirectSupplyOrderIncomeSource,
  normalizeProtocolIncomeSource,
  type PendingDirtyAction,
  type ProductIncomeSource,
  splitPlacements,
  sumPendingRowQty,
  sumPlacements,
  toIso,
} from '../utils/protocolIncomeHelpers'

export function useProtocolIncomeModel(source: ProductIncomeSource, sourceId?: string) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const { id: routeId } = useParams<{ id: string }>()
  const id = sourceId || routeId
  const permissions = getProductIncomePermissions(source)

  const [protocol, setProtocol] = useValueState<IncomeProtocol | null>(null)
  const [storages, setStorages] = useValueState<IncomeStorage[]>([])
  const [selectedStorageId, setSelectedStorageId] = useValueState<string | null>(null)
  const [selectedInvoiceId, setSelectedInvoiceId] = useValueState<string | null>(null)
  const [invoice, setInvoice] = useValueState<IncomeSupplyInvoice | null>(null)
  const [packingList, setPackingList] = useValueState<IncomePackingList | null>(null)
  const [productIncome, setProductIncome] = useValueState<IncomeProductIncome | null>(null)
  const [fromDate, setFromDate] = useValueState<string>(() => formatLocalDate(new Date()))
  const [vatPercent, setVatPercent] = useValueState<number>(DEFAULT_VAT_PERCENT)
  const [isDirty, setDirty] = useValueState(false)
  const [isLoading, setLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [error, setError] = useValueState<string | null>(null)
  const [reloadKey, setReloadKey] = useValueState(0)
  const [columnModalOpen, setColumnModalOpen] = useValueState(false)
  const [columnToRemove, setColumnToRemove] = useValueState<DynamicProductPlacementColumn | null>(null)
  const [confirmCarryOut, setConfirmCarryOut] = useValueState(false)
  const [drawer, setDrawer] = useValueState<DrawerState | null>(null)
  const [pendingDirtyAction, setPendingDirtyAction] = useValueState<PendingDirtyAction | null>(null)
  const [pzDownload, setPzDownload] = useValueState<DownloadState>(CLOSED_DOWNLOAD_STATE)
  const packingListRequestRef = useRef(0)
  const selectedPackingListNetUidRef = useRef<string | null>(null)
  const pzDownloadRequestRef = useRef(0)

  useEffect(() => {
    if (!id) {
      return
    }

    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)

      try {
        const [loadedSource, loadedProductIncome] = source === 'direct-supply-order'
          ? await Promise.all([
              getDirectSupplyOrderForProductIncome(id as string).then(normalizeDirectSupplyOrderIncomeSource),
              getProductIncomeBySupplyOrderNetId(id as string),
            ])
          : await Promise.all([
              getProtocolForProductIncome(id as string).then(normalizeProtocolIncomeSource),
              getProductIncomeByDeliveryProtocolNetId(id as string),
            ])

        if (cancelled) {
          return
        }

        const organizationNetId = loadedSource.Organization?.NetUid
        const loadedStorages = organizationNetId ? await getOrganizationStorages(source, organizationNetId) : []

        if (!cancelled) {
          setProtocol(loadedSource)
          setProductIncome(loadedProductIncome)
          setStorages(loadedStorages)
          setSelectedStorageId((current) =>
            loadedStorages.some((storage) => storage.NetUid === current)
              ? current
              : loadedStorages[0]?.NetUid || null,
          )
          setSelectedInvoiceId((current) =>
            loadedSource.SupplyInvoices.some((invoice) => invoice.NetUid === current)
              ? current
              : loadedSource.SupplyInvoices[0]?.NetUid || null,
          )
          setDirty(false)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані'))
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
  }, [
    id, reloadKey, setDirty, setError, setLoading, setProductIncome, setProtocol, setSelectedInvoiceId,
    setSelectedStorageId, setStorages, source, t,
  ])

  const clearInvoiceAndPackingList = useCallback(() => {
    setInvoice(null)
    setPackingList(null)
  }, [setInvoice, setPackingList])

  const applyLoadedInvoice = useCallback(
    (loadedInvoice: IncomeSupplyInvoice) => {
      setInvoice(loadedInvoice)
      setDirty(false)
    },
    [setDirty, setInvoice],
  )

  const applyLoadedPackingList = useCallback(
    (loadedPackList: IncomePackingList) => {
      selectedPackingListNetUidRef.current = loadedPackList.NetUid || null
      setPackingList(loadedPackList)
    },
    [setPackingList],
  )

  const failInvoiceLoad = useCallback(
    (loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані'))
    },
    [setError, t],
  )

  useEffect(() => {
    if (!selectedInvoiceId) {
      packingListRequestRef.current += 1
      clearInvoiceAndPackingList()
      return
    }

    let cancelled = false
    const invoiceRequestId = packingListRequestRef.current + 1
    packingListRequestRef.current = invoiceRequestId
    clearInvoiceAndPackingList()

    async function loadInvoice(netId: string) {
      try {
        const loadedInvoice = await getSupplyOrderInvoiceItems(source, netId)

        if (cancelled || packingListRequestRef.current !== invoiceRequestId) {
          return
        }

        applyLoadedInvoice(loadedInvoice)

        const selectedPackList = selectIncomePackingList(loadedInvoice, selectedPackingListNetUidRef.current)

        if (selectedPackList?.NetUid) {
          const requestId = packingListRequestRef.current + 1
          packingListRequestRef.current = requestId
          const loadedPackList = await getPackingListSpecificationProducts(source, selectedPackList.NetUid)

          if (!cancelled && packingListRequestRef.current === requestId) {
            applyLoadedPackingList({
              ...loadedPackList,
              DynamicProductPlacementColumns: selectedPackList.DynamicProductPlacementColumns || [],
            })
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          failInvoiceLoad(loadError)
        }
      }
    }

    void loadInvoice(selectedInvoiceId)

    return () => {
      cancelled = true
    }
  }, [
    applyLoadedInvoice,
    applyLoadedPackingList,
    clearInvoiceAndPackingList,
    failInvoiceLoad,
    reloadKey,
    selectedInvoiceId,
    source,
  ])

  const selectPackingList = useCallback(
    async (netId: string) => {
      const requestId = packingListRequestRef.current + 1
      packingListRequestRef.current = requestId
      setPackingList(null)

      try {
        const loadedPackList = await getPackingListSpecificationProducts(source, netId)
        if (packingListRequestRef.current === requestId) {
          const columns =
            invoice?.PackingLists.find((list) => list.NetUid === netId)?.DynamicProductPlacementColumns || []
          applyLoadedPackingList({ ...loadedPackList, DynamicProductPlacementColumns: columns })
          setDirty(false)
        }
      } catch (loadError) {
        if (packingListRequestRef.current === requestId) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити дані'))
        }
      }
    },
    [applyLoadedPackingList, invoice, setDirty, setError, setPackingList, source, t],
  )

  const gridRows = useMemo(() => (packingList ? buildGridRows(packingList) : []), [packingList])

  const reloadFromServer = useCallback(() => {
    setReloadKey((key) => key + 1)
  }, [setReloadKey])

  const requestNavigate = useCallback(
    (path: string) => {
      if (isSaving) {
        return
      }

      if (isDirty) {
        setPendingDirtyAction({ type: 'navigate', path })
        return
      }

      navigate(path)
    },
    [isDirty, isSaving, navigate, setPendingDirtyAction],
  )

  const requestReloadFromServer = useCallback(() => {
    if (isSaving) {
      return
    }

    if (isDirty) {
      setPendingDirtyAction({ type: 'reload' })
      return
    }

    reloadFromServer()
  }, [isDirty, isSaving, reloadFromServer, setPendingDirtyAction])

  const requestSelectInvoiceId = useCallback(
    (netId: string | null) => {
      if (isSaving) {
        return
      }

      if (isDirty) {
        setPendingDirtyAction({ type: 'invoice', netId })
        return
      }

      setSelectedInvoiceId(netId)
    },
    [isDirty, isSaving, setPendingDirtyAction, setSelectedInvoiceId],
  )

  const requestSelectPackingList = useCallback(
    async (netId: string) => {
      if (isSaving) {
        return
      }

      if (isDirty) {
        setPendingDirtyAction({ type: 'pack-list', netId })
        return
      }

      await selectPackingList(netId)
    },
    [isDirty, isSaving, selectPackingList, setPendingDirtyAction],
  )

  const cancelDiscardChanges = useCallback(() => {
    setPendingDirtyAction(null)
  }, [setPendingDirtyAction])

  const confirmDiscardChanges = useCallback(() => {
    if (isSaving) {
      return
    }

    const action = pendingDirtyAction

    if (!action) {
      return
    }

    setPendingDirtyAction(null)
    setDirty(false)

    if (action.type === 'navigate') {
      navigate(action.path)
      return
    }

    if (action.type === 'invoice') {
      setSelectedInvoiceId(action.netId)
      return
    }

    if (action.type === 'pack-list') {
      void selectPackingList(action.netId)
      return
    }

    reloadFromServer()
  }, [
    isSaving,
    navigate,
    pendingDirtyAction,
    reloadFromServer,
    selectPackingList,
    setDirty,
    setPendingDirtyAction,
    setSelectedInvoiceId,
  ])

  const selectedStorage = useMemo(
    () => storages.find((storage) => storage.NetUid === selectedStorageId) || null,
    [selectedStorageId, storages],
  )
  const selectedSourceInvoice = useMemo(
    () => protocol?.SupplyInvoices.find((sourceInvoice) => sourceInvoice.NetUid === selectedInvoiceId) || null,
    [protocol, selectedInvoiceId],
  )
  // The invoice-items DTO intentionally omits DeliveryProductProtocol. Keep an
  // explicit navigation authoritative, otherwise use the same selected invoice
  // from the order-details contract that supplies HasArrivedDeliveryProtocol.
  const eligibilityInvoice = invoice?.DeliveryProductProtocol ? invoice : selectedSourceInvoice
  const canUseIncome = source === 'direct-supply-order'
    ? protocol?.HasArrivedDeliveryProtocol === true && hasArrivedDeliveryProtocolForInvoice(eligibilityInvoice)
    : Boolean(protocol?.IsCompleted)

  const handleOpenPlacements = useCallback(
    (gridRow: IncomeGridRow, columnId: string, row: DynamicProductPlacementRow) => {
      if (!hasPermission(permissions.editPlacement) || !canUseIncome || isSaving) {
        return
      }

      if (isPlacementLocked(invoice, packingList)) {
        notifications.show({ color: 'red', message: t('Пак лист уже оприбуткований') })
        return
      }

      const maxQty = getPlacementRowCapacity(
        gridRow.item.Qty || 0,
        gridRow.item.PlacedQty || 0,
        gridRow.rowsByColumn,
        columnId,
      )

      setDrawer({ item: gridRow.item, row, columnId, maxQty })
    },
    [canUseIncome, hasPermission, invoice, isSaving, packingList, permissions.editPlacement, setDrawer, t],
  )

  const persistPackingList = useCallback(
    async (nextPackingList: IncomePackingList) => {
      if (!hasPermission(permissions.editPlacement) || !canUseIncome || !selectedInvoiceId || !invoice || isSaving) {
        return
      }

      if (!tryStartSaving()) {
        return
      }
      setError(null)

      try {
        // Persist exactly like the legacy order flow: POST the whole invoice (with the
        // updated packing list embedded) to /supplies/packinglists/update. That endpoint
        // returns the FULL invoice — its packing list keeps PackingListPackageOrderItems —
        // so the grid is not wiped. (The placement-info endpoint returned a lean list and
        // cleared the grid on «Додати»/«Зберегти».)
        const invoicePayload = createPackingListPlacementMutationPayload(
          invoice,
          nextPackingList,
        )

        await updatePackingListInInvoice(source, invoicePayload)

        // The update response omits DynamicProductPlacementColumns (the backend doesn't
        // re-hydrate them), so re-fetch: the invoice endpoint returns the persisted columns
        // (incl. the freshly-added one), the specification endpoint returns the full grid
        // items. Graft the columns onto the items so the new column actually appears.
        const [refreshedInvoice, refreshedPackList] = await Promise.all([
          getSupplyOrderInvoiceItems(source, selectedInvoiceId),
          getPackingListSpecificationProducts(source, nextPackingList.NetUid ?? ''),
        ])

        setInvoice(refreshedInvoice)

        const columns =
          refreshedInvoice.PackingLists.find((list) => list.NetUid === nextPackingList.NetUid)
            ?.DynamicProductPlacementColumns || []

        applyLoadedPackingList({ ...refreshedPackList, DynamicProductPlacementColumns: columns })
        setDirty(false)
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти зміни'))
      } finally {
        setSaving(false)
      }
    },
    [
      applyLoadedPackingList, canUseIncome, hasPermission, invoice, isSaving, permissions.editPlacement,
      selectedInvoiceId, setDirty, setError, setInvoice, setSaving, source, t,
      tryStartSaving,
    ],
  )

  const handleSave = useCallback(() => {
    if (packingList) {
      void persistPackingList(packingList)
    }
  }, [packingList, persistPackingList])

  const handleApplyPlacements = useCallback(
    async (placements: DynamicProductPlacement[]) => {
      if (!hasPermission(permissions.editPlacement) || !canUseIncome || isSaving || !drawer || !packingList) {
        return
      }

      if (isPlacementLocked(invoice, packingList)) {
        notifications.show({ color: 'red', message: t('Пак лист уже оприбуткований') })
        setDrawer(null)
        return
      }

      const column = packingList.DynamicProductPlacementColumns.find(
        (candidate) => columnKey(candidate) === drawer.columnId,
      )

      if (!column) {
        setDrawer(null)
        return
      }

      const { columnId, item, row } = drawer

      setDrawer(null)
      if (!tryStartSaving()) {
        return
      }
      setError(null)

      try {
        // Legacy contract: the placements panel persists IMMEDIATELY through the
        // dedicated rows endpoints (packinglists/update stores only the row qty,
        // so edited placements would be lost) — no page-level dirty state.
        const payload: DynamicProductPlacementRow = {
          ...row,
          Qty: sumPlacements(placements),
          PackingListPackageOrderItemId: item.Id,
          PackingListPackageOrderItem: item,
          DynamicProductPlacementColumnId: column.Id,
          DynamicProductPlacements: placements,
        }

        const savedRow = row.Id && row.Id > 0
          ? await updateDynamicPlacementRow(source, payload)
          : await addDynamicPlacementRow(source, payload)

        const nextRow = mergeSavedPlacementRow(payload, savedRow)

        setPackingList((current) => {
          if (!current) {
            return current
          }

          const columns = current.DynamicProductPlacementColumns.map((iterColumn) => {
            if (columnKey(iterColumn) !== columnId) {
              return iterColumn
            }

            const hasRow = iterColumn.DynamicProductPlacementRows.some(
              (iterRow) => iterRow.PackingListPackageOrderItemId === item.Id,
            )
            const rows = hasRow
              ? iterColumn.DynamicProductPlacementRows.map((iterRow) =>
                  iterRow.PackingListPackageOrderItemId === item.Id ? nextRow : iterRow,
                )
              : [...iterColumn.DynamicProductPlacementRows, nextRow]

            return { ...iterColumn, DynamicProductPlacementRows: rows }
          })

          return { ...current, DynamicProductPlacementColumns: columns }
        })
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти розміщення'))
      } finally {
        setSaving(false)
      }
    },
    [
      canUseIncome, drawer, hasPermission, invoice, isSaving, packingList, permissions.editPlacement,
      setDrawer, setError, setPackingList, setSaving, source, t,
      tryStartSaving,
    ],
  )

  const closePzDownload = useCallback(() => {
    pzDownloadRequestRef.current += 1
    setPzDownload(CLOSED_DOWNLOAD_STATE)
  }, [setPzDownload])

  const handleDownloadPzDocument = useCallback(async () => {
    const invoiceNetId = invoice?.NetUid

    if (!hasPermission(permissions.downloadDocument) || !invoiceNetId) {
      notifications.show({ color: 'red', message: t('Виберіть накладну') })
      return
    }

    const requestId = pzDownloadRequestRef.current + 1
    pzDownloadRequestRef.current = requestId
    setPzDownload({
      document: null,
      error: null,
      isLoading: true,
      opened: true,
    })

    try {
      const document = await getPzDocumentBySupplyInvoiceId(source, invoiceNetId)

      if (pzDownloadRequestRef.current === requestId) {
        setPzDownload({
          document,
          error: null,
          isLoading: false,
          opened: true,
        })
      }
    } catch (downloadError) {
      if (pzDownloadRequestRef.current === requestId) {
        setPzDownload({
          document: null,
          error: downloadError instanceof Error ? downloadError.message : t('Документ PZ недоступний для завантаження'),
          isLoading: false,
          opened: true,
        })
      }
    }
  }, [hasPermission, invoice?.NetUid, permissions.downloadDocument, setPzDownload, source, t])

  const handleAddColumn = useCallback(
    (columnFromDate: string) => {
      if (!hasPermission(permissions.editPlacement) || !canUseIncome || isSaving) {
        return
      }

      if (!packingList || isPlacementLocked(invoice, packingList)) {
        return
      }

      if (!isValidDateInputValue(columnFromDate)) {
        notifications.show({ color: 'yellow', message: t('Вкажіть коректну дату') })
        return
      }

      setColumnModalOpen(false)

      const nextColumn = createIncomeDynamicPlacementColumn(packingList, toIso(columnFromDate))

      void persistPackingList({
        ...packingList,
        DynamicProductPlacementColumns: [...packingList.DynamicProductPlacementColumns, nextColumn],
      })
    },
    [
      canUseIncome, hasPermission, invoice, isSaving, packingList, permissions.editPlacement,
      persistPackingList, setColumnModalOpen, t,
    ],
  )

  const confirmRemoveColumn = useCallback(() => {
    if (
      !hasPermission(permissions.editPlacement)
      || !columnToRemove
      || !canUseIncome
      || !packingList
      || isPlacementLocked(invoice, packingList)
      || isDirty
      || isSaving
      || columnHasAppliedPlacements(columnToRemove)
    ) {
      return
    }

    const nextColumns = packingList.DynamicProductPlacementColumns.filter((column) => column !== columnToRemove)
    const nextPackingList = { ...packingList, DynamicProductPlacementColumns: nextColumns }
    setColumnToRemove(null)

    if (columnToRemove.Id && columnToRemove.Id > 0) {
      void persistPackingList(nextPackingList)
    } else {
      setPackingList(nextPackingList)
    }
  }, [
    canUseIncome, columnToRemove, hasPermission, invoice, isDirty, isSaving, packingList,
    permissions.editPlacement, persistPackingList, setColumnToRemove, setPackingList,
  ])

  const handleMoveRemnants = useCallback(
    (column: DynamicProductPlacementColumn) => {
      if (!hasPermission(permissions.editPlacement) || !canUseIncome || isSaving || isPlacementLocked(invoice, packingList)) {
        return
      }

      if (columnHasAppliedPlacements(column)) {
        notifications.show({ color: 'blue', message: t('Для решти товару додайте нову колонку: ця колонка вже містить оприбутковані розміщення') })
        return
      }

      if (isDirty) {
        notifications.show({ color: 'red', message: t('Збережіть зміни перед переміщенням залишків') })
        return
      }

      setPackingList((current) => {
        if (!current) {
          return current
        }

        const targetKey = columnKey(column)

        const columns = current.DynamicProductPlacementColumns.map((iterColumn) => {
          if (columnKey(iterColumn) !== targetKey) {
            return iterColumn
          }

          const rows = current.PackingListPackageOrderItems.map((item) => {
            const placedElsewhere = current.DynamicProductPlacementColumns.reduce((total, other) => {
              if (columnKey(other) === targetKey) {
                return total
              }

              return total + sumPendingRowQty(findRowForItem(other, item))
            }, 0)

            const qtyToSet = Math.max((item.Qty || 0) - (placedElsewhere + (item.PlacedQty || 0)), 0)
            const existing = findRowForItem(iterColumn, item)
            const placements = existing ? existing.DynamicProductPlacements.map((placement) => ({ ...placement })) : []
            const { appliedPlacements, appliedQty, draftPlacement } = splitPlacements(placements)
            const nextPlacements =
              qtyToSet > 0
                ? [
                    ...appliedPlacements,
                    {
                      ...(draftPlacement || { StorageNumber: 'N', RowNumber: 'N', CellNumber: 'N' }),
                      Qty: qtyToSet,
                      IsApplied: false,
                    },
                  ]
                : appliedPlacements
            const nextQty = appliedQty + qtyToSet

            return existing
              ? { ...existing, Qty: nextQty, DynamicProductPlacements: nextPlacements, PackingListPackageOrderItem: item }
              : {
                  Qty: nextQty,
                  PackingListPackageOrderItemId: item.Id,
                  PackingListPackageOrderItem: item,
                  DynamicProductPlacementColumnId: iterColumn.Id,
                  DynamicProductPlacements: nextPlacements,
                }
          })

          return { ...iterColumn, DynamicProductPlacementRows: rows }
        })

        return { ...current, DynamicProductPlacementColumns: columns }
      })

      setDirty(true)
    },
    [
      canUseIncome, hasPermission, invoice, isDirty, isSaving, packingList, permissions.editPlacement,
      setDirty, setPackingList, t,
    ],
  )

  const handleCalculateVat = useCallback(async () => {
    if (
      !hasPermission(permissions.editPlacement)
      || !canUseIncome
      || !packingList
      || !invoice
      || isSaving
      || isPlacementLocked(invoice, packingList)
    ) {
      return
    }

    if (isDirty) {
      notifications.show({ color: 'red', message: t('Збережіть зміни перед розрахунком ПДВ') })
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const nextInvoice: IncomeSupplyInvoice = {
        ...invoice,
        PackingLists: invoice.PackingLists.map((list) =>
          list.NetUid === packingList.NetUid
            ? {
                ...packingList,
                PackingListPackageOrderItems: packingList.PackingListPackageOrderItems.map((item) => ({
                  ...item,
                  VatPercent: vatPercent,
                })),
              }
            : list,
        ),
      }

      const saved = await updateVatOfPackListInvoiceItems(source, nextInvoice)
      setInvoice(saved)

      const savedPackList = saved.PackingLists.find((list) => list.NetUid === packingList.NetUid)

      if (savedPackList?.NetUid) {
        await selectPackingList(savedPackList.NetUid)
      }
    } catch (vatError) {
      setError(vatError instanceof Error ? vatError.message : t('Не вдалося зберегти зміни'))
    } finally {
      setSaving(false)
    }
  }, [
    canUseIncome, hasPermission, invoice, isDirty, isSaving, packingList, permissions.editPlacement,
    selectPackingList, setError, setInvoice, setSaving, source, t, vatPercent,
    tryStartSaving,
  ])

  const handleAllReadyToPlace = useCallback(async () => {
    if (
      !hasPermission(permissions.updateReadiness)
      || !canUseIncome
      || !packingList?.NetUid
      || isSaving
      || isPlacementLocked(invoice, packingList)
    ) {
      return
    }

    if (isDirty) {
      notifications.show({ color: 'red', message: t('Збережіть зміни перед дією') })
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const saved = await markAllItemsReadyToPlace(source, packingList.NetUid)
      setPackingList(saved)
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }, [
    canUseIncome, hasPermission, invoice, isDirty, isSaving, packingList, permissions.updateReadiness,
    setError, setPackingList, setSaving, source, t,
    tryStartSaving,
  ])

  const handleCarryOut = useCallback(async () => {
    setConfirmCarryOut(false)

    if (!hasPermission(permissions.post) || !canUseIncome || isSaving || isPlacementLocked(invoice, packingList)) {
      return
    }

    if (!packingList || !selectedStorage?.NetUid) {
      notifications.show({ color: 'red', message: t('Виберіть склад') })
      return
    }

    if (isDirty) {
      notifications.show({ color: 'red', message: t('Збережіть зміни перед проведенням') })
      return
    }

    if (!isValidDateInputValue(fromDate)) {
      notifications.show({ color: 'yellow', message: t('Вкажіть коректну дату') })
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await createProductIncomeFromPackingListDynamic(source, 'post', toIso(fromDate), selectedStorage.NetUid, {
        ...packingList,
        IsPlaced: true,
      })
      reloadFromServer()
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }, [
    canUseIncome, fromDate, hasPermission, invoice, isDirty, isSaving, packingList, permissions.post,
    reloadFromServer, selectedStorage, setConfirmCarryOut, setError, setSaving, source, t,
    tryStartSaving,
  ])

  const handleProductIncome = useCallback(async () => {
    if (!hasPermission(permissions.capitalize) || !canUseIncome || isSaving || isPlacementLocked(invoice, packingList)) {
      return
    }

    if (!packingList || !selectedStorage?.NetUid) {
      notifications.show({ color: 'red', message: t('Виберіть склад') })
      return
    }

    if (isDirty) {
      notifications.show({ color: 'red', message: t('Збережіть зміни перед оприходуванням') })
      return
    }

    if (!isValidDateInputValue(fromDate)) {
      notifications.show({ color: 'yellow', message: t('Вкажіть коректну дату') })
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      await createProductIncomeFromPackingListDynamic(
        source,
        'capitalize',
        toIso(fromDate),
        selectedStorage.NetUid,
        packingList,
      )
      reloadFromServer()
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : t('Не вдалося виконати запит'))
    } finally {
      setSaving(false)
    }
  }, [
    canUseIncome, fromDate, hasPermission, invoice, isDirty, isSaving, packingList, permissions.capitalize,
    reloadFromServer, selectedStorage, setError, setSaving, source, t,
    tryStartSaving,
  ])

  const placementStatus = useMemo(() => {
    const placementState = getProductIncomePlacementState(invoice, packingList)

    if (placementState === 'received') {
      return t('Оприходуваний')
    }

    if (placementState === 'partially-received') {
      return t('Частково оприходуваний')
    }

    return t('Не оприходуваний')
  }, [invoice, packingList, t])

  const totalQty = useMemo(
    () =>
      (packingList?.PackingListPackageOrderItems || []).reduce((total, item) => total + (item.Qty || 0), 0),
    [packingList],
  )

  return {
    cancelDiscardChanges, columnModalOpen, columnToRemove, confirmCarryOut, confirmDiscardChanges, confirmRemoveColumn,
    drawer, error, fromDate, gridRows,
    closePzDownload, handleAddColumn, handleAllReadyToPlace, handleApplyPlacements, handleCalculateVat, handleCarryOut,
    handleDownloadPzDocument, handleMoveRemnants, handleOpenPlacements,
    handleProductIncome,
    canUseIncome, handleSave, invoice, isDirty, isLoading, isSaving, navigate: requestNavigate, packingList, pendingDirtyAction,
    isInvoiceAllNotPlaced: isInvoiceAllNotPlaced(invoice, packingList),
    placementStatus, productIncome, protocol, pzDownload, reloadFromServer: requestReloadFromServer,
    selectPackingList: requestSelectPackingList, selectedInvoiceId, selectedStorage, selectedStorageId,
    setColumnModalOpen, setColumnToRemove, source,
    sourceId: id,
    setConfirmCarryOut, setDrawer, setFromDate, setSelectedInvoiceId: requestSelectInvoiceId, setSelectedStorageId,
    setVatPercent, storages,
    totalQty, vatPercent,
  }
}

export type ProtocolIncomeModel = ReturnType<typeof useProtocolIncomeModel>
