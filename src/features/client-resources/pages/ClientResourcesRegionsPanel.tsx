import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { TableChip } from '../../../shared/ui/TableChip'
import { Alert, Box, Button, Group, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, Save } from 'lucide-react'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { translate } from '../../../shared/i18n/translate'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { createClientResourcePerfectClient, createClientResourceRegion, createClientResourceRegionCode, deleteClientResourcePerfectClient, deleteClientResourceRegion, deleteClientResourceRegionCode, getClientResourceClientTypes, getClientResourcePerfectClients, getClientResourceRegions, updateClientResourcePerfectClient, updateClientResourceRegion, updateClientResourceRegionCode } from '../api/clientResourcesApi'
import type { ClientResourceClientType, ClientResourcePerfectClient, ClientResourceRegion, ClientResourceRegionCode } from '../types'
import { PERFECT_CLIENT_CHECKBOX_TYPE, PERFECT_CLIENT_CREATE_PERMISSION, PERFECT_CLIENT_DELETE_PERMISSION, PERFECT_CLIENT_EDIT_PERMISSION, PERFECT_CLIENT_TOGGLE_TYPE, REGION_CODE_CREATE_PERMISSION, REGION_CREATE_PERMISSION, REGION_DELETE_PERMISSION, REGION_EDIT_PERMISSION, RESOURCE_MONO_STYLE, buildPerfectClientPayload, displayTranslatedEntity, displayValue, getBuyerRoles, getEntityKey, getRoleSelectOptions, getTranslationNames, matchesSearch, perfectClientToFormValues, regionCodeToFormValues, useClientResourcePagination, useResourceData, validatePerfectClientForm, validateRegionCode, validateRegionName, type ClientResourceDeleteTarget, type ClientResourceSection, type PerfectClientEditorState, type PerfectClientFormValues, type RegionCodeEditorState, type RegionCodeFormValues, type RegionEditorState } from './clientResourcesHelpers'
import { ResourceDataTable, DeleteResourceModal, ModalActions, ResourcePanel, PanelToolbar, Loadable, EmptyState } from './clientResourcesShared'

function useRegionsPanelModel(section: ClientResourceSection) {
  const state = useResourceData<ClientResourceRegion[]>(getClientResourceRegions, [])
  const [search, setSearch] = useValueState('')
  const [selectedRegionId, setSelectedRegionId] = useValueState<string | null>(null)
  const [regionEditor, setRegionEditor] = useValueState<RegionEditorState | null>(null)
  const [regionCodeEditor, setRegionCodeEditor] = useValueState<RegionCodeEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filteredRegions = useMemo(
    () =>
      state.data.filter((region) =>
        matchesSearch(search, [
          region.Name,
          region.NetUid,
          ...(region.RegionCodes || []).flatMap((code) => [code.Value, code.City, code.District]),
        ]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filteredRegions)
  const effectiveSelectedRegionId = selectedRegionId || (pagination.data.length ? getEntityKey(pagination.data[0]) : null)
  const selectedRegion = useMemo(
    () =>
      pagination.data.find((region) => getEntityKey(region) === effectiveSelectedRegionId)
      || pagination.data[0],
    [effectiveSelectedRegionId, pagination.data],
  )
  const selectedRegionCodes = useMemo(() => {
    const codes = selectedRegion?.RegionCodes || []

    if (!search.trim() || matchesSearch(search, [selectedRegion?.Name, selectedRegion?.NetUid])) {
      return codes
    }

    return codes.filter((code) => matchesSearch(search, [code.Value, code.City, code.District]))
  }, [search, selectedRegion])

  function openCreateRegion() {
    setFormError(null)
    setRegionEditor({ mode: 'create' })
  }

  function openEditRegion(region: ClientResourceRegion) {
    setFormError(null)
    setRegionEditor({ mode: 'edit', region })
  }

  function openCreateRegionCode(region: ClientResourceRegion) {
    setFormError(null)
    setRegionCodeEditor({ mode: 'create', region })
  }

  function openEditRegionCode(region: ClientResourceRegion, regionCode: ClientResourceRegionCode) {
    setFormError(null)
    setRegionCodeEditor({ mode: 'edit', region, regionCode })
  }

  async function saveRegion(name: string) {
    const validationError = validateRegionName(name)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload: ClientResourceRegion = {
        ...(regionEditor?.region || {}),
        Name: name.trim(),
      }
      const savedRegion = regionEditor?.mode === 'edit'
        ? await updateClientResourceRegion(payload)
        : await createClientResourceRegion(payload)

      if (savedRegion?.NetUid) {
        setSelectedRegionId(savedRegion.NetUid)
      }

      notifications.show({ color: 'green', message: regionEditor?.mode === 'edit' ? translate('Регіон оновлено') : translate('Регіон створено') })
      setRegionEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти регіон'))
    } finally {
      setSaving(false)
    }
  }

  async function saveRegionCode(values: RegionCodeFormValues) {
    const validationError = validateRegionCode(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!regionCodeEditor?.region.Id) {
      setFormError(translate('Регіон не має ID для створення коду'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload: ClientResourceRegionCode = {
        ...(regionCodeEditor.regionCode || {}),
        City: values.City.trim(),
        District: values.District.trim(),
        RegionId: regionCodeEditor.region.Id,
        Value: values.Value.trim(),
      }
      const savedRegionCode = regionCodeEditor.mode === 'edit'
        ? await updateClientResourceRegionCode(payload)
        : await createClientResourceRegionCode(payload)

      if (savedRegionCode?.RegionId) {
        setSelectedRegionId(getEntityKey(regionCodeEditor.region))
      }

      notifications.show({
        color: 'green',
        message: regionCodeEditor.mode === 'edit' ? translate('Код регіону оновлено') : translate('Код регіону створено'),
      })
      setRegionCodeEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти код регіону'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteRegionTarget() {
    if (!deleteTarget) {
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      if (deleteTarget.type === 'region') {
        const netId = deleteTarget.region.NetUid

        if (!netId) {
          throw new Error(translate('Регіон не має NetUid'))
        }

        await deleteClientResourceRegion(deleteTarget.region)
        setSelectedRegionId(null)
        notifications.show({ color: 'green', message: translate('Регіон видалено') })
      }

      if (deleteTarget.type === 'regionCode') {
        const netId = deleteTarget.regionCode.NetUid

        if (!netId) {
          throw new Error(translate('Код регіону не має NetUid'))
        }

        await deleteClientResourceRegionCode(deleteTarget.regionCode)
        notifications.show({ color: 'green', message: translate('Код регіону видалено') })
      }

      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити запис'))
    } finally {
      setSaving(false)
    }
  }

  return {
    deleteTarget, filteredRegions, formError, isSaving, pagination, regionCodeEditor, regionEditor, search, section,
    selectedRegion, selectedRegionCodes, state, confirmDeleteRegionTarget, openCreateRegion, openCreateRegionCode, openEditRegion,
    openEditRegionCode, saveRegion, saveRegionCode, setDeleteTarget, setFormError, setRegionCodeEditor,
    setRegionEditor, setSearch, setSelectedRegionId,
  }
}

export function RegionsPanel({ section }: { section: ClientResourceSection }) {
  const model = useRegionsPanelModel(section)

  return <RegionsPanelView model={model} />
}

function RegionsPanelView({ model }: { model: ReturnType<typeof useRegionsPanelModel> }) {
  const {
    deleteTarget, filteredRegions, formError, isSaving, pagination, regionCodeEditor, regionEditor, search, section,
    selectedRegion, selectedRegionCodes, state, confirmDeleteRegionTarget, openCreateRegion, openCreateRegionCode, openEditRegion,
    openEditRegionCode, saveRegion, saveRegionCode, setDeleteTarget, setFormError, setRegionCodeEditor,
    setRegionEditor, setSearch, setSelectedRegionId,
  } = model
  const regionHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={REGION_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateRegion}>
          Новий регіон
        </Button>
      </PermissionGate>
    </Group>
  )
  const regionCodeHandlersRef = useRef({ openEditRegionCode, selectedRegion, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    regionCodeHandlersRef.current = { openEditRegionCode, selectedRegion, setDeleteTarget, setFormError }
  })
  const regionCodeColumns = useMemo<DataTableColumn<ClientResourceRegionCode>[]>(
    () => [
      {
        id: 'code',
        header: 'Код',
        accessor: (code) => code.Value,
        cell: (code) => <TableChip tone="document" value={code.Value} />,
        width: 160,
      },
      {
        id: 'city',
        header: 'Місто',
        accessor: (code) => code.City,
        minWidth: 180,
      },
      {
        id: 'district',
        header: 'Район',
        accessor: (code) => code.District,
        minWidth: 180,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        width: 96,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (code) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={REGION_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати код регіону")}
                onClick={() => {
                  const region = regionCodeHandlersRef.current.selectedRegion
                  if (region) {
                    regionCodeHandlersRef.current.openEditRegionCode(region, code)
                  }
                }}
              />
            </PermissionGate>
            <PermissionGate permissionKey={REGION_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!code.NetUid}
                label={translate("Видалити код регіону")}
                onClick={() => {
                  regionCodeHandlersRef.current.setFormError(null)
                  regionCodeHandlersRef.current.setDeleteTarget({ type: 'regionCode', regionCode: code })
                }}
              />
            </PermissionGate>
          </Group>
        ),
      },
    ],
    [],
  )

  return (
    <ResourcePanel action={regionHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading}
        onRefresh={state.reload}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable state={state} emptyTitle="Регіонів не знайдено">
        {filteredRegions.length ? (
          <Box className="client-resources-regions-grid">
            <Box className="client-resources-region-master">
              <div className="client-resources-region-list-heading">
                <span>{translate('Регіони')}</span>
                <span>{translate('Кодів')}</span>
              </div>
              <Stack gap={2} className="client-resources-region-list">
                {pagination.data.map((region, index) => {
                  const key = getEntityKey(region, index)
                  const isActive = getEntityKey(selectedRegion) === key

                  return (
                    <button
                      type="button"
                      aria-pressed={isActive}
                      className={`client-resources-region-row${isActive ? ' is-active' : ''}`}
                      key={key}
                      onClick={() => setSelectedRegionId(key)}
                    >
                      <span className="client-resources-region-name">{displayValue(region.Name)}</span>
                      <TableChip value={region.RegionCodes?.length || 0} tone={isActive ? 'document' : 'neutral'} />
                    </button>
                  )
                })}
              </Stack>
            </Box>
            <Box className="client-resources-region-detail">
              <Group className="client-resources-region-detail-heading" justify="space-between">
                <Group gap={8}>
                  <Text className="app-section-title" fw={600} size="sm">
                    {translate('Коди регіону')}
                  </Text>
                  <TableChip tone="document" value={selectedRegion?.Name} />
                  <TableChip value={selectedRegionCodes.length} />
                </Group>
                {selectedRegion ? (
                  <Group gap={8}>
                    <PermissionGate permissionKey={REGION_EDIT_PERMISSION}>
                      <TableRowAction action="edit" label={translate('Редагувати регіон')} onClick={() => openEditRegion(selectedRegion)} />
                    </PermissionGate>
                    <PermissionGate permissionKey={REGION_DELETE_PERMISSION}>
                      <TableRowAction
                        action="delete"
                        disabled={!selectedRegion.NetUid}
                        label={translate('Видалити регіон')}
                        onClick={() => {
                          setFormError(null)
                          setDeleteTarget({ type: 'region', region: selectedRegion })
                        }}
                      />
                    </PermissionGate>
                    <PermissionGate permissionKey={REGION_CODE_CREATE_PERMISSION}>
                      <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={15} />} size="xs" onClick={() => openCreateRegionCode(selectedRegion)}>
                        {translate('Додати код')}
                      </Button>
                    </PermissionGate>
                  </Group>
                ) : null}
              </Group>
              <ResourceDataTable
                columns={regionCodeColumns}
                data={selectedRegionCodes}
                emptyText={translate(selectedRegion?.RegionCodes?.length ? "За цим пошуком кодів немає" : "Кодів регіону немає")}
                minWidth={620}
                tableId="region-codes"
              />
            </Box>
          </Box>
        ) : (
          <EmptyState title={translate("За цим пошуком немає регіонів")} />
        )}
      </Loadable>
      <RegionEditorModal
        key={regionEditor ? `region-${regionEditor.mode}-${getEntityKey(regionEditor.region)}` : 'region-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(regionEditor)}
        region={regionEditor?.region}
        title={regionEditor?.mode === 'edit' ? translate('Редагувати регіон') : translate('Новий регіон')}
        onClose={() => {
          if (!isSaving) {
            setRegionEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveRegion}
      />
      <RegionCodeEditorModal
        key={regionCodeEditor ? `region-code-${regionCodeEditor.mode}-${getEntityKey(regionCodeEditor.regionCode)}` : 'region-code-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(regionCodeEditor)}
        regionCode={regionCodeEditor?.regionCode}
        title={regionCodeEditor?.mode === 'edit' ? translate('Редагувати код регіону') : translate('Новий код регіону')}
        onClose={() => {
          if (!isSaving) {
            setRegionCodeEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveRegionCode}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={Boolean(deleteTarget)}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteRegionTarget}
      />
    </ResourcePanel>
  )
}

function RegionEditorModal({
  error,
  isSaving,
  opened,
  region,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  region?: ClientResourceRegion
  title: string
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [name, setName] = useValueState(region?.Name || '')

  return (
    <AppModal centered className="client-resources-modal" opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(name)
        }}
      >
        <Stack className="app-compact-form" gap="md">
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <TextInput
            autoFocus
            label={translate("Назва")}
            maxLength={5}
            placeholder={translate("Назва")}
            required
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <AppModalFooter>
            <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={onClose}>
              Скасувати
            </Button>
            <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">
              Зберегти
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}

function RegionCodeEditorModal({
  error,
  isSaving,
  opened,
  regionCode,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  regionCode?: ClientResourceRegionCode
  title: string
  onClose: () => void
  onSave: (values: RegionCodeFormValues) => void
}) {
  const [values, setValues] = useValueState<RegionCodeFormValues>(() => regionCodeToFormValues(regionCode))

  function setField<K extends keyof RegionCodeFormValues>(key: K, value: RegionCodeFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" size={520} opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(values)
        }}
      >
        <Stack className="app-compact-form" gap={8}>
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <div className="client-resources-form-card client-resources-form-grid is-region-code">
          <TextInput
            autoFocus
            label={translate("Код")}
            maxLength={10}
            required
            value={values.Value}
            onChange={(event) => setField('Value', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Місто")}
            value={values.City}
            onChange={(event) => setField('City', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Район")}
            value={values.District}
            onChange={(event) => setField('District', event.currentTarget.value)}
          />
          </div>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}

export function PerfectClientsPanel({ section }: { section: ClientResourceSection }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const clientTypesState = useResourceData<ClientResourceClientType[]>(getClientResourceClientTypes, [])
  const [editor, setEditor] = useValueState<PerfectClientEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [search, setSearch] = useValueState('')
  const buyerRoles = useMemo(() => getBuyerRoles(clientTypesState.data), [clientTypesState.data])
  const roleOptions = useMemo(() => getRoleSelectOptions(buyerRoles), [buyerRoles])
  const queryRoleId = searchParams.get('id')
  const roleOptionExists = roleOptions.some((option) => option.value === queryRoleId)
  const effectiveRoleId = roleOptionExists ? queryRoleId : roleOptions[0]?.value || null
  const selectedRole = useMemo(
    () => buyerRoles.find((role) => String(role.Id) === effectiveRoleId),
    [buyerRoles, effectiveRoleId],
  )
  const loadPerfectClients = useCallback(() => {
    const numericRoleId = Number(effectiveRoleId)

    if (!Number.isFinite(numericRoleId) || numericRoleId <= 0) {
      return Promise.resolve([] as ClientResourcePerfectClient[])
    }

    return getClientResourcePerfectClients(numericRoleId)
  }, [effectiveRoleId])
  const perfectClientsState = useResourceData<ClientResourcePerfectClient[]>(loadPerfectClients, [])
  const filteredPerfectClients = useMemo(
    () =>
      perfectClientsState.data.filter((item) =>
        matchesSearch(search, [
          item.Name,
          item.Description,
          item.Lable,
          ...getTranslationNames(item.PerfectClientTranslations),
        ]),
      ),
    [perfectClientsState.data, search],
  )
  const pagination = useClientResourcePagination(filteredPerfectClients)
  const checkboxItems = pagination.data.filter((item) => item.Type === PERFECT_CLIENT_CHECKBOX_TYPE)
  const toggleItems = pagination.data.filter((item) => item.Type === PERFECT_CLIENT_TOGGLE_TYPE)

  function selectRole(nextRoleId: string | null) {
    const normalizedRoleId = nextRoleId || roleOptions[0]?.value || null

    pagination.onReset()
    setFormError(null)
    setEditor(null)
    setDeleteTarget(null)

    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)

      if (normalizedRoleId) {
        nextParams.set('id', normalizedRoleId)
      } else {
        nextParams.delete('id')
      }

      return nextParams
    })
  }

  function openCreatePerfectClient() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditPerfectClient(perfectClient: ClientResourcePerfectClient) {
    setFormError(null)
    setEditor({ mode: 'edit', perfectClient })
  }

  async function savePerfectClient(values: PerfectClientFormValues) {
    if (!selectedRole?.Id) {
      setFormError(translate('Оберіть роль клієнта'))
      return
    }

    const validationError = validatePerfectClientForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildPerfectClientPayload(editor?.perfectClient, values, selectedRole)

      if (editor?.mode === 'edit') {
        await updateClientResourcePerfectClient(payload)
      } else {
        await createClientResourcePerfectClient(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Параметр оновлено') : translate('Параметр створено'),
      })
      setEditor(null)
      perfectClientsState.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти параметр'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeletePerfectClient() {
    if (deleteTarget?.type !== 'perfectClient') {
      return
    }

    const netId = deleteTarget.perfectClient.NetUid

    if (!netId) {
      setFormError(translate('Параметр не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourcePerfectClient(netId)
      notifications.show({ color: 'green', message: translate('Параметр видалено') })
      setDeleteTarget(null)
      perfectClientsState.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити параметр'))
    } finally {
      setSaving(false)
    }
  }

  const perfectClientFilter = (
    <Select
      allowDeselect={false}
      data={roleOptions}
      disabled={!roleOptions.length || clientTypesState.isLoading}
      label={translate("Роль")}
      placeholder={translate("Оберіть роль")}
      value={effectiveRoleId}
      w={220}
      onChange={selectRole}
    />
  )
  const perfectClientAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={PERFECT_CLIENT_CREATE_PERMISSION}>
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={!selectedRole}
          leftSection={<Plus size={16} />}
          size="xs"
          onClick={openCreatePerfectClient}
        >
          Параметр
        </Button>
      </PermissionGate>
    </Group>
  )

  return (
    <ResourcePanel action={perfectClientAction} section={section}>
      <PanelToolbar
        filter={perfectClientFilter}
        isLoading={clientTypesState.isLoading || perfectClientsState.isLoading}
        onRefresh={() => {
          clientTypesState.reload()
          perfectClientsState.reload()
        }}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable state={clientTypesState} emptyTitle="Ролей клієнтів не знайдено">
        <Loadable state={perfectClientsState} emptyTitle="Параметрів для ролі не знайдено">
          {selectedRole ? (
            <Box className="client-resources-perfect-client-grid">
              <PerfectClientGroup
                items={checkboxItems}
                title={translate("Прапорці")}
                onDelete={(perfectClient) => {
                  setFormError(null)
                  setDeleteTarget({ type: 'perfectClient', perfectClient })
                }}
                onEdit={openEditPerfectClient}
              />
              <PerfectClientGroup
                items={toggleItems}
                title={translate("Перемикачі")}
                onDelete={(perfectClient) => {
                  setFormError(null)
                  setDeleteTarget({ type: 'perfectClient', perfectClient })
                }}
                onEdit={openEditPerfectClient}
              />
            </Box>
          ) : (
            <EmptyState title={translate("Параметрів немає")} />
          )}
        </Loadable>
      </Loadable>
      <PerfectClientEditorModal
        key={editor ? `perfect-client-${editor.mode}-${getEntityKey(editor.perfectClient)}` : 'perfect-client-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        perfectClient={editor?.perfectClient}
        title={editor?.mode === 'edit' ? translate('Редагувати параметр') : translate('Новий параметр')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={savePerfectClient}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'perfectClient'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeletePerfectClient}
      />
    </ResourcePanel>
  )
}

function PerfectClientGroup({
  items,
  title,
  onDelete,
  onEdit,
}: {
  items: ClientResourcePerfectClient[]
  title: string
  onDelete: (perfectClient: ClientResourcePerfectClient) => void
  onEdit: (perfectClient: ClientResourcePerfectClient) => void
}) {
  const handlersRef = useRef({ onDelete, onEdit })
  useLayoutEffect(() => {
    handlersRef.current = { onDelete, onEdit }
  })
  const perfectClientColumns = useMemo<DataTableColumn<ClientResourcePerfectClient>[]>(
    () => [
      {
        id: 'name',
        header: translate('Параметр'),
        accessor: (item) => displayTranslatedEntity(item.Name, item.PerfectClientTranslations) || item.Description || item.Lable,
        cell: (item) => {
          const baseName = displayTranslatedEntity(item.Name, item.PerfectClientTranslations)
          const baseDescription = item.Description?.trim() || displayValue(item.Lable)
          const name = baseName || baseDescription
          const description = baseDescription.toLocaleLowerCase() === name.toLocaleLowerCase() ? '' : baseDescription
          return (
            <div className="client-resources-perfect-client-text">
              <Text className="client-resources-perfect-client-name" title={name || undefined}>{name}</Text>
              {description ? <Text className="client-resources-perfect-client-description">{description}</Text> : null}
            </div>
          )
        },
      },
      {
        id: 'actions', header: '', width: 80, align: 'right',
        enableSorting: false, enableHiding: false, enableReorder: false, enableResizing: false,
        cell: (item) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={PERFECT_CLIENT_EDIT_PERMISSION}>
              <TableRowAction action="edit" label={translate('Редагувати параметр')} onClick={() => handlersRef.current.onEdit(item)} />
            </PermissionGate>
            <PermissionGate permissionKey={PERFECT_CLIENT_DELETE_PERMISSION}>
              <TableRowAction action="delete" disabled={!item.NetUid} label={translate('Видалити параметр')} onClick={() => handlersRef.current.onDelete(item)} />
            </PermissionGate>
          </Group>
        ),
      },
    ],
    [],
  )

  return (
    <Box className="client-resources-perfect-client-column" aria-label={title}>
      <Group className="client-resources-perfect-client-heading" gap={8}>
        <Text className="app-section-title" size="sm">{title}</Text>
        <TableChip value={items.length} />
      </Group>
      <ResourceDataTable
        tableId={`perfect-client-${title === translate('Прапорці') ? 'checkboxes' : 'toggles'}`}
        showLayoutControls={false}
        minWidth={320}
        data={items}
        emptyText={translate('Записів немає')}
        columns={perfectClientColumns}
      />
    </Box>
  )
}

function PerfectClientEditorModal({
  error,
  isSaving,
  opened,
  perfectClient,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  perfectClient?: ClientResourcePerfectClient
  title: string
  onClose: () => void
  onSave: (values: PerfectClientFormValues) => void
}) {
  const [values, setValues] = useValueState<PerfectClientFormValues>(() => perfectClientToFormValues(perfectClient))

  function setField<K extends keyof PerfectClientFormValues>(key: K, value: PerfectClientFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" size={580} opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(values)
        }}
      >
        <Stack className="app-compact-form" gap={8}>
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <div className="client-resources-form-card">
            <Text className="app-section-title" size="sm">{translate('Параметр')}</Text>
          <TextInput
            autoFocus
            label={translate("Назва")}
            required
            value={values.Name}
            onChange={(event) => setField('Name', event.currentTarget.value)}
          />
          <div className="client-resources-form-grid is-parameter">
          <Select
            allowDeselect={false}
            data={[
              { value: String(PERFECT_CLIENT_CHECKBOX_TYPE), label: translate('Не існує') },
              { value: String(PERFECT_CLIENT_TOGGLE_TYPE), label: translate('Існує') },
            ]}
            label={translate("Тип")}
            value={values.Type}
            onChange={(value) => setField('Type', value || String(PERFECT_CLIENT_TOGGLE_TYPE))}
          />
          <TextInput
            label={translate("Мітка")}
            value={values.Lable}
            onChange={(event) => setField('Lable', event.currentTarget.value)}
          />
          </div>
          </div>
          <div className="client-resources-form-card">
            <Text className="app-section-title" size="sm">{translate('Значення та опис')}</Text>
          {Number(values.Type) === PERFECT_CLIENT_TOGGLE_TYPE ? (
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              <TextInput
                label={translate("Значення ліворуч")}
                required
                value={values.ToggleValueLeft}
                onChange={(event) => setField('ToggleValueLeft', event.currentTarget.value)}
              />
              <TextInput
                label={translate("Значення праворуч")}
                required
                value={values.ToggleValueRight}
                onChange={(event) => setField('ToggleValueRight', event.currentTarget.value)}
              />
            </SimpleGrid>
          ) : (
            <TextInput
              label={translate("Значення")}
              value={values.Value}
              onChange={(event) => setField('Value', event.currentTarget.value)}
            />
          )}
          <TextInput
            label={translate("Опис")}
            value={values.Description}
            onChange={(event) => setField('Description', event.currentTarget.value)}
          />
          </div>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}
