import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { lazy, Suspense, useState } from 'react'
import { Button, Group, Stack, Text } from '@mantine/core'
import { Plus } from 'lucide-react'
import { formatLocalDateTime } from '../../../shared/date/dateTime'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { useAuth } from '../../auth/useAuth'
import type {
  CalculateMergedServiceInvoiceItem,
  MergedService,
  NewMergedServiceFormValues,
  ProtocolDetail,
  SupplyExtraChargeType,
  SupplyInformationTask,
  SupplyInvoice,
  SupplyInvoiceMergedService,
  SupplyPaymentTask,
} from '../detailTypes'
import type { MergedServiceEditFiles } from './MergedServiceEditCard'
import { MergedServiceViewCard } from './MergedServiceViewCard'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'

const LazyAssignInvoicesToMergedServicePanel = lazy(() =>
  import('./AssignInvoicesToMergedServicePanel').then((module) => ({
    default: module.AssignInvoicesToMergedServicePanel,
  })),
)
const LazyCalculateMergedServicesPanel = lazy(() =>
  import('./CalculateMergedServicesPanel').then((module) => ({
    default: module.CalculateMergedServicesPanel,
  })),
)
const LazyMergedServiceEditCard = lazy(() =>
  import('./MergedServiceEditCard').then((module) => ({
    default: module.MergedServiceEditCard,
  })),
)
const LazyNewMergedServiceForm = lazy(() =>
  import('./NewMergedServiceForm').then((module) => ({
    default: module.NewMergedServiceForm,
  })),
)

const ADD_MERGED_SERVICE_PERMISSION = PermissionKeys.ProductDeliveryProtocols.UnifiedService.Create
const EDIT_MERGED_SERVICE_PERMISSION = PermissionKeys.ProductDeliveryProtocols.UnifiedService.Edit
const CALCULATE_MERGED_SERVICE_PERMISSION = PermissionKeys.ProductDeliveryProtocols.UnifiedService.Calculate
const ASSIGN_INVOICES_PERMISSION = PermissionKeys.ProductDeliveryProtocols.UnifiedService.AddInvoice
const DELETE_MERGED_SERVICE_PERMISSION = PermissionKeys.ProductDeliveryProtocols.UnifiedService.Delete

export type SaveMergedServicePayload = {
  files: {
    accountDocuments?: File[]
    accountingTaskDocuments?: File[]
    actDocuments?: File[]
    documents?: File[]
    taskDocuments?: File[]
  }
  service: MergedService
}

export type CalculateMergedServicePayload = {
  extraChargeType: SupplyExtraChargeType
  invoices: SupplyInvoiceMergedService[]
  isAuto: boolean
  serviceNetId: string
}

function buildServiceFromForm(values: NewMergedServiceFormValues): MergedService {
  const service: MergedService = {
    AccountingGrossPrice: Number(values.grossPriceAccounting) || 0,
    AccountingVatPercent: Number(values.percentAccounting) || 0,
    ConsumableProduct: values.consumableProduct,
    FromDate: values.fromDate ? formatLocalDateTime(values.fromDate) : undefined,
    GrossPrice: Number(values.grossPrice) || 0,
    IsIncludeAccountingValue: values.isIncludeAccountingValue,
    Name: values.name,
    Number: values.invoiceNumber,
    SupplyOrganization: values.supplyOrganization,
    SupplyOrganizationAgreement: values.agreement,
    VatPercent: Number(values.percent) || 0,
  }

  if (values.exchangeRate && Number(values.exchangeRate) > 0) {
    service.ExchangeRate = Number(values.exchangeRate)
  }

  if (values.accountingExchangeRate && Number(values.accountingExchangeRate) > 0) {
    service.AccountingExchangeRate = Number(values.accountingExchangeRate)
  }

  if (values.isSupplyInformationTask) {
    const informationTask: SupplyInformationTask = {
      Comment: values.supplyInformationTaskComment || values.comment,
      FromDate: values.payToDate ? formatLocalDateTime(values.payToDate) : undefined,
      GrossPrice: Number(values.supplyInformationTaskGrossPrice) || 0,
      User: values.supplyInformationTaskUser,
    }
    service.SupplyInformationTask = informationTask
    service.AccountingSupplyCostsWithinCountry = Number(values.supplyInformationTaskGrossPrice) || 0
  }

  if (Number(values.grossPrice) > 0) {
    service.ActProvidingService = {}
  }

  if (Number(values.grossPriceAccounting) > 0 && values.actDocuments.length > 0) {
    service.AccountingActProvidingService = {}
  }

  if (values.createTask) {
    const task: SupplyPaymentTask = {
      Comment: values.taskComment || values.comment,
      PayToDate: values.taskPayToDate ? formatLocalDateTime(values.taskPayToDate) : undefined,
      SupplyPaymentTaskDocuments: [],
      User: values.taskUser,
    }
    service.SupplyPaymentTask = task
  }

  if (values.createAccountingTask) {
    const accountingTask: SupplyPaymentTask = {
      Comment: values.accountingTaskComment || values.comment,
      PayToDate: values.accountingTaskPayToDate ? formatLocalDateTime(values.accountingTaskPayToDate) : undefined,
      SupplyPaymentTaskDocuments: [],
      User: values.accountingTaskUser,
    }
    service.AccountingPaymentTask = accountingTask
  }

  return service
}

export function MergedServicesSection({
  protocol,
  canEdit,
  isSaving,
  onAssignServiceInvoices,
  onCalculate,
  onRemoveService,
  onSaveService,
}: {
  canEdit: boolean
  isSaving: boolean
  onAssignServiceInvoices: (service: MergedService, invoices: SupplyInvoice[]) => Promise<void>
  onCalculate: (payload: CalculateMergedServicePayload) => Promise<MergedService | null>
  onRemoveService: (service: MergedService) => Promise<void>
  onSaveService: (payload: SaveMergedServicePayload) => Promise<void>
  protocol: ProtocolDetail
}) {
  const runActionOnce = useSingleFlight()
  const [actionsTarget, setActionsTarget] = useState<HTMLDivElement | null>(null)
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const [isNewOpen, setNewOpen] = useValueState(false)
  const [editService, setEditService] = useValueState<MergedService | null>(null)
  const [calculateService, setCalculateService] = useValueState<MergedService | null>(null)
  const [assignService, setAssignService] = useValueState<MergedService | null>(null)
  const [removeTarget, setRemoveTarget] = useValueState<MergedService | null>(null)

  const services = protocol.MergedServices || []
  const canAddService = canEdit && hasPermission(ADD_MERGED_SERVICE_PERMISSION)
  const canEditService = canEdit && hasPermission(EDIT_MERGED_SERVICE_PERMISSION)
  const canCalculateService = canEdit && hasPermission(CALCULATE_MERGED_SERVICE_PERMISSION)
  const canAssignInvoices = canEdit && hasPermission(ASSIGN_INVOICES_PERMISSION)
  const canDeleteService = canEdit && hasPermission(DELETE_MERGED_SERVICE_PERMISSION)

  async function handleNewSubmit(values: NewMergedServiceFormValues) {
    return runActionOnce('handleNewSubmit', async () => {
      if (!canAddService) {
        return
      }

      try {
        await onSaveService({
          files: {
            accountDocuments: values.accountDocuments,
            accountingTaskDocuments: values.accountingTaskFiles,
            actDocuments: values.actDocuments,
            documents: values.files,
            taskDocuments: values.taskFiles,
          },
          service: buildServiceFromForm(values),
        })
        setNewOpen(false)
      } catch {
        // Parent reports API errors; keep the form open for correction/retry.
      }
    })
  }

  async function handleEditSave(service: MergedService, files: MergedServiceEditFiles) {
    return runActionOnce('handleEditSave', async () => {
      if (!canEditService) {
        return
      }

      try {
        await onSaveService({
          files: {
            accountDocuments: files.accountDocuments,
            accountingTaskDocuments: files.accountingTaskDocuments,
            actDocuments: files.actDocuments,
            documents: files.files,
            taskDocuments: files.taskDocuments,
          },
          service,
        })
        setEditService(null)
      } catch {
        // Parent reports API errors; keep edited values.
      }
    })
  }

  async function handleCalculate(payload: {
    extraChargeType: SupplyExtraChargeType
    isAuto: boolean
    items: CalculateMergedServiceInvoiceItem[]
  }) {
    if (!canCalculateService || !calculateService?.NetUid) {
      return null
    }

    try {
      const updatedService = await onCalculate({
        extraChargeType: payload.extraChargeType,
        invoices: payload.items.map((item) => ({
          ...item.entity,
          AccountingValue: Number(item.accountingValue) || 0,
          Value: Number(item.value) || 0,
        })),
        isAuto: payload.isAuto,
        serviceNetId: calculateService.NetUid,
      })

      if (updatedService) {
        setCalculateService(updatedService)
      }

      return updatedService
    } catch {
      // Parent reports API errors; keep the modal open with the last confirmed values.
      return null
    }
  }

  async function handleAssign(invoices: SupplyInvoice[]) {
    return runActionOnce('handleAssign', async () => {
      if (!canAssignInvoices || !assignService) {
        return
      }

      try {
        await onAssignServiceInvoices(assignService, invoices)
        setAssignService(null)
      } catch {
        // Parent reports API errors; keep selected invoices.
      }
    })
  }

  async function handleRemoveConfirm() {
    return runActionOnce('handleRemoveConfirm', async () => {
      if (!canDeleteService || !removeTarget) {
        return
      }

      try {
        await onRemoveService(removeTarget)
        setRemoveTarget(null)
      } catch {
        // Parent reports API errors; keep confirmation open.
      }
    })
  }

  return (
    <Stack gap="md">
      <Group justify="space-between" align="center">
        <Text className="app-section-title" fw={600} size="sm">
          {t('Об’єднані сервіси')}
        </Text>
        <Group gap="sm">
          {services.length === 1 && <div ref={setActionsTarget} />}
        {canAddService && (
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={isSaving}
            leftSection={<Plus size={16} />}
            onClick={() => setNewOpen(true)}
          >
            {t('Додати')}
          </Button>
        )}
        </Group>
      </Group>

      {services.length === 0 ? (
        <Text c="dimmed" size="sm">
          {t('Об’єднані сервіси')}: 0
        </Text>
      ) : (
        <Stack gap="md">
          {services.map((service) => (
            <MergedServiceViewCard
              key={service.NetUid}
              actionsTarget={services.length === 1 ? actionsTarget : undefined}
              canEdit={canEdit}
              isSaving={isSaving}
              service={service}
              onAssignInvoices={() => setAssignService(service)}
              onCalculate={() => setCalculateService(service)}
              onEdit={() => setEditService(service)}
              onRemove={() => setRemoveTarget(service)}
            />
          ))}
        </Stack>
      )}

      {isNewOpen && canAddService ? (
        <Suspense fallback={null}>
          <LazyNewMergedServiceForm
            isSaving={isSaving}
            opened
            onClose={() => {
              if (!isSaving) {
                setNewOpen(false)
              }
            }}
            onSubmit={handleNewSubmit}
          />
        </Suspense>
      ) : null}

      {editService && canEditService ? (
        <Suspense fallback={null}>
          <LazyMergedServiceEditCard
            isSaving={isSaving}
            opened
            service={editService}
            onClose={() => {
              if (!isSaving) {
                setEditService(null)
              }
            }}
            onSave={handleEditSave}
          />
        </Suspense>
      ) : null}

      {calculateService && canCalculateService ? (
        <Suspense fallback={null}>
          <LazyCalculateMergedServicesPanel
            isSaving={isSaving}
            opened
            service={calculateService}
            onClose={() => {
              if (!isSaving) {
                setCalculateService(null)
              }
            }}
            onSubmit={handleCalculate}
          />
        </Suspense>
      ) : null}

      {assignService && canAssignInvoices ? (
        <Suspense fallback={null}>
          <LazyAssignInvoicesToMergedServicePanel
            isSaving={isSaving}
            opened
            service={assignService}
            onAssign={handleAssign}
            onClose={() => {
              if (!isSaving) {
                setAssignService(null)
              }
            }}
          />
        </Suspense>
      ) : null}

      {removeTarget && canDeleteService ? (
        <AppModal
          centered
          opened
          title={t('Видалити')}
          onClose={() => {
            if (!isSaving) {
              setRemoveTarget(null)
            }
          }}
        >
          <Stack className="app-compact-form" gap="md">
            <Text size="sm">{t('Ви впевнені, що хочете видалити?')}</Text>
            <AppModalFooter>
              <Button disabled={isSaving} variant="default" onClick={() => setRemoveTarget(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" disabled={isSaving} loading={isSaving} onClick={handleRemoveConfirm}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </Stack>
  )
}
