import { Button, Alert, Group, Loader, Skeleton, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, Folder, Folders, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useValueState } from '../../../shared/hooks/useValueState'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { ListTreeItem, ListTreeLayout } from '../../../shared/ui/tree/ListTreeLayout'
import { TreeView, type TreeViewNode } from '../../../shared/ui/tree/TreeView'
import { getProductGroupWithRoot, getProductGroups } from '../api/productGroupsApi'
import { PermissionGate } from '../../auth/components/PermissionGate'
import type { ProductGroup } from '../types'
import { getProductGroupName } from '../utils'
import './product-groups-page.css'

const SEARCH_DEBOUNCE_MS = 300

/**
 * Pilot of the reusable «list + visual tree» pattern (extracted from the Roles
 * screen) applied to product groups: left = the group list, right = the selected
 * group's subgroup hierarchy as an expand/collapse tree.
 */
export function ProductGroupsTreePage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.ProductGroups.Page.View} fallback={<ProductGroupsTreePermissionDenied />}>
      <ProductGroupsTreePageContent />
    </PermissionGate>
  )
}

function ProductGroupsTreePermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати дерево товарних груп.')}
    </Alert>
  )
}

function ProductGroupsTreePageContent() {
  const { t } = useI18n()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [groups, setGroups] = useValueState<ProductGroup[]>([])
  const [selectedNetUid, setSelectedNetUid] = useValueState<string | null>(null)
  const [detail, setDetail] = useValueState<ProductGroup | null>(null)
  const [searchDraft, setSearchDraft] = useValueState(() => initialSearchParams.get('q') || '')
  const [searchValue] = useDebouncedValue(searchDraft.trim(), SEARCH_DEBOUNCE_MS)

  useUrlQuerySync({
    q: searchValue || null,
  })
  const [error, setError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isDetailLoading, setDetailLoading] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    void getProductGroups(searchValue)
      .then((result) => {
        if (cancelled) {
          return
        }
        setGroups(result.ProductGroups)
        setSelectedNetUid((current) =>
          current && result.ProductGroups.some((group) => group.NetUid === current)
            ? current
            : result.ProductGroups[0]?.NetUid || null,
        )
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setGroups([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити групи товарів'))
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
  }, [reloadKey, searchValue, setError, setGroups, setLoading, setSelectedNetUid, t])

  useEffect(() => {
    if (!selectedNetUid) {
      setDetail(null)
      return
    }

    let cancelled = false
    setDetailLoading(true)

    void getProductGroupWithRoot(selectedNetUid)
      .then((result) => {
        if (!cancelled) {
          setDetail(result)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetail(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDetailLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey, selectedNetUid, setDetail, setDetailLoading])

  const selectedGroup = useMemo(
    () => groups.find((group) => group.NetUid === selectedNetUid) || null,
    [groups, selectedNetUid],
  )
  const treeNodes = useMemo(() => (detail ? [buildGroupNode(detail, t)] : []), [detail, t])

  return (
    <Stack className="product-groups-tree-page" gap={8}>
      <ListTreeLayout
        className="product-groups-tree-layout"
        list={
          <Stack className="product-groups-tree-list-pane" gap={8}>
            <div className="app-filter-bar product-groups-tree-filter-bar">
              <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-groups-tree-filter-row">
                <TextInput
                  aria-label={t('Пошук групи')}
                  placeholder={t('Пошук групи')}
                  leftSection={<Search size={16} />}
                  className="product-groups-tree-search"
                  value={searchDraft}
                  onChange={(event) => setSearchDraft(event.currentTarget.value)}
                />
                <div className="app-filter-actions">
                  <Tooltip label={t('Скинути')}>
                    <Button
                      aria-label={t('Скинути')}
                      color="gray"
                      size="sm"
                      variant="default"
                      onClick={() => setSearchDraft('')}
                     className="registry-caption-action" leftSection={<RotateCcw size={17} />}>{t('Скинути')}</Button>
                  </Tooltip>
                  <Tooltip label={t('Оновити')}>
                    <Button aria-label={t('Оновити')} color="gray" loading={isLoading} size="sm" variant="default" onClick={() => reload()} className="registry-caption-action" leftSection={<RefreshCw size={17} />}>{t('Оновити')}</Button>
                  </Tooltip>
                </div>
              </Group>
            </div>

            <div className="product-groups-tree-list-body">
              {error ? (
                <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                  {error}
                </Alert>
              ) : null}

              {isLoading ? (
                <Stack gap={4}>
                  {Array.from({ length: 6 }, (_, index) => (
                    <Skeleton key={index} height={44} radius={8} />
                  ))}
                </Stack>
              ) : groups.length > 0 ? (
                <div className="list-tree-list">
                  {groups.map((group, index) => (
                    <ListTreeItem
                      key={group.NetUid || group.Id || index}
                      index={index}
                      metrics={[
                        { value: group.TotalProductSubGroup ?? 0, label: t('підгр.') },
                        { value: group.TotalProduct ?? 0, label: t('тов.') },
                      ]}
                      name={getProductGroupName(group)}
                      selected={group.NetUid === selectedNetUid}
                      onSelect={() => setSelectedNetUid(group.NetUid || null)}
                    />
                  ))}
                </div>
              ) : (
                <div className="list-tree-empty">
                  <Text c="dimmed" size="sm">
                    {t('Груп товарів не знайдено')}
                  </Text>
                </div>
              )}
            </div>
          </Stack>
        }
        detail={
          isDetailLoading ? (
            <Group justify="center" gap="xs" py="lg">
              <Loader size="sm" />
              <Text c="dimmed" size="sm">
                {t('Завантаження')}
              </Text>
            </Group>
          ) : selectedGroup ? (
            <TreeView
              defaultExpandedDepth={1}
              emptyText={t('У групи немає підгруп')}
              nodes={treeNodes}
            />
          ) : (
            <Text c="dimmed">{t('Оберіть групу зі списку')}</Text>
          )
        }
      />
    </Stack>
  )
}

function buildGroupNode(group: ProductGroup, t: (value: string) => string): TreeViewNode {
  const subGroups = (group.SubProductGroups || []).reduce<ProductGroup[]>((acc, link) => {
    if (link.SubProductGroup) {
      acc.push(link.SubProductGroup)
    }
    return acc
  }, [])
  const children = subGroups.map((child) => buildGroupNode(child, t))

  return {
    id: String(group.NetUid || group.Id || getProductGroupName(group)),
    label: getProductGroupName(group),
    icon: children.length > 0 ? <Folders size={15} /> : <Folder size={15} />,
    meta: (
      <>
        <span>
          {group.TotalProductSubGroup ?? subGroups.length} {t('підгруп')}
        </span>
        <span>·</span>
        <span>
          {group.TotalProduct ?? 0} {t('товарів')}
        </span>
      </>
    ),
    children,
    defaultExpanded: true,
  }
}
