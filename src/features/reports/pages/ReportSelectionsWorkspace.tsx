import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { Ellipsis, Plus, Save } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModalFooter } from '../../../shared/ui/AppModal'
import { CheckboxMultiSelect } from '../../../shared/ui/CheckboxMultiSelect'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { TableRowAction } from '../../../shared/ui/table-row-action/TableRowAction'
import { searchAnalysisValues } from '../api/currentVparivanieAnalysisApi'
import { salesDocumentLookupPolicy } from '../api/nativeSalesDocumentLookup'
import {
  getReportClientAgreements,
  getReportOrganizations,
  searchDatasetReportValues,
} from '../api/reportsApi'
import { constructorConditionLabel } from '../data/constructorDesk'
import { financialBuyerManagerLookupPolicy } from '../data/currentFinancialBuyerManagerFilter'
import { financialDocumentLookupPolicy } from '../data/currentFinancialDocumentFilter'
import { currentVparivanieFilterConditions } from '../data/currentVparivanie'
import {
  analysisConditionUnavailableReason,
  analysisFilterConditions,
  analysisHierarchy,
  analysisListCondition,
  analysisSelectionValueError,
  changeAnalysisSelectionCondition,
  changeAnalysisSelectionValues,
  currentVparivanieAnalysisCapability,
  type AnalysisFieldDescriptor,
} from '../data/currentVparivanieAnalysis'
import { isCustomerGroupOrganization } from '../data/customerGroupOrganization'
import { isCustomerGroupRegion } from '../data/customerGroupRegion'
import { isCustomerGroupExactSelection } from '../data/customerGroupSelections'
import { exactId } from '../data/exactId'
import { chosenGoodsSuppliers } from '../data/manufacturerSupplierFilter'
import { isNativePriceFilterField } from '../data/nativePriceFilterLookup'
import { hasFixedReportAxes, usesNativeReportLookup } from '../data/nativeReportProfiles'
import { productLookupBinding, productLookupCapability } from '../data/productLookupCapability'
import {
  REPORT_COUNTERPARTY_LOOKUP_MAX_OFFSET,
  REPORT_COUNTERPARTY_PAGE_SIZE,
} from '../data/reportCounterpartyDirectories'
import { requestFilterExpression } from '../data/reportFilterExpression'
import {
  COUNTERPARTY_DIRECTORY_OPTIONS,
  COUNTERPARTY_FILTER_SECTION,
  canSelectReportFilterField,
  canonicalFilterField,
  groupCanonicalFilterOptions,
  reportFilterDirectoryRole,
  retainedFilterOption,
  type ReportCounterpartyRole,
} from '../data/reportFilterFields'
import {
  datasetGroupConditionTypes,
  datasetGroupSelectionError,
  datasetHierarchyDescriptor,
  isDatasetGroupSelection,
  withDatasetGroupConditions,
} from '../data/reportHierarchyFilters'
import {
  REPORT_FILTER_CONDITIONS,
  REPORT_FILTER_FIELD_TYPES,
  isMultiValueReportCondition,
} from '../data/reportOptions'
import {
  LOOKUP_SEARCH_LIMIT,
  PERIOD_SCOPED_FILTER_FIELD_TYPES,
  SALE_DOCUMENT_STATUS_OPTIONS,
  cloneReportSelection,
  counterpartyChoiceFilter,
  counterpartyListRole,
  createEmptySelection,
  createSelectedValue,
  fieldDirectoryFilter,
  financialSelectionEntity,
  getDependentClientNetId,
  getReportEntityKey,
  getSelectionFieldSummary,
  getSelectionLookupMinLength,
  getSelectionLookupMode,
  getSelectionRenderKey,
  getSelectionValuesSummary,
  groupConditionsNotice,
  hierarchyStatusError,
  loadSelectionLookupOptions,
  mergeReportEntities,
  needsHierarchyStatus,
  scopedSelectionValueError,
  searchCounterpartyFilterValues,
  usesPurchaseReceiptWarehouseLookup,
  usesSalesAgreementCatalogue,
  usesSharedProductTopLookup,
  withCurrentGroupCondition,
  type FilterFieldOption,
} from '../data/reportSelectionLookups'
import {
  reportSelectionConditions,
  reportSelectionEditorCardinalityError,
  reportSelectionListCondition,
} from '../data/reportSelectionPolicy'
import { isReturnItemStatusSelection, returnItemStatusSelectionError } from '../data/returnItemStatuses'
import { useAnalysisHierarchyStatus } from '../hooks/useAnalysisHierarchyStatus'
import type { ReportSelectionEdit } from '../hooks/useReportFilterExpression'
import type {
  ReportDataset,
  ReportEntity,
  ReportRequestBody,
  ReportSelectedValue,
  ReportSelection,
} from '../types'
import { getEntityDisplayName } from '../utils'
import { CurrentVparivanieAnalysisValuePicker, type AnalysisItemSearch } from './CurrentVparivanieAnalysisValuePicker'
import { CustomerGroupExactChoicePicker } from './CustomerGroupExactChoicePicker'
import { CustomerGroupOrganizationPicker } from './CustomerGroupOrganizationPicker'
import { CustomerGroupRegionPicker } from './CustomerGroupRegionPicker'
import { CustomerGroupTopPicker } from './CustomerGroupTopPicker'
import { NativePriceFilterValuePicker } from './NativePriceFilterValuePicker'
import { NativeSalesProductPicker, type NativeProductItemPickerContext } from './NativeSalesProductPicker'
import { ReportComparisonSelect } from './ReportComparisonSelect'
import { ReportCounterpartyDirectory } from './ReportCounterpartyDirectory'
import { ReportFieldPicker } from './ReportFieldPicker'
import { ReportFilterFieldSelect } from './ReportFilterFieldSelect'
import { ReportFilterRow } from './ReportFilterRow'
import { ReportModal } from './ReportModal'
import { ReportValuePicker } from './ReportValuePicker'
import { REPORT_VALUE_LOOKUP_FAILED, REPORT_VALUE_SEARCH_DEBOUNCE_MS } from './reportValueSearch'
import { ReturnItemStatusPicker } from './ReturnItemStatusPicker'
import { WorkbookSectionActions } from './workbook-desk/WorkbookSectionActions'

export type ReportSelectionsCardProps = {
  request?: ReportRequestBody
  inline?: boolean
  selectionKeys?: string[]
  dataset?: ReportDataset
  dataSource: number
  lookupProfitReadMode?: 0 | 1
  lookupProfitUnavailable?: boolean
  lookupSourceWorld?: number
  description?: string | null
  filterFieldOptions: FilterFieldOption[]
  from: string
  selections: ReportSelection[]
  title?: string
  to: string
  onChange: (edit: ReportSelectionEdit) => void
  filter?: (selection: ReportSelection) => boolean
  newSelection?: () => ReportSelection
  addLabel?: string
}

export type SelectionValuePickerProps = {
  request?: ReportRequestBody
  dataSource: number
  dataset?: ReportDataset | null
  lookupProfitReadMode?: 0 | 1
  lookupProfitUnavailable?: boolean
  lookupSourceWorld?: number
  error?: string
  from: string
  label?: string
  selection: ReportSelection
  selections: ReportSelection[]
  to: string
  width?: number | string
  onChange: (values: ReportSelectedValue[]) => void
  onSelectionChange?: (selection: ReportSelection) => void
}

const EMPTY_LOOKUP_OPTIONS: ReportEntity[] = []
const EMPTY_PICKER_OPTIONS: { value: string; label: string }[] = []

function useDatasetItemSearch(
  dataSource: number,
  field: number | undefined,
  profitReadMode: 0 | 1 | undefined,
): AnalysisItemSearch | undefined {
  return useMemo(
    () =>
      field === undefined || dataSource === 39
        ? undefined
        : (value: string, offset: number, signal: AbortSignal) =>
            searchDatasetReportValues(
              dataSource,
              field,
              { value, offset, limit: LOOKUP_SEARCH_LIMIT },
              signal,
              undefined,
              undefined,
              undefined,
              dataSource === 35 || dataSource === 38 ? profitReadMode : undefined,
            ).then((items) =>
              items.flatMap((item) =>
                item.Id === undefined || item.Id === null
                  ? []
                  : [{ id: String(item.Id), name: getEntityDisplayName(item), data: { Id: item.Id } }],
              ),
            ),
    [dataSource, field, profitReadMode],
  )
}

function nativeProductItemRenderer(dataSource: number, dataset: ReportDataset | undefined, selection: ReportSelection) {
  return selection.SelectedField.Type === 1 && !!productLookupBinding(dataset, dataSource)
    ? (context: NativeProductItemPickerContext) => (
        <NativeSalesProductPicker dataSource={dataSource} dataset={dataset} {...context} />
      )
    : undefined
}

export function ReportSelectionsCard({
  request,
  inline = false,
  selectionKeys,
  dataset,
  filter,
  newSelection,
  addLabel,
  dataSource,
  lookupProfitReadMode,
  lookupProfitUnavailable,
  lookupSourceWorld,
  description,
  filterFieldOptions,
  from,
  selections,
  title,
  to,
  onChange,
}: ReportSelectionsCardProps) {
  const { t } = useI18n()
  const [editorIndex, setEditorIndex] = useState<number | null>(null)
  const [draftSelection, setDraftSelection] = useState<ReportSelection | null>(null)
  const [fieldPickerOpen, setFieldPickerOpen] = useState(false)
  const [directoryRole, setDirectoryRole] = useState<ReportCounterpartyRole>()
  const analysis = useMemo(() => currentVparivanieAnalysisCapability(dataset), [dataset])
  const managerLookup = financialBuyerManagerLookupPolicy(
    dataset,
    request,
    draftSelection?.SelectedField.Type,
    lookupProfitReadMode,
    lookupProfitUnavailable,
  )
  const documentLookup = financialDocumentLookupPolicy(
    dataset,
    request,
    draftSelection?.SelectedField.Type,
    managerLookup.mode,
    managerLookup.unavailable,
  )
  const draftField = draftSelection?.SelectedField.Type
  const allowedConditions = reportSelectionConditions(dataSource, dataset, request, draftField)
  const filterConditions = isReturnItemStatusSelection(request, draftField ?? -1)
    ? REPORT_FILTER_CONDITIONS.filter(
        (condition) => [0, 1, 2, 4].includes(condition.Type) || condition.Type === draftSelection?.FilterCondition.Type,
      )
    : analysis
      ? analysisFilterConditions(dataset, draftField ?? 0)
      : dataSource === 39
        ? currentVparivanieFilterConditions(draftField ?? 0)
        : withCurrentGroupCondition(
            withDatasetGroupConditions(
              dataset,
              draftField,
              allowedConditions
                ? REPORT_FILTER_CONDITIONS.filter(
                    (condition) =>
                      allowedConditions.has(condition.Type) || condition.Type === draftSelection?.FilterCondition.Type,
                  )
                : REPORT_FILTER_CONDITIONS,
              allowedConditions ?? REPORT_FILTER_CONDITIONS.map((condition) => condition.Type),
            ),
            draftSelection,
          )
  const admittedConditions = allowedConditions
    ? new Set([...allowedConditions, ...datasetGroupConditionTypes(dataset, draftField, allowedConditions)])
    : null
  const draftDescriptor = analysis
    ? analysis.filters.find((field) => field.type === draftField)
    : draftSelection
      ? datasetHierarchyDescriptor(dataset, draftSelection.SelectedField.Type, draftSelection.SelectedField.Name)
      : undefined
  const hierarchyStatus = useAnalysisHierarchyStatus(needsHierarchyStatus(draftDescriptor))
  const draftItemSearch = useDatasetItemSearch(
    dataSource,
    analysisHierarchy(draftDescriptor)?.itemField ?? draftField,
    documentLookup.mode,
  )
  const draftValueError = draftSelection
    ? returnItemStatusSelectionError(request, dataset, draftSelection) ??
      (analysis
        ? hierarchyStatusError(draftDescriptor, draftSelection.FilterCondition.Type, hierarchyStatus) ??
          analysisSelectionValueError(draftSelection, draftDescriptor)
        : scopedSelectionValueError(dataSource, draftSelection, dataset) ??
          hierarchyStatusError(draftDescriptor, draftSelection.FilterCondition.Type, hierarchyStatus) ??
          reportSelectionEditorCardinalityError(dataSource, request, draftSelection) ??
          datasetGroupSelectionError(dataset, draftSelection))
    : null
  const visibleCount = filter ? selections.filter(filter).length : selections.length
  const resolvedDescription =
    description === undefined
      ? t('Необов’язково: звузьте звіт до клієнта, товару, документа або іншої ознаки.')
      : description
  const editorSelections = useMemo(
    () =>
      draftSelection
        ? editorIndex === -1
          ? [...selections, draftSelection]
          : selections.map((selection, index) => (index === editorIndex ? draftSelection : selection))
        : selections,
    [draftSelection, editorIndex, selections],
  )

  const draftPartyRole = draftSelection && counterpartyListRole(dataSource, draftSelection, filterFieldOptions, analysis)
  const directoryFilter = (role: ReportCounterpartyRole) =>
    draftSelection
      ? fieldDirectoryFilter(role, dataSource, dataset, request, filterFieldOptions, draftSelection, setDraftSelection)
      : undefined

  function closeEditor() {
    setDraftSelection(null)
    setEditorIndex(null)
    setFieldPickerOpen(false)
    setDirectoryRole(undefined)
  }

  function openEditor(index: number, selection: ReportSelection) {
    setEditorIndex(index)
    setDraftSelection(cloneReportSelection(selection, dataSource))
  }

  const allCounterparties = !!draftPartyRole && draftSelection?.IsChecked === false
  function saveDraft() {
    if (
      !draftSelection ||
      editorIndex === null ||
      !draftSelection.SelectedField.Name ||
      (!allCounterparties && (!draftSelection.Values.length || draftValueError))
    ) {
      return
    }

    const savedSelection = cloneReportSelection(draftSelection, dataSource)
    onChange(
      editorIndex === -1
        ? { kind: 'append', selection: savedSelection }
        : { kind: 'replace', index: editorIndex, selection: savedSelection },
    )
    closeEditor()
  }

  const analysisFieldOptions = useMemo(
    () =>
      analysis?.filters.map((field) => {
        const canonical = canonicalFilterField(dataSource, field.type, field.name)
        const isCounterparty = canonical.section === COUNTERPARTY_FILTER_SECTION
        return {
          type: field.type,
          value: String(field.type),
          label: isCounterparty ? canonical.label : field.name,
          path: isCounterparty ? [COUNTERPARTY_FILTER_SECTION] : field.path,
          disabled: field.available === false,
          reason: field.unavailabilityReason,
        }
      }) ?? [],
    [analysis, dataSource],
  )
  const isCounterpartyOption = (option: (typeof analysisFieldOptions)[number]) =>
    option.path[0] === COUNTERPARTY_FILTER_SECTION
  const selectableAnalysisFields = useMemo(
    () => analysisFieldOptions.filter((option) => canSelectReportFilterField(option.type)),
    [analysisFieldOptions],
  )
  const selectedAnalysisField = draftSelection?.SelectedField.Name
    ? analysisFieldOptions.find((option) => option.value === String(draftField))
    : undefined
  const groupedFieldOptions = useMemo(
    () => groupCanonicalFilterOptions(dataSource, filterFieldOptions),
    [dataSource, filterFieldOptions],
  )

  return (
    <>
      <Card className="app-section-card reports-stocks-selection-card" withBorder radius="md" padding="md">
        <div className="reports-stocks-legacy-panel__header">
          <div className="reports-stocks-legacy-panel__title">
            <Group gap={8} wrap="nowrap">
              <Text className="app-section-title" component="h2" fw={600} size="sm">
                {title ?? t('Умови відбору')}
              </Text>
              {visibleCount ? <Badge className="app-role-pill is-gray" variant="light">{visibleCount}</Badge> : null}
            </Group>
          </div>
          <WorkbookSectionActions>
            <Button
              className="reports-stocks-legacy-panel__add"
              color={CREATE_ACTION_COLOR}
              leftSection={<Plus size={14} />}
              size="xs"
              type="button"
              onClick={() => {
                const selection = newSelection ? newSelection() : createEmptySelection()
                if (inline) onChange({ kind: 'append', selection })
                else openEditor(-1, selection)
              }}
            >
              {addLabel ?? t('Додати умову')}
            </Button>
          </WorkbookSectionActions>
        </div>

        {resolvedDescription ? <Text className="reports-stocks-panel-description">{resolvedDescription}</Text> : null}
        {visibleCount ? (
          <div className="reports-stocks-selection-list">
            {selections.map((selection, index) => {
              if (filter && !filter(selection)) return null
              if (inline) {
                return (
                  <InlineReportSelection
                    key={selectionKeys?.[index]}
                    dataset={dataset}
                    request={request}
                    selection={selection}
                    selections={selections}
                    index={index}
                    dataSource={dataSource}
                    from={from}
                    to={to}
                    filterFieldOptions={filterFieldOptions}
                    lookupProfitReadMode={lookupProfitReadMode}
                    lookupProfitUnavailable={lookupProfitUnavailable}
                    lookupSourceWorld={lookupSourceWorld}
                    onChange={onChange}
                  />
                )
              }
              const fieldLabel = getSelectionFieldSummary(selection, filterFieldOptions, t)

              return (
                <div
                  className="reports-stocks-selection-summary app-selection-surface"
                  data-selected={hasFixedReportAxes(dataSource) ? selection.IsChecked !== false : selection.IsChecked}
                  key={getSelectionRenderKey(selection, index)}
                >
                  <Checkbox
                    aria-label={`${t('Умова відбору')} ${index + 1}`}
                    checked={hasFixedReportAxes(dataSource) ? selection.IsChecked !== false : selection.IsChecked}
                    onChange={() =>
                      onChange({
                        kind: 'replace',
                        index,
                        selection: {
                          ...selection,
                          IsChecked: hasFixedReportAxes(dataSource)
                            ? selection.IsChecked === false
                            : !selection.IsChecked,
                        },
                      })
                    }
                  />
                  <Text className="reports-stocks-selection-summary__copy">
                    <span className="reports-stocks-selection-summary__field">{fieldLabel}</span>
                    <span className="reports-stocks-selection-summary__condition">
                      {selection.FilterCondition.Name}
                    </span>
                    <span className="reports-stocks-selection-summary__value">
                      <TableChip value={getSelectionValuesSummary(selection, t)} tone="document" />
                    </span>
                  </Text>
                  <Group className="reports-stocks-selection-summary__actions" gap={4} wrap="nowrap">
                    <TableRowAction
                      action="edit"
                      label={t('Редагувати')}
                      onClick={() => openEditor(index, selection)}
                    />
                    <TableRowAction
                      action="delete"
                      label={t('Видалити')}
                      onClick={() => onChange({ kind: 'delete', index })}
                    />
                  </Group>
                </div>
              )
            })}
          </div>
        ) : null}
      </Card>

      <ReportModal
        centered
        className="reports-stocks-selection-modal"
        opened={Boolean(draftSelection)}
        size="lg"
        title={editorIndex === -1 ? t('Додати умову відбору') : t('Редагувати умову відбору')}
        onClose={closeEditor}
      >
        {draftSelection ? (
          <Stack gap={8}>
            {analysis ? (
              <>
                <Text size="sm">Поле</Text>
                <Button variant="default" onClick={() => setFieldPickerOpen(true)}>
                  {selectedAnalysisField?.label ?? 'Оберіть поле'}
                </Button>
                <ReportFieldPicker
                  opened={fieldPickerOpen}
                  title="Поле відбору"
                  options={[
                    ...selectableAnalysisFields.filter((option) => !isCounterpartyOption(option)),
                    ...COUNTERPARTY_DIRECTORY_OPTIONS.map((option) => ({
                      ...option,
                      path: [COUNTERPARTY_FILTER_SECTION],
                    })),
                  ]}
                  onClose={() => setFieldPickerOpen(false)}
                  onSelect={(value) => {
                    const role = reportFilterDirectoryRole(value)
                    if (role) {
                      setFieldPickerOpen(false)
                      setDirectoryRole(role)
                      return
                    }
                    const field = analysis.filters.find((f) => String(f.type) === value)
                    if (!field || field.available === false || !canSelectReportFilterField(field.type)) return
                    setDraftSelection((current) =>
                      current
                        ? {
                            ...current,
                            SelectedField: { Type: field.type, Name: field.name },
                            FilterCondition: analysisFilterConditions(dataset, field.type)[0],
                            Values: [],
                          }
                        : current,
                    )
                    setFieldPickerOpen(false)
                  }}
                />
              </>
            ) : (
              <ReportFilterFieldSelect
                directoryFilter={directoryFilter}
                data={groupedFieldOptions}
                label={t('Поле')}
                placeholder={t('Оберіть поле')}
                searchable
                value={draftSelection.SelectedField.Name ? String(draftSelection.SelectedField.Type) : null}
                retainedOption={retainedFilterOption(dataSource, draftSelection.SelectedField)}
                onChange={(value) => {
                  const option = filterFieldOptions.find((item) => item.value === value)
                  if (value !== null && (!option || !canSelectReportFilterField(option.field.Type))) return
                  setDraftSelection((current) =>
                    current
                      ? {
                          ...current,
                          SelectedField: option?.field || { Name: '', Type: 0 },
                          ...(dataSource === 39
                            ? { FilterCondition: currentVparivanieFilterConditions(option?.field.Type ?? 0)[0] }
                            : {}),
                          Values: [],
                        }
                      : current,
                  )
                }}
              />
            )}
            <div className="reports-stocks-selection-modal__controls">
              <ReportComparisonSelect
                allowDeselect={false}
                data={filterConditions
                  .filter(
                    (condition) =>
                      condition.Type === draftSelection.FilterCondition.Type ||
                      !analysisConditionUnavailableReason(draftDescriptor, condition.Type, hierarchyStatus),
                  )
                  .map((condition) => ({
                    label: constructorConditionLabel(condition.Type, condition.Name),
                    value: String(condition.Type),
                    disabled:
                      (admittedConditions !== null && !admittedConditions.has(condition.Type)) ||
                      !!analysisConditionUnavailableReason(draftDescriptor, condition.Type, hierarchyStatus),
                  }))}
                label={t('Умова')}
                description={groupConditionsNotice(draftDescriptor, draftSelection.FilterCondition.Type)}
                value={String(draftSelection.FilterCondition.Type)}
                onChange={(value) => {
                  const condition =
                    filterConditions.find((item) => String(item.Type) === value) || filterConditions[0]
                  setDraftSelection((current) =>
                    current
                      ? analysis || draftDescriptor?.hierarchy
                        ? changeAnalysisSelectionCondition(current, condition)
                        : { ...current, FilterCondition: condition }
                      : current,
                  )
                }}
              />
              {analysis ? (
                draftSelection.SelectedField.Name ? (
                  <CurrentVparivanieAnalysisValuePicker
                    selection={draftSelection}
                    selections={editorSelections}
                    descriptor={draftDescriptor}
                    status={hierarchyStatus}
                    from={from}
                    to={to}
                    onChange={(Values) =>
                      setDraftSelection((current) =>
                        current
                          ? changeAnalysisSelectionValues(
                              current,
                              Values,
                              analysis.filters.find((field) => field.type === current.SelectedField.Type),
                            )
                          : current,
                      )
                    }
                  />
                ) : (
                  <Text size="sm">Оберіть поле відбору.</Text>
                )
              ) : isReturnItemStatusSelection(request, draftSelection.SelectedField.Type) ? (
                <ReturnItemStatusPicker
                  dataset={dataset}
                  selection={draftSelection}
                  onChange={(Values) => setDraftSelection((current) => (current ? { ...current, Values } : current))}
                />
              ) : isDatasetGroupSelection(dataset, draftSelection) ? (
                <CurrentVparivanieAnalysisValuePicker
                  selection={draftSelection}
                  selections={editorSelections}
                  descriptor={draftDescriptor}
                  status={hierarchyStatus}
                  from={from}
                  to={to}
                  searchItems={draftItemSearch}
                  renderItemPicker={nativeProductItemRenderer(dataSource, dataset, draftSelection)}
                  onChange={(Values) => setDraftSelection((current) => (current ? { ...current, Values } : current))}
                />
              ) : (
                <SelectionValuePicker
                  request={request}
                  dataSource={dataSource}
                  dataset={dataset}
                  lookupProfitReadMode={documentLookup.mode}
                  lookupProfitUnavailable={documentLookup.unavailable}
                  lookupSourceWorld={lookupSourceWorld}
                  from={from}
                  label={t('Значення')}
                  selection={draftSelection}
                  selections={editorSelections}
                  to={to}
                  width="100%"
                  onSelectionChange={(next) =>
                    setDraftSelection((current) =>
                      current ? { ...current, Values: next.Values, FilterCondition: next.FilterCondition } : current,
                    )
                  }
                  onChange={(values) => setDraftSelection((current) => (current ? { ...current, Values: values } : current))}
                />
              )}
            </div>
            {draftPartyRole && draftSelection && (
              <CounterpartyFilterAction
                role={draftPartyRole}
                selection={draftSelection}
                dataSource={dataSource}
                dataset={dataset}
                request={request}
                onChange={setDraftSelection}
                from={from}
                to={to}
                analysisField={analysis && draftDescriptor}
                lookupSourceWorld={lookupSourceWorld}
                lookupProfitReadMode={documentLookup.mode}
                disabled={documentLookup.unavailable}
              />
            )}
            {draftValueError ? <Alert color="yellow">{draftValueError}</Alert> : null}
            <AppModalFooter>
              <Button color="gray" type="button" variant="default" onClick={closeEditor}>
                {t('Скасувати')}
              </Button>
              <Button
                color={CREATE_ACTION_COLOR}
                disabled={
                  !draftSelection.SelectedField.Name ||
                  (!allCounterparties && (!draftSelection.Values.length || !!draftValueError))
                }
                leftSection={<Save size={16} />}
                type="button"
                onClick={saveDraft}
              >
                {t('Зберегти')}
              </Button>
            </AppModalFooter>
          </Stack>
        ) : null}
      </ReportModal>
      {directoryRole ? (
        <ReportCounterpartyDirectory
          role={directoryRole}
          onClose={() => setDirectoryRole(undefined)}
          {...directoryFilter(directoryRole)}
        />
      ) : null}
    </>
  )
}

export function InlineReportSelection({
  dataset,
  request,
  selection,
  selections,
  index,
  dataSource,
  from,
  to,
  filterFieldOptions,
  lookupProfitReadMode,
  lookupProfitUnavailable,
  lookupSourceWorld,
  onChange,
  variant = 'card',
  selected = false,
  onSelect,
}: Pick<
  ReportSelectionsCardProps,
  | 'dataset'
  | 'request'
  | 'selections'
  | 'dataSource'
  | 'from'
  | 'to'
  | 'filterFieldOptions'
  | 'lookupProfitReadMode'
  | 'lookupProfitUnavailable'
  | 'lookupSourceWorld'
  | 'onChange'
> & {
  selection: ReportSelection
  index: number
  variant?: 'card' | 'row'
  selected?: boolean
  onSelect?: () => void
}) {
  const { t } = useI18n()
  const analysis = useMemo(() => currentVparivanieAnalysisCapability(dataset), [dataset])
  const managerLookup = financialBuyerManagerLookupPolicy(
    dataset,
    request,
    selection.SelectedField.Type,
    lookupProfitReadMode,
    lookupProfitUnavailable,
  )
  const documentLookup = financialDocumentLookupPolicy(
    dataset,
    request,
    selection.SelectedField.Type,
    managerLookup.mode,
    managerLookup.unavailable,
  )
  const allowedConditions = useMemo(
    () => reportSelectionConditions(dataSource, dataset, request, selection.SelectedField.Type),
    [dataSource, dataset, request, selection.SelectedField.Type],
  )
  const conditions = isReturnItemStatusSelection(request, selection.SelectedField.Type)
    ? REPORT_FILTER_CONDITIONS.filter(
        (condition) => [0, 1, 2, 4].includes(condition.Type) || condition.Type === selection.FilterCondition.Type,
      )
    : analysis
      ? analysisFilterConditions(dataset, selection.SelectedField.Type)
      : dataSource === 39
        ? currentVparivanieFilterConditions(selection.SelectedField.Type)
        : withCurrentGroupCondition(
            withDatasetGroupConditions(
              dataset,
              selection.SelectedField.Type,
              allowedConditions
                ? REPORT_FILTER_CONDITIONS.filter(
                    (condition) =>
                      allowedConditions.has(condition.Type) || condition.Type === selection.FilterCondition.Type,
                  )
                : REPORT_FILTER_CONDITIONS,
              allowedConditions ?? REPORT_FILTER_CONDITIONS.map((condition) => condition.Type),
            ),
            selection,
          )
  const admittedConditions = useMemo(
    () =>
      allowedConditions
        ? new Set([
            ...allowedConditions,
            ...datasetGroupConditionTypes(dataset, selection.SelectedField.Type, allowedConditions),
          ])
        : null,
    [allowedConditions, dataset, selection.SelectedField.Type],
  )
  const change = useCallback(
    (value: ReportSelection) => onChange({ kind: 'replace', index, selection: value }),
    [index, onChange],
  )
  const directoryFilter = useCallback(
    (role: ReportCounterpartyRole) =>
      fieldDirectoryFilter(role, dataSource, dataset, request, filterFieldOptions, selection, change),
    [change, dataSource, dataset, filterFieldOptions, request, selection],
  )
  const descriptor = analysis
    ? analysis.filters.find((field) => field.type === selection.SelectedField.Type)
    : datasetHierarchyDescriptor(dataset, selection.SelectedField.Type, selection.SelectedField.Name)
  const hierarchyStatus = useAnalysisHierarchyStatus(needsHierarchyStatus(descriptor))
  const itemSearch = useDatasetItemSearch(
    dataSource,
    analysisHierarchy(descriptor)?.itemField ?? selection.SelectedField.Type,
    documentLookup.mode,
  )
  const valueError =
    returnItemStatusSelectionError(request, dataset, selection) ??
    (analysis
      ? hierarchyStatusError(descriptor, selection.FilterCondition.Type, hierarchyStatus) ??
        analysisSelectionValueError(selection, descriptor)
      : scopedSelectionValueError(dataSource, selection, dataset) ??
        hierarchyStatusError(descriptor, selection.FilterCondition.Type, hierarchyStatus) ??
        reportSelectionEditorCardinalityError(dataSource, request, selection) ??
        datasetGroupSelectionError(dataset, selection))
  const fields = useMemo(
    () =>
      groupCanonicalFilterOptions(
        dataSource,
        analysis
          ? analysis.filters.map((field) => ({
              value: String(field.type),
              label: field.name,
              disabled: field.available === false,
              field: { Type: field.type },
            }))
          : filterFieldOptions,
      ),
    [analysis, dataSource, filterFieldOptions],
  )
  const retainedOption = useMemo(
    () => retainedFilterOption(dataSource, selection.SelectedField),
    [dataSource, selection.SelectedField],
  )
  const changeField = (value: string | null) => {
    const field = analysis ? analysis.filters.find((item) => String(item.type) === value) : null
    const option = filterFieldOptions.find((item) => item.value === value)
    if (
      value !== null &&
      (analysis
        ? !field || field.available === false || !canSelectReportFilterField(field.type)
        : !option || !canSelectReportFilterField(option.field.Type))
    ) {
      return
    }
    change({
      ...selection,
      SelectedField: field ? { Type: field.type, Name: field.name } : option?.field ?? { Type: 0, Name: '' },
      FilterCondition: field
        ? analysisFilterConditions(dataset, field.type)[0]
        : dataSource === 39
          ? currentVparivanieFilterConditions(option?.field.Type ?? 0)[0]
          : conditions[0],
      Values: [],
    })
  }
  const changeCondition = (value: string | null) => {
    const condition = conditions.find((item) => String(item.Type) === value) ?? conditions[0]
    change(
      analysis || descriptor?.hierarchy
        ? changeAnalysisSelectionCondition(selection, condition)
        : { ...selection, FilterCondition: condition },
    )
  }
  const valuePicker = !selection.SelectedField.Name ? (
    <Text size="sm">Оберіть поле відбору.</Text>
  ) : analysis ? (
    <CurrentVparivanieAnalysisValuePicker
      selection={selection}
      selections={selections}
      descriptor={descriptor}
      status={hierarchyStatus}
      from={from}
      to={to}
      onChange={(Values) =>
        change(
          changeAnalysisSelectionValues(
            selection,
            Values,
            analysis.filters.find((field) => field.type === selection.SelectedField.Type),
          ),
        )
      }
    />
  ) : isReturnItemStatusSelection(request, selection.SelectedField.Type) ? (
    <ReturnItemStatusPicker dataset={dataset} selection={selection} onChange={(Values) => change({ ...selection, Values })} />
  ) : isDatasetGroupSelection(dataset, selection) ? (
    <CurrentVparivanieAnalysisValuePicker
      selection={selection}
      selections={selections}
      descriptor={descriptor}
      status={hierarchyStatus}
      from={from}
      to={to}
      searchItems={itemSearch}
      renderItemPicker={nativeProductItemRenderer(dataSource, dataset, selection)}
      onChange={(Values) => change({ ...selection, Values })}
    />
  ) : (
    <SelectionValuePicker
      request={request}
      dataSource={dataSource}
      dataset={dataset}
      lookupProfitReadMode={documentLookup.mode}
      lookupProfitUnavailable={documentLookup.unavailable}
      lookupSourceWorld={lookupSourceWorld}
      from={from}
      to={to}
      label={t('Значення')}
      selection={selection}
      selections={selections}
      width="100%"
      onSelectionChange={change}
      onChange={(Values) => change({ ...selection, Values })}
    />
  )
  const buyerIdentityField =
    dataSource === 2 &&
    (selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customerName ||
      selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customerRegionCode)
  const displayedValuePicker = buyerIdentityField ? (
    <Stack gap={4}>
      <Group gap={4}>
        <Button
          size="compact-xs"
          variant={selection.IsChecked === false ? 'light' : 'subtle'}
          aria-pressed={selection.IsChecked === false}
          onClick={() => change({ ...selection, IsChecked: false })}
        >
          {t('Усі покупці')}
        </Button>
        <Button
          size="compact-xs"
          variant={selection.IsChecked !== false ? 'light' : 'subtle'}
          aria-pressed={selection.IsChecked !== false}
          onClick={() => change({ ...selection, IsChecked: true })}
        >
          {t('Вибрати покупців')}
        </Button>
      </Group>
      {selection.IsChecked === false ? null : valuePicker}
    </Stack>
  ) : (
    valuePicker
  )
  const partyRole = counterpartyListRole(dataSource, selection, filterFieldOptions, analysis)
  const partyListAction = partyRole && (
    <CounterpartyFilterAction
      role={partyRole}
      selection={selection}
      dataSource={dataSource}
      dataset={dataset}
      request={request}
      onChange={change}
      from={from}
      to={to}
      analysisField={analysis && descriptor}
      lookupSourceWorld={lookupSourceWorld}
      lookupProfitReadMode={documentLookup.mode}
      disabled={documentLookup.unavailable}
      actionLabel={variant === 'row' ? t('Вибрати значення умови {position}', { position: index + 1 }) : undefined}
    />
  )

  if (variant === 'row' && request) {
    const rowConditions = conditions.filter(
      (condition) =>
        condition.Type === selection.FilterCondition.Type ||
        admittedConditions === null ||
        admittedConditions.has(condition.Type),
    )
    return (
      <ReportFilterRow
        label={t('Умова відбору {position}', { position: index + 1 })}
        selected={selected}
        onSelect={onSelect}
        toggle={
          <Checkbox
            size="xs"
            aria-label={t('Увімкнути умову {position}', { position: index + 1 })}
            checked={selection.IsChecked !== false}
            onChange={(event) => change({ ...selection, IsChecked: event.currentTarget.checked })}
          />
        }
        field={
          <ReportFilterFieldSelect
            size="xs"
            label={t('Поле')}
            searchable
            allowDeselect={false}
            data={fields}
            retainedOption={retainedOption}
            directoryFilter={directoryFilter}
            placeholder={t('Оберіть поле')}
            value={selection.SelectedField.Name ? String(selection.SelectedField.Type) : null}
            onChange={changeField}
          />
        }
        condition={
          <ReportComparisonSelect
            size="xs"
            label="Тип порівняння"
            allowDeselect={false}
            description={groupConditionsNotice(descriptor, selection.FilterCondition.Type)}
            data={rowConditions
              .filter(
                (condition) =>
                  condition.Type === selection.FilterCondition.Type ||
                  !analysisConditionUnavailableReason(descriptor, condition.Type, hierarchyStatus),
              )
              .map((condition) => ({
                value: String(condition.Type),
                label: constructorConditionLabel(condition.Type, condition.Name),
                disabled:
                  (admittedConditions !== null && !admittedConditions.has(condition.Type)) ||
                  !!analysisConditionUnavailableReason(descriptor, condition.Type, hierarchyStatus),
              }))}
            value={String(selection.FilterCondition.Type)}
            onChange={changeCondition}
          />
        }
        value={displayedValuePicker}
        action={
          <>
            {partyListAction || (
              <Tooltip label={t('Вибрати значення')}>
                <ActionIcon
                  type="button"
                  variant="default"
                  size={24}
                  disabled={!selection.SelectedField.Name}
                  aria-label={t('Вибрати значення умови {position}', { position: index + 1 })}
                  onClick={(event) => {
                    const input = event.currentTarget
                      .closest('.constructor-selection-row')
                      ?.querySelector<HTMLInputElement>(
                        '.constructor-selection-row__value input:not([type="hidden"]):not([disabled])',
                      )
                    input?.focus()
                    input?.click()
                  }}
                >
                  <Ellipsis size={14} />
                </ActionIcon>
              </Tooltip>
            )}
            <TableRowAction
              action="delete"
              label={t('Видалити умову {position}', { position: index + 1 })}
              onClick={() => onChange({ kind: 'delete', index })}
            />
          </>
        }
        error={
          selection.IsChecked !== false && (valueError || admittedConditions?.has(selection.FilterCondition.Type) === false) ? (
            <Alert color="yellow" p="xs">
              {valueError ??
                groupConditionsNotice(descriptor, selection.FilterCondition.Type) ??
                'Ця умова недоступна для вибраного поля. Виберіть доступну умову або вимкніть відбір.'}
            </Alert>
          ) : null
        }
      />
    )
  }

  return (
    <section
      className="workbook-inline-selection"
      role="group"
      aria-label={t('Умова відбору {position}', { position: index + 1 })}
    >
      <Checkbox
        aria-label={t('Увімкнути умову {position}', { position: index + 1 })}
        checked={selection.IsChecked !== false}
        onChange={(event) => change({ ...selection, IsChecked: event.currentTarget.checked })}
      />
      <div className="workbook-inline-selection__field">
        <ReportFilterFieldSelect
          label={t('Поле')}
          searchable
          allowDeselect={false}
          retainedOption={retainedOption}
          directoryFilter={directoryFilter}
          data={fields}
          placeholder={t('Оберіть поле')}
          value={selection.SelectedField.Name ? String(selection.SelectedField.Type) : null}
          renderOption={({ option }) => (
            <span
              title={
                analysis?.filters.find((field) => String(field.type) === option.value)?.unavailabilityReason ?? undefined
              }
            >
              {option.label}
            </span>
          )}
          onChange={changeField}
        />
        {analysis?.filters
          .filter(
            (field) =>
              field.available === false && selection.SelectedField.Name && field.type === selection.SelectedField.Type,
          )
          .map((field) => (
            <Text size="xs" c="dimmed" key={field.type}>
              {field.name}: {field.unavailabilityReason}
            </Text>
          ))}
      </div>
      <div className="workbook-inline-selection__condition">
        <ReportComparisonSelect
          label={t('Умова')}
          allowDeselect={false}
          description={groupConditionsNotice(descriptor, selection.FilterCondition.Type)}
          data={conditions
            .filter(
              (condition) =>
                condition.Type === selection.FilterCondition.Type ||
                !analysisConditionUnavailableReason(descriptor, condition.Type, hierarchyStatus),
            )
            .map((condition) => ({
              value: String(condition.Type),
              label: constructorConditionLabel(condition.Type, condition.Name),
              disabled:
                (admittedConditions !== null && !admittedConditions.has(condition.Type)) ||
                !!analysisConditionUnavailableReason(descriptor, condition.Type, hierarchyStatus),
            }))}
          value={String(selection.FilterCondition.Type)}
          onChange={changeCondition}
        />
      </div>
      <div className="workbook-inline-selection__value">
        {displayedValuePicker}
        {partyListAction}
      </div>
      <TableRowAction
        action="delete"
        label={t('Видалити умову {position}', { position: index + 1 })}
        onClick={() => onChange({ kind: 'delete', index })}
      />
      {valueError && selection.IsChecked !== false ? (
        <div className="workbook-inline-selection__error">
          <Alert color="yellow">{valueError}</Alert>
        </div>
      ) : null}
    </section>
  )
}

function CounterpartyFilterAction({
  role,
  selection,
  dataSource,
  dataset,
  request,
  from,
  to,
  analysisField,
  lookupSourceWorld,
  lookupProfitReadMode,
  disabled,
  actionLabel,
  onChange,
}: Pick<
  ReportSelectionsCardProps,
  'dataSource' | 'dataset' | 'request' | 'from' | 'to' | 'lookupSourceWorld' | 'lookupProfitReadMode'
> & {
  analysisField?: AnalysisFieldDescriptor | null
  role: ReportCounterpartyRole
  selection: ReportSelection
  disabled?: boolean
  actionLabel?: string
  onChange: (selection: ReportSelection) => void
}) {
  const [open, setOpen] = useState(false)
  const field = selection.SelectedField.Type
  const listCondition = analysisField
    ? analysisListCondition(selection.FilterCondition.Type, analysisField)
    : reportSelectionListCondition(dataSource, dataset, request, selection)
  const searchPage = useCallback(
    async (value: string, offset: number, signal: AbortSignal) => {
      if (analysisField) {
        const rows = await searchAnalysisValues(
          analysisHierarchy(analysisField)?.itemField ?? field,
          value,
          from,
          to,
          undefined,
          signal,
          offset,
        )
        return {
          entries: rows.map((item) => ({ Data: item.data, Name: item.name, Value: 0 })),
          hasMore:
            rows.length === REPORT_COUNTERPARTY_PAGE_SIZE &&
            offset + REPORT_COUNTERPARTY_PAGE_SIZE <= REPORT_COUNTERPARTY_LOOKUP_MAX_OFFSET,
        }
      }
      const rows = await searchCounterpartyFilterValues(
        dataSource,
        field,
        { value, offset, limit: REPORT_COUNTERPARTY_PAGE_SIZE + 1 },
        signal,
        lookupSourceWorld,
        lookupProfitReadMode,
      )
      return {
        entries: rows.slice(0, REPORT_COUNTERPARTY_PAGE_SIZE).map((row) => createSelectedValue(row, dataSource, field)),
        hasMore:
          rows.length > REPORT_COUNTERPARTY_PAGE_SIZE &&
          offset + REPORT_COUNTERPARTY_PAGE_SIZE <= REPORT_COUNTERPARTY_LOOKUP_MAX_OFFSET,
      }
    },
    [analysisField, dataSource, field, from, to, lookupSourceWorld, lookupProfitReadMode],
  )

  return (
    <>
      {actionLabel ? (
        <Tooltip label="Вибрати зі списку">
          <ActionIcon
            aria-label={actionLabel}
            type="button"
            variant="default"
            size={24}
            disabled={disabled}
            onClick={() => setOpen(true)}
          >
            <Ellipsis size={14} />
          </ActionIcon>
        </Tooltip>
      ) : (
        <Button size="compact-xs" variant="subtle" disabled={disabled} onClick={() => setOpen(true)}>
          Вибрати зі списку
        </Button>
      )}
      {open && (
        <ReportCounterpartyDirectory
          role={role}
          onClose={() => setOpen(false)}
          searchPage={searchPage}
          {...counterpartyChoiceFilter(selection, listCondition, onChange)}
        />
      )}
    </>
  )
}

export function SelectionValuePicker(props: SelectionValuePickerProps) {
  const listCondition = props.onSelectionChange
    ? reportSelectionListCondition(props.dataSource, props.dataset, props.request, props.selection)
    : undefined
  const { selection, onSelectionChange } = props
  const listSelection = useMemo(
    () => (listCondition ? { ...selection, FilterCondition: listCondition } : selection),
    [selection, listCondition],
  )
  const changeList = useCallback(
    (Values: ReportSelectedValue[]) =>
      onSelectionChange?.({
        ...selection,
        Values,
        FilterCondition: Values.length > 1 && listCondition ? listCondition : selection.FilterCondition,
      }),
    [selection, listCondition, onSelectionChange],
  )
  const pickerProps = listCondition ? { ...props, selection: listSelection, onChange: changeList } : props
  if (isNativePriceFilterField(props.dataSource, props.selection.SelectedField.Type)) {
    return <NativePriceFilterValuePicker {...pickerProps} disabled={props.lookupProfitUnavailable} />
  }
  return <LegacySelectionValuePicker {...pickerProps} />
}

function LegacySelectionValuePicker(props: SelectionValuePickerProps) {
  if (
    props.selection.SelectedField.Type === 1 &&
    [0, 1, 2, 4].includes(props.selection.FilterCondition.Type) &&
    productLookupCapability(props.dataset, props.dataSource)
  ) {
    return (
      <NativeSalesProductPicker
        dataSource={props.dataSource}
        dataset={props.dataset ?? undefined}
        selection={props.selection}
        onChange={props.onChange}
        label={props.label}
        error={props.error}
        disabled={props.lookupProfitUnavailable}
      />
    )
  }
  if (
    props.dataSource === 2 &&
    props.selection.SelectedField.Type === 1 &&
    props.dataset?.salesProductLookup !== undefined &&
    [0, 1, 2, 4].includes(props.selection.FilterCondition.Type)
  ) {
    return (
      <NativeSalesProductPicker
        dataSource={props.dataSource}
        dataset={props.dataset}
        selection={props.selection}
        onChange={props.onChange}
        label={props.label}
        error={props.error}
        disabled={props.lookupProfitUnavailable}
      />
    )
  }
  if (props.dataSource !== 46 && props.selection.SelectedField.Type === 3) {
    return (
      <CustomerGroupTopPicker
        selection={props.selection}
        label={props.label}
        disabled={props.lookupProfitUnavailable}
        error={props.error}
        onChange={props.onChange}
      />
    )
  }
  const exactField = props.selection.SelectedField.Type
  if (isCustomerGroupExactSelection(props.dataSource, exactField)) {
    return (
      <CustomerGroupExactChoicePicker
        key={exactField}
        field={exactField}
        selection={props.selection}
        label={props.label}
        disabled={props.lookupProfitUnavailable}
        error={props.error}
        onChange={props.onChange}
      />
    )
  }
  return isCustomerGroupOrganization(props.dataSource, props.selection.SelectedField.Type) ? (
    <CustomerGroupOrganizationPicker
      selection={props.selection}
      label={props.label}
      disabled={props.lookupProfitUnavailable}
      error={props.error}
      onChange={props.onChange}
    />
  ) : isCustomerGroupRegion(props.dataSource, props.selection.SelectedField.Type) ? (
    <CustomerGroupRegionPicker
      selection={props.selection}
      label={props.label}
      disabled={props.lookupProfitUnavailable}
      error={props.error}
      onChange={props.onChange}
    />
  ) : (
    <CommonSelectionValuePicker {...props} />
  )
}

function CommonSelectionValuePicker({
  request,
  dataSource,
  dataset,
  lookupProfitReadMode,
  lookupProfitUnavailable,
  lookupSourceWorld,
  error,
  from,
  label,
  selection,
  selections,
  to,
  width = 320,
  onChange,
}: SelectionValuePickerProps) {
  const { t } = useI18n()
  const [search, setSearch] = useValueState('')
  const documentLookup = salesDocumentLookupPolicy(
    dataSource,
    selection.SelectedField.Type,
    dataset,
    lookupProfitUnavailable,
    from,
    to,
  )
  const nativeSalesDocument = documentLookup.native
  const lookupUnavailable = documentLookup.unavailable
  const filterExpression = request ? requestFilterExpression(request) : undefined
  const manufacturerSupplierIds = useMemo(() => {
    if (selection.SelectedField.Type !== REPORT_FILTER_FIELD_TYPES.productManufacturer) return ''
    return chosenGoodsSuppliers(selections, filterExpression, dataSource === 2)?.join(',') ?? null
  }, [dataSource, filterExpression, selection.SelectedField.Type, selections])
  const lookupScope = JSON.stringify([
    dataSource,
    selection.SelectedField.Type,
    nativeSalesDocument,
    lookupProfitReadMode ?? null,
    lookupUnavailable === true,
    ...documentLookup.period,
    manufacturerSupplierIds,
  ])
  const [optionResult, setOptionResult] = useValueState<{ scope: string; items: ReportEntity[]; failed?: boolean }>({
    scope: '',
    items: [],
  })
  const options = optionResult.scope === lookupScope ? optionResult.items : EMPTY_LOOKUP_OPTIONS
  const lookupFailed = optionResult.scope === lookupScope && optionResult.failed === true
  const [isLoading, setLoading] = useValueState(false)
  const [docStatus, setDocStatus] = useValueState('All')
  const [docOrganisationIds, setDocOrganisationIds] = useValueState<string[]>([])
  const [docSelfSales, setDocSelfSales] = useValueState(false)
  const [organizationOptions, setOrganizationOptions] = useValueState<ReportEntity[]>([])
  const [debouncedSearch] = useDebouncedValue(search, REPORT_VALUE_SEARCH_DEBOUNCE_MS)
  const [lookupAttempt, setLookupAttempt] = useValueState(0)
  const nativeLookup =
    usesNativeReportLookup(dataSource) ||
    usesPurchaseReceiptWarehouseLookup(dataSource, selection.SelectedField.Type) ||
    usesSalesAgreementCatalogue(dataSource, selection.SelectedField.Type)
  const lookupMode = usesSharedProductTopLookup(dataSource, selection.SelectedField.Type)
    ? 'static'
    : nativeLookup || nativeSalesDocument
      ? 'search'
      : getSelectionLookupMode(selection.SelectedField.Type)
  const isSaleDocumentFilter =
    documentLookup.legacyAllowed &&
    !nativeLookup &&
    !nativeSalesDocument &&
    PERIOD_SCOPED_FILTER_FIELD_TYPES.has(selection.SelectedField.Type)
  const saleDocumentFilters = useMemo(
    () => ({
      organisationIds: docOrganisationIds.map((id) => Number(id)),
      status: docStatus,
      type: docSelfSales ? ('Self' as const) : ('All' as const),
    }),
    [docOrganisationIds, docSelfSales, docStatus],
  )
  const organizationSelectData = useMemo(
    () =>
      organizationOptions.flatMap((organization) =>
        typeof organization.Id === 'number'
          ? [{ label: getEntityDisplayName(organization), value: String(organization.Id) }]
          : [],
      ),
    [organizationOptions],
  )
  const statusSelectData = useMemo(
    () => SALE_DOCUMENT_STATUS_OPTIONS.map((option) => ({ label: t(option.label), value: option.value })),
    [t],
  )
  const normalizedSearch = lookupMode === 'search' ? debouncedSearch.trim() : ''
  const minSearchLength =
    nativeLookup || nativeSalesDocument || selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customerName
      ? 0
      : getSelectionLookupMinLength(selection.SelectedField.Type)
  const needsPeriod =
    nativeSalesDocument || isSaleDocumentFilter || (dataSource === 35 && selection.SelectedField.Type === 12)
  const dependentClientNetId = lookupMode === 'dependent' ? getDependentClientNetId(selections) : ''

  useEffect(() => {
    if (!isSaleDocumentFilter) {
      return
    }

    let cancelled = false

    async function loadOrganizations() {
      try {
        const organizations = await getReportOrganizations()
        if (!cancelled) {
          setOrganizationOptions(organizations)
        }
      } catch {
        if (!cancelled) {
          setOrganizationOptions([])
        }
      }
    }

    void loadOrganizations()

    return () => {
      cancelled = true
    }
  }, [isSaleDocumentFilter, setOrganizationOptions])

  useEffect(() => {
    if (
      lookupUnavailable ||
      !selection.SelectedField.Name ||
      lookupMode === 'manual' ||
      manufacturerSupplierIds === null
    ) {
      setOptionResult({ scope: lookupScope, items: [] })
      setLoading(false)
      return
    }

    if (lookupMode === 'search' && normalizedSearch.length < minSearchLength) {
      setOptionResult({ scope: lookupScope, items: [] })
      setLoading(false)
      return
    }

    if (lookupMode === 'dependent' && !dependentClientNetId) {
      setOptionResult({ scope: lookupScope, items: [] })
      setLoading(false)
      return
    }

    if (needsPeriod && (!from || !to)) {
      setOptionResult({ scope: lookupScope, items: [] })
      setLoading(false)
      return
    }

    let cancelled = false
    const controller = new AbortController()

    async function loadOptions() {
      setOptionResult((current) => (current.scope === lookupScope ? current : { scope: lookupScope, items: [] }))
      setLoading(true)

      try {
        const nextOptions =
          lookupMode === 'dependent'
            ? await getReportClientAgreements(dependentClientNetId)
            : await loadSelectionLookupOptions(
                dataSource,
                selection.SelectedField.Type,
                normalizedSearch,
                from,
                to,
                controller.signal,
                saleDocumentFilters,
                lookupSourceWorld,
                lookupProfitReadMode,
                nativeSalesDocument,
                manufacturerSupplierIds ? manufacturerSupplierIds.split(',').map(Number) : [],
              )

        if (!cancelled) {
          setOptionResult({ scope: lookupScope, items: nextOptions })
        }
      } catch {
        if (!cancelled) {
          setOptionResult({ scope: lookupScope, items: [], failed: true })
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadOptions()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    dataSource,
    dependentClientNetId,
    from,
    lookupAttempt,
    lookupMode,
    lookupProfitReadMode,
    lookupScope,
    lookupSourceWorld,
    lookupUnavailable,
    manufacturerSupplierIds,
    minSearchLength,
    nativeSalesDocument,
    needsPeriod,
    normalizedSearch,
    saleDocumentFilters,
    selection.SelectedField.Name,
    selection.SelectedField.Type,
    setLoading,
    setOptionResult,
    to,
  ])

  const multiple = isMultiValueReportCondition(selection.FilterCondition.Type)
  const lookupPending = isLoading || (lookupMode === 'search' && search.trim() !== normalizedSearch)
  const partyField =
    selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.supplier ||
    selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customerName ||
    (dataSource === 39 && selection.SelectedField.Type === REPORT_FILTER_FIELD_TYPES.customer)

  const entityKey = useCallback(
    (entity: ReportEntity, fallback = getEntityDisplayName(entity)) => {
      const id = partyField ? exactId(entity) : null
      return id === null ? getReportEntityKey(entity, fallback) : `party:${dataSource}:${selection.SelectedField.Type}:${id}`
    },
    [dataSource, partyField, selection.SelectedField.Type],
  )

  const selectedValueKey = useCallback(
    (value: ReportSelectedValue) =>
      entityKey(
        financialSelectionEntity(value, dataSource, selection.SelectedField.Type, nativeSalesDocument),
        value.Name,
      ),
    [dataSource, entityKey, nativeSalesDocument, selection.SelectedField.Type],
  )

  const pickerData = useMemo(
    () =>
      lookupMode === 'manual' || lookupPending
        ? EMPTY_PICKER_OPTIONS
        : options.map((entity) => ({ label: getEntityDisplayName(entity), value: entityKey(entity) })),
    [entityKey, lookupMode, lookupPending, options],
  )

  const selectedOptions = useMemo(
    () => selection.Values.map((value) => ({ value: selectedValueKey(value), label: value.Name })),
    [selectedValueKey, selection.Values],
  )

  function addEntity(entity: ReportEntity) {
    const key = entityKey(entity)

    if (!isMultiValueReportCondition(selection.FilterCondition.Type)) {
      onChange([createSelectedValue(entity, dataSource, selection.SelectedField.Type, nativeSalesDocument)])
      return
    }
    if (selection.Values.some((value) => selectedValueKey(value) === key)) return

    onChange([
      ...selection.Values,
      createSelectedValue(entity, dataSource, selection.SelectedField.Type, nativeSalesDocument),
    ])
  }

  function changeKeys(keys: string[], chosen?: string) {
    const desired = new Set(keys)
    const previous = new Set(selection.Values.map((value) => selectedValueKey(value)))
    if (chosen !== undefined) {
      const entity = mergeReportEntities([
        ...selection.Values.map((value) =>
          financialSelectionEntity(value, dataSource, selection.SelectedField.Type, nativeSalesDocument),
        ),
        ...options,
      ]).find((option) => entityKey(option) === chosen)
      if (entity) addEntity(entity)
      return
    }
    const added = options
      .filter((entity) => desired.has(entityKey(entity)) && !previous.has(entityKey(entity)))
      .map((entity) => createSelectedValue(entity, dataSource, selection.SelectedField.Type, nativeSalesDocument))
    onChange([...selection.Values.filter((value) => desired.has(selectedValueKey(value))), ...added])
  }

  if (!selection.SelectedField.Name) {
    return (
      <TextInput
        disabled
        label={label}
        placeholder={t('Спочатку оберіть поле')}
        value=""
        w={width}
      />
    )
  }

  return (
    <Stack gap={4} w={width}>
      {lookupUnavailable ? (
        <Text size="sm" c="orange" role="status">
          {t(
            'Сервер ще не підтримує довідник поточних документів GBA для цього звіту. Збережені відбори залишено; новий пошук недоступний.',
          )}
        </Text>
      ) : null}
      {isSaleDocumentFilter ? (
        <Stack gap={8}>
          <Select
            allowDeselect={false}
            data={statusSelectData}
            label={t('Статус')}
            value={docStatus}
            onChange={(value) => setDocStatus(value || 'All')}
          />
          <CheckboxMultiSelect
            data={organizationSelectData}
            label={t('Організація')}
            placeholder={t('Всі')}
            value={docOrganisationIds}
            onChange={setDocOrganisationIds}
          />
          <Switch
            checked={docSelfSales}
            label={t('Власні продажі')}
            onChange={(event) => setDocSelfSales(event.currentTarget.checked)}
          />
        </Stack>
      ) : null}
      <ReportValuePicker
        label={label}
        mode={multiple ? 'multi' : 'single'}
        search={search}
        onSearchChange={setSearch}
        data={pickerData}
        selected={selectedOptions}
        loading={lookupMode !== 'manual' && lookupPending}
        disabled={lookupUnavailable}
        remote={lookupMode === 'search'}
        error={error}
        lookupError={lookupFailed ? t(REPORT_VALUE_LOOKUP_FAILED) : undefined}
        onRetry={() => setLookupAttempt((attempt) => attempt + 1)}
        emptyMessage={
          needsPeriod && (!from || !to)
            ? t('Спочатку вкажіть коректний період')
            : lookupMode === 'search' && normalizedSearch.length < minSearchLength
              ? t(minSearchLength > 1 ? 'Введіть мінімум 2 символи' : 'Почніть вводити назву')
              : lookupMode === 'dependent' && !dependentClientNetId
                ? t('Спочатку оберіть клієнта')
                : undefined
        }
        onAddText={lookupMode === 'manual' ? (text) => addEntity({ Name: text, Value: text }) : undefined}
        onChange={changeKeys}
      />
    </Stack>
  )
}
