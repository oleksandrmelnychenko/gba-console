import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { TableChip } from '../../../shared/ui/TableChip'
import { Alert, Avatar, Box, Button, Checkbox, FileInput, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { AppModal } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, Truck, Upload } from 'lucide-react'
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { translate } from '../../../shared/i18n/translate'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { toProxiedAssetUrl } from '../../../shared/url/proxiedAssetUrl'
import { TransporterIcon } from '../../../shared/transporter-icons/TransporterIcon'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { usePermissions } from '../../auth/usePermissions'
import { createClientResourceMeasureUnit, createClientResourceStorage, createClientResourceTransporter, deleteClientResourceMeasureUnit, deleteClientResourceStorage, deleteClientResourceTransporter, getClientResourceClientTypes, getClientResourceMeasureUnits, getClientResourceOrganizations, getClientResourceStorages, getClientResourceTransporterTypes, getClientResourceTransporters, updateClientResourceClientTypeRole, updateClientResourceMeasureUnit, updateClientResourceStorage, updateClientResourceTransporter } from '../api/clientResourcesApi'
import type { ClientResourceClientType, ClientResourceClientTypeRole, ClientResourceMeasureUnit, ClientResourceOrganization, ClientResourceStorage, ClientResourceTransporter, ClientResourceTransporterType } from '../types'
import { buildSaleOrganizationsByStorageId } from '../clientResourceStorageOrganizations'
import { MEASURE_UNIT_CREATE_PERMISSION, MEASURE_UNIT_DELETE_PERMISSION, MEASURE_UNIT_EDIT_PERMISSION, PROTECTED_TRANSPORTER_CSS_CLASS, RESOURCE_MONO_STYLE, STORAGE_CREATE_PERMISSION, STORAGE_DELETE_PERMISSION, STORAGE_EDIT_PERMISSION, TRANSPORTER_CREATE_PERMISSION, TRANSPORTER_DELETE_PERMISSION, TRANSPORTER_EDIT_PERMISSION, buildMeasureUnitPayload, buildStoragePayload, buildTransporterPayload, displayTranslatedEntity, displayValue, getBuyerRoles, getEntityKey, isUkraineTransporterType, matchesSearch, measureUnitToFormValues, pickDefaultTransporterType, storageToFormValues, toEntityOptions, transporterToFormValues, useClientResourcePagination, useResourceData, validateMeasureUnitForm, validateStorageForm, validateTransporterForm, withCurrentEntityOption, type ClientResourceDeleteTarget, type ClientResourceSection, type MeasureUnitEditorState, type MeasureUnitFormValues, type ReserveEditorState, type StorageEditorState, type StorageFormValues, type TransporterEditorState, type TransporterFormValues } from './clientResourcesHelpers'
import { ResourceDataTable, TruncatedCell, DeleteResourceModal, ModalActions, ResourcePanel, PanelToolbar, Loadable, BooleanBadge } from './clientResourcesShared'

export function StoragesPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourceStorage[]>(getClientResourceStorages, [])
  const organizationsState = useResourceData<ClientResourceOrganization[]>(getClientResourceOrganizations, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<StorageEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const saleOrganizationsByStorageId = useMemo(
    () => buildSaleOrganizationsByStorageId(organizationsState.data),
    [organizationsState.data],
  )
  const filtered = useMemo(
    () =>
      state.data.filter((storage) =>
        matchesSearch(search, [
          storage.Name,
          storage.Organization?.Name,
          storage.Organization?.FullName,
          ...(storage.Id ? saleOrganizationsByStorageId.get(storage.Id) || [] : []),
          storage.Locale,
          storage.NetUid,
        ]),
      ),
    [saleOrganizationsByStorageId, search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)

  function openCreateStorage() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditStorage(storage: ClientResourceStorage) {
    setFormError(null)
    setEditor({ mode: 'edit', storage })
  }

  async function saveStorage(values: StorageFormValues) {
    const validationError = validateStorageForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildStoragePayload(editor?.storage, values, organizationsState.data)

      if (editor?.mode === 'edit') {
        await updateClientResourceStorage(payload)
      } else {
        await createClientResourceStorage(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Склад оновлено') : translate('Склад створено'),
      })
      setEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти склад'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteStorage() {
    if (deleteTarget?.type !== 'storage') {
      return
    }

    const netId = deleteTarget.storage.NetUid

    if (!netId) {
      setFormError(translate('Склад не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceStorage(netId)
      notifications.show({ color: 'green', message: translate('Склад видалено') })
      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити склад'))
    } finally {
      setSaving(false)
    }
  }
  const storageHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={STORAGE_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateStorage}>
          Новий склад
        </Button>
      </PermissionGate>
    </Group>
  )

  const storageHandlersRef = useRef({ openEditStorage, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    storageHandlersRef.current = { openEditStorage, setDeleteTarget, setFormError }
  })
  const storageColumns = useMemo<DataTableColumn<ClientResourceStorage>[]>(
    () => [
      {
        id: 'storage',
        header: 'Склад',
        accessor: (storage) => storage.Name,
        cell: (storage) => <TableChip tone="storage" value={displayValue(storage.Name)} />,
        maxWidth: 220,
        width: 220,
      },
      {
        id: 'organization',
        header: 'Облікова організація',
        accessor: (storage) => storage.Organization?.Name,
        cell: (storage) => <TableChip tone="product" value={getOrganizationDisplayName(storage.Organization)} />,
        maxWidth: 190,
        width: 190,
      },
      {
        id: 'saleOrganizations',
        header: 'Основний для продажу',
        accessor: (storage) =>
          storage.Id
            ? (saleOrganizationsByStorageId.get(storage.Id) || []).join(', ')
            : '',
        cell: (storage) => {
          const names = storage.Id
            ? saleOrganizationsByStorageId.get(storage.Id) || []
            : []

          return names.length > 0
            ? <Group gap={4}>{names.map((name) => <TableChip key={name} tone="product" value={name} />)}</Group>
            : <Text c="gray.8" size="xs">Не основний</Text>
        },
        maxWidth: 240,
        width: 240,
      },
      {
        id: 'priority',
        header: 'Пріоритет',
        accessor: (storage) => storage.RetailPriority,
        maxWidth: 100,
        width: 100,
      },
      {
        id: 'defective',
        header: 'Не для продажу',
        accessor: (storage) => storage.ForDefective,
        cell: (storage) => <BooleanBadge value={storage.ForDefective} />,
        maxWidth: 80,
        width: 80,
      },
      {
        id: 'vat',
        header: 'ПДВ',
        accessor: (storage) => storage.ForVatProducts,
        cell: (storage) => <BooleanBadge value={storage.ForVatProducts} />,
        maxWidth: 80,
        width: 80,
      },
      {
        id: 'ecommerce',
        header: 'Інтернет-магазин',
        accessor: (storage) => storage.ForEcommerce,
        cell: (storage) => <BooleanBadge value={storage.ForEcommerce} />,
        maxWidth: 140,
        width: 140,
      },
      {
        id: 'resale',
        header: 'Перепродаж',
        accessor: (storage) => storage.AvailableForReSale,
        cell: (storage) => <BooleanBadge value={storage.AvailableForReSale} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'returns',
        header: 'Склад повернень',
        accessor: (storage) => storage.IsResale,
        cell: (storage) => <BooleanBadge value={storage.IsResale} />,
        maxWidth: 140,
        width: 140,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        width: 88,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (storage) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={STORAGE_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати склад")}
                onClick={() => storageHandlersRef.current.openEditStorage(storage)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={STORAGE_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!storage.NetUid}
                label={translate("Видалити склад")}
                onClick={() => {
                  storageHandlersRef.current.setFormError(null)
                  storageHandlersRef.current.setDeleteTarget({ type: 'storage', storage })
                }}
              />
            </PermissionGate>
          </Group>
        ),
      },
    ],
    [saleOrganizationsByStorageId],
  )

  return (
    <ResourcePanel action={storageHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading || organizationsState.isLoading}
        onRefresh={() => {
          state.reload()
          organizationsState.reload()
        }}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      {organizationsState.error ? (
        <Alert
          className="console-table-alert"
          color="yellow"
          icon={<CircleAlert size={18} strokeWidth={1.8} />}
          variant="light"
        >
          <Group gap="sm" justify="space-between">
            <Text size="sm">{organizationsState.error}</Text>
            <Button color="yellow" size="xs" variant="light" onClick={organizationsState.reload}>
              Повторити
            </Button>
          </Group>
        </Alert>
      ) : null}
      <Loadable renderWhenEmpty state={state} emptyTitle="Складів не знайдено">
        <ResourceDataTable
          columns={storageColumns}
          data={pagination.data}
          emptyText={translate("За цим пошуком немає складів")}
          layoutVersion="client-resources-storages-table-3"
          minWidth={1242}
          tableId="storages"
        />
      </Loadable>
      <StorageEditorModal
        key={editor ? `storage-${editor.mode}-${getEntityKey(editor.storage)}` : 'storage-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        organizations={organizationsState.data}
        storage={editor?.storage}
        title={editor?.mode === 'edit' ? translate('Редагувати склад') : translate('Новий склад')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveStorage}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'storage'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteStorage}
      />
    </ResourcePanel>
  )
}

export function MeasureUnitsPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourceMeasureUnit[]>(getClientResourceMeasureUnits, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<MeasureUnitEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filtered = useMemo(
    () =>
      state.data.filter((measureUnit) =>
        matchesSearch(search, [measureUnit.CodeOneC, measureUnit.Name, measureUnit.Description, measureUnit.NetUid]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)

  function openCreateMeasureUnit() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditMeasureUnit(measureUnit: ClientResourceMeasureUnit) {
    setFormError(null)
    setEditor({ mode: 'edit', measureUnit })
  }

  async function saveMeasureUnit(values: MeasureUnitFormValues) {
    const validationError = validateMeasureUnitForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildMeasureUnitPayload(editor?.measureUnit, values)

      if (editor?.mode === 'edit') {
        await updateClientResourceMeasureUnit(payload)
      } else {
        await createClientResourceMeasureUnit(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Одиницю оновлено') : translate('Одиницю створено'),
      })
      setEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти одиницю'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteMeasureUnit() {
    if (deleteTarget?.type !== 'measureUnit') {
      return
    }

    const netId = deleteTarget.measureUnit.NetUid

    if (!netId) {
      setFormError(translate('Одиниця не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceMeasureUnit(netId)
      notifications.show({ color: 'green', message: translate('Одиницю видалено') })
      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити одиницю'))
    } finally {
      setSaving(false)
    }
  }
  const measureUnitHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={MEASURE_UNIT_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateMeasureUnit}>
          Нова одиниця
        </Button>
      </PermissionGate>
    </Group>
  )

  const measureUnitHandlersRef = useRef({ openEditMeasureUnit, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    measureUnitHandlersRef.current = { openEditMeasureUnit, setDeleteTarget, setFormError }
  })
  const measureUnitColumns = useMemo<DataTableColumn<ClientResourceMeasureUnit>[]>(
    () => [
      {
        id: 'codeOneC',
        header: 'Код 1С',
        accessor: (measureUnit) => measureUnit.CodeOneC,
        cell: (measureUnit) => <TableChip value={measureUnit.CodeOneC} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'name',
        header: 'Назва',
        accessor: (measureUnit) => measureUnit.Name,
        cell: (measureUnit) => <TableChip tone="source" value={measureUnit.Name} />,
        maxWidth: 180,
        width: 180,
      },
      {
        id: 'description',
        header: 'Повна назва',
        accessor: (measureUnit) => measureUnit.Description,
        cell: (measureUnit) => <TruncatedCell value={measureUnit.Description} />,
        maxWidth: 220,
        width: 220,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        width: 88,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (measureUnit) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={MEASURE_UNIT_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати одиницю")}
                onClick={() => measureUnitHandlersRef.current.openEditMeasureUnit(measureUnit)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={MEASURE_UNIT_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!measureUnit.NetUid}
                label={translate("Видалити одиницю")}
                onClick={() => {
                  measureUnitHandlersRef.current.setFormError(null)
                  measureUnitHandlersRef.current.setDeleteTarget({ type: 'measureUnit', measureUnit })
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
    <ResourcePanel action={measureUnitHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading}
        onRefresh={state.reload}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable renderWhenEmpty state={state} emptyTitle="Одиниць виміру не знайдено">
        <ResourceDataTable
          columns={measureUnitColumns}
          data={pagination.data}
          emptyText={translate("За цим пошуком немає одиниць")}
          layoutVersion="client-resources-measure-units-table-2"
          minWidth={592}
          tableId="measure-units"
        />
      </Loadable>
      <MeasureUnitEditorModal
        key={editor ? `measure-unit-${editor.mode}-${getEntityKey(editor.measureUnit)}` : 'measure-unit-closed'}
        error={formError}
        isSaving={isSaving}
        measureUnit={editor?.measureUnit}
        opened={Boolean(editor)}
        title={editor?.mode === 'edit' ? translate('Редагувати одиницю') : translate('Нова одиниця')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveMeasureUnit}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'measureUnit'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteMeasureUnit}
      />
    </ResourcePanel>
  )
}

export function ProductReservePanel({ section }: { section: ClientResourceSection }) {
  const navigate = useNavigate()
  const state = useResourceData<ClientResourceClientType[]>(getClientResourceClientTypes, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<ReserveEditorState | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const roles = useMemo(() => getBuyerRoles(state.data), [state.data])
  const filteredRoles = useMemo(
    () => roles.filter((role) => matchesSearch(search, [role.Name, role.Description])),
    [roles, search],
  )
  const pagination = useClientResourcePagination(filteredRoles)

  async function saveReserveDays(daysValue: string) {
    if (!editor?.role) {
      return
    }

    const days = Number(daysValue)

    if (!Number.isInteger(days) || days < 0) {
      setFormError(translate('Вкажіть коректну кількість днів'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await updateClientResourceClientTypeRole({
        ...editor.role,
        OrderExpireDays: days,
      })
      notifications.show({ color: 'green', message: translate('Резерв оновлено') })
      setEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося оновити резерв'))
    } finally {
      setSaving(false)
    }
  }

  function openClientsForRole(role: ClientResourceClientTypeRole) {
    if (role.Id) {
      navigate(`/clients?roleIds=${role.Id}`)
    }
  }

  const reserveHandlersRef = useRef({ openClientsForRole, setEditor, setFormError })
  useLayoutEffect(() => {
    reserveHandlersRef.current = { openClientsForRole, setEditor, setFormError }
  })
  const reserveColumns = useMemo<DataTableColumn<ClientResourceClientTypeRole>[]>(
    () => [
      {
        id: 'role',
        header: 'Роль',
        accessor: (role) => role.Name,
        maxWidth: 220,
        width: 220,
        cell: (role) => (
          <button
            className="client-resources-truncated-cell"
            disabled={!role.Id}
            style={{
              background: 'transparent',
              border: 0,
              color: 'inherit',
              cursor: role.Id ? 'pointer' : 'default',
              font: 'inherit',
              padding: 0,
              textAlign: 'left',
            }}
            title={displayValue(role.Name) || undefined}
            type="button"
            onClick={() => reserveHandlersRef.current.openClientsForRole(role)}
          >
            <TableChip tone="document" value={role.Name} />
          </button>
        ),
      },
      {
        id: 'description',
        header: 'Опис',
        accessor: (role) => role.Description,
        cell: (role) => <TruncatedCell value={role.Description} />,
        maxWidth: 260,
        width: 260,
      },
      {
        id: 'reserveDays',
        header: 'Днів резерву',
        accessor: (role) => role.OrderExpireDays,
        maxWidth: 120,
        width: 120,
        cell: (role) => <TableChip value={role.OrderExpireDays} />,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        width: 72,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (role) => (
          <Group justify="flex-end" wrap="nowrap">
            <TableRowAction
              action="edit"
              label={translate("Редагувати резерв")}
              onClick={() => {
                reserveHandlersRef.current.setFormError(null)
                reserveHandlersRef.current.setEditor({ role })
              }}
            />
          </Group>
        ),
      },
    ],
    [],
  )

  return (
    <ResourcePanel section={section}>
      <PanelToolbar
        isLoading={state.isLoading}
        onRefresh={state.reload}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable renderWhenEmpty state={state} emptyTitle="Ролей клієнтів не знайдено">
        <ResourceDataTable
            columns={reserveColumns}
            data={pagination.data}
            emptyText={translate("Ролей покупців не знайдено")}
            layoutVersion="client-resources-product-reserve-table-2"
            minWidth={672}
            tableId="product-reserve"
        />
      </Loadable>
      <ReserveEditorModal
        key={editor ? `reserve-${getEntityKey(editor.role)}` : 'reserve-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        role={editor?.role}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveReserveDays}
      />
    </ResourcePanel>
  )
}

export function CarrierPanel({ section }: { section: ClientResourceSection }) {
  const { can } = usePermissions()
  const typesState = useResourceData<ClientResourceTransporterType[]>(getClientResourceTransporterTypes, [])
  const [typeNetId, setTypeNetId] = useValueState<string | null>(null)
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<TransporterEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const ukraineTransporterTypes = useMemo(
    () => typesState.data.filter(isUkraineTransporterType),
    [typesState.data],
  )
  const typeOptions = useMemo(
    () =>
      ukraineTransporterTypes.reduce<Array<{ label: string; value: string }>>((options, type) => {
        if (type.NetUid) {
          options.push({ value: String(type.NetUid), label: displayValue(type.Name) })
        }

        return options
      }, []),
    [ukraineTransporterTypes],
  )
  const selectedUkraineTypeNetId = ukraineTransporterTypes.some((type) => type.NetUid === typeNetId)
    ? typeNetId
    : null
  const effectiveTypeNetId = selectedUkraineTypeNetId || pickDefaultTransporterType(ukraineTransporterTypes)?.NetUid || null
  const loadTransporters = useCallback(() => {
    if (!effectiveTypeNetId) {
      return Promise.resolve([] as ClientResourceTransporter[])
    }

    return getClientResourceTransporters(effectiveTypeNetId)
  }, [effectiveTypeNetId])
  const transportersState = useResourceData<ClientResourceTransporter[]>(loadTransporters, [])
  const selectedTransporterType = useMemo(
    () => ukraineTransporterTypes.find((type) => type.NetUid === effectiveTypeNetId),
    [effectiveTypeNetId, ukraineTransporterTypes],
  )
  const filteredTransporters = useMemo(
    () =>
      transportersState.data.filter((transporter) =>
        matchesSearch(search, [
          transporter.Name,
          transporter.TransporterType?.Name,
          selectedTransporterType?.Name,
          transporter.Priority,
        ]),
    ),
    [search, selectedTransporterType, transportersState.data],
  )
  const pagination = useClientResourcePagination(filteredTransporters)
  const activeTransporters = pagination.data.filter((transporter) => !transporter.Deleted)
  const archivedTransporters = pagination.data.filter((transporter) => transporter.Deleted)

  function openCreateTransporter() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditTransporter(transporter: ClientResourceTransporter) {
    setFormError(null)
    setEditor({ mode: 'edit', transporter })
  }

  async function saveTransporter(values: TransporterFormValues) {
    const requiredPermission =
      editor?.mode === 'edit'
        ? TRANSPORTER_EDIT_PERMISSION
        : TRANSPORTER_CREATE_PERMISSION
    if (!can(requiredPermission)) {
      setFormError(
        translate('Недостатньо прав для збереження перевізника'),
      )
      return
    }

    const validationError = validateTransporterForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!selectedTransporterType?.Id) {
      setFormError(translate('Оберіть тип перевізника'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildTransporterPayload(editor?.transporter, values, selectedTransporterType)

      if (editor?.mode === 'edit') {
        await updateClientResourceTransporter(payload)
      } else {
        await createClientResourceTransporter(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Перевізника оновлено') : translate('Перевізника створено'),
      })
      setEditor(null)
      transportersState.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти перевізника'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteTransporter() {
    if (!can(TRANSPORTER_DELETE_PERMISSION)) {
      setFormError(
        translate('Недостатньо прав для архівування перевізника'),
      )
      return
    }

    if (deleteTarget?.type !== 'transporter') {
      return
    }

    if (isProtectedTransporter(deleteTarget.transporter)) {
      setFormError(translate('Системного перевізника не можна архівувати'))
      return
    }

    const netId = deleteTarget.transporter.NetUid

    if (!netId) {
      setFormError(translate('Перевізник не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceTransporter(netId)
      notifications.show({ color: 'green', message: translate('Перевізника переміщено в архів') })
      setDeleteTarget(null)
      transportersState.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося архівувати перевізника'))
    } finally {
      setSaving(false)
    }
  }

  const carrierAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={TRANSPORTER_CREATE_PERMISSION}>
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={!selectedTransporterType}
          leftSection={<Plus size={16} />}
          size="xs"
          onClick={openCreateTransporter}
        >
          Перевізник
        </Button>
      </PermissionGate>
    </Group>
  )

  return (
    <ResourcePanel action={carrierAction} section={section}>
      <PanelToolbar
        filter={
          <Select
            data={typeOptions}
            label={translate("Тип перевізника")}
            maw={360}
            nothingFoundMessage={translate("Типів не знайдено")}
            onChange={(nextTypeNetId) => {
              pagination.onReset()
              setTypeNetId(nextTypeNetId)
            }}
            placeholder={translate("Оберіть тип")}
            value={effectiveTypeNetId}
          />
        }
        isLoading={typesState.isLoading || transportersState.isLoading}
        onRefresh={() => {
          typesState.reload()
          transportersState.reload()
        }}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable state={typesState} emptyTitle="Типів перевізників не знайдено">
        <Loadable renderWhenEmpty state={transportersState} emptyTitle="Перевізників не знайдено">
          <Stack className="client-resources-carrier-content" gap="xl">
            <TransporterTable
              showActions
              showLayoutControls
              title={translate("Активні")}
              transporters={activeTransporters}
              onDelete={(transporter) => {
                setFormError(null)
                setDeleteTarget({ type: 'transporter', transporter })
              }}
              onEdit={openEditTransporter}
            />
            <TransporterTable
              showLayoutControls={false}
              title={translate("Архівні")}
              transporters={archivedTransporters}
              onDelete={(transporter) => {
                setFormError(null)
                setDeleteTarget({ type: 'transporter', transporter })
              }}
              onEdit={openEditTransporter}
            />
          </Stack>
        </Loadable>
      </Loadable>
      <TransporterEditorModal
        key={editor ? `transporter-${editor.mode}-${getEntityKey(editor.transporter)}` : 'transporter-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        title={editor?.mode === 'edit' ? translate('Редагувати перевізника') : translate('Новий перевізник')}
        transporter={editor?.transporter}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveTransporter}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'transporter'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteTransporter}
      />
    </ResourcePanel>
  )
}

function isProtectedTransporter(transporter: ClientResourceTransporter): boolean {
  return transporter.CssClass === PROTECTED_TRANSPORTER_CSS_CLASS
}

function TransporterTable({
  showActions = false,
  showLayoutControls = true,
  title,
  transporters,
  onDelete,
  onEdit,
}: {
  showActions?: boolean
  showLayoutControls?: boolean
  title: string
  transporters: ClientResourceTransporter[]
  onDelete: (transporter: ClientResourceTransporter) => void
  onEdit: (transporter: ClientResourceTransporter) => void
}) {
  const transporterHandlersRef = useRef({ onDelete, onEdit })
  useLayoutEffect(() => {
    transporterHandlersRef.current = { onDelete, onEdit }
  })
  const transporterColumns = useMemo<DataTableColumn<ClientResourceTransporter>[]>(
    () => [
      {
        id: 'transporter',
        header: 'Перевізник',
        accessor: (transporter) => transporter.Name,
        maxWidth: 240,
        width: 240,
        cell: (transporter) => (
          <Group
            className="client-resources-transporter-cell"
            gap="sm"
            title={displayValue(transporter.Name) || undefined}
            wrap="nowrap"
          >
            <TransporterIcon
              cssClass={transporter.CssClass}
              fallback={<Avatar alt={displayValue(transporter.Name)} size="sm" radius="sm"><Truck size={16} /></Avatar>}
              imageUrl={transporter.ImageUrl}
              name={displayValue(transporter.Name)}
              size={26}
            />
            <Text fw={600} className="client-resources-truncated-cell">
              {displayValue(transporter.Name)}
            </Text>
          </Group>
        ),
      },
      {
        id: 'type',
        header: 'Тип',
        accessor: (transporter) => transporter.TransporterType?.Name,
        cell: (transporter) => <TableChip tone="document" value={transporter.TransporterType?.Name} />,
        maxWidth: 180,
        width: 180,
      },
      {
        id: 'priority',
        header: 'Пріоритет',
        accessor: (transporter) => transporter.Priority,
        maxWidth: 110,
        width: 110,
      },
      ...(showActions
        ? [
            {
              id: 'actions',
              header: '',
              align: 'right' as const,
              width: 88,
              enableHiding: false,
              enableReorder: false,
              enableResizing: false,
              enableSorting: false,
              cell: (transporter: ClientResourceTransporter) => {
                const isProtected = isProtectedTransporter(transporter)

                return (
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <PermissionGate permissionKey={TRANSPORTER_EDIT_PERMISSION}>
                      <TableRowAction
                        action="edit"
                        label={translate("Редагувати перевізника")}
                        onClick={() => transporterHandlersRef.current.onEdit(transporter)}
                      />
                    </PermissionGate>
                    <PermissionGate permissionKey={TRANSPORTER_DELETE_PERMISSION}>
                      <TableRowAction
                        action="archive"
                        disabled={!transporter.NetUid || isProtected}
                        hint={isProtected ? translate('Системного перевізника не можна архівувати') : undefined}
                        label={translate("Архівувати перевізника")}
                        onClick={() => transporterHandlersRef.current.onDelete(transporter)}
                      />
                    </PermissionGate>
                  </Group>
                )
              },
            },
          ]
        : []),
    ],
    [showActions],
  )

  return (
    <Box className="client-resources-carrier-section">
      <Group className="client-resources-carrier-heading" gap={8}>
        <Text className="app-section-title" size="sm">{title}</Text>
        <TableChip tone={showActions ? 'success' : 'neutral'} value={transporters.length} />
      </Group>
      <ResourceDataTable
        columns={transporterColumns}
        data={transporters}
        emptyText={translate("Записів немає")}
        fillHeight={false}
        layoutVersion="client-resources-transporters-table-2"
        minWidth={showActions ? 602 : 530}
        showLayoutControls={showLayoutControls}
        portalToolbar={showActions}
        tableId={`transporters-${title}`}
      />
    </Box>
  )
}

function StorageEditorModal({
  error,
  isSaving,
  opened,
  organizations,
  storage,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  organizations: ClientResourceOrganization[]
  storage?: ClientResourceStorage
  title: string
  onClose: () => void
  onSave: (values: StorageFormValues) => void
}) {
  const [values, setValues] = useValueState<StorageFormValues>(() => storageToFormValues(storage))

  function setField<K extends keyof StorageFormValues>(key: K, value: StorageFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  function setForVatProducts(value: boolean) {
    setValues((currentValues) => ({
      ...currentValues,
      AvailableForReSale: value ? currentValues.AvailableForReSale : false,
      ForVatProducts: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" opened={opened} size={680} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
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
            <Text className="app-section-title" size="sm">{translate('Загальні дані')}</Text>
            <div className="client-resources-form-grid is-storage">
            <TextInput
              autoFocus
              label={translate("Назва")}
              required
              value={values.Name}
              onChange={(event) => setField('Name', event.currentTarget.value)}
            />
            <Select
              clearable
              data={toEntityOptions(withCurrentEntityOption(organizations, storage?.Organization), (organization) =>
                displayTranslatedEntity(organization.Name, organization.OrganizationTranslations),
              )}
              label={translate("Облікова організація")}
              value={values.OrganizationId}
              onChange={(value) => setField('OrganizationId', value || '')}
            />
            <TextInput
              label={translate("Пріоритет")}
              type="number"
              value={values.RetailPriority}
              onChange={(event) => setField('RetailPriority', event.currentTarget.value)}
            />
          </div>
          </div>
          <div className="client-resources-form-card">
            <Text className="app-section-title" size="sm">{translate('Використання складу')}</Text>
            <div className="client-resources-storage-options">
            <Checkbox
              checked={values.ForDefective}
              label={translate("Не для продажу (брак, вияснення)")}
              onChange={(event) => setField('ForDefective', event.currentTarget.checked)}
            />
            <Checkbox
              checked={values.ForVatProducts}
              label={translate("ПДВ")}
              onChange={(event) => setForVatProducts(event.currentTarget.checked)}
            />
            <Checkbox
              checked={values.ForEcommerce}
              label={translate("Інтернет-магазин")}
              onChange={(event) => setField('ForEcommerce', event.currentTarget.checked)}
            />
            {values.ForVatProducts ? (
              <Checkbox
                checked={values.AvailableForReSale}
                label={translate("Для перепродажу")}
                onChange={(event) => setField('AvailableForReSale', event.currentTarget.checked)}
              />
            ) : null}
            <Checkbox
              checked={values.IsResale}
              label={translate("Склад повернень")}
              onChange={(event) => setField('IsResale', event.currentTarget.checked)}
            />
            </div>
          </div>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}

function MeasureUnitEditorModal({
  error,
  isSaving,
  measureUnit,
  opened,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  measureUnit?: ClientResourceMeasureUnit
  opened: boolean
  title: string
  onClose: () => void
  onSave: (values: MeasureUnitFormValues) => void
}) {
  const [values, setValues] = useValueState<MeasureUnitFormValues>(() => measureUnitToFormValues(measureUnit))

  function setField<K extends keyof MeasureUnitFormValues>(key: K, value: MeasureUnitFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" size={480} opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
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
          <div className="client-resources-form-card client-resources-form-grid is-measure-unit">
          <TextInput
            autoFocus
            label={translate("Код 1С")}
            value={values.CodeOneC}
            onChange={(event) => setField('CodeOneC', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Назва")}
            required
            value={values.Name}
            onChange={(event) => setField('Name', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Повна назва")}
            required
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

function ReserveEditorModal({
  error,
  isSaving,
  opened,
  role,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  role?: ClientResourceClientTypeRole
  onClose: () => void
  onSave: (days: string) => void
}) {
  const [days, setDays] = useValueState(() => String(role?.OrderExpireDays ?? 0))

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" size={420} opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{translate("Редагувати резерв")}</span>} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(days)
        }}
      >
        <Stack className="app-compact-form" gap={8}>
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <div className="client-resources-form-card client-resources-form-grid is-reserve">
          <Group gap={8}><Text size="sm" fw={600}>{translate('Роль')}</Text><TableChip tone="document" value={role?.Name} /></Group>
          <TextInput
            autoFocus
            label={translate("Днів резерву")}
            min={0}
            required
            type="number"
            value={days}
            onChange={(event) => setDays(event.currentTarget.value)}
          />
          </div>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}

function TransporterEditorModal({
  error,
  isSaving,
  opened,
  title,
  transporter,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  title: string
  transporter?: ClientResourceTransporter
  onClose: () => void
  onSave: (values: TransporterFormValues) => void
}) {
  const [values, setValues] = useValueState<TransporterFormValues>(() => transporterToFormValues(transporter))

  function setField<K extends keyof TransporterFormValues>(key: K, value: TransporterFormValues[K]) {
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
            <Text className="app-section-title" size="sm">{translate('Загальні дані')}</Text>
            <div className="client-resources-form-grid is-carrier">
          <TextInput
            autoFocus
            label={translate("Назва")}
            required
            value={values.Name}
            onChange={(event) => setField('Name', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Пріоритет")}
            type="number"
            value={values.Priority}
            onChange={(event) => setField('Priority', event.currentTarget.value)}
          />
            </div>
          </div>
          <div className="client-resources-form-card">
            <Group gap={8}>
              <Avatar src={toProxiedAssetUrl(values.ImageUrl)} size={36} radius="sm"><Truck size={20} /></Avatar>
              <Text className="app-section-title" size="sm">{translate('Зображення')}</Text>
              <TableChip value="40 × 40" />
            </Group>
          <TextInput
            label={translate("URL зображення")}
            value={values.ImageUrl}
            onChange={(event) => setField('ImageUrl', event.currentTarget.value)}
          />
          <FileInput
            accept="image/*"
            clearable
            label={translate("Файл зображення")}
            placeholder={translate("Оберіть файл")}
            leftSection={<Upload size={16} />}
            value={values.ImageFile}
            onChange={(file) => setField('ImageFile', file)}
          />
          </div>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}
