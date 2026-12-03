import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Switch,
  Text,
} from '@mantine/core'
import {
  BookUser,
  Building2,
  ChartBar,
  Check,
  ChevronRight,
  CircleAlert,
  CircleDot,
  FileText,
  Gauge,
  Globe,
  Info,
  Landmark,
  Network,
  Pencil,
  Save,
  Sparkles,
  Star,
  Tag,
  Target,
  Trash2,
  Users,
  type LucideProps,
} from 'lucide-react'
import { type ComponentType, type FormEvent, lazy, Suspense } from 'react'
import { AiFeatureBadge } from '../../../shared/ai/AiFeatureBadge'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { mutateClientIdentityForStructure } from '../api/clientsApi'
import type { ClientFolderTree } from '../clientFolderTree'
import {
  getClientIdentityAttentionMessage,
  getClientIdentityAttentionTitle,
} from '../clientIdentityAttentionMessage'
import type { useClientFormLookups } from '../hooks/useClientFormLookups'
import type {
  Client,
  ClientCommercialStructure,
  ClientContractDocument,
  ClientIdentityAttentionSummary,
  Currency,
  Manager,
  Region,
} from '../types'
import {
  type EditStep,
  formatFolderClientLabel,
  getClientDisplayName,
  isRootSharedEditStep,
  type SetClientBankField,
  type SetClientField,
} from '../utils/clientEditHelpers'
import { ClientFolderTreeNav } from './ClientFolderTreeNav'
import { EditStepContent } from './ClientEditStepContent'
import type { ClientFormRole } from './form/GeneralInfoFields'
import type { ClientFormErrors } from './form/validateClientForm'
import type { DiscountsTreeDraft } from './pricing/DiscountsTree'

const ClientCommercialStructureView = lazy(() =>
  import('./structure/ClientCommercialStructureView').then((module) => ({
    default: module.ClientCommercialStructureView,
  })),
)

// Per-step icon for the edit-sheet side nav (Roles-style numbered list).
const STEP_ICON: Record<string, ComponentType<LucideProps>> = {
  'general-information': Info,
  'contact-information': BookUser,
  pricing: Tag,
  analysts: ChartBar,
  agreements: FileText,
  'structural-units': Building2,
  subclients: Users,
  recommendations: Sparkles,
  sales: ChartBar,
  'perfect-client': Target,
  'client-types': Network,
  'e-commerce': Globe,
  'most-purchased-products': Star,
  solvency: Gauge,
  'bank-details': Landmark,
}

export function ClientIdentityAttentionBanner({
  attention,
  onClose,
}: {
  attention: ClientIdentityAttentionSummary
  onClose: () => void
}) {
  const { t } = useI18n()
  const color = attention.AttentionLevel === 'critical' ? 'red' : 'orange'
  const title = getClientIdentityAttentionTitle(attention, t)

  return (
    <Alert
      closeButtonLabel={t('Закрити повідомлення')}
      color={color}
      icon={<CircleAlert size={18} />}
      title={title}
      variant="light"
      withCloseButton
      onClose={onClose}
    >
      <Text size="sm">
        {getClientIdentityAttentionMessage(attention, t)}
      </Text>
    </Alert>
  )
}

export function ClientEditActions({
  canEdit,
  canDelete,
  client,
  isDeleting,
  isSaving,
  sourceManaged,
  sourceOverrideEnabled,
  onDelete,
  onEnableSourceOverride,
}: {
  canEdit: boolean
  canDelete: boolean
  client: Client | null
  isDeleting: boolean
  isSaving: boolean
  sourceManaged: boolean
  sourceOverrideEnabled: boolean
  onDelete: () => void
  onEnableSourceOverride: () => void
}) {
  const { t } = useI18n()

  return (
    <Group gap="xs" className="client-edit-footer-actions">
      {sourceManaged && canEdit && (
        <Button
          color="gray"
          disabled={sourceOverrideEnabled}
          leftSection={<Pencil size={16} />}
          variant="default"
          onClick={onEnableSourceOverride}
        >
          {sourceOverrideEnabled
            ? t('Ручне редагування увімкнено')
            : t('Редагувати вручну')}
        </Button>
      )}
      {canDelete && (
        <Button color="red" leftSection={<Trash2 size={16} />} loading={isDeleting} variant="light" onClick={onDelete}>
          {t('Видалити')}
        </Button>
      )}
      {canEdit && (
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={!client}
          form="client-edit-form"
          leftSection={<Save size={16} />}
          loading={isSaving}
          type="submit"
        >
          {t('Зберегти')}
        </Button>
      )}
    </Group>
  )
}

export function ClientEditTitle({
  canEditActive,
  canEditType,
  client,
  displayCode,
  displayName,
  onToggleActive,
  onTypeClick,
}: {
  canEditActive: boolean
  canEditType: boolean
  client: Client | null
  displayCode?: string
  displayName?: string
  onToggleActive: (active: boolean) => void
  onTypeClick?: () => void
}) {
  const { t } = useI18n()
  const regionCodeValue = displayCode || client?.RegionCode?.Value
  const titleName = displayName || client?.FullName

  if (!client) {
    return null
  }

  return (
    <div className="client-edit-title">
      <Group gap="xs" align="center" wrap="wrap">
        {regionCodeValue && (
          <Badge className="app-role-pill is-gray client-edit-title-code" variant="light">
            {regionCodeValue}
          </Badge>
        )}
        {titleName && (
          <Text fw={700} size="md" className="client-edit-title-name">
            {titleName}
          </Text>
        )}
        {canEditActive ? (
          <Switch
            checked={client.IsActive !== false}
            color="green"
            label={t('Активний')}
            size="sm"
            onChange={(event) => onToggleActive(event.currentTarget.checked)}
          />
        ) : (
          <Badge className={`app-role-pill ${client.IsActive === false ? 'is-gray' : 'is-green'}`} variant="light">
            {client.IsActive === false ? t('Неактивний') : t('Активний')}
          </Badge>
        )}
      </Group>
      <Group gap="xs" mt={4}>
        {(client.ClientInRole?.ClientTypeRole?.Name || canEditType) && (
          canEditType && onTypeClick ? (
            <Badge
              className="app-role-pill"
              component="button"
              style={{ cursor: 'pointer' }}
              type="button"
              variant="light"
              onClick={onTypeClick}
            >
              {client.ClientInRole?.ClientTypeRole?.Name || t('Тип клієнта')}
            </Badge>
          ) : (
            <Badge className="app-role-pill" variant="light">
              {client.ClientInRole?.ClientTypeRole?.Name || t('Тип клієнта')}
            </Badge>
          )
        )}
        {client.IsTemporaryClient && (
          <Badge className="app-role-pill" variant="light">
            {t('З інтернет-магазину')}
          </Badge>
        )}
      </Group>
    </div>
  )
}

export function ClientEditBody({
  allowSourceOverride,
  canChangeEcommercePassword,
  canCreateClient,
  canCreateCountry,
  canCreateIncoterm,
  canCreatePerfectClientDefinition,
  canCreateRegion,
  canEditClient,
  canEditContract,
  canManageIdentity,
  canOpenClientDetails,
  client,
  commercialStructure,
  errors,
  firstStep,
  folderTree,
  isLoading,
  isLoadingRegionCode,
  isUploadingDocuments,
  lookups,
  productNetId,
  role,
  selectedFolderClientNetUid,
  selectedStep,
  setAccountNumber,
  setAccountNumberCurrency,
  setBankField,
  setField,
  setIbanNumber,
  setIbanNumberCurrency,
  steps,
  onAddDocuments,
  onClientChange,
  onSetMainManager,
  onSetMainClient,
  onCreateCountry,
  onCreateIncoterm,
  onCreateRegion,
  onCommercialStructureChanged,
  onFolderClientSelect,
  onFolderClientOpen,
  onGoToStep,
  onPendingDiscountDraftChange,
  onRegionChange,
  onRegionCodeFieldChange,
  onRemoveDocument,
  onSaveDocuments,
  onSubmit,
}: {
  allowSourceOverride: boolean
  canChangeEcommercePassword: boolean
  canCreateClient: boolean
  canCreateCountry: boolean
  canCreateIncoterm: boolean
  canCreatePerfectClientDefinition: boolean
  canCreateRegion: boolean
  canEditClient: boolean
  canEditContract: boolean
  canManageIdentity: boolean
  canOpenClientDetails: boolean
  client: Client | null
  commercialStructure: ClientCommercialStructure | null
  errors: ClientFormErrors
  firstStep?: EditStep
  folderTree: ClientFolderTree | null
  isLoading: boolean
  isLoadingRegionCode: boolean
  isUploadingDocuments: boolean
  lookups: ReturnType<typeof useClientFormLookups>['lookups']
  productNetId?: string
  role: ClientFormRole
  selectedFolderClientNetUid: string | null
  selectedStep?: string
  setAccountNumber: (value: string) => void
  setAccountNumberCurrency: (currency: Currency | null) => void
  setBankField: SetClientBankField
  setField: SetClientField
  setIbanNumber: (value: string) => void
  setIbanNumberCurrency: (currency: Currency | null) => void
  steps: EditStep[]
  onAddDocuments: (files: File[]) => void
  onClientChange: (client: Client) => void
  onSetMainManager: (client: Client, manager: Manager) => Promise<void>
  onSetMainClient: (client: Client, mainClientNetUid: string | null) => Promise<void>
  onCreateCountry: (name: string, code: string) => void
  onCreateIncoterm: (name: string) => void
  onCreateRegion: (name: string) => void
  onCommercialStructureChanged: () => void
  onFolderClientSelect: (clientNetUid: string) => void
  onFolderClientOpen: (clientNetUid: string) => void
  onGoToStep: (nextStep: string) => void
  onPendingDiscountDraftChange: (draft: DiscountsTreeDraft | null) => void
  onRegionChange: (region: Region | null) => void
  onRegionCodeFieldChange: (key: 'Value' | 'City' | 'District', value: string) => void
  onRemoveDocument: (document: ClientContractDocument) => void
  onSaveDocuments: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const { t } = useI18n()
  const selectedStepValue = selectedStep || firstStep?.value || ''
  const selectedFolderItem = folderTree?.items.find(
    (item) => item.clientNetUid === selectedFolderClientNetUid,
  )

  if (isLoading) {
    return (
      <Card className="app-section-card" withBorder radius="md" padding="lg">
        <Group justify="center" py="xl">
          <Loader color="orange" size="sm" />
          <Text c="dimmed" size="sm">
            {t('Завантаження картки')}
          </Text>
        </Group>
      </Card>
    )
  }

  if (!client) {
    return (
      <Card className="app-section-card" withBorder radius="md" padding="lg">
        <Text c="dimmed">{t('Картку не знайдено')}</Text>
      </Card>
    )
  }

  return (
    <form id="client-edit-form" onSubmit={onSubmit}>
      <div className="client-edit-layout">
        <aside className="client-edit-sidebar">
          <Card className="app-section-card client-edit-shell-card" withBorder radius="md" padding="md">
            <Stack gap={6} className="client-edit-nav" component="nav" aria-label={t('Розділи картки клієнта')}>
              <ClientEditNavigation
                folderTree={folderTree}
                selectedFolderClientNetUid={selectedFolderClientNetUid}
                selectedStep={selectedStepValue}
                steps={steps}
                onFolderClientOpen={onFolderClientOpen}
                onFolderClientSelect={onFolderClientSelect}
                onGoToStep={onGoToStep}
              />
            </Stack>
          </Card>
        </aside>
        <div className="client-edit-content">
          <Card className="app-section-card client-edit-shell-card" withBorder radius="md" padding="md">
            <Stack gap="md">
              {folderTree && !isRootSharedEditStep(selectedStepValue) && selectedFolderItem ? (
                <div className="client-edit-selected-client">
                  <Building2 size={17} />
                  <div>
                    <Text c="dimmed" size="xs">{t('Дані вибраного клієнта')}</Text>
                    <Text fw={600} size="sm">
                      {formatFolderClientLabel(selectedFolderItem.code, selectedFolderItem.name)}
                    </Text>
                  </div>
                </div>
              ) : null}
              <Suspense fallback={<Group justify="center" py="md"><Loader color="orange" size="sm" /></Group>}>
                {selectedStepValue === 'structural-units' && commercialStructure ? (
                  <Card
                    aria-label={t('Структурні підрозділи клієнта')}
                    className="app-section-card client-relationship-card"
                    role="region"
                    withBorder
                    padding="md"
                    radius="md"
                  >
                    <ClientCommercialStructureView
                      canManageIdentity={canManageIdentity}
                      mutateIdentity={mutateClientIdentityForStructure}
                      structure={commercialStructure}
                      t={t}
                      onChanged={onCommercialStructureChanged}
                    />
                  </Card>
                ) : (
                  <EditStepContent
                    allowSourceOverride={allowSourceOverride}
                    canChangeEcommercePassword={canChangeEcommercePassword}
                    canCreateClient={canCreateClient}
                    canCreateCountry={canCreateCountry}
                    canCreateIncoterm={canCreateIncoterm}
                    canCreatePerfectClientDefinition={canCreatePerfectClientDefinition}
                    canCreateRegion={canCreateRegion}
                    canEditClient={canEditClient}
                    canEditContract={canEditContract}
                    canOpenClientDetails={canOpenClientDetails}
                    client={client}
                    errors={errors}
                    isLoadingRegionCode={isLoadingRegionCode}
                    isUploadingDocuments={isUploadingDocuments}
                    lookups={lookups}
                    productNetId={productNetId}
                    role={role}
                    setAccountNumber={setAccountNumber}
                    setAccountNumberCurrency={setAccountNumberCurrency}
                    setBankField={setBankField}
                    setField={setField}
                    setIbanNumber={setIbanNumber}
                    setIbanNumberCurrency={setIbanNumberCurrency}
                    step={selectedStepValue}
                    onAddDocuments={onAddDocuments}
                    onClientChange={onClientChange}
                    onSetMainManager={onSetMainManager}
                    onSetMainClient={onSetMainClient}
                    onCreateCountry={onCreateCountry}
                    onCreateIncoterm={onCreateIncoterm}
                    onCreateRegion={onCreateRegion}
                    onPendingDiscountDraftChange={onPendingDiscountDraftChange}
                    onRegionChange={onRegionChange}
                    onRegionCodeFieldChange={onRegionCodeFieldChange}
                    onRemoveDocument={onRemoveDocument}
                    onSaveDocuments={onSaveDocuments}
                  />
                )}
              </Suspense>
            </Stack>
          </Card>
        </div>
      </div>
    </form>
  )
}

function ClientEditNavigation({
  folderTree,
  selectedFolderClientNetUid,
  selectedStep,
  steps,
  onFolderClientOpen,
  onFolderClientSelect,
  onGoToStep,
}: {
  folderTree: ClientFolderTree | null
  selectedFolderClientNetUid: string | null
  selectedStep: string
  steps: EditStep[]
  onFolderClientOpen: (clientNetUid: string) => void
  onFolderClientSelect: (clientNetUid: string) => void
  onGoToStep: (nextStep: string) => void
}) {
  const { t } = useI18n()
  const navigationSteps = steps

  if (!folderTree) {
    return (
      <ClientEditStepButtons
        selectedStep={selectedStep}
        steps={navigationSteps}
        onGoToStep={onGoToStep}
      />
    )
  }

  const isSharedNavigationStep = (value: string) =>
    isRootSharedEditStep(value) || value === 'structural-units' || value === 'subclients'
  const sharedSteps = navigationSteps.filter((item) => isSharedNavigationStep(item.value))
  const individualSteps = navigationSteps.filter((item) => !isSharedNavigationStep(item.value))

  return (
    <>
      <Text className="client-edit-nav-group-title">{t('Загальні дані')}</Text>
      <ClientEditStepButtons
        selectedStep={selectedStep}
        steps={sharedSteps}
        onGoToStep={onGoToStep}
      />
      <ClientFolderTreeNav
        selectedClientNetUid={selectedFolderClientNetUid}
        tree={folderTree}
        onSelect={selectedStep === 'structural-units' ? onFolderClientOpen : onFolderClientSelect}
      />
      <Text className="client-edit-nav-group-title">{t('Дані вибраного клієнта')}</Text>
      <ClientEditStepButtons
        disabled={!selectedFolderClientNetUid}
        selectedStep={selectedStep}
        steps={individualSteps}
        onGoToStep={onGoToStep}
      />
    </>
  )
}

function ClientEditStepButtons({
  disabled = false,
  selectedStep,
  steps,
  onGoToStep,
}: {
  disabled?: boolean
  selectedStep: string
  steps: EditStep[]
  onGoToStep: (nextStep: string) => void
}) {
  return steps.map((item, index) => {
    const isActive = item.value === selectedStep
    const StepIcon = STEP_ICON[item.value] ?? CircleDot

    return (
      <Button
        key={item.value}
        aria-current={isActive ? 'page' : undefined}
        className={`client-edit-nav-item${isActive ? ' is-active' : ''}`}
        color="gray"
        disabled={disabled}
        fullWidth
        justify="flex-start"
        leftSection={
          <span aria-hidden="true" className="client-edit-nav-lead">
            <span className="client-edit-nav-index">{String(index + 1).padStart(2, '0')}</span>
            <span className="client-edit-nav-icon">
              <StepIcon size={17} strokeWidth={1.8} />
            </span>
          </span>
        }
        rightSection={<ChevronRight className="client-edit-nav-chevron" size={16} strokeWidth={2} />}
        size="sm"
        type="button"
        variant="subtle"
        onClick={() => onGoToStep(item.value)}
      >
        <span className="client-edit-nav-label">
          {item.label}
          {item.isAi && <AiFeatureBadge compact tooltip={translate('AI-функція')} />}
        </span>
      </Button>
    )
  })
}

export function DeleteClientModal({
  client,
  isDeleting,
  opened,
  onClose,
  onConfirm,
}: {
  client: Client | null
  isDeleting: boolean
  opened: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const { t } = useI18n()

  return (
    <AppModal centered opened={opened} title={t('Видалити картку')} onClose={onClose}>
      <Stack className="app-compact-form" gap="md">
        <Text size="sm">{t('Підтвердити видалення')}: {client ? getClientDisplayName(client) : ''}</Text>
        <AppModalFooter>
          <Button variant="default" color="gray" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button color="red" leftSection={<Check size={16} />} loading={isDeleting} onClick={onConfirm}>
            {t('Видалити')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}
