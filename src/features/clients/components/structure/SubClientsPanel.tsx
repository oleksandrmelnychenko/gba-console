import { Alert, Button, Group, Loader, Stack, Text } from '@mantine/core'
import { CircleAlert, Plus, User, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { buildOverlayNavigationState } from '../../../../shared/routing/overlayNavigation'
import { useValueState } from '../../../../shared/hooks/useValueState'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../../shared/ui/page-header-actions/PageHeaderActions'
import { TreeView, type TreeViewNode } from '../../../../shared/ui/tree/TreeView'
import { getClientSubClients } from '../../api/clientCabinetApi'
import type { Client } from '../../types'
import {
  extractRelatedClients,
  extractRelatedClientsFromLinks,
  type ClientRelationshipKind,
} from './clientRelationship'

export type SubClientsPanelProps = {
  canCreateClient: boolean
  canOpenDetails: boolean
  client: Client
  relationKind?: ClientRelationshipKind
}

/**
 * Sub-client structure as a lazily-loaded expand/collapse tree (the reusable
 * tree pattern). The current client's direct sub-clients are the top level;
 * each node lazy-loads its own sub-clients on expand.
 */
export function SubClientsPanel({
  canCreateClient,
  canOpenDetails,
  client,
  relationKind = 'subclient',
}: SubClientsPanelProps) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const netId = client.NetUid
  const [rootChildren, setRootChildren] = useValueState<Client[]>(() => extractRelatedClients(client, relationKind))
  const [childrenByKey, setChildrenByKey] = useValueState<Record<string, Client[]>>({})
  const [loadingKeys, setLoadingKeys] = useValueState<ReadonlySet<string>>(() => new Set())
  const [loadedKeys, setLoadedKeys] = useValueState<ReadonlySet<string>>(() => new Set())
  const [isLoading, setLoading] = useValueState(false)
  const [error, setError] = useValueState<string | null>(null)

  useEffect(() => {
    if (!netId) {
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    void getClientSubClients(netId)
      .then((items) => {
        if (!cancelled) {
          setRootChildren(extractRelatedClientsFromLinks(items, relationKind))
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : getRelationshipLoadError(relationKind, t))
          setRootChildren([])
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [netId, relationKind, setError, setLoading, setRootChildren, t])

  const loadChildren = useCallback(
    (subNetId: string) => {
      if (!subNetId || loadedKeys.has(subNetId) || loadingKeys.has(subNetId)) {
        return
      }
      setLoadingKeys((current) => new Set(current).add(subNetId))

      void getClientSubClients(subNetId)
        .then((links) => {
          setChildrenByKey((current) => ({
            ...current,
            [subNetId]: extractRelatedClientsFromLinks(links, relationKind),
          }))
        })
        .catch(() => {
          setChildrenByKey((current) => ({ ...current, [subNetId]: current[subNetId] || [] }))
        })
        .finally(() => {
          setLoadedKeys((current) => new Set(current).add(subNetId))
          setLoadingKeys((current) => {
            const next = new Set(current)
            next.delete(subNetId)
            return next
          })
        })
    },
    [loadedKeys, loadingKeys, relationKind, setChildrenByKey, setLoadedKeys, setLoadingKeys],
  )

  const openSubClient = useCallback(
    (subClientNetId?: string) => {
      if (canOpenDetails && subClientNetId) {
        navigate(`/clients/edit/${subClientNetId}`, {
          state: buildOverlayNavigationState(location),
        })
      }
    },
    [canOpenDetails, location, navigate],
  )

  function openNewUser() {
    if (!canCreateClient) {
      return
    }

    navigate('/clients/new/role', {
      state: {
        ...(location.state && typeof location.state === 'object' ? location.state : {}),
        backgroundLocation: location,
        parentClientId: netId,
        returnPath: `${location.pathname}${location.search}`,
        returnState: location.state,
      },
    })
  }

  const buildNode = useCallback(
    function build(subClient: Client): TreeViewNode {
      const key = subClient.NetUid || String(subClient.Id || '')
      const loaded = loadedKeys.has(key)
      const childClients = childrenByKey[key] || []

      return {
        id: key,
        label: getSubClientName(subClient, t),
        meta: getSubClientMeta(subClient),
        icon: childClients.length > 0 ? <Users size={15} /> : <User size={15} />,
        hasChildren: loaded ? childClients.length > 0 : true,
        loading: loadingKeys.has(key),
        onExpand: () => loadChildren(key),
        onActivate: () => openSubClient(subClient.NetUid),
        children: childClients.map(build),
      }
    },
    [childrenByKey, loadChildren, loadedKeys, loadingKeys, openSubClient, t],
  )

  const nodes = useMemo(() => rootChildren.map(buildNode), [buildNode, rootChildren])

  return (
    <Stack gap="sm">
      {relationKind === 'subclient' && canCreateClient ? (
        <Group justify="flex-end" align="center">
          <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openNewUser}>
            {t('Новий користувач')}
          </Button>
        </Group>
      ) : null}

      {error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      )}

      {isLoading ? (
        <Group justify="center" py="md">
          <Loader size="sm" />
          <Text c="dimmed" size="sm">
            {t('Завантаження')}
          </Text>
        </Group>
      ) : (
        <TreeView
          defaultExpandedDepth={0}
          emptyText={getRelationshipEmptyText(relationKind, t)}
          nodes={nodes}
        />
      )}
    </Stack>
  )
}

function getRelationshipLoadError(
  relationKind: ClientRelationshipKind,
  t: (value: string) => string,
): string {
  return relationKind === 'structural-unit'
    ? t('Не вдалося завантажити структурні підрозділи')
    : t('Не вдалося завантажити сабклієнтів')
}

function getRelationshipEmptyText(
  relationKind: ClientRelationshipKind,
  t: (value: string) => string,
): string {
  return relationKind === 'structural-unit'
    ? t('Структурних підрозділів не додано')
    : t('Сабклієнтів не додано')
}

function getSubClientName(client: Client, t: (value: string) => string): string {
  return (
    client.FullName?.trim()
    || client.Name?.trim()
    || [client.LastName, client.FirstName, client.MiddleName].filter(Boolean).join(' ').trim()
    || t('Без назви')
  )
}

function getSubClientMeta(client: Client): string {
  return [client.RegionCode?.Value, client.EmailAddress, client.Abbreviation].filter(Boolean).join(' · ')
}
