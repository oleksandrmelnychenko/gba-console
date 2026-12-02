import './resales-page.css'
import './resale-detail-sheet.css'
import './resale-consignment-note.css'
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Card,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Check, Download, Pencil, RefreshCw, RotateCcw, Search, Truck } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { getBackgroundLocation, getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import {
  DocumentDetailChip,
  DocumentDetailLayout,
  DocumentDetailSection,
  DocumentDetailSummary,
} from '../../../shared/ui/document-detail/DocumentDetail'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { SalesDashboardShell } from '../../../shared/ui/SalesDashboardShell'
import { TableChip } from '../../../shared/ui/TableChip'
import { useAuth } from '../../auth/useAuth'
import {
  changeResaleToInvoice,
  completeResale,
  exportResaleDocument,
  getResaleByNetId,
  recalculateResale,
  updateResale,
} from '../api/resalesApi'
import {
  PRODUCT_DETAILS_PERMISSION,
  RESALE_COMPLETE_PERMISSION,
  RESALE_CONSIGNMENT_NOTE_PERMISSION,
  RESALE_CONVERT_PERMISSION,
  RESALE_DOCUMENT_EXPORT_PERMISSION,
  RESALE_EDIT_PERMISSION,
} from '../permissions'
import {
  type ResaleActionResult,
  type ResaleBackendWarning,
  ResaleDownloadDocumentType as DocumentType,
  type ResaleDownloadDocumentType,
  type ResaleExportDocument,
  type UpdatedResaleItemModel,
  type UpdatedResaleModel,
} from '../types'
import { useResaleClientAgreements } from '../hooks/useResaleClientAgreements'
import {
  buildClientAgreementOptionsFromList,
  DETAIL_TABLE_DEFAULT_LAYOUT,
  type DetailInfo,
  displayValue,
  findClientAgreement,
  findClientAgreementInList,
  formatAmount,
  formatDateTime,
  formatMoney,
  formatResaleProductLocation,
  formatResaleProductLocations,
  getAgreementName,
  getClientName,
  getDetailTotals,
  getResaleOldValue,
  getResaleProductLocationKey,
  getResaleStatusLabel,
  getUpdatedRowMeasureUnit,
  getUpdatedRowProduct,
  getUpdatedRowProductLocations,
  getUpdatedRowProductName,
  getUpdatedRowVendorCode,
  isResaleCompleted,
  isResaleInvoice,
  type NewResaleRouteState,
  percentFormatter,
  type ResalesRouteState,
  toNumber,
} from './resalesHelpers'
import {
  DownloadDocumentModal,
  ResaleClientSelect,
  ResaleDetailLine,
  ResaleDetailMoney,
} from './resalesShared'

const LazyResalesListPage = lazy(() =>
  import('./ResalesListPage').then((module) => ({ default: module.ResalesPage })),
)
const LazyConsignmentNoteSettingsDrawer = lazy(() =>
  import('./ConsignmentNoteSettingsDrawer').then((module) => ({
    default: module.ConsignmentNoteSettingsDrawer,
  })),
)
const LazyProductCardModal = lazy(() =>
  import('../../products/components/ProductCardModal').then((module) => ({
    default: module.ProductCardModal,
  })),
)

export function ResalePage() {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const mutatedRef = useRef(false)
  const routeState = location.state as NewResaleRouteState | null
  const hasBackground = Boolean(getBackgroundLocation(location))
  const returnPath = routeState?.returnPath || '/resales'
  const closeOverlay = useCloseOverlay(returnPath)
  const close = () => {
    if (mutatedRef.current) {
      navigate(getOverlayReturnTarget(location, returnPath).to, {
        replace: true,
        state: { mutated: true } satisfies ResalesRouteState,
      })
      return
    }
    closeOverlay()
  }

  return (
    <>
      {!hasBackground && (
        <SalesDashboardShell>
          <Suspense fallback={null}>
            <LazyResalesListPage />
          </Suspense>
        </SalesDashboardShell>
      )}
      <AppDrawer
        opened
        size="full"
        title={t('Перепродаж')}
        className="resale-detail-sheet"
        onClose={close}
      >
        <ResaleDetailContent
          onMutated={() => {
            mutatedRef.current = true
          }}
        />
      </AppDrawer>
    </>
  )
}

export default ResalePage

function ResaleDetailContent({ onMutated }: { onMutated?: () => void }) {
  const { t } = useI18n()
  const { id } = useParams()
  const { hasPermission } = useAuth()
  const canEdit = hasPermission(RESALE_EDIT_PERMISSION)
  const canConvert = hasPermission(RESALE_CONVERT_PERMISSION)
  const canComplete = hasPermission(RESALE_COMPLETE_PERMISSION)
  const canExportDocuments = hasPermission(RESALE_DOCUMENT_EXPORT_PERMISSION)
  const canPrintConsignmentNote = hasPermission(RESALE_CONSIGNMENT_NOTE_PERMISSION)
  const canOpenProductDetails = hasPermission(PRODUCT_DETAILS_PERMISSION)
  const [model, setModel] = useValueState<UpdatedResaleModel | null>(null)
  const [detailInfo, setDetailInfo] = useValueState<DetailInfo>({
    client: null,
    clientAgreement: null,
    comment: '',
  })
  const [rows, setRows] = useValueState<UpdatedResaleItemModel[]>([])
  const [isDirty, setDirty] = useValueState(false)
  const [isRecalculating, setRecalculating] = useValueState(false)
  const [isLoading, setLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const {
    agreements: loadedClientAgreements,
    isLoading: isLoadingClientAgreements,
    loadForClient: loadClientAgreements,
  } = useResaleClientAgreements(model?.ReSale.Organization?.Id)
  const [error, setError] = useValueState<string | null>(null)
  const [warning, setWarning] = useValueState<ResaleBackendWarning | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ResaleExportDocument | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [consignmentNoteOpened, setConsignmentNoteOpened] = useValueState(false)
  const [editDrawerOpened, setEditDrawerOpened] = useValueState(false)
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const [itemSearch, setItemSearch] = useValueState('')
  const [itemAvailability, setItemAvailability] = useValueState<string | null>('all')
  const [itemSpecification, setItemSpecification] = useValueState<string | null>('all')
  const [detailTableToolbarSlot, setDetailTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const recalcTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const detailRequestRef = useRef(0)
  const recalcRef = useRef<(itemModels: UpdatedResaleItemModel[]) => void>(() => {})
  const changedToInvoice = isResaleInvoice(model?.ReSale)
  const isCompleted = isResaleCompleted(model?.ReSale)
  const editFlagsRef = useRef({ canEdit, changedToInvoice, isCompleted })

  useEffect(() => {
    editFlagsRef.current = { canEdit, changedToInvoice, isCompleted }
  })

  const scheduleRecalculate = useCallback((itemModels: UpdatedResaleItemModel[]) => {
    if (recalcTimerRef.current) {
      clearTimeout(recalcTimerRef.current)
    }

    recalcTimerRef.current = setTimeout(() => {
      recalcTimerRef.current = null
      recalcRef.current(itemModels)
    }, 500)
  }, [])

  const updateRow = useCallback(
    (index: number, patch: Partial<UpdatedResaleItemModel>) => {
      const flags = editFlagsRef.current
      if (!flags.canEdit) {
        return
      }

      if (flags.changedToInvoice && typeof patch.QtyToReSale !== 'undefined') {
        return
      }

      if (
        flags.isCompleted &&
        (typeof patch.SalePrice !== 'undefined' || typeof patch.Amount !== 'undefined')
      ) {
        return
      }

      setDirty(true)
      setRows((currentRows) => {
        const nextRows = currentRows.map((row, rowIndex) =>
          rowIndex === index
            ? {
                ...row,
                ...patch,
                OldValue: getResaleOldValue(row),
              }
            : row,
        )

        scheduleRecalculate(nextRows)

        return nextRows
      })
    },
    [scheduleRecalculate, setDirty, setRows],
  )

  const updateRowQty = useCallback(
    (index: number, value: number | string) => {
      updateRow(index, { QtyToReSale: toNumber(value) })
    },
    [updateRow],
  )

  const updateRowSalePrice = useCallback(
    (index: number, value: number | string) => {
      updateRow(index, { SalePrice: toNumber(value) })
    },
    [updateRow],
  )

  const updateRowAmount = useCallback(
    (index: number, value: number | string) => {
      updateRow(index, { Amount: toNumber(value) })
    },
    [updateRow],
  )

  const columns = useResaleDetailColumns({
    canOpenProductDetails,
    isBusy: isSaving || !canEdit,
    isCompleted,
    changedToInvoice,
    onChangeAmount: updateRowAmount,
    onChangeQty: updateRowQty,
    onChangeSalePrice: updateRowSalePrice,
    onOpenProductCard: setProductCardNetId,
  })

  const applyDetailResult = useCallback(
    (
      result: ResaleActionResult<UpdatedResaleModel>,
      options?: { preserveDraftInfo?: boolean },
    ) => {
      if (result.warning) {
        setWarning(result.warning)
        return
      }

      if (result.data) {
        const nextData = result.data
        setModel(nextData)
        setRows(nextData.ReSaleItemModels || [])
        if (options?.preserveDraftInfo) {
          setDetailInfo((current) => ({
            client: nextData.ReSale.ClientAgreement?.Client || current.client,
            clientAgreement: nextData.ReSale.ClientAgreement ?? current.clientAgreement,
            comment: current.comment,
          }))
        } else {
          setDetailInfo({
            client: nextData.ReSale.ClientAgreement?.Client || null,
            clientAgreement: nextData.ReSale.ClientAgreement || null,
            comment: nextData.ReSale.Comment || '',
          })
        }
      }
    },
    [setDetailInfo, setModel, setRows, setWarning],
  )

  useEffect(() => {
    if (!id) {
      setLoading(false)
      setError(t('Не вказано ідентифікатор перепродажу'))
      return
    }

    const resaleId = id
    let cancelled = false

    async function loadResale() {
      setLoading(true)
      setError(null)
      setWarning(null)

      try {
        const result = await getResaleByNetId(resaleId)

        if (!cancelled) {
          setDirty(false)
          applyDetailResult(result)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перепродаж'),
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadResale()

    return () => {
      cancelled = true
    }
  }, [applyDetailResult, id, setDirty, setError, setLoading, setWarning, t])

  useEffect(() => {
    recalcRef.current = (itemModels: UpdatedResaleItemModel[]) => {
      void recalculate(itemModels)
    }
  })

  useEffect(
    () => () => {
      if (recalcTimerRef.current) {
        clearTimeout(recalcTimerRef.current)
      }
      detailRequestRef.current += 1
    },
    [],
  )

  const totals = useMemo(() => getDetailTotals(model, rows), [model, rows])
  const availableClientAgreements = useMemo(() => {
    const merged = [
      ...loadedClientAgreements,
      ...(detailInfo.client?.ClientAgreements || []),
    ]
    const seen = new Set<string>()
    return merged.filter((item) => {
      const key = item.NetUid || (typeof item.Id === 'number' ? String(item.Id) : '')
      if (!key || seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
  }, [detailInfo.client?.ClientAgreements, loadedClientAgreements])
  const editAgreementOptions = useMemo(() => {
    const options = buildClientAgreementOptionsFromList(
      availableClientAgreements,
      model?.ReSale.Organization,
      true,
    )
    const selected = detailInfo.clientAgreement
    const selectedValue =
      selected?.NetUid || (typeof selected?.Id === 'number' ? String(selected.Id) : '')
    if (selected && selectedValue && !options.some((option) => option.value === selectedValue)) {
      const currency = selected.Agreement?.Currency?.Code
      options.unshift({
        value: selectedValue,
        label: `${getAgreementName(selected.Agreement) || t('Угода')}${currency ? ` (${currency})` : ''}`,
      })
    }
    return options
  }, [availableClientAgreements, detailInfo.clientAgreement, model?.ReSale.Organization, t])
  const indexedRows = useMemo(
    () =>
      rows.map(
        (row, index) => ({ ...row, __rowIndex: index }) as UpdatedResaleItemModel & { __rowIndex: number },
      ),
    [rows],
  )
  const specificationOptions = useMemo(() => {
    const values = new Set<string>()

    rows.forEach((row) => {
      const value = row.ConsignmentItem?.ProductSpecification?.SpecificationCode?.trim()

      if (value) {
        values.add(value)
      }
    })

    return [
      { label: t('Усі специфікації'), value: 'all' },
      ...Array.from(values)
        .sort((left, right) => left.localeCompare(right, 'uk-UA'))
        .map((value) => ({ label: value, value })),
    ]
  }, [rows, t])
  const filteredRows = useMemo(() => {
    const query = itemSearch.trim().toLocaleLowerCase('uk-UA')

    return indexedRows.filter((row) => {
      const hasQuantity = toNumber(row.Qty) > 0
      const specificationCode =
        row.ConsignmentItem?.ProductSpecification?.SpecificationCode?.trim() || ''

      if (itemAvailability === 'available' && !hasQuantity) {
        return false
      }

      if (itemAvailability === 'unavailable' && hasQuantity) {
        return false
      }

      if (
        itemSpecification &&
        itemSpecification !== 'all' &&
        specificationCode !== itemSpecification
      ) {
        return false
      }

      if (!query) {
        return true
      }

      const searchValue = [
        getUpdatedRowVendorCode(row),
        getUpdatedRowProductName(row),
        specificationCode,
        formatResaleProductLocations(getUpdatedRowProductLocations(row)),
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('uk-UA')

      return searchValue.includes(query)
    })
  }, [indexedRows, itemAvailability, itemSearch, itemSpecification])

  function buildUpdatedModel(
    itemModels: UpdatedResaleItemModel[] = rows,
  ): UpdatedResaleModel | null {
    if (!model) {
      return null
    }

    return {
      ...model,
      ReSale: {
        ...model.ReSale,
        ClientAgreement: detailInfo.clientAgreement,
        Comment: detailInfo.comment,
      },
      ReSaleItemModels: itemModels,
    }
  }

  function cancelPendingRecalculate() {
    if (recalcTimerRef.current) {
      clearTimeout(recalcTimerRef.current)
      recalcTimerRef.current = null
    }

    detailRequestRef.current += 1
    setRecalculating(false)
  }

  async function recalculate(itemModels?: UpdatedResaleItemModel[]) {
    if (!canEdit || !id || isCompleted || isSaving) {
      return
    }

    if (recalcTimerRef.current) {
      clearTimeout(recalcTimerRef.current)
      recalcTimerRef.current = null
    }

    const nextModel = buildUpdatedModel(itemModels)

    if (!nextModel) {
      return
    }

    const requestId = detailRequestRef.current + 1
    detailRequestRef.current = requestId
    const isCurrentRequest = () =>
      detailRequestRef.current === requestId && recalcTimerRef.current === null

    setRecalculating(true)
    setError(null)
    setWarning(null)

    try {
      const result = await recalculateResale(id, nextModel)

      if (isCurrentRequest()) {
        applyDetailResult(result, { preserveDraftInfo: true })
      }
    } catch (saveError) {
      if (isCurrentRequest()) {
        setError(
          saveError instanceof Error
            ? saveError.message
            : t('Не вдалося перерахувати позиції'),
        )
      }
    } finally {
      if (detailRequestRef.current === requestId) {
        setRecalculating(false)
      }
    }
  }

  async function saveResale() {
    if (!canEdit) {
      return
    }

    if (!detailInfo.clientAgreement) {
      const message = t('Оберіть клієнта та угоду')
      setError(message)
      notifications.show({ color: 'red', message })
      return
    }

    cancelPendingRecalculate()

    const nextModel = buildUpdatedModel()

    if (!nextModel) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const result = await updateResale(nextModel)

      if (result.warning) {
        setWarning(result.warning)
        return
      }

      if (!result.data) {
        setError(
          t(
            'Не вдалося підтвердити збереження перепродажу. Оновіть дані перед повторною спробою.',
          ),
        )
        return
      }

      applyDetailResult(result)
      setDirty(false)
      setEditDrawerOpened(false)
      onMutated?.()
      notifications.show({
        color: 'green',
        message: t('Перепродаж збережено'),
      })
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : t('Не вдалося зберегти перепродаж'),
      )
    } finally {
      setSaving(false)
    }
  }

  async function changeToInvoice() {
    if (
      !canEdit ||
      !canConvert ||
      isCompleted ||
      changedToInvoice ||
      !detailInfo.clientAgreement ||
      !model?.ReSale.NetUid
    ) {
      return
    }

    cancelPendingRecalculate()

    const nextModel = buildUpdatedModel()

    if (!nextModel) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const savedResult = await updateResale(nextModel)

      if (savedResult.warning) {
        setWarning(savedResult.warning)
        return
      }

      const invoiceModel = await changeResaleToInvoice(model.ReSale.NetUid)

      if (invoiceModel) {
        setModel(invoiceModel)
        setRows(invoiceModel.ReSaleItemModels || [])
      }
      setDirty(false)
      setEditDrawerOpened(false)
      onMutated?.()
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : t('Не вдалося перевести у інвойс'),
      )
    } finally {
      setSaving(false)
    }
  }

  async function completeInvoice() {
    if (
      !canEdit ||
      !canComplete ||
      isCompleted ||
      !changedToInvoice ||
      !detailInfo.clientAgreement ||
      !model?.ReSale.NetUid
    ) {
      return
    }

    cancelPendingRecalculate()

    const nextModel = buildUpdatedModel()

    if (!nextModel) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const savedResult = await updateResale(nextModel)

      if (savedResult.warning) {
        setWarning(savedResult.warning)
        return
      }

      const completedModel = await completeResale(model.ReSale.NetUid)

      if (completedModel) {
        setModel(completedModel)
        setRows(completedModel.ReSaleItemModels || [])
      }
      setDirty(false)
      setEditDrawerOpened(false)
      onMutated?.()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося завершити інвойс'))
    } finally {
      setSaving(false)
    }
  }

  async function exportDocument(type: ResaleDownloadDocumentType) {
    if (!canExportDocuments || !model?.ReSale.NetUid) {
      return
    }

    if (!tryStartExporting()) {
      return
    }
    setError(null)

    try {
      const document = await exportResaleDocument({
        netId: model.ReSale.NetUid,
        type,
      })

      setDownloadDocument(document)
      setDownloadModalOpened(true)
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'),
      )
    } finally {
      setExporting(false)
    }
  }

  if (isLoading) {
    return (
      <Card withBorder radius="md" padding="md">
        <DataTable
          columns={columns}
          data={[]}
          defaultLayout={DETAIL_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позицій не знайдено')}
          getRowId={(_row, index) => String(index)}
          isLoading
          layoutVersion="resale-detail-items-table-3"
          loadingText={t('Завантаження перепродажу')}
          minWidth={1080}
          tableId="resale-detail-items"
        />
      </Card>
    )
  }

  if (!model) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
        {error || t('Перепродаж не знайдено')}
      </Alert>
    )
  }

  const resaleCurrencyCode = model.ReSale.ClientAgreement?.Agreement?.Currency?.Code || 'UAH'

  return (
    <Stack className="resale-detail-page" gap={8}>
      <DocumentDetailLayout
        variant="inventory"
        summary={
          <DocumentDetailSummary
            variant="inventory"
            eyebrow={t('Перепродаж')}
            title={displayValue(model.ReSale.SaleNumber?.Value)}
            status={
              <TableChip
                tone={
                  isResaleCompleted(model.ReSale) || isResaleInvoice(model.ReSale)
                    ? 'success'
                    : 'neutral'
                }
                value={getResaleStatusLabel(model.ReSale)}
              />
            }
            meta={
              <>
                <DocumentDetailChip>{formatDateTime(model.ReSale.Created)}</DocumentDetailChip>
                <DocumentDetailChip>
                  {t('Кількість')}: {formatAmount(totals.qty)}
                </DocumentDetailChip>
              </>
            }
            metrics={
              <>
                <ResaleDetailMoney
                  currencyCode={resaleCurrencyCode}
                  label={t('Сума')}
                  value={totals.amount}
                />
                <ResaleDetailMoney
                  currencyCode={resaleCurrencyCode}
                  label={t('Оплачено')}
                  value={model.ReSale.TotalPaymentAmount}
                />
                <ResaleDetailMoney
                  currencyCode={resaleCurrencyCode}
                  danger={Number(model.ReSale.DifferencePaymentAndInvoiceAmount || 0) !== 0}
                  label={t('Різниця')}
                  value={model.ReSale.DifferencePaymentAndInvoiceAmount}
                />
              </>
            }
          />
        }
      >
        {(error || warning) && (
          <Alert color={warning ? 'yellow' : 'red'} icon={<CircleAlert size={18} />} variant="light">
            <Stack gap={4}>
              <Text size="sm">{warning?.Message || error}</Text>
              {warning?.Products?.map((product) => (
                <Text key={`${product.ProductId}-${product.VendorCode}`} size="xs">
                  {displayValue(product.VendorCode)} - {formatAmount(product.Qty)}
                </Text>
              ))}
            </Stack>
          </Alert>
        )}

        <div className="resale-detail-participants">
          <DocumentDetailSection title={t('Дані перепродажу')} stacked>
            <ResaleDetailLine
              label={t('Відповідальний')}
              tone="warning"
              value={model.ReSale.ChangedToInvoiceBy?.LastName || model.ReSale.User?.LastName}
            />
            <ResaleDetailLine
              label={t('Організація')}
              tone="product"
              value={getOrganizationDisplayName(model.ReSale.Organization)}
            />
            <ResaleDetailLine
              label={`${t('ПДВ')}, ${resaleCurrencyCode}`}
              mono
              value={formatMoney(totals.vat)}
            />
            <ResaleDetailLine label={t('Вага')} mono value={formatAmount(totals.weight)} />
          </DocumentDetailSection>
          <DocumentDetailSection
            title={t('Клієнт і угода')}
            stacked
            actions={
              canEdit && (
                <Group gap="xs" wrap="nowrap">
                  {!isCompleted && isDirty && (
                    <Button
                      color={CREATE_ACTION_COLOR}
                      disabled={isSaving || isRecalculating || !detailInfo.clientAgreement}
                      leftSection={<Check size={15} />}
                      loading={isSaving}
                      onClick={() => void saveResale()}
                    >
                      {t('Зберегти')}
                    </Button>
                  )}
                  <Button
                    leftSection={<Pencil size={15} />}
                    onClick={() => {
                      const currentClient = model.ReSale.ClientAgreement?.Client || null
                      setDetailInfo({
                        client: currentClient,
                        clientAgreement: model.ReSale.ClientAgreement || null,
                        comment: model.ReSale.Comment || '',
                      })
                      if (currentClient?.NetUid) {
                        void loadClientAgreements(currentClient.NetUid)
                      }
                      setEditDrawerOpened(true)
                    }}
                  >
                    {t('Редагувати')}
                  </Button>
                </Group>
              )
            }
          >
            <ResaleDetailLine
              label={t('Клієнт')}
              tone="warning"
              value={getClientName(model.ReSale.ClientAgreement?.Client)}
            />
            <ResaleDetailLine
              label={t('Угода')}
              tone="neutral"
              value={getAgreementName(model.ReSale.ClientAgreement?.Agreement)}
            />
            {model.ReSale.Comment && (
              <ResaleDetailLine label={t('Коментар')} value={model.ReSale.Comment} />
            )}
            <Group className="resale-detail-document-actions" justify="flex-start">
              {canExportDocuments && (
                <Button
                  disabled={!model.ReSale.NetUid}
                  leftSection={<Download size={16} />}
                  loading={isExporting}
                  variant="default"
                  onClick={() => exportDocument(DocumentType.PaymentDocument)}
                >
                  {t('Платіжний документ')}
                </Button>
              )}
              {canExportDocuments && changedToInvoice && (
                <Button
                  disabled={!model.ReSale.NetUid}
                  leftSection={<Download size={16} />}
                  loading={isExporting}
                  variant="default"
                  onClick={() => exportDocument(DocumentType.SalesInvoice)}
                >
                  {t('Інвойс')}
                </Button>
              )}
              {canPrintConsignmentNote && changedToInvoice && (
                <Button
                  disabled={!model.ReSale.NetUid}
                  leftSection={<Truck size={16} />}
                  variant="default"
                  onClick={() => setConsignmentNoteOpened(true)}
                >
                  {t('ТТН')}
                </Button>
              )}
            </Group>
          </DocumentDetailSection>
        </div>

        <section className="resale-detail-table-section">
          <Group className="resale-detail-table-heading" justify="space-between" align="center">
            <Text className="app-section-title">{t('Позиції перепродажу')}</Text>
            <Group gap={8}>
              <TableChip
                tone="source"
                value={resaleCurrencyCode}
                title={t('Валюта цін і сум позицій')}
              />
              <TableChip value={`${filteredRows.length} / ${rows.length}`} />
            </Group>
          </Group>
          <div className="console-table-command-bar resale-detail-command-bar">
            <TextInput
              aria-label={t('Пошук')}
              leftSection={<Search size={16} />}
              placeholder={t('Код, назва, специфікація або розміщення')}
              value={itemSearch}
              onChange={(event) => setItemSearch(event.currentTarget.value)}
            />
            <Select
              data={[
                { label: t('Усі позиції'), value: 'all' },
                { label: t('З кількістю'), value: 'available' },
                { label: t('Без кількості'), value: 'unavailable' },
              ]}
              label={t('Наявність')}
              value={itemAvailability}
              onChange={setItemAvailability}
            />
            <Select
              searchable
              data={specificationOptions}
              label={t('Специфікація')}
              value={itemSpecification}
              onChange={setItemSpecification}
            />
            <div className="app-filter-actions resale-detail-command-bar__actions">
              <Tooltip label={t('Скинути фільтри')}>
                <ActionIcon
                  aria-label={t('Скинути фільтри')}
                  color="gray"
                  size={36}
                  variant="light"
                  onClick={() => {
                    setItemSearch('')
                    setItemAvailability('all')
                    setItemSpecification('all')
                  }}
                >
                  <RotateCcw size={17} />
                </ActionIcon>
              </Tooltip>
              <div
                ref={setDetailTableToolbarSlot}
                className="app-filter-table-toolbar-slot resale-detail-table-toolbar-slot"
              />
            </div>
          </div>
          <div className="console-table-body resale-detail-table-body">
            <DataTable
              columns={columns}
              data={filteredRows}
              defaultLayout={DETAIL_TABLE_DEFAULT_LAYOUT}
              emptyText={t('Позицій не знайдено')}
              getRowId={(row, index) =>
                String(row.ConsignmentItem?.NetUid || row.ConsignmentItem?.Id || index)
              }
              layoutVersion="resale-detail-items-table-3"
              minWidth={1080}
              tableId="resale-detail-items"
              toolbarPortalTarget={detailTableToolbarSlot}
            />
          </div>
        </section>
      </DocumentDetailLayout>

      {canEdit && editDrawerOpened ? (
        <AppDrawer
          opened={editDrawerOpened}
          size="compact"
          className="resale-edit-sheet"
          title={t('Редагування перепродажу')}
          footer={
            <Group className="resale-edit-drawer__footer" justify="space-between" wrap="nowrap">
              <Group gap="xs">
                {canConvert && !changedToInvoice && detailInfo.clientAgreement && (
                  <Button
                    disabled={isSaving || isCompleted}
                    loading={isSaving}
                    color={CREATE_ACTION_COLOR}
                    onClick={changeToInvoice}
                  >
                    {t('Зробити інвойсом')}
                  </Button>
                )}
                {canComplete &&
                  changedToInvoice &&
                  detailInfo.clientAgreement &&
                  !model.ReSale.IsCompleted && (
                    <Button
                      disabled={isSaving || isCompleted}
                      loading={isSaving}
                      color={CREATE_ACTION_COLOR}
                      onClick={completeInvoice}
                    >
                      {t('Завершити')}
                    </Button>
                  )}
              </Group>
              <Group gap="xs">
                <Button variant="default" onClick={() => setEditDrawerOpened(false)}>
                  {t('Скасувати')}
                </Button>
                <Button
                  disabled={isSaving || isRecalculating || !detailInfo.clientAgreement}
                  loading={isSaving}
                  onClick={saveResale}
                >
                  {t('Зберегти')}
                </Button>
              </Group>
            </Group>
          }
          onClose={() => setEditDrawerOpened(false)}
        >
          <Stack className="resale-edit-drawer" gap={8}>
            {(error || warning) && (
              <Alert
                color={warning ? 'yellow' : 'red'}
                icon={<CircleAlert size={18} />}
                variant="light"
              >
                <Stack gap={4}>
                  <Text size="sm">{warning?.Message || error}</Text>
                  {warning?.Products?.map((product) => (
                    <Text key={`${product.ProductId}-${product.VendorCode}`} size="xs">
                      {displayValue(product.VendorCode)} - {formatAmount(product.Qty)}
                    </Text>
                  ))}
                </Stack>
              </Alert>
            )}
            <section className="resale-edit-drawer__section">
              <Text className="app-section-title">{t('Клієнт і угода')}</Text>
              <SimpleGrid cols={1} spacing={8}>
                <ResaleClientSelect
                  disabled={changedToInvoice || isSaving}
                  label={t('Клієнт')}
                  selectedClient={detailInfo.client}
                  onSelectClient={(client) => {
                    setDetailInfo((current) => ({ ...current, client, clientAgreement: null }))
                    void loadClientAgreements(client?.NetUid)
                  }}
                />
                <Select
                  searchable
                  disabled={
                    changedToInvoice || isSaving || !detailInfo.client || isLoadingClientAgreements
                  }
                  data={editAgreementOptions}
                  label={t('Угода')}
                  nothingFoundMessage={t('Активних угод перепродажу не знайдено')}
                  value={
                    detailInfo.clientAgreement?.NetUid || detailInfo.clientAgreement?.Id
                      ? String(detailInfo.clientAgreement.NetUid || detailInfo.clientAgreement.Id)
                      : null
                  }
                  onChange={(value) => {
                    const agreement =
                      findClientAgreementInList(availableClientAgreements, value) ||
                      findClientAgreement(detailInfo.client, value)
                    setDetailInfo((current) => ({ ...current, clientAgreement: agreement }))
                  }}
                />
              </SimpleGrid>
              <Textarea
                disabled={isSaving}
                label={t('Коментар')}
                autosize
                minRows={3}
                maxRows={6}
                value={detailInfo.comment}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  setDetailInfo((current) => ({ ...current, comment: nextValue }))
                }}
              />
            </section>
            <section className="resale-edit-drawer__section resale-edit-drawer__section--calculation">
              <div>
                <Text className="app-section-title">{t('Розрахунок')}</Text>
                <Text className="resale-edit-drawer__hint">
                  {t('Оновіть суми після зміни клієнта, угоди або позицій.')}
                </Text>
              </div>
              <Button
                disabled={isCompleted || isSaving}
                loading={isSaving}
                leftSection={<RefreshCw size={16} />}
                variant="default"
                onClick={() => recalculate()}
              >
                {t('Перерахувати')}
              </Button>
            </section>
          </Stack>
        </AppDrawer>
      ) : null}

      {downloadModalOpened ? (
        <DownloadDocumentModal
          document={downloadDocument}
          opened={downloadModalOpened}
          title={t('Документ перепродажу')}
          onClose={() => setDownloadModalOpened(false)}
        />
      ) : null}

      {canPrintConsignmentNote && consignmentNoteOpened && (
        <Suspense fallback={null}>
          <LazyConsignmentNoteSettingsDrawer
            opened={consignmentNoteOpened}
            resale={model.ReSale}
            onClose={() => setConsignmentNoteOpened(false)}
          />
        </Suspense>
      )}

      {canOpenProductDetails && productCardNetId && (
        <Suspense fallback={null}>
          <LazyProductCardModal
            productNetId={productCardNetId}
            onClose={() => setProductCardNetId(null)}
          />
        </Suspense>
      )}
    </Stack>
  )
}

function useResaleDetailColumns({
  canOpenProductDetails,
  changedToInvoice,
  isBusy,
  isCompleted,
  onChangeAmount,
  onChangeQty,
  onChangeSalePrice,
  onOpenProductCard,
}: {
  canOpenProductDetails: boolean
  changedToInvoice: boolean
  isBusy: boolean
  isCompleted: boolean
  onChangeAmount: (index: number, value: number | string) => void
  onChangeQty: (index: number, value: number | string) => void
  onChangeSalePrice: (index: number, value: number | string) => void
  onOpenProductCard: (netId: string) => void
}): DataTableColumn<UpdatedResaleItemModel & { __rowIndex: number }>[] {
  const { t } = useI18n()
  const handlersRef = useRef({
    onChangeAmount,
    onChangeQty,
    onChangeSalePrice,
    onOpenProductCard,
  })

  useEffect(() => {
    handlersRef.current = {
      onChangeAmount,
      onChangeQty,
      onChangeSalePrice,
      onOpenProductCard,
    }
  })

  return useMemo<DataTableColumn<UpdatedResaleItemModel & { __rowIndex: number }>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 130,
        minWidth: 110,
        accessor: getUpdatedRowVendorCode,
        cell: (row) => {
          const netId = getUpdatedRowProduct(row)?.NetUid

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              <TableChip tone="product" value={getUpdatedRowVendorCode(row)} />
            </Anchor>
          ) : (
            <Text fw={700}>
              <TableChip tone="product" value={getUpdatedRowVendorCode(row)} />
            </Text>
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 260,
        minWidth: 220,
        accessor: getUpdatedRowProductName,
        cell: (row) => {
          const netId = getUpdatedRowProduct(row)?.NetUid

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              lineClamp={2}
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
              }}
            >
              {displayValue(getUpdatedRowProductName(row))}
            </Anchor>
          ) : (
            <Text size="sm" lineClamp={2}>
              {displayValue(getUpdatedRowProductName(row))}
            </Text>
          )
        },
      },
      {
        id: 'qty',
        header: t('Доступно'),
        width: 104,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => (
          <span className="app-money">
            {formatAmount(row.Qty)}{' '}
            <span className="resale-detail-unit">{getUpdatedRowMeasureUnit(row)}</span>
          </span>
        ),
      },
      {
        id: 'measure',
        header: t('Од. виміру'),
        width: 112,
        accessor: getUpdatedRowMeasureUnit,
        cell: (row) => displayValue(getUpdatedRowMeasureUnit(row)),
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 120,
        accessor: (row) => row.ConsignmentItem?.ProductSpecification?.SpecificationCode,
        cell: (row) =>
          displayValue(row.ConsignmentItem?.ProductSpecification?.SpecificationCode),
      },
      {
        id: 'locations',
        header: t('Місця'),
        minWidth: 168,
        width: 190,
        accessor: (row) => formatResaleProductLocations(getUpdatedRowProductLocations(row)),
        cell: (row) => {
          const locations = getUpdatedRowProductLocations(row)

          if (!locations.length) {
            return displayValue()
          }

          return (
            <Stack gap={2}>
              {locations.slice(0, 3).map((location, index) => (
                <Text key={getResaleProductLocationKey(location, index)} size="xs">
                  {formatResaleProductLocation(location)}
                </Text>
              ))}
              {locations.length > 3 && (
                <Text c="dimmed" size="xs">
                  +{locations.length - 3}
                </Text>
              )}
            </Stack>
          )
        },
      },
      {
        id: 'price',
        numeric: true,
        header: t('Собівартість'),
        width: 128,
        align: 'right',
        accessor: (row) => row.Price,
        cell: (row) => formatMoney(row.Price),
      },
      {
        id: 'qtyToResale',
        header: t('Кількість'),
        width: 132,
        accessor: (row) => row.QtyToReSale,
        cell: (row) =>
          changedToInvoice ? (
            formatAmount(row.QtyToReSale)
          ) : (
            <NumberInput
              disabled={isBusy}
              min={0}
              value={row.QtyToReSale}
              onChange={(value) => handlersRef.current.onChangeQty(row.__rowIndex, value)}
            />
          ),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 140,
        accessor: (row) => row.SalePrice,
        cell: (row) =>
          isCompleted ? (
            formatMoney(row.SalePrice)
          ) : (
            <NumberInput
              disabled={isBusy}
              min={0}
              value={row.SalePrice}
              onChange={(value) => handlersRef.current.onChangeSalePrice(row.__rowIndex, value)}
            />
          ),
      },
      {
        id: 'vat',
        numeric: true,
        header: t('ПДВ'),
        width: 104,
        align: 'right',
        accessor: (row) => row.Vat,
        cell: (row) => formatMoney(row.Vat),
      },
      {
        id: 'amount',
        numeric: true,
        header: t('Сума'),
        width: 140,
        accessor: (row) => row.Amount,
        cell: (row) =>
          isCompleted ? (
            formatMoney(row.Amount)
          ) : (
            <NumberInput
              disabled={isBusy}
              min={0}
              value={row.Amount}
              onChange={(value) => handlersRef.current.onChangeAmount(row.__rowIndex, value)}
            />
          ),
      },
      {
        id: 'profit',
        numeric: true,
        header: t('Прибуток'),
        width: 120,
        align: 'right',
        accessor: (row) => row.Profit,
        cell: (row) => formatMoney(row.Profit),
      },
      {
        id: 'profitability',
        header: t('Рентабельність'),
        width: 132,
        align: 'right',
        accessor: (row) => row.Profitability,
        cell: (row) => `${percentFormatter.format(row.Profitability || 0)}%`,
      },
    ],
    [canOpenProductDetails, changedToInvoice, isBusy, isCompleted, t],
  )
}
