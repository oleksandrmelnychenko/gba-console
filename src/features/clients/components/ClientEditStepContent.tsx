import { Card, Stack, Text } from '@mantine/core'
import { lazy } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useClientSourceOwnership } from '../clientSourceOwnership'
import { useClientRegionManualEdit } from '../hooks/useClientRegionManualEdit'
import { displayValue, type EditStepContentProps, getClientDisplayName } from '../utils/clientEditHelpers'
import { ClientCounterpartyGroupCard } from './ClientCounterpartyGroupCard'
import { GeneralInfoFields } from './form/GeneralInfoFields'
import { MainClientEditor } from './form/MainClientEditor'
import { agreementCurrencyCodes } from './solvency/solvencyCurrency'

const BankDetailsFields = lazy(() =>
  import('./form/BankDetailsFields').then((module) => ({ default: module.BankDetailsFields })),
)
const ContactInfoFields = lazy(() =>
  import('./form/ContactInfoFields').then((module) => ({ default: module.ContactInfoFields })),
)
const EcommercePanel = lazy(() =>
  import('./ecommerce/EcommercePanel').then((module) => ({ default: module.EcommercePanel })),
)
const PerfectClientPanel = lazy(() =>
  import('./perfect-client/PerfectClientPanel').then((module) => ({ default: module.PerfectClientPanel })),
)
const PricingPanel = lazy(() =>
  import('./pricing/PricingPanel').then((module) => ({ default: module.PricingPanel })),
)
const RecommendationsPanel = lazy(() =>
  import('./recommendations/RecommendationsPanel').then((module) => ({ default: module.RecommendationsPanel })),
)
const SolvencyPanel = lazy(() =>
  import('./solvency/SolvencyPanel').then((module) => ({ default: module.SolvencyPanel })),
)
const SalesPanel = lazy(() =>
  import('./sales/SalesPanel').then((module) => ({ default: module.SalesPanel })),
)
const ClientStructurePanel = lazy(() =>
  import('./structure/ClientStructurePanel').then((module) => ({ default: module.ClientStructurePanel })),
)
const SubClientsPanel = lazy(() =>
  import('./structure/SubClientsPanel').then((module) => ({ default: module.SubClientsPanel })),
)

export function EditStepContent({
  allowSourceOverride,
  canChangeEcommercePassword,
  canCreateClient,
  canCreateCountry,
  canCreateIncoterm,
  canCreatePerfectClientDefinition,
  canCreateRegion,
  canEditClient,
  canEditContract,
  canOpenClientDetails,
  client,
  errors,
  isLoadingRegionCode,
  isUploadingDocuments,
  lookups,
  productNetId,
  role,
  setAccountNumber,
  setAccountNumberCurrency,
  setBankField,
  setField,
  setIbanNumber,
  setIbanNumberCurrency,
  onAddDocuments,
  onClientChange,
  onSetMainManager,
  onSetMainClient,
  onCreateCountry,
  onCreateIncoterm,
  onCreateRegion,
  onPendingDiscountDraftChange,
  onRegionChange,
  onRegionCodeFieldChange,
  onRemoveDocument,
  onSaveDocuments,
  step,
}: EditStepContentProps) {
  const { t } = useI18n()
  const { isSourceManagedClient } = useClientSourceOwnership()
  const sourceManaged = isSourceManagedClient(client)
  const sourceFieldsLocked = !canEditClient || (sourceManaged && !allowSourceOverride)
  const regionManualEdit = useClientRegionManualEdit(
    client.NetUid,
    String(client.Updated ?? ''),
    step === 'general-information' && role.isBuyer,
  )

  if (step === 'contact-information') {
    return <ContactInfoFields client={client} errors={errors} role={role} sourceManaged={sourceFieldsLocked} onChange={setField} />
  }

  if (step === 'analysts' || step === 'agreements' || step === 'pricing') {
    return (
      <PricingPanel
        client={client}
        disabled={!canEditClient}
        isProvider={role.isProvider}
        isUploadingContractDocuments={isUploadingDocuments}
        mode="edit"
        sourceManaged={sourceManaged}
        sourceEditMode={allowSourceOverride ? 'manual' : 'locked'}
        // Legacy 'pricing' links still render both halves side by side.
        section={step === 'pricing' ? undefined : step}
        onAddContractDocuments={canEditContract ? onAddDocuments : undefined}
        onChange={onClientChange}
        onPendingDiscountDraftChange={onPendingDiscountDraftChange}
        onRemoveContractDocument={canEditContract ? onRemoveDocument : undefined}
        onSaveContractDocuments={canEditContract ? onSaveDocuments : undefined}
        onSetMainManager={(manager) => onSetMainManager(client, manager)}
      />
    )
  }

  if (step === 'bank-details') {
    return (
      <BankDetailsFields
        client={client}
        currencies={lookups.currencies}
        sourceManaged={sourceFieldsLocked}
        onAccountNumberChange={setAccountNumber}
        onAccountNumberCurrencyChange={setAccountNumberCurrency}
        onBankFieldChange={setBankField}
        onIbanNumberChange={setIbanNumber}
        onIbanNumberCurrencyChange={setIbanNumberCurrency}
      />
    )
  }

  if (step === 'client-types') {
    return <ClientStructurePanel client={client} onChange={onClientChange} />
  }

  if (step === 'structural-units' || step === 'subclients') {
    return (
      <Card className="app-section-card client-relationship-card" withBorder padding="md" radius="md">
        <SubClientsPanel
          canCreateClient={canCreateClient}
          canOpenDetails={canOpenClientDetails}
          client={client}
          relationKind={step === 'structural-units' ? 'structural-unit' : 'subclient'}
        />
      </Card>
    )
  }

  if (step === 'perfect-client') {
    return (
      <PerfectClientPanel
        key={client.NetUid || 'perfect-client'}
        canCreateDefinition={canCreatePerfectClientDefinition}
        client={client}
        disabled={!canEditClient}
        onChange={onClientChange}
      />
    )
  }

  if (step === 'e-commerce') {
    return (
      <EcommercePanel
        canChangePassword={canChangeEcommercePassword}
        canEditSettings={canEditClient}
        client={client}
        sourceManaged={sourceFieldsLocked}
        onChange={onClientChange}
      />
    )
  }

  if (step === 'sales') {
    return <SalesPanel netId={client.NetUid ?? ''} />
  }

  if (step === 'most-purchased-products') {
    return <RecommendationsPanel client={client} productNetId={productNetId} />
  }

  if (step === 'solvency') {
    return <SolvencyPanel clientNetId={client.NetUid} currencyCodes={agreementCurrencyCodes(client.ClientAgreements)} />
  }

  if (step !== 'general-information') {
    return (
      <Stack gap="xs">
        <Text size="sm" c="dimmed">
          {displayValue(getClientDisplayName(client))}
        </Text>
      </Stack>
    )
  }

  return (
    <Stack gap="md">
      <GeneralInfoFields
        canCreateCountry={canCreateCountry}
        canCreateIncoterm={canCreateIncoterm}
        canCreateRegion={canCreateRegion}
        canEditDocuments={canEditContract}
        canSaveDocuments={canEditContract}
        client={client}
        countries={lookups.countries}
        errors={errors}
        incoterms={lookups.incoterms}
        isLoadingRegionCode={isLoadingRegionCode}
        isUploadingDocuments={isUploadingDocuments}
        packingMarkingPayments={lookups.packingMarkingPayments}
        packingMarkings={lookups.packingMarkings}
        regionManualEdit={regionManualEdit}
        regions={lookups.regions}
        role={role}
        sourceManaged={sourceFieldsLocked}
        sourceStructureManaged={!canEditClient || sourceManaged}
        onAddDocuments={onAddDocuments}
        onChange={setField}
        onCreateCountry={onCreateCountry}
        onCreateIncoterm={onCreateIncoterm}
        onCreateRegion={onCreateRegion}
        onRegionChange={onRegionChange}
        onRegionCodeFieldChange={onRegionCodeFieldChange}
        onRemoveDocument={onRemoveDocument}
        onSaveDocuments={onSaveDocuments}
      />
      {role.isBuyer || role.isProvider ? (
        <MainClientEditor
          client={client}
          disabled={!canEditClient}
          isProvider={role.isProvider}
          lockedReason={sourceManaged ? t('Клієнт імпортований з 1С: до переходу на GBA його головного клієнта змінюють в 1С.') : null}
          onSetMainClient={(mainClientNetUid) => onSetMainClient(client, mainClientNetUid)}
        />
      ) : null}
      {client.NetUid ? <ClientCounterpartyGroupCard canEdit={canEditClient} clientNetUid={client.NetUid} /> : null}
    </Stack>
  )
}
