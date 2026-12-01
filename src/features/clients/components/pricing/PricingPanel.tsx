import { useBusyState } from '../../../../shared/hooks/useBusyState'
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Card,
  FileButton,
  Grid,
  Group,
  Loader,
  Stack,
  Text,
} from '@mantine/core'
import { CircleAlert, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import type { ExportDocument } from '../../../../shared/documents/exportDocument'
import { CREATE_ACTION_COLOR } from '../../../../shared/ui/page-header-actions/PageHeaderActions'
import { upgradeHttpToHttps } from '../../../../shared/url/upgradeHttpToHttps'
import {
  getClientResourceCurrencies,
  getClientResourceOrganizations,
  getClientResourcePricings,
} from '../../api/clientLookupsApi'
import { exportAgreementDocument, exportAgreementWarrantyConditions } from '../../api/clientAgreementsApi'
import { uploadClientContract } from '../../api/clientCabinetApi'
import { ClientAgreementsPanel } from './ClientAgreementsPanel'
import { useClientSourceOwnership, type SourceEditMode } from '../../clientSourceOwnership'
import { mergeProductGroupDiscountChanges } from '../../productGroupDiscountPayload'
import { appendNewClientAgreementDraft } from './clientAgreementDraft'
import { DiscountsTree, type DiscountsTreeDraft } from './DiscountsTree'
import { ManagerPicker } from './ManagerPicker'
import { applyPendingDiscountDraft } from './pendingDiscountDraft'
import { ServicePayersPanel } from './ServicePayersPanel'
import type {
  Agreement,
  Client,
  ClientAgreement,
  ClientContractDocument,
  ClientPrintDocument,
  Currency,
  Manager,
  Organization,
  Pricing,
  ProductGroupDiscount,
  ServicePayer,
} from '../../types'

export type PricingPanelMode = 'edit' | 'new'

export type PricingPanelSection = 'analysts' | 'agreements'

export type PricingPanelProps = {
  client: Client
  isProvider: boolean
  mode?: PricingPanelMode
  disabled?: boolean
  sourceManaged?: boolean
  sourceEditMode?: SourceEditMode
  /** Render only one half of the panel (its own edit step); omit for the
   *  legacy side-by-side layout. */
  section?: PricingPanelSection
  isUploadingContractDocuments?: boolean
  onChange: (client: Client) => void
  onAddContractDocuments?: (files: File[]) => void
  onPendingDiscountDraftChange?: (draft: DiscountsTreeDraft | null) => void
  onRemoveContractDocument?: (document: ClientContractDocument) => void
  onSaveContractDocuments?: () => void
  onSetMainManager?: (manager: Manager) => Promise<void>
}

const AGREEMENT_DEFAULT_NAME = 'Default'
const EMPTY_PRODUCT_GROUP_DISCOUNTS: ProductGroupDiscount[] = []

function getAgreementName(agreement: Agreement, defaultName: string): string {
  return agreement.Name === AGREEMENT_DEFAULT_NAME ? defaultName : agreement.Name || ''
}

function isSameAgreement(left?: Agreement, right?: Agreement): boolean {
  if (!left || !right) {
    return false
  }

  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  if (typeof left.Id === 'number' && typeof right.Id === 'number' && left.Id > 0 && right.Id > 0) {
    return left.Id === right.Id
  }

  if (typeof left.TempId === 'number' && typeof right.TempId === 'number') {
    return left.TempId === right.TempId
  }

  return left === right
}

const RETAIL_CLIENT_TYPE_ROLE_ID = 6

export function PricingPanel({
  client,
  isProvider,
  mode = 'edit',
  disabled = false,
  sourceManaged = false,
  sourceEditMode = 'locked',
  section,
  isUploadingContractDocuments,
  onChange,
  onAddContractDocuments,
  onPendingDiscountDraftChange,
  onRemoveContractDocument,
  onSaveContractDocuments,
  onSetMainManager,
}: PricingPanelProps) {
  const { t } = useI18n()
  const { isSourceManagedAgreement } = useClientSourceOwnership()
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [currencies, setCurrencies] = useState<Currency[]>([])
  const [pricings, setPricings] = useState<Pricing[]>([])
  const [isLoadingLookups, setLoadingLookups] = useState(true)
  const [lookupsError, setLookupsError] = useState<string | null>(null)
  const [selectedAgreementNetId, setSelectedAgreementNetId] = useState<string | undefined>(undefined)
  const [exportDocument, setExportDocument] = useState<ClientPrintDocument | null>(null)
  const [isExporting, setIsExporting, tryStartIsExporting] = useBusyState()
  const [isUploadingDocuments, setUploadingDocuments, tryStartUploadingDocuments] = useBusyState()
  const pendingDocumentsRef = useRef<File[]>([])
  const [documentsError, setDocumentsError] = useState<string | null>(null)
  const discountDraftRef = useRef<DiscountsTreeDraft | null>(null)

  const clientAgreements = useMemo(() => client.ClientAgreements || [], [client.ClientAgreements])
  const isRetailClient = useMemo(
    () => client.ClientInRole?.ClientTypeRole?.Id === RETAIL_CLIENT_TYPE_ROLE_ID,
    [client.ClientInRole],
  )
  const servicePayers = useMemo(() => client.ServicePayers || [], [client.ServicePayers])
  const contractDocuments = useMemo(() => client.ClientContractDocuments || [], [client.ClientContractDocuments])

  useEffect(() => {
    let cancelled = false

    async function loadLookups() {
      setLoadingLookups(true)
      setLookupsError(null)

      try {
        const [loadedOrganizations, loadedCurrencies, loadedPricings] = await Promise.all([
          getClientResourceOrganizations(),
          getClientResourceCurrencies(),
          getClientResourcePricings(),
        ])

        if (!cancelled) {
          setOrganizations(loadedOrganizations as Organization[])
          setCurrencies(loadedCurrencies as Currency[])
          setPricings(loadedPricings as Pricing[])
        }
      } catch (loadError) {
        if (!cancelled) {
          setOrganizations([])
          setCurrencies([])
          setPricings([])
          setLookupsError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники'))
        }
      } finally {
        if (!cancelled) {
          setLoadingLookups(false)
        }
      }
    }

    void loadLookups()

    return () => {
      cancelled = true
    }
  }, [t])

  const highlightedAgreement = useMemo(
    () => clientAgreements.find((clientAgreement) => clientAgreement.Agreement?.NetUid === selectedAgreementNetId),
    [clientAgreements, selectedAgreementNetId],
  )

  const showDiscountsTree = !isProvider && Boolean(highlightedAgreement?.Agreement?.NetUid)

  const selectedAgreementLabel = highlightedAgreement?.Agreement
    ? `${getAgreementName(highlightedAgreement.Agreement, t('Основний договір'))} (${highlightedAgreement.Agreement.Organization?.Name || ''})`
    : ''

  function applyDiscountsToAgreement(agreementNetId: string, updatedProductGroupDiscounts: ProductGroupDiscount[]) {
    const nextAgreements = clientAgreements.map((clientAgreement) =>
      clientAgreement.Agreement?.NetUid === agreementNetId
        ? {
            ...clientAgreement,
            ProductGroupDiscounts: mergeProductGroupDiscountChanges(
              clientAgreement.ProductGroupDiscounts,
              updatedProductGroupDiscounts,
            ),
            __ProductGroupDiscountsChanged: true,
          }
        : clientAgreement,
    )

    onChange({
      ...client,
      ClientAgreements: nextAgreements,
    })
  }

  function canChangeSelectedAgreement(nextAgreementNetId?: string): boolean {
    const discountDraft = discountDraftRef.current

    if (
      !selectedAgreementNetId
      || selectedAgreementNetId === nextAgreementNetId
      || !discountDraft?.isDirty
      || discountDraft.clientAgreementNetId !== selectedAgreementNetId
    ) {
      return true
    }

    const shouldApply = window.confirm(`${t('Застосувати зміни')} ${t('Договір')}: ${selectedAgreementLabel}`)

    if (!shouldApply) {
      return false
    }

    applyDiscountsToAgreement(selectedAgreementNetId, discountDraft.productGroupDiscounts)
    discountDraftRef.current = null
    onPendingDiscountDraftChange?.(null)

    return true
  }

  function handleRowClick(clientAgreement: ClientAgreement) {
    const netId = clientAgreement.Agreement?.NetUid

    const nextAgreementNetId = selectedAgreementNetId === netId ? undefined : netId

    if (!canChangeSelectedAgreement(nextAgreementNetId)) {
      return
    }

    if (!netId) {
      setSelectedAgreementNetId(undefined)
      discountDraftRef.current = null
      onPendingDiscountDraftChange?.(null)
      return
    }

    discountDraftRef.current = null
    onPendingDiscountDraftChange?.(null)
    setSelectedAgreementNetId(nextAgreementNetId)
  }

  function handleSaveAgreement(agreement: Agreement, isEdit: boolean) {
    const clientWithPendingDiscounts = applyPendingDiscountDraft(client, discountDraftRef.current)
    const existing = clientWithPendingDiscounts.ClientAgreements || []
    let savedAgreement = agreement
    let nextAgreements: ClientAgreement[]

    if (isEdit) {
      nextAgreements = existing.map((clientAgreement) =>
        isSameAgreement(clientAgreement.Agreement, agreement)
          ? { ...clientAgreement, Agreement: agreement }
          : clientAgreement,
      )
    } else {
      const draft = appendNewClientAgreementDraft(existing, agreement)
      savedAgreement = draft.agreement
      nextAgreements = draft.clientAgreements
    }

    if (savedAgreement.IsActive) {
      nextAgreements = nextAgreements.map((clientAgreement) => {
        const current = clientAgreement.Agreement

        if (!current || isSameAgreement(current, savedAgreement)) {
          return clientAgreement
        }

        if (
          current.WithVATAccounting === savedAgreement.WithVATAccounting
          && current.IsActive
          && (!isSourceManagedAgreement(current) || sourceEditMode === 'manual')
        ) {
          return { ...clientAgreement, Agreement: { ...current, IsActive: false } }
        }

        return clientAgreement
      })
    }

    onChange({
      ...clientWithPendingDiscounts,
      ClientAgreements: nextAgreements,
    })

    discountDraftRef.current = null
    onPendingDiscountDraftChange?.(null)

    if (savedAgreement.IsActive && savedAgreement.NetUid) {
      setSelectedAgreementNetId(savedAgreement.NetUid)
    }
  }

  function handleDeleteAgreement(agreement: Agreement) {
    const nextAgreements = clientAgreements.filter(
      (clientAgreement) => !isSameAgreement(clientAgreement.Agreement, agreement),
    )

    if (agreement.NetUid && agreement.NetUid === selectedAgreementNetId) {
      setSelectedAgreementNetId(undefined)
      discountDraftRef.current = null
      onPendingDiscountDraftChange?.(null)
    }

    onChange({
      ...client,
      ClientAgreements: nextAgreements,
    })
  }

  async function handleExportAgreementDocument(netId: string): Promise<ExportDocument | null> {
    if (!tryStartIsExporting()) {
      return null
    }
    setExportDocument(null)

    try {
      const document = await exportAgreementDocument(netId)
      setExportDocument(document)
      return document
    } catch {
      setExportDocument(null)
      return null
    } finally {
      setIsExporting(false)
    }
  }

  async function handleExportAgreementWarranty(netId: string): Promise<ExportDocument | null> {
    if (!tryStartIsExporting()) {
      return null
    }
    setExportDocument(null)

    try {
      const document = await exportAgreementWarrantyConditions(netId)
      setExportDocument(document)
      return document
    } catch {
      setExportDocument(null)
      return null
    } finally {
      setIsExporting(false)
    }
  }

  function handleServicePayersChange(payers: ServicePayer[]) {
    onChange({
      ...client,
      ServicePayers: payers,
    })
  }

  function handleApplyDiscounts(updatedProductGroupDiscounts: ProductGroupDiscount[]) {
    const agreementNetId = highlightedAgreement?.Agreement?.NetUid

    if (!agreementNetId) {
      return
    }

    applyDiscountsToAgreement(agreementNetId, updatedProductGroupDiscounts)
    discountDraftRef.current = null
    onPendingDiscountDraftChange?.(null)
  }

  const handleDiscountDraftChange = useCallback((draft: DiscountsTreeDraft) => {
    const nextDraft = draft.isDirty ? draft : null

    discountDraftRef.current = nextDraft
    onPendingDiscountDraftChange?.(nextDraft)
  }, [onPendingDiscountDraftChange])

  function handleAddDocuments(files: File[]) {
    if (onAddContractDocuments) {
      onAddContractDocuments(files)
      return
    }

    pendingDocumentsRef.current = [...pendingDocumentsRef.current, ...files]
    onChange({
      ...client,
      ClientContractDocuments: [
        ...contractDocuments,
        ...files.map((file) => ({ FileName: file.name, ContentType: file.type })),
      ],
    })
  }

  function handleRemoveDocument(document: ClientContractDocument) {
    if (onRemoveContractDocument) {
      onRemoveContractDocument(document)
      return
    }

    if (document.Id && document.Id > 0) {
      onChange({
        ...client,
        ClientContractDocuments: contractDocuments.map((item) =>
          item === document ? { ...item, Deleted: true } : item,
        ),
      })
      return
    }

    const pendingDocs = contractDocuments.filter((item) => !(item.Id && item.Id > 0))
    const pendingIndex = pendingDocs.indexOf(document)
    if (pendingIndex >= 0) {
      pendingDocumentsRef.current = pendingDocumentsRef.current.filter((_, index) => index !== pendingIndex)
    } else {
      pendingDocumentsRef.current = pendingDocumentsRef.current.filter((file) => file.name !== document.FileName)
    }
    onChange({
      ...client,
      ClientContractDocuments: contractDocuments.filter((item) => item !== document),
    })
  }

  async function handleSaveDocuments() {
    if (mode === 'new') {
      return
    }

    if (onSaveContractDocuments) {
      onSaveContractDocuments()
      return
    }

    if (!(contractDocuments || []).length && pendingDocumentsRef.current.length === 0) {
      return
    }

    if (!tryStartUploadingDocuments()) {
      return
    }
    setDocumentsError(null)

    try {
      const updatedClient = await uploadClientContract(client, pendingDocumentsRef.current)

      if (updatedClient) {
        onChange(updatedClient)
      }

      pendingDocumentsRef.current = []
    } catch (uploadError) {
      setDocumentsError(uploadError instanceof Error ? uploadError.message : t('Не вдалося зберегти документи'))
    } finally {
      setUploadingDocuments(false)
    }
  }

  if (isLoadingLookups) {
    return (
      <Group justify="center" py="xl">
        <Loader color="orange" size="sm" />
        <Text c="dimmed" size="sm">
          {t('Завантаження')}
        </Text>
      </Group>
    )
  }

  const analystsSection = (
    <Stack className="app-compact-form" gap={8}>
      <Card className="app-section-card" withBorder padding="md" radius="md">
        <ManagerPicker
          client={client}
          disabled={disabled || (sourceManaged && sourceEditMode !== 'manual')}
          mainManagerDisabled={disabled}
          role={isProvider ? 'provider' : 'buyer'}
          onChange={onChange}
          onSetMainManager={onSetMainManager}
        />
      </Card>

      {!isProvider && mode === 'new' && (
        <ServicePayersPanel
          disabled={disabled}
          payers={servicePayers}
          onChange={handleServicePayersChange}
        />
      )}
    </Stack>
  )

  const agreementsSection = (
    <Stack className="app-compact-form" gap={8}>
      <Card className="app-section-card" withBorder padding="md" radius="md">
        <ClientAgreementsPanel
          agreements={clientAgreements}
          currencies={currencies}
          disabled={disabled}
          exportDocument={exportDocument}
          isExporting={isExporting}
          isProvider={isProvider}
          isRetailClient={isRetailClient}
          organizations={organizations}
          pricings={pricings}
          promotionalPricings={pricings}
          selectedAgreementNetId={selectedAgreementNetId}
          sourceEditMode={sourceEditMode}
          sourceManaged={sourceManaged}
          onDeleteAgreement={handleDeleteAgreement}
          onExportAgreementDocument={handleExportAgreementDocument}
          onExportAgreementWarrantyConditions={handleExportAgreementWarranty}
          onRowClick={handleRowClick}
          onSaveAgreement={handleSaveAgreement}
        />
      </Card>

      {showDiscountsTree && highlightedAgreement?.Agreement?.NetUid && (
        <Card className="app-section-card" withBorder padding="md" radius="md">
          <DiscountsTree
            clientAgreementNetId={highlightedAgreement.Agreement.NetUid}
            disabled={disabled}
            productGroupDiscounts={highlightedAgreement.ProductGroupDiscounts ?? EMPTY_PRODUCT_GROUP_DISCOUNTS}
            selectedAgreementName={selectedAgreementLabel}
            onApplyChanges={handleApplyDiscounts}
            onDraftChange={handleDiscountDraftChange}
          />
        </Card>
      )}

      {isProvider && (
        <ContractDocumentsSection
          documents={contractDocuments}
          isUploading={isUploadingContractDocuments ?? isUploadingDocuments}
          showSave={mode === 'edit'}
          disabled={disabled}
          error={documentsError}
          onAdd={handleAddDocuments}
          onRemove={handleRemoveDocument}
          onSave={handleSaveDocuments}
        />
      )}
    </Stack>
  )

  return (
    <Stack className="app-compact-form" gap={8}>
      {lookupsError && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {lookupsError}
        </Alert>
      )}

      {section === 'analysts' ? (
        analystsSection
      ) : section === 'agreements' ? (
        agreementsSection
      ) : (
        <Grid gap={8}>
          <Grid.Col span={{ base: 12, md: 6 }}>{analystsSection}</Grid.Col>
          <Grid.Col span={{ base: 12, md: 6 }}>{agreementsSection}</Grid.Col>
        </Grid>
      )}
    </Stack>
  )
}

function ContractDocumentsSection({
  documents,
  isUploading,
  showSave,
  disabled,
  error,
  onAdd,
  onRemove,
  onSave,
}: {
  documents: ClientContractDocument[]
  isUploading: boolean
  showSave: boolean
  disabled: boolean
  error: string | null
  onAdd: (files: File[]) => void
  onRemove: (document: ClientContractDocument) => void
  onSave: () => void
}) {
  const { t } = useI18n()
  const visibleDocuments = documents.filter((document) => !document.Deleted)
  const hasDeletedSavedDocuments = documents.some((document) => Boolean(document.Deleted && document.Id && document.Id > 0))

  return (
    <Card className="app-section-card" withBorder padding="md" radius="md">
      <Stack gap="md">
        <Text className="client-section-title" fw={600}>{t('Документи договору')}</Text>

        {error && (
          <Alert color="red" icon={<CircleAlert size={16} />} variant="light">
            {error}
          </Alert>
        )}

        <FileButton
          multiple
          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
          disabled={disabled}
          onChange={(files) => files.length > 0 && onAdd(files)}
        >
          {(buttonProps) => (
            <Button
              color="gray"
              disabled={disabled}
              leftSection={<Upload size={16} />}
              variant="default"
              {...buttonProps}
            >
              {t('Завантажити документи договору')}
            </Button>
          )}
        </FileButton>

        {visibleDocuments.length === 0 ? (
          <Text c="dimmed" size="sm">
            {t('Документів не додано')}
          </Text>
        ) : (
          <Stack gap="xs">
            {visibleDocuments.map((document, index) => (
              <Group
                key={document.NetUid || document.Id || `${document.FileName}-${index}`}
                justify="space-between"
                wrap="nowrap"
              >
                {document.Id && document.DocumentUrl ? (
                  <Anchor
                    href={upgradeHttpToHttps(document.DocumentUrl)}
                    rel="noreferrer"
                    size="sm"
                    target="_blank"
                    truncate
                  >
                    {document.FileName || document.GeneratedName}
                  </Anchor>
                ) : (
                  <Text size="sm" truncate>
                    {document.FileName || document.GeneratedName}
                  </Text>
                )}
                <ActionIcon
                  aria-label={t('Видалити')}
                  color="red"
                  disabled={disabled}
                  variant="subtle"
                  onClick={() => onRemove(document)}
                >
                  <X size={16} />
                </ActionIcon>
              </Group>
            ))}
          </Stack>
        )}

        {showSave && (visibleDocuments.length > 0 || hasDeletedSavedDocuments) && (
          <Group justify="flex-end">
            <Button color={CREATE_ACTION_COLOR} disabled={disabled} loading={isUploading} onClick={onSave}>
              {t('Зберегти')}
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  )
}
