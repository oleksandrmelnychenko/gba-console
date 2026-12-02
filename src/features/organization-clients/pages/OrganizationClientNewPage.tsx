import { useBusyState } from '../../../shared/hooks/useBusyState'
import {
  Alert,
  Button,
  Group,
  Loader,
  Stack,
  Text,
} from '@mantine/core'
import { AppDrawer } from "../../../shared/ui/AppDrawer"
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Save } from 'lucide-react'
import { type FormEvent, useEffect } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useLocation, useNavigate } from 'react-router-dom'
import { getOverlayReturnTarget, useCloseOverlay } from '../../../shared/routing/overlayNavigation'
import { useI18n } from '../../../shared/i18n/useI18n'
import { createOrganizationClient, getCurrencies } from '../api/organizationClientsApi'
import { OrganizationClientAgreementsPanel } from '../components/OrganizationClientAgreementsPanel'
import { OrganizationClientForm } from '../components/OrganizationClientForm'
import type { Currency, OrganizationClient, OrganizationClientAgreement } from '../types'
import {
  createEmptyOrganizationClient,
  getOrganizationClientName,
  normalizeClientForSave,
  validateOrganizationClient,
} from '../utils'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { usePermissions } from '../../auth/usePermissions'

type OrganizationClientNewRouteState = {
  returnPath?: string
}

export function OrganizationClientNewPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.OrganizationClients.Client.Create)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для створення організації покупця')}
      </Alert>
    )
  }

  return <OrganizationClientNewPageContent canCreate />
}

function OrganizationClientNewPageContent({ canCreate }: { canCreate: boolean }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const routeState = location.state as OrganizationClientNewRouteState | null
  const returnPath = routeState?.returnPath || '/organization-clients'
  const closeOverlay = useCloseOverlay(returnPath)
  const [client, setClient] = useValueState<OrganizationClient>(() => createEmptyOrganizationClient())
  const [currencies, setCurrencies] = useValueState<Currency[]>([])
  const [error, setError] = useValueState<string | null>(null)
  const [isLoadingCurrencies, setLoadingCurrencies] = useValueState(true)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()

  useEffect(() => {
    let cancelled = false

    async function loadCurrencies() {
      setLoadingCurrencies(true)

      try {
        const nextCurrencies = await getCurrencies()

        if (!cancelled) {
          setCurrencies(nextCurrencies)
        }
      } catch (loadError) {
        if (!cancelled) {
          setCurrencies([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити валюти'))
        }
      } finally {
        if (!cancelled) {
          setLoadingCurrencies(false)
        }
      }
    }

    void loadCurrencies()

    return () => {
      cancelled = true
    }
  }, [setCurrencies, setError, setLoadingCurrencies, t])

  function setField<K extends keyof OrganizationClient>(key: K, value: OrganizationClient[K]) {
    setClient((currentClient) => ({
      ...currentClient,
      [key]: value,
    }))
  }

  function addAgreement(agreement: OrganizationClientAgreement) {
    setClient((currentClient) => ({
      ...currentClient,
      OrganizationClientAgreements: [...(currentClient.OrganizationClientAgreements || []), agreement],
    }))
  }

  function removeAgreement(agreement: OrganizationClientAgreement, index: number) {
    void agreement

    setClient((currentClient) => ({
      ...currentClient,
      OrganizationClientAgreements: (currentClient.OrganizationClientAgreements || []).filter(
        (_currentAgreement, currentIndex) => currentIndex !== index,
      ),
    }))
  }

  function closeSheet() {
    if (isSaving) {
      return
    }

    closeOverlay()
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canCreate) {
      return
    }

    const payload = normalizeClientForSave(client)
    const validationError = validateOrganizationClient(payload)

    if (validationError) {
      setError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setError(null)

    try {
      const createdClient = await createOrganizationClient(payload)
      notifications.show({
        color: 'green',
        message: t('Організацію створено'),
      })
      navigate(getOverlayReturnTarget(location, returnPath).to, {
        replace: true,
        state: createdClient
          ? {
              mutated: true,
              nodeTitle: getOrganizationClientName(createdClient),
            }
          : { mutated: true },
      })
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : t('Не вдалося створити організацію'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppDrawer
      opened
      keepMounted={false}
      position="right"
      size="min(760px, 100vw)"
      aria-label={t('Нова організація')}
      title={<span style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{t('Нова організація')}</span>}
      onClose={closeSheet}
      footer={
        <Button
          color={CREATE_ACTION_COLOR}
          form="organization-client-new-form"
          leftSection={<Save size={16} />}
          loading={isSaving}
          type="submit"
        >
          {t('Створити')}
        </Button>
      }
    >
      <Stack className="app-compact-form" gap={8}>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <form id="organization-client-new-form" onSubmit={handleSubmit}>
          <Stack className="app-compact-form" gap={8}>
            <OrganizationClientForm client={client} disabled={isSaving} onFieldChange={setField} />

            <OrganizationClientAgreementsPanel
              agreements={client.OrganizationClientAgreements || []}
              currencies={currencies}
              disabled={isSaving}
              isLoadingCurrencies={isLoadingCurrencies}
              onAddAgreement={addAgreement}
              onRemoveAgreement={removeAgreement}
            />

            {isLoadingCurrencies && (
              <Group gap="xs">
                <Loader color="orange" size="xs" />
                <Text c="dimmed" size="sm">
                  {t('Завантаження валют')}
                </Text>
              </Group>
            )}
          </Stack>
        </form>
      </Stack>
    </AppDrawer>
  )
}
