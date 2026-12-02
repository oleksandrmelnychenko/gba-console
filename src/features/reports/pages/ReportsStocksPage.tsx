import {
  Alert,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert } from 'lucide-react'
import {
  lazy,
  Suspense,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from 'react'
import { ApiError } from '../../../shared/api/apiClient'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { formatKyivBusinessDate } from '../../../shared/date/dateTime'
import { useValueState } from '../../../shared/hooks/useValueState'
import type { TranslateFunction } from '../../../shared/i18n/types'
import { useI18n } from '../../../shared/i18n/useI18n'
import type {
  DocumentExportClick,
  DocumentExportFormat,
} from '../../../shared/ui/document-export-modal/DocumentExportModal'
import { PageSubmenuActions } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import '../../../shared/ui/selection-surface.css'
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
  type ReportJobProgress,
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
  defaultGroupedSettlementBuyer,
  defaultGroupedSettlementPeriod,
  groupedSettlementPeriod as parseGroupedSettlementPeriod,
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
import { hasFixedReportAxes, supportsFullReportDateRange } from '../data/nativeReportProfiles'
import { requestProfitReadMode } from '../data/profitReadMode'
import { ABC_CLASS_GROUPING, requestAbcClassification } from '../data/reportAbcClassification'
import { buildReportBuilderRequest } from '../data/reportBuilderRequest'
import {
  effectiveReportConfiguration,
  reportAxesPolicy,
  reportMaximumDate,
  returnsOnlyFilterExpressionSupported,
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
import { FULL_REPORT_MAX_DATE, FULL_REPORT_MIN_DATE, isFullRangeReportDate } from '../data/reportDateRange'
import { reportFileBaseName } from '../data/reportFileName'
import { canSelectReportFilterField } from '../data/reportFilterFields'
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
import { reportOrderingError, requestOrdering } from '../data/reportOrdering'
import { requestPresentationCurrency } from '../data/reportPresentationCurrency'
import {
  LOOKUP_SEARCH_LIMIT,
  REPORT_MIN_DATE,
  cloneReportSelection,
  createEmptySelection,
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
import { requestStockQuantityFilter, stockQuantityFilterError } from '../data/stockQuantityFilter'
import {
  requestSupplierBasis,
  supplierBasisFormDataset,
  supplierWarehouseAfterRowEdit,
} from '../data/supplierBasis'
import { isSupplierSourceWorldCapability } from '../data/supplierBatchGrossProfit'
import { supportedAnalysisRules } from '../data/supportedAnalysisRules'
import { withUnifiedSource, withoutProductClassification } from '../data/unifiedReportSource'
import { vparivanieSelectionDataset, vparivanieSelectionRequest } from '../data/vparivanieWorkbookSelection'
import { deskDownloadName, deskPlural, workbookDeskTitle, workbookRequestSummary } from '../data/workbookDesk'
import { editableProductColumnsTemplate } from '../data/workbookPresentation'
import { useAppliedReportSettings } from '../hooks/useAppliedReportSettings'
import { useReportAbcClassification } from '../hooks/useReportAbcClassification'
import { useReportDatasets } from '../hooks/useReportDatasets'
import { useReportFilterExpression } from '../hooks/useReportFilterExpression'
import { useReportGroupingOrdering } from '../hooks/useReportGroupingOrdering'
import { useReportRunState } from '../hooks/useReportRunState'
import { useReportWorkspaceDraft } from '../hooks/useReportWorkspaceDraft'
import { useServerReportTemplates, type TemplateMutationResult } from '../hooks/useServerReportTemplates'
import { useWorkbookPresentation } from '../hooks/useWorkbookPresentation'
import type {
  ReportDataset,
  ReportGroupingItem,
  ReportMeasurementGroup,
  ReportRequestBody,
  ReportSelection,
  ReportTemplate,
} from '../types'
import { formatDate } from '../utils'
import { CashSettlementSettingsPanels } from './CashSettlementSettingsPanels'
import { ConstructorFilters } from './constructor-desk/ConstructorFilters'
import { ConstructorMeasures } from './constructor-desk/ConstructorMeasures'
import { ConstructorPresentationPanel } from './ConstructorPresentationPanel'
import { CurrentVparivanieMovementSettings } from './CurrentVparivanieMovementSettings'
import { CustomerGroupsPanel } from './CustomerGroupsPanel'
import { PublishedReportWorkspace } from './lazyReportDialogs'
import { NativePriceComparisonPanel } from './NativePriceComparisonPanel'
import { DayProfitControls, SupplierProfitControls, type ProfitControlsPart } from './ProfitWorkbookControls'
import { ReportAbcClassificationPanel } from './ReportAbcClassificationPanel'
import { ReportDraftControl } from './ReportDraftControl'
import { ReportFilterExpressionPanel } from './ReportFilterExpressionPanel'
import { ReportModal } from './ReportModal'
import { ReportNumberPresentationPanel } from './ReportNumberPresentationPanel'
import { ReportOrderingPanel } from './ReportOrderingPanel'
import { ReportPresentationCurrencyPanel } from './ReportPresentationCurrencyPanel'
import {
  InlineReportSelection,
  ReportSelectionsCard,
  SelectionValuePicker,
} from './ReportSelectionsWorkspace'
import { ReportThresholdPanel } from './ReportThresholdPanel'
import { ReportTopGroupsPanel } from './ReportTopGroupsPanel'
import './report-constructor.css'
import './reports-pages.css'
import './stocks-workspace.css'
import { StockQuantityFilterPanel } from './StockQuantityFilterPanel'
import type { MovementHistoryRun } from './WarehouseStockMovementPanel'
import type { PublishedReportTab } from './workbook-desk/publishedReportTabs'
import { ReportsNavigation } from './workbook-desk/ReportsNavigation'
import { ReportsSubmenu } from './workbook-desk/ReportsSubmenu'
import { SalesRegisterDayPanel } from './workbook-desk/SalesRegisterDayPanel'
import { PENDING_SETTINGS_NOTICE_ID, WorkbookActionBar } from './workbook-desk/WorkbookActionBar'
import './workbook-desk/workbook-desk.css'
import { WorkbookHeader } from './workbook-desk/WorkbookHeader'
import { WorkbookResult } from './workbook-desk/WorkbookResult'
import { WorkbookPeriodField, WorkbookSettings, type WorkbookSettingsSection } from './workbook-desk/WorkbookSettings'
import { WorkbookSwitcher } from './workbook-desk/WorkbookSwitcher'

export { InlineReportSelection, ReportSelectionsCard, SelectionValuePicker }

const LazyDocumentExportModal = lazy(() =>
  import('../../../shared/ui/document-export-modal/DocumentExportModal').then((module) => ({
    default: module.DocumentExportModal,
  })),
)
const LazyConstructorDesk = lazy(() =>
  import('./constructor-desk/ConstructorDesk').then((module) => ({ default: module.ConstructorDesk })),
)
const LazyCurrentVparivanieRegionalPanel = lazy(() =>
  import('./CurrentVparivanieRegionalPanel').then((module) => ({ default: module.CurrentVparivanieRegionalPanel })),
)
const LazyConstructorGroupingWorkspace = lazy(() =>
  import('./LegacyReportBuilderWorkspace').then((module) => ({ default: module.ConstructorGroupingWorkspace })),
)
const LazyConstructorPresentationParameters = lazy(() =>
  import('./LegacyReportBuilderWorkspace').then((module) => ({
    default: module.ConstructorPresentationParameters,
  })),
)
const LazyLegacyReportBuilder = lazy(() =>
  import('./LegacyReportBuilderWorkspace').then((module) => ({ default: module.LegacyReportBuilder })),
)
const LazyReportPreviewPages = lazy(() =>
  import('./ReportPreviewPages').then((module) => ({ default: module.ReportPreviewPages })),
)
const LazyReportTemplatesPanel = lazy(() =>
  import('./ReportTemplatesPanel').then((module) => ({ default: module.ReportTemplatesPanel })),
)

const DATE_INPUT_DEBOUNCE_MS = 400

// What the finished run was asked for, kept because the response carries none of it back.
type ReportRunOutcome = {
  periodSupported: boolean
  colGroupings: string[]
  fileName: string
  from: string
  hasDocument: boolean
  previewNeedsExport: boolean
  measures: string[]
  name: string
  title: string
  rowGroupings: string[]
  to: string
}

function shouldLoadDatasetDefaults(dataSource: number, periodSupported: boolean): boolean {
  return !periodSupported || supportsFullReportDateRange(dataSource) || dataSource === 35
}

function reportLookupSourceWorld(dataSource: number, groupedSettlement: unknown): 1 | 2 | undefined {
  if (dataSource !== 41) return undefined
  const world = parseGroupedSettlementPeriod(groupedSettlement)?.SourceWorld
  return world === 'Fenix' ? 1 : world === 'Amg' ? 2 : undefined
}

export function ReportsStocksPage() {
  const { user, session } = useAuth()
  const ownerId = user?.NetUid ?? session?.userNetUid ?? null
  return <ReportsStocksWorkspace key={ownerId ?? 'anonymous'} ownerId={ownerId} />
}

function ReportsStocksWorkspace({ ownerId }: { ownerId: string | null }) {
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
  const pendingSettingsNotice = (action: string) => {
    if (!appliedSettings.pending) return null
    const blockedBy = canSubmit ? '' : submitBlockedReason || generationConfigurationError
    return (
      <Alert id={PENDING_SETTINGS_NOTICE_ID} color="yellow" role="status">
        {blockedBy
          ? t('Налаштування змінено. Звіт поки не можна сформувати: {reason}', { reason: blockedBy })
          : workbookResolving
            ? t('Налаштування змінено.')
            : t('Налаштування змінено. Натисніть «{action}», щоб оновити звіт.', { action: t(action) })}
        {filesStale ? ' ' + t('Excel і PDF будуть за новими налаштуваннями після оновлення звіту.') : null}
      </Alert>
    )
  }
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

  const cashSettlementPanels = (part?: 'source' | 'filters' | 'form') => (
    <CashSettlementSettingsPanels
      dataSource={dataSource}
      part={part}
      cash={{
        dataset,
        grouped: groupedCashPeriod,
        rows: rowGroups,
        available: groupingOptions,
        onRowsChange: workbook.changeCashRows,
        disabled: comparisonSettingsDisabled,
        readMode: cashReadMode,
        onReadModeChange: setCashReadMode,
      }}
      settlement={{
        dataset,
        grouped: groupedSettlementPeriod,
        groups: sourceCounterpartyGroups,
        rows: rowGroups,
        available: groupingOptions,
        disabled: comparisonSettingsDisabled,
        enabled: canGenerateReport,
        onModeChange: changeSettlementMode,
        onRowsChange: setRowGroups,
        onGroupsChange: setSourceCounterpartyGroups,
        readMode: settlementReadMode,
        onReadModeChange: (mode) => {
          setSettlementReadMode(mode)
          if (mode == null) return
          setGroupedSettlementPeriod(defaultGroupedSettlementPeriod())
          setSourceBuyerSubtree(defaultGroupedSettlementBuyer())
        },
      }}
      onGroupedCashChange={workbook.changeGroupedCash}
      onExactCashChange={setCashPeriod}
      onCashMeasurementsChange={setMeasurements}
      onClearCashFilters={() => filterLogic.load([])}
    />
  )
  const dayProfitControls = (part?: ProfitControlsPart) => (
    <DayProfitControls
      part={part}
      dataset={dataset}
      disabled={comparisonSettingsDisabled}
      profitReadMode={profitReadMode}
      dayOrganizationBasis={dayOrganizationBasis}
      productClassification={productClassification}
      productServiceFilter={productServiceFilter}
      sourceOrganizations={sourceOrganizations}
      sourceBuyerSubtree={sourceBuyerSubtree}
      setProfitReadMode={setProfitReadMode}
      setDayOrganizationBasis={setDayOrganizationBasis}
      setProductClassification={setProductClassification}
      setProductServiceFilter={setProductServiceFilter}
      setSourceOrganizations={setSourceOrganizations}
      setSourceBuyerSubtree={setSourceBuyerSubtree}
    />
  )
  const supplierProfitControls = (part?: ProfitControlsPart) => (
    <SupplierProfitControls
      part={part}
      dataset={dataset}
      disabled={comparisonSettingsDisabled}
      profitReadMode={profitReadMode}
      supplierBasis={supplierBasis}
      sourceBuyerSubtree={sourceBuyerSubtree}
      groupingOptions={groupingOptions}
      setProfitReadMode={setProfitReadMode}
      setSupplierBasis={(value) => {
        setSupplierBasis(value)
        if (value === 0 && supplierWarehouse !== undefined) setSupplierWarehouse(78)
      }}
      setSourceBuyerSubtree={setSourceBuyerSubtree}
      setRowGroups={setRowGroups}
    />
  )

  const analysisPanels = {
    abc: !analysisRules.abc ? null : (
      <ReportAbcClassificationPanel
        data={templateBody}
        dataset={dataset}
        disabled={comparisonSettingsDisabled}
        onChange={abc.change}
      />
    ),
    threshold: !analysisRules.threshold ? null : (
      <ReportThresholdPanel
        data={templateBody}
        dataset={dataset}
        disabled={comparisonSettingsDisabled}
        onChange={setThreshold}
      />
    ),
    topGroups: !analysisRules.topGroups ? null : (
      <ReportTopGroupsPanel
        data={templateBody}
        dataset={dataset}
        disabled={comparisonSettingsDisabled}
        onChange={setTopGroups}
      />
    ),
    filterExpression: !analysisRules.filterExpression ? null : (
      <ReportFilterExpressionPanel
        data={templateBody}
        dataset={settlementDataset}
        disabled={comparisonSettingsDisabled}
        notice={filterLogic.notice}
        onChange={filterLogic.change}
      />
    ),
    ordering: !analysisRules.ordering ? null : (
      <ReportOrderingPanel
        data={templateBody}
        dataset={dataset}
        disabled={comparisonSettingsDisabled}
        showError={!appliedSettings.pending || reportOrderingError(templateBody, dataset) !== submitBlockedReason}
        onChange={groupingOrdering.changeOrdering}
      />
    ),
  }
  const exportModal = downloadModalOpened ? (
    <Suspense fallback={null}>
      <LazyDocumentExportModal
        document={result?.document}
        notice={
          lastRun ? (
            <Text c="gray.9" size="xs">
              {describeReportRun(lastRun, t)}
            </Text>
          ) : null
        }
        opened={downloadModalOpened}
        fileBaseName={lastRun?.fileName}
        title={lastRun?.name || lastRun?.title || dataset?.Name || t('Звіт')}
        onClose={() => updateRun({ downloadModalOpened: false })}
        onDownload={onReportDownload}
      />
    </Suspense>
  ) : null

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
  const builder = {
    inlineSelections: true,
    selectionKeys: filterLogic.selectionKeys,
    dataset,
    request: reportBody,
    dataSource,
    colGroups,
    filterFieldOptions,
    groupingOptions,
    groupingSelectData,
    measurements,
    rowGroups,
    selections,
    lookupFrom: lookup.from,
    lookupTo: lookup.to,
    lookupProfitReadMode: lookup.profitReadMode,
    lookupProfitUnavailable: lookup.profitUnavailable,
    lookupSourceWorld: lookup.sourceWorld,
    onColGroupsChange: (value: ReportGroupingItem[] | ((current: ReportGroupingItem[]) => ReportGroupingItem[])) =>
      groupingOrdering.changeAxis('Col', value),
    onRowGroupsChange: (value: ReportGroupingItem[] | ((current: ReportGroupingItem[]) => ReportGroupingItem[])) => {
      const next = typeof value === 'function' ? value(rowGroups) : value
      if (dataSource === 38) setSupplierWarehouse(supplierWarehouseAfterRowEdit(supplierWarehouse, rowGroups, next))
      groupingOrdering.changeAxis('Row', next)
    },
    onMeasurementsChange: setMeasurements,
    onSelectionsChange: filterLogic.editSelection,
    onGroupingLayoutChange: groupingOrdering.changeLayout,
    exportLayout,
    onExportLayoutChange: changeExportLayout,
  }
  const supplierControls = dataSource === 38 && isSupplierSourceWorldCapability(dataset?.supplierSourceWorld)
  const sharedFilters = (
    <ConstructorFilters
      count={selections.length}
      rowKeys={filterLogic.selectionKeys}
      disabled={comparisonSettingsDisabled}
      onAdd={() => filterLogic.editSelection({ kind: 'append', selection: createEmptySelection() })}
      onDelete={(index) => filterLogic.editSelection({ kind: 'delete', index })}
      canCopy={(index) => canSelectReportFilterField(selections[index].SelectedField.Type)}
      onCopy={(index) => {
        if (selections[index]) {
          filterLogic.editSelection({
            kind: 'append',
            selection: cloneReportSelection(selections[index], dataSource),
          })
        }
      }}
      footer={
        <>
          <StockQuantityFilterPanel
            dataset={dataset}
            request={templateBody}
            disabled={comparisonSettingsDisabled}
            onChange={setStockQuantityFilter}
          />
          {returnsOnly !== true || returnsOnlyFilterExpressionSupported(dataset)
            ? analysisPanels.filterExpression
            : null}
        </>
      }
      renderRow={({ index, selected, onSelect }) => (
        <InlineReportSelection
          variant="row"
          selected={selected}
          onSelect={onSelect}
          dataset={activeWorkbook === 'Впарювання.xls' ? vparivanieSelectionDataset(dataset) : dataset}
          request={reportBody}
          selection={selections[index]}
          selections={selections}
          index={index}
          dataSource={dataSource}
          from={lookup.from}
          to={lookup.to}
          filterFieldOptions={filterFieldOptions}
          lookupProfitReadMode={lookup.profitReadMode}
          lookupProfitUnavailable={lookup.profitUnavailable}
          lookupSourceWorld={lookup.sourceWorld}
          onChange={filterLogic.editSelection}
        />
      )}
    />
  )
  const filtersContent = (
    <>
      {dataSource === 35 ? <div className="workbook-desk__group">{dayProfitControls('organizations')}</div> : null}
      {dataSource === 46 ? (
        <NativePriceComparisonPanel
          value={nativePriceComparison}
          onChange={changeNativePriceComparison}
          disabled={comparisonSettingsDisabled}
          missing={nativePriceMissing && (!nativePriceUntouched || appliedSettings.pending)}
        />
      ) : null}
      {dataSource === 44 ? (
        <CustomerGroupsPanel
          value={customerGroups}
          onChange={setCustomerGroups}
          disabled={comparisonSettingsDisabled}
        />
      ) : null}
      {dataSource === 35 ? <div className="workbook-desk__group">{dayProfitControls('filters')}</div> : null}
      {supplierControls ? <div className="workbook-desk__group">{supplierProfitControls('filters')}</div> : null}
      {dataSource === 41 ? cashSettlementPanels('filters') : null}
      {sharedFilters}
    </>
  )
  const groupingContent = (
    <>
      {dataSource === 40 || dataSource === 41 ? cashSettlementPanels('form') : null}
      <Suspense fallback={null}>
        <LazyLegacyReportBuilder part="grouping" {...builder} />
      </Suspense>
    </>
  )
  const regionalPanel =
    dataSource === 39 ? (
      <Suspense fallback={null}>
        <LazyCurrentVparivanieRegionalPanel
          dataset={dataset ?? null}
          request={reportBody}
          enabled={canGenerateReport}
          disabled={comparisonSettingsDisabled}
          fullScope={currentVparivanieFullScope(reportBody)}
          onFullScopeChange={setFullCurrentVparivanie}
          historyRun={regionalHistory}
        />
      </Suspense>
    ) : null
  const advancedContent = (
    <div className="workbook-advanced">
      {workbook.panel(dataset, reportBody, comparisonSettingsDisabled)}
      {dataSource === 35 ? <div className="workbook-desk__group">{dayProfitControls('source')}</div> : null}
      {supplierControls ? <div className="workbook-desk__group">{supplierProfitControls('source')}</div> : null}
      {dataSource === 40 || dataSource === 41 ? cashSettlementPanels('source') : null}
      {regionalPanel}
      {!hasFixedReportAxes(dataSource) ? (
        <>
          {analysisPanels.topGroups}
          {analysisPanels.threshold}
          {analysisPanels.abc}
          {analysisPanels.ordering}
        </>
      ) : null}
    </div>
  )
  const constructorDesk = usesConstructorDesk(dataset, reportBody) && !selectionOnly
  const constructorCaptions = useMemo(
    () => constructorMeasureCaptions(dataset, reportBody, dataSource, t),
    [dataSource, dataset, reportBody, t],
  )
  const constructorReportSettings =
    dataSource === 46 ? (
      <NativePriceComparisonPanel
        value={nativePriceComparison}
        onChange={changeNativePriceComparison}
        disabled={comparisonSettingsDisabled}
        missing={nativePriceMissing && (!nativePriceUntouched || appliedSettings.pending)}
      />
    ) : dataSource === 44 ? (
      <CustomerGroupsPanel
        value={customerGroups}
        onChange={setCustomerGroups}
        disabled={comparisonSettingsDisabled}
      />
    ) : null
  const constructorContent = constructorDesk
    ? {
        parameters: (
          <>
            <Suspense fallback={null}>
              <LazyConstructorPresentationParameters
                dataset={dataset}
                request={reportBody}
                disabled={comparisonSettingsDisabled}
                onPresentationChange={setConstructorPresentation}
                onLayoutChange={groupingOrdering.changeLayout}
              />
            </Suspense>
            {constructorReportSettings ? (
              <div className="constructor-parameters__report">{constructorReportSettings}</div>
            ) : null}
          </>
        ),
        panels: (
          <Suspense fallback={null}>
            <LazyConstructorGroupingWorkspace
              {...builder}
              disabled={comparisonSettingsDisabled}
              measures={
                <ConstructorMeasures
                  groups={measurements}
                  onChange={setMeasurements}
                  disabled={comparisonSettingsDisabled}
                  {...constructorCaptions}
                />
              }
            />
          </Suspense>
        ),
        filters: sharedFilters,
        extras: (
          <>
            <div className="constructor-extras__item">
              <ReportNumberPresentationPanel
                value={numberPresentation}
                dataset={dataset}
                disabled={comparisonSettingsDisabled}
                onChange={setNumberPresentation}
              />
            </div>
            <ReportPresentationCurrencyPanel
              dataset={dataset}
              request={reportBody}
              disabled={comparisonSettingsDisabled}
              onChange={setPresentationCurrency}
            />
            {workbook.panel(dataset, reportBody, comparisonSettingsDisabled)}
            {!hasFixedReportAxes(dataSource) ? (
              <>
                {analysisPanels.topGroups}
                {analysisPanels.threshold}
                {analysisPanels.abc}
                {analysisPanels.ordering}
              </>
            ) : null}
          </>
        ),
      }
    : null
  const filterChips = deskSummary.chips.filter((chip) => chip.kind === 'filter')
  const organizationSummary =
    deskSummary.organizations && deskSummary.organizations !== t('Усі')
      ? `${t('Організації')}: ${deskSummary.organizations}`
      : null
  const filterSummary = [organizationSummary, ...filterChips.map((chip) => chip.label)].filter(Boolean).join('; ')
  const groupingLabels = (groups: ReportGroupingItem[]) =>
    groups.map((group) => group.label || getReportFieldLabel(group.key)).join(' → ')
  const axesPolicy = useMemo(() => reportAxesPolicy(dataset, reportBody), [dataset, reportBody])
  const deskSections: WorkbookSettingsSection[] = [
    {
      id: 'filters',
      title: 'Фільтри',
      summary: filterSummary || t('Фільтрів немає'),
      compactSummary: String(filterChips.length + (organizationSummary ? 1 : 0)),
      content: filtersContent,
    },
    {
      id: 'measures',
      title: 'Показники',
      summary: checkedMeasurements
        ? `${checkedMeasurements} ${deskPlural(checkedMeasurements, ['показник', 'показники', 'показників'])}`
        : t('Не вибрано жодного'),
      compactSummary: String(checkedMeasurements),
      content: (
        <>
          {dataSource === 39 ? (
            <CurrentVparivanieMovementSettings
              dataset={dataset}
              value={movementQuantities}
              onChange={changeMovementQuantities}
              disabled={comparisonSettingsDisabled}
            />
          ) : null}
          <Suspense fallback={null}>
            <LazyLegacyReportBuilder part="measures" {...builder} />
          </Suspense>
          <ReportPresentationCurrencyPanel
            dataset={dataset}
            request={reportBody}
            disabled={comparisonSettingsDisabled}
            onChange={setPresentationCurrency}
          />
          <ConstructorPresentationPanel
            dataset={dataset}
            request={reportBody}
            disabled={comparisonSettingsDisabled}
            onChange={setConstructorPresentation}
          />
          <ReportNumberPresentationPanel
            value={numberPresentation}
            dataset={dataset}
            disabled={comparisonSettingsDisabled}
            onChange={setNumberPresentation}
          />
        </>
      ),
    },
    {
      id: 'grouping',
      title: 'Групування',
      summary: axesPolicy.fixed
        ? t('За формою')
        : rowGroups.length
          ? `${groupingLabels(rowGroups)}${colGroups.length ? ` · ${t('стовпці')}: ${groupingLabels(colGroups)}` : ''}`
          : t('Не вибрано'),
      compactSummary: axesPolicy.fixed
        ? t('За формою')
        : colGroups.length
          ? `${rowGroups.length} ${t('ряд.')} · ${colGroups.length} ${t('стовп.')}`
          : rowGroups.length
            ? `${rowGroups.length} ${deskPlural(rowGroups.length, ['рівень', 'рівні', 'рівнів'])}`
            : t('Немає'),
      content: groupingContent,
    },
  ]
  const submenuProps = {
    onTemplates: () => openDeskTemplates(false),
    templatesDisabled: !canGenerateReport || isLoading || !!publishedTab,
    templatesOpened: deskTemplatesOpened,
    onCatalogue: () => setPublishedTab(null),
    catalogueDisabled: isLoading || publishedBusy,
    published: !!publishedTab,
  }
  const quietActions = (
    <>
      {canGenerateReport && ownerId ? (
        <ReportDraftControl
          renderTrigger={(trigger) => (
            <ReportsSubmenu
              {...submenuProps}
              onDraft={trigger.onOpen}
              draftDisabled={trigger.disabled}
              draftOpened={trigger.opened}
            />
          )}
          pending={workspaceDraft.recovery === 'pending' || workspaceDraft.recovery === 'blocked'}
          canRestore={workspaceDraft.recovery === 'pending' && datasetStorage.loaded && !datasetStorage.error}
          canUndo={Boolean(workspaceDraft.previousSnapshot)}
          disabled={isLoading || !datasetStorage.loaded || !!publishedTab}
          savedAt={workspaceDraft.savedAt}
          error={draftRestoreError ?? workspaceDraft.message}
          onRestore={() => workspaceDraft.restore(restoreWorkspace)}
          onUndo={() => workspaceDraft.undo(restoreWorkspace)}
          onDiscard={() => {
            const discarded = workspaceDraft.discardRecovery()
            if (discarded) setDraftRestoreError(null)
            return discarded
          }}
        />
      ) : (
        <ReportsSubmenu {...submenuProps} />
      )}
    </>
  )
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

  return (
    <Stack className="reports-stocks-page workbook-desk" gap={8}>
      <PageSubmenuActions>
        <ReportsNavigation
          launches={workbookLaunches}
          active={publishedTab ? null : activeWorkbook}
          movement={publishedTab === 'movement'}
          disabled={navigationDisabled}
          onOpen={openNavigationWorkbook}
          onStocks={() => openPublishedReport('movement')}
          salesRegisterActive={publishedTab === 'sales-register'}
          onSalesRegister={() => openPublishedReport('sales-register')}
        />
      </PageSubmenuActions>
      {canGenerateReport && catalogueNotice?.failed ? (
        <Alert
          color="red"
          className="workbook-desk__notice"
          icon={<CircleAlert size={18} />}
          title={catalogueNotice.title ?? t('Не вдалося відкрити звіт')}
          withCloseButton
          closeButtonLabel={t('Закрити повідомлення')}
          onClose={() => setCatalogueNotice(null)}
        >
          {catalogueNotice.text}
        </Alert>
      ) : null}
      <WorkbookSwitcher
        compact
        launches={workbookLaunches}
        active={publishedTab ? null : activeWorkbook}
        disabled={navigationDisabled}
        published={publishedTab}
        onOpenPublished={openPublishedReport}
        extra={workbookRegister && !publishedTab ? undefined : quietActions}
        onOpen={openNavigationWorkbook}
      />
      {canGenerateReport && ownerId
        ? visitedPublished.map((tab) => (
            <div key={tab} style={{ display: publishedTab === tab ? undefined : 'none' }}>
              <Suspense
                fallback={
                  <Group role="status" gap="xs">
                    <Loader size="sm" />
                    <Text>{t('Завантаження звіту…')}</Text>
                  </Group>
                }
              >
                <PublishedReportWorkspace
                  tab={tab}
                  callerKey={ownerId}
                  onBusyChange={setPublishedBusy}
                  history={movementHistory}
                />
              </Suspense>
            </div>
          ))
        : null}
      <div style={{ display: publishedTab && canGenerateReport ? 'none' : undefined }}>
        {registerAvailable && canGenerateReport && !datasetHidden && datasetStorage.loaded && !datasetStorage.error && (
          <SegmentedControl
            mb="sm"
            aria-label={t('Джерело даних звіту')}
            disabled={navigationDisabled}
            value={workbookRegister ? 'register' : 'gba'}
            onChange={(value) => setUseRegister(value === 'register')}
            data={[
              { value: 'gba', label: t('Документи GBA') },
              { value: 'register', label: t('Регістр 1С') },
            ]}
          />
        )}
        {!canGenerateReport ? (
          <Alert color="yellow" icon={<CircleAlert size={18} />} title={t('Немає доступу до звітів')}>
            {t('Ваша роль не дозволяє формувати звіти. Зверніться до адміністратора.')}
          </Alert>
        ) : datasetStorage.error ? (
          <Alert color="red" icon={<CircleAlert size={18} />} title={t('Не вдалося завантажити список звітів')}>
            <Text size="sm">{datasetStorage.error}</Text>
            <Button variant="default" size="xs" mt="xs" onClick={datasetStorage.retry}>
              {t('Спробувати ще раз')}
            </Button>
          </Alert>
        ) : !datasetStorage.loaded || (datasetHidden && workbookResolving) ? (
          <Group justify="center" p="xl" role="status">
            <Loader size="sm" />
            <Text size="sm">{t('Завантаження звіту…')}</Text>
          </Group>
        ) : datasetHidden ? (
          <Alert color="gray" icon={<CircleAlert size={18} />} title={t('Звіти зараз недоступні')}>
            {t('Оберіть доступний звіт у вкладках або спробуйте оновити список.')}
            <Button variant="default" size="xs" mt="xs" onClick={datasetStorage.retry}>
              {t('Оновити')}
            </Button>
          </Alert>
        ) : workbookRegister ? (
          <SalesRegisterDayPanel
            key={activeWorkbook}
            workbook={{ from, to, returnsOnly: activeWorkbook === CUSTOMER_RETURN_WORKBOOK }}
          />
        ) : (
          <form className="reports-stocks-form workbook-desk__form" onSubmit={submitReport}>
            {isLoading ? (
              <ConnectedReportJobProgressNotice store={jobProgressStore} onCancel={() => jobAbort.current?.abort()} />
            ) : null}
            {constructorContent ? (
              <Suspense fallback={null}>
                <LazyConstructorDesk
                title={
                  activeProfile
                    ? deskTitle
                    : workbookLaunches.find((item) => item.fileName === activeWorkbook)?.label ??
                      dataset?.Name ??
                      deskTitle
                }
                templateName={activeTemplate?.Name ?? ''}
                resolving={workbookResolving}
                warning={catalogueNotice?.warning ?? null}
                disabled={comparisonSettingsDisabled}
                period={
                  periodSupported
                    ? {
                        from,
                        to,
                        error: periodError,
                        disabled: isLoading || workbookResolving,
                        minDate:
                          effectiveConfiguration?.period.minimumDate ??
                          (supportsFullReportDateRange(dataSource) ? FULL_REPORT_MIN_DATE : REPORT_MIN_DATE),
                        maxDate,
                        onChange: (range) => {
                          setFrom(range.from)
                          setTo(range.to)
                        },
                      }
                    : null
                }
                currentStateNotice={
                  <Text size="sm">{t('Поточний стан на час читання даних. Історичний період не застосовується.')}</Text>
                }
                parameters={constructorContent.parameters}
                panels={constructorContent.panels}
                filters={constructorContent.filters}
                extras={constructorContent.extras}
                notices={pendingSettingsNotice('Сформувати')}
                actions={{
                  canSubmit: canSubmit && !workbookResolving,
                  isLoading,
                  blockedReason: workbookResolving ? null : submitBlockedReason || null,
                  ran: Boolean(result),
                  previewNeedsExport: Boolean(lastRun?.previewNeedsExport),
                  filesStale,
                  excelUrl,
                  pdfUrl,
                  fileBaseName: lastRun?.fileName ?? null,
                  pending: appliedSettings.pending,
                  canExport: Boolean(lastRun) || (canSubmit && !workbookResolving),
                  resetDisabled: !canGenerateReport || isLoading,
                  onPreview: () => void runReport(true),
                  onGenerate: () => void runReport(false),
                  onDownload: onReportDownload,
                  onReset: resetReport,
                  onCancel: () => {
                    restoreWorkspace(appliedSettings.cancelSnapshot(activeTemplate), true)
                  },
                  onSaveTemplate: () => openDeskTemplates(true),
                  onLoadTemplate: () => openDeskTemplates(false),
                }}
              />
              </Suspense>
            ) : (
              <>
                <WorkbookHeader
                  title={deskTitle}
                  showTitle={!activeWorkbook}
                  templateName={activeTemplate?.Name ?? ''}
                  resolving={workbookResolving}
                  warning={catalogueNotice?.warning ?? null}
                />
                <WorkbookSettings
                  unified
                  sections={selectionOnly ? deskSections.filter((section) => section.id === 'filters') : deskSections}
                  advanced={selectionOnly ? null : advancedContent}
                  disabled={comparisonSettingsDisabled}
                  period={
                    periodSupported ? (
                      <WorkbookPeriodField
                        from={from}
                        to={to}
                        minDate={
                          effectiveConfiguration?.period.minimumDate ??
                          (supportsFullReportDateRange(dataSource) ? FULL_REPORT_MIN_DATE : REPORT_MIN_DATE)
                        }
                        maxDate={maxDate}
                        presets={periodPresets}
                        error={periodError}
                        disabled={isLoading || workbookResolving}
                        onFromChange={setFrom}
                        onToChange={setTo}
                      />
                    ) : (
                      <Text size="sm">
                        {t('Поточний стан на час читання даних. Історичний період не застосовується.')}
                      </Text>
                    )
                  }
                />
                {selectionOnly && regionalPanel ? <div className="workbook-desk__group">{regionalPanel}</div> : null}
                {pendingSettingsNotice('Застосувати й показати')}
                <WorkbookActionBar
                  canSubmit={canSubmit && !workbookResolving}
                  isLoading={isLoading}
                  blockedReason={workbookResolving ? null : submitBlockedReason || null}
                  ran={Boolean(result)}
                  previewNeedsExport={Boolean(lastRun?.previewNeedsExport)}
                  filesStale={filesStale}
                  excelUrl={excelUrl}
                  pdfUrl={pdfUrl}
                  fileBaseName={lastRun?.fileName ?? null}
                  resetDisabled={!canGenerateReport || isLoading}
                  onPreview={() => void runReport(true)}
                  onGenerate={() => void runReport(false)}
                  onDownload={onReportDownload}
                  onReset={resetReport}
                  pending={appliedSettings.pending}
                  canExport={Boolean(lastRun) || (canSubmit && !workbookResolving)}
                  onCancel={() => {
                    restoreWorkspace(appliedSettings.cancelSnapshot(activeTemplate), true)
                  }}
                  onSaveTemplate={() => openDeskTemplates(true)}
                  applyLabel="Застосувати й показати"
                />
              </>
            )}
            {lastRun ? (
              <Text size="sm" role="status">
                {t('Період показаного результату')}: {resultSummary.period}
              </Text>
            ) : null}
            <WorkbookResult
              dataSource={dataSource}
              title={runTitle}
              period={resultSummary.period}
              isLoading={isLoading}
              error={error}
              emptyRun={emptyRunNotice}
              generated={Boolean(lastRun?.hasDocument && !preview)}
              stale={!preview && !lastRun && !isLoading && !error && shownReport === deskReportKey}
              table={
                preview ? (
                  <Suspense fallback={null}>
                    <LazyReportPreviewPages
                      key={preview.ResultSession?.ResultId ?? preview.ResultSha256}
                      initial={preview}
                      request={resultRequest}
                      embedded
                    />
                  </Suspense>
                ) : null
              }
              excelUrl={excelUrl}
              pdfUrl={pdfUrl}
              fileBaseName={lastRun?.fileName ?? null}
              onDownload={onReportDownload}
            />
          </form>
        )}
      </div>
      <ReportModal
        centered
        classNames={{ body: 'reports-stocks-template-modal__body', title: 'reports-stocks-modal-title' }}
        opened={deskTemplatesOpened}
        closeOnClickOutside={!templateStorage.busy}
        closeOnEscape={!templateStorage.busy}
        closeButtonProps={{ disabled: templateStorage.busy }}
        size={820}
        title={t('Шаблони звіту')}
        onClose={() => setDeskTemplatesOpened(false)}
      >
        {deskTemplatesOpened ? (
          <Suspense fallback={null}>
            <LazyReportTemplatesPanel
              storage={templateStorage}
              datasets={datasetStorage.datasets}
              callerKey={ownerId}
              configurationReady={!templateConfigurationError && !workbookResolving}
              configurationName={deskTitle}
              key={`${ownerId}:${templateIntent.revision}`}
              initiallyCreating={templateIntent.create}
              notice={templateNotice ?? templateStorage.notice}
              templateName={templateName}
              activeTemplate={activeTemplate}
              disabled={!canGenerateReport || isLoading}
              onRenamed={renamedTemplate}
              onClearNotice={() => {
                setTemplateNotice(null)
                templateStorage.clearNotice()
              }}
              onApply={(template) => {
                if (applyTemplate(template)) setDeskTemplatesOpened(false)
              }}
              onDeleted={deletedTemplate}
              onNameChange={setTemplateName}
              onRefresh={loadTemplates}
              onSave={saveTemplate}
              onUpdate={updateTemplate}
            />
          </Suspense>
        ) : null}
      </ReportModal>
      {exportModal}
    </Stack>
  )
}

function getPeriodError(from: string, to: string, maxDate: string, t: TranslateFunction): string | null {
  if (!from || !to) {
    return t('Оберіть період')
  }

  if (!isSupportedReportDate(from, maxDate) || !isSupportedReportDate(to, maxDate)) {
    return t('Дата має бути в межах {min} – {max}', { max: formatDate(maxDate), min: formatDate(REPORT_MIN_DATE) })
  }

  if (from > to) {
    return t('Дата початку не може бути пізніше дати завершення')
  }

  return null
}

function isSupportedReportDate(value: string, maxDate: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= REPORT_MIN_DATE && value <= maxDate
}

function isEmptyManufacturerRow(selection: ReportSelection): boolean {
  return selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.productManufacturer && selection.Values.length === 0
}

function withoutEmptyManufacturerRows(selections: ReportSelection[], filterExpression: unknown): ReportSelection[] {
  return filterExpression == null && selections.some(isEmptyManufacturerRow)
    ? selections.filter((selection) => !isEmptyManufacturerRow(selection))
    : selections
}

function isIncompleteSelection(selection: ReportSelection): boolean {
  return selection.IsChecked && Boolean(selection.SelectedField.Name) && selection.Values.length === 0
}

function describeReportError(error: unknown, t: TranslateFunction): string {
  if (error instanceof ApiError) {
    if (error.status === 0) {
      return error.message
    }

    if (error.status === 401) {
      return t('Сесію завершено. Увійдіть повторно.')
    }

    if (error.status === 403) {
      return t('Недостатньо прав для формування звіту. Зверніться до адміністратора щодо доступу до конструктора звітів.')
    }

    if (error.status >= 500) {
      return t('Сервер звітів недоступний. Спробуйте ще раз пізніше.')
    }

    if (error.status === 409) {
      const payload = error.payload
      const authored =
        payload &&
        typeof payload === 'object' &&
        'Message' in payload &&
        typeof payload.Message === 'string' &&
        isAuthoredServerMessage(payload.Message)
      return authored
        ? error.message
        : t(
            'Сервер не підтвердив повноту даних для цього звіту. Звіт і файли не сформовано; після синхронізації потрібних даних повторіть запит.',
          )
    }

    if (isAuthoredServerMessage(error.message)) {
      return error.message
    }

    return t('Сервер не зміг сформувати звіт із такими параметрами. Спробуйте вужчий період або менше групувань.')
  }

  if (error instanceof Error && isAuthoredServerMessage(error.message)) return error.message
  return t('Не вдалося сформувати звіт')
}

type JobProgressStore = {
  get: () => ReportJobProgress | null
  set: (next: ReportJobProgress | null) => void
  subscribe: (listener: () => void) => () => void
}

function useJobProgressStore(): JobProgressStore {
  const [store] = useState<JobProgressStore>(() => {
    let current: ReportJobProgress | null = null
    const listeners = new Set<() => void>()
    return {
      get: () => current,
      set: (next) => {
        if (current === next) return
        if (
          current &&
          next &&
          current.state === next.state &&
          current.elapsedSeconds === next.elapsedSeconds &&
          current.queuePosition === next.queuePosition
        ) {
          return
        }
        current = next
        listeners.forEach((listener) => listener())
      },
      subscribe: (listener) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    }
  })
  return store
}

function ConnectedReportJobProgressNotice({ store, onCancel }: { store: JobProgressStore; onCancel: () => void }) {
  const progress = useSyncExternalStore(store.subscribe, store.get, store.get)
  if (!progress) return null
  return <ReportJobProgressNotice progress={progress} onCancel={onCancel} />
}

function ReportJobProgressNotice({ progress, onCancel }: { progress: ReportJobProgress; onCancel: () => void }) {
  const { t } = useI18n()
  const minutes = Math.floor(progress.elapsedSeconds / 60)
  const seconds = progress.elapsedSeconds % 60
  const elapsed = minutes > 0 ? t('{minutes} хв {seconds} с', { minutes, seconds }) : t('{seconds} с', { seconds })
  return (
    <Alert
      color="blue"
      role="status"
      className="workbook-desk__notice"
      icon={<Loader size={18} />}
      title={progress.state === 'queued' ? t('Звіт у черзі на формування') : t('Звіт формується у фоні')}
    >
      <Group justify="space-between" gap="sm" wrap="nowrap">
        <Text size="sm">
          {progress.state === 'queued' && progress.queuePosition > 0
            ? t('Позиція в черзі: {position}. Минуло {elapsed}.', { position: progress.queuePosition, elapsed })
            : t('Великий період рахується довше. Минуло {elapsed}; результат зʼявиться тут автоматично.', { elapsed })}
        </Text>
        <Button variant="default" size="xs" onClick={onCancel}>
          {t('Скасувати')}
        </Button>
      </Group>
    </Alert>
  )
}

function isAuthoredServerMessage(message: string): boolean {
  return /\p{Script=Cyrillic}/u.test(message || '')
}

function describeReportRun(run: ReportRunOutcome, t: TranslateFunction): string {
  const parts = [
    run.periodSupported ? `${formatDate(run.from)} – ${formatDate(run.to)}` : t('Поточний стан на час читання даних'),
  ]

  if (run.rowGroupings.length) {
    parts.push(`${t('Рядки')}: ${run.rowGroupings.join(', ')}`)
  }

  if (run.colGroupings.length) {
    parts.push(`${t('Колонки')}: ${run.colGroupings.join(', ')}`)
  }

  if (run.measures.length) {
    parts.push(`${t('Показники')}: ${run.measures.join(', ')}`)
  }

  return parts.join(' · ')
}
