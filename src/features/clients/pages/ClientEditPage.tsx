import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useBusyState } from '../../../shared/hooks/useBusyState'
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
import { AiFeatureBadge } from '../../../shared/ai/AiFeatureBadge'
import { AppDrawer } from "../../../shared/ui/AppDrawer"
import { AppModal, AppModalFooter } from "../../../shared/ui/AppModal"
import { CREATE_ACTION_COLOR } from "../../../shared/ui/page-header-actions/PageHeaderActions"
import { notifications } from '@mantine/notifications'
import { BookUser, Building2, ChartBar, Check, ChevronRight, CircleAlert, CircleDot, Gauge, Globe, Info, FileText, Users, Sparkles, Landmark, Network, Pencil, Save, Star, Tag, Target, Trash2, type LucideProps } from 'lucide-react'
import type { ComponentType } from 'react'
import { type FormEvent, lazy, Suspense, useEffect, useMemo, useRef } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getOverlayReturnTarget } from '../../../shared/routing/overlayNavigation'
import { translate } from '../../../shared/i18n/translate'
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
  mutateClientIdentityForStructure,
} from '../api/clientsApi'
import { uploadClientContract } from '../api/clientCabinetApi'
import {
  createCountry,
  createIncoterm,
  createRegion,
  getAvailableRegionCode,
} from '../api/clientLookupsApi'
import { useClientFormLookups } from '../hooks/useClientFormLookups'
import { useClientRegionManualEdit } from '../hooks/useClientRegionManualEdit'
import { ClientCounterpartyGroupCard } from '../components/ClientCounterpartyGroupCard'
import { useClientSourceOwnership } from '../clientSourceOwnership'
import {
  getClientIdentityAttentionMessage,
  getClientIdentityAttentionTitle,
} from '../clientIdentityAttentionMessage'
import { GeneralInfoFields, type ClientFormRole } from '../components/form/GeneralInfoFields'
import { MainClientEditor } from '../components/form/MainClientEditor'
import { applyPendingDiscountDraft } from '../components/pricing/pendingDiscountDraft'
import type { DiscountsTreeDraft } from '../components/pricing/DiscountsTree'
import { agreementCurrencyCodes } from '../components/solvency/solvencyCurrency'
import { ClientFolderTreeNav } from '../components/ClientFolderTreeNav'

const BankDetailsFields = lazy(() =>
  import('../components/form/BankDetailsFields').then((module) => ({ default: module.BankDetailsFields })),
)
const ContactInfoFields = lazy(() =>
  import('../components/form/ContactInfoFields').then((module) => ({ default: module.ContactInfoFields })),
)
const EditClientTypePanel = lazy(() =>
  import('../components/EditClientTypePanel').then((module) => ({ default: module.EditClientTypePanel })),
)
const EcommercePanel = lazy(() =>
  import('../components/ecommerce/EcommercePanel').then((module) => ({ default: module.EcommercePanel })),
)
const PerfectClientPanel = lazy(() =>
  import('../components/perfect-client/PerfectClientPanel').then((module) => ({ default: module.PerfectClientPanel })),
)
const PricingPanel = lazy(() =>
  import('../components/pricing/PricingPanel').then((module) => ({ default: module.PricingPanel })),
)
const RecommendationsPanel = lazy(() =>
  import('../components/recommendations/RecommendationsPanel').then((module) => ({ default: module.RecommendationsPanel })),
)
const SolvencyPanel = lazy(() =>
  import('../components/solvency/SolvencyPanel').then((module) => ({ default: module.SolvencyPanel })),
)
const SalesPanel = lazy(() =>
  import('../components/sales/SalesPanel').then((module) => ({ default: module.SalesPanel })),
)
const ClientCommercialStructureView = lazy(() =>
  import('../components/structure/ClientCommercialStructureView').then((module) => ({
    default: module.ClientCommercialStructureView,
  })),
)
const ClientStructurePanel = lazy(() =>
  import('../components/structure/ClientStructurePanel').then((module) => ({ default: module.ClientStructurePanel })),
)
const SubClientsPanel = lazy(() =>
  import('../components/structure/SubClientsPanel').then((module) => ({ default: module.SubClientsPanel })),
)
import { buildClientFolderTree, type ClientFolderTree } from '../clientFolderTree'
import { type ClientFormErrors, validateClientForm } from '../components/form/validateClientForm'
import {
  EDIT_CLIENT_ACTIVE_PERMISSION,
  CHANGE_CLIENT_ECOMMERCE_PASSWORD_PERMISSION,
  CREATE_CLIENT_COUNTRY_PERMISSION,
  CREATE_CLIENT_INCOTERM_PERMISSION,
  CREATE_CLIENT_REGION_PERMISSION,
  EDIT_CLIENT_DELETE_PERMISSION,
  EDIT_CLIENT_ECOMMERCE_PERMISSION,
  EDIT_CLIENT_PERMISSION,
  EDIT_CLIENT_PRICING_PERMISSION,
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
import './client-edit-page.css'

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

const CLIENT_TYPE_BUYER = 0
const CLIENT_TYPE_PROVIDER = 1
const DEFAULT_UKRAINIAN_REGION_CODE = 'XM007'
const DEFAULT_POLAND_REGION_CODE = 'PL007'
const INFORMATION_NOTICE_TIMEOUT_MS = 3_000
const ROOT_SHARED_EDIT_STEPS = new Set([
  'general-information',
  'contact-information',
  'bank-details',
  'analysts',
  'structural-units',
  'subclients',
])

type EditStep = {
  isAi?: boolean
  label: string
  value: string
}

type SetClientField = <K extends keyof Client>(key: K, value: Client[K]) => void
type SetClientBankField = (key: 'BranchCode' | 'Swift' | 'BankAndBranch' | 'BankAddress', value: string) => void

type ClientEditRouteState = {
  returnPath?: string
}

type EditStepContentProps = {
  allowSourceOverride: boolean
  canChangeEcommercePassword: boolean
  canCreateClient: boolean
  canCreateCountry: boolean
  canCreateIncoterm: boolean
  canCreatePerfectClientDefinition: boolean
  canCreateRegion: boolean
  canEditClient: boolean
  canEditContract: boolean
  canOpenClientDetails: boolean
  client: Client
  errors: ClientFormErrors
  role: ClientFormRole
  isLoadingRegionCode: boolean
  isUploadingDocuments: boolean
  lookups: ReturnType<typeof useClientFormLookups>['lookups']
  setAccountNumber: (value: string) => void
  setAccountNumberCurrency: (currency: Currency | null) => void
  setBankField: SetClientBankField
  setField: SetClientField
  setIbanNumber: (value: string) => void
  setIbanNumberCurrency: (currency: Currency | null) => void
  onRegionChange: (region: Region | null) => void
  onRegionCodeFieldChange: (key: 'Value' | 'City' | 'District', value: string) => void
  onAddDocuments: (files: File[]) => void
  onRemoveDocument: (document: ClientContractDocument) => void
  onSaveDocuments: () => void
  onCreateIncoterm: (name: string) => void
  onCreateCountry: (name: string, code: string) => void
  onCreateRegion: (name: string) => void
  onClientChange: (client: Client) => void
  onPendingDiscountDraftChange: (draft: DiscountsTreeDraft | null) => void
  onSetMainManager: (client: Client, manager: Manager) => Promise<void>
  onSetMainClient: (client: Client, mainClientNetUid: string | null) => Promise<void>
  step: string
  productNetId?: string
}

function getClientRole(client: Client | null): ClientFormRole {
  const type = client?.ClientInRole?.ClientType?.Type
  return {
    isProvider: type === CLIENT_TYPE_PROVIDER,
    isBuyer: Boolean(client) && type !== CLIENT_TYPE_PROVIDER,
    isSubClient: Boolean(client?.IsSubClient || client?.IsTradePoint),
  }
}

function useAutoDismissNotice(noticeKey: string | null) {
  const [dismissedNoticeKey, setDismissedNoticeKey] = useValueState<string | null>(null)
  const visible = Boolean(noticeKey && dismissedNoticeKey !== noticeKey)

  useEffect(() => {
    if (!noticeKey || !visible) {
      return
    }

    const timeout = window.setTimeout(() => {
      setDismissedNoticeKey(noticeKey)
    }, INFORMATION_NOTICE_TIMEOUT_MS)

    return () => window.clearTimeout(timeout)
  }, [noticeKey, setDismissedNoticeKey, visible])

  return {
    dismiss: () => {
      if (noticeKey) {
        setDismissedNoticeKey(noticeKey)
      }
    },
    visible,
  }
}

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

function ClientIdentityAttentionBanner({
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

function ClientEditTitle({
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

function ClientEditBody({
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

function DeleteClientModal({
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

function buildEditSteps(client: Client | null, hasPermission: (permissionKey: string) => boolean): EditStep[] {
  const steps: EditStep[] = [
    { value: 'general-information', label: translate('Загальна інформація') },
    { value: 'contact-information', label: translate('Контакти') },
    { value: 'bank-details', label: translate('Банківські дані') },
  ]

  if (hasPermission(EDIT_CLIENT_PRICING_PERMISSION)) {
    steps.push(
      { value: 'analysts', label: translate('Аналітики') },
      { value: 'agreements', label: translate('Договори') },
    )
  }

  if (getClientType(client) === CLIENT_TYPE_BUYER) {
    if (hasPermission(PermissionKeys.Clients.Structure.Open)) {
      steps.push(
        { value: 'structural-units', label: translate('Структурні підрозділи') },
        { value: 'subclients', label: translate('Сабклієнти') },
      )
    }

    if (hasPermission(PermissionKeys.SalesUkraine.Sale.View)) {
      steps.push({ value: 'sales', label: translate('Продажі') })
    }

    steps.push({ value: 'perfect-client', label: translate('Ідеальний клієнт') })

    if (hasPermission(PermissionKeys.Clients.Structure.Open)) {
      steps.push({ value: 'client-types', label: translate('Структура клієнта') })
    }

    if (hasPermission(EDIT_CLIENT_ECOMMERCE_PERMISSION)) {
      steps.push({ value: 'e-commerce', label: translate('Інтернет-магазин') })
    }

    steps.push({ isAi: true, value: 'most-purchased-products', label: translate('Рекомендації') })
    steps.push({ isAi: true, value: 'solvency', label: translate('Платоспроможність') })
  }

  return steps
}

function EditStepContent({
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

function getClientType(client: Client | null): number | undefined {
  return client?.ClientInRole?.ClientType?.Type
}

function isLookupBackedEditStep(step: string): boolean {
  return step === 'general-information' || step === 'bank-details'
}

function isRootSharedEditStep(step: string): boolean {
  return ROOT_SHARED_EDIT_STEPS.has(step)
}

function formatFolderClientLabel(code: string | undefined, name: string): string {
  return code ? `${code} — ${name}` : name
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function getClientDisplayName(client: Client): string {
  const fullName = client.FullName?.trim() || client.Name?.trim()

  if (fullName) {
    return fullName
  }

  return [client.FirstName, client.LastName, client.MiddleName].filter(Boolean).join(' ') || translate('Без назви')
}

function displayValue(value?: number | string | null): string {
  if (typeof value === 'number') {
    return String(value)
  }

  const normalized = value?.trim()
  return normalized || '-'
}
