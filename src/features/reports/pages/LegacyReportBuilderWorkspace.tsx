import { Alert, Button, Checkbox, Group, SegmentedControl, Text, Tooltip } from '@mantine/core'
import { CheckCheck, RotateCcw } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  PROPERTIES_AND_CATEGORIES_UNAVAILABLE,
  constructorGroupingCaption,
  constructorGroupingField,
  type ConstructorField,
} from '../data/constructorDesk'
import {
  defaultConstructorPresentation,
  readConstructorPresentation,
  requestConstructorPresentation,
  type ConstructorPresentation,
} from '../data/constructorPresentation'
import { currentVparivanieNotice } from '../data/currentVparivanie'
import {
  currentVparivanieAnalysisCapability,
  requestCurrentVparivanieAnalysis,
} from '../data/currentVparivanieAnalysis'
import { financialAxesConfigurationError } from '../data/financialAxes'
import {
  FINANCIAL_EXPORT_LAYOUT_OPTIONS,
  financialExportLayoutText,
  isFinancialExportLayout,
  supportsFinancialExportLayout,
  type FinancialExportLayout,
} from '../data/financialExportLayout'
import { settlementAxesDescription } from '../data/groupedSettlementPeriod'
import { ABC_CLASS_GROUPING } from '../data/reportAbcClassification'
import { reportAxesPolicy } from '../data/reportConfiguration'
import { reportGroupingPath } from '../data/reportConstructorTree'
import {
  DOCUMENT_DETAIL_GROUPING,
  DOCUMENT_DETAIL_LABEL,
  documentDetailsError,
  documentDetailsSupported,
  hasDocumentDetails,
} from '../data/reportDocumentDetails'
import {
  reorderReportGrouping,
  transferReportGrouping,
  type ReportGroupingAxis,
  type ReportGroupingLayout,
} from '../data/reportGroupingLayout'
import { flattenCheckedMeasurements, getReportFieldLabel } from '../data/reportOptions'
import {
  addGrouping,
  type FilterFieldOption,
  type GroupingOption,
} from '../data/reportSelectionLookups'
import {
  fixedAxesDescription,
  measureCaptionFunctions,
  setAllMeasurements,
} from '../data/reportWorkspaceCaptions'
import type { ReportSelectionEdit } from '../hooks/useReportFilterExpression'
import type {
  ReportDataset,
  ReportGroupingItem,
  ReportMeasurementGroup,
  ReportRequestBody,
  ReportSelection,
} from '../types'
import { ConstructorGroupingPanels } from './constructor-desk/ConstructorGrouping'
import { ReportDocumentDetailsPanel } from './ReportDocumentDetailsPanel'
import { ReportFieldPicker } from './ReportFieldPicker'
import { ReportGroupingPanel } from './ReportGroupingPanel'
import { ReportMeasureTree } from './ReportMeasureTree'
import { ReportSelectionsCard } from './ReportSelectionsWorkspace'
import { WorkbookSectionActions } from './workbook-desk/WorkbookSectionActions'

type StateSetter<T> = (value: T | ((current: T) => T)) => void

export type LegacyReportBuilderPart = 'measures' | 'grouping' | 'selections'

export type LegacyReportBuilderProps = {
  inlineSelections?: boolean
  selectionKeys?: string[]
  dataset?: ReportDataset
  request?: ReportRequestBody
  part?: LegacyReportBuilderPart
  selectionFilter?: (selection: ReportSelection) => boolean
  newSelection?: () => ReportSelection
  selectionTitle?: string
  addSelectionLabel?: string
  filterExpressionPanel?: ReactNode
  onGroupingLayoutChange: (layout: ReportGroupingLayout) => void
  dataSource: number
  colGroups: ReportGroupingItem[]
  filterFieldOptions: FilterFieldOption[]
  groupingOptions: ReportGroupingItem[]
  groupingSelectData: GroupingOption[]
  lookupFrom: string
  lookupTo: string
  lookupProfitReadMode?: 0 | 1
  lookupProfitUnavailable?: boolean
  lookupSourceWorld?: number
  measurements: ReportMeasurementGroup[]
  rowGroups: ReportGroupingItem[]
  selections: ReportSelection[]
  onColGroupsChange: StateSetter<ReportGroupingItem[]>
  onMeasurementsChange: StateSetter<ReportMeasurementGroup[]>
  onRowGroupsChange: StateSetter<ReportGroupingItem[]>
  onSelectionsChange: (edit: ReportSelectionEdit) => void
  exportLayout?: FinancialExportLayout
  onExportLayoutChange?: (layout: FinancialExportLayout) => void
}

export function LegacyReportBuilder({
  inlineSelections = false,
  selectionKeys,
  dataset,
  request,
  part,
  selectionFilter,
  newSelection,
  selectionTitle,
  addSelectionLabel,
  onGroupingLayoutChange,
  dataSource,
  colGroups,
  filterFieldOptions,
  groupingOptions,
  groupingSelectData,
  lookupFrom,
  lookupTo,
  lookupProfitReadMode,
  lookupProfitUnavailable,
  lookupSourceWorld,
  measurements,
  rowGroups,
  selections,
  onColGroupsChange,
  onMeasurementsChange,
  onRowGroupsChange,
  onSelectionsChange,
  exportLayout = 'auto',
  onExportLayoutChange,
}: LegacyReportBuilderProps) {
  const { t } = useI18n()
  const [groupingPickerTarget, setGroupingPickerTarget] = useState<'rows' | 'columns' | null>(null)
  const checkedMeasurements = useMemo(() => flattenCheckedMeasurements(measurements).length, [measurements])
  const groupingLayout = useMemo(() => ({ Row: rowGroups, Col: colGroups }), [colGroups, rowGroups])
  const policy = useMemo(
    () =>
      reportAxesPolicy(
        dataset,
        request ?? { dataSource, from: '', to: '', selections, sorted: { ...groupingLayout, Measurements: [] } },
      ),
    [dataSource, dataset, groupingLayout, request, selections],
  )
  const analysis =
    !!currentVparivanieAnalysisCapability(dataset) && !!request && !!requestCurrentVparivanieAnalysis(request)
  const fixedAxes = policy.fixed
  const rowsOnly = policy.rowsOnly
  const currentAxesError = request ? financialAxesConfigurationError(request, dataset) : null
  const allowedGroupingTypes = useMemo(() => new Set(groupingOptions.map((item) => item.type)), [groupingOptions])
  const lockedGroupingTypes = useMemo(
    () => new Set([DOCUMENT_DETAIL_GROUPING, ...(analysis ? [74] : [])]),
    [analysis],
  )
  const selectedGroupingTypes = useMemo(
    () => new Set([...rowGroups, ...colGroups].map((item) => item.type)),
    [colGroups, rowGroups],
  )

  const transferGrouping = (axis: ReportGroupingAxis, type: number) => {
    if (rowsOnly || fixedAxes || lockedGroupingTypes.has(type)) return
    const next = transferReportGrouping(groupingLayout, axis, type, allowedGroupingTypes)
    if (next === groupingLayout) return
    onGroupingLayoutChange(next)
  }

  const closeGroupingPicker = () => setGroupingPickerTarget(null)

  const addGroupingFromPicker = (value: string) => {
    const item = groupingOptions.find((option) => String(option.type) === value)
    if (
      fixedAxes ||
      !item ||
      item.type === DOCUMENT_DETAIL_GROUPING ||
      !groupingPickerTarget ||
      (rowsOnly && groupingPickerTarget === 'columns') ||
      selectedGroupingTypes.has(item.type) ||
      (groupingPickerTarget === 'columns' && item.type === ABC_CLASS_GROUPING)
    ) {
      return
    }

    if (groupingPickerTarget === 'rows') {
      onRowGroupsChange((current) => addGrouping(current, item))
    } else {
      onColGroupsChange((current) => addGrouping(current, item))
    }

    closeGroupingPicker()
  }

  const { measurementLabel, measurementUnit, groupCaption } = useMemo(
    () => measureCaptionFunctions(dataset, request, dataSource, t),
    [dataSource, dataset, request, t],
  )

  const selectionPanel = (
    <section className="reports-stocks-legacy__selections">
      <ReportSelectionsCard
        inline={inlineSelections}
        selectionKeys={selectionKeys}
        dataset={dataset}
        dataSource={dataSource}
        description={null}
        filterFieldOptions={filterFieldOptions}
        request={request}
        from={lookupFrom}
        lookupProfitReadMode={lookupProfitReadMode}
        lookupProfitUnavailable={lookupProfitUnavailable}
        lookupSourceWorld={lookupSourceWorld}
        selections={selections}
        title={selectionTitle ?? t('Умови відбору')}
        to={lookupTo}
        onChange={onSelectionsChange}
        filter={selectionFilter}
        newSelection={newSelection}
        addLabel={addSelectionLabel}
      />
    </section>
  )

  const measuresSection = (
    <section className="app-section-card reports-stocks-legacy-panel reports-stocks-legacy-measurements">
      <div className="reports-stocks-legacy-panel__header">
        <Group className="reports-stocks-legacy-panel__title" gap={8} wrap="nowrap">
          <Text className="app-section-title" component="h2" fw={600} size="sm">
            {t('Показники')}
          </Text>
          <TableChip value={checkedMeasurements} tone="neutral" />
        </Group>
        <WorkbookSectionActions>
          <Group gap={4} wrap="nowrap">
            <Button
              color={CREATE_ACTION_COLOR}
              size="compact-xs"
              type="button"
              variant="default"
              leftSection={<CheckCheck size={14} aria-hidden="true" />}
              onClick={() => setAllMeasurements(onMeasurementsChange, true)}
            >
              Усі
            </Button>
            <Button
              color="gray"
              size="compact-xs"
              type="button"
              variant="default"
              leftSection={<RotateCcw size={14} aria-hidden="true" />}
              onClick={() => setAllMeasurements(onMeasurementsChange, false)}
            >
              Очистити
            </Button>
          </Group>
        </WorkbookSectionActions>
      </div>

      <ReportMeasureTree
        groups={measurements}
        onChange={onMeasurementsChange}
        groupLabel={groupCaption}
        itemLabel={(item) => measurementLabel(item.Type, item.Label || getReportFieldLabel(item.Name))}
        itemUnit={(item) => measurementUnit(item.Type, item.Label || getReportFieldLabel(item.Name))}
      />
    </section>
  )

  const groupingSection =
    fixedAxes && part === 'grouping' && (dataSource === 40 || dataSource === 41) ? null : (
      <section className="app-section-card reports-stocks-structure">
        <Text className="app-section-title" component="h2" fw={600} size="sm">
          {t('Групування')}
        </Text>
        {request ? <ReportDocumentDetailsPanel dataset={dataset} request={request} onChange={onGroupingLayoutChange} /> : null}
        {fixedAxes ? (
          part === 'grouping' ? (
            dataSource === 39 ? (
              <Text size="sm">Товари у рядках; залишки, продажі й контрагенти у стовпцях.</Text>
            ) : dataSource === 40 || dataSource === 41 ? null : (
              <Text size="sm">{rowGroups.map((group) => group.label).join(' → ')}</Text>
            )
          ) : (
            <Text size="sm">
              {dataSource === 39
                ? `Товар → сім атрибутів. Колонки: Остатки, Продажи та Контрагенты; один показник «Результат». ${currentVparivanieNotice(
                    filterFieldOptions.some((option) => option.field.Type === 60),
                  )}`
                : dataSource === 41
                  ? settlementAxesDescription(rowGroups)
                  : fixedAxesDescription[dataSource] ?? rowGroups.map((group) => group.label).join(' → ')}
            </Text>
          )
        ) : (
          <ReportGroupingPanel
            locked={lockedGroupingTypes}
            layout={groupingLayout}
            axis="Row"
            allowed={allowedGroupingTypes}
            transferSupported={!rowsOnly}
            onOpenPicker={() => setGroupingPickerTarget('rows')}
            onRemove={(index) => onRowGroupsChange((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            onReorder={(type, direction) =>
              onRowGroupsChange((current) => reorderReportGrouping(current, type, direction, allowedGroupingTypes))
            }
            onTransfer={(type) => transferGrouping('Row', type)}
          />
        )}
        {fixedAxes ? null : !rowsOnly ? (
          <ReportGroupingPanel
            locked={lockedGroupingTypes}
            layout={groupingLayout}
            axis="Col"
            allowed={allowedGroupingTypes}
            onOpenPicker={() => setGroupingPickerTarget('columns')}
            onRemove={(index) => onColGroupsChange((current) => current.filter((_, itemIndex) => itemIndex !== index))}
            onReorder={(type, direction) =>
              onColGroupsChange((current) => reorderReportGrouping(current, type, direction, allowedGroupingTypes))
            }
            onTransfer={(type) => transferGrouping('Col', type)}
          />
        ) : null}
        {supportsFinancialExportLayout(dataset) && colGroups.length > 0 ? (
          <div className="reports-stocks-export-layout">
            {onExportLayoutChange ? (
              <SegmentedControl
                size="xs"
                aria-label={t('Файл Excel')}
                value={exportLayout}
                data={FINANCIAL_EXPORT_LAYOUT_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))}
                onChange={(value) => {
                  if (isFinancialExportLayout(value)) onExportLayoutChange(value)
                }}
              />
            ) : null}
            <Text size="sm" c="dimmed">
              {financialExportLayoutText(colGroups[0].type, exportLayout, dataset?.DataSource)}
            </Text>
            {dataset?.DataSource === 46 ? (
              <Text size="sm" c="dimmed">
                {t('Для друку PDF оберіть окремі аркуші: кожен розділ містить свої показники й назви рядків.')}
              </Text>
            ) : null}
          </div>
        ) : null}
        {currentAxesError ? (
          <Alert color="orange" title="Перевірте групування">
            {currentAxesError}
          </Alert>
        ) : null}
      </section>
    )

  const pickerOptions = useMemo(() => {
    if (groupingPickerTarget === null) return []
    const pickerAllowed = policy.config
      ? new Set(groupingPickerTarget === 'columns' ? policy.config.allowedColumns : policy.config.allowedRows)
      : null
    const pickerExcluded = new Set(
      policy.config?.mutuallyExclusiveRows.filter((group) => group.some((type) => selectedGroupingTypes.has(type))).flat(),
    )
    return groupingSelectData.filter(
      (item) =>
        Number(item.value) !== DOCUMENT_DETAIL_GROUPING &&
        !selectedGroupingTypes.has(Number(item.value)) &&
        (!analysis || Number(item.value) !== 74) &&
        (!pickerAllowed || pickerAllowed.has(Number(item.value))) &&
        !pickerExcluded.has(Number(item.value)) &&
        (groupingPickerTarget !== 'columns' || Number(item.value) !== ABC_CLASS_GROUPING),
    )
  }, [analysis, groupingPickerTarget, groupingSelectData, policy.config, selectedGroupingTypes])

  const pickerFieldOptions = useMemo(
    () => pickerOptions.map((item) => ({ ...item, path: item.path ?? reportGroupingPath(Number(item.value)) })),
    [pickerOptions],
  )

  const groupingPicker =
    groupingPickerTarget !== null ? (
      <ReportFieldPicker
        key={groupingPickerTarget}
        opened
        title={`Додати поле · ${groupingPickerTarget === 'rows' ? 'Групування рядків' : 'Групування стовпців'}`}
        options={pickerFieldOptions}
        onSelect={addGroupingFromPicker}
        onSelectMany={(values) => {
          if (fixedAxes || !groupingPickerTarget || (rowsOnly && groupingPickerTarget === 'columns')) return
          const allowed = new Set(pickerOptions.map((item) => item.value))
          const added = values
            .filter((value) => allowed.has(value))
            .flatMap((value) => groupingOptions.filter((item) => String(item.type) === value))
          const change = groupingPickerTarget === 'rows' ? onRowGroupsChange : onColGroupsChange
          change((current) => added.reduce((result, item) => addGrouping(result, item), current))
          closeGroupingPicker()
        }}
        onClose={closeGroupingPicker}
      />
    ) : null

  if (part === 'measures') return measuresSection
  if (part === 'grouping')
    return (
      <>
        {groupingSection}
        {groupingPicker}
      </>
    )
  if (part === 'selections') return selectionPanel

  return (
    <section className="reports-stocks-legacy" aria-label="Налаштування звіту">
      <div className="reports-stocks-legacy__columns">
        {measuresSection}
        {groupingSection}
        {selectionPanel}
      </div>
      {groupingPicker}
    </section>
  )
}

export function ConstructorPresentationParameters({
  dataset,
  request,
  disabled,
  onPresentationChange,
  onLayoutChange,
}: {
  dataset?: ReportDataset
  request: ReportRequestBody
  disabled: boolean
  onPresentationChange: (value: ConstructorPresentation) => void
  onLayoutChange: (layout: ReportGroupingLayout) => void
}) {
  const value =
    readConstructorPresentation(requestConstructorPresentation(request)) ??
    (request.dataSource !== undefined && [3, 44, 45, 46].includes(request.dataSource)
      ? { ...defaultConstructorPresentation, negativeRed: false }
      : defaultConstructorPresentation)
  const details = hasDocumentDetails(request)
  const detailsSupported = documentDetailsSupported(dataset, request)
  const enabledLayout = {
    Row: [...request.sorted.Row, { type: DOCUMENT_DETAIL_GROUPING, key: 'GbaDocumentDetail', label: DOCUMENT_DETAIL_LABEL }],
    Col: request.sorted.Col,
  }
  const detailsError =
    details || detailsSupported
      ? documentDetailsError(details ? request : { ...request, sorted: { ...request.sorted, ...enabledLayout } }, dataset)
      : null
  const detailsReason =
    !details && !detailsSupported
      ? 'Детальні записи доступні лише у звітах продажів і валового прибутку.'
      : detailsError && !details
        ? `${detailsError} Налаштування не змінено.`
        : 'Окремі рядки документів.'
  return (
    <>
      <Checkbox
        size="xs"
        label="Від’ємне червоним"
        checked={value.negativeRed}
        disabled={disabled}
        onChange={(event) => onPresentationChange({ ...value, negativeRed: event.currentTarget.checked })}
      />
      <Checkbox
        size="xs"
        label="Виводити загальні підсумки"
        checked={value.grandTotals}
        disabled={disabled}
        onChange={(event) => onPresentationChange({ ...value, grandTotals: event.currentTarget.checked })}
      />
      <Tooltip label={detailsReason} multiline w={320}>
        <span className="constructor-parameter">
          <Checkbox
            size="xs"
            label="Виводити детальні записи"
            checked={details}
            aria-describedby="constructor-details-reason"
            disabled={disabled || (!details && (!detailsSupported || !!detailsError))}
            onChange={(event) =>
              onLayoutChange(
                event.currentTarget.checked
                  ? enabledLayout
                  : {
                      Row: request.sorted.Row.filter((row) => row.type !== DOCUMENT_DETAIL_GROUPING),
                      Col: request.sorted.Col.filter((row) => row.type !== DOCUMENT_DETAIL_GROUPING),
                    },
              )
            }
          />
          <span id="constructor-details-reason" hidden>
            {detailsReason}
          </span>
        </span>
      </Tooltip>
      <Tooltip label={PROPERTIES_AND_CATEGORIES_UNAVAILABLE} multiline w={320}>
        <span className="constructor-parameter">
          <Checkbox
            size="xs"
            label="Використовувати властивості і категорії"
            checked={false}
            disabled
            aria-describedby="constructor-properties-reason"
          />
          <span id="constructor-properties-reason" hidden>
            {PROPERTIES_AND_CATEGORIES_UNAVAILABLE}
          </span>
        </span>
      </Tooltip>
    </>
  )
}

export function ConstructorGroupingWorkspace({
  dataset,
  request,
  dataSource,
  rowGroups,
  colGroups,
  groupingOptions,
  groupingSelectData,
  selections,
  onRowGroupsChange,
  onColGroupsChange,
  onGroupingLayoutChange,
  measures,
  disabled,
}: Pick<
  LegacyReportBuilderProps,
  | 'dataset'
  | 'request'
  | 'dataSource'
  | 'rowGroups'
  | 'colGroups'
  | 'groupingOptions'
  | 'groupingSelectData'
  | 'selections'
  | 'onRowGroupsChange'
  | 'onColGroupsChange'
  | 'onGroupingLayoutChange'
> & { measures: ReactNode; disabled: boolean }) {
  const layout = useMemo(() => ({ Row: rowGroups, Col: colGroups }), [colGroups, rowGroups])
  const body = useMemo(
    () => request ?? { dataSource, from: '', to: '', selections, sorted: { ...layout, Measurements: [] } },
    [dataSource, layout, request, selections],
  )
  const policy = useMemo(() => reportAxesPolicy(dataset, body), [body, dataset])
  const analysis =
    !!currentVparivanieAnalysisCapability(dataset) && !!request && !!requestCurrentVparivanieAnalysis(request)
  const allowed = useMemo(() => new Set(groupingOptions.map((item) => item.type)), [groupingOptions])
  const locked = useMemo(() => new Set([DOCUMENT_DETAIL_GROUPING, ...(analysis ? [74] : [])]), [analysis])
  const used = useMemo(() => new Set([...rowGroups, ...colGroups].map((item) => item.type)), [colGroups, rowGroups])
  const rowsOnly = policy.rowsOnly || policy.fixed

  function available(axis: ReportGroupingAxis): ConstructorField[] {
    if (policy.fixed || (rowsOnly && axis === 'Col')) return []
    const permitted = policy.config
      ? new Set(axis === 'Col' ? policy.config.allowedColumns : policy.config.allowedRows)
      : null
    const excluded = new Set(
      policy.config?.mutuallyExclusiveRows.filter((group) => group.some((type) => used.has(type))).flat(),
    )
    return groupingSelectData
      .filter((item) => {
        const type = Number(item.value)
        return (
          type !== DOCUMENT_DETAIL_GROUPING &&
          !used.has(type) &&
          (!analysis || type !== 74) &&
          (!permitted || permitted.has(type)) &&
          !excluded.has(type) &&
          (axis !== 'Col' || type !== ABC_CLASS_GROUPING)
        )
      })
      .map((item) => constructorGroupingField(body, Number(item.value), item.label))
  }

  function add(axis: ReportGroupingAxis, types: number[]) {
    const permitted = new Set(available(axis).map((field) => field.type))
    const added = types
      .filter((type) => permitted.has(type))
      .flatMap((type) => groupingOptions.filter((item) => item.type === type))
    if (!added.length) return
    const change = axis === 'Row' ? onRowGroupsChange : onColGroupsChange
    change((current) => added.reduce((result, item) => addGrouping(result, item), current))
  }

  const axesError = request ? financialAxesConfigurationError(request, dataset) : null
  return (
    <>
      <ConstructorGroupingPanels
        layout={layout}
        allowed={allowed}
        locked={locked}
        rowsOnly={rowsOnly}
        disabled={disabled}
        measures={measures}
        caption={(item) => constructorGroupingCaption(body, item.type, item.label || getReportFieldLabel(item.key))}
        available={available}
        onAdd={add}
        onRemove={(axis, index) =>
          (axis === 'Row' ? onRowGroupsChange : onColGroupsChange)((current) =>
            current.filter((_, position) => position !== index),
          )
        }
        onReorder={(axis, type, direction) =>
          (axis === 'Row' ? onRowGroupsChange : onColGroupsChange)((current) =>
            reorderReportGrouping(current, type, direction, allowed),
          )
        }
        onTransfer={(axis, type) => {
          if (rowsOnly || locked.has(type)) return
          const next = transferReportGrouping(layout, axis, type, allowed)
          if (next !== layout) onGroupingLayoutChange(next)
        }}
      />
      {axesError ? (
        <Alert color="orange" title="Перевірте групування" className="constructor-desk__axes-error">
          {axesError}
        </Alert>
      ) : null}
    </>
  )
}
