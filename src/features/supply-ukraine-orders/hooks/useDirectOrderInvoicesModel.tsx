import { Badge, Text } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { formatExcelArticleColumnError } from '../../../shared/excel/excelImportError'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useI18n } from '../../../shared/i18n/useI18n'
import { buildOverlayNavigationState } from '../../../shared/routing/overlayNavigation'
import { SUPPLY_ORDER_INCOME_STATUS_LABEL } from '../../../shared/supplyOrderIncomeStatus'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableChip } from '../../../shared/ui/TableChip'
import { useAuth } from '../../auth/useAuth'
import {
  deleteDirectSupplyOrderInvoiceDocument,
  deletePackingList,
  deleteSupplyInvoice,
  getDirectSupplyOrderForInvoices,
  getDirectSupplyOrderInvoiceInformationProtocolKeys,
  getDirectSupplyOrderInvoicePaymentProtocolKeys,
  getDirectSupplyOrderInvoiceResponsibleUsers,
  getSupplyInvoiceItemsForDirectOrder,
  getSupplyOrderInvoiceTotalsForInvoices,
  getSupplyOrderItemsForInvoices,
  updateDirectSupplyOrderInvoice,
  updateDirectSupplyOrderInvoiceItems,
  updateDirectSupplyOrderPackingLists,
  uploadDirectSupplyOrderInvoiceDocuments,
  uploadPackingListDocuments,
  uploadPackingListFile,
  uploadSupplyInvoiceFile,
} from '../api/supplyUkraineOrdersApi'
import {
  BalanceBadge,
  NumberCell,
  ProductCodeCell,
  ProductNameCell,
  TotalsBadges,
} from '../components/DirectOrderInvoicesCells'
import { createInvoiceMetadataPayload, type InvoiceMetadataForm } from '../invoiceMetadataPayload'
import { createPackListMetadataSavePlan } from '../packListDocumentSavePlan'
import type {
  InvoiceUploadForm,
  PackListMetadataForm,
  PackListUploadForm,
} from '../pages/SupplyUkraineDirectOrderInvoicesModals'
import { hasSupplyProForm } from '../proFormHelpers'
import type {
  PackingList,
  PackingListPackageOrderItem,
  SupplyInvoice,
  SupplyInvoiceOrderItem,
  SupplyOrderItem,
} from '../types'
import {
  buildInvoiceBalanceRows,
  buildPackListBalanceRows,
  createInvoiceProtocolsPayload,
  createPackListMetadataDraft,
  findSavedPackList,
  formatMoney,
  formatNumber,
  getInvoiceItemProduct,
  getInvoiceOrderItemOrderKey,
  getInvoiceMetadataValidationMessage,
  getInvoiceUploadValidationMessage,
  getOrderItemTotal,
  getPackingListInvoiceItemKey,
  getPackListItemAmount,
  getPackListUploadValidationMessage,
  getSelectedInvoice,
  getSupplyOrderItemKey,
  getValidPackListNetId,
  INITIAL_PAGE_STATE,
  loadInvoiceDetails,
  mergeInvoiceDetails,
  mergeSupplyInvoiceData,
  normalizeDateTimeInput,
  pageStateReducer,
  PERMISSION_ADD_INVOICE,
  PERMISSION_ADD_PACK_LIST,
  PERMISSION_EDIT_INVOICE,
  PERMISSION_REMOVE_INVOICE,
  PERMISSION_REMOVE_PACK_LIST,
  toInvoiceParseConfiguration,
  toPackingListsPayload,
  toPackListParseConfiguration,
  toSupplyInvoiceItemsPayload,
  upsertInvoice,
  upsertPackList,
  upsertPackListMetadata,
  type InvoiceBalanceRow,
  type PackListBalanceRow,
} from '../utils/directOrderInvoicesHelpers'

export function useSupplyUkraineDirectOrderInvoicesPageModel() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const { id } = useParams<{ id: string }>()
  const [productCardNetId, setProductCardNetId] = useState<string | null>(null)
  const [state, setPageState] = useReducer(pageStateReducer, INITIAL_PAGE_STATE)
  const {
    activeTab,
    deleteInvoiceCandidate,
    deletePackListCandidate,
    error,
    invoiceDetailsByNetId,
    invoiceEditor,
    invoiceRefreshSeq,
    invoiceUploadOpen,
    informationProtocolKeys,
    isInvoiceLoading,
    isLoading,
    isProtocolDictionariesLoading,
    isSaving,
    order,
    orderItems,
    packListEditor,
    packListUploadOpen,
    paymentProtocolKeys,
    responsibleUsers,
    selectedInvoiceNetId,
    selectedPackListNetId,
    totals,
  } = state

  const invoices = useMemo(() => order?.SupplyInvoices || [], [order?.SupplyInvoices])
  const selectedInvoice = useMemo(
    () => getSelectedInvoice(selectedInvoiceNetId, invoiceDetailsByNetId, invoices),
    [invoiceDetailsByNetId, invoices, selectedInvoiceNetId],
  )
  const selectedPackList = useMemo(
    () => (selectedInvoice?.PackingLists || []).find((packList) => packList.NetUid === selectedPackListNetId) || null,
    [selectedInvoice, selectedPackListNetId],
  )
  const canManageInvoices = hasSupplyProForm(order)
  const canAddInvoice = canManageInvoices && hasPermission(PERMISSION_ADD_INVOICE)
  const canEditInvoice = canManageInvoices && hasPermission(PERMISSION_EDIT_INVOICE)
  const canAddPackList = canManageInvoices && hasPermission(PERMISSION_ADD_PACK_LIST)
  const canRemoveInvoice = canManageInvoices && hasPermission(PERMISSION_REMOVE_INVOICE)
  const canRemovePackList = canManageInvoices && hasPermission(PERMISSION_REMOVE_PACK_LIST)
  const canShowPackListUpload = Boolean(selectedInvoice && canAddPackList)
  const isBusy = isSaving || isLoading || isInvoiceLoading

  const detailedInvoices = useMemo(
    () => invoices.map((invoice) => (invoice.NetUid ? invoiceDetailsByNetId[invoice.NetUid] || invoice : invoice)),
    [invoiceDetailsByNetId, invoices],
  )
  const invoiceBalanceRows = useMemo(
    () => buildInvoiceBalanceRows(orderItems, detailedInvoices),
    [detailedInvoices, orderItems],
  )
  const invoiceBalanceByOrderItemKey = useMemo(
    () => new Map(invoiceBalanceRows.map((row) => [row.key, row])),
    [invoiceBalanceRows],
  )
  const orderRows = useMemo(
    () => orderItems.map((item) => {
      const balance = invoiceBalanceByOrderItemKey.get(getSupplyOrderItemKey(item))

      return {
        ...item,
        IsError: balance?.isError || false,
        QtyDifference: balance?.difference || 0,
      }
    }),
    [invoiceBalanceByOrderItemKey, orderItems],
  )
  const selectedInvoiceItems = useMemo(
    () => selectedInvoice?.SupplyInvoiceOrderItems || [],
    [selectedInvoice],
  )
  const packListBalanceRows = useMemo(
    () => (selectedInvoice ? buildPackListBalanceRows(selectedInvoice) : []),
    [selectedInvoice],
  )
  const packListBalanceByInvoiceItemKey = useMemo(
    () => new Map(packListBalanceRows.map((row) => [row.key, row])),
    [packListBalanceRows],
  )
  const selectedPackListItems = useMemo(
    () => selectedPackList?.PackingListPackageOrderItems || [],
    [selectedPackList],
  )
  const hasInvoiceMismatch = invoiceBalanceRows.some((row) => row.isError)
  const hasPackListMismatch = packListBalanceRows.some((row) => row.isError)

  const orderItemColumns = useOrderItemColumns(setProductCardNetId)
  const invoiceItemColumns = useInvoiceItemColumns({
    balanceByOrderItemKey: invoiceBalanceByOrderItemKey,
    onOpenProductCard: setProductCardNetId,
  })
  const packListItemColumns = usePackListItemColumns({
    balanceByInvoiceItemKey: packListBalanceByInvoiceItemKey,
    onOpenProductCard: setProductCardNetId,
  })
  const orderTotalsToolbar = useMemo(() => <TotalsBadges totals={totals} />, [totals])

  useEffect(() => {
    let cancelled = false

    async function loadData() {
      if (!id) {
        setPageState({ error: t('Не задано ідентифікатор замовлення'), isLoading: false })
        return
      }

      setPageState({ error: null, isLoading: true })

      try {
        const [nextOrder, nextItems, nextTotals] = await Promise.all([
          getDirectSupplyOrderForInvoices(id),
          getSupplyOrderItemsForInvoices(id),
          getSupplyOrderInvoiceTotalsForInvoices(id),
        ])
        const invoiceDetails = await loadInvoiceDetails(nextOrder)

        if (!cancelled) {
          setPageState((current) => {
            const nextSelectedInvoiceNetId = current.selectedInvoiceNetId || nextOrder?.SupplyInvoices?.[0]?.NetUid || null
            const invoice = getSelectedInvoice(nextSelectedInvoiceNetId, invoiceDetails, nextOrder?.SupplyInvoices || [])

            return {
              invoiceDetailsByNetId: invoiceDetails,
              order: nextOrder,
              orderItems: nextItems,
              selectedInvoiceNetId: nextSelectedInvoiceNetId,
              selectedPackListNetId: getValidPackListNetId(current.selectedPackListNetId, invoice),
              totals: nextTotals,
            }
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setPageState({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити замовлення'),
            order: null,
          })
        }
      } finally {
        if (!cancelled) {
          setPageState({ isLoading: false })
        }
      }
    }

    void loadData()

    return () => {
      cancelled = true
    }
  }, [id, t])

  useEffect(() => {
    if (!canEditInvoice) {
      setPageState({
        informationProtocolKeys: [],
        isProtocolDictionariesLoading: false,
        paymentProtocolKeys: [],
        responsibleUsers: [],
      })
      return
    }

    let cancelled = false

    async function loadProtocolDictionaries() {
      setPageState({ isProtocolDictionariesLoading: true })

      try {
        const [nextPaymentKeys, nextInformationKeys, nextUsers] = await Promise.all([
          getDirectSupplyOrderInvoicePaymentProtocolKeys(),
          getDirectSupplyOrderInvoiceInformationProtocolKeys(),
          getDirectSupplyOrderInvoiceResponsibleUsers(),
        ])

        if (!cancelled) {
          setPageState({
            informationProtocolKeys: nextInformationKeys,
            paymentProtocolKeys: nextPaymentKeys,
            responsibleUsers: nextUsers,
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          notifications.show({
            color: 'red',
            message: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники протоколів'),
          })
        }
      } finally {
        if (!cancelled) {
          setPageState({ isProtocolDictionariesLoading: false })
        }
      }
    }

    void loadProtocolDictionaries()

    return () => {
      cancelled = true
    }
  }, [canEditInvoice, t])

  const lastFetchedRefreshSeqRef = useRef(0)

  useEffect(() => {
    const forceRefresh = invoiceRefreshSeq !== lastFetchedRefreshSeqRef.current
    lastFetchedRefreshSeqRef.current = invoiceRefreshSeq

    if (!selectedInvoiceNetId || (!forceRefresh && invoiceDetailsByNetId[selectedInvoiceNetId])) {
      return
    }

    let cancelled = false

    async function loadInvoice(invoiceNetId: string) {
      setPageState({ isInvoiceLoading: true })

      try {
        const invoice = await getSupplyInvoiceItemsForDirectOrder(invoiceNetId)

        if (!cancelled) {
          setPageState((current) => ({
            invoiceDetailsByNetId: invoice?.NetUid
              ? { ...current.invoiceDetailsByNetId, [invoice.NetUid]: invoice }
              : current.invoiceDetailsByNetId,
            selectedPackListNetId: getValidPackListNetId(current.selectedPackListNetId, invoice),
          }))
        }
      } catch (loadError) {
        if (!cancelled) {
          notifications.show({
            color: 'red',
            message: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити інвойс'),
          })
        }
      } finally {
        if (!cancelled) {
          setPageState({ isInvoiceLoading: false })
        }
      }
    }

    void loadInvoice(selectedInvoiceNetId)

    return () => {
      cancelled = true
    }
  }, [invoiceDetailsByNetId, invoiceRefreshSeq, selectedInvoiceNetId, t])

  async function reloadOrder(nextSelectedInvoiceNetId = selectedInvoiceNetId) {
    if (!id) {
      return
    }

    setPageState({ error: null, isLoading: true })

    try {
      const [nextOrder, nextItems, nextTotals] = await Promise.all([
        getDirectSupplyOrderForInvoices(id),
        getSupplyOrderItemsForInvoices(id),
        getSupplyOrderInvoiceTotalsForInvoices(id),
      ])
      const invoiceDetails = await loadInvoiceDetails(nextOrder)

      const invoiceNetId = nextSelectedInvoiceNetId && nextOrder?.SupplyInvoices?.some((invoice) => invoice.NetUid === nextSelectedInvoiceNetId)
        ? nextSelectedInvoiceNetId
        : nextOrder?.SupplyInvoices?.[0]?.NetUid || null
      const invoice = invoiceNetId ? invoiceDetails[invoiceNetId] || null : null

      setPageState((current) => ({
        invoiceDetailsByNetId: invoiceDetails,
        order: nextOrder,
        orderItems: nextItems,
        selectedInvoiceNetId: invoiceNetId,
        selectedPackListNetId: getValidPackListNetId(current.selectedPackListNetId, invoice),
        totals: nextTotals,
      }))
    } catch (loadError) {
      setPageState({ error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити замовлення') })
    } finally {
      setPageState({ isLoading: false })
    }
  }

  async function submitInvoice(form: InvoiceUploadForm) {
    return runActionOnce('submitInvoice', async () => {
      if (!hasPermission(PERMISSION_ADD_INVOICE)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!id) {
        return
      }

      const validationMessage = getInvoiceUploadValidationMessage(form)

      if (validationMessage) {
        notifications.show({ color: 'red', message: t(validationMessage) })
        return
      }

      const parseConfiguration = toInvoiceParseConfiguration(form)

      if (!parseConfiguration) {
        notifications.show({ color: 'red', message: t('Перевірте колонки імпорту') })
        return
      }

      const file = form.file

      if (!file) {
        return
      }

      setPageState({ isSaving: true })

      try {
        const invoice = await uploadSupplyInvoiceFile({
          file,
          invoice: {
            Comment: form.comment.trim(),
            DateFrom: normalizeDateTimeInput(form.dateFrom),
            Number: form.number.trim(),
          },
          parseConfiguration,
          supplyOrderNetId: id,
        })

        notifications.show({ color: 'green', message: t('Інвойс завантажено') })
        setPageState({ invoiceUploadOpen: false })
        await reloadOrder(invoice?.NetUid || selectedInvoiceNetId)
        if (invoice) {
          mergeUploadedInvoice(invoice)
        }
      } catch (saveError) {
        notifications.show({
          color: 'red',
          message: formatExcelArticleColumnError(
            saveError,
            parseConfiguration.VendorCodeColumnNumber,
            t('Не вдалося виконати запит'),
          ),
        })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function submitPackList(form: PackListUploadForm) {
    return runActionOnce('submitPackList', async () => {
      if (!hasPermission(PERMISSION_ADD_PACK_LIST)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      const invoiceNetId = form.invoiceNetId
      if (!invoiceNetId || !invoices.some((invoice) => invoice.NetUid === invoiceNetId)) {
        notifications.show({ color: 'red', message: t('Оберіть інвойс') })
        return
      }

      const validationMessage = getPackListUploadValidationMessage(form)

      if (validationMessage) {
        notifications.show({ color: 'red', message: t(validationMessage) })
        return
      }

      const parseConfiguration = toPackListParseConfiguration(form)

      if (!parseConfiguration) {
        notifications.show({ color: 'red', message: t('Перевірте колонки імпорту') })
        return
      }

      const file = form.file

      if (!file) {
        return
      }

      setPageState({ isSaving: true })

      try {
        const packList = await uploadPackingListFile({
          file,
          packingList: {
            Comment: form.comment.trim(),
            FromDate: normalizeDateTimeInput(form.dateFrom),
            InvNo: form.number.trim(),
            No: form.number.trim(),
          },
          parseConfiguration,
          supplyInvoiceNetId: invoiceNetId,
        })

        notifications.show({ color: 'green', message: t('Пак лист завантажено') })
        setPageState({ packListUploadOpen: false })
        await reloadOrder(invoiceNetId)
        if (packList) {
          mergeUploadedPackList(invoiceNetId, packList)
        }
      } catch (saveError) {
        notifications.show({
          color: 'red',
          message: formatExcelArticleColumnError(
            saveError,
            parseConfiguration.VendorCodeColumnNumber,
            t('Не вдалося виконати запит'),
          ),
        })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  function mergeUploadedInvoice(invoice: SupplyInvoice) {
    setPageState((current) => {
      const nextInvoice = invoice.NetUid && current.invoiceDetailsByNetId[invoice.NetUid]
        ? mergeSupplyInvoiceData(current.invoiceDetailsByNetId[invoice.NetUid], invoice)
        : invoice

      return {
        activeTab: 'invoices',
        invoiceDetailsByNetId: nextInvoice.NetUid
          ? { ...current.invoiceDetailsByNetId, [nextInvoice.NetUid]: nextInvoice }
          : current.invoiceDetailsByNetId,
        order: current.order
          ? { ...current.order, SupplyInvoices: upsertInvoice(current.order.SupplyInvoices || [], nextInvoice) }
          : current.order,
        selectedInvoiceNetId: nextInvoice.NetUid || current.selectedInvoiceNetId,
        selectedPackListNetId: getValidPackListNetId(current.selectedPackListNetId, nextInvoice),
      }
    })
  }

  function mergeUploadedPackList(invoiceNetUid: string, packList: PackingList) {
    setPageState((current) => {
      const currentInvoice = getSelectedInvoice(invoiceNetUid, current.invoiceDetailsByNetId, current.order?.SupplyInvoices || [])

      if (!currentInvoice) {
        return {
          activeTab: 'packlists',
          selectedPackListNetId: packList.NetUid || current.selectedPackListNetId,
        }
      }

      const nextInvoice = {
        ...currentInvoice,
        PackingLists: upsertPackList(currentInvoice.PackingLists || [], packList),
      }

      return {
        activeTab: 'packlists',
        invoiceDetailsByNetId: invoiceNetUid
          ? { ...current.invoiceDetailsByNetId, [invoiceNetUid]: nextInvoice }
          : current.invoiceDetailsByNetId,
        order: current.order
          ? { ...current.order, SupplyInvoices: upsertInvoice(current.order.SupplyInvoices || [], nextInvoice) }
          : current.order,
        selectedInvoiceNetId: invoiceNetUid || current.selectedInvoiceNetId,
        selectedPackListNetId: packList.NetUid || current.selectedPackListNetId,
      }
    })
  }

  async function confirmDeleteInvoice() {
    return runActionOnce('confirmDeleteInvoice', async () => {
      if (!hasPermission(PERMISSION_REMOVE_INVOICE)) {
        setPageState({ deleteInvoiceCandidate: null })
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!deleteInvoiceCandidate?.NetUid) {
        setPageState({ deleteInvoiceCandidate: null })
        return
      }

      setPageState({ isSaving: true })

      try {
        await deleteSupplyInvoice(deleteInvoiceCandidate.NetUid)
        notifications.show({ color: 'green', message: t('Інвойс видалено') })
        setPageState({
          deleteInvoiceCandidate: null,
          selectedInvoiceNetId: null,
          selectedPackListNetId: null,
        })
        await reloadOrder(null)
      } catch (deleteError) {
        notifications.show({ color: 'red', message: deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити інвойс') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function confirmDeletePackList() {
    return runActionOnce('confirmDeletePackList', async () => {
      if (!hasPermission(PERMISSION_REMOVE_PACK_LIST)) {
        setPageState({ deletePackListCandidate: null })
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!deletePackListCandidate?.NetUid) {
        setPageState({ deletePackListCandidate: null })
        return
      }

      setPageState({ isSaving: true })

      try {
        await deletePackingList(deletePackListCandidate.NetUid)
        notifications.show({ color: 'green', message: t('Пак лист видалено') })
        setPageState({ deletePackListCandidate: null })
        await reloadOrder(selectedInvoiceNetId)
      } catch (deleteError) {
        notifications.show({ color: 'red', message: deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити пак лист') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function saveInvoiceItems() {
    return runActionOnce('saveInvoiceItems', async () => {
      if (!hasPermission(PERMISSION_EDIT_INVOICE)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!selectedInvoice?.NetUid) {
        notifications.show({ color: 'red', message: t('Оберіть інвойс') })
        return
      }

      if (hasInvoiceMismatch) {
        notifications.show({ color: 'red', message: t('Кількості інвойсів не збігаються із замовленням') })
        return
      }

      setPageState({ isSaving: true })

      try {
        const updatedInvoice = await updateDirectSupplyOrderInvoiceItems(toSupplyInvoiceItemsPayload(selectedInvoice))
        const nextDetails = mergeInvoiceDetails(invoiceDetailsByNetId, [updatedInvoice])

        setPageState({ invoiceDetailsByNetId: nextDetails })
        notifications.show({ color: 'green', message: t('Рядки інвойсів збережено') })
        await reloadOrder(selectedInvoiceNetId)
      } catch (saveError) {
        notifications.show({ color: 'red', message: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти інвойси') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function savePackingLists() {
    if (!hasPermission(PERMISSION_ADD_PACK_LIST)) {
      notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
      return
    }

    if (!selectedInvoice?.NetUid) {
      notifications.show({ color: 'red', message: t('Оберіть інвойс') })
      return
    }

    if (hasPackListMismatch) {
      notifications.show({ color: 'red', message: t('Кількості пак листів не збігаються з інвойсом') })
      return
    }

    setPageState({ isSaving: true })

    try {
      const updatedInvoice = await updateDirectSupplyOrderPackingLists(toPackingListsPayload(selectedInvoice))

      if (updatedInvoice?.NetUid) {
        setPageState((current) => ({
          invoiceDetailsByNetId: {
            ...current.invoiceDetailsByNetId,
            [updatedInvoice.NetUid || '']: updatedInvoice,
          },
        }))
      }

      notifications.show({ color: 'green', message: t('Пак листи збережено') })
      await reloadOrder(selectedInvoice.NetUid)
    } catch (saveError) {
      notifications.show({ color: 'red', message: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти пак листи') })
    } finally {
      setPageState({ isSaving: false })
    }
  }

  async function saveInvoiceMetadata(form: InvoiceMetadataForm) {
    return runActionOnce('saveInvoiceMetadata', async () => {
      if (!hasPermission(PERMISSION_EDIT_INVOICE)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!id || !selectedInvoice?.NetUid) {
        notifications.show({ color: 'red', message: t('Оберіть інвойс') })
        return
      }

      const validationMessage = getInvoiceMetadataValidationMessage(form, selectedInvoice)

      if (validationMessage) {
        notifications.show({ color: 'red', message: t(validationMessage) })
        return
      }

      const deletedDocumentNetIds = form.documents.reduce<string[]>((result, document) => {
        if (document.Deleted && document.NetUid) {
          result.push(document.NetUid)
        }

        return result
      }, [])
      const invoicePayload = createInvoiceMetadataPayload(selectedInvoice, form)

      setPageState({ isSaving: true })

      try {
        const updatedInvoice = await updateDirectSupplyOrderInvoice(id, invoicePayload)
        const invoiceForUpload = updatedInvoice || invoicePayload

        await Promise.all(deletedDocumentNetIds.map(deleteDirectSupplyOrderInvoiceDocument))

        if (form.files.length > 0) {
          await uploadDirectSupplyOrderInvoiceDocuments({
            files: form.files,
            invoice: invoiceForUpload,
            supplyOrderNetId: id,
          })
        }

        notifications.show({ color: 'green', message: t('Інвойс збережено') })
        setPageState({ invoiceEditor: null })
        await reloadOrder(selectedInvoice.NetUid)
      } catch (saveError) {
        notifications.show({ color: 'red', message: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти інвойс') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function saveInvoiceProtocols(invoice: SupplyInvoice) {
    return runActionOnce('saveInvoiceProtocols', async () => {
      if (!hasPermission(PERMISSION_EDIT_INVOICE)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!id || !selectedInvoice?.NetUid) {
        notifications.show({ color: 'red', message: t('Оберіть інвойс') })
        return
      }

      setPageState({ isSaving: true })

      try {
        const invoicePayload = createInvoiceProtocolsPayload(invoice)
        const updatedInvoice = await updateDirectSupplyOrderInvoice(id, invoicePayload)
        const invoiceForReload = updatedInvoice?.NetUid || invoice.NetUid || selectedInvoice.NetUid

        if (updatedInvoice) {
          setPageState((current) => ({
            invoiceDetailsByNetId: mergeInvoiceDetails(current.invoiceDetailsByNetId, [updatedInvoice]),
          }))
        }

        notifications.show({ color: 'green', message: t('Протоколи інвойса збережено') })
        await reloadOrder(invoiceForReload)
      } catch (saveError) {
        notifications.show({ color: 'red', message: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти протоколи') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  async function savePackListMetadata(form: PackListMetadataForm) {
    return runActionOnce('savePackListMetadata', async () => {
      if (!hasPermission(PERMISSION_ADD_PACK_LIST)) {
        notifications.show({ color: 'red', message: t('Недостатньо прав для цієї дії') })
        return
      }

      if (!selectedInvoice?.NetUid) {
        notifications.show({ color: 'red', message: t('Оберіть інвойс') })
        return
      }

      const savePlan = createPackListMetadataSavePlan(
        createPackListMetadataDraft(packListEditor?.packList, form),
      )
      const invoiceForMetadata = upsertPackListMetadata(selectedInvoice, savePlan.metadataDraft)

      setPageState({ isSaving: true })

      try {
        const updatedInvoice = await updateDirectSupplyOrderPackingLists(toPackingListsPayload(invoiceForMetadata))
        const invoiceAfterMetadata = updatedInvoice || selectedInvoice
        const savedPackList = findSavedPackList(invoiceAfterMetadata, savePlan.metadataDraft)

        if (form.files.length > 0) {
          if (!savedPackList) {
            throw new Error(t('Не вдалося знайти збережений пак лист для документів'))
          }

          if (savePlan.pendingDocuments.length !== form.files.length) {
            throw new Error(t('Не вдалося зіставити вибрані файли з документами пак листа'))
          }

          await uploadPackingListDocuments({
            ...savedPackList,
            InvoiceDocuments: savePlan.pendingDocuments.map((document) => ({
              ...document,
              PackingListId: savedPackList.Id,
            })),
          }, form.files)
        }

        notifications.show({ color: 'green', message: t('Пак лист збережено') })
        setPageState({ packListEditor: null })
        await reloadOrder(invoiceAfterMetadata.NetUid || selectedInvoice.NetUid)
      } catch (saveError) {
        notifications.show({ color: 'red', message: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти пак лист') })
      } finally {
        setPageState({ isSaving: false })
      }
    })
  }

  return {
    activeTab,
    canAddInvoice,
    canEditInvoice,
    canAddPackList,
    canRemoveInvoice,
    canRemovePackList,
    canShowPackListUpload,
    confirmDeleteInvoice,
    confirmDeletePackList,
    deleteInvoiceCandidate,
    deletePackListCandidate,
    error,
    invoiceBalanceByOrderItemKey,
    invoiceBalanceRows,
    invoiceDetailsByNetId,
    invoiceEditor,
    invoiceItemColumns,
    invoiceUploadOpen,
    invoices,
    informationProtocolKeys,
    isBusy,
    isInvoiceLoading,
    isLoading,
    isProtocolDictionariesLoading,
    isSaving,
    order,
    orderItemColumns,
    orderItems,
    orderRows,
    orderTotalsToolbar,
    packListBalanceByInvoiceItemKey,
    packListBalanceRows,
    packListItemColumns,
    packListEditor,
    packListUploadOpen,
    paymentProtocolKeys,
    productCardNetId,
    reloadOrder,
    responsibleUsers,
    saveInvoiceMetadata,
    saveInvoiceItems,
    saveInvoiceProtocols,
    savePackListMetadata,
    savePackingLists,
    selectedInvoice,
    selectedInvoiceItems,
    selectedInvoiceNetId,
    selectedPackList,
    selectedPackListItems,
    selectedPackListNetId,
    setPageState,
    setProductCardNetId,
    submitInvoice,
    submitPackList,
    goBack: () => navigate(`/orders/ukraine/all/edit/${id || ''}`, {
      state: buildOverlayNavigationState(location),
    }),
  }
}

export type DirectOrderInvoicesPageModel = ReturnType<typeof useSupplyUkraineDirectOrderInvoicesPageModel>

function useOrderItemColumns(onOpenProductCard: (productNetId: string) => void): DataTableColumn<SupplyOrderItem>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<SupplyOrderItem>[]>(
    () => [
      { id: 'code', header: t('Код'), width: 130, accessor: (item) => item.Product?.VendorCode, cell: (item) => <ProductCodeCell product={item.Product} onOpenProductCard={onOpenProductCard} /> },
      { id: 'name', header: t('Товар'), minWidth: 260, accessor: (item) => item.Product?.Name, cell: (item) => <ProductNameCell product={item.Product} onOpenProductCard={onOpenProductCard} /> },
      { id: 'qty', header: t('Кількість'), width: 120, align: 'right', accessor: (item) => item.Qty, cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatNumber(item.Qty)}</Text> },
      { id: 'leftToInvoice', header: t('Залишок'), width: 120, align: 'right', accessor: (item) => item.QtyDifference, cell: (item) => <BalanceBadge value={item.QtyDifference || 0} /> },
      { id: 'price', header: t('Ціна'), width: 120, align: 'right', accessor: (item) => item.UnitPrice, cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatMoney(item.UnitPrice)}</Text> },
      { id: 'total', header: t('Сума нетто'), width: 130, align: 'right', accessor: (item) => getOrderItemTotal(item), cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatMoney(getOrderItemTotal(item))}</Text> },
      { id: 'placed', header: t(SUPPLY_ORDER_INCOME_STATUS_LABEL), width: 120, accessor: (item) => item.IsPlaced, cell: (item) => <TableChip tone={item.IsPlaced ? 'success' : 'danger'} value={item.IsPlaced ? t('Так') : t('Ні')} /> },
    ],
    [onOpenProductCard, t],
  )
}

function useInvoiceItemColumns({
  balanceByOrderItemKey,
  onOpenProductCard,
}: {
  balanceByOrderItemKey: Map<string, InvoiceBalanceRow>
  onOpenProductCard: (productNetId: string) => void
}): DataTableColumn<SupplyInvoiceOrderItem>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<SupplyInvoiceOrderItem>[]>(
    () => [
      { id: 'code', header: t('Код'), width: 130, accessor: (item) => getInvoiceItemProduct(item)?.VendorCode, cell: (item) => <ProductCodeCell product={getInvoiceItemProduct(item)} onOpenProductCard={onOpenProductCard} /> },
      { id: 'name', header: t('Товар'), minWidth: 260, accessor: (item) => getInvoiceItemProduct(item)?.Name, cell: (item) => <ProductNameCell product={getInvoiceItemProduct(item)} onOpenProductCard={onOpenProductCard} /> },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 150,
        align: 'right',
        accessor: (item) => item.Qty,
        cell: (item) => <NumberCell value={formatNumber(item.Qty)} />,
      },
      {
        id: 'leftToInvoice',
        header: t('Залишок'),
        width: 120,
        align: 'right',
        accessor: (item) => balanceByOrderItemKey.get(getInvoiceOrderItemOrderKey(item))?.difference,
        cell: (item) => <BalanceBadge value={balanceByOrderItemKey.get(getInvoiceOrderItemOrderKey(item))?.difference || 0} />,
      },
      { id: 'price', header: t('Ціна'), width: 120, align: 'right', accessor: (item) => item.UnitPrice, cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatMoney(item.UnitPrice)}</Text> },
      { id: 'total', header: t('Сума нетто'), width: 130, align: 'right', accessor: (item) => item.TotalAmount, cell: (item) => <NumberCell value={formatMoney(item.TotalAmount || (item.UnitPrice || 0) * (item.Qty || 0))} /> },
      { id: 'imported', header: t('Імпорт'), width: 110, accessor: (item) => item.ProductIsImported, cell: (item) => <Badge className={item.ProductIsImported ? 'app-role-pill is-green' : 'app-role-pill is-gray'} variant="light">{item.ProductIsImported ? t('Так') : t('Ні')}</Badge> },
    ],
    [balanceByOrderItemKey, onOpenProductCard, t],
  )
}

function usePackListItemColumns({
  balanceByInvoiceItemKey,
  onOpenProductCard,
}: {
  balanceByInvoiceItemKey: Map<string, PackListBalanceRow>
  onOpenProductCard: (productNetId: string) => void
}): DataTableColumn<PackingListPackageOrderItem>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<PackingListPackageOrderItem>[]>(
    () => [
      { id: 'code', header: t('Код'), width: 130, accessor: (item) => item.SupplyInvoiceOrderItem?.Product?.VendorCode, cell: (item) => <ProductCodeCell product={item.SupplyInvoiceOrderItem?.Product} onOpenProductCard={onOpenProductCard} /> },
      { id: 'name', header: t('Товар'), minWidth: 260, accessor: (item) => item.SupplyInvoiceOrderItem?.Product?.Name, cell: (item) => <ProductNameCell product={item.SupplyInvoiceOrderItem?.Product} onOpenProductCard={onOpenProductCard} /> },
      { id: 'netUnit', header: t('Нетто од.'), width: 120, align: 'right', accessor: (item) => item.NetWeight, cell: (item) => <NumberCell value={formatNumber(item.NetWeight)} /> },
      { id: 'grossUnit', header: t('Брутто од.'), width: 120, align: 'right', accessor: (item) => item.GrossWeight, cell: (item) => <NumberCell value={formatNumber(item.GrossWeight)} /> },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 150,
        align: 'right',
        accessor: (item) => item.Qty,
        cell: (item) => <NumberCell value={formatNumber(item.Qty)} />,
      },
      {
        id: 'leftToPack',
        header: t('Залишок'),
        width: 120,
        align: 'right',
        accessor: (item) => balanceByInvoiceItemKey.get(getPackingListInvoiceItemKey(item))?.difference,
        cell: (item) => <BalanceBadge value={balanceByInvoiceItemKey.get(getPackingListInvoiceItemKey(item))?.difference || 0} />,
      },
      { id: 'net', header: t('Нетто'), width: 120, align: 'right', accessor: (item) => item.TotalNetWeight, cell: (item) => <NumberCell value={formatNumber(item.TotalNetWeight)} /> },
      { id: 'gross', header: t('Брутто'), width: 120, align: 'right', accessor: (item) => item.TotalGrossWeight, cell: (item) => <NumberCell value={formatNumber(item.TotalGrossWeight)} /> },
      { id: 'price', header: t('Ціна'), width: 120, align: 'right', accessor: (item) => item.UnitPrice, cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatMoney(item.UnitPrice)}</Text> },
      { id: 'total', header: t('Сума нетто'), width: 130, align: 'right', accessor: (item) => getPackListItemAmount(item), cell: (item) => <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{formatMoney(getPackListItemAmount(item))}</Text> },
    ],
    [balanceByInvoiceItemKey, onOpenProductCard, t],
  )
}
