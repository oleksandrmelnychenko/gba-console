import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Divider,
  FileInput,
  Group,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { ArrowLeft, ArrowRight, CircleAlert, Download, FileUp, Package, Plus, Trash2 } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo, useReducer, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { useI18n } from '../../../shared/i18n/useI18n'
import { usePermissions } from '../../auth/usePermissions'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import {
  deleteSadDocument,
  getClientAgreements,
  getOrganizations,
  getSad,
  getSadDocuments,
  getSadPalletTypes,
  sendSad,
  searchClients,
  searchOrganizationClients,
  searchStathams,
  updateSad,
  updateSadPallets,
  updateSaleSad,
  uploadSadDocuments,
} from '../api/sadApi'
import type {
  Sad,
  SadClient,
  SadClientAgreement,
  SadDocument,
  SadItem,
  SadOrganization,
  SadOrganizationClient,
  SadPallet,
  SadPalletItem,
  SadPalletType,
  SadPrintDocument,
  SadStatham,
} from '../types'
import { SAD_TYPES } from '../types'
import {
  buildSadPayload,
  cleanPalletDrafts,
  type EditorMode,
  findByNetUid,
  formatNumber,
  formatQty,
  getCarName,
  getClientAgreementName,
  getClientName,
  getEntityKey,
  getErrorMessage,
  getItemProduct,
  getOrganizationClientAgreementName,
  getOrganizationName,
  getSadTypeLabel,
  getStathamName,
  hasPalletItemErrors,
  numberInputValue,
  type PalletTableRow,
  SAD_ITEMS_TABLE_DEFAULT_LAYOUT,
  shouldUseSaleUpdate,
  toEditableNumber,
  toSelectOptions,
  validateSadBeforeSave,
} from './sadHelpers'
import {
  DownloadDocumentsModal,
  LoadingState,
  SadTotals,
} from './sadShared'
import '../../../shared/ui/console-table-page.css'
import './sad-pages.css'

export { AllSadsPage } from './AllSadsPage'
export { SadSpecificationsPage } from './SadSpecificationsPage'

const LazySadAddItemsModal = lazy(() =>
  import('../components/SadAddItemsModal').then((module) => ({ default: module.SadAddItemsModal })),
)

export function EditSadPage() {
  const { netid } = useParams<{ netid?: string }>()

  return <SadEditorPage mode="base" netId={netid} />
}

export function EditSaleSadPage() {
  const { netid } = useParams<{ netid?: string }>()

  return <SadEditorPage mode="sale" netId={netid} />
}

export function EditTirSadPage() {
  const { netid } = useParams<{ netid?: string }>()

  return <SadEditorPage mode="tir" netId={netid} />
}

function SadEditorPage({ mode, netId }: { mode: EditorMode; netId?: string }) {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canOpenDetails = can(PermissionKeys.Sad.Sad.OpenDetails)
  const canEdit = can(PermissionKeys.Sad.Sad.Edit)
  const canSend = can(PermissionKeys.Sad.Sad.Send)
  const canEditPallets = can(PermissionKeys.Sad.Pallet.Edit)
  const canExportDocuments = can(PermissionKeys.Sad.Document.Export)
  const canUploadDocuments = can(PermissionKeys.Sad.Document.Upload)
  const canDeleteDocuments = can(PermissionKeys.Sad.Document.Delete)
  const canManageDocuments = canUploadDocuments || canDeleteDocuments
  const [sad, setSad] = useState<Sad | null>(null)
  const [organizations, setOrganizations] = useState<SadOrganization[]>([])
  const [clients, setClients] = useState<SadClient[]>([])
  const [organizationClients, setOrganizationClients] = useState<SadOrganizationClient[]>([])
  const [clientAgreements, setClientAgreements] = useState<SadClientAgreement[]>([])
  const [stathams, setStathams] = useState<SadStatham[]>([])
  const [selectedOrganizationNetId, setSelectedOrganizationNetId] = useState('')
  const [selectedClientNetId, setSelectedClientNetId] = useState('')
  const [selectedClientAgreementNetId, setSelectedClientAgreementNetId] = useState('')
  const [selectedOrganizationClientNetId, setSelectedOrganizationClientNetId] = useState('')
  const [selectedOrganizationClientAgreementNetId, setSelectedOrganizationClientAgreementNetId] = useState('')
  const [selectedStathamNetId, setSelectedStathamNetId] = useState('')
  const [selectedStathamCarNetId, setSelectedStathamCarNetId] = useState('')
  const [marginAmount, setMarginAmount] = useState<number | ''>('')
  const [isLoading, setLoading] = useState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [error, setError] = useState<string | null>(null)
  const [documentsOpen, setDocumentsOpen] = useState(false)
  const [downloadDocument, setDownloadDocument] = useState<SadPrintDocument | null>(null)
  const [addItemsOpen, setAddItemsOpen] = useState(false)
  const [deleteItemTarget, setDeleteItemTarget] = useState<SadItem | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  const selectedClient = useMemo(
    () => findByNetUid([sad?.Client, ...clients], selectedClientNetId),
    [clients, sad?.Client, selectedClientNetId],
  )
  const selectedOrganizationClient = useMemo(
    () => findByNetUid([sad?.OrganizationClient, ...organizationClients], selectedOrganizationClientNetId),
    [organizationClients, sad?.OrganizationClient, selectedOrganizationClientNetId],
  )
  const selectedStatham = useMemo(
    () => findByNetUid([sad?.Statham, ...stathams], selectedStathamNetId),
    [sad?.Statham, selectedStathamNetId, stathams],
  )
  const selectedStathamCar = useMemo(
    () => findByNetUid([sad?.StathamCar, ...(selectedStatham?.StathamCars || [])], selectedStathamCarNetId),
    [sad?.StathamCar, selectedStatham?.StathamCars, selectedStathamCarNetId],
  )
  const selectedOrganization = useMemo(
    () => findByNetUid([sad?.Organization, ...organizations], selectedOrganizationNetId),
    [organizations, sad?.Organization, selectedOrganizationNetId],
  )
  const selectedClientAgreement = useMemo(
    () => findByNetUid([sad?.ClientAgreement, ...clientAgreements], selectedClientAgreementNetId),
    [clientAgreements, sad?.ClientAgreement, selectedClientAgreementNetId],
  )
  const selectedOrganizationClientAgreement = useMemo(
    () => findByNetUid(
      [sad?.OrganizationClientAgreement, ...(selectedOrganizationClient?.OrganizationClientAgreements || [])],
      selectedOrganizationClientAgreementNetId,
    ),
    [sad?.OrganizationClientAgreement, selectedOrganizationClient?.OrganizationClientAgreements, selectedOrganizationClientAgreementNetId],
  )

  const isEditorDirty = useMemo(() => {
    if (!sad) {
      return false
    }

    if ((selectedStathamNetId || '') !== (sad.Statham?.NetUid || '')) {
      return true
    }

    if ((selectedStathamCarNetId || '') !== (sad.StathamCar?.NetUid || '')) {
      return true
    }

    if ((selectedClientNetId || '') !== (sad.Client?.NetUid || '')) {
      return true
    }

    if ((selectedClientAgreementNetId || '') !== (sad.ClientAgreement?.NetUid || '')) {
      return true
    }

    if ((selectedOrganizationClientNetId || '') !== (sad.OrganizationClient?.NetUid || '')) {
      return true
    }

    if ((selectedOrganizationClientAgreementNetId || '') !== (sad.OrganizationClientAgreement?.NetUid || '')) {
      return true
    }

    if (toEditableNumber(marginAmount === '' ? null : marginAmount) !== toEditableNumber(sad.MarginAmount)) {
      return true
    }

    return (sad.SadItems || []).some((item) => item.ChangedQty != null && item.ChangedQty !== item.Qty)
  }, [
    marginAmount,
    sad,
    selectedClientAgreementNetId,
    selectedClientNetId,
    selectedOrganizationClientAgreementNetId,
    selectedOrganizationClientNetId,
    selectedStathamCarNetId,
    selectedStathamNetId,
  ])

  const isSent = Boolean(sad?.IsSend)
  const isReadonly = isSent || !canEdit
  const status = isLoading ? t('Завантаження') : isSent ? t('Проведено') : t('Чернетка')

  useEffect(() => {
    if (!canOpenDetails) {
      return
    }

    let ignore = false

    async function load() {
      if (!netId) {
        setError(t('Не передано ідентифікатор SAD'))
        setLoading(false)
        return
      }

      setLoading(true)
      setError(null)

      try {
        const loadedSad = await getSad(netId)

        if (!loadedSad) {
          if (!ignore) {
            setSad(null)
          }
        } else if (!ignore) {
          const agreementsPromise = canEdit && loadedSad.Client?.NetUid
            ? getClientAgreements(loadedSad.Client.NetUid)
            : Promise.resolve<SadClientAgreement[] | null>(null)

          const [loadedOrganizations, agreements] = await Promise.all([
            canEdit ? getOrganizations() : Promise.resolve<SadOrganization[]>([]),
            agreementsPromise,
          ])

          if (!ignore) {
            setSad(loadedSad)
            setOrganizations(loadedOrganizations)
            hydrateEditorState(loadedSad, loadedOrganizations)

            if (agreements) {
              setClientAgreements(agreements)
            }
          }
        }
      } catch (loadError) {
        if (!ignore) {
          setError(getErrorMessage(loadError, t('Не вдалося завантажити SAD')))
        }
      } finally {
        if (!ignore) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      ignore = true
    }
  }, [canEdit, canOpenDetails, netId, reloadKey, t])

  function hydrateEditorState(loadedSad: Sad, loadedOrganizations: SadOrganization[]) {
    const firstOrganization = loadedSad.Organization || loadedOrganizations[0] || null

    setSelectedOrganizationNetId(firstOrganization?.NetUid || '')
    setSelectedClientNetId(loadedSad.Client?.NetUid || '')
    setSelectedClientAgreementNetId(loadedSad.ClientAgreement?.NetUid || '')
    setSelectedOrganizationClientNetId(loadedSad.OrganizationClient?.NetUid || '')
    setSelectedOrganizationClientAgreementNetId(loadedSad.OrganizationClientAgreement?.NetUid || '')
    setSelectedStathamNetId(loadedSad.Statham?.NetUid || '')
    setSelectedStathamCarNetId(loadedSad.StathamCar?.NetUid || '')
    setMarginAmount(toEditableNumber(loadedSad.MarginAmount))
  }

  function revertEditorChanges() {
    if (!sad) {
      return
    }

    hydrateEditorState(sad, organizations)
    updateLocalSad((currentSad) => ({
      ...currentSad,
      SadItems: (currentSad.SadItems || []).map((item) => ({ ...item, ChangedQty: item.Qty })),
    }))
  }

  async function handleClientSearch(value: string) {
    if (!canEdit || value.trim().length < 2) {
      return
    }

    try {
      setClients(await searchClients(value.trim()))
    } catch (searchError) {
      notifications.show({ color: 'red', message: getErrorMessage(searchError, t('Не вдалося знайти клієнтів')) })
    }
  }

  async function handleOrganizationClientSearch(value: string) {
    if (!canEdit || value.trim().length < 2) {
      return
    }

    try {
      setOrganizationClients(await searchOrganizationClients(value.trim()))
    } catch (searchError) {
      notifications.show({ color: 'red', message: getErrorMessage(searchError, t('Не вдалося знайти клієнтів організації')) })
    }
  }

  async function handleStathamSearch(value: string) {
    if (!canEdit || value.trim().length < 2) {
      return
    }

    try {
      setStathams(await searchStathams(value.trim()))
    } catch (searchError) {
      notifications.show({ color: 'red', message: getErrorMessage(searchError, t('Не вдалося знайти перевізників')) })
    }
  }

  async function selectClient(value: string | null) {
    setSelectedClientNetId(value || '')
    setSelectedClientAgreementNetId('')
    setClientAgreements([])

    const client = findByNetUid([sad?.Client, ...clients], value)
    if (client?.NetUid) {
      try {
        const agreements = await getClientAgreements(client.NetUid)
        setClientAgreements(agreements)
        setSelectedClientAgreementNetId(agreements[0]?.NetUid || '')
      } catch (agreementsError) {
        notifications.show({ color: 'red', message: getErrorMessage(agreementsError, t('Не вдалося завантажити договори')) })
      }
    }
  }

  function selectOrganizationClient(value: string | null) {
    setSelectedOrganizationClientNetId(value || '')
    const client = findByNetUid([sad?.OrganizationClient, ...organizationClients], value)

    setMarginAmount(toEditableNumber(client?.MarginAmount))
    setSelectedOrganizationClientAgreementNetId(client?.OrganizationClientAgreements?.[0]?.NetUid || '')
  }

  function selectStatham(value: string | null) {
    setSelectedStathamNetId(value || '')
    const carrier = findByNetUid([sad?.Statham, ...stathams], value)

    setSelectedStathamCarNetId(carrier?.StathamCars?.[0]?.NetUid || '')
  }

  function updateLocalSad(updater: (currentSad: Sad) => Sad) {
    setSad((currentSad) => currentSad ? updater(currentSad) : currentSad)
  }

  async function saveSad(isSend: boolean) {
    if (!sad) {
      return
    }

    if (isSend && (!canSend || !sad.NetUid)) {
      return
    }

    if (!isSend && !canEdit) {
      return
    }

    if (isSend && isEditorDirty) {
      notifications.show({ color: 'yellow', message: t('Спочатку збережіть зміни SAD') })
      return
    }

    const validationError = validateSadBeforeSave({
      isSend,
      mode,
      sad,
      selectedClient,
      selectedOrganization,
      selectedOrganizationClient,
      selectedStatham,
      selectedStathamCar,
      marginAmount,
      t,
    })

    if (validationError) {
      notifications.show({ color: 'red', message: validationError })
      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      const payload = isSend ? null : buildSadPayload({
        isSend: false,
        marginAmount,
        sad,
        selectedClient,
        selectedClientAgreement,
        selectedOrganization,
        selectedOrganizationClient,
        selectedOrganizationClientAgreement,
        selectedStatham,
        selectedStathamCar,
      })
      const updatedSad = isSend
        ? await sendSad(sad.NetUid as string)
        : shouldUseSaleUpdate(payload as Sad, mode)
          ? await updateSaleSad(payload as Sad)
          : await updateSad(payload as Sad)

      if (updatedSad) {
        setSad(updatedSad)
        hydrateEditorState(updatedSad, organizations)
      }

      notifications.show({ color: 'green', message: isSend ? t('SAD проведено') : t('SAD збережено') })
    } catch (saveError) {
      notifications.show({ color: 'red', message: getErrorMessage(saveError, t('Не вдалося зберегти SAD')) })
    } finally {
      setSaving(false)
    }
  }

  function deleteItem(item: SadItem) {
    if (!sad) {
      return
    }

    updateLocalSad((currentSad) => ({
      ...currentSad,
      SadItems: (currentSad.SadItems || []).filter((sadItem) => getEntityKey(sadItem) !== getEntityKey(item)),
    }))
    setDeleteItemTarget(null)
  }

  async function addSadItems(items: SadItem[]) {
    if (!canEdit || !sad || items.length === 0) {
      return
    }

    const nextSad: Sad = {
      ...sad,
      SadItems: [...(sad.SadItems || []), ...items],
    }
    const payload = buildSadPayload({
      isSend: false,
      marginAmount,
      sad: nextSad,
      selectedClient,
      selectedClientAgreement,
      selectedOrganization,
      selectedOrganizationClient,
      selectedOrganizationClientAgreement,
      selectedStatham,
      selectedStathamCar,
    })

    if (!tryStartSaving()) {
      return
    }

    try {
      const updatedSad = await updateSad(payload)

      if (updatedSad) {
        setSad(updatedSad)
        hydrateEditorState(updatedSad, organizations)
      } else {
        setSad(payload)
      }

      notifications.show({ color: 'green', message: t('Товари додано') })
    } catch (saveError) {
      notifications.show({ color: 'red', message: getErrorMessage(saveError, t('Не вдалося додати товари')) })
    } finally {
      setSaving(false)
    }
  }

  async function persistDocuments(nextSad?: Sad | null) {
    if (nextSad) {
      setSad(nextSad)
      return
    }

    reload()
  }

  if (isLoading) {
    return <LoadingState label={t('Завантаження SAD')} />
  }

  if (error) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />}>
        {error}
      </Alert>
    )
  }

  if (!sad) {
    return (
      <Alert color="yellow" icon={<CircleAlert size={18} />}>
        {t('SAD не знайдено')}
      </Alert>
    )
  }

  return (
    <Stack gap="md">
      <Group align="center" justify="space-between">
        <Group gap="sm">
          <Badge className={`app-role-pill ${isSent ? 'is-green' : 'is-gray'}`} variant="light">{status}</Badge>
          <Badge className="app-role-pill is-gray" variant="light">{getSadTypeLabel(sad.SadType)}</Badge>
        </Group>
        <Group>
          {canManageDocuments && <Button leftSection={<FileUp size={16} />} variant="outline" onClick={() => setDocumentsOpen(true)}>
            {t('Документи')}
          </Button>}
          {canExportDocuments && <Button
            leftSection={<Download size={16} />}
            variant="outline"
            onClick={async () => {
              if (!sad.NetUid) {
                return
              }

              try {
                setDownloadDocument(await getSadDocuments(sad.NetUid))
              } catch (downloadError) {
                notifications.show({ color: 'red', message: getErrorMessage(downloadError, t('Не вдалося отримати документи')) })
              }
            }}
          >
            {t('Завантажити')}
          </Button>}
          {canEdit && !isSent && mode !== 'sale' && !sad.IsFromSale && (
              <Button leftSection={<Plus size={16} />} onClick={() => setAddItemsOpen(true)}>
              {t('Додати товар')}
            </Button>
          )}
          {canEdit && !isSent && mode === 'base' && isEditorDirty && (
            <Button color="gray" disabled={isSaving} variant="subtle" onClick={revertEditorChanges}>
              {t('Скасувати')}
            </Button>
          )}
          {canEdit && !isSent && mode !== 'tir' && (
            <Button disabled={isSaving || (mode === 'base' && !isEditorDirty)} variant="outline" onClick={() => saveSad(false)}>
              {t('Зберегти')}
            </Button>
          )}
          {canSend && !isSent && (
            <Button disabled={isEditorDirty} loading={isSaving} onClick={() => saveSad(true)}>
              {t('Провести')}
            </Button>
          )}
        </Group>
      </Group>

      <Card withBorder radius="sm">
        <Stack>
          <Text fw={600}>{t('Реквізити')}</Text>
          <SimpleGrid cols={{ base: 1, md: 2, xl: 4 }}>
            <Select
              data={toSelectOptions(organizations, getOrganizationName)}
              disabled={isReadonly}
              label={t('Організація')}
              searchable
              value={selectedOrganizationNetId || null}
              onChange={(value) => setSelectedOrganizationNetId(value || '')}
            />
            <NumberInput
              classNames={{ input: 'app-money' }}
              decimalScale={2}
              disabled={isReadonly || (mode === 'tir' && Boolean(sad.IsFromSale))}
              label={t('Маржа')}
              min={0}
              value={marginAmount}
              onChange={(value) => setMarginAmount(value === '' ? '' : numberInputValue(value))}
            />
            <Select
              data={toSelectOptions([sad.Statham, ...stathams], getStathamName)}
              disabled={isReadonly}
              label={t('Перевізник')}
              searchable
              value={selectedStathamNetId || null}
              onChange={selectStatham}
              onSearchChange={handleStathamSearch}
            />
            <Select
              data={toSelectOptions([sad.StathamCar, ...(selectedStatham?.StathamCars || [])], getCarName)}
              disabled={isReadonly || !selectedStatham}
              label={t('Авто')}
              searchable
              value={selectedStathamCarNetId || null}
              onChange={(value) => setSelectedStathamCarNetId(value || '')}
            />
          </SimpleGrid>
          {mode === 'base' && sad.SadType !== SAD_TYPES.TIR && (
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              <Select
                data={toSelectOptions([sad.Client, ...clients], getClientName)}
                disabled={isReadonly}
                label={t('Клієнт')}
                searchable
                value={selectedClientNetId || null}
                onChange={selectClient}
                onSearchChange={handleClientSearch}
              />
              <Select
                data={toSelectOptions([sad.ClientAgreement, ...clientAgreements], getClientAgreementName)}
                disabled={isReadonly || !selectedClient}
                label={t('Договір')}
                searchable
                value={selectedClientAgreementNetId || null}
                onChange={(value) => setSelectedClientAgreementNetId(value || '')}
              />
            </SimpleGrid>
          )}
          {mode === 'tir' && !sad.IsFromSale && (
            <SimpleGrid cols={{ base: 1, md: 2 }}>
              <Select
                data={toSelectOptions([sad.OrganizationClient, ...organizationClients], getClientName)}
                disabled={isReadonly}
                label={t('Клієнт організації')}
                searchable
                value={selectedOrganizationClientNetId || null}
                onChange={selectOrganizationClient}
                onSearchChange={handleOrganizationClientSearch}
              />
              <Select
                data={toSelectOptions(
                  [sad.OrganizationClientAgreement, ...(selectedOrganizationClient?.OrganizationClientAgreements || [])],
                  getOrganizationClientAgreementName,
                )}
                disabled={isReadonly || !selectedOrganizationClient}
                label={t('Договір клієнта організації')}
                searchable
                value={selectedOrganizationClientAgreementNetId || null}
                onChange={(value) => setSelectedOrganizationClientAgreementNetId(value || '')}
              />
            </SimpleGrid>
          )}
        </Stack>
      </Card>

      {mode === 'tir' ? (
        <TirMovementPanel
          isSaving={isSaving}
          readonly={isSent || !canEditPallets}
          sad={sad}
          setSad={setSad}
          onPersist={async (nextSad) => {
            if (!tryStartSaving()) {
              return
            }
            try {
              const updatedSad = await updateSadPallets(nextSad)
              if (updatedSad) {
                setSad(updatedSad)
              }
              notifications.show({ color: 'green', message: t('Палети оновлено') })
            } catch (saveError) {
              notifications.show({ color: 'red', message: getErrorMessage(saveError, t('Не вдалося оновити палети')) })
            } finally {
              setSaving(false)
            }
          }}
        />
      ) : (
        <SadItemsPanel
          mode={mode}
          readonly={isReadonly}
          sad={sad}
          onDelete={setDeleteItemTarget}
          onUpdateItem={(item) => {
            updateLocalSad((currentSad) => ({
              ...currentSad,
              SadItems: (currentSad.SadItems || []).map((currentItem) =>
                getEntityKey(currentItem) === getEntityKey(item) ? item : currentItem,
              ),
            }))
          }}
        />
      )}

      <SadTotals sad={sad} />

      {documentsOpen && (
        <SadDocumentsModal
          canDelete={canDeleteDocuments}
          canUpload={canUploadDocuments}
          opened={documentsOpen}
          sad={sad}
          onClose={() => setDocumentsOpen(false)}
          onUpdated={(nextSad) => void persistDocuments(nextSad)}
        />
      )}

      {canExportDocuments && downloadDocument ? (
        <DownloadDocumentsModal
          document={downloadDocument}
          opened
          onClose={() => setDownloadDocument(null)}
        />
      ) : null}

      {canEdit && addItemsOpen ? (
        <Suspense fallback={null}>
          <LazySadAddItemsModal
            opened
            sad={sad}
            onAdd={(items) => void addSadItems(items)}
            onClose={() => setAddItemsOpen(false)}
          />
        </Suspense>
      ) : null}

      {canEdit && deleteItemTarget ? (
        <AppModal className="app-compact-form" centered opened title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити позицію')}</span>} onClose={() => setDeleteItemTarget(null)}>
          <Stack>
            <Text>{t('Позицію буде прибрано з SAD після наступного збереження.')}</Text>
            <AppModalFooter>
              <Button color="gray" variant="default" onClick={() => setDeleteItemTarget(null)}>
                {t('Скасувати')}
              </Button>
              <Button color="red" onClick={() => deleteItem(deleteItemTarget)}>
                {t('Видалити')}
              </Button>
            </AppModalFooter>
          </Stack>
        </AppModal>
      ) : null}
    </Stack>
  )
}

function SadItemsPanel({
  mode,
  onDelete,
  onUpdateItem,
  readonly,
  sad,
}: {
  mode: EditorMode
  onDelete: (item: SadItem) => void
  onUpdateItem: (item: SadItem) => void
  readonly: boolean
  sad: Sad
}) {
  const { t } = useI18n()
  const columns = useMemo<DataTableColumn<SadItem>[]>(
    () => [
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (item) => getItemProduct(item)?.VendorCode,
        width: 160,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => getItemProduct(item)?.Name,
        minWidth: 260,
      },
      {
        id: 'supplier',
        header: t('Постачальник'),
        accessor: (item) => getClientName(item.Supplier),
        width: 180,
      },
      {
        id: 'qty',
        header: t('Кількість'),
        accessor: (item) => item.ChangedQty ?? item.Qty,
        cell: (item) => mode === 'base' && !readonly ? (
          <NumberInput
            decimalScale={3}
            min={0}
            size="xs"
            value={item.ChangedQty ?? item.Qty ?? 0}
            onChange={(value) => onUpdateItem({ ...item, ChangedQty: numberInputValue(value) })}
          />
        ) : (
          formatQty(item.Qty)
        ),
        align: 'right',
        width: 130,
      },
      {
        id: 'unitPrice',
        header: t('Ціна за одиницю'),
        accessor: (item) => item.UnitPrice,
        cell: (item) => formatNumber(item.UnitPrice),
        align: 'right',
        width: 130,
      },
      {
        id: 'amount',
        header: t('EUR'),
        accessor: (item) => item.TotalAmount,
        cell: (item) => formatNumber(item.TotalAmount),
        align: 'right',
        width: 120,
      },
      {
        id: 'amountMargin',
        header: t('EUR (margin)'),
        accessor: (item) => item.TotalAmountWithMargin,
        cell: (item) => formatNumber(item.TotalAmountWithMargin),
        align: 'right',
        width: 130,
      },
      {
        id: 'amountLocal',
        header: t('Місцева валюта'),
        accessor: (item) => item.TotalAmountLocal,
        cell: (item) => formatNumber(item.TotalAmountLocal),
        align: 'right',
        width: 120,
      },
      {
        id: 'weight',
        header: t('Вага'),
        accessor: (item) => item.TotalNetWeight,
        cell: (item) => formatQty(item.TotalNetWeight),
        align: 'right',
        width: 120,
      },
      {
        id: 'comment',
        header: t('Коментар'),
        accessor: (item) => item.Comment,
        minWidth: 180,
      },
      {
        id: 'actions',
        header: '',
        cell: (item) => !readonly && mode === 'base' ? (
          <Group justify="flex-end">
            <TableRowAction action="delete" label={t('Видалити')} onClick={() => onDelete(item)} />
          </Group>
        ) : null,
        enableSorting: false,
        width: 70,
      },
    ],
    [mode, onDelete, onUpdateItem, readonly, t],
  )

  return (
    <Card withBorder p={0} radius="sm">
      <DataTable
        columns={columns}
        data={sad.SadItems || []}
        defaultLayout={SAD_ITEMS_TABLE_DEFAULT_LAYOUT}
        emptyText={t('Позицій немає')}
        getRowId={(item, index) => getEntityKey(item) || String(index)}
        minWidth={1180}
        tableId={`sad-items-${mode}`}
      />
    </Card>
  )
}

function TirMovementPanel({
  isSaving,
  onPersist,
  readonly,
  sad,
  setSad,
}: {
  isSaving: boolean
  onPersist: (sad: Sad) => Promise<void>
  readonly: boolean
  sad: Sad
  setSad: (sad: Sad) => void
}) {
  const { t } = useI18n()
  const [moveModalOpen, setMoveModalOpen] = useState(false)
  const [deletePalletTarget, setDeletePalletTarget] = useState<SadPallet | null>(null)
  const [palletTypes, setPalletTypes] = useState<SadPalletType[]>([])
  const selectedSourceItems = useMemo(() => (sad.SadItems || []).filter((item) => item.IsSelected), [sad.SadItems])
  const selectedPalletItems = useMemo(
    () => (sad.SadPallets || []).flatMap((pallet) => (pallet.SadPalletItems || []).filter((item) => item.IsSelected)),
    [sad.SadPallets],
  )

  useEffect(() => {
    if (readonly) {
      return
    }

    let ignore = false

    async function loadPalletTypes() {
      try {
        const loadedTypes = await getSadPalletTypes()
        if (!ignore) {
          setPalletTypes(loadedTypes)
        }
      } catch (loadError) {
        notifications.show({ color: 'red', message: getErrorMessage(loadError, t('Не вдалося завантажити типи палет')) })
      }
    }

    void loadPalletTypes()

    return () => {
      ignore = true
    }
  }, [readonly, t])

  function updateSourceItem(item: SadItem) {
    setSad({
      ...sad,
      SadItems: (sad.SadItems || []).map((currentItem) => getEntityKey(currentItem) === getEntityKey(item) ? item : currentItem),
    })
  }

  function updatePalletItem(item: SadPalletItem) {
    setSad({
      ...sad,
      SadPallets: (sad.SadPallets || []).map((pallet) => ({
        ...pallet,
        IsDirty: (pallet.SadPalletItems || []).some((currentItem) => getEntityKey(currentItem) === getEntityKey(item)) || pallet.IsDirty,
        SadPalletItems: (pallet.SadPalletItems || []).map((currentItem) =>
          getEntityKey(currentItem) === getEntityKey(item) ? item : currentItem,
        ),
      })),
    })
  }

  function moveLeft() {
    if (!selectedPalletItems.length) {
      return
    }

    const selectedKeys = new Set(selectedPalletItems.map(getEntityKey))

    setSad({
      ...sad,
      SadPallets: (sad.SadPallets || []).map((pallet) => ({
        ...pallet,
        SadPalletItems: (pallet.SadPalletItems || []).filter((item) => !selectedKeys.has(getEntityKey(item))),
      })),
    })
  }

  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, xl: 3 }} spacing="md">
        <Card withBorder p={0} radius="sm" style={{ minWidth: 0 }}>
          <SadSourceItemsTable
            items={sad.SadItems || []}
            readonly={readonly}
            onSelectAll={() => {
              const shouldSelect = (sad.SadItems || []).some((item) => (item.UnpackedQty || 0) > 0 && !item.IsSelected)
              setSad({
                ...sad,
                SadItems: (sad.SadItems || []).map((item) => (item.UnpackedQty || 0) > 0 ? { ...item, IsSelected: shouldSelect } : item),
              })
            }}
            onUpdate={updateSourceItem}
          />
        </Card>

        <Stack align="center" justify="center">
          <Button
            disabled={readonly || selectedSourceItems.length === 0}
            leftSection={<ArrowRight size={16} />}
            variant="outline"
            onClick={() => setMoveModalOpen(true)}
          >
            {t('До палети')}
          </Button>
          <Button
            disabled={readonly || selectedPalletItems.length === 0}
            leftSection={<ArrowLeft size={16} />}
            variant="outline"
            onClick={moveLeft}
          >
            {t('Повернути')}
          </Button>
        </Stack>

        <Card withBorder p={0} radius="sm" style={{ minWidth: 0 }}>
          <SadPalletsTable
            pallets={sad.SadPallets || []}
            readonly={readonly}
            onDeletePallet={setDeletePalletTarget}
            onUpdateItem={updatePalletItem}
          />
        </Card>
      </SimpleGrid>

      {!readonly && (
        <Group justify="flex-end">
          <Button
            loading={isSaving}
            onClick={() => {
              if (hasPalletItemErrors(sad)) {
                notifications.show({ color: 'red', message: t('Виправте кількість у палетах перед збереженням') })
                return
              }

              void onPersist(cleanPalletDrafts(sad))
            }}
          >
            {t('Зберегти палети')}
          </Button>
        </Group>
      )}

      <MoveItemsModal
        opened={moveModalOpen}
        palletTypes={palletTypes}
        sad={sad}
        selectedItems={selectedSourceItems}
        onClose={() => setMoveModalOpen(false)}
        onMove={(nextSad) => {
          setSad(nextSad)
          setMoveModalOpen(false)
        }}
      />

      <AppModal className="app-compact-form" centered opened={Boolean(deletePalletTarget)} title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Видалити палету')}</span>} onClose={() => setDeletePalletTarget(null)}>
        <Stack>
          <Text>{t('Палету буде прибрано з SAD після наступного збереження.')}</Text>
          <AppModalFooter>
            <Button color="gray" variant="default" onClick={() => setDeletePalletTarget(null)}>
              {t('Скасувати')}
            </Button>
            <Button
              color="red"
              onClick={() => {
                if (!deletePalletTarget) {
                  return
                }

                setSad({
                  ...sad,
                  SadPallets: (sad.SadPallets || []).filter((currentPallet) => getEntityKey(currentPallet) !== getEntityKey(deletePalletTarget)),
                })
                setDeletePalletTarget(null)
              }}
            >
              {t('Видалити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </Stack>
  )
}

function SadSourceItemsTable({
  items,
  onSelectAll,
  onUpdate,
  readonly,
}: {
  items: SadItem[]
  onSelectAll: () => void
  onUpdate: (item: SadItem) => void
  readonly: boolean
}) {
  const { t } = useI18n()
  const selectableItems = items.filter((item) => (item.UnpackedQty || 0) > 0)
  const isAllSelected = selectableItems.length > 0 && selectableItems.every((item) => item.IsSelected)
  const columns = useMemo<DataTableColumn<SadItem>[]>(
    () => [
      {
        id: 'select',
        header: (
          <Checkbox
            aria-label={t('Вибрати всі')}
            checked={isAllSelected}
            disabled={readonly || selectableItems.length === 0}
            onChange={onSelectAll}
          />
        ),
        cell: (item) => (
          <Checkbox
            aria-label={t('Вибрати')}
            checked={Boolean(item.IsSelected)}
            disabled={readonly || (item.UnpackedQty || 0) <= 0}
            onChange={() => onUpdate({ ...item, IsSelected: !item.IsSelected })}
          />
        ),
        enableSorting: false,
        width: 54,
      },
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (item) => getItemProduct(item)?.VendorCode,
        width: 150,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => getItemProduct(item)?.Name,
        minWidth: 240,
      },
      {
        id: 'qty',
        header: t('К-сть'),
        accessor: (item) => item.Qty,
        cell: (item) => formatQty(item.Qty),
        align: 'right',
        width: 100,
      },
      {
        id: 'unpacked',
        header: t('Не в палеті'),
        accessor: (item) => item.UnpackedQty,
        cell: (item) => formatQty(item.UnpackedQty),
        align: 'right',
        width: 120,
      },
    ],
    [isAllSelected, onSelectAll, onUpdate, readonly, selectableItems.length, t],
  )

  return (
    <DataTable
      columns={columns}
      data={items}
      defaultLayout={SAD_ITEMS_TABLE_DEFAULT_LAYOUT}
      emptyText={t('Позицій немає')}
      getRowId={(item, index) => getEntityKey(item) || String(index)}
      minWidth={760}
      tableId="sad-tir-source-items"
    />
  )
}

function SadPalletsTable({
  onDeletePallet,
  onUpdateItem,
  pallets,
  readonly,
}: {
  onDeletePallet: (pallet: SadPallet) => void
  onUpdateItem: (item: SadPalletItem) => void
  pallets: SadPallet[]
  readonly: boolean
}) {
  const { t } = useI18n()
  const rows = useMemo<PalletTableRow[]>(
    () =>
      pallets.flatMap((pallet, palletIndex) =>
        (pallet.SadPalletItems || []).map((item, itemIndex) => ({
          ...item,
          __pallet: pallet,
          __rowId: `${getEntityKey(pallet) || palletIndex}-${getEntityKey(item) || itemIndex}`,
        })),
      ),
    [pallets],
  )
  const columns = useMemo<DataTableColumn<PalletTableRow>[]>(
    () => [
      {
        id: 'select',
        header: '',
        cell: (item) => (
          <Checkbox
            aria-label={t('Вибрати')}
            checked={Boolean(item.IsSelected)}
            disabled={readonly}
            onChange={() => onUpdateItem({ ...item, IsSelected: !item.IsSelected })}
          />
        ),
        enableSorting: false,
        width: 54,
      },
      {
        id: 'pallet',
        header: t('Палета'),
        accessor: (item) => item.__pallet.Number,
        cell: (item) => (
          <Group gap={8} wrap="nowrap">
            <Package size={14} />
            <Text size="sm">{item.__pallet.Number || t('Без номера')}</Text>
          </Group>
        ),
        width: 150,
      },
      {
        id: 'vendorCode',
        header: t('Артикул'),
        accessor: (item) => getItemProduct(item.SadItem || undefined)?.VendorCode,
        width: 150,
      },
      {
        id: 'product',
        header: t('Товар'),
        accessor: (item) => getItemProduct(item.SadItem || undefined)?.Name,
        minWidth: 240,
      },
      {
        id: 'qty',
        header: t('К-сть'),
        accessor: (item) => item.ChangedQty ?? item.Qty,
        cell: (item) => readonly ? formatQty(item.Qty) : (
          <NumberInput
            decimalScale={3}
            error={item.IsError}
            min={0}
            size="xs"
            value={item.ChangedQty ?? item.Qty ?? 0}
            onChange={(value) => {
              const changedQty = numberInputValue(value)
              onUpdateItem({
                ...item,
                ChangedQty: changedQty,
                IsDirty: true,
                IsError: changedQty <= 0,
              })
            }}
          />
        ),
        align: 'right',
        width: 120,
      },
      {
        id: 'actions',
        header: '',
        cell: (item) => !readonly ? (
          <TableRowAction
            action="delete"
            label={t('Видалити палету')}
            onClick={() => onDeletePallet(item.__pallet)}
          />
        ) : null,
        enableSorting: false,
        width: 70,
      },
    ],
    [onDeletePallet, onUpdateItem, readonly, t],
  )

  return (
    <DataTable
      columns={columns}
      data={rows}
      defaultLayout={SAD_ITEMS_TABLE_DEFAULT_LAYOUT}
      emptyText={t('Палет немає')}
      getRowId={(item) => item.__rowId}
      minWidth={840}
      tableId="sad-tir-pallet-items"
    />
  )
}

function MoveItemsModal({
  onClose,
  onMove,
  opened,
  palletTypes,
  sad,
  selectedItems,
}: {
  onClose: () => void
  onMove: (sad: Sad) => void
  opened: boolean
  palletTypes: SadPalletType[]
  sad: Sad
  selectedItems: SadItem[]
}) {
  if (!opened) {
    return null
  }

  return (
    <MoveItemsModalContent
      palletTypes={palletTypes}
      sad={sad}
      selectedItems={selectedItems}
      onClose={onClose}
      onMove={onMove}
    />
  )
}

function MoveItemsModalContent({
  onClose,
  onMove,
  palletTypes,
  sad,
  selectedItems,
}: {
  onClose: () => void
  onMove: (sad: Sad) => void
  palletTypes: SadPalletType[]
  sad: Sad
  selectedItems: SadItem[]
}) {
  const { t } = useI18n()
  const [isNewPallet, setNewPallet] = useState(() => (sad.SadPallets || []).length === 0)
  const [palletNumber, setPalletNumber] = useState('')
  const [palletNetId, setPalletNetId] = useState(() => (sad.SadPallets || [])[0]?.NetUid || '')
  const [palletTypeNetId, setPalletTypeNetId] = useState(() => palletTypes[0]?.NetUid || '')

  function move() {
    if (!isNewPallet && !palletNetId) {
      notifications.show({ color: 'red', message: t('Оберіть палету') })
      return
    }

    if (isNewPallet && !palletNumber.trim()) {
      notifications.show({ color: 'red', message: t('Вкажіть номер палети') })
      return
    }

    const selectedPalletType = findByNetUid(palletTypes, palletTypeNetId)
    const palletItems = selectedItems.map<SadPalletItem>((item, index) => ({
      IsDirty: true,
      Qty: item.UnpackedQty || item.Qty || 0,
      SadItem: { ...item, IsSelected: false },
      SadItemId: item.Id,
      NetUid: `draft-${Date.now()}-${index}`,
    }))

    const nextSadItems = (sad.SadItems || []).map((item) =>
      selectedItems.some((selectedItem) => getEntityKey(selectedItem) === getEntityKey(item)) ? { ...item, IsSelected: false } : item,
    )

    const nextPallets = isNewPallet
      ? [
          ...(sad.SadPallets || []),
          {
            IsDirty: true,
            Number: palletNumber.trim(),
            SadPalletItems: palletItems,
            SadPalletType: selectedPalletType || undefined,
          },
        ]
      : (sad.SadPallets || []).map((pallet) =>
          pallet.NetUid === palletNetId
            ? {
                ...pallet,
                IsDirty: true,
                SadPalletItems: [...(pallet.SadPalletItems || []), ...palletItems],
              }
            : pallet,
        )

    onMove({
      ...sad,
      SadItems: nextSadItems,
      SadPallets: nextPallets,
    })
  }

  return (
    <AppModal className="app-compact-form" centered opened size="lg" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Перемістити в палету')}</span>} onClose={onClose}>
      <Stack>
        <Alert color="orange" variant="light">
          {t('До палети буде додано')} {selectedItems.length} {t('позицій. Кількість береться з поля "Не в палеті".')}
        </Alert>
        <Checkbox
          checked={isNewPallet}
          label={t('Створити нову палету')}
          onChange={(event) => setNewPallet(event.currentTarget.checked)}
        />
        {isNewPallet ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label={t('Номер палети')} value={palletNumber} onChange={(event) => setPalletNumber(event.currentTarget.value)} />
            <Select
              data={toSelectOptions(palletTypes, (type) => type.Name || '')}
              label={t('Тип палети')}
              searchable
              value={palletTypeNetId || null}
              onChange={(value) => setPalletTypeNetId(value || '')}
            />
          </SimpleGrid>
        ) : (
          <Select
            data={toSelectOptions(sad.SadPallets || [], (pallet) => pallet.Number || '')}
            label={t('Палета')}
            searchable
            value={palletNetId || null}
            onChange={(value) => setPalletNetId(value || '')}
          />
        )}
        <AppModalFooter>
          <Button color="gray" variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button onClick={move}>{t('Перемістити')}</Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

function SadDocumentsModal({
  canDelete,
  canUpload,
  onClose,
  onUpdated,
  opened,
  sad,
}: {
  canDelete: boolean
  canUpload: boolean
  onClose: () => void
  onUpdated: (sad: Sad | null) => void
  opened: boolean
  sad: Sad
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const [files, setFiles] = useState<File[]>([])
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  async function uploadFiles() {
    if (!canUpload || !sad.NetUid || !files.length) {
      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      const nextSad = await uploadSadDocuments(sad.NetUid, files)
      notifications.show({ color: 'green', message: t('Документи завантажено') })
      onUpdated(nextSad)
      onClose()
    } catch (uploadError) {
      notifications.show({ color: 'red', message: getErrorMessage(uploadError, t('Не вдалося завантажити документи')) })
    } finally {
      setSaving(false)
    }
  }

  async function removeDocument(document: SadDocument) {
    return runActionOnce('removeDocument', async () => {
      if (!canDelete || !document.NetUid) {
        return
      }

      try {
        await deleteSadDocument(document.NetUid)
        notifications.show({ color: 'green', message: t('Документ видалено') })
        onUpdated({
          ...sad,
          SadDocuments: (sad.SadDocuments || []).filter((item) => item.NetUid !== document.NetUid),
        })
      } catch (deleteError) {
        notifications.show({ color: 'red', message: getErrorMessage(deleteError, t('Не вдалося видалити документ')) })
      }
    })
  }

  return (
    <AppModal className="app-compact-form" centered opened={opened} size="lg" title={<span style={{ fontFamily: 'var(--font-mono)' }}>{t('Документи SAD')}</span>} onClose={onClose}>
      <Stack>
        {canUpload && <FileInput
          clearable
          label={t('Файли')}
          multiple
          value={files}
          onChange={(value) => setFiles(value || [])}
        />}
        <Divider />
        <Stack gap={8}>
          {(sad.SadDocuments || []).length === 0 && (
            <Text c="dimmed" size="sm">{t('Документів немає')}</Text>
          )}
          {(sad.SadDocuments || []).map((document) => (
            <Group key={getEntityKey(document)} justify="space-between">
              <Box>
                <Text size="sm">{document.FileName || t('Документ')}</Text>
                <Text c="dimmed" size="xs">{document.ContentType}</Text>
              </Box>
              {canDelete && <Tooltip label={t('Видалити')}>
                <ActionIcon aria-label={t('Видалити')} color="red" size="sm" variant="subtle" onClick={() => removeDocument(document)}>
                  <Trash2 size={16} />
                </ActionIcon>
              </Tooltip>}
            </Group>
          ))}
        </Stack>
        <AppModalFooter>
          <Button color="gray" disabled={isSaving} variant="default" onClick={onClose}>
            {t('Закрити')}
          </Button>
          {canUpload && <Button disabled={!files.length} loading={isSaving} onClick={uploadFiles}>
            {t('Завантажити')}
          </Button>}
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}
