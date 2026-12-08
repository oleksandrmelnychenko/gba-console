import {
  Alert,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { PageSubmenuActions } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import '../../../shared/ui/selection-surface.css'
import { useAuth } from '../../auth/useAuth'
import { ConnectedReportJobProgressNotice } from '../components/ReportJobProgressNotice'
import { CUSTOMER_RETURN_WORKBOOK } from '../data/customerReturnReport'
import { defaultGroupedSettlementBuyer, defaultGroupedSettlementPeriod } from '../data/groupedSettlementPeriod'
import { hasFixedReportAxes, supportsFullReportDateRange } from '../data/nativeReportProfiles'
import { reportOrderingError } from '../data/reportOrdering'
import {
  REPORT_MIN_DATE,
  cloneReportSelection,
  createEmptySelection,
} from '../data/reportSelectionLookups'
import { FULL_REPORT_MIN_DATE } from '../data/reportDateRange'
import { returnsOnlyFilterExpressionSupported } from '../data/reportConfiguration'
import { getReportFieldLabel } from '../data/reportOptions'
import { canSelectReportFilterField } from '../data/reportFilterFields'
import { supplierWarehouseAfterRowEdit } from '../data/supplierBasis'
import { currentVparivanieFullScope } from '../data/currentVparivanie'
import { vparivanieSelectionDataset } from '../data/vparivanieWorkbookSelection'
import { deskPlural } from '../data/workbookDesk'
import { useReportsStocksWorkspaceModel } from '../hooks/useReportsStocksWorkspaceModel'
import type { ReportGroupingItem } from '../types'
import { describeReportRun } from '../utils/reportsStocksHelpers'
import { CashSettlementSettingsPanels } from './CashSettlementSettingsPanels'
import { ConstructorDesk } from './constructor-desk/ConstructorDesk'
import { ConstructorFilters } from './constructor-desk/ConstructorFilters'
import { ConstructorMeasures } from './constructor-desk/ConstructorMeasures'
import { ConstructorPresentationPanel } from './ConstructorPresentationPanel'
import { CurrentVparivanieMovementSettings } from './CurrentVparivanieMovementSettings'
import { CurrentVparivanieRegionalPanel } from './CurrentVparivanieRegionalPanel'
import { CustomerGroupsPanel } from './CustomerGroupsPanel'
import { PublishedReportWorkspace } from './lazyReportDialogs'
import {
  ConstructorGroupingWorkspace,
  ConstructorPresentationParameters,
  LegacyReportBuilder,
} from './LegacyReportBuilderWorkspace'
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
import { ReportTemplatesPanel } from './ReportTemplatesPanel'
import { ReportThresholdPanel } from './ReportThresholdPanel'
import { ReportTopGroupsPanel } from './ReportTopGroupsPanel'
import './report-constructor.css'
import './reports-pages.css'
import './stocks-workspace.css'
import { StockQuantityFilterPanel } from './StockQuantityFilterPanel'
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
const LazyReportPreviewPages = lazy(() =>
  import('./ReportPreviewPages').then((module) => ({ default: module.ReportPreviewPages })),
)

export function ReportsStocksPage() {
  const { user, session } = useAuth()
  const ownerId = user?.NetUid ?? session?.userNetUid ?? null
  return <ReportsStocksWorkspace key={ownerId ?? 'anonymous'} ownerId={ownerId} />
}

function ReportsStocksWorkspace({ ownerId }: { ownerId: string | null }) {
  const { t } = useI18n()
  const model = useReportsStocksWorkspaceModel(ownerId)
  const {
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
  } = model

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
      <LegacyReportBuilder part="grouping" {...builder} />
    </>
  )
  const regionalPanel =
    dataSource === 39 ? (
      <CurrentVparivanieRegionalPanel
        dataset={dataset ?? null}
        request={reportBody}
        enabled={canGenerateReport}
        disabled={comparisonSettingsDisabled}
        fullScope={currentVparivanieFullScope(reportBody)}
        onFullScopeChange={setFullCurrentVparivanie}
        historyRun={regionalHistory}
      />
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
            <ConstructorPresentationParameters
              dataset={dataset}
              request={reportBody}
              disabled={comparisonSettingsDisabled}
              onPresentationChange={setConstructorPresentation}
              onLayoutChange={groupingOrdering.changeLayout}
            />
            {constructorReportSettings ? (
              <div className="constructor-parameters__report">{constructorReportSettings}</div>
            ) : null}
          </>
        ),
        panels: (
          <ConstructorGroupingWorkspace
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
          <LegacyReportBuilder part="measures" {...builder} />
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
              <ConstructorDesk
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
              progressStore={jobProgressStore}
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
          <ReportTemplatesPanel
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
        ) : null}
      </ReportModal>
      {exportModal}
    </Stack>
  )
}
