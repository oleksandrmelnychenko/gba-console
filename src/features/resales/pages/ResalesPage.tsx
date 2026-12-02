import './resales-page.css'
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
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { CircleAlert, FileDown, RefreshCw, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { realtimeEvents, useRealtimeEvent } from '../../../shared/realtime/events'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { usePermissions } from '../../auth/usePermissions'
import {
  addResale,
  exportResaleAvailabilities,
  generateAutomaticallyResale,
  getResaleAvailabilities,
  getResaleAvailabilityFilterOptions,
  updateResaleAvailabilityList,
} from '../api/resalesApi'
import {
  PRODUCT_DETAILS_PERMISSION,
  RESALE_AVAILABILITY_EXPORT_PERMISSION,
  RESALE_CREATE_PERMISSION,
  RESALES_PAGE_PERMISSION,
} from '../permissions'
import {
  buildAvailabilityPayload,
  canProcessAvailabilityRows,
  getDateRangeError,
  getProcessFromStorageId,
  mapAvailabilityToItemModel,
  type ResaleAvailabilityForm,
  rowsShareSingleStorage,
} from '../resalesFlowHelpers'
import type {
  CreatedResaleAvailabilityWithTotals,
  GenerateAutomaticallyResalePayload,
  GroupingResaleAvailability,
  ResaleActionResult,
  ResaleAvailabilityFilterOptions,
  ResaleAvailabilityFilterPayload,
  ResaleBackendWarning,
  ResaleCreatePayload,
  ResaleExportDocument,
} from '../types'
import {
  AVAILABILITIES_TABLE_DEFAULT_LAYOUT,
  buildGenerateStorageOptions,
  buildProductGroupOptions,
  buildSpecificationOptions,
  buildSpecificationSelection,
  buildStorageOptions,
  collectProductGroupIds,
  collectStorageIds,
  displayValue,
  formatAmount,
  formatDateTime,
  formatMoney,
  getAvailabilityKey,
  getAvailabilityProductNetId,
  getDateTimeInputValue,
  getEmptyAvailabilityTotals,
  type NewResaleRouteState,
  type ProcessState,
  type ResaleAvailabilityWithTotalsTotals,
  type ResalesRouteState,
  shiftDateTimeInput,
  toNumber,
} from './resalesHelpers'
import { DownloadDocumentModal, ResaleClientSelect, ResaleSummaryMetric } from './resalesShared'

export { ResaleClientSelect }

const LazyProcessSelectionConfirmDrawer = lazy(() =>
  import('./ResaleProcessDrawers').then((module) => ({
    default: module.ProcessSelectionConfirmDrawer,
  })),
)
const LazyResaleProcessDrawer = lazy(() =>
  import('./ResaleProcessDrawers').then((module) => ({
    default: module.ResaleProcessDrawer,
  })),
)
const LazyProductCardModal = lazy(() =>
  import('../../products/components/ProductCardModal').then((module) => ({
    default: module.ProductCardModal,
  })),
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
      <Alert
        color="red"
        icon={<CircleAlert size={18} />}
        title={t('Доступ заборонено')}
        variant="light"
      >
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
  const closeOverlay = useCloseOverlay(returnPath)
  const [availabilityToolbarSlot, setAvailabilityToolbarSlot] = useState<HTMLDivElement | null>(
    null,
  )
  const [filterOptions, setFilterOptions] = useValueState<ResaleAvailabilityFilterOptions | null>(
    null,
  )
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
  const [totals, setTotals] = useValueState<ResaleAvailabilityWithTotalsTotals>(
    getEmptyAvailabilityTotals,
  )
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
  const productGroupOptions = useMemo(
    () => buildProductGroupOptions(filterOptions?.ProductGroups || []),
    [filterOptions?.ProductGroups],
  )
  const storageOptions = useMemo(
    () => buildStorageOptions(filterOptions?.Storages || []),
    [filterOptions?.Storages],
  )
  const specificationOptions = useMemo(
    () => buildSpecificationOptions(filterOptions?.SpecificationCodes || [], t),
    [filterOptions?.SpecificationCodes, t],
  )
  const generateStorageOptions = useMemo(
    () => buildGenerateStorageOptions(filterOptions?.Storages || []),
    [filterOptions?.Storages],
  )
  const [debouncedAvailabilitySearch] = useDebouncedValue(form.search, 300)
  const dateRangeError = useMemo(() => getDateRangeError(form.from, form.to), [form.from, form.to])
  const {
    amount: formAmount,
    extraChargePercent: formExtraChargePercent,
    from: formFrom,
    infelicity: formInfelicity,
    productGroupIds: formProductGroupIds,
    specificationCodes: formSpecificationCodes,
    storageIds: formStorageIds,
    to: formTo,
  } = form
  const payload = useMemo(
    () =>
      dateRangeError
        ? null
        : buildAvailabilityPayload({
            amount: formAmount,
            extraChargePercent: formExtraChargePercent,
            from: formFrom,
            infelicity: formInfelicity,
            productGroupIds: formProductGroupIds,
            search: debouncedAvailabilitySearch,
            specificationCodes: formSpecificationCodes,
            storageIds: formStorageIds,
            to: formTo,
          }),
    [
      dateRangeError,
      debouncedAvailabilitySearch,
      formAmount,
      formExtraChargePercent,
      formFrom,
      formInfelicity,
      formProductGroupIds,
      formSpecificationCodes,
      formStorageIds,
      formTo,
    ],
  )
  const selectedKeySet = useMemo(() => new Set(selectedKeys), [selectedKeys])
  const selectedRows = useMemo(
    () =>
      availabilities.filter((availability) => selectedKeySet.has(getAvailabilityKey(availability))),
    [availabilities, selectedKeySet],
  )
  const selectionSpansMultipleStorages =
    canProcessAvailabilityRows(selectedRows) && !rowsShareSingleStorage(selectedRows)
  const canProcessSelected =
    canProcessAvailabilityRows(selectedRows) && rowsShareSingleStorage(selectedRows)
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

  const availabilitiesRequestRef = useRef(0)
  const availabilitiesAbortRef = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      availabilitiesRequestRef.current += 1
      availabilitiesAbortRef.current?.abort()
    },
    [],
  )

  const loadAvailabilities = useCallback(
    async (nextPayload: ResaleAvailabilityFilterPayload) => {
      const requestId = ++availabilitiesRequestRef.current
      availabilitiesAbortRef.current?.abort()
      const controller = new AbortController()
      availabilitiesAbortRef.current = controller

      setLoadingAvailabilities(true)
      setError(null)
      setWarning(null)
      setSelectedKeys([])

      try {
        const response = await getResaleAvailabilities(nextPayload, controller.signal)

        if (availabilitiesRequestRef.current !== requestId) {
          return
        }

        setAvailabilities(response.GroupReSaleAvailabilities)
        setTotals({
          totalQty: response.TotalQty || 0,
          totalValueWithVat: response.TotalValueWithVat || 0,
          totalWithExtraValue: response.TotalWithExtraValue || 0,
        })
      } catch (loadError) {
        if (
          availabilitiesRequestRef.current !== requestId ||
          (loadError instanceof Error && loadError.name === 'AbortError')
        ) {
          return
        }

        setAvailabilities([])
        setTotals(getEmptyAvailabilityTotals())
        setError(
          loadError instanceof Error
            ? loadError.message
            : t('Не вдалося завантажити доступні товари'),
        )
      } finally {
        if (availabilitiesRequestRef.current === requestId) {
          availabilitiesAbortRef.current = null
          setLoadingAvailabilities(false)
        }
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
            productGroupIds: currentForm.productGroupIds.length
              ? currentForm.productGroupIds
              : collectProductGroupIds(nextOptions.ProductGroups),
            specificationCodes: currentForm.specificationCodes.length
              ? currentForm.specificationCodes
              : buildSpecificationSelection(nextOptions.SpecificationCodes),
            storageIds: currentForm.storageIds.length
              ? currentForm.storageIds
              : collectStorageIds(nextOptions.Storages),
          }))
          setGenerateStorageNetId((currentNetId) => {
            if (
              currentNetId &&
              nextOptions.Storages.some((storage) => storage.NetUid === currentNetId)
            ) {
              return currentNetId
            }

            return null
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : t('Не вдалося завантажити фільтри перепродажу'),
          )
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
  }, [
    reloadKey,
    setError,
    setFilterOptions,
    setForm,
    setGenerateStorageNetId,
    setLoadingOptions,
    t,
  ])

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
      setDownloadError(
        exportError instanceof Error ? exportError.message : t('Не вдалося сформувати документ'),
      )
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
      setError(
        processError instanceof Error
          ? processError.message
          : t('Не вдалося підготувати перепродаж'),
      )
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
      setError(
        generateError instanceof Error
          ? generateError.message
          : t('Не вдалося автоматично створити підбір'),
      )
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
      const currentSet = new Set(currentKeys)
      const allKeys = availabilities.flatMap((availability) => {
        const key = getAvailabilityKey(availability)

        return key ? [key] : []
      })
      const everySelected = allKeys.length > 0 && allKeys.every((key) => currentSet.has(key))

      return everySelected ? [] : allKeys
    })
  }

  async function handleCreated(nextPayload: ResaleCreatePayload) {
    if (!canCreate) {
      return
    }

    if (!tryStartProcessing()) {
      return
    }
    setError(null)
    setWarning(null)

    try {
      const result = await addResale(nextPayload)

      if (result.warning) {
        setWarning(result.warning)
        return
      }

      notifications.show({
        color: 'green',
        message: t('Перепродаж створено'),
      })
      navigate(getOverlayReturnTarget(location, returnPath).to, { replace: true, state: { mutated: true } satisfies ResalesRouteState })
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : t('Не вдалося створити перепродаж'),
      )
    } finally {
      setProcessing(false)
    }
  }

  function closeSheet() {
    if (isProcessing) {
      return
    }

    closeOverlay()
  }

  const columns = useResaleAvailabilityColumns({
    canOpenProductDetails,
    selectedKeySet,
    onOpenProductCard: setProductCardNetId,
    onToggle: toggleAvailability,
  })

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
            <ResaleSummaryMetric
              label={t('З ПДВ')}
              value={formatMoney(totals.totalValueWithVat)}
            />
            <ResaleSummaryMetric
              label={t('З націнкою')}
              value={formatMoney(totals.totalWithExtraValue)}
            />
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
                onChange={(value) =>
                  setForm((currentForm) => ({ ...currentForm, amount: toNumber(value) }))
                }
              />
              <NumberInput
                hideControls
                className="resales-new-control is-number"
                label={`${t('Похибка')} +/-`}
                value={form.infelicity}
                onChange={(value) =>
                  setForm((currentForm) => ({ ...currentForm, infelicity: toNumber(value) }))
                }
              />
              <NumberInput
                hideControls
                className="resales-new-control is-number"
                label={t('Націнка, %')}
                value={form.extraChargePercent}
                onChange={(value) =>
                  setForm((currentForm) => ({
                    ...currentForm,
                    extraChargePercent: toNumber(value),
                  }))
                }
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
                onChange={(value) =>
                  setForm((currentForm) => ({ ...currentForm, productGroupIds: value }))
                }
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
                onChange={(value) =>
                  setForm((currentForm) => ({ ...currentForm, storageIds: value }))
                }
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
                onChange={(value) =>
                  setForm((currentForm) => ({ ...currentForm, specificationCodes: value }))
                }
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
                disabled={
                  !payload || isLoadingOptions || isLoadingAvailabilities || !canProcessSelected
                }
                loading={isProcessing}
                onClick={requestProcessSelected}
              >
                {t('Обробити')} {selectedRows.length ? selectedRows.length : ''}
              </Button>
              {canExportAvailabilities && (
                <Button
                  className="resales-new-action"
                  variant="default"
                  disabled={!payload || isLoadingOptions || isLoadingAvailabilities}
                  leftSection={<FileDown size={16} />}
                  loading={isExporting}
                  onClick={exportAvailabilities}
                >
                  {t('Друк')}
                </Button>
              )}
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
          <Alert
            className="resales-new-notice"
            color={warning || dateRangeError ? 'yellow' : 'red'}
            icon={<CircleAlert size={16} />}
            variant="light"
          >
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
            rowClassName={(row) =>
              selectedKeySet.has(getAvailabilityKey(row)) ? 'is-selected' : undefined
            }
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

        {processConfirmOpened ? (
          <Suspense fallback={null}>
            <LazyProcessSelectionConfirmDrawer
              canOpenProductDetails={canOpenProductDetails}
              isSaving={isProcessing}
              opened={processConfirmOpened}
              rows={selectedRows}
              onClose={() => setProcessConfirmOpened(false)}
              onConfirm={() => void processSelected()}
            />
          </Suspense>
        ) : null}

        {processState.opened ? (
          <Suspense fallback={null}>
            <LazyResaleProcessDrawer
              canOpenProductDetails={canOpenProductDetails}
              key={processState.id}
              fromStorageId={processState.fromStorageId}
              isSaving={isProcessing}
              opened={processState.opened}
              processData={processState.data}
              productNetIdByProductId={productNetIdByProductId}
              onClose={() =>
                setProcessState((currentState) => ({
                  ...currentState,
                  data: null,
                  fromStorageId: undefined,
                  opened: false,
                }))
              }
              onCreate={handleCreated}
              onRecalculate={updateResaleAvailabilityList}
            />
          </Suspense>
        ) : null}

        {downloadModalOpened ? (
          <DownloadDocumentModal
            document={downloadDocument}
            error={downloadError}
            isLoading={isExporting}
            opened={downloadModalOpened}
            title={t('Документ підбору')}
            onClose={() => setDownloadModalOpened(false)}
          />
        ) : null}

        {canOpenProductDetails && productCardNetId && (
          <Suspense fallback={null}>
            <LazyProductCardModal
              productNetId={productCardNetId}
              onClose={() => setProductCardNetId(null)}
            />
          </Suspense>
        )}
      </Stack>
    </AppDrawer>
  )
}

function useResaleAvailabilityColumns({
  canOpenProductDetails,
  selectedKeySet,
  onOpenProductCard,
  onToggle,
}: {
  canOpenProductDetails: boolean
  selectedKeySet: Set<string>
  onOpenProductCard: (netId: string) => void
  onToggle: (row: GroupingResaleAvailability) => void
}): DataTableColumn<GroupingResaleAvailability>[] {
  const { t } = useI18n()
  const handlersRef = useRef({ onOpenProductCard, onToggle })

  useEffect(() => {
    handlersRef.current = { onOpenProductCard, onToggle }
  })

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
          const selected = selectedKeySet.has(getAvailabilityKey(row))

          return (
            <Checkbox
              aria-label={selected ? t('Скасувати вибір') : t('Обрати')}
              checked={selected}
              size="xs"
              onClick={(event) => event.stopPropagation()}
              onChange={() => handlersRef.current.onToggle(row)}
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

          return netId && canOpenProductDetails ? (
            <Anchor
              component="button"
              underline="never"
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                handlersRef.current.onOpenProductCard(netId)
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
              {netId && canOpenProductDetails ? (
                <Anchor
                  className="resales-new-product-name"
                  component="button"
                  underline="hover"
                  lineClamp={2}
                  size="sm"
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    handlersRef.current.onOpenProductCard(netId)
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
                {[
                  row.ProductGroup,
                  row.SpecificationCode,
                  formatDateTime(row.CreatedReSaleAvailability),
                ]
                  .filter(Boolean)
                  .join(' · ')}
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
        cell: (row) => (
          <div className="resales-new-quantity">
            <strong>{formatAmount(row.Qty)}</strong>
            <span>{displayValue(row.MeasureUnit)}</span>
          </div>
        ),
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
        cell: (row) => (
          <span className="app-money resales-new-money">
            {formatMoney(row.AccountingGrossPrice)}
          </span>
        ),
      },
      {
        id: 'salePrice',
        numeric: true,
        header: t('Ціна продажу'),
        width: 112,
        minWidth: 104,
        align: 'right',
        accessor: (row) => row.SalePrice,
        cell: (row) => (
          <span className="app-money resales-new-money">{formatMoney(row.SalePrice)}</span>
        ),
      },
      {
        id: 'totalCost',
        numeric: true,
        header: t('Сума собівартості'),
        width: 144,
        minWidth: 124,
        align: 'right',
        accessor: (row) => row.TotalAccountingPrice,
        cell: (row) => (
          <span className="app-money resales-new-money">
            {formatMoney(row.TotalAccountingPrice)}
          </span>
        ),
      },
      {
        id: 'totalSale',
        numeric: true,
        header: t('Сума продажу'),
        width: 136,
        minWidth: 118,
        align: 'right',
        accessor: (row) => row.TotalSalePrice,
        cell: (row) => (
          <span className="app-money resales-new-money">{formatMoney(row.TotalSalePrice)}</span>
        ),
      },
    ],
    [canOpenProductDetails, selectedKeySet, t],
  )
}
