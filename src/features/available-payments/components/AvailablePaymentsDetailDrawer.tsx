import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { CircleAlert, GitMerge, Info, Save } from 'lucide-react'
import { useMemo } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { AccountingCashFlowHeadItem } from '../../accounting-cash-flow/types'
import {
  type AvailablePaymentsDetailDrawerModel,
  useAvailablePaymentsDetailDrawerModel,
} from '../hooks/useAvailablePaymentsDetailDrawerModel'
import { getAvailablePaymentMergeError } from '../models/availablePaymentMerge'
import { getAvailablePaymentSelectionError, validateAvailablePaymentSelection } from '../models/availablePaymentSelection'
import { validateAvailablePaymentMerge } from '../models/availablePaymentMerge'
import type { AvailablePaymentTaskModel } from '../types'
import { AvailablePaymentOutcomeForm } from './AvailablePaymentOutcomeForm'
import {
  AvailablePaymentCashFlowDetailDrawer,
  CashFlowTab,
  InvoiceTab,
  PaymentTab,
  RedirectToSourceButton,
  TaskStatusBadge,
  TransferTab,
} from './AvailablePaymentTaskTabs'
import {
  type AvailablePaymentsDetailDrawerProps,
  type CashFlowFilters,
  type CashFlowState,
  COMPACT_TABLE_DEFAULT_LAYOUT,
  createDefaultCashFlowFilters,
  displayValue,
  formatAmount,
  getModelPaymentAmount,
  getTaskDetailTabLabel,
  getTaskDetailTabs,
  type OutcomeOpenOptions,
  resolveTaskDetailTab,
  type TaskDetailTab,
} from './availablePaymentDetailHelpers'
import './available-payments-detail-drawer.css'

export function AvailablePaymentsDetailDrawer(props: AvailablePaymentsDetailDrawerProps) {
  const model = useAvailablePaymentsDetailDrawerModel(props)

  return <AvailablePaymentsDetailDrawerView model={model} />
}

function AvailablePaymentsDetailDrawerView({ model }: { model: AvailablePaymentsDetailDrawerModel }) {
  const { t } = useI18n()
  const {
    activeTabs,
    canCreateMovement,
    canCreateOutcome,
    canMarkTaskAvailable,
    canMergeTasks,
    canOpenCashFlow,
    cashFlowFiltersByTaskId,
    cashFlows,
    confirmCloseOutcomeOpen,
    error,
    filesByTaskId,
    filteredRegisters,
    form,
    group,
    isLoadingDictionaries,
    isSaving,
    markedModels,
    markedTaskIds,
    models,
    movements,
    outcomeModels,
    registers,
    selectedCashFlowItem,
    selectedMovement,
    selectedOrganization,
    selectedRegister,
    title,
    closeOutcomeForm,
    confirmDrawerClose,
    handleCashFlowFiltersChange,
    handleCashFlowRowClick,
    handleCashFlowTab,
    handleCreateOutcome,
    handleCreateMovement,
    handleMovementSearchChange,
    handleMergeMarked,
    handleMoveToDone,
    handleRedirectToSource,
    onClearMarked,
    onFilesChanged,
    onToggleMarked,
    openOutcomeForm,
    requestDrawerClose,
    setConfirmCloseOutcomeOpen,
    setSelectedCashFlowItem,
    updateForm,
  } = model

  return (
    <AppDrawer
      className="app-compact-form"
      opened={Boolean(group) || outcomeModels.length > 0}
      position="right"
      size="full"
      title={title}
      onClose={requestDrawerClose}
      footer={
        outcomeModels.length > 0 && canCreateOutcome ? (
          <Group gap="xs">
            <Button color="gray" disabled={isSaving} type="button" variant="light" onClick={closeOutcomeForm}>
              {t('Скасувати')}
            </Button>
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={isLoadingDictionaries}
              form="available-payment-outcome-form"
              leftSection={<Save size={16} />}
              loading={isSaving}
              type="submit"
            >
              {t('Створити')}
            </Button>
          </Group>
        ) : null
      }
    >
      <Stack gap="md">
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {group && (
          models.length === 0 ? (
            <Text c="dimmed" size="sm">
              {t('Платіжних задач не знайдено')}
            </Text>
          ) : (
            <AvailablePaymentTaskList
              activeTabs={activeTabs}
              canCreateOutcome={canCreateOutcome}
              canMarkTaskAvailable={canMarkTaskAvailable}
              canMergeTasks={canMergeTasks}
              canOpenCashFlow={canOpenCashFlow}
              cashFlowFiltersByTaskId={cashFlowFiltersByTaskId}
              cashFlows={cashFlows}
              filesByTaskId={filesByTaskId}
              isSaving={isSaving}
              markedModels={markedModels}
              markedTaskIds={markedTaskIds}
              models={models}
              onCashFlowTab={handleCashFlowTab}
              onCashFlowFiltersChange={handleCashFlowFiltersChange}
              onCashFlowRowClick={handleCashFlowRowClick}
              onClearMarked={onClearMarked}
              onCreateOutcome={openOutcomeForm}
              onFilesChanged={onFilesChanged}
              onMergeMarked={handleMergeMarked}
              onMoveToDone={handleMoveToDone}
              onRedirectToSource={handleRedirectToSource}
              onToggleMarked={onToggleMarked}
            />
          )
        )}

        {outcomeModels.length > 0 && canCreateOutcome && (
          <AvailablePaymentOutcomeForm
            canCreateMovement={canCreateMovement}
            filteredRegisters={filteredRegisters}
            form={form}
            isLoadingDictionaries={isLoadingDictionaries}
            isSaving={isSaving}
            movements={movements}
            outcomeModels={outcomeModels}
            registers={registers}
            selectedMovement={selectedMovement}
            selectedOrganization={selectedOrganization}
            selectedRegister={selectedRegister}
            onCreateMovement={handleCreateMovement}
            onMovementSearchChange={handleMovementSearchChange}
            onSubmit={handleCreateOutcome}
            updateForm={updateForm}
          />
        )}

        <AppModal
          className="app-compact-form"
          centered
          opened={confirmCloseOutcomeOpen}
          title={t('Є незбережені зміни')}
          onClose={() => {
            if (!isSaving) {
              setConfirmCloseOutcomeOpen(false)
            }
          }}
        >
          <Stack gap="md">
            <Text>{t('Якщо закрити вікно, дані видаткового ордера не будуть збережені.')}</Text>
            <AppModalFooter>
              <Button color="gray" disabled={isSaving} variant="default" onClick={() => setConfirmCloseOutcomeOpen(false)}>
                {t('Залишитися')}
              </Button>
              <Button color="red" disabled={isSaving} onClick={confirmDrawerClose}>
                {t('Закрити без збереження')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>

        {canOpenCashFlow && (
          <AvailablePaymentCashFlowDetailDrawer
            item={selectedCashFlowItem}
            onClose={() => setSelectedCashFlowItem(null)}
          />
        )}
      </Stack>
    </AppDrawer>
  )
}

function AvailablePaymentTaskList({
  activeTabs,
  canCreateOutcome,
  canMarkTaskAvailable,
  canMergeTasks,
  canOpenCashFlow,
  cashFlowFiltersByTaskId,
  cashFlows,
  filesByTaskId,
  isSaving,
  markedModels,
  markedTaskIds,
  models,
  onCashFlowTab,
  onCashFlowFiltersChange,
  onCashFlowRowClick,
  onClearMarked,
  onCreateOutcome,
  onFilesChanged,
  onMergeMarked,
  onMoveToDone,
  onRedirectToSource,
  onToggleMarked,
}: {
  activeTabs: Record<string, TaskDetailTab>
  canCreateOutcome: boolean
  canMarkTaskAvailable: boolean
  canMergeTasks: boolean
  canOpenCashFlow: boolean
  cashFlowFiltersByTaskId: Record<string, CashFlowFilters>
  cashFlows: Record<string, CashFlowState>
  filesByTaskId: Record<string, File[]>
  isSaving: boolean
  markedModels: AvailablePaymentTaskModel[]
  markedTaskIds: string[]
  models: AvailablePaymentTaskModel[]
  onCashFlowTab: (model: AvailablePaymentTaskModel, tab: string | null) => Promise<void>
  onCashFlowFiltersChange: (model: AvailablePaymentTaskModel, filters: CashFlowFilters) => void
  onCashFlowRowClick: (item: AccountingCashFlowHeadItem) => void
  onClearMarked: () => void
  onCreateOutcome: (models: AvailablePaymentTaskModel[], options?: OutcomeOpenOptions) => void
  onFilesChanged: (taskId: string, files: File[]) => void
  onMergeMarked: (models: AvailablePaymentTaskModel[]) => Promise<void>
  onMoveToDone: (model: AvailablePaymentTaskModel) => Promise<void>
  onRedirectToSource: (model: AvailablePaymentTaskModel) => void
  onToggleMarked: (model: AvailablePaymentTaskModel) => void
}) {
  const { t } = useI18n()
  const markedTaskIdSet = useMemo(() => new Set(markedTaskIds), [markedTaskIds])
  const canSelectTasks = canCreateOutcome || canMergeTasks
  const markedSelectionError = markedModels.length > 0 ? validateAvailablePaymentSelection(markedModels, t) : null
  const markedMergeError = markedModels.length > 0 ? validateAvailablePaymentMerge(markedModels, t) : null
  const columns = useMemo<DataTableColumn<AvailablePaymentTaskModel>[]>(
    () => {
      const nextColumns: DataTableColumn<AvailablePaymentTaskModel>[] = [
        {
          id: 'selection',
          header: '',
          width: 52,
          minWidth: 52,
          maxWidth: 52,
          align: 'center',
          enableHiding: false,
          enablePinning: false,
          enableReorder: false,
          enableResizing: false,
          cell: (taskModel) => {
            const isMarked = markedTaskIdSet.has(taskModel.id)
            const paymentSelectionError = isMarked
              ? null
              : getAvailablePaymentSelectionError(markedModels, taskModel, t)
            const mergeSelectionError = isMarked
              ? null
              : getAvailablePaymentMergeError(markedModels, taskModel, t)
            const selectionError = paymentSelectionError && mergeSelectionError
              ? `${paymentSelectionError}. ${mergeSelectionError}`
              : null

            return (
              <Tooltip disabled={!selectionError} label={selectionError}>
                <span className="available-payment-task-list__checkbox">
                  <Checkbox
                    checked={isMarked}
                    aria-label={t('Вибрати платіжну задачу')}
                    disabled={isSaving || Boolean(selectionError)}
                    onChange={() => onToggleMarked(taskModel)}
                  />
                </span>
              </Tooltip>
            )
          },
        },
        {
          id: 'name',
          header: t('Контрагент'),
          accessor: (taskModel) => taskModel.organizationName,
          minWidth: 320,
          cell: (taskModel) => (
            <div className="available-payment-task-list__identity">
              <span
                className="available-payment-task-list__name"
                title={taskModel.organizationName || t('Назва')}
              >
                {taskModel.organizationName || t('Назва')}
              </span>
              <div className="available-payment-task-list__badge-row">
                <TaskStatusBadge task={taskModel.task} />
              </div>
            </div>
          ),
        },
        {
          id: 'text',
          header: t('Документ / товар'),
          accessor: (taskModel) => taskModel.serviceName,
          minWidth: 420,
          fill: true,
          cell: (taskModel) => {
            const serviceNumber = taskModel.serviceNumber ? displayValue(taskModel.serviceNumber) : ''
            const taskText = taskModel.serviceName

            return (
              <div className="available-payment-task-list__identity">
                <span
                  className="available-payment-task-list__name"
                  title={taskText}
                >
                  {taskText}
                </span>
                {serviceNumber && (
                  <Badge
                    className="app-role-pill is-gray available-payment-task-list__product"
                    size="xs"
                    title={serviceNumber}
                    variant="light"
                  >
                    {serviceNumber}
                  </Badge>
                )}
              </div>
            )
          },
        },
        {
          id: 'amount',
          header: t('Сума'),
          accessor: (taskModel) => getModelPaymentAmount(taskModel),
          width: 170,
          minWidth: 150,
          align: 'right',
          cell: (taskModel) => (
            <div className="available-payment-task-list__amount">
              <span className="app-money">{formatAmount(getModelPaymentAmount(taskModel))}</span>
              <span className="app-money-meta">{taskModel.currencyCode}</span>
            </div>
          ),
        },
        {
          id: 'actions',
          header: '',
          width: 52,
          minWidth: 52,
          maxWidth: 52,
          align: 'right',
          rowActions: true,
          enableHiding: false,
          enableReorder: false,
          enableResizing: false,
          cell: (taskModel) => (
            <RedirectToSourceButton model={taskModel} onRedirectToSource={onRedirectToSource} />
          ),
        },
      ]

      return canSelectTasks
        ? nextColumns
        : nextColumns.filter((column) => column.id !== 'selection')
    },
    [
      canSelectTasks,
      isSaving,
      markedModels,
      markedTaskIdSet,
      onRedirectToSource,
      onToggleMarked,
      t,
    ],
  )

  return (
    <Stack className="available-payment-task-list" gap="sm">
      {markedModels.length > 0 && canSelectTasks && (
        <div className="available-payment-task-list__selection">
          <Group gap="sm" justify="space-between" wrap="wrap">
            <Group gap="xs">
              <Info aria-hidden="true" size={16} />
              <Text className="available-payment-task-list__selection-label" size="sm">
                {t('Вибрано платіжних задач')}: {markedModels.length}
              </Text>
            </Group>
            <Group gap="xs" wrap="wrap">
              {canCreateOutcome && (
                <Tooltip disabled={!markedSelectionError} label={markedSelectionError}>
                  <span>
                    <Button
                      color={CREATE_ACTION_COLOR}
                      disabled={isSaving || Boolean(markedSelectionError)}
                      size="xs"
                      onClick={() => onCreateOutcome(markedModels, { requireDocuments: false })}
                    >
                      {t('Створити видатковий')}
                    </Button>
                  </span>
                </Tooltip>
              )}
              {canMergeTasks && (
                <Tooltip disabled={!markedMergeError} label={markedMergeError}>
                  <span>
                    <Button
                      disabled={isSaving || Boolean(markedMergeError)}
                      leftSection={<GitMerge size={15} />}
                      size="xs"
                      variant="default"
                      onClick={() => void onMergeMarked(markedModels)}
                    >
                      {t('Об’єднати задачі')}
                    </Button>
                  </span>
                </Tooltip>
              )}
              <Button color="gray" disabled={isSaving} size="xs" variant="subtle" onClick={onClearMarked}>
                {t('Очистити')}
              </Button>
            </Group>
          </Group>
        </div>
      )}

      <DataTable
        columns={columns}
        data={models}
        defaultLayout={COMPACT_TABLE_DEFAULT_LAYOUT}
        expandColumnLabels={{
          collapseRow: t('Згорнути деталі'),
          expandRow: t('Розгорнути деталі'),
        }}
        footer={<AvailablePaymentTaskListFooter models={models} />}
        getRowId={(taskModel) => taskModel.id}
        layoutVersion={2}
        maxHeight="calc(100vh - 160px)"
        minWidth={760}
        showDensityToggle={false}
        showLayoutControls={false}
        tableId="available-payments-detail-tasks"
        renderExpandedRow={(taskModel) => (
          <AvailablePaymentTaskDetails
            activeTab={resolveTaskDetailTab(
              taskModel,
              activeTabs[taskModel.id],
              canOpenCashFlow,
              canCreateOutcome || canMarkTaskAvailable,
            )}
            canCreateOutcome={canCreateOutcome}
            canMarkTaskAvailable={canMarkTaskAvailable}
            canOpenCashFlow={canOpenCashFlow}
            cashFlowFilters={cashFlowFiltersByTaskId[taskModel.id] || createDefaultCashFlowFilters()}
            cashFlowState={cashFlows[taskModel.id]}
            files={filesByTaskId[taskModel.id] || []}
            isSaving={isSaving}
            model={taskModel}
            onCashFlowFiltersChange={(filters) => onCashFlowFiltersChange(taskModel, filters)}
            onCashFlowRowClick={onCashFlowRowClick}
            onCreateOutcome={() => onCreateOutcome([taskModel])}
            onFilesChanged={(files) => onFilesChanged(taskModel.id, files)}
            onMoveToDone={() => void onMoveToDone(taskModel)}
            onTabChange={(tab) => void onCashFlowTab(taskModel, tab)}
          />
        )}
      />
    </Stack>
  )
}

function AvailablePaymentTaskDetails({
  activeTab,
  canCreateOutcome,
  canMarkTaskAvailable,
  canOpenCashFlow,
  cashFlowFilters,
  cashFlowState,
  files,
  isSaving,
  model,
  onCashFlowFiltersChange,
  onCashFlowRowClick,
  onCreateOutcome,
  onFilesChanged,
  onMoveToDone,
  onTabChange,
}: {
  activeTab: TaskDetailTab
  canCreateOutcome: boolean
  canMarkTaskAvailable: boolean
  canOpenCashFlow: boolean
  cashFlowFilters: CashFlowFilters
  cashFlowState?: CashFlowState
  files: File[]
  isSaving: boolean
  model: AvailablePaymentTaskModel
  onCashFlowFiltersChange: (filters: CashFlowFilters) => void
  onCashFlowRowClick: (item: AccountingCashFlowHeadItem) => void
  onCreateOutcome: () => void
  onFilesChanged: (files: File[]) => void
  onMoveToDone: () => void
  onTabChange: (tab: TaskDetailTab) => void
}) {
  const { t } = useI18n()
  const tabs = getTaskDetailTabs(
    model,
    canOpenCashFlow,
    canCreateOutcome || canMarkTaskAvailable,
  )

  return (
    <div className="available-payment-task-details">
      <div
        aria-label={t('Розділи платіжної задачі')}
        className="pill-tabs"
        role="tablist"
      >
        {tabs.map((tab) => (
          <button
            key={tab}
            aria-selected={activeTab === tab}
            className={`pill-tab${activeTab === tab ? ' is-active' : ''}`}
            role="tab"
            type="button"
            onClick={() => onTabChange(tab)}
          >
            {getTaskDetailTabLabel(tab, t)}
          </button>
        ))}
      </div>

      <div className="available-payment-task-details__content">
        {model.isUnsupported && (
          <Alert color="orange" icon={<CircleAlert size={18} />} variant="light">
            {t(
              'Немає підтриманого джерела для цієї платіжної задачі. Створення видаткового ордера заблоковано.',
            )}
          </Alert>
        )}

        {activeTab === 'invoice' && <InvoiceTab model={model} />}
        {activeTab === 'cash-flow' && (
          <CashFlowTab
            filters={cashFlowFilters}
            state={cashFlowState}
            onFiltersChange={onCashFlowFiltersChange}
            onRowClick={onCashFlowRowClick}
          />
        )}
        {activeTab === 'payment' && (
          <PaymentTab
            canCreateOutcome={canCreateOutcome}
            canMarkTaskAvailable={canMarkTaskAvailable}
            files={files}
            isSaving={isSaving}
            model={model}
            onCreateOutcome={onCreateOutcome}
            onFilesChanged={onFilesChanged}
            onMoveToDone={onMoveToDone}
          />
        )}
        {activeTab === 'transfer' && <TransferTab model={model} />}
      </div>
    </div>
  )
}

function AvailablePaymentTaskListFooter({ models }: { models: AvailablePaymentTaskModel[] }) {
  const { t } = useI18n()
  const totals = Array.from(
    models.reduce((result, model) => {
      const currency = model.currencyCode || ''
      result.set(currency, (result.get(currency) || 0) + getModelPaymentAmount(model))
      return result
    }, new Map<string, number>()),
  )

  return (
    <Group className="available-payment-task-list__footer" gap="xs" justify="flex-end" wrap="nowrap">
      <Badge className="app-role-pill is-gray" size="xs" variant="light">
        {t('Всього')}: {models.length}
      </Badge>
      {totals.map(([currency, amount]) => (
        <Badge key={currency || 'total'} className="app-role-pill is-gray" size="xs" variant="light">
          <span className="app-money">{formatAmount(amount)} {currency}</span>
        </Badge>
      ))}
    </Group>
  )
}
