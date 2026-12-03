import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
import { Alert, Stack } from '@mantine/core'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { notifications } from '@mantine/notifications'
import { CircleAlert } from 'lucide-react'
import { type FormEvent, lazy, Suspense, useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getOverlayReturnTarget } from '../../../shared/routing/overlayNavigation'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useAuth } from '../../auth/useAuth'
import {
  deleteClient,
  getClientForRegistryById,
  setClientMainClient,
  setClientMainManager,
  updateClient,
  updateClientEcommerceSettings,
} from '../api/clientFormApi'
import {
  getClientCommercialStructureForRegistry,
  getClientIdentityAttention,
} from '../api/clientsApi'
import { uploadClientContract } from '../api/clientCabinetApi'
import {
  createCountry,
  createIncoterm,
  createRegion,
  getAvailableRegionCode,
} from '../api/clientLookupsApi'
import { useClientFormLookups } from '../hooks/useClientFormLookups'
import { useAutoDismissNotice } from '../hooks/useAutoDismissNotice'
import { useClientSourceOwnership } from '../clientSourceOwnership'
import { applyPendingDiscountDraft } from '../components/pricing/pendingDiscountDraft'
import type { DiscountsTreeDraft } from '../components/pricing/DiscountsTree'
import {
  ClientEditActions,
  ClientEditBody,
  ClientEditTitle,
  ClientIdentityAttentionBanner,
  DeleteClientModal,
} from '../components/ClientEditSections'
import { buildClientFolderTree } from '../clientFolderTree'
import { type ClientFormErrors, validateClientForm } from '../components/form/validateClientForm'
import {
  EDIT_CLIENT_ACTIVE_PERMISSION,
  CHANGE_CLIENT_ECOMMERCE_PASSWORD_PERMISSION,
  CREATE_CLIENT_COUNTRY_PERMISSION,
  CREATE_CLIENT_INCOTERM_PERMISSION,
  CREATE_CLIENT_REGION_PERMISSION,
  EDIT_CLIENT_DELETE_PERMISSION,
  EDIT_CLIENT_PERMISSION,
  EDIT_CLIENT_TYPE_PERMISSION,
} from '../permissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import type {
  Client,
  ClientCommercialStructure,
  ClientContractDocument,
  ClientIdentityAttentionSummary,
  ClientType,
  ClientTypeRole,
  Currency,
  Manager,
  Region,
} from '../types'
import {
  buildEditSteps,
  CLIENT_TYPE_PROVIDER,
  type ClientEditRouteState,
  DEFAULT_POLAND_REGION_CODE,
  DEFAULT_UKRAINIAN_REGION_CODE,
  getClientRole,
  getClientType,
  isAbortError,
  isLookupBackedEditStep,
  isRootSharedEditStep,
} from '../utils/clientEditHelpers'
import './client-edit-page.css'

const EditClientTypePanel = lazy(() =>
  import('../components/EditClientTypePanel').then((module) => ({ default: module.EditClientTypePanel })),
)

export { ClientEditActions }

export function ClientEditPage() {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { netid, step, productNetId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { hasPermission } = useAuth()
  const [client, setClient] = useValueState<Client | null>(null)
  const [commercialStructure, setCommercialStructure] = useValueState<ClientCommercialStructure | null>(null)
  const [structureRevision, setStructureRevision] = useValueState(0)
  const [selectedFolderClientNetUid, setSelectedFolderClientNetUid] = useValueState<string | null>(null)
  const [folderClient, setFolderClient] = useValueState<Client | null>(null)
  const [identityAttention, setIdentityAttention] = useValueState<ClientIdentityAttentionSummary | null>(null)
  const [error, setError] = useValueState<string | null>(null)
  const [structureError, setStructureError] = useValueState<string | null>(null)
  const [folderClientError, setFolderClientError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isStructureLoading, setStructureLoading] = useValueState(true)
  const [isFolderClientLoading, setFolderClientLoading] = useValueState(false)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [isDeleting, setDeleting, tryStartDeleting] = useBusyState()
  const [deleteModalOpened, setDeleteModalOpened] = useValueState(false)
  const [typePanelOpened, setTypePanelOpened] = useValueState(false)
  const [isLoadingRegionCode, setLoadingRegionCode] = useValueState(false)
  const [isUploadingDocuments, setUploadingDocuments, tryStartUploadingDocuments] = useBusyState()
  const [formErrors, setFormErrors] = useValueState<ClientFormErrors>({})
  const [pendingDocuments, setPendingDocuments] = useValueState<File[]>([])
  const [manualSourceOverrideClientNetId, setManualSourceOverrideClientNetId] = useValueState<string | null>(null)
  const originalRegionRef = useRef<{ regionNetUid?: string; regionCode?: Client['RegionCode'] }>({})
  const regionCodeRequestRef = useRef(0)
  const pendingDiscountDraftRef = useRef<{
    clientNetUid: string
    draft: DiscountsTreeDraft
  } | null>(null)
  const selectedFolderClientNetUidRef = useRef<string | null>(null)
  const routeState = location.state as ClientEditRouteState | null
  const basePath = location.pathname.startsWith('/suppliers/edit') ? '/suppliers/edit' : '/clients/edit'
  const returnPath = routeState?.returnPath || (basePath === '/suppliers/edit' ? '/suppliers' : '/clients')
  const steps = useMemo(() => buildEditSteps(client, hasPermission), [client, hasPermission])
  const activeStep = steps.find((item) => item.value === step)
  const firstStep = steps[0]
  const selectedStepValue = step || firstStep?.value || ''
  const folderTree = useMemo(
    () => client ? buildClientFolderTree(client, commercialStructure) : null,
    [client, commercialStructure],
  )
  const hasFolderTree = Boolean(folderTree)
  const usesFolderClient = Boolean(
    folderTree && !isRootSharedEditStep(selectedStepValue),
  )
  const selectedFolderClient = selectedFolderClientNetUid === client?.NetUid
    ? client
    : folderClient?.NetUid === selectedFolderClientNetUid
      ? folderClient
      : null
  const contentClient = usesFolderClient ? selectedFolderClient : client
  const role = useMemo(() => getClientRole(contentClient || client), [client, contentClient])
  const lookupRole = useMemo(() => getClientRole(client), [client])
  const { canEditClientLifecycle, isSourceManagedClient } = useClientSourceOwnership()
  const rootSourceManaged = isSourceManagedClient(client)
  const sourceManaged = isSourceManagedClient(contentClient)
  const canCreateClient = hasPermission(PermissionKeys.Clients.Client.Create)
  const canEditClient = hasPermission(EDIT_CLIENT_PERMISSION)
  const canEditContract = hasPermission(PermissionKeys.Clients.Contract.Edit)
  const canOpenClientDetails = hasPermission(PermissionKeys.Clients.Details.Open)
  const sourceOverrideEnabled = Boolean(
    sourceManaged
    && contentClient?.NetUid
    && manualSourceOverrideClientNetId === contentClient.NetUid,
  )
  const identityNotice = useAutoDismissNotice(
    identityAttention && identityAttention.AttentionLevel !== 'none'
      ? `identity:${identityAttention.ClientNetUid}:${identityAttention.AsOfUtc}:${(identityAttention.AttentionReasons || []).join(',')}`
      : null,
  )
  const {
    isLoading: isLoadingLookups,
    lookups,
    error: lookupsError,
    reloadCountries,
    reloadIncoterms,
    reloadRegions,
  } = useClientFormLookups({
    enabled: Boolean(client),
    needsProviderLookups: lookupRole.isProvider,
    needsBuyerLookups: lookupRole.isBuyer,
  })

  useEffect(() => {
    let cancelled = false

    async function loadClient() {
      if (!netid) {
        return
      }

      regionCodeRequestRef.current += 1
      setLoadingRegionCode(false)
      setLoading(true)
      setError(null)
      setCommercialStructure(null)
      setStructureError(null)
      setStructureLoading(true)
      setSelectedFolderClientNetUid(null)
      setFolderClient(null)
      setFolderClientError(null)

      try {
        const nextClient = await getClientForRegistryById(netid)

        if (!cancelled) {
          setClient(nextClient)
          if (!nextClient) {
            setStructureLoading(false)
          }
          originalRegionRef.current = {
            regionNetUid: nextClient?.Region?.NetUid,
            regionCode: nextClient?.RegionCode,
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити картку'))
          setClient(null)
          setStructureLoading(false)
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadClient()

    return () => {
      cancelled = true
    }
  }, [
    netid,
    setClient,
    setCommercialStructure,
    setError,
    setFolderClient,
    setFolderClientError,
    setLoading,
    setLoadingRegionCode,
    setSelectedFolderClientNetUid,
    setStructureError,
    setStructureLoading,
    t,
  ])

  useEffect(() => {
    if (!netid || client?.NetUid !== netid) {
      return
    }

    if (basePath === '/suppliers/edit') {
      setCommercialStructure(null)
      setStructureError(null)
      setStructureLoading(false)
      return
    }

    const controller = new AbortController()
    let cancelled = false
    setStructureLoading(true)
    setStructureError(null)

    void getClientCommercialStructureForRegistry(netid, controller.signal)
      .then((structure) => {
        if (cancelled) {
          return
        }
        setCommercialStructure(structure)
        if (!structure) {
          setStructureError(t('Сервер повернув неповне дерево клієнта'))
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled && !isAbortError(loadError)) {
          setCommercialStructure(null)
          setStructureError(
            loadError instanceof Error
              ? loadError.message
              : t('Не вдалося завантажити дерево клієнта'),
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setStructureLoading(false)
        }
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [
    basePath,
    client?.NetUid,
    netid,
    structureRevision,
    setCommercialStructure,
    setStructureError,
    setStructureLoading,
    t,
  ])

  useEffect(() => {
    selectedFolderClientNetUidRef.current = selectedFolderClientNetUid
  }, [selectedFolderClientNetUid])

  useEffect(() => {
    if (!folderTree) {
      setSelectedFolderClientNetUid(null)
      setFolderClient(null)
      setFolderClientError(null)
      setFolderClientLoading(false)
      return
    }

    setSelectedFolderClientNetUid((current) => {
      if (current && folderTree.items.some((item) => item.clientNetUid === current)) {
        return current
      }

      return folderTree.items.find((item) => item.clientNetUid === client?.NetUid)?.clientNetUid
        || folderTree.items[0]?.clientNetUid
        || null
    })
  }, [
    client?.NetUid,
    folderTree,
    setFolderClient,
    setFolderClientError,
    setFolderClientLoading,
    setSelectedFolderClientNetUid,
  ])

  useEffect(() => {
    if (
      !hasFolderTree
      || !selectedFolderClientNetUid
      || selectedFolderClientNetUid === client?.NetUid
    ) {
      setFolderClient(null)
      setFolderClientError(null)
      setFolderClientLoading(false)
      return
    }

    let cancelled = false
    setFolderClient(null)
    setFolderClientError(null)
    setFolderClientLoading(true)

    void getClientForRegistryById(selectedFolderClientNetUid)
      .then((nextClient) => {
        if (cancelled) {
          return
        }
        setFolderClient(nextClient)
        if (!nextClient) {
          setFolderClientError(t('Дочірню картку не знайдено'))
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setFolderClient(null)
          setFolderClientError(
            loadError instanceof Error
              ? loadError.message
              : t('Не вдалося завантажити дочірню картку'),
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFolderClientLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [
    client?.NetUid,
    hasFolderTree,
    selectedFolderClientNetUid,
    setFolderClient,
    setFolderClientError,
    setFolderClientLoading,
    t,
  ])

  useEffect(() => {
    if (!netid) {
      setIdentityAttention(null)
      return
    }

    const clientNetId = netid
    const controller = new AbortController()
    let cancelled = false

    async function loadIdentityAttention() {
      try {
        const attention = await getClientIdentityAttention(clientNetId, controller.signal)
        if (!cancelled) {
          setIdentityAttention(attention)
        }
      } catch {
        if (!cancelled) {
          setIdentityAttention(null)
        }
      }
    }

    void loadIdentityAttention()

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [netid, setIdentityAttention])

  const isSelectedFolderClientLoading = Boolean(
    usesFolderClient
    && selectedFolderClientNetUid
    && selectedFolderClientNetUid !== client?.NetUid
    && (isFolderClientLoading || folderClient?.NetUid !== selectedFolderClientNetUid),
  )
  const isWaitingForFolderSelection = Boolean(
    usesFolderClient
    && folderTree?.items.length
    && !selectedFolderClientNetUid,
  )
  const isBodyLoading = isLoading
    || isStructureLoading
    || isSelectedFolderClientLoading
    || isWaitingForFolderSelection
    || (isLoadingLookups && isLookupBackedEditStep(selectedStepValue))

  if (!netid) {
    return <Navigate to="/clients" replace />
  }

  // Redirect to the first step on the very first render (before the drawer
  // paints) so the editor mounts directly at the step route once — avoids the
  // open → close → reopen flicker that a post-load redirect would cause.
  if (firstStep && !step) {
    return <Navigate to={`${basePath}/${netid}/${firstStep.value}${location.search}`} state={location.state} replace />
  }

  // Invalid/stale step in the URL once the client (and its real steps) loaded.
  if (!isLoading && client && firstStep && !activeStep) {
    return <Navigate to={`${basePath}/${netid}/${firstStep.value}${location.search}`} state={location.state} replace />
  }

  function setField<K extends keyof Client>(key: K, value: Client[K]) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            [key]: value,
            ...(key === 'SupplierName' ? { Manufacturer: String(value || '') } : {}),
          }
        : currentClient,
    )
  }

  function handleClientChange(updatedClient: Client) {
    if (
      folderTree
      && !isRootSharedEditStep(selectedStepValue)
      && updatedClient.NetUid !== client?.NetUid
    ) {
      setFolderClient(updatedClient)
      return
    }

    setClient(updatedClient)
  }

  async function handleSetMainManager(target: Client, manager: Manager) {
    if (!target.NetUid || !target.Updated || !manager.NetUid) {
      return
    }

    const assignment = await setClientMainManager(target.NetUid, manager.NetUid, target.Updated)
    const applyAssignment = (current: Client | null) =>
      current && current.NetUid === assignment.ClientNetUid
        ? {
            ...current,
            MainManagerId: assignment.MainManagerId ?? undefined,
            Updated: assignment.Updated,
          }
        : current
    setClient(applyAssignment)
    setFolderClient(applyAssignment)
    notifications.show({
      color: 'green',
      message: t('Основного менеджера змінено'),
    })
  }

  async function handleSetMainClient(target: Client, mainClientNetUid: string | null) {
    if (!target.NetUid || !target.Updated) {
      return
    }

    const assignment = await setClientMainClient(target.NetUid, mainClientNetUid, target.Updated)
    const applyAssignment = (current: Client | null) =>
      current && current.NetUid === assignment.ClientNetUid
        ? {
            ...current,
            MainClientId: assignment.MainClientId ?? null,
            IsSubClient: assignment.IsSubClient,
            IsTradePoint: assignment.IsTradePoint,
            Updated: assignment.Updated,
          }
        : current
    setClient(applyAssignment)
    setFolderClient(applyAssignment)
    setStructureRevision((current) => current + 1)
    notifications.show({
      color: 'green',
      message: mainClientNetUid ? t('Головного клієнта змінено') : t('Клієнта відʼєднано від головного клієнта'),
    })
  }

  function handleFolderClientSelect(clientNetUid: string) {
    if (clientNetUid === selectedFolderClientNetUid) {
      return
    }

    selectedFolderClientNetUidRef.current = clientNetUid
    setSelectedFolderClientNetUid(clientNetUid)
    setFolderClient(null)
    setFolderClientError(null)
    setFormErrors({})
    setError(null)
  }

  function setClientTypeRole(clientType: ClientType, clientTypeRole: ClientTypeRole) {
    if (rootSourceManaged) {
      return
    }

    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientInRole: {
              ...currentClient.ClientInRole,
              ClientType: clientType,
              ClientTypeRole: clientTypeRole,
            },
          }
        : currentClient,
    )
  }

  function setBankField(key: 'BranchCode' | 'Swift' | 'BankAndBranch' | 'BankAddress', value: string) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientBankDetails: {
              ...currentClient.ClientBankDetails,
              [key]: value,
            },
          }
        : currentClient,
    )
  }

  function setAccountNumber(value: string) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientBankDetails: {
              ...currentClient.ClientBankDetails,
              AccountNumber: {
                ...currentClient.ClientBankDetails?.AccountNumber,
                AccountNumber: value,
              },
            },
          }
        : currentClient,
    )
  }

  function setIbanNumber(value: string) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientBankDetails: {
              ...currentClient.ClientBankDetails,
              ClientBankDetailIbanNo: {
                ...currentClient.ClientBankDetails?.ClientBankDetailIbanNo,
                IBANNO: value,
              },
            },
          }
        : currentClient,
    )
  }

  function setAccountNumberCurrency(currency: Currency | null) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientBankDetails: {
              ...currentClient.ClientBankDetails,
              AccountNumber: {
                ...currentClient.ClientBankDetails?.AccountNumber,
                Currency: currency || undefined,
              },
            },
          }
        : currentClient,
    )
  }

  function setIbanNumberCurrency(currency: Currency | null) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientBankDetails: {
              ...currentClient.ClientBankDetails,
              ClientBankDetailIbanNo: {
                ...currentClient.ClientBankDetails?.ClientBankDetailIbanNo,
                Currency: currency || undefined,
              },
            },
          }
        : currentClient,
    )
  }

  function setRegionCodeField(key: 'Value' | 'City' | 'District', value: string) {
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            RegionCode: {
              ...currentClient.RegionCode,
              [key]: value,
            },
          }
        : currentClient,
    )
  }

  async function handleRegionChange(region: Region | null) {
    const requestId = regionCodeRequestRef.current + 1
    regionCodeRequestRef.current = requestId

    if (!region) {
      setLoadingRegionCode(false)
      setClient((currentClient) =>
        currentClient
          ? {
              ...currentClient,
              Region: undefined,
              RegionCode: undefined,
            }
          : currentClient,
      )
      return
    }

    const targetClientNetUid = client?.NetUid
    setClient((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            Region: region,
          }
        : currentClient,
    )

    const original = originalRegionRef.current
    const originalCodeValue = original.regionCode?.Value
    const isDefaultRegionCode =
      originalCodeValue === DEFAULT_UKRAINIAN_REGION_CODE || originalCodeValue === DEFAULT_POLAND_REGION_CODE

    if (
      !isDefaultRegionCode
      && original.regionNetUid
      && region.NetUid === original.regionNetUid
      && client?.RegionCodeId
      && original.regionCode
    ) {
      setLoadingRegionCode(false)
      setClient((currentClient) =>
        currentClient
          ? {
              ...currentClient,
              Region: region,
              RegionCode: original.regionCode,
            }
          : currentClient,
      )
      return
    }

    setLoadingRegionCode(true)
    setError(null)

    try {
      const regionCode = await getAvailableRegionCode(region)

      if (regionCodeRequestRef.current !== requestId) {
        return
      }

      if (regionCode) {
        setClient((currentClient) =>
          currentClient
            && currentClient.NetUid === targetClientNetUid
            && currentClient.Region?.NetUid === region.NetUid
            ? {
                ...currentClient,
                RegionCode: regionCode,
              }
            : currentClient,
        )
      }
    } catch (regionCodeError) {
      if (regionCodeRequestRef.current === requestId) {
        setError(regionCodeError instanceof Error ? regionCodeError.message : t('Не вдалося отримати код регіону'))
      }
    } finally {
      if (regionCodeRequestRef.current === requestId) {
        setLoadingRegionCode(false)
      }
    }
  }

  function handleAddDocuments(files: File[]) {
    setPendingDocuments((current) => [...current, ...files])
    const appendDocs = (currentClient: Client | null) =>
      currentClient
        ? {
            ...currentClient,
            ClientContractDocuments: [
              ...(currentClient.ClientContractDocuments || []),
              ...files.map((file) => ({
                FileName: file.name,
                ContentType: file.type,
              })),
            ],
          }
        : currentClient

    if (usesFolderClient && contentClient?.NetUid && contentClient.NetUid !== client?.NetUid) {
      setFolderClient(appendDocs)
      return
    }

    setClient(appendDocs)
  }

  function handleRemoveDocument(document: ClientContractDocument) {
    const targetClient = usesFolderClient && contentClient?.NetUid && contentClient.NetUid !== client?.NetUid
      ? folderClient
      : client
    const updateTarget = usesFolderClient && contentClient?.NetUid && contentClient.NetUid !== client?.NetUid
      ? setFolderClient
      : setClient

    if (document.Id && document.Id > 0) {
      updateTarget((currentClient) =>
        currentClient
          ? {
              ...currentClient,
              ClientContractDocuments: (currentClient.ClientContractDocuments || []).map((item) =>
                item === document ? { ...item, Deleted: true } : item,
              ),
            }
          : currentClient,
      )
      return
    }

    const pendingDocs = (targetClient?.ClientContractDocuments || []).filter((item) => !(item.Id && item.Id > 0))
    const pendingIndex = pendingDocs.indexOf(document)
    setPendingDocuments((current) =>
      pendingIndex >= 0
        ? current.filter((_, index) => index !== pendingIndex)
        : current.filter((file) => file.name !== document.FileName),
    )
    updateTarget((currentClient) =>
      currentClient
        ? {
            ...currentClient,
            ClientContractDocuments: (currentClient.ClientContractDocuments || []).filter((item) => item !== document),
          }
        : currentClient,
    )
  }

  async function handleSaveDocuments() {
    const targetClient = usesFolderClient && contentClient?.NetUid && contentClient.NetUid !== client?.NetUid
      ? folderClient
      : client

    if (
      !targetClient
      || (!(targetClient.ClientContractDocuments || []).length && pendingDocuments.length === 0)
    ) {
      return
    }

    if (!tryStartUploadingDocuments()) {
      return
    }
    setError(null)

    try {
      const updatedClient = await uploadClientContract(targetClient, pendingDocuments)

      if (updatedClient) {
        if (updatedClient.NetUid === client?.NetUid) {
          setClient((current) =>
            current
              ? {
                  ...current,
                  ClientContractDocuments: updatedClient.ClientContractDocuments,
                  ...(updatedClient.Updated !== undefined ? { Updated: updatedClient.Updated } : {}),
                }
              : updatedClient,
          )
        } else if (selectedFolderClientNetUidRef.current === updatedClient.NetUid) {
          setFolderClient((current) =>
            current
              ? {
                  ...current,
                  ClientContractDocuments: updatedClient.ClientContractDocuments,
                  ...(updatedClient.Updated !== undefined ? { Updated: updatedClient.Updated } : {}),
                }
              : updatedClient,
          )
        }
      }

      setPendingDocuments([])
      notifications.show({
        color: 'green',
        message: t('Документи збережено'),
      })
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Не вдалося зберегти документи'))
    } finally {
      setUploadingDocuments(false)
    }
  }

  async function handleCreateIncoterm(name: string) {
    return runActionOnce('handleCreateIncoterm', async () => {
      setError(null)

      try {
        const created = await createIncoterm({ IncotermName: name })
        await reloadIncoterms()

        if (created) {
          setField('Incoterm', created)
        }
      } catch (createError) {
        setError(createError instanceof Error ? createError.message : t('Не вдалося створити Incoterms'))
      }
    })
  }

  async function handleCreateCountry(name: string, code: string) {
    return runActionOnce('handleCreateCountry', async () => {
      setError(null)

      try {
        const created = await createCountry({ Name: name, Code: code })
        await reloadCountries()

        if (created) {
          setField('Country', created)
        }
      } catch (createError) {
        setError(createError instanceof Error ? createError.message : t('Не вдалося створити країну'))
      }
    })
  }

  async function handleCreateRegion(name: string) {
    return runActionOnce('handleCreateRegion', async () => {
      setError(null)

      try {
        const created = await createRegion({ Name: name })
        await reloadRegions()

        if (created) {
          await handleRegionChange(created)
        }
      } catch (createError) {
        setError(createError instanceof Error ? createError.message : t('Не вдалося створити регіон'))
      }
    })
  }

  function goToStep(nextStep: string) {
    navigate(`${basePath}/${netid}/${nextStep}${location.search}`, {
      state: location.state,
    })
  }

  function openFolderClient(clientNetUid: string) {
    navigate(`${basePath}/${clientNetUid}/general-information${location.search}`, {
      state: location.state,
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!contentClient || !canEditClient) {
      return
    }

    const isEcommerceSettingsOnlyUpdate =
      selectedStepValue === 'e-commerce' && sourceManaged && !sourceOverrideEnabled
    const pendingDiscountState = pendingDiscountDraftRef.current
    const pendingDiscountDraft = !isEcommerceSettingsOnlyUpdate && pendingDiscountState
      && pendingDiscountState.clientNetUid === contentClient.NetUid
      ? pendingDiscountState.draft
      : null
    const clientToSave = applyPendingDiscountDraft(contentClient, pendingDiscountDraft)
    const clientRole = getClientRole(contentClient)
    const errors = isEcommerceSettingsOnlyUpdate
      ? {}
      : validateClientForm(clientToSave, clientRole, t('Забагато символів'))
    setFormErrors(errors)

    if (Object.keys(errors).length > 0) {
      setError(t('Перевірте правильність заповнення форми'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const updatedClient = isEcommerceSettingsOnlyUpdate
        ? await updateClientEcommerceSettings(clientToSave)
        : await updateClient(clientToSave, {
            allowSourceOverride: sourceOverrideEnabled,
          })
      if (!isEcommerceSettingsOnlyUpdate
        && pendingDiscountDraftRef.current?.clientNetUid === contentClient.NetUid) {
        pendingDiscountDraftRef.current = null
      }
      let savedClient = updatedClient || clientToSave
      const hasPendingDocumentChanges = Boolean(
        !isEcommerceSettingsOnlyUpdate
        && canEditContract
        && (
          pendingDocuments.length > 0
          || (clientToSave.ClientContractDocuments || []).some(
            (doc) => Boolean(doc.Deleted && doc.Id && doc.Id > 0) || !(doc.Id && doc.Id > 0),
          )
        ),
      )
      if (hasPendingDocumentChanges) {
        const docsUpdatedClient = await uploadClientContract(
          {
            ...savedClient,
            ClientContractDocuments: clientToSave.ClientContractDocuments,
          },
          pendingDocuments,
        )
        if (docsUpdatedClient) {
          savedClient = docsUpdatedClient
        }
        setPendingDocuments([])
      }
      if (isEcommerceSettingsOnlyUpdate) {
        const mergeEcommerceFields = (current: Client | null) =>
          current && current.NetUid === savedClient.NetUid
            ? {
                ...current,
                ClearCartAfterDays: savedClient.ClearCartAfterDays,
                ...(savedClient.Updated !== undefined ? { Updated: savedClient.Updated } : {}),
              }
            : current
        setClient(mergeEcommerceFields)
        setFolderClient(mergeEcommerceFields)
      } else if (savedClient.NetUid === client?.NetUid) {
        setClient(savedClient)
      } else if (selectedFolderClientNetUidRef.current === savedClient.NetUid) {
        setFolderClient(savedClient)
      }
      notifications.show({
        color: 'green',
        message: !isEcommerceSettingsOnlyUpdate && sourceOverrideEnabled
          ? t('Ручні зміни збережено. Наступна синхронізація 1С може їх перезаписати.')
          : t('Картку збережено'),
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти картку'))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!client?.NetUid || rootSourceManaged) {
      return
    }

    if (!tryStartDeleting()) {
      return
    }
    setError(null)

    try {
      await deleteClient(client.NetUid)
      notifications.show({
        color: 'green',
        message: t('Картку видалено'),
      })
      const fallback = returnPath || (getClientType(client) === CLIENT_TYPE_PROVIDER ? '/suppliers' : '/clients')
      const returnTarget = getOverlayReturnTarget(location, fallback)
      navigate(returnTarget.to, { replace: true })
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Не вдалося видалити картку'))
    } finally {
      setDeleting(false)
      setDeleteModalOpened(false)
    }
  }

  function closeSheet() {
    if (isSaving || isDeleting) {
      return
    }

    const returnTarget = getOverlayReturnTarget(location, returnPath)
    navigate(returnTarget.to, { replace: true, state: returnTarget.state })
  }

  return (
    <AppDrawer
      opened
      closeOnClickOutside={!isSaving && !isDeleting}
      keepMounted={false}
      position="right"
      size="standard"
      title={
        client ? (
          <ClientEditTitle
            canEditActive={canEditClientLifecycle(
              client,
              hasPermission(EDIT_CLIENT_ACTIVE_PERMISSION),
            )}
            canEditType={canEditClientLifecycle(
              client,
              hasPermission(EDIT_CLIENT_TYPE_PERMISSION),
            )}
            client={client}
            displayCode={folderTree?.code}
            displayName={folderTree?.name}
            onToggleActive={(active) => setField('IsActive', active)}
            onTypeClick={() => setTypePanelOpened(true)}
          />
        ) : t('Редагування клієнта')
      }
      onClose={closeSheet}
      footer={
        <ClientEditActions
          canEdit={canEditClient}
          canDelete={canEditClientLifecycle(
            client,
            hasPermission(EDIT_CLIENT_DELETE_PERMISSION),
          ) && (!folderTree || !usesFolderClient)}
          client={contentClient}
          isDeleting={isDeleting}
          isSaving={isSaving}
          sourceManaged={sourceManaged}
          sourceOverrideEnabled={sourceOverrideEnabled}
          onDelete={() => setDeleteModalOpened(true)}
          onEnableSourceOverride={() => {
            if (contentClient?.NetUid) {
              setManualSourceOverrideClientNetId(contentClient.NetUid)
            }
          }}
        />
      }
    >
    <Stack className="client-edit-sheet" gap="md">
      {(error || lookupsError || structureError || folderClientError) && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error || lookupsError || structureError || folderClientError}
        </Alert>
      )}

      {identityAttention && identityAttention.AttentionLevel !== 'none' && identityNotice.visible ? (
        <ClientIdentityAttentionBanner
          attention={identityAttention}
          onClose={identityNotice.dismiss}
        />
      ) : null}

      <ClientEditBody
        allowSourceOverride={sourceOverrideEnabled}
        canChangeEcommercePassword={hasPermission(CHANGE_CLIENT_ECOMMERCE_PASSWORD_PERMISSION)}
        canCreateClient={canCreateClient}
        canCreateCountry={hasPermission(CREATE_CLIENT_COUNTRY_PERMISSION)}
        canCreateIncoterm={hasPermission(CREATE_CLIENT_INCOTERM_PERMISSION)}
        canCreatePerfectClientDefinition={hasPermission(PermissionKeys.ClientResources.PerfectClient.Create)}
        canCreateRegion={hasPermission(CREATE_CLIENT_REGION_PERMISSION)}
        canEditClient={canEditClient}
        canEditContract={canEditContract}
        canManageIdentity={hasPermission(PermissionKeys.Clients.IdentityReview.Manage)}
        canOpenClientDetails={canOpenClientDetails}
        client={contentClient}
        commercialStructure={commercialStructure}
        errors={formErrors}
        firstStep={firstStep}
        folderTree={folderTree}
        isLoading={isBodyLoading}
        isLoadingRegionCode={isLoadingRegionCode}
        isUploadingDocuments={isUploadingDocuments}
        lookups={lookups}
        productNetId={productNetId}
        role={role}
        selectedFolderClientNetUid={selectedFolderClientNetUid}
        selectedStep={step}
        setAccountNumber={setAccountNumber}
        setAccountNumberCurrency={setAccountNumberCurrency}
        setBankField={setBankField}
        setField={setField}
        setIbanNumber={setIbanNumber}
        setIbanNumberCurrency={setIbanNumberCurrency}
        steps={steps}
        onAddDocuments={handleAddDocuments}
        onClientChange={handleClientChange}
        onSetMainManager={handleSetMainManager}
        onSetMainClient={handleSetMainClient}
        onCreateCountry={handleCreateCountry}
        onCreateIncoterm={handleCreateIncoterm}
        onCreateRegion={handleCreateRegion}
        onCommercialStructureChanged={() => setStructureRevision((current) => current + 1)}
        onFolderClientSelect={handleFolderClientSelect}
        onFolderClientOpen={openFolderClient}
        onGoToStep={goToStep}
        onPendingDiscountDraftChange={(draft) => {
          if (!contentClient?.NetUid) {
            return
          }
          if (draft) {
            pendingDiscountDraftRef.current = {
              clientNetUid: contentClient.NetUid,
              draft,
            }
          } else if (pendingDiscountDraftRef.current?.clientNetUid === contentClient.NetUid) {
            pendingDiscountDraftRef.current = null
          }
        }}
        onRegionChange={handleRegionChange}
        onRegionCodeFieldChange={setRegionCodeField}
        onRemoveDocument={handleRemoveDocument}
        onSaveDocuments={handleSaveDocuments}
        onSubmit={handleSubmit}
      />

      {deleteModalOpened ? (
        <DeleteClientModal
          client={client}
          isDeleting={isDeleting}
          opened={deleteModalOpened}
          onClose={() => setDeleteModalOpened(false)}
          onConfirm={handleDelete}
        />
      ) : null}

      {!rootSourceManaged && typePanelOpened ? (
        <Suspense fallback={null}>
          <EditClientTypePanel
            currentRoleId={client?.ClientInRole?.ClientTypeRole?.Id}
            currentRoleNetUid={client?.ClientInRole?.ClientTypeRole?.NetUid}
            currentTypeNetUid={client?.ClientInRole?.ClientType?.NetUid}
            opened={typePanelOpened}
            onClose={() => setTypePanelOpened(false)}
            onSelect={setClientTypeRole}
          />
        </Suspense>
      ) : null}
    </Stack>
    </AppDrawer>
  )
}
