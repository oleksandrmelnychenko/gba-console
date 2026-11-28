import { useBusyState } from '../../../shared/hooks/useBusyState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Card,
  Checkbox,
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
import { useDebouncedValue } from '@mantine/hooks'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Download, FileDown, Pencil, RefreshCw, RotateCcw, Search, Truck } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { useAuth } from '../../auth/useAuth'
import { usePermissions } from '../../auth/usePermissions'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import {
  addResale,
  changeResaleToInvoice,
  completeResale,
  exportResaleAvailabilities,
  exportResaleDocument,
  generateAutomaticallyResale,
  getResaleAvailabilities,
  getResaleAvailabilityFilterOptions,
  getResaleByNetId,
  recalculateResale,
  updateResale,
  updateResaleAvailabilityList,
} from '../api/resalesApi'
import type {
  CreatedResaleAvailabilityWithTotals,
  GenerateAutomaticallyResalePayload,
  GroupingResaleAvailability,
  ResaleActionResult,
  ResaleAvailabilityFilterOptions,
  ResaleAvailabilityFilterPayload,
  ResaleAvailabilityItemModel,
  ResaleBackendWarning,
  ResaleCreatePayload,
  ResaleDownloadDocumentType,
  ResaleExportDocument,
  UpdatedResaleItemModel,
  UpdatedResaleModel,
} from '../types'
import { ResaleDownloadDocumentType as DocumentType } from '../types'
import {
  buildAvailabilityPayload,
  canProcessAvailabilityRows,
  getDateRangeError,
  getProcessFromStorageId,
  mapAvailabilityToItemModel,
  rowsShareSingleStorage,
  type ResaleAvailabilityForm,
} from '../resalesFlowHelpers'
import { useResaleClientAgreements } from '../hooks/useResaleClientAgreements'
import {
  PRODUCT_DETAILS_PERMISSION,
  RESALES_PAGE_PERMISSION,
  RESALE_AVAILABILITY_EXPORT_PERMISSION,
  RESALE_COMPLETE_PERMISSION,
  RESALE_CONSIGNMENT_NOTE_PERMISSION,
  RESALE_CONVERT_PERMISSION,
  RESALE_CREATE_PERMISSION,
  RESALE_DOCUMENT_EXPORT_PERMISSION,
  RESALE_EDIT_PERMISSION,
} from '../permissions'
import { DocumentDetailLayout, DocumentDetailSummary, DocumentDetailSection, DocumentDetailChip } from '../../../shared/ui/document-detail/DocumentDetail'
import { SalesDashboardShell } from '../../../shared/ui/SalesDashboardShell'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import {
  applyResaleItemPatch,
  AVAILABILITIES_TABLE_DEFAULT_LAYOUT,
  buildClientAgreementOptions,
  buildClientAgreementOptionsFromList,
  buildGenerateStorageOptions,
  buildProductGroupOptions,
  buildSpecificationOptions,
  buildSpecificationSelection,
  buildStorageOptions,
  collectProductGroupIds,
  collectStorageIds,
  createProcessDrawerState,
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
  getAvailabilityKey,
  getAvailabilityProductNetId,
  getClientName,
  getDateTimeInputValue,
  getDetailTotals,
  getEmptyAvailabilityTotals,
  getProcessTotals,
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
  mapResaleAvailabilityItemForCreate,
  type NewResaleRouteState,
  percentFormatter,
  PROCESS_CONFIRM_TABLE_DEFAULT_LAYOUT,
  PROCESS_TABLE_DEFAULT_LAYOUT,
  type ProcessDrawerState,
  type ProcessState,
  type ResaleAvailabilityWithTotalsTotals,
  type ResalesRouteState,
  shiftDateTimeInput,
  toNumber,
} from './resalesHelpers'
import {
  DownloadDocumentModal,
  ResaleClientSelect,
  ResaleDetailLine,
  ResaleDetailMoney,
  ResaleSummaryMetric,
  TotalsCard,
} from './resalesShared'
import './resales-page.css'
import './resale-detail-sheet.css'
import './resale-consignment-note.css'

export { ResalesPage } from './ResalesListPage'
export { ResaleClientSelect }

const LazyResalesListPage = lazy(() =>
  import('./ResalesListPage').then((module) => ({ default: module.ResalesPage })),
)
const LazyConsignmentNoteSettingsDrawer = lazy(() =>
  import('./ConsignmentNoteSettingsDrawer').then((module) => ({
    default: module.ConsignmentNoteSettingsDrawer,
  })),
)
const LazyProductCardModal = lazy(() =>
  import('../../products/components/ProductCardModal').then((module) => ({ default: module.ProductCardModal })),
)

export function NewResalePage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()
  const canOpenPage = can(RESALES_PAGE_PERMISSION)
  const canCreate = can(RESALE_CREATE_PERMISSION)

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!canOpenPage || !canCreate) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для створення перепродажу')}
      </Alert>
    )
  }

  return (
    <NewResalePageContent
      canCreate={canCreate}
      canExportAvailabilities={can(RESALE_AVAILABILITY_EXPORT_PERMISSION)}
      canOpenProductDetails={can(PRODUCT_DETAILS_PERMISSION)}
    />
  )
}

function NewResalePageContent({
  canCreate,
  canExportAvailabilities,
  canOpenProductDetails,
}: {
  canCreate: boolean
  canExportAvailabilities: boolean
  canOpenProductDetails: boolean
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as NewResaleRouteState | null
  const returnPath = routeState?.returnPath || '/resales'
  const [availabilityToolbarSlot, setAvailabilityToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [filterOptions, setFilterOptions] = useValueState<ResaleAvailabilityFilterOptions | null>(null)
  const [form, setForm] = useValueState<ResaleAvailabilityForm>(() => ({
    amount: 0,
    extraChargePercent: 0,
    from: shiftDateTimeInput(-365, 'start'),
    infelicity: 0,
    productGroupIds: [],
    search: '',
    specificationCodes: [],
    storageIds: [],
    to: getDateTimeInputValue(new Date()),
  }))
  const [availabilities, setAvailabilities] = useValueState<GroupingResaleAvailability[]>([])
  const [totals, setTotals] = useValueState<ResaleAvailabilityWithTotalsTotals>(getEmptyAvailabilityTotals)
  const [selectedKeys, setSelectedKeys] = useValueState<string[]>([])
  const [generateStorageNetId, setGenerateStorageNetId] = useValueState<string | null>(null)
  const [isLoadingOptions, setLoadingOptions] = useValueState(true)
  const [isLoadingAvailabilities, setLoadingAvailabilities] = useValueState(false)
  const [isProcessing, setProcessing, tryStartProcessing] = useBusyState()
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
  const [error, setError] = useValueState<string | null>(null)
  const [warning, setWarning] = useValueState<ResaleBackendWarning | null>(null)
  const [downloadDocument, setDownloadDocument] = useValueState<ResaleExportDocument | null>(null)
  const [downloadError, setDownloadError] = useValueState<string | null>(null)
  const [downloadModalOpened, setDownloadModalOpened] = useValueState(false)
  const [processConfirmOpened, setProcessConfirmOpened] = useValueState(false)
  const [processState, setProcessState] = useValueState<ProcessState>({
    data: null,
    fromStorageId: undefined,
    id: 0,
    opened: false,
  })
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const productGroupOptions = useMemo(() => buildProductGroupOptions(filterOptions?.ProductGroups || []), [filterOptions?.ProductGroups])
  const storageOptions = useMemo(() => buildStorageOptions(filterOptions?.Storages || []), [filterOptions?.Storages])
  const specificationOptions = useMemo(() => buildSpecificationOptions(filterOptions?.SpecificationCodes || [], t), [filterOptions?.SpecificationCodes, t])
  const generateStorageOptions = useMemo(() => buildGenerateStorageOptions(filterOptions?.Storages || []), [filterOptions?.Storages])
  const [debouncedAvailabilitySearch] = useDebouncedValue(form.search, 300)
  const dateRangeError = useMemo(() => getDateRangeError(form.from, form.to), [form.from, form.to])
  const payload = useMemo(
    () => (dateRangeError ? null : buildAvailabilityPayload({ ...form, search: debouncedAvailabilitySearch })),
    [dateRangeError, debouncedAvailabilitySearch, form],
  )
  const selectedRows = useMemo(
    () => availabilities.filter((availability) => selectedKeys.includes(getAvailabilityKey(availability))),
    [availabilities, selectedKeys],
  )
  const selectionSpansMultipleStorages = canProcessAvailabilityRows(selectedRows) && !rowsShareSingleStorage(selectedRows)
  const canProcessSelected = canProcessAvailabilityRows(selectedRows) && rowsShareSingleStorage(selectedRows)
  const productNetIdByProductId = useMemo(() => {
    const map = new Map<number, string>()

    availabilities.forEach((availability) => {
      const netId = getAvailabilityProductNetId(availability)

      if (netId) {
        map.set(availability.ProductId, netId)
      }
    })

    return map
  }, [availabilities])
  const columns = useResaleAvailabilityColumns({
    selectedKeys,
    onOpenProductCard: canOpenProductDetails ? setProductCardNetId : undefined,
    onToggle: toggleAvailability,
  })
  const loadAvailabilities = useCallback(
    async (nextPayload: ResaleAvailabilityFilterPayload) => {
      setLoadingAvailabilities(true)
      setError(null)
      setWarning(null)
      setSelectedKeys([])

      try {
        const response = await getResaleAvailabilities(nextPayload)

        setAvailabilities(response.GroupReSaleAvailabilities)
        setTotals({
          totalQty: response.TotalQty || 0,
          totalValueWithVat: response.TotalValueWithVat || 0,
          totalWithExtraValue: response.TotalWithExtraValue || 0,
        })
      } catch (loadError) {
        setAvailabilities([])
        setTotals(getEmptyAvailabilityTotals())
        setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити доступні товари'))
      } finally {
        setLoadingAvailabilities(false)
      }
    },
    [
      setAvailabilities,
      setError,
      setLoadingAvailabilities,
      setSelectedKeys,
      setTotals,
      setWarning,
      t,
    ],
  )

  useEffect(() => {
    let cancelled = false

    async function loadOptions() {
      setLoadingOptions(true)
      setError(null)

      try {
        const nextOptions = await getResaleAvailabilityFilterOptions()

        if (!cancelled) {
          setFilterOptions(nextOptions)
          setForm((currentForm) => ({
            ...currentForm,
            productGroupIds: currentForm.productGroupIds.length ? currentForm.productGroupIds : collectProductGroupIds(nextOptions.ProductGroups),
            specificationCodes: currentForm.specificationCodes.length
              ? currentForm.specificationCodes
              : buildSpecificationSelection(nextOptions.SpecificationCodes),
            storageIds: currentForm.storageIds.length ? currentForm.storageIds : collectStorageIds(nextOptions.Storages),
          }))
          setGenerateStorageNetId((currentNetId) => {
            if (currentNetId && nextOptions.Storages.some((storage) => storage.NetUid === currentNetId)) {
              return currentNetId
            }

            return null
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити фільтри перепродажу'))
        }
      } finally {
        if (!cancelled) {
          setLoadingOptions(false)
        }
      }
    }

    void loadOptions()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setError, setFilterOptions, setForm, setGenerateStorageNetId, setLoadingOptions, t])

  useEffect(() => {
    if (!filterOptions) {
      return
    }

    if (!payload) {
      setAvailabilities([])
      setTotals(getEmptyAvailabilityTotals())
      setSelectedKeys([])
      return
    }

    void loadAvailabilities(payload)
  }, [filterOptions, loadAvailabilities, payload, setAvailabilities, setSelectedKeys, setTotals])
  const handleRealtimeAvailabilityUpdate = useCallback(() => {
    if (filterOptions && payload) {
      void loadAvailabilities(payload)
    }
  }, [filterOptions, loadAvailabilities, payload])

  useRealtimeEvent(realtimeEvents.resaleAvailabilitiesUpdated, handleRealtimeAvailabilityUpdate)

  async function exportAvailabilities() {
    if (isExporting || !canExportAvailabilities || !payload) {
      setWarning({ Message: dateRangeError || t('Перевірте фільтри') })
      return
    }

    if (!tryStartExporting()) {
      return
    }
    setError(null)

    setDownloadDocument(null)
    setDownloadError(null)
    setDownloadModalOpened(true)

    try {
      const document = await exportResaleAvailabilities(payload)

      setDownloadDocument(document)
    } catch (exportError) {
      setDownloadError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'))
    } finally {
      setExporting(false)
    }
  }

  function requestProcessSelected() {
    if (!payload || isLoadingAvailabilities || isLoadingOptions) {
      setWarning({ Message: dateRangeError || t('Дочекайтесь завантаження доступних товарів') })
      return
    }

    if (!selectedRows.length) {
      setWarning({ Message: t('Оберіть позиції для обробки') })
      return
    }

    if (!canProcessSelected) {
      setWarning({
        Message: selectionSpansMultipleStorages
          ? t('Оберіть товари з одного складу')
          : t('Для обробки оберіть товари зі складом'),
      })
      return
    }

    setError(null)
    setWarning(null)
    setProcessConfirmOpened(true)
  }

  async function processSelected() {
    if (!canCreate || !payload || isLoadingAvailabilities || isLoadingOptions) {
      setWarning({ Message: dateRangeError || t('Дочекайтесь завантаження доступних товарів') })
      return
    }

    if (!canProcessSelected) {
      setWarning({
        Message: selectionSpansMultipleStorages
          ? t('Оберіть товари з одного складу')
          : t('Для обробки оберіть товари зі складом'),
      })
      return
    }

    if (!tryStartProcessing()) {
      return
    }
    setError(null)
    setWarning(null)
    setProcessConfirmOpened(false)

    try {
      const result = await updateResaleAvailabilityList(selectedRows.map(mapAvailabilityToItemModel))

      handleProcessResult(result, getProcessFromStorageId(result.data, selectedRows))
    } catch (processError) {
      setError(processError instanceof Error ? processError.message : t('Не вдалося підготувати перепродаж'))
    } finally {
      setProcessing(false)
    }
  }

  async function generateAutomatically() {
    if (!canCreate || !payload || isLoadingAvailabilities || isLoadingOptions) {
      setWarning({ Message: dateRangeError || t('Дочекайтесь завантаження доступних товарів') })
      return
    }

    if (!generateStorageNetId) {
      setWarning({
        Message: t('Оберіть склад для автоматичного створення'),
      })
      return
    }

    if (!tryStartProcessing()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const generatePayload = {
        Amount: payload.Amount,
        ExtraChargePercent: payload.ExtraChargePercent,
        IncludedProductGroups: payload.IncludedProductGroups,
        IncludedSpecificationCodes: payload.IncludedSpecificationCodes,
        IncludedStorages: payload.IncludedStorages,
        PossibleAmountDistinct: payload.PossibleAmountDistinct,
        Search: payload.Search,
      }
      const result = await generateAutomaticallyResale({
        ...generatePayload,
        SelectedStorageNetId: generateStorageNetId,
      } satisfies GenerateAutomaticallyResalePayload)
      const storage = filterOptions?.Storages.find((item) => item.NetUid === generateStorageNetId)

      handleProcessResult(result, storage?.Id)
    } catch (generateError) {
      setError(generateError instanceof Error ? generateError.message : t('Не вдалося автоматично створити підбір'))
    } finally {
      setProcessing(false)
    }
  }

  function handleProcessResult(
    result: ResaleActionResult<CreatedResaleAvailabilityWithTotals>,
    fromStorageId?: number,
  ) {
    if (result.warning) {
      setWarning(result.warning)
      return
    }

    const processData = result.data

    if (processData?.ReSaleAvailabilityItemModels?.length) {
      setProcessState((currentState) => ({
        data: processData,
        fromStorageId,
        id: currentState.id + 1,
        opened: true,
      }))
      return
    }

    setWarning({ Message: t('Немає позицій для створення перепродажу') })
  }

  function toggleAvailability(row: GroupingResaleAvailability) {
    const key = getAvailabilityKey(row)

    setSelectedKeys((currentKeys) => {
      if (currentKeys.includes(key)) {
        return currentKeys.filter((item) => item !== key)
      }

      return [...currentKeys, key]
    })
  }

  function toggleAllAvailabilities() {
    setSelectedKeys((currentKeys) => {
      const allKeys = availabilities.flatMap((availability) => {
        const key = getAvailabilityKey(availability)

        return key ? [key] : []
      })
      const everySelected = allKeys.length > 0 && allKeys.every((key) => currentKeys.includes(key))

      return everySelected ? [] : allKeys
    })
  }

  async function handleCreated(payload: ResaleCreatePayload) {
    if (!canCreate) {
      return
    }

    if (!tryStartProcessing()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const result = await addResale(payload)

      if (result.warning) {
        setWarning(result.warning)
        return
      }

      notifications.show({
        color: 'green',
        message: t('Перепродаж створено'),
      })
      navigate(returnPath, { replace: true, state: { mutated: true } satisfies ResalesRouteState })
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : t('Не вдалося створити перепродаж'))
    } finally {
      setProcessing(false)
    }
  }

  function closeSheet() {
    if (isProcessing) {
      return
    }

    navigate(returnPath, { replace: true })
  }

  return (
    <AppDrawer
      className="resales-new-drawer"
      opened
      position="right"
      size="min(1440px, 100vw)"
      title={t('Новий перепродаж')}
      footer={
        <div className="resales-new-summary">
          <div className="resales-new-summary-selection">
            <span>{t('Вибрано')}</span>
            <TableChip tone="neutral" value={String(selectedRows.length)} />
          </div>
          <div className="resales-new-summary-values">
            <span className="resales-new-summary-caption">{t('Разом за всіма товарами')}</span>
            <ResaleSummaryMetric label={t('Кількість')} value={formatAmount(totals.totalQty)} />
            <ResaleSummaryMetric label={t('З ПДВ')} value={formatMoney(totals.totalValueWithVat)} />
            <ResaleSummaryMetric label={t('З націнкою')} value={formatMoney(totals.totalWithExtraValue)} />
          </div>
        </div>
      }
      onClose={closeSheet}
    >
      <Stack className="resales-new-sheet" gap={8}>
        <Card className="resales-new-filter-card" withBorder radius="md" padding={10}>
          <Stack gap={8}>
            <Text className="app-section-title">{t('Налаштування підбору')}</Text>
            <div className="resales-new-primary-grid">
              <NumberInput
                hideControls
                className="resales-new-control is-number"
                label={t('Сума для рахунку')}
                value={form.amount}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, amount: toNumber(value) }))}
              />
              <NumberInput
                hideControls
                className="resales-new-control is-number"
                label={`${t('Похибка')} +/-`}
                value={form.infelicity}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, infelicity: toNumber(value) }))}
              />
              <NumberInput
                hideControls
                className="resales-new-control is-number"
                label={t('Націнка, %')}
                value={form.extraChargePercent}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, extraChargePercent: toNumber(value) }))}
              />
              <CheckboxMultiSelect
                searchable
                className="resales-new-control"
                data={productGroupOptions}
                disabled={isLoadingOptions}
                label={t('Групи товарів')}
                limit={80}
                maxDropdownHeight={280}
                value={form.productGroupIds}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, productGroupIds: value }))}
              />
              <CheckboxMultiSelect
                searchable
                className="resales-new-control"
                data={storageOptions}
                disabled={isLoadingOptions}
                label={t('Склади')}
                limit={80}
                maxDropdownHeight={280}
                value={form.storageIds}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, storageIds: value }))}
              />
              <CheckboxMultiSelect
                searchable
                className="resales-new-control"
                data={specificationOptions}
                disabled={isLoadingOptions}
                label={t('Коди специфікацій')}
                limit={80}
                maxDropdownHeight={280}
                value={form.specificationCodes}
                onChange={(value) => setForm((currentForm) => ({ ...currentForm, specificationCodes: value }))}
              />
            </div>
            <div className="resales-new-filter-row">
              <TextInput
                className="resales-new-control resales-new-search-control"
                leftSection={<Search size={16} />}
                label={t('Пошук товару')}
                value={form.search}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  setForm((currentForm) => ({ ...currentForm, search: nextValue }))
                }}
              />
              <AppDateInput
                className="resales-new-control resales-new-date-control"
                label={t('Від')}
                type="datetime-local"
                value={form.from}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  setForm((currentForm) => ({ ...currentForm, from: nextValue }))
                }}
              />
              <AppDateInput
                className="resales-new-control resales-new-date-control"
                label={t('До')}
                type="datetime-local"
                value={form.to}
                onChange={(event) => {
                  const nextValue = event.currentTarget.value
                  setForm((currentForm) => ({ ...currentForm, to: nextValue }))
                }}
              />
              <Select
                className="resales-new-control resales-new-generate-storage-control"
                data={generateStorageOptions}
                disabled={isLoadingOptions}
                label={t('Склад для автоматичного створення')}
                value={generateStorageNetId}
                onChange={setGenerateStorageNetId}
              />
            </div>
            <Group className="resales-new-command-row" gap={8} justify="flex-end" wrap="wrap">
              <Button
                className="resales-new-action"
                color={CREATE_ACTION_COLOR}
                disabled={!payload || isLoadingOptions || isLoadingAvailabilities}
                loading={isProcessing}
                onClick={generateAutomatically}
              >
                {t('Створити автоматично')}
              </Button>
              <Button
                className="resales-new-action"
                color={CREATE_ACTION_COLOR}
                disabled={!payload || isLoadingOptions || isLoadingAvailabilities || !canProcessSelected}
                loading={isProcessing}
                onClick={requestProcessSelected}
              >
                {t('Обробити')} {selectedRows.length ? selectedRows.length : ''}
              </Button>
              {canExportAvailabilities && <Button
                className="resales-new-action"
                variant="default"
                disabled={!payload || isLoadingOptions || isLoadingAvailabilities}
                leftSection={<FileDown size={16} />}
                loading={isExporting}
                onClick={exportAvailabilities}
              >
                {t('Друк')}
              </Button>}
              <Tooltip label={t('Оновити фільтри')}>
                <ActionIcon
                  aria-label={t('Оновити фільтри')}
                  color="gray"
                  loading={isLoadingOptions}
                  size={36}
                  variant="light"
                  onClick={() => reload()}
                >
                  <RefreshCw size={18} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Stack>
        </Card>

        {(error || warning || dateRangeError) && (
          <Alert className="resales-new-notice" color={warning || dateRangeError ? 'yellow' : 'red'} icon={<CircleAlert size={16} />} variant="light">
            <Stack gap={4}>
              <Text size="sm">{warning?.Message || dateRangeError || error}</Text>
              {warning?.Products?.map((product) => (
                <Text key={`${product.ProductId}-${product.VendorCode}`} size="xs">
                  {displayValue(product.VendorCode)} - {formatAmount(product.Qty)}
                </Text>
              ))}
            </Stack>
          </Alert>
        )}

        <Card className="resales-new-table-card" withBorder radius="md" padding={0}>
          <div className="resales-new-table-heading">
            <Group gap={8} wrap="nowrap">
              <Text className="app-section-title">{t('Доступні товари')}</Text>
              <TableChip tone="neutral" value={String(availabilities.length)} />
            </Group>
            <Group className="resales-new-table-tools" gap={8} wrap="wrap">
              <Button
                size="compact-xs"
                variant="default"
                disabled={!availabilities.length || isLoadingAvailabilities}
                onClick={toggleAllAvailabilities}
              >
                {selectedRows.length === availabilities.length && availabilities.length > 0
                  ? t('Скасувати вибір усіх')
                  : t('Обрати всі')}
              </Button>
              <div ref={setAvailabilityToolbarSlot} className="app-filter-table-toolbar-slot" />
            </Group>
          </div>
          <DataTable
            columns={columns}
            data={availabilities}
            defaultLayout={AVAILABILITIES_TABLE_DEFAULT_LAYOUT}
            distributeAvailableWidth
            showLayoutControls
            toolbarPortalTarget={availabilityToolbarSlot}
            rowClassName={(row) => selectedKeys.includes(getAvailabilityKey(row)) ? 'is-selected' : undefined}
            emptyText={t('Доступних товарів не знайдено')}
            getRowId={(row, index) => getAvailabilityKey(row) || String(index)}
            isLoading={isLoadingAvailabilities || isLoadingOptions}
            layoutVersion="resale-availabilities-table-3"
            loadingText={t('Завантаження доступних товарів')}
            maxHeight="55vh"
            minWidth={1120}
            tableId="resale-availabilities"
            onRowClick={toggleAvailability}
          />
        </Card>

        <ProcessSelectionConfirmDrawer
          canOpenProductDetails={canOpenProductDetails}
          isSaving={isProcessing}
          opened={processConfirmOpened}
          rows={selectedRows}
          onClose={() => setProcessConfirmOpened(false)}
          onConfirm={() => void processSelected()}
        />

        <ResaleProcessDrawer
          canOpenProductDetails={canOpenProductDetails}
          key={processState.id}
          fromStorageId={processState.fromStorageId}
          isSaving={isProcessing}
          opened={processState.opened}
          processData={processState.data}
          productNetIdByProductId={productNetIdByProductId}
          onClose={() => setProcessState((currentState) => ({
            ...currentState,
            data: null,
            fromStorageId: undefined,
            opened: false,
          }))}
          onCreate={handleCreated}
          onRecalculate={updateResaleAvailabilityList}
        />

        <DownloadDocumentModal
          document={downloadDocument}
          error={downloadError}
          isLoading={isExporting}
          opened={downloadModalOpened}
          title={t('Документ підбору')}
          onClose={() => setDownloadModalOpened(false)}
        />

        {canOpenProductDetails && productCardNetId && (
          <Suspense fallback={null}>
          <LazyProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
        </Suspense>
        )}
      </Stack>
    </AppDrawer>
  )
}

export function ResalePage() {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const hasBackground = Boolean((location.state as { backgroundLocation?: unknown } | null)?.backgroundLocation)
  const close = () => {
    if (hasBackground) navigate(-1)
    else navigate('/resales', { replace: true })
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
      <AppDrawer opened size="full" title={t('Перепродаж')} className="resale-detail-sheet" onClose={close}>
        <ResaleDetailContent />
      </AppDrawer>
    </>
  )
}

function ResaleDetailContent() {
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
  const [isLoading, setLoading] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isExporting, setExporting, tryStartExporting] = useBusyState()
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

      if (flags.isCompleted && (typeof patch.SalePrice !== 'undefined' || typeof patch.Amount !== 'undefined')) {
        return
      }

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
    [scheduleRecalculate, setRows],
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
    isBusy: isSaving || !canEdit,
    isCompleted,
    changedToInvoice,
    onChangeAmount: updateRowAmount,
    onChangeQty: updateRowQty,
    onChangeSalePrice: updateRowSalePrice,
    onOpenProductCard: canOpenProductDetails ? setProductCardNetId : undefined,
  })
  const applyDetailResult = useCallback(
    (result: ResaleActionResult<UpdatedResaleModel>) => {
      if (result.warning) {
        setWarning(result.warning)
        return
      }

      if (result.data) {
        setModel(result.data)
        setRows(result.data.ReSaleItemModels || [])
        setDetailInfo({
          client: result.data.ReSale.ClientAgreement?.Client || null,
          clientAgreement: result.data.ReSale.ClientAgreement || null,
          comment: result.data.ReSale.Comment || '',
        })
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
          applyDetailResult(result)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перепродаж'))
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
  }, [applyDetailResult, id, setError, setLoading, setWarning, t])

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
  const editAgreementOptions = useMemo(() => {
    const options = buildClientAgreementOptions(detailInfo.client, model?.ReSale.Organization, false)
    const selected = detailInfo.clientAgreement
    const selectedValue = selected?.NetUid || (typeof selected?.Id === 'number' ? String(selected.Id) : '')
    if (selected && selectedValue && !options.some((option) => option.value === selectedValue)) {
      const currency = selected.Agreement?.Currency?.Code
      options.unshift({
        value: selectedValue,
        label: `${getAgreementName(selected.Agreement) || t('Угода')}${currency ? ` (${currency})` : ''}`,
      })
    }
    return options
  }, [detailInfo.client, detailInfo.clientAgreement, model?.ReSale.Organization, t])
  const indexedRows = useMemo(
    () => rows.map((row, index) => ({ ...row, __rowIndex: index } as UpdatedResaleItemModel & { __rowIndex: number })),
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
      const specificationCode = row.ConsignmentItem?.ProductSpecification?.SpecificationCode?.trim() || ''

      if (itemAvailability === 'available' && !hasQuantity) {
        return false
      }

      if (itemAvailability === 'unavailable' && hasQuantity) {
        return false
      }

      if (itemSpecification && itemSpecification !== 'all' && specificationCode !== itemSpecification) {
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

  function buildUpdatedModel(itemModels: UpdatedResaleItemModel[] = rows): UpdatedResaleModel | null {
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
    const isCurrentRequest = () => detailRequestRef.current === requestId && recalcTimerRef.current === null

    setError(null)
    setWarning(null)

    try {
      const result = await recalculateResale(id, nextModel)

      if (isCurrentRequest()) {
        applyDetailResult(result)
      }
    } catch (saveError) {
      if (isCurrentRequest()) {
        setError(saveError instanceof Error ? saveError.message : t('Не вдалося перерахувати позиції'))
      }
    }
  }

  async function saveResale() {
    if (!canEdit) {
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
        setError(t('Не вдалося підтвердити збереження перепродажу. Оновіть дані перед повторною спробою.'))
        return
      }

      applyDetailResult(result)
      setEditDrawerOpened(false)
      notifications.show({
        color: 'green',
        message: t('Перепродаж збережено'),
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти перепродаж'))
    } finally {
      setSaving(false)
    }
  }

  async function changeToInvoice() {
    if (!canEdit || !canConvert || isCompleted || changedToInvoice || !detailInfo.clientAgreement || !model?.ReSale.NetUid) {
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
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося перевести у інвойс'))
    } finally {
      setSaving(false)
    }
  }

  async function completeInvoice() {
    if (!canEdit || !canComplete || isCompleted || !changedToInvoice || !detailInfo.clientAgreement || !model?.ReSale.NetUid) {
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
      setError(exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'))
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

  return (
    <Stack className="resale-detail-page" gap={8}>
      <DocumentDetailLayout variant="inventory" summary={
        <DocumentDetailSummary
          variant="inventory"
          eyebrow={t('Перепродаж')}
          title={displayValue(model.ReSale.SaleNumber?.Value)}
          status={<TableChip tone={isResaleCompleted(model.ReSale) || isResaleInvoice(model.ReSale) ? 'success' : 'neutral'} value={getResaleStatusLabel(model.ReSale)} />}
          meta={<>
            <DocumentDetailChip>{formatDateTime(model.ReSale.Created)}</DocumentDetailChip>
            <DocumentDetailChip>{t('Кількість')}: {formatAmount(totals.qty)}</DocumentDetailChip>
          </>}
          metrics={<>
            <ResaleDetailMoney label={t('Сума')} value={totals.amount} />
            <ResaleDetailMoney label={t('Оплачено')} value={model.ReSale.TotalPaymentAmount} />
            <ResaleDetailMoney
              danger={Number(model.ReSale.DifferencePaymentAndInvoiceAmount || 0) !== 0}
              label={t('Різниця')}
              value={model.ReSale.DifferencePaymentAndInvoiceAmount}
            />
          </>}
        />
      }>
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
          <ResaleDetailLine label={t('Відповідальний')} tone="warning" value={model.ReSale.ChangedToInvoiceBy?.LastName || model.ReSale.User?.LastName} />
          <ResaleDetailLine label={t('Організація')} tone="product" value={getOrganizationDisplayName(model.ReSale.Organization)} />
          <ResaleDetailLine label={t('ПДВ, UAH')} mono value={formatMoney(totals.vat)} />
          <ResaleDetailLine label={t('Вага')} mono value={formatAmount(totals.weight)} />
        </DocumentDetailSection>
        <DocumentDetailSection title={t('Клієнт і угода')} stacked actions={
            canEdit && <Button
              leftSection={<Pencil size={15} />}
              onClick={() => {
                setDetailInfo({
                  client: model.ReSale.ClientAgreement?.Client || null,
                  clientAgreement: model.ReSale.ClientAgreement || null,
                  comment: model.ReSale.Comment || '',
                })
                setEditDrawerOpened(true)
              }}
            >
              {t('Редагувати')}
            </Button>
        }>
          <ResaleDetailLine label={t('Клієнт')} tone="warning" value={getClientName(model.ReSale.ClientAgreement?.Client)} />
          <ResaleDetailLine label={t('Угода')} tone="neutral" value={getAgreementName(model.ReSale.ClientAgreement?.Agreement)} />
          {model.ReSale.Comment && <ResaleDetailLine label={t('Коментар')} value={model.ReSale.Comment} />}
          <Group className="resale-detail-document-actions" justify="flex-start">
            {canExportDocuments && <Button disabled={!model.ReSale.NetUid} leftSection={<Download size={16} />} loading={isExporting} variant="default" onClick={() => exportDocument(DocumentType.PaymentDocument)}>
              {t('Платіжний документ')}
            </Button>}
            {canExportDocuments && changedToInvoice && (
              <Button disabled={!model.ReSale.NetUid} leftSection={<Download size={16} />} loading={isExporting} variant="default" onClick={() => exportDocument(DocumentType.SalesInvoice)}>
                {t('Інвойс')}
              </Button>
            )}
            {canPrintConsignmentNote && changedToInvoice && (
              <Button disabled={!model.ReSale.NetUid} leftSection={<Truck size={16} />} variant="default" onClick={() => setConsignmentNoteOpened(true)}>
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
            <TableChip tone="source" value="UAH" title={t('Валюта цін і сум позицій')} />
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
            <div ref={setDetailTableToolbarSlot} className="app-filter-table-toolbar-slot resale-detail-table-toolbar-slot" />
          </div>
        </div>
        <div className="console-table-body resale-detail-table-body">
        <DataTable
          columns={columns}
          data={filteredRows}
          defaultLayout={DETAIL_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позицій не знайдено')}
          getRowId={(row, index) => String(row.ConsignmentItem?.NetUid || row.ConsignmentItem?.Id || index)}
          layoutVersion="resale-detail-items-table-3"
          minWidth={1080}
          tableId="resale-detail-items"
          toolbarPortalTarget={detailTableToolbarSlot}
        />
        </div>
      </section>
      </DocumentDetailLayout>

      <AppDrawer
        opened={canEdit && editDrawerOpened}
        size="compact"
        className="resale-edit-sheet"
        title={t('Редагування перепродажу')}
        footer={(
          <Group className="resale-edit-drawer__footer" justify="space-between" wrap="nowrap">
            <Group gap="xs">
              {canConvert && !changedToInvoice && detailInfo.clientAgreement && (
                <Button disabled={isSaving || isCompleted} loading={isSaving} color={CREATE_ACTION_COLOR} onClick={changeToInvoice}>
                  {t('Зробити інвойсом')}
                </Button>
              )}
              {canComplete && changedToInvoice && detailInfo.clientAgreement && !model.ReSale.IsCompleted && (
                <Button disabled={isSaving || isCompleted} loading={isSaving} color={CREATE_ACTION_COLOR} onClick={completeInvoice}>
                  {t('Завершити')}
                </Button>
              )}
            </Group>
            <Group gap="xs">
              <Button variant="default" onClick={() => setEditDrawerOpened(false)}>
                {t('Скасувати')}
              </Button>
              <Button disabled={isSaving} loading={isSaving} onClick={saveResale}>
                {t('Зберегти')}
              </Button>
            </Group>
          </Group>
        )}
        onClose={() => setEditDrawerOpened(false)}
      >
        <Stack className="resale-edit-drawer" gap={8}>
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
          <section className="resale-edit-drawer__section">
            <Text className="app-section-title">{t('Клієнт і угода')}</Text>
            <SimpleGrid cols={1} spacing={8}>
              <ResaleClientSelect
                disabled={changedToInvoice || isSaving}
                label={t('Клієнт')}
                selectedClient={detailInfo.client}
                onSelectClient={(client) => setDetailInfo((current) => ({ ...current, client, clientAgreement: null }))}
              />
              <Select
                searchable
                disabled={changedToInvoice || isSaving || !detailInfo.client}
                data={editAgreementOptions}
                label={t('Угода')}
                value={detailInfo.clientAgreement?.NetUid || detailInfo.clientAgreement?.Id ? String(detailInfo.clientAgreement.NetUid || detailInfo.clientAgreement.Id) : null}
                onChange={(value) => {
                  const agreement = findClientAgreement(detailInfo.client, value)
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
              <Text className="resale-edit-drawer__hint">{t('Оновіть суми після зміни клієнта, угоди або позицій.')}</Text>
            </div>
            <Button disabled={isCompleted || isSaving} loading={isSaving} leftSection={<RefreshCw size={16} />} variant="default" onClick={() => recalculate()}>
              {t('Перерахувати')}
            </Button>
          </section>
        </Stack>
      </AppDrawer>

      <DownloadDocumentModal
        document={downloadDocument}
        opened={downloadModalOpened}
        title={t('Документ перепродажу')}
        onClose={() => setDownloadModalOpened(false)}
      />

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
          <LazyProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
        </Suspense>
      )}
    </Stack>
  )
}

function useResaleAvailabilityColumns({
  selectedKeys,
  onOpenProductCard,
  onToggle,
}: {
  selectedKeys: string[]
  onOpenProductCard?: (netId: string) => void
  onToggle: (row: GroupingResaleAvailability) => void
}): DataTableColumn<GroupingResaleAvailability>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<GroupingResaleAvailability>[]>(
    () => [
      {
        id: 'select',
        header: '',
        width: 44,
        minWidth: 44,
        enableSorting: false,
        enableHiding: false,
        enablePinning: false,
        enableReorder: false,
        cell: (row) => {
          const selected = selectedKeys.includes(getAvailabilityKey(row))

          return (
            <Checkbox
              aria-label={selected ? t('Скасувати вибір') : t('Обрати')}
              checked={selected}
              size="xs"
              onClick={(event) => event.stopPropagation()}
              onChange={() => onToggle(row)}
            />
          )
        },
      },
      {
        id: 'created',
        header: t('Дата'),
        width: 142,
        minWidth: 124,
        accessor: (row) => row.CreatedReSaleAvailability,
        cell: (row) => formatDateTime(row.CreatedReSaleAvailability),
      },
      {
        id: 'vendorCode',
        header: t('Артикул'),
        width: 130,
        minWidth: 110,
        accessor: (row) => row.VendorCode,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return netId && onOpenProductCard ? (
            <Anchor
              component="button"
              underline="never"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
              }}
            >
              <TableChip tone="product" value={displayValue(row.VendorCode)} />
            </Anchor>
          ) : (
            <TableChip tone="product" value={displayValue(row.VendorCode)} />
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 250,
        minWidth: 220,
        fill: true,
        accessor: (row) => row.ProductName,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return (
            <div className="resales-new-product">
              {netId && onOpenProductCard ? (
                <Anchor
                  className="resales-new-product-name"
                  component="button"
                  underline="hover"
                  lineClamp={2}
                  size="sm"
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    onOpenProductCard(netId)
                  }}
                >
                  {displayValue(row.ProductName)}
                </Anchor>
              ) : (
                <Text className="resales-new-product-name" size="sm" lineClamp={2}>
                  {displayValue(row.ProductName)}
                </Text>
              )}
              <span className="resales-new-product-meta">
                {[row.ProductGroup, row.SpecificationCode, formatDateTime(row.CreatedReSaleAvailability)].filter(Boolean).join(' · ')}
              </span>
            </div>
          )
        },
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 132,
        minWidth: 110,
        accessor: (row) => row.SpecificationCode,
        cell: (row) => displayValue(row.SpecificationCode),
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 120,
        minWidth: 110,
        accessor: (row) => row.FromStorage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.FromStorage?.Name)} />,
      },
      {
        id: 'group',
        header: t('Група'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.ProductGroup,
        cell: (row) => displayValue(row.ProductGroup),
      },
      {
        id: 'qty',
        header: t('К-сть'),
        width: 90,
        minWidth: 80,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => <div className="resales-new-quantity"><strong>{formatAmount(row.Qty)}</strong><span>{displayValue(row.MeasureUnit)}</span></div>,
      },
      {
        id: 'measure',
        header: t('Од. виміру'),
        width: 116,
        minWidth: 100,
        accessor: (row) => row.MeasureUnit,
        cell: (row) => displayValue(row.MeasureUnit),
      },
      {
        id: 'price',
        numeric: true,
        header: t('Собівартість'),
        width: 112,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.AccountingGrossPrice,
        cell: (row) => <span className="app-money resales-new-money">{formatMoney(row.AccountingGrossPrice)}</span>,
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 112,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.SalePrice,
        cell: (row) => <span className="app-money resales-new-money">{formatMoney(row.SalePrice)}</span>,
      },
      {
        id: 'totalCost',
        numeric: true,
        header: t('Сума собівартості'),
        width: 144,
        minWidth: 124,
        align: 'right',
        accessor: (row) => row.TotalAccountingPrice,
        cell: (row) => <span className="app-money resales-new-money">{formatMoney(row.TotalAccountingPrice)}</span>,
      },
      {
        id: 'totalSale',
        numeric: true,
        header: t('Сума продажу'),
        width: 136,
        minWidth: 118,
        align: 'right',
        accessor: (row) => row.TotalSalePrice,
        cell: (row) => <span className="app-money resales-new-money">{formatMoney(row.TotalSalePrice)}</span>,
      },
    ],
    [onOpenProductCard, onToggle, selectedKeys, t],
  )
}

function useProcessColumns({
  getProductNetId,
  onChangeAmount,
  onChangeQty,
  onChangeSalePrice,
  onOpenProductCard,
}: {
  getProductNetId: (row: ResaleAvailabilityItemModel) => string | null
  onChangeAmount: (index: number, value: number | string) => void
  onChangeQty: (index: number, value: number | string) => void
  onChangeSalePrice: (index: number, value: number | string) => void
  onOpenProductCard?: (netId: string) => void
}): DataTableColumn<ResaleAvailabilityItemModel & { __rowIndex: number }>[] {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ResaleAvailabilityItemModel & { __rowIndex: number }>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Код товару'),
        width: 130,
        minWidth: 110,
        accessor: (row) => row.VendorCode,
        cell: (row) => {
          const netId = getProductNetId(row)

          return netId && onOpenProductCard ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
              }}
            >
              {displayValue(row.VendorCode)}
            </Anchor>
          ) : (
            <Text fw={700}>{displayValue(row.VendorCode)}</Text>
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 260,
        minWidth: 220,
        accessor: (row) => row.ProductName,
        cell: (row) => {
          const netId = getProductNetId(row)

          return netId && onOpenProductCard ? (
            <Anchor
              component="button"
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
              }}
            >
              {displayValue(row.ProductName)}
            </Anchor>
          ) : (
            displayValue(row.ProductName)
          )
        },
      },
      {
        id: 'qty',
        header: t('Доступно'),
        width: 104,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'measure',
        header: t('Од. виміру'),
        width: 116,
        accessor: (row) => row.MeasureUnit,
        cell: (row) => displayValue(row.MeasureUnit),
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 132,
        accessor: (row) => row.SpecificationCode,
        cell: (row) => displayValue(row.SpecificationCode),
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
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.QtyToReSale}
            onChange={(value) => onChangeQty(row.__rowIndex, value)}
          />
        ),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 140,
        accessor: (row) => row.SalePrice,
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.SalePrice}
            onChange={(value) => onChangeSalePrice(row.__rowIndex, value)}
          />
        ),
      },
      {
        id: 'vat',
        numeric: true,
        header: t('ПДВ'),
        width: 116,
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
        cell: (row) => (
          <NumberInput
            min={0}
            value={row.Amount}
            onChange={(value) => onChangeAmount(row.__rowIndex, value)}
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
    [getProductNetId, onChangeAmount, onChangeQty, onChangeSalePrice, onOpenProductCard, t],
  )
}

function useResaleDetailColumns({
  changedToInvoice,
  isBusy,
  isCompleted,
  onChangeAmount,
  onChangeQty,
  onChangeSalePrice,
  onOpenProductCard,
}: {
  changedToInvoice: boolean
  isBusy: boolean
  isCompleted: boolean
  onChangeAmount: (index: number, value: number | string) => void
  onChangeQty: (index: number, value: number | string) => void
  onChangeSalePrice: (index: number, value: number | string) => void
  onOpenProductCard?: (netId: string) => void
}): DataTableColumn<UpdatedResaleItemModel & { __rowIndex: number }>[] {
  const { t } = useI18n()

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

          return netId && onOpenProductCard ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
              }}
            >
              <TableChip tone="product" value={getUpdatedRowVendorCode(row)} />
            </Anchor>
          ) : (
            <Text fw={700}><TableChip tone="product" value={getUpdatedRowVendorCode(row)} /></Text>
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

          return netId && onOpenProductCard ? (
            <Anchor
              component="button"
              lineClamp={2}
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpenProductCard(netId)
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
        cell: (row) => <span className="app-money">{formatAmount(row.Qty)} <span className="resale-detail-unit">{getUpdatedRowMeasureUnit(row)}</span></span>,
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
        cell: (row) => displayValue(row.ConsignmentItem?.ProductSpecification?.SpecificationCode),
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
        cell: (row) => changedToInvoice ? formatAmount(row.QtyToReSale) : (
          <NumberInput disabled={isBusy} min={0} value={row.QtyToReSale} onChange={(value) => onChangeQty(row.__rowIndex, value)} />
        ),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 140,
        accessor: (row) => row.SalePrice,
        cell: (row) => isCompleted ? formatMoney(row.SalePrice) : (
          <NumberInput disabled={isBusy} min={0} value={row.SalePrice} onChange={(value) => onChangeSalePrice(row.__rowIndex, value)} />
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
        cell: (row) => isCompleted ? formatMoney(row.Amount) : (
          <NumberInput disabled={isBusy} min={0} value={row.Amount} onChange={(value) => onChangeAmount(row.__rowIndex, value)} />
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
    [changedToInvoice, isBusy, isCompleted, onChangeAmount, onChangeQty, onChangeSalePrice, onOpenProductCard, t],
  )
}

function ProcessSelectionConfirmDrawer({
  canOpenProductDetails,
  isSaving,
  opened,
  rows,
  onClose,
  onConfirm,
}: {
  canOpenProductDetails: boolean
  isSaving: boolean
  opened: boolean
  rows: GroupingResaleAvailability[]
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const totals = useMemo(
    () => rows.reduce(
      (result, row) => ({
        qty: result.qty + (row.Qty || 0),
        sale: result.sale + (row.TotalSalePrice || 0),
        cost: result.cost + (row.TotalAccountingPrice || 0),
      }),
      { cost: 0, qty: 0, sale: 0 },
    ),
    [rows],
  )
  const columns = useMemo<DataTableColumn<GroupingResaleAvailability>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Артикул'),
        width: 132,
        minWidth: 112,
        accessor: (row) => row.VendorCode,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              fw={700}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              {displayValue(row.VendorCode)}
            </Anchor>
          ) : (
            <Text fw={700}>{displayValue(row.VendorCode)}</Text>
          )
        },
      },
      {
        id: 'productName',
        header: t('Товар'),
        width: 300,
        minWidth: 240,
        accessor: (row) => row.ProductName,
        cell: (row) => {
          const netId = getAvailabilityProductNetId(row)

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              lineClamp={2}
              size="sm"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setProductCardNetId(netId)
              }}
            >
              {displayValue(row.ProductName)}
            </Anchor>
          ) : (
            <Text size="sm" lineClamp={2}>
              {displayValue(row.ProductName)}
            </Text>
          )
        },
      },
      {
        id: 'storage',
        header: t('Склад'),
        width: 180,
        minWidth: 140,
        accessor: (row) => row.FromStorage?.Name,
        cell: (row) => <TableChip tone="storage" value={displayValue(row.FromStorage?.Name)} />,
      },
      {
        id: 'specification',
        header: t('Специфікація'),
        width: 124,
        minWidth: 104,
        accessor: (row) => row.SpecificationCode,
        cell: (row) => displayValue(row.SpecificationCode),
      },
      {
        id: 'qty',
        header: t('Кількість'),
        width: 112,
        minWidth: 96,
        align: 'right',
        accessor: (row) => row.Qty,
        cell: (row) => formatAmount(row.Qty),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 130,
        minWidth: 112,
        align: 'right',
        accessor: (row) => row.SalePrice,
        cell: (row) => formatMoney(row.SalePrice),
      },
      {
        id: 'totalSale',
        numeric: true,
        header: t('Сума продажу'),
        width: 136,
        minWidth: 118,
        align: 'right',
        accessor: (row) => row.TotalSalePrice,
        cell: (row) => formatMoney(row.TotalSalePrice),
      },
    ],
    [canOpenProductDetails, setProductCardNetId, t],
  )

  return (
    <AppDrawer
      footer={
        <Group gap="sm">
          <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button disabled={!rows.length} loading={isSaving} onClick={onConfirm}>
            {t('Підтвердити')}
          </Button>
        </Group>
      }
      opened={opened}
      position="right"
      size="min(980px, 94vw)"
      title={t('Підтвердження обробки')}
      onClose={onClose}
    >
      <Stack className="app-compact-form" gap={8}>
        <div className="resale-confirm-summary">
          <div><span>{t('Позицій')}</span><strong>{rows.length}</strong></div>
          <div><span>{t('Кількість')}</span><strong>{formatAmount(totals.qty)}</strong></div>
          <div><span>{t('Сума продажу')}</span><strong className="app-money">{formatMoney(totals.sale)}</strong></div>
          <div><span>{t('Собівартість')}</span><strong className="app-money">{formatMoney(totals.cost)}</strong></div>
        </div>

        <DataTable
          columns={columns}
          data={rows}
          defaultLayout={PROCESS_CONFIRM_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позиції не обрані')}
          getRowId={(row, index) => getAvailabilityKey(row) || String(index)}
          layoutVersion="resale-process-confirm-selection-1"
          maxHeight="calc(100vh - 270px)"
          minWidth={1040}
          showDensityToggle={false}
          tableId="resale-process-confirm-selection"
        />

      </Stack>
      {canOpenProductDetails && productCardNetId && (
        <Suspense fallback={null}>
          <LazyProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
        </Suspense>
      )}
    </AppDrawer>
  )
}

function ResaleProcessDrawer({
  canOpenProductDetails,
  fromStorageId,
  isSaving,
  opened,
  processData,
  productNetIdByProductId,
  onClose,
  onCreate,
  onRecalculate,
}: {
  canOpenProductDetails: boolean
  fromStorageId?: number
  isSaving: boolean
  opened: boolean
  processData: CreatedResaleAvailabilityWithTotals | null
  productNetIdByProductId: Map<number, string>
  onClose: () => void
  onCreate: (payload: ResaleCreatePayload) => void
  onRecalculate: (payload: ResaleAvailabilityItemModel[]) => Promise<ResaleActionResult<CreatedResaleAvailabilityWithTotals>>
}) {
  const { t } = useI18n()
  const [processForm, setProcessForm] = useValueState<ProcessDrawerState>(() => createProcessDrawerState(processData))
  const [isRecalculating, setRecalculating, tryStartRecalculating] = useBusyState()
  const [productCardNetId, setProductCardNetId] = useValueState<string | null>(null)
  const recalculateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recalculateRequestRef = useRef(0)
  const {
    agreements: clientAgreements,
    error: clientAgreementsError,
    isLoading: isLoadingClientAgreements,
    loadForClient: loadClientAgreements,
  } = useResaleClientAgreements(processForm.activeProcessData?.Organization?.Id)
  const getProductNetId = useCallback(
    (row: ResaleAvailabilityItemModel) => productNetIdByProductId.get(row.ProductId) || null,
    [productNetIdByProductId],
  )
  const columns = useProcessColumns({
    getProductNetId,
    onChangeAmount: updateAmount,
    onChangeQty: updateQty,
    onChangeSalePrice: updateSalePrice,
    onOpenProductCard: canOpenProductDetails ? setProductCardNetId : undefined,
  })
  const totals = useMemo(
    () => getProcessTotals(processForm.activeProcessData, processForm.rows),
    [processForm.activeProcessData, processForm.rows],
  )
  const rowsWithIndex = useMemo(
    () => processForm.rows.map((row, index) => ({ ...row, __rowIndex: index })),
    [processForm.rows],
  )

  useEffect(
    () => () => {
      cancelPendingProcessRecalculate()
    },
    [],
  )

  function updateQty(index: number, value: number | string) {
    updateRow(index, { QtyToReSale: toNumber(value) })
  }

  function updateSalePrice(index: number, value: number | string) {
    updateRow(index, { SalePrice: toNumber(value) })
  }

  function updateAmount(index: number, value: number | string) {
    updateRow(index, { Amount: toNumber(value) })
  }

  function updateRow(index: number, patch: Partial<ResaleAvailabilityItemModel>) {
    const nextRows = processForm.rows.map((row, rowIndex) =>
      rowIndex === index ? applyResaleItemPatch(row, patch) : row,
    )

    scheduleProcessRecalculate(nextRows)

    setProcessForm((currentForm) => ({
      ...currentForm,
      isDirty: true,
      rows: currentForm.rows.map((row, rowIndex) =>
        rowIndex === index ? applyResaleItemPatch(row, patch) : row,
      ),
    }))
  }

  function cancelPendingProcessRecalculate(): number {
    if (recalculateTimerRef.current) {
      clearTimeout(recalculateTimerRef.current)
      recalculateTimerRef.current = null
    }

    recalculateRequestRef.current += 1

    return recalculateRequestRef.current
  }

  function scheduleProcessRecalculate(rows: ResaleAvailabilityItemModel[]) {
    const requestId = cancelPendingProcessRecalculate()

    recalculateTimerRef.current = setTimeout(() => {
      recalculateTimerRef.current = null
      void recalculateRows(rows, requestId)
    }, 500)
  }

  async function recalculateRows(rowsOverride?: ResaleAvailabilityItemModel[], requestId = cancelPendingProcessRecalculate()) {
    const rowsToRecalculate = rowsOverride ?? processForm.rows

    if (!rowsToRecalculate.length) {
      return
    }

    if (!tryStartRecalculating()) {
      return
    }
    setProcessForm((currentForm) => ({ ...currentForm, warning: null }))

    try {
      if (recalculateRequestRef.current !== requestId) {
        return
      }

      const result = await onRecalculate(rowsToRecalculate)

      if (recalculateRequestRef.current === requestId) {
        if (result.warning) {
          setProcessForm((currentForm) => ({ ...currentForm, warning: result.warning || null }))
        } else if (result.data) {
          setProcessForm((currentForm) => ({
            ...currentForm,
            activeProcessData: result.data || null,
            isDirty: false,
            rows: result.data?.ReSaleAvailabilityItemModels || [],
            warning: null,
          }))
        }
      }
    } catch (recalculateError) {
      if (recalculateRequestRef.current === requestId) {
        setProcessForm((currentForm) => ({
          ...currentForm,
          warning: {
            Message: recalculateError instanceof Error ? recalculateError.message : t('Не вдалося перерахувати позиції'),
          },
        }))
      }
    } finally {
      if (recalculateRequestRef.current === requestId) {
        setRecalculating(false)
      }
    }
  }

  function create() {
    if (!processForm.clientAgreement || !fromStorageId) {
      setProcessForm((currentForm) => ({
        ...currentForm,
        warning: {
          Message: t('Оберіть клієнта, угоду і склад'),
        },
      }))
      return
    }

    if (isRecalculating || processForm.isDirty) {
      setProcessForm((currentForm) => ({
        ...currentForm,
        warning: {
          Message: t('Перерахуйте позиції перед створенням'),
        },
      }))
      return
    }

    cancelPendingProcessRecalculate()
    onCreate({
      ClientAgreement: processForm.clientAgreement,
      Comment: processForm.comment,
      FromStorageId: fromStorageId,
      Organization: processForm.activeProcessData?.Organization,
      ReSaleAvailabilityModels: processForm.rows.map(mapResaleAvailabilityItemForCreate),
    })
  }

  function closeProcessDrawer() {
    cancelPendingProcessRecalculate()
    setRecalculating(false)
    onClose()
  }

  return (
    <AppDrawer
      footer={
        <Group>
          <Button loading={isRecalculating} variant="default" onClick={() => void recalculateRows()}>
            {t('Перерахувати')}
          </Button>
          <Button disabled={isRecalculating || processForm.isDirty} loading={isSaving} onClick={create}>
            {t('Створити')}
          </Button>
        </Group>
      }
      opened={opened}
      position="right"
      size="min(1180px, 96vw)"
      title={t('Обробка перепродажу')}
      onClose={closeProcessDrawer}
    >
      <Stack className="app-compact-form" gap={8}>
        {processForm.warning && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {processForm.warning.Message}
          </Alert>
        )}
        {processForm.isDirty && !processForm.warning && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Перерахуйте позиції перед створенням')}
          </Alert>
        )}
        {clientAgreementsError && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {t('Не вдалося завантажити угоди клієнта')}: {clientAgreementsError}
          </Alert>
        )}
        {processForm.client && !isLoadingClientAgreements && !clientAgreementsError && clientAgreements.length === 0 && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Для клієнта немає активної угоди перепродажу цієї організації')}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="sm">
          <ResaleClientSelect
            label={t('Клієнт')}
            selectedClient={processForm.client}
            onSelectClient={(nextClient) => {
              setProcessForm((currentForm) => ({
                ...currentForm,
                client: nextClient,
                clientAgreement: null,
              }))
              void loadClientAgreements(nextClient?.NetUid)
            }}
          />
          <Select
            searchable
            data={buildClientAgreementOptionsFromList(
              clientAgreements,
              processForm.activeProcessData?.Organization || undefined,
            )}
            disabled={!processForm.client || isLoadingClientAgreements}
            label={t('Угода')}
            nothingFoundMessage={t('Активних угод перепродажу не знайдено')}
            rightSection={isLoadingClientAgreements ? <Text size="xs">...</Text> : undefined}
            value={processForm.clientAgreement?.NetUid || processForm.clientAgreement?.Id ? String(processForm.clientAgreement.NetUid || processForm.clientAgreement.Id) : null}
            onChange={(value) => {
              setProcessForm((currentForm) => ({
                ...currentForm,
                clientAgreement: findClientAgreementInList(clientAgreements, value),
              }))
            }}
          />
        </SimpleGrid>
        <Textarea
          label={t('Коментар')}
          minRows={2}
          value={processForm.comment}
          onChange={(event) => { const nextValue = event.currentTarget.value; setProcessForm((currentForm) => ({ ...currentForm, comment: nextValue })) }}
        />
        <div className="app-detail-field">
          <span>{t('Організація')}</span>
          <TableChip tone="product" value={getOrganizationDisplayName(processForm.activeProcessData?.Organization)} />
        </div>
        <TotalsCard
          items={[
            { label: t('Кількість'), value: formatAmount(totals.qty) },
            { label: t('Сума'), value: formatMoney(totals.value) },
            { label: t('ПДВ'), value: formatMoney(totals.vat) },
            { label: t('Вага'), value: formatAmount(totals.weight) },
          ]}
        />
        <DataTable
          columns={columns}
          data={rowsWithIndex}
          defaultLayout={PROCESS_TABLE_DEFAULT_LAYOUT}
          emptyText={t('Позицій для обробки немає')}
          getRowId={(row, index) => `${row.ProductId}-${row.FromStorageId}-${index}`}
          layoutVersion="resale-process-table-1"
          maxHeight="calc(100vh - 500px)"
          minWidth={1120}
          tableId="resale-process"
        />
      </Stack>
      {canOpenProductDetails && productCardNetId && (
        <Suspense fallback={null}>
          <LazyProductCardModal productNetId={productCardNetId} onClose={() => setProductCardNetId(null)} />
        </Suspense>
      )}
    </AppDrawer>
  )
}
