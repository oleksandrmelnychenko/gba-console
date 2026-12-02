import { useBusyState } from '../../../shared/hooks/useBusyState'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { notifications } from '@mantine/notifications'
import { useDebouncedValue } from '@mantine/hooks'
import { CircleAlert, Plus, RefreshCw, RotateCcw, Search } from 'lucide-react'
import { type FormEvent, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { useI18n } from '../../../shared/i18n/useI18n'
import { useLocation, useNavigate } from 'react-router-dom'
import { readInitialUrlSearchParams, useUrlQuerySync } from '../../../shared/routing/useUrlQuerySync'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { usePermissions } from '../../auth/usePermissions'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { createProductGroup, getProductGroupCreateRootGroups, getProductGroups } from '../api/productGroupsApi'
import {
  discardPendingProductGroupCreateOperation,
  readPendingProductGroupCreateOperation,
} from '../api/productGroupCreateOperation'
import { PRODUCT_GROUPS_ADD_PERMISSION } from '../permissions'
import { ProductGroupForm } from '../components/ProductGroupForm'
import type { ProductGroup, ProductSubGroup } from '../types'
import {
  createEmptyProductGroup,
  displayValue,
  formatProductGroupDate,
  getCurrentRootProductGroupName,
  getProductGroupFullName,
  getProductGroupName,
  normalizeProductGroupForSave,
  validateProductGroup,
} from '../utils'
import './product-groups-page.css'

const PRODUCT_GROUPS_TABLE_DEFAULT_LAYOUT = {
  columnPinning: {
    left: ['status', 'name'],
  },
  density: 'compact',
} satisfies DataTableDefaultLayout

const PRODUCT_GROUP_SEARCH_DEBOUNCE_MS = 300

type ProductGroupFieldChange = <TKey extends keyof ProductGroup>(key: TKey, value: ProductGroup[TKey]) => void

export function ProductGroupsPage() {
  return (
    <PermissionGate permissionKey={PermissionKeys.ProductGroups.Page.View} fallback={<ProductGroupsPermissionDenied />}>
      <ProductGroupsPageContent />
    </PermissionGate>
  )
}

function ProductGroupsPermissionDenied() {
  const { t } = useI18n()

  return (
    <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
      {t('У вашої ролі немає права переглядати товарні групи.')}
    </Alert>
  )
}

function ProductGroupsPageContent() {
  const { t } = useI18n()
  const { can } = usePermissions()
  const canCreate = can(PermissionKeys.ProductGroups.Group.Create)
  const canOpenDetails = can(PermissionKeys.ProductGroups.Group.OpenDetails)
  const navigate = useNavigate()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [productGroups, setProductGroups] = useValueState<ProductGroup[]>([])
  const [rootGroups, setRootGroups] = useValueState<ProductGroup[]>([])
  const [createDraft, setCreateDraft] = useValueState<ProductGroup>(() => createEmptyProductGroup())
  const [selectedRootNetUid, setSelectedRootNetUid] = useValueState<string | null>(null)
  const [searchDraft, setSearchDraft] = useValueState(() => initialSearchParams.get('q') || '')
  const [searchValue] = useDebouncedValue(searchDraft.trim(), PRODUCT_GROUP_SEARCH_DEBOUNCE_MS)

  useUrlQuerySync({
    q: searchValue || null,
  })
  const [error, setError] = useValueState<string | null>(null)
  const [createError, setCreateError] = useValueState<string | null>(null)
  const [isLoading, setLoading] = useValueState(true)
  const [isLoadingRootGroups, setLoadingRootGroups] = useValueState(false)
  const [isCreating, setCreating, tryStartCreating] = useBusyState()
  const [createModalOpened, setCreateModalOpened] = useValueState(false)
  const [hasPendingCreateOperation, setHasPendingCreateOperation] = useValueState(false)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const openProductGroup = useCallback(
    (productGroup: ProductGroup) => {
      if (!canOpenDetails || !productGroup.NetUid) {
        return
      }

      navigate(`/product-groups/${productGroup.NetUid}`, {
        state: {
          backgroundLocation: location,
          nodeTitle: getProductGroupName(productGroup),
          returnPath: `${location.pathname}${location.search}`,
        },
      })
    },
    [canOpenDetails, location, navigate],
  )
  const columns = useProductGroupColumns()

  useEffect(() => {
    let cancelled = false

    async function loadProductGroups() {
      setLoading(true)
      setError(null)

      try {
        const response = await getProductGroups(searchValue)

        if (!cancelled) {
          setProductGroups(response.ProductGroups)
        }
      } catch (loadError) {
        if (!cancelled) {
          setProductGroups([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити групи товарів'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadProductGroups()

    return () => {
      cancelled = true
    }
  }, [reloadKey, location.key, searchValue, setError, setLoading, setProductGroups, t])

  useEffect(() => {
    if (!createModalOpened) {
      return
    }

    let cancelled = false

    async function loadRootGroups() {
      setLoadingRootGroups(true)
      setCreateError(null)

      try {
        const nextRootGroups = await getProductGroupCreateRootGroups()

        if (!cancelled) {
          setRootGroups(nextRootGroups)
        }
      } catch (loadError) {
        if (!cancelled) {
          setRootGroups([])
          setCreateError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити батьківські групи'))
        }
      } finally {
        if (!cancelled) {
          setLoadingRootGroups(false)
        }
      }
    }

    void loadRootGroups()

    return () => {
      cancelled = true
    }
  }, [createModalOpened, setCreateError, setLoadingRootGroups, setRootGroups, t])

  function updateSearch(nextSearchValue: string) {
    setSearchDraft(nextSearchValue)
  }

  function resetSearch() {
    setSearchDraft('')
  }

  function openCreateModal() {
    const pending = readPendingProductGroupCreateOperation()

    setCreateError(null)
    setHasPendingCreateOperation(Boolean(pending))

    if (pending?.draft) {
      setCreateDraft({
        ...createEmptyProductGroup(),
        Description: pending.draft.Description,
        FullName: pending.draft.FullName,
        IsActive: pending.draft.IsActive,
        Name: pending.draft.Name,
      })
      setSelectedRootNetUid(pending.draft.RootNetUid)
    } else {
      setCreateDraft(createEmptyProductGroup())
      setSelectedRootNetUid(null)
    }

    setCreateModalOpened(true)
  }

  function closeCreateModal() {
    setCreateModalOpened(false)
    setCreateError(null)
    setHasPendingCreateOperation(false)
    setCreateDraft(createEmptyProductGroup())
    setSelectedRootNetUid(null)
  }

  function discardPendingCreate() {
    discardPendingProductGroupCreateOperation()
    setHasPendingCreateOperation(false)
    setCreateError(null)
  }

  function setCreateField<TKey extends keyof ProductGroup>(key: TKey, value: ProductGroup[TKey]) {
    setCreateDraft((currentDraft) => ({
      ...currentDraft,
      [key]: value,
    }))
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!canCreate) {
      return
    }

    const selectedRootGroup = rootGroups.find((rootGroup) => rootGroup.NetUid === selectedRootNetUid) || null
    const rootProductGroups: ProductSubGroup[] = selectedRootGroup
      ? [{
          RootProductGroup: {
            Id: selectedRootGroup.Id,
            NetUid: selectedRootGroup.NetUid,
          },
          RootProductGroupId: selectedRootGroup.Id,
        }]
      : []
    const payload = normalizeProductGroupForSave(createDraft, rootProductGroups)
    const validationError = validateProductGroup(payload)

    if (validationError) {
      setCreateError(validationError)
      return
    }

    if (!tryStartCreating()) {
      return
    }
    setCreateError(null)

    try {
      const createdProductGroup = await createProductGroup(payload)

      setHasPendingCreateOperation(false)
      notifications.show({
        color: 'green',
        message: t('Групу товарів створено'),
      })
      closeCreateModal()

      if (canOpenDetails && createdProductGroup?.NetUid) {
        navigate(`/product-groups/${createdProductGroup.NetUid}`, {
          state: {
            backgroundLocation: location,
            nodeTitle: getProductGroupName(createdProductGroup),
            returnPath: `${location.pathname}${location.search}`,
          },
        })
      } else {
        reload()
      }
    } catch (createError) {
      setHasPendingCreateOperation(Boolean(readPendingProductGroupCreateOperation()))
      setCreateError(createError instanceof Error ? createError.message : t('Не вдалося створити групу товарів'))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Stack className="product-groups-page" gap={8}>
      <Card className="app-data-card product-groups-card" withBorder radius="md" padding={0}>
        <div className="app-filter-bar product-groups-filter-bar">
          <Group align="end" gap={8} wrap="nowrap" className="app-filter-fields product-groups-filter-row">
            <TextInput
              leftSection={<Search size={16} />}
              aria-label={t('Пошук')}
              placeholder={t('Назва або опис')}
              value={searchDraft}
              onChange={(event) => updateSearch(event.currentTarget.value)}
              className="product-groups-search"
            />
            <div className="app-filter-actions">
              <Button
                className="product-groups-secondary-action"
                aria-label={t('Скинути')}
                title={t('Скинути')}
                color="gray"
                variant="default"
                leftSection={<RotateCcw size={17} />}
                onClick={resetSearch}
              >
                <span className="product-groups-action-label">{t('Скинути')}</span>
              </Button>
              <Button
                className="product-groups-secondary-action"
                aria-label={t('Оновити')}
                title={t('Оновити')}
                color="gray"
                loading={isLoading}
                type="button"
                variant="default"
                leftSection={<RefreshCw size={18} />}
                onClick={() => reload()}
              >
                <span className="product-groups-action-label">{t('Оновити')}</span>
              </Button>
            </div>
            <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot" />
            <PermissionGate permissionKey={PRODUCT_GROUPS_ADD_PERMISSION}>
              <Button
                color={CREATE_ACTION_COLOR}
                leftSection={<Plus size={16} />}
                size="sm"
                styles={{ label: { fontFamily: 'var(--font-mono)', letterSpacing: 0 } }}
                type="button"
                onClick={openCreateModal}
              >
                {t('Нова група')}
              </Button>
            </PermissionGate>
          </Group>
        </div>

        {error && (
          <Alert
            className="product-groups-page__alert"
            color="red"
            icon={<CircleAlert size={18} />}
            variant="light"
          >
            {error}
          </Alert>
        )}

        <div className="product-groups-page__table">
          <DataTable
            columns={columns}
            data={productGroups}
            defaultLayout={PRODUCT_GROUPS_TABLE_DEFAULT_LAYOUT}
            emptyText="Груп товарів не знайдено"
            getRowId={(productGroup, index) => String(productGroup.NetUid || productGroup.Id || index)}
            height="100%"
            isLoading={isLoading}
            layoutVersion="product-groups-table-2"
            loadingText="Завантаження груп товарів"
            minWidth={1660}
            showLayoutControls
            tableId="product-groups"
            toolbarPortalTarget={tableToolbarSlot}
            onRowClick={canOpenDetails ? openProductGroup : undefined}
          />
        </div>
      </Card>

      <ProductGroupCreateModal
        createDraft={createDraft}
        createError={createError}
        hasPendingCreateOperation={hasPendingCreateOperation}
        isCreating={isCreating}
        isLoadingRootGroups={isLoadingRootGroups}
        opened={createModalOpened}
        rootGroups={rootGroups}
        selectedRootNetUid={selectedRootNetUid}
        onClose={closeCreateModal}
        onDiscardPendingOperation={discardPendingCreate}
        onFieldChange={setCreateField}
        onRootGroupChange={setSelectedRootNetUid}
        onSubmit={handleCreate}
      />
    </Stack>
  )
}

function useProductGroupColumns() {
  const { t } = useI18n()

  return useMemo<DataTableColumn<ProductGroup>[]>(
    () => [
      {
        id: 'status',
        header: 'Статус',
        width: 116,
        minWidth: 104,
        accessor: (productGroup) => (productGroup.IsActive === false ? t('Неактивна') : t('Активна')),
        cell: (productGroup) => (
          <Badge className={productGroup.IsActive === false ? 'app-role-pill is-gray' : 'app-role-pill is-green'} variant="light">
            {productGroup.IsActive === false ? t('Неактивна') : t('Активна')}
          </Badge>
        ),
      },
      {
        id: 'name',
        header: 'Назва',
        width: 280,
        minWidth: 220,
        accessor: getProductGroupName,
        cell: (productGroup) => (
          <Text fw={600}>{getProductGroupName(productGroup)}</Text>
        ),
      },
      {
        id: 'fullName',
        header: 'Повна назва',
        width: 260,
        minWidth: 200,
        accessor: getProductGroupFullName,
        cell: (productGroup) => displayValue(getProductGroupFullName(productGroup)),
      },
      {
        id: 'rootGroup',
        header: 'Батьківська група',
        width: 220,
        minWidth: 170,
        accessor: getCurrentRootProductGroupName,
        cell: (productGroup) => getCurrentRootProductGroupName(productGroup),
      },
      {
        id: 'description',
        header: 'Опис',
        width: 280,
        minWidth: 180,
        accessor: (productGroup) => productGroup.Description,
        cell: (productGroup) => displayValue(productGroup.Description),
      },
      {
        id: 'isSubGroup',
        header: 'Підгрупа',
        width: 120,
        minWidth: 104,
        accessor: (productGroup) => productGroup.IsSubGroup,
        cell: (productGroup) => displayValue(productGroup.IsSubGroup),
      },
      {
        id: 'totalSubGroups',
        header: 'Підгрупи',
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (productGroup) => productGroup.TotalProductSubGroup,
        cell: (productGroup) => displayValue(productGroup.TotalProductSubGroup),
      },
      {
        id: 'totalProducts',
        header: 'Товари',
        width: 120,
        minWidth: 104,
        align: 'right',
        accessor: (productGroup) => productGroup.TotalProduct,
        cell: (productGroup) => displayValue(productGroup.TotalProduct),
      },
      {
        id: 'created',
        header: 'Створено',
        width: 140,
        minWidth: 120,
        accessor: (productGroup) => productGroup.Created,
        cell: (productGroup) => formatProductGroupDate(productGroup.Created),
      },

    ],
    [t],
  )
}

function ProductGroupCreateModal({
  createDraft,
  createError,
  hasPendingCreateOperation,
  isCreating,
  isLoadingRootGroups,
  opened,
  rootGroups,
  selectedRootNetUid,
  onClose,
  onDiscardPendingOperation,
  onFieldChange,
  onRootGroupChange,
  onSubmit,
}: {
  createDraft: ProductGroup
  createError: string | null
  hasPendingCreateOperation: boolean
  isCreating: boolean
  isLoadingRootGroups: boolean
  opened: boolean
  rootGroups: ProductGroup[]
  selectedRootNetUid: string | null
  onClose: () => void
  onDiscardPendingOperation: () => void
  onFieldChange: ProductGroupFieldChange
  onRootGroupChange: (rootNetUid: string | null) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const { t } = useI18n()

  return (
    <AppModal
      className="product-group-create-modal"
      centered
      opened={opened}
      size={520}
      title={t('Нова група товарів')}
      onClose={onClose}
    >
      <form id="product-group-create-form" onSubmit={onSubmit}>
        <Stack className="app-compact-form" gap={12}>
          {createError && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              <Stack gap={8}>
                <Text size="sm">{createError}</Text>
                {hasPendingCreateOperation && (
                  <Button
                    color="gray"
                    disabled={isCreating}
                    size="xs"
                    type="button"
                    variant="default"
                    onClick={onDiscardPendingOperation}
                  >
                    {t('Скинути незавершену спробу')}
                  </Button>
                )}
              </Stack>
            </Alert>
          )}

          <Card className="app-section-card product-group-create-section" withBorder radius="md" padding="sm">
            <ProductGroupForm
              compact
              disabled={isCreating}
              isLoadingRootGroups={isLoadingRootGroups}
              productGroup={createDraft}
              rootGroups={rootGroups}
              selectedRootNetUid={selectedRootNetUid}
              onFieldChange={onFieldChange}
              onRootGroupChange={onRootGroupChange}
            />
          </Card>

          <AppModalFooter>
            <Button color="gray" type="button" variant="default" onClick={onClose}>
              {t('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} loading={isCreating} type="submit">
              {t('Створити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}
