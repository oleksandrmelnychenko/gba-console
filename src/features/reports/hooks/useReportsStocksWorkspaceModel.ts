import { useDebouncedValue } from '@mantine/hooks'
import {
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatKyivBusinessDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import type {
  DocumentExportClick,
  DocumentExportFormat,
} from '../../../shared/ui/document-export-modal/DocumentExportModal'
import { getDocumentHref } from '../../../shared/url/getDocumentHref'
import { useAuth } from '../../auth/useAuth'
import { searchAnalysisValues } from '../api/currentVparivanieAnalysisApi'
import { getReportHistorySettings, type ReportHistorySettings } from '../api/reportHistoryApi'
import {
  REPORT_JOB_DETACHED,
  ReportResultUnavailableError,
  createStockReport,
  exportStockReportPreview,
  previewStockReport,
  searchDatasetReportValues,
} from '../api/reportsApi'
import {
  resolveBug1274WorkbookFilters,
  resolvesWorkbookFilters,
  workbookFiltersNotice,
  type ResolvedWorkbookFilters,
} from '../data/bug1274WorkbookFilters'
import {
  bug1274WorkbookGuide,
  bug1274WorkbookPeriod,
  reportPeriodPresets,
  workbookMenuName,
} from '../data/bug1274WorkbookGuide'
import {
  availableBug1274WorkbookLaunches,
  bug1274WorkbookRequest,
  opensOnPreviousDay,
  type WorkbookLaunch,
} from '../data/bug1274WorkbookLaunch'
import { previousKyivDay } from '../data/cashPeriod'
import { requestCashReadMode } from '../data/cashReadMode'
import { usesConstructorDesk } from '../data/constructorDesk'
import { requestConstructorPresentation } from '../data/constructorPresentation'
import { lacksCurrentReadMode, TEMPLATE_WITHOUT_READ_MODE_ERROR } from '../data/currentReadModePolicy'
import {
  currentVparivanieConfigurationError,
  currentVparivanieFullScope,
  withCurrentVparivanieMovementScope,
} from '../data/currentVparivanie'
import {
  currentVparivanieAnalysisCapability,
  upgradeCurrentVparivanieAnalysis,
} from '../data/currentVparivanieAnalysis'
import {
  EMPTY_MOVEMENT_SELECTION,
  movementSelection,
  type CurrentVparivanieMovementSelection,
} from '../data/currentVparivanieMovements'
import { customerGroupsError, type CustomerGroups } from '../data/customerGroups'
import { CUSTOMER_RETURN_WORKBOOK } from '../data/customerReturnReport'
import { requestDayOrganizationBasis } from '../data/dayOrganizationBasis'
import {
  financialExportLayoutQuery,
  supportsFinancialExportLayout,
  type FinancialExportLayout,
} from '../data/financialExportLayout'
import { cashFormDataset, requestGroupedCashPeriod } from '../data/groupedCashPeriod'
import {
  requestGroupedSettlementPeriod,
  settlementFormDataset,
  settlementMaximumDate,
  settlementModePatch,
} from '../data/groupedSettlementPeriod'
import {
  productClassificationReviewError,
  requestProductClassification,
  requestProductServiceFilter,
  requestSourceBuyerSubtree,
  requestSourceOrganizations,
} from '../data/nativeExactFilters'
import { nativePriceComparisonError, type NativePriceComparison } from '../data/nativePriceComparison'
import type { NativeReportPreview } from '../data/nativeReportPreview'
import { supportsFullReportDateRange } from '../data/nativeReportProfiles'
import { requestProfitReadMode } from '../data/profitReadMode'
import { ABC_CLASS_GROUPING, requestAbcClassification } from '../data/reportAbcClassification'
import { buildReportBuilderRequest } from '../data/reportBuilderRequest'
import {
  effectiveReportConfiguration,
  reportAxesPolicy,
  reportMaximumDate,
} from '../data/reportConfiguration'
import { reportGroupingPath } from '../data/reportConstructorTree'
import {
  datasetConfigurationError,
  datasetFilters,
  datasetGroupings,
  datasetMeasurements,
  defaultDatasetRequest,
  withDefaultReadModes,
} from '../data/reportDatasets'
import { FULL_REPORT_MAX_DATE, isFullRangeReportDate } from '../data/reportDateRange'
import { reportFileBaseName } from '../data/reportFileName'
import { requestFilterExpression } from '../data/reportFilterExpression'
import {
  clearReportHandoff,
  droppedSettingsLine,
  historyReportName,
  historyReportWorkbook,
  peekReportHandoff,
  sanitizeHistorySettings,
  verifyHistoryValues,
  type ReportHistoryAction,
  type ReportHistoryRun,
} from '../data/reportHistory'
import { BUG_1274_ACTIVE_DATA_SOURCES, BUG_1274_DISABLED_MESSAGE } from '../data/reportMigration'
import { requestNumberPresentation } from '../data/reportNumberPresentation'
import {
  REPORT_FILTER_FIELD_TYPES,
  createDefaultMeasurementGroups,
  getReportFieldLabel,
  reportSelectionCardinalityError,
} from '../data/reportOptions'
import { requestOrdering } from '../data/reportOrdering'
import { requestPresentationCurrency } from '../data/reportPresentationCurrency'
import {
  LOOKUP_SEARCH_LIMIT,
  getSelectionFieldSummary,
  loadSelectionLookupOptions,
  selectionConfigurationError,
  type GroupingOption,
} from '../data/reportSelectionLookups'
import {
  retainStoredGroupingLabels,
  retainStoredMeasurementLabels,
  retainStoredTemplateFields,
} from '../data/reportTemplateDraft'
import { requestThreshold } from '../data/reportThreshold'
import { requestTopGroups } from '../data/reportTopGroups'
import type { ReportWorkspaceSnapshot } from '../data/reportWorkspaceDraft'
import { reportWorkspaceDraftCompatibility } from '../data/reportWorkspaceDraftCompatibility'
import { constructorMeasureCaptions } from '../data/reportWorkspaceCaptions'
import { returnItemStatusesError } from '../data/returnItemStatuses'
import {
  profileForWorkbook,
  readReportProfile,
  requestReportProfile,
  salesConstructorDataset,
  salesConstructorTitle,
  salesConstructorWorkbook,
} from '../data/salesConstructorProfiles'
import { isSettlementReadModeCapability, requestSettlementReadMode } from '../data/settlementReadMode'
import { requestSourceCounterpartyGroups } from '../data/sourceCounterpartyGroups'
import { stockQuantityFilterError, requestStockQuantityFilter } from '../data/stockQuantityFilter'
import { requestSupplierBasis, supplierBasisFormDataset } from '../data/supplierBasis'
import { isSupplierSourceWorldCapability } from '../data/supplierBatchGrossProfit'
import { supportedAnalysisRules } from '../data/supportedAnalysisRules'
import { withUnifiedSource, withoutProductClassification } from '../data/unifiedReportSource'
import { vparivanieSelectionRequest } from '../data/vparivanieWorkbookSelection'
import { deskDownloadName, workbookDeskTitle, workbookRequestSummary } from '../data/workbookDesk'
import { editableProductColumnsTemplate } from '../data/workbookPresentation'
import { useAppliedReportSettings } from './useAppliedReportSettings'
import { useJobProgressStore } from './useJobProgressStore'
import { useReportAbcClassification } from './useReportAbcClassification'
import { useReportDatasets } from './useReportDatasets'
import { useReportFilterExpression } from './useReportFilterExpression'
import { useReportGroupingOrdering } from './useReportGroupingOrdering'
import { useReportRunState } from './useReportRunState'
import { useReportWorkspaceDraft } from './useReportWorkspaceDraft'
import { useServerReportTemplates, type TemplateMutationResult } from './useServerReportTemplates'
import { useWorkbookPresentation } from './useWorkbookPresentation'
import type { MovementHistoryRun } from '../pages/WarehouseStockMovementPanel'
import type { PublishedReportTab } from '../pages/workbook-desk/publishedReportTabs'
import type {
  ReportDataset,
  ReportMeasurementGroup,
  ReportRequestBody,
  ReportTemplate,
} from '../types'
import { formatDate } from '../utils'
import {
  DATE_INPUT_DEBOUNCE_MS,
  describeReportError,
  getPeriodError,
  isEmptyManufacturerRow,
  isIncompleteSelection,
  reportLookupSourceWorld,
  shouldLoadDatasetDefaults,
  withoutEmptyManufacturerRows,
  type ReportRunOutcome,
} from '../utils/reportsStocksHelpers'

export function useReportsStocksWorkspaceModel(ownerId: string | null) {
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const canGenerateReport = hasPermission(PermissionKeys.ReportsStocks.Report.Generate)
  const today = useMemo(() => formatKyivBusinessDate(), [])
  const [settingsRevision, setSettingsRevision] = useState(0)
  const [from, setFrom] = useValueState(today)
  const [to, setTo] = useValueState(today)
  const [previousPeriod, setPreviousPeriod] = useValueState({ from: today, to: today })
  const datasetStorage = useReportDatasets(canGenerateReport)
  const [dataSource, setDataSource] = useValueState(0)
  const [movementQuantities, setMovementQuantities] =
    useValueState<CurrentVparivanieMovementSelection>(EMPTY_MOVEMENT_SELECTION)
  const [fullCurrentVparivanie, setFullCurrentVparivanie] = useValueState(false)
  const [exportLayout, setExportLayout] = useState<FinancialExportLayout>('auto')

  function changeMovementQuantities(value: CurrentVparivanieMovementSelection) {
    setMovementQuantities(value)
    if (value.Incoming || value.Outgoing) setFullCurrentVparivanie(true)
  }

  const [productClassification, setProductClassification] = useValueState<unknown>(undefined)
  const [productServiceFilter, setProductServiceFilter] = useValueState<unknown>(undefined)
  const [sourceOrganizations, setSourceOrganizations] = useValueState<unknown>(undefined)
  const [sourceBuyerSubtree, setSourceBuyerSubtree] = useValueState<unknown>(undefined)
  const [profitReadMode, setProfitReadMode] = useValueState<unknown>(undefined)
  const [dayOrganizationBasis, setDayOrganizationBasis] = useValueState<unknown>(undefined)
  const [supplierWarehouse, setSupplierWarehouse] = useValueState<unknown>(undefined)
  const [presentationCurrency, setPresentationCurrency] = useValueState<unknown>(undefined)
  const [stockQuantityFilter, setStockQuantityFilter] = useValueState<unknown>(undefined)
  const [constructorPresentation, setConstructorPresentation] = useValueState<unknown>(undefined)
  const [reportProfile, setReportProfile] = useValueState<unknown>(undefined)
  const [numberPresentation, setNumberPresentation] = useValueState<unknown>(undefined)
  const [supplierBasis, setSupplierBasis] = useValueState<unknown>(undefined)
  const [nativePriceComparison, setNativePriceComparison] = useValueState<NativePriceComparison | undefined>(undefined)
  const [nativePriceComparisonChanged, setNativePriceComparisonChanged] = useState(false)
  const changeNativePriceComparison = (value: NativePriceComparison) => {
    setNativePriceComparisonChanged(true)
    setNativePriceComparison(value)
  }
  const [customerGroups, setCustomerGroups] = useValueState<CustomerGroups | undefined>(undefined)
  const [returnsOnly, setReturnsOnly] = useValueState<boolean | undefined>(undefined)
  const [settlementPeriod, setSettlementPeriod] = useValueState<unknown>(undefined)
  const [groupedSettlementPeriod, setGroupedSettlementPeriod] = useValueState<unknown>(undefined)
  const [settlementReadMode, setSettlementReadMode] = useValueState<unknown>(undefined)
  const [sourceCounterpartyGroups, setSourceCounterpartyGroups] = useValueState<unknown>(undefined)
  const [groupedCashPeriod, setGroupedCashPeriod] = useValueState<unknown>(undefined)
  const [cashReadMode, setCashReadMode] = useValueState<unknown>(undefined)
  const [cashPeriod, setCashPeriod] = useValueState<unknown>(undefined)
  const [publishedTab, setPublishedTab] = useState<PublishedReportTab | null>(null)
  const [visitedPublished, setVisitedPublished] = useState<PublishedReportTab[]>([])
  const [publishedBusy, setPublishedBusy] = useState(false)
  const [activeTemplate, setActiveTemplate] = useState<ReportTemplate | null>(null)
  const [restoredData, setRestoredData] = useState<ReportRequestBody | null>(null)
  const retainedData = restoredData ?? activeTemplate?.Data
  const dataset = useMemo(
    () => datasetStorage.datasets.find((item) => item.DataSource === dataSource),
    [dataSource, datasetStorage.datasets],
  )
  const periodSupported = dataset?.PeriodSupported !== false
  const datasetHidden = !BUG_1274_ACTIVE_DATA_SOURCES.has(dataSource)
  const [selectedMeasurements, setMeasurements] = useValueState<ReportMeasurementGroup[]>(createDefaultMeasurementGroups)
  const supplierDataset = useMemo(() => supplierBasisFormDataset(dataset, supplierBasis), [dataset, supplierBasis])
  const measurements = useMemo(
    () =>
      retainStoredMeasurementLabels(
        retainedData,
        { dataSource, supplierBasis },
        datasetMeasurements(
          salesConstructorDataset(supplierDataset, reportProfile),
          selectedMeasurements.flatMap((group) =>
            group.SubList.map((item) => ({ ...item, parentName: group.Name })),
          ),
        ),
      ),
    [dataSource, retainedData, reportProfile, selectedMeasurements, supplierBasis, supplierDataset],
  )
  const groupingOrdering = useReportGroupingOrdering()
  const { rowGroups, setRowGroups, colGroups, setColGroups, ordering } = groupingOrdering
  const abc = useReportAbcClassification({ Row: rowGroups, Col: colGroups }, groupingOrdering.changeLayout, dataset)
  const abcClassification = abc.value
  const [threshold, setThreshold] = useValueState<unknown>(undefined)
  const [topGroups, setTopGroups] = useValueState<unknown>(undefined)
  const filterLogic = useReportFilterExpression()
  const { selections, expression: filterExpression } = filterLogic
  const [templateName, setTemplateName] = useValueState('')
  const templateStorage = useServerReportTemplates(canGenerateReport, datasetStorage.datasets, ownerId)
  const [draftRestoreError, setDraftRestoreError] = useState<string | null>(null)
  const [templateNotice, setTemplateNotice] = useState<string | null>(null)
  const [catalogueNotice, setCatalogueNotice] = useState<{
    text: string
    failed: boolean
    title?: string
    warning?: string
  } | null>(null)
  const [activeWorkbook, setActiveWorkbook] = useState<string | null>(null)
  const [useRegister, setUseRegister] = useState(false)
  const [handoff] = useState(() => peekReportHandoff())
  const [workbookResolving, setWorkbookResolving] = useState(() => Boolean(handoff.history))
  const historyRun = useRef(handoff.history)
  const historyAbort = useRef<AbortController | null>(null)
  const historyAction = useRef<ReportHistoryAction | null>(null)
  const [regionalHistory, setRegionalHistory] = useState<{ token: number; excel: boolean } | null>(null)
  const [movementHistory, setMovementHistory] = useState<MovementHistoryRun | null>(null)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [initialWorkbook, setInitialWorkbook] = useState<'pending' | 'opening' | 'settled'>(
    handoff.history ? 'settled' : 'pending',
  )
  if (initialWorkbook === 'opening' && !workbookResolving) setInitialWorkbook('settled')
  const workbookLaunches = useMemo(
    () => availableBug1274WorkbookLaunches(datasetStorage.datasets),
    [datasetStorage.datasets],
  )
  const initialWorkbookLaunch =
    initialWorkbook === 'pending' &&
    canGenerateReport &&
    datasetHidden &&
    !activeWorkbook &&
    datasetStorage.loaded &&
    !datasetStorage.error
      ? workbookLaunches.find((item) => item.fileName === handoff.workbook) ?? workbookLaunches[0] ?? null
      : null
  const [deskTemplatesOpened, setDeskTemplatesOpened] = useState(false)
  const [templateIntent, setTemplateIntent] = useState({ create: false, revision: 0 })

  function openDeskTemplates(create: boolean) {
    setTemplateNotice(null)
    templateStorage.clearNotice()
    setTemplateIntent((current) => ({ create, revision: current.revision + 1 }))
    setDeskTemplatesOpened(true)
  }

  const [shownReport, setShownReport] = useState<string | null>(null)
  const jobProgressStore = useJobProgressStore()
  const setJobProgress = jobProgressStore.set
  const jobAbort = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      jobAbort.current?.abort(REPORT_JOB_DETACHED)
      historyAbort.current?.abort()
    },
    [],
  )
  const workbookLaunchToken = useRef(0)
  const groupingOptions = useMemo(
    () =>
      datasetGroupings(dataset, { dataSource, profitReadMode, dayOrganizationBasis, reportProfile }).filter(
        (field) => field.type !== ABC_CLASS_GROUPING || abcClassification != null,
      ),
    [abcClassification, dataset, dataSource, profitReadMode, dayOrganizationBasis, reportProfile],
  )
  const workbook = useWorkbookPresentation({ dataSource, groupingOptions, setRowGroups, setGroupedCashPeriod })
  const groupingSelectData = useMemo(
    () =>
      groupingOptions.map(
        (item) =>
          ({
            assignedTo: [
              ...(rowGroups.some((group) => group.type === item.type) ? ['rows' as const] : []),
              ...(colGroups.some((group) => group.type === item.type) ? ['columns' as const] : []),
            ],
            label: item.label,
            path:
              currentVparivanieAnalysisCapability(dataset)?.groupings.find((f) => f.type === item.type)?.path ??
              reportGroupingPath(item.type),
            value: String(item.type),
          }) satisfies GroupingOption,
      ),
    [colGroups, groupingOptions, rowGroups, dataset],
  )
  const settlementDataset = useMemo(
    () => settlementFormDataset(dataset, groupedSettlementPeriod, settlementReadMode),
    [dataset, groupedSettlementPeriod, settlementReadMode],
  )
  const cashDataset = useMemo(() => cashFormDataset(settlementDataset, groupedCashPeriod), [
    settlementDataset,
    groupedCashPeriod,
  ])
  const reportBody = useMemo<ReportRequestBody>(
    () =>
      upgradeCurrentVparivanieAnalysis(
        withCurrentVparivanieMovementScope({
          ...(dataSource === 46 ? { nativePriceComparison } : {}),
          ...(dataSource === 44 ? { customerGroups } : {}),
          ...(currentVparivanieAnalysisCapability(dataset) ? { currentVparivanieAnalysis: { version: 1 } } : {}),
          ...buildReportBuilderRequest({
            stockQuantityFilter,
            constructorPresentation,
            reportProfile,
            supplierWarehouse,
            presentationCurrency,
            numberPresentation,
            dataSource,
            returnsOnly,
            productClassification,
            productServiceFilter,
            sourceOrganizations,
            sourceBuyerSubtree,
            profitReadMode,
            dayOrganizationBasis,
            supplierBasis,
            settlementPeriod,
            groupedSettlementPeriod,
            settlementReadMode,
            sourceCounterpartyGroups,
            cashPeriod,
            groupedCashPeriod,
            cashReadMode,
            workbookPresentation: workbook.value,
            from,
            to,
            ordering,
            filterExpression,
            topGroups,
            threshold,
            abcClassification,
            rowGroups,
            colGroups,
            measurements,
            selections: withoutEmptyManufacturerRows(selections, filterExpression),
          }),
          ...(dataSource === 39 && (movementQuantities.Incoming || movementQuantities.Outgoing)
            ? { currentVparivanieMovements: movementQuantities }
            : {}),
          ...(dataSource === 39 && fullCurrentVparivanie ? { currentVparivanieFullScope: true } : {}),
        }),
        dataset,
      ),
    [
      dataset,
      nativePriceComparison,
      stockQuantityFilter,
      constructorPresentation,
      customerGroups,
      reportProfile,
      supplierWarehouse,
      presentationCurrency,
      numberPresentation,
      movementQuantities,
      fullCurrentVparivanie,
      abcClassification,
      settlementPeriod,
      groupedSettlementPeriod,
      settlementReadMode,
      sourceCounterpartyGroups,
      cashPeriod,
      groupedCashPeriod,
      cashReadMode,
      workbook.value,
      colGroups,
      productClassification,
      productServiceFilter,
      sourceOrganizations,
      sourceBuyerSubtree,
      profitReadMode,
      dayOrganizationBasis,
      supplierBasis,
      returnsOnly,
      dataSource,
      filterExpression,
      from,
      measurements,
      ordering,
      rowGroups,
      selections,
      to,
      topGroups,
      threshold,
    ],
  )
  const effectiveConfiguration = useMemo(() => effectiveReportConfiguration(dataset, reportBody), [dataset, reportBody])
  const effectiveFilterTypes = effectiveConfiguration?.filters
  const filterFieldOptions = useMemo(() => {
    const allowed = effectiveFilterTypes ? new Set(effectiveFilterTypes) : null
    return datasetFilters(salesConstructorDataset(cashDataset, reportProfile), reportBody).filter(
      (option) => !allowed || allowed.has(option.field.Type),
    )
  }, [cashDataset, effectiveFilterTypes, reportBody, reportProfile])
  const maxDate =
    reportMaximumDate(effectiveConfiguration, today) ??
    settlementMaximumDate(dataSource, groupedSettlementPeriod, today, cashReadMode) ??
    (supportsFullReportDateRange(dataSource) ? FULL_REPORT_MAX_DATE : `${today.slice(0, 4)}-12-31`)
  const [debouncedFrom] = useDebouncedValue(from, DATE_INPUT_DEBOUNCE_MS)
  const [debouncedTo] = useDebouncedValue(to, DATE_INPUT_DEBOUNCE_MS)
  const periodError = supportsFullReportDateRange(dataSource)
    ? !isFullRangeReportDate(from) || !isFullRangeReportDate(to) || from > to
      ? 'Оберіть коректний період у межах 1900–9998 років.'
      : null
    : periodSupported
      ? getPeriodError(from, to, maxDate, t)
      : null
  const hasLookupPeriod = supportsFullReportDateRange(dataSource)
    ? isFullRangeReportDate(debouncedFrom) && isFullRangeReportDate(debouncedTo) && debouncedFrom <= debouncedTo
    : !getPeriodError(debouncedFrom, debouncedTo, maxDate, t)
  const templateBody = useMemo(
    () => (retainedData ? retainStoredTemplateFields(retainedData, { ...reportBody, selections }) : { ...reportBody, selections }),
    [retainedData, reportBody, selections],
  )
  const draftSnapshot = useMemo<ReportWorkspaceSnapshot>(
    () => ({
      name: templateName,
      data: templateBody,
      measurements: selectedMeasurements,
      activeTemplate,
      previousPeriod,
    }),
    [activeTemplate, previousPeriod, selectedMeasurements, templateBody, templateName],
  )
  const settingsScope = `${dataSource}|${activeWorkbook ?? ''}|${settingsRevision}`
  const appliedSettings = useAppliedReportSettings(settingsScope, draftSnapshot, reportBody)
  const resultRequest = appliedSettings.appliedRequest ?? reportBody
  const runRequestKey = useMemo(
    () => JSON.stringify({ request: settingsScope, allowed: canGenerateReport }),
    [canGenerateReport, settingsScope],
  )
  const {
    result,
    preview,
    lastRun,
    error,
    isLoading,
    downloadModalOpened,
    update: updateRun,
    begin: beginRun,
    clear: clearRun,
  } = useReportRunState<ReportRunOutcome>(runRequestKey)
  const comparisonSettingsDisabled = isLoading || workbookResolving || !canGenerateReport

  function changeExportLayout(value: FinancialExportLayout) {
    if (isLoading || value === exportLayout) return
    setExportLayout(value)
    if (!result) return
    updateRun({
      result: null,
      downloadModalOpened: false,
      ...(lastRun ? { lastRun: { ...lastRun, hasDocument: false, previewNeedsExport: Boolean(preview?.ResultSession) } } : {}),
    })
  }

  const workspaceDraft = useReportWorkspaceDraft({
    ownerId,
    enabled: canGenerateReport,
    ready: datasetStorage.loaded && !datasetStorage.error && !initialWorkbookLaunch && initialWorkbook !== 'opening',
    snapshot: draftSnapshot,
  })
  const configurationError =
    (dataSource === 46 ? nativePriceComparisonError(nativePriceComparison) : null) ??
    (dataSource === 44 ? customerGroupsError(customerGroups) : null) ??
    (!BUG_1274_ACTIVE_DATA_SOURCES.has(dataSource) ? BUG_1274_DISABLED_MESSAGE : null) ??
    datasetStorage.error ??
    (!datasetStorage.loaded ? t('Завантаження наборів даних…') : datasetConfigurationError(templateBody, dataset, 'workspace')) ??
    null
  const checkedMeasurements = reportBody.sorted.Measurements.length
  const missingRowGrouping = rowGroups.length === 0
  const incompleteSelectionIndex = selections.findIndex(
    (selection) =>
      (isIncompleteSelection(selection) && !(filterExpression == null && isEmptyManufacturerRow(selection))) ||
      (selection.IsChecked !== false && !selection.SelectedField.Name),
  )
  const incompleteSelectionMessage =
    incompleteSelectionIndex < 0
      ? ''
      : !selections[incompleteSelectionIndex].SelectedField.Name
        ? t('Умова відбору {position}: оберіть поле або зніміть галочку', { position: incompleteSelectionIndex + 1 })
        : t('Умова відбору {position} ({field}): додайте значення або зніміть галочку', {
            field: getReportFieldLabel(selections[incompleteSelectionIndex].SelectedField.Name),
            position: incompleteSelectionIndex + 1,
          })
  const currentMatrixError = currentVparivanieConfigurationError(reportBody, dataset)
  const receiptWarehouseCardinalityError =
    dataSource === 3
      ? selections
          .filter(
            (selection) =>
              selection.IsChecked !== false && selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.warehouse,
          )
          .map(reportSelectionCardinalityError)
          .find(Boolean) ?? null
      : null
  const organizationConfigurationError = selectionConfigurationError(dataSource, selections, dataset)
  const returnStatusError = returnItemStatusesError(reportBody, dataset)
  const stockQuantityError = stockQuantityFilterError(templateBody, dataset)
  const templateConfigurationError =
    stockQuantityError ?? configurationError ?? organizationConfigurationError ?? returnStatusError
  const generationConfigurationError =
    stockQuantityError ??
    configurationError ??
    currentMatrixError ??
    receiptWarehouseCardinalityError ??
    organizationConfigurationError ??
    returnStatusError
  const nativePriceMissing =
    dataSource === 46 &&
    !!generationConfigurationError &&
    generationConfigurationError === nativePriceComparisonError(nativePriceComparison)
  const nativePriceUntouched =
    nativePriceMissing &&
    !nativePriceComparisonChanged &&
    !nativePriceComparison?.PricingId &&
    !nativePriceComparison?.PriceTypeId
  const reportIsReady =
    !generationConfigurationError &&
    !periodError &&
    !incompleteSelectionMessage &&
    checkedMeasurements > 0 &&
    !missingRowGrouping
  const canSubmit = canGenerateReport && reportIsReady
  const submitBlockedReason = !canGenerateReport
    ? t('Немає права формувати звіт залишків')
    : generationConfigurationError
      ? nativePriceUntouched
        ? ''
        : generationConfigurationError
      : periodError
        ? periodError
        : checkedMeasurements === 0
          ? t('Виберіть хоча б один показник')
          : missingRowGrouping
            ? t('Додайте хоча б одне групування рядків')
            : incompleteSelectionMessage
  const filesStale = appliedSettings.pending && Boolean(lastRun)
  const emptyRunNotice =
    lastRun && !lastRun.hasDocument && !preview
      ? !lastRun.periodSupported
        ? t('Сервер не повернув файл поточних залишків. Спробуйте послабити умови відбору.')
        : t('За період {from} – {to} сервер не повернув файл звіту. Спробуйте інший період або послабте умови відбору.', {
            from: formatDate(lastRun.from),
            to: formatDate(lastRun.to),
          })
      : null

  const runHistoryAction = useEffectEvent((action: ReportHistoryAction) => {
    void runReport(action === 'open', { fresh: true })
  })
  useEffect(() => {
    const action = historyAction.current
    if (!action || workbookResolving || isLoading) return
    if (!reportIsReady || !canGenerateReport) {
      const timer = setTimeout(() => {
        if (historyAction.current === action) historyAction.current = null
      }, 1500)
      return () => clearTimeout(timer)
    }
    historyAction.current = null
    runHistoryAction(action)
  }, [historyRevision, workbookResolving, isLoading, reportIsReady, canGenerateReport])

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await runReport(true)
  }

  const onReportDownload: DocumentExportClick = (event, format) => {
    const query = new URLSearchParams(event.currentTarget.search)
    const expires = query.get('exp')
    if (
      !expires ||
      !query.get('sig') ||
      !query.get('uid') ||
      !/^\d+$/.test(expires) ||
      Number(expires) * 1000 > Date.now()
    ) {
      return
    }

    event.preventDefault()
    void runReport(false, { downloadFormat: format })
  }

  async function runReport(
    showPreview: boolean,
    {
      fresh = false,
      downloadFormat,
    }: {
      fresh?: boolean
      downloadFormat?: DocumentExportFormat
    } = {},
  ) {
    const renewingFile = downloadFormat !== undefined
    const staleFiles = !showPreview && filesStale && !renewingFile
    if (staleFiles && !fresh) return
    const exportingApplied = !showPreview && !staleFiles && !!appliedSettings.appliedRequest && !!lastRun
    if (!canGenerateReport || (!exportingApplied && (!reportIsReady || renewingFile)) || isLoading || jobAbort.current) {
      return
    }

    const request = exportingApplied ? resultRequest : appliedSettings.apply()
    const selectedCurrency = requestPresentationCurrency(request) != null
    const existingPreview =
      !showPreview && !staleFiles && (exportingApplied || (!selectedCurrency && !preview?.Request?.presentationCurrency))
        ? preview
        : null
    const updateAttempt = beginRun()

    try {
      const layout =
        supportsFinancialExportLayout(dataset) && request.sorted.Col.length > 0
          ? financialExportLayoutQuery(exportLayout)
          : undefined
      const retainedPreviewRequired = selectedCurrency || layout !== undefined
      const controller = new AbortController()
      jobAbort.current = controller
      const calculatePreview = async (forceFresh: boolean) => {
        const calculated = await previewStockReport(request, dataset, {
          onProgress: setJobProgress,
          signal: controller.signal,
          ...(showPreview ? {} : { excelIntent: true }),
          ...(forceFresh ? { fresh: true } : {}),
        })
        setJobProgress(null)
        if (retainedPreviewRequired && !calculated.preview.ResultSession) {
          throw new Error(
            selectedCurrency
              ? 'Сервер не підтвердив збережений результат для вибраної валюти. Файл не сформовано.'
              : 'Сервер не підтвердив збережений результат для вибраного вигляду файла. Файл не сформовано.',
          )
        }
        return calculated
      }
      const exportPreview = (session: NonNullable<NativeReportPreview['ResultSession']>) =>
        layout ? exportStockReportPreview(session, layout) : exportStockReportPreview(session)

      const needsPreview =
        showPreview || (!existingPreview?.ResultSession && (retainedPreviewRequired || (renewingFile && existingPreview)))
      let previewResult = needsPreview ? await calculatePreview(fresh || renewingFile) : null
      const session = previewResult?.preview.ResultSession ?? existingPreview?.ResultSession
      let nextResult = previewResult?.result
      if (!showPreview && session) {
        try {
          nextResult = await exportPreview(session)
        } catch (exportError) {
          if (previewResult || !(exportError instanceof ReportResultUnavailableError)) throw exportError
          previewResult = await calculatePreview(true)
          const renewedSession = previewResult.preview.ResultSession
          if (!renewedSession) throw exportError
          nextResult = await exportPreview(renewedSession)
        }
      }
      nextResult ??= await createStockReport(request, dataset)
      controller.signal.throwIfAborted()
      const outcome: ReportRunOutcome = exportingApplied
        ? {
            ...lastRun!,
            hasDocument: Boolean(nextResult.document.DocumentURL || nextResult.document.PdfDocumentURL),
            previewNeedsExport: false,
          }
        : {
            periodSupported,
            colGroupings: colGroups.map((group) => group.label || getReportFieldLabel(group.key)),
            from,
            hasDocument: Boolean(nextResult.document.DocumentURL || nextResult.document.PdfDocumentURL),
            previewNeedsExport: Boolean(showPreview && previewResult?.preview.ResultSession),
            measures:
              selectedCurrency && previewResult?.preview.Request?.Measures
                ? previewResult.preview.Request.Measures
                : reportBody.sorted.Measurements.map(
                    (measurement) => measurement.Label || getReportFieldLabel(measurement.Name),
                  ),
            name: templateName.trim(),
            fileName: reportFileBaseName(activeWorkbook ?? dataset?.Name ?? '', from, to, periodSupported),
            title:
              activeWorkbook && bug1274WorkbookGuide(activeWorkbook)
                ? t(bug1274WorkbookGuide(activeWorkbook)!.title)
                : dataset?.Name ?? '',
            rowGroupings: rowGroups.map((group) => group.label || getReportFieldLabel(group.key)),
            to,
          }

      const downloadUrl =
        downloadFormat === 'excel' ? nextResult.document.DocumentURL : nextResult.document.PdfDocumentURL
      if (downloadFormat && !downloadUrl) {
        throw new Error(
          t('Сервер не повернув файл {format} для цього звіту.', {
            format: downloadFormat === 'excel' ? 'Excel' : 'PDF',
          }),
        )
      }
      const downloadHref = downloadFormat && downloadUrl ? new URL(getDocumentHref(downloadUrl), window.location.href) : null
      const directDownload = downloadHref?.origin === window.location.origin
      updateAttempt({
        result: nextResult,
        preview: previewResult?.preview ?? existingPreview ?? null,
        lastRun: outcome,
        downloadModalOpened: !showPreview && outcome.hasDocument && !directDownload,
      })
      if (previewResult) setShownReport(`${activeWorkbook ?? ''}|${dataSource}`)
      if (directDownload && downloadFormat && downloadUrl) {
        const link = document.createElement('a')
        link.href = downloadHref.href
        link.download = deskDownloadName(outcome.fileName, downloadUrl, downloadFormat) ?? ''
        document.body.append(link)
        link.click()
        link.remove()
      }
    } catch (submitError) {
      const keepPrevious = existingPreview?.ResultSession || renewingFile
      updateAttempt({
        result: keepPrevious ? result : null,
        ...(keepPrevious ? { preview: existingPreview, lastRun } : {}),
        error: describeReportError(submitError, t),
      })
    } finally {
      jobAbort.current = null
      setJobProgress(null)
      updateAttempt({ isLoading: false })
    }
  }

  function changeSettlementMode() {
    const patch = settlementModePatch('buyers', groupingOptions)
    setGroupedSettlementPeriod(patch.grouped)
    setSettlementReadMode(isSettlementReadModeCapability(dataset?.settlementReadMode) ? 0 : undefined)
    setSourceCounterpartyGroups(undefined)
    setSettlementPeriod(undefined)
    setSourceBuyerSubtree(patch.buyer)
    setRowGroups(patch.rows)
    filterLogic.load([])
  }

  function resetReport() {
    setNativePriceComparisonChanged(false)
    setSettingsRevision((value) => value + 1)
    const workbookLaunch = activeWorkbook ? workbookLaunches.find((item) => item.fileName === activeWorkbook) : undefined
    if (workbookLaunch && openWorkbook(workbookLaunch)) return
    setActiveWorkbook(null)
    setFullCurrentVparivanie(false)
    setMovementQuantities(EMPTY_MOVEMENT_SELECTION)
    setCatalogueNotice(null)
    workspaceDraft.rememberBeforeReplace()
    setRestoredData(null)
    setDraftRestoreError(null)
    setActiveTemplate(null)
    const resetDay = opensOnPreviousDay(dataSource) ? previousKyivDay(today) : today
    const snapshotDefaults =
      dataset && shouldLoadDatasetDefaults(dataSource, periodSupported)
        ? defaultDatasetRequest(dataset, resetDay, resetDay)
        : null
    setProductClassification(undefined)
    setProductServiceFilter(undefined)
    setSourceOrganizations(undefined)
    setSourceBuyerSubtree(snapshotDefaults?.sourceBuyerSubtree)
    setProfitReadMode(snapshotDefaults?.profitReadMode)
    setDayOrganizationBasis(snapshotDefaults?.dayOrganizationBasis)
    setSupplierWarehouse(snapshotDefaults?.supplierWarehouse)
    setPresentationCurrency(snapshotDefaults ? requestPresentationCurrency(snapshotDefaults) : undefined)
    setStockQuantityFilter(snapshotDefaults ? structuredClone(requestStockQuantityFilter(snapshotDefaults)) : undefined)
    setConstructorPresentation(snapshotDefaults?.constructorPresentation)
    setReportProfile(snapshotDefaults?.reportProfile)
    setNumberPresentation(snapshotDefaults?.numberPresentation)
    setSupplierBasis(snapshotDefaults?.supplierBasis)
    setSettlementPeriod(undefined)
    setGroupedSettlementPeriod(snapshotDefaults?.groupedSettlementPeriod)
    setSettlementReadMode(snapshotDefaults?.settlementReadMode)
    setSourceCounterpartyGroups(undefined)
    setCashPeriod(undefined)
    setGroupedCashPeriod(snapshotDefaults?.groupedCashPeriod)
    setCashReadMode(snapshotDefaults?.cashReadMode)
    workbook.reset(snapshotDefaults)
    setFrom(periodSupported ? resetDay : '')
    setTo(periodSupported ? resetDay : '')
    setMeasurements(
      snapshotDefaults ? datasetMeasurements(dataset, snapshotDefaults.sorted.Measurements) : createDefaultMeasurementGroups(),
    )
    setRowGroups(snapshotDefaults?.sorted.Row ?? [])
    setColGroups(dataSource === 40 || dataSource === 41 ? snapshotDefaults?.sorted.Col ?? [] : [])
    filterLogic.load([])
    setTopGroups(undefined)
    setThreshold(undefined)
    abc.load(undefined)
    groupingOrdering.loadOrdering(undefined)
    clearRun()
    setTemplateNotice(null)
  }

  async function saveTemplate(): Promise<TemplateMutationResult> {
    setTemplateNotice(null)
    if (templateConfigurationError) return { ok: false }
    const saved = await templateStorage.save(templateName, templateBody)
    if (saved.ok && saved.template) setActiveTemplate(structuredClone(saved.template))
    return saved
  }

  function loadTemplates() {
    setTemplateNotice(null)
    templateStorage.reload()
  }

  async function updateTemplate(): Promise<TemplateMutationResult> {
    setTemplateNotice(null)
    if (templateConfigurationError || !activeTemplate) return { ok: false }
    const saved = await templateStorage.update(activeTemplate, templateBody)
    if (saved.ok && saved.template) setActiveTemplate(structuredClone(saved.template))
    return saved
  }

  function renamedTemplate(saved: ReportTemplate, source: ReportTemplate) {
    if (!activeTemplate || activeTemplate.Id !== saved.Id || activeTemplate.Revision !== source.Revision) return
    if (templateName === activeTemplate.Name) setTemplateName(saved.Name)
    setActiveTemplate(structuredClone(saved))
  }

  function deletedTemplate(id: string) {
    if (activeTemplate?.Id === id) setActiveTemplate(null)
  }

  function applyTemplate(template: ReportTemplate): boolean {
    const nextDataset = datasetStorage.datasets.find((item) => item.DataSource === (template.Data.dataSource ?? 0))
    template = {
      ...template,
      Data: upgradeCurrentVparivanieAnalysis(withUnifiedSource(template.Data, nextDataset), nextDataset),
    }
    const reviewed = productClassificationReviewError(template.Data, nextDataset)
      ? withoutProductClassification(template.Data)
      : template.Data
    const incompatible =
      (!BUG_1274_ACTIVE_DATA_SOURCES.has(template.Data.dataSource ?? 0) ? BUG_1274_DISABLED_MESSAGE : null) ??
      datasetConfigurationError(editableProductColumnsTemplate(reviewed, nextDataset), nextDataset, 'workspace')
    if (incompatible || !nextDataset) {
      setTemplateNotice(incompatible)
      return false
    }
    const data = withCurrentVparivanieMovementScope(withDefaultReadModes(template.Data, nextDataset))
    if (lacksCurrentReadMode(data, nextDataset)) {
      setTemplateNotice(TEMPLATE_WITHOUT_READ_MODE_ERROR)
      return false
    }
    applyConfiguration({ ...template, Data: data }, nextDataset)
    setActiveWorkbook(
      readReportProfile(requestReportProfile(data))
        ? salesConstructorWorkbook(readReportProfile(requestReportProfile(data))!)
        : null,
    )
    setActiveTemplate(structuredClone(template))
    return true
  }

  async function applyHistory(
    source: ReportRequestBody,
    action: ReportHistoryAction,
    regional: boolean,
    workbookFile: string | null = null,
    token = ++workbookLaunchToken.current,
    signal?: AbortSignal,
  ) {
    const nextDataset = datasetStorage.datasets.find((item) => item.DataSource === (source.dataSource ?? 0))
    if (!nextDataset || !BUG_1274_ACTIVE_DATA_SOURCES.has(nextDataset.DataSource)) {
      if (!signal?.aborted && token === workbookLaunchToken.current) {
        setWorkbookResolving(false)
        setCatalogueNotice({ text: t('Цей звіт більше не можна відкрити.'), failed: true })
      }
      return
    }
    const unified = upgradeCurrentVparivanieAnalysis(withUnifiedSource(source, nextDataset), nextDataset)
    const structural = sanitizeHistorySettings(unified, nextDataset)
    const lookupMode =
      (nextDataset.DataSource === 35 || nextDataset.DataSource === 38) &&
      nextDataset.profitReadModeLookup === true &&
      (requestProfitReadMode(structural.data) === 0 || requestProfitReadMode(structural.data) === 1)
        ? (requestProfitReadMode(structural.data) as 0 | 1)
        : undefined
    const fieldLabels = datasetFilters(nextDataset, structural.data)
    const analysisLookup = nextDataset.DataSource === 39 && !!currentVparivanieAnalysisCapability(nextDataset)
    const checked = await verifyHistoryValues(
      structural.data,
      (field, text) =>
        analysisLookup
          ? searchAnalysisValues(field, text, structural.data.from, structural.data.to, undefined, signal).then((items) =>
              items.map((item) => item.data),
            )
          : loadSelectionLookupOptions(
              nextDataset.DataSource,
              field,
              text,
              structural.data.from,
              structural.data.to,
              undefined,
              undefined,
              reportLookupSourceWorld(nextDataset.DataSource, requestGroupedSettlementPeriod(structural.data)),
              lookupMode,
            ),
      LOOKUP_SEARCH_LIMIT,
      (selection) =>
        fieldLabels.find((option) => option.field.Type === selection.SelectedField.Type)?.label ??
        selection.SelectedField.Name,
    )
    if (signal?.aborted || token !== workbookLaunchToken.current) return
    const sanitized = { data: checked.data, dropped: [...structural.dropped, ...checked.dropped] }
    const reviewed = productClassificationReviewError(sanitized.data, nextDataset)
      ? withoutProductClassification(sanitized.data)
      : sanitized.data
    const data = withCurrentVparivanieMovementScope(withDefaultReadModes(reviewed, nextDataset))
    const incompatible =
      datasetConfigurationError(editableProductColumnsTemplate(data, nextDataset), nextDataset, 'workspace') ??
      (lacksCurrentReadMode(data, nextDataset) ? TEMPLATE_WITHOUT_READ_MODE_ERROR : null)
    if (incompatible) {
      setWorkbookResolving(false)
      setCatalogueNotice({ text: t(incompatible), failed: true })
      return
    }
    setPublishedTab(null)
    applyConfiguration({ Name: '', Data: data }, nextDataset)
    const profile = readReportProfile(requestReportProfile(data))
    setActiveWorkbook(
      profile
        ? salesConstructorWorkbook(profile)
        : workbookLaunches.some(
              (launch) => launch.fileName === workbookFile && launch.dataset.DataSource === nextDataset.DataSource,
            )
          ? workbookFile
          : null,
    )
    const line = droppedSettingsLine(sanitized.dropped)
    if (line) setCatalogueNotice({ text: '', failed: false, warning: line })
    if (regional) {
      setRegionalHistory((current) => ({ token: (current?.token ?? 0) + 1, excel: action === 'excel' }))
      return
    }
    historyAction.current = action
    setHistoryRevision((value) => value + 1)
  }

  function openHistoryMovement(
    settings: Extract<ReportHistorySettings, { kind: 'movement' }>,
    action: ReportHistoryAction,
  ) {
    setMovementHistory((current) => ({
      token: (current?.token ?? 0) + 1,
      action,
      request: settings.movement,
      products: settings.products,
      groups: settings.groups,
      manufacturers: settings.manufacturers,
      storedNames: settings.storedNames,
    }))
    openPublishedReport('movement')
  }

  const loadHistoryRun = useEffectEvent((run: ReportHistoryRun) => {
    historyAbort.current?.abort()
    const controller = new AbortController()
    historyAbort.current = controller
    const token = ++workbookLaunchToken.current
    setWorkbookResolving(true)
    getReportHistorySettings(run.id, controller.signal)
      .then((settings) => {
        if (controller.signal.aborted || token !== workbookLaunchToken.current) return
        return settings.kind === 'movement'
          ? openHistoryMovement(settings, run.action)
          : applyHistory(
              settings.data,
              run.action,
              settings.kind === 'regional',
              historyReportWorkbook(run.report),
              token,
              controller.signal,
            )
      })
      .catch((failure) => {
        if (controller.signal.aborted || token !== workbookLaunchToken.current) return
        setWorkbookResolving(false)
        setCatalogueNotice({
          text: failure instanceof Error ? failure.message : t('Цей звіт більше не можна відкрити.'),
          failed: true,
        })
      })
  })
  useEffect(() => {
    clearReportHandoff()
  }, [])
  useEffect(() => {
    const run = historyRun.current
    if (!run || !canGenerateReport || !datasetStorage.loaded || datasetStorage.error) return
    historyRun.current = null
    loadHistoryRun(run)
  }, [canGenerateReport, datasetStorage.loaded, datasetStorage.error])

  function applyConfiguration(template: ReportTemplate, nextDataset: ReportDataset) {
    setUseRegister(false)
    setSettingsRevision((value) => value + 1)
    workbookLaunchToken.current += 1
    setWorkbookResolving(false)
    setCatalogueNotice(null)
    workspaceDraft.rememberBeforeReplace()
    setRestoredData(null)
    setDraftRestoreError(null)
    setActiveTemplate(null)
    const data = upgradeCurrentVparivanieAnalysis(withCurrentVparivanieMovementScope(template.Data), nextDataset)
    setFullCurrentVparivanie(currentVparivanieFullScope(data))
    setMovementQuantities(movementSelection(data) ?? EMPTY_MOVEMENT_SELECTION)
    setProductClassification(structuredClone(requestProductClassification(data)))
    setProductServiceFilter(structuredClone(requestProductServiceFilter(data)))
    setSourceOrganizations(structuredClone(requestSourceOrganizations(data)))
    setSourceBuyerSubtree(structuredClone(requestSourceBuyerSubtree(data)))
    setProfitReadMode(structuredClone(requestProfitReadMode(data)))
    setDayOrganizationBasis(structuredClone(requestDayOrganizationBasis(data)))
    setSupplierBasis(structuredClone(requestSupplierBasis(data)))
    setNativePriceComparisonChanged(false)
    setNativePriceComparison(data.nativePriceComparison ?? data.NativePriceComparison)
    setCustomerGroups(data.customerGroups ?? data.CustomerGroups)
    setReturnsOnly(data.returnsOnly ?? data.ReturnsOnly)
    setSettlementPeriod(structuredClone(data.settlementPeriod))
    setGroupedSettlementPeriod(structuredClone(requestGroupedSettlementPeriod(data)))
    setSettlementReadMode(structuredClone(requestSettlementReadMode(data)))
    setSourceCounterpartyGroups(structuredClone(requestSourceCounterpartyGroups(data)))
    setCashPeriod(structuredClone(data.cashPeriod))
    setGroupedCashPeriod(structuredClone(requestGroupedCashPeriod(data)))
    setCashReadMode(structuredClone(requestCashReadMode(data)))
    setSupplierWarehouse(structuredClone(data.supplierWarehouse ?? data.SupplierWarehouse))
    setPresentationCurrency(structuredClone(requestPresentationCurrency(data)))
    setStockQuantityFilter(structuredClone(requestStockQuantityFilter(data)))
    setConstructorPresentation(structuredClone(requestConstructorPresentation(data)))
    setReportProfile(structuredClone(requestReportProfile(data)))
    setNumberPresentation(structuredClone(requestNumberPresentation(data)))
    workbook.restore(data)
    groupingOrdering.loadOrdering(requestOrdering(data))
    const groupingByType = new Map(datasetGroupings(nextDataset, data).map((item) => [item.type, item]))
    if (periodSupported && !getPeriodError(from, to, maxDate, t)) setPreviousPeriod({ from, to })
    setDataSource(nextDataset.DataSource)
    setTemplateName(template.Name)
    setFrom(nextDataset.PeriodSupported === false ? '' : data.from || today)
    setTo(nextDataset.PeriodSupported === false ? '' : data.to || today)
    setRowGroups(
      retainStoredGroupingLabels(
        data,
        nextDataset.DataSource,
        'Row',
        data.sorted.Row.map((item) => groupingByType.get(item.type)!),
      ),
    )
    setColGroups(
      retainStoredGroupingLabels(
        data,
        nextDataset.DataSource,
        'Col',
        data.sorted.Col.map((item) => groupingByType.get(item.type)!),
      ),
    )
    filterLogic.load(data.selections, requestFilterExpression(data))
    setTopGroups(structuredClone(requestTopGroups(data)))
    setThreshold(structuredClone(requestThreshold(data)))
    abc.load(requestAbcClassification(data))
    setMeasurements(datasetMeasurements(nextDataset, data.sorted.Measurements))
    setTemplateNotice(null)
    clearRun()
  }

  function restoreWorkspace(snapshot: ReportWorkspaceSnapshot, cancelDraft = false): boolean {
    if (!canGenerateReport || !datasetStorage.loaded) return false
    const nextDataset = datasetStorage.datasets.find((item) => item.DataSource === (snapshot.data.dataSource ?? 0))
    const unified = withUnifiedSource(snapshot.data, nextDataset)
    snapshot = {
      ...snapshot,
      data: upgradeCurrentVparivanieAnalysis(withDefaultReadModes(unified, nextDataset), nextDataset),
    }
    const incompatible = reportWorkspaceDraftCompatibility(snapshot, nextDataset)
    if (incompatible || !nextDataset) {
      setDraftRestoreError(incompatible)
      return false
    }
    const data = withCurrentVparivanieMovementScope(structuredClone(snapshot.data))
    setFullCurrentVparivanie(currentVparivanieFullScope(data))
    setMovementQuantities(movementSelection(data) ?? EMPTY_MOVEMENT_SELECTION)
    setCatalogueNotice(null)
    if (!cancelDraft) {
      setActiveWorkbook(null)
      setSettingsRevision((value) => value + 1)
    }
    setRestoredData(data)
    setActiveTemplate(structuredClone(snapshot.activeTemplate))
    setTemplateName(snapshot.name)
    setPreviousPeriod(structuredClone(snapshot.previousPeriod))
    setDataSource(nextDataset.DataSource)
    setFrom(data.from)
    setTo(data.to)
    setRowGroups(data.sorted.Row)
    setColGroups(data.sorted.Col)
    setMeasurements(structuredClone(snapshot.measurements))
    filterLogic.load(data.selections, requestFilterExpression(data))
    groupingOrdering.loadOrdering(requestOrdering(data))
    setProductClassification(structuredClone(requestProductClassification(data)))
    setProductServiceFilter(structuredClone(requestProductServiceFilter(data)))
    setSourceOrganizations(structuredClone(requestSourceOrganizations(data)))
    setSourceBuyerSubtree(structuredClone(requestSourceBuyerSubtree(data)))
    setProfitReadMode(structuredClone(requestProfitReadMode(data)))
    setDayOrganizationBasis(structuredClone(requestDayOrganizationBasis(data)))
    setSupplierBasis(structuredClone(requestSupplierBasis(data)))
    setNativePriceComparisonChanged(false)
    setNativePriceComparison(data.nativePriceComparison ?? data.NativePriceComparison)
    setCustomerGroups(data.customerGroups ?? data.CustomerGroups)
    setReturnsOnly(data.returnsOnly ?? data.ReturnsOnly)
    setSettlementPeriod(structuredClone(data.settlementPeriod))
    setGroupedSettlementPeriod(structuredClone(requestGroupedSettlementPeriod(data)))
    setSettlementReadMode(structuredClone(requestSettlementReadMode(data)))
    setSourceCounterpartyGroups(structuredClone(requestSourceCounterpartyGroups(data)))
    setCashPeriod(structuredClone(data.cashPeriod))
    setGroupedCashPeriod(structuredClone(requestGroupedCashPeriod(data)))
    setCashReadMode(structuredClone(requestCashReadMode(data)))
    setSupplierWarehouse(structuredClone(data.supplierWarehouse ?? data.SupplierWarehouse))
    setPresentationCurrency(structuredClone(requestPresentationCurrency(data)))
    setStockQuantityFilter(structuredClone(requestStockQuantityFilter(data)))
    setConstructorPresentation(structuredClone(requestConstructorPresentation(data)))
    setReportProfile(structuredClone(requestReportProfile(data)))
    setNumberPresentation(structuredClone(requestNumberPresentation(data)))
    workbook.restore(data)
    setTopGroups(structuredClone(requestTopGroups(data)))
    setThreshold(structuredClone(requestThreshold(data)))
    abc.load(requestAbcClassification(data))
    setTemplateNotice(null)
    setDraftRestoreError(null)
    if (!cancelDraft) clearRun()
    return true
  }

  function changeDataset(nextDataset: ReportDataset, workbookItem?: WorkbookLaunch, resolved?: ResolvedWorkbookFilters) {
    if (!BUG_1274_ACTIVE_DATA_SOURCES.has(nextDataset.DataSource)) return
    const period = periodSupported ? { from, to } : previousPeriod
    const day = opensOnPreviousDay(nextDataset.DataSource) ? previousKyivDay(today) : null
    const opened =
      (workbookItem ? bug1274WorkbookPeriod(workbookItem.fileName, today) : null) ?? {
        from: day ?? period.from,
        to: day ?? period.to,
      }
    const request = bug1274WorkbookRequest(
      defaultDatasetRequest(nextDataset, opened.from, opened.to),
      workbookItem,
      resolved,
    )
    applyConfiguration(
      {
        Name: '',
        Data: workbookItem?.fileName === 'Впарювання.xls' ? vparivanieSelectionRequest(request, nextDataset) : request,
      },
      nextDataset,
    )
  }

  function openWorkbook(item: WorkbookLaunch): boolean {
    if (!canGenerateReport || isLoading || workbookResolving) return false
    const token = ++workbookLaunchToken.current
    const guide = bug1274WorkbookGuide(item.fileName)
    const title = guide ? t(guide.title) : undefined
    const notice = guide ? t(guide.summary) : `${item.fileName}: ${item.notice}`
    if (!resolvesWorkbookFilters(item.fileName)) {
      changeDataset(item.dataset, item)
      setActiveWorkbook(item.fileName)
      setCatalogueNotice({ text: notice, title, failed: false })
      return true
    }
    setWorkbookResolving(true)
    setActiveWorkbook(item.fileName)
    setCatalogueNotice({
      text: guide ? t('Застосовуються відбори книги…') : `${item.fileName}: ${t('застосовуються відбори книги…')}`,
      title,
      failed: false,
    })
    const profitLookup = item.dataset.DataSource === 38 && item.dataset.profitReadModeLookup === true ? 0 : undefined
    void resolveBug1274WorkbookFilters(item.fileName, item.dataset, (source, field, value) =>
      searchDatasetReportValues(
        source,
        field,
        { value, offset: 0, limit: LOOKUP_SEARCH_LIMIT },
        undefined,
        undefined,
        undefined,
        undefined,
        profitLookup,
      ),
    )
      .then((resolved) => {
        if (token !== workbookLaunchToken.current) return
        changeDataset(item.dataset, item, resolved)
        setActiveWorkbook(item.fileName)
        setCatalogueNotice({
          text: `${notice}${workbookFiltersNotice(resolved)}`,
          title,
          failed: false,
          warning: workbookFiltersNotice(resolved).trim() || undefined,
        })
      })
      .finally(() => {
        if (token === workbookLaunchToken.current) setWorkbookResolving(false)
      })
    return true
  }

  const initialWorkbookOpened = useRef(false)
  const openInitialWorkbook = useEffectEvent((item: WorkbookLaunch) => {
    setInitialWorkbook('opening')
    openWorkbook(item)
  })
  useEffect(() => {
    if (!initialWorkbookLaunch || initialWorkbookOpened.current) return
    initialWorkbookOpened.current = true
    openInitialWorkbook(initialWorkbookLaunch)
  }, [initialWorkbookLaunch])

  const analysisRules = useMemo(
    () => supportedAnalysisRules(templateBody, dataset, settlementDataset),
    [dataset, settlementDataset, templateBody],
  )
  const lookup = useMemo<{
    from: string
    to: string
    profitReadMode: 0 | 1 | undefined
    profitUnavailable: boolean
    sourceWorld: number | undefined
  }>(
    () => ({
      from: hasLookupPeriod ? debouncedFrom : '',
      to: hasLookupPeriod ? debouncedTo : '',
      profitReadMode:
        (dataSource === 35 || dataSource === 38) &&
        dataset?.profitReadModeLookup === true &&
        (profitReadMode === 0 || profitReadMode === 1)
          ? profitReadMode
          : undefined,
      profitUnavailable: dataSource === 38 && profitReadMode === 0 && dataset?.profitReadModeLookup !== true,
      sourceWorld: reportLookupSourceWorld(dataSource, groupedSettlementPeriod),
    }),
    [
      dataSource,
      dataset?.profitReadModeLookup,
      debouncedFrom,
      debouncedTo,
      groupedSettlementPeriod,
      hasLookupPeriod,
      profitReadMode,
    ],
  )

  const selectionOnly = activeWorkbook === 'Впарювання.xls' || (dataSource === 2 && returnsOnly === true)
  const activeProfile = readReportProfile(reportProfile)
  const deskTitle = activeProfile ? salesConstructorTitle(activeProfile) : workbookDeskTitle(activeWorkbook, dataSource)
  const openedLaunch = workbookLaunches.find((item) => item.fileName === activeWorkbook)
  const runTitle = activeProfile
    ? deskTitle
    : openedLaunch
      ? workbookMenuName(openedLaunch)
      : historyReportName(reportBody, dataSource, datasetStorage.datasets, workbookLaunches)
  const deskReportKey = `${activeWorkbook ?? ''}|${dataSource}`
  const deskSummary = useMemo(
    () =>
      workbookRequestSummary(reportBody, dataset, (selection) =>
        getSelectionFieldSummary(selection, filterFieldOptions, t),
      ),
    [dataset, filterFieldOptions, reportBody, t],
  )
  const resultSummary = useMemo(
    () =>
      resultRequest === reportBody
        ? deskSummary
        : workbookRequestSummary(resultRequest, dataset, (selection) =>
            getSelectionFieldSummary(selection, filterFieldOptions, t),
          ),
    [dataset, deskSummary, filterFieldOptions, reportBody, resultRequest, t],
  )
  const periodPresets = useMemo(() => reportPeriodPresets(dataSource, today), [dataSource, today])
  const supplierControls = dataSource === 38 && isSupplierSourceWorldCapability(dataset?.supplierSourceWorld)
  const constructorDesk = usesConstructorDesk(dataset, reportBody) && !selectionOnly
  const constructorCaptions = useMemo(
    () => constructorMeasureCaptions(dataset, reportBody, dataSource, t),
    [dataSource, dataset, reportBody, t],
  )
  const axesPolicy = useMemo(() => reportAxesPolicy(dataset, reportBody), [dataset, reportBody])
  const navigationDisabled = isLoading || workbookResolving || !canGenerateReport || publishedBusy
  const registerAvailable =
    activeWorkbook === CUSTOMER_RETURN_WORKBOOK ||
    activeWorkbook === 'ВП.xls' ||
    Boolean(profileForWorkbook(activeWorkbook))
  const workbookRegister = registerAvailable && useRegister
  const openNavigationWorkbook = (item: WorkbookLaunch) => {
    setPublishedTab(null)
    if (item.fileName !== activeWorkbook) openWorkbook(item)
  }
  const openPublishedReport = (tab: PublishedReportTab) => {
    workbookLaunchToken.current += 1
    historyAbort.current?.abort()
    setWorkbookResolving(false)
    setPublishedTab(tab)
    setVisitedPublished((current) => (current.includes(tab) ? current : [...current, tab]))
  }
  const excelUrl = result?.document.DocumentURL || null
  const pdfUrl = result?.document.PdfDocumentURL || null

  return {
    abc,
    activeProfile,
    activeTemplate,
    activeWorkbook,
    analysisRules,
    appliedSettings,
    applyTemplate,
    axesPolicy,
    canGenerateReport,
    canSubmit,
    cashPeriod,
    cashReadMode,
    catalogueNotice,
    changeExportLayout,
    changeMovementQuantities,
    changeNativePriceComparison,
    changeSettlementMode,
    checkedMeasurements,
    colGroups,
    comparisonSettingsDisabled,
    constructorCaptions,
    constructorDesk,
    customerGroups,
    dataSource,
    dataset,
    datasetHidden,
    datasetStorage,
    dayOrganizationBasis,
    deletedTemplate,
    deskReportKey,
    deskSummary,
    deskTemplatesOpened,
    deskTitle,
    downloadModalOpened,
    draftRestoreError,
    effectiveConfiguration,
    emptyRunNotice,
    error,
    excelUrl,
    exportLayout,
    filesStale,
    filterFieldOptions,
    filterLogic,
    from,
    generationConfigurationError,
    groupedCashPeriod,
    groupedSettlementPeriod,
    groupingOptions,
    groupingOrdering,
    groupingSelectData,
    isLoading,
    jobAbort,
    jobProgressStore,
    lastRun,
    loadTemplates,
    lookup,
    maxDate,
    measurements,
    movementHistory,
    movementQuantities,
    nativePriceComparison,
    nativePriceMissing,
    nativePriceUntouched,
    navigationDisabled,
    numberPresentation,
    onReportDownload,
    openDeskTemplates,
    openNavigationWorkbook,
    openPublishedReport,
    openWorkbook,
    pdfUrl,
    periodError,
    periodPresets,
    periodSupported,
    preview,
    productClassification,
    productServiceFilter,
    profitReadMode,
    publishedBusy,
    publishedTab,
    regionalHistory,
    registerAvailable,
    renamedTemplate,
    reportBody,
    resetReport,
    restoreWorkspace,
    result,
    resultRequest,
    resultSummary,
    returnsOnly,
    rowGroups,
    runReport,
    runTitle,
    saveTemplate,
    selectionOnly,
    selections,
    setActiveTemplate,
    setCashPeriod,
    setCashReadMode,
    setCatalogueNotice,
    setConstructorPresentation,
    setCustomerGroups,
    setDayOrganizationBasis,
    setDeskTemplatesOpened,
    setDraftRestoreError,
    setFrom,
    setFullCurrentVparivanie,
    setGroupedSettlementPeriod,
    setMeasurements,
    setNumberPresentation,
    setPresentationCurrency,
    setProductClassification,
    setProductServiceFilter,
    setProfitReadMode,
    setPublishedBusy,
    setPublishedTab,
    setRowGroups,
    setSettlementReadMode,
    setSourceBuyerSubtree,
    setSourceCounterpartyGroups,
    setSourceOrganizations,
    setStockQuantityFilter,
    setSupplierBasis,
    setSupplierWarehouse,
    setTemplateName,
    setTemplateNotice,
    setThreshold,
    setTo,
    setTopGroups,
    setUseRegister,
    settlementDataset,
    settlementReadMode,
    shownReport,
    sourceBuyerSubtree,
    sourceCounterpartyGroups,
    sourceOrganizations,
    stockQuantityError,
    submitBlockedReason,
    submitReport,
    supplierBasis,
    supplierControls,
    supplierWarehouse,
    templateBody,
    templateConfigurationError,
    templateIntent,
    templateName,
    templateNotice,
    templateStorage,
    to,
    updateRun,
    updateTemplate,
    visitedPublished,
    workbook,
    workbookLaunches,
    workbookRegister,
    workbookResolving,
    workspaceDraft,
  }
}
