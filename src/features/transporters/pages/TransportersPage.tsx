import { useBusyState } from '../../../shared/hooks/useBusyState'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  Alert,
  Button,
  Divider,
  FileInput,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { Archive, Bus, CircleAlert, ExternalLink, Footprints, Plus, RefreshCw, RotateCcw, Save, Search, Upload } from 'lucide-react'
import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useValueState } from '../../../shared/hooks/useValueState'
import {
  readInitialUrlSearchParams,
  readUrlEnumParam,
  useUrlQuerySync,
} from '../../../shared/routing/useUrlQuerySync'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { toProxiedAssetUrl } from '../../../shared/url/proxiedAssetUrl'
import { resolveTransporterLogo } from '../../../shared/transporter-icons/transporterLogos'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { usePermissions } from '../../auth/usePermissions'
import {
  archiveTransporter,
  createTransporter,
  getTransportersByType,
  getTransporterTypes,
  updateTransporter,
} from '../api/transportersApi'
import type { Transporter, TransporterType } from '../types'
import '../../../shared/ui/console-table-page.css'
import './transporters-page.css'

const archiveDisabledCssClass = 'self_checkout_item_class'
const hiddenTransporterTypeNames = new Set(['Перевізники Польща', 'Перевізники TF', 'Покупці ПЛ'])

type TransporterStatusFilter = 'active' | 'all' | 'archived'

type TransporterEditorState =
  | { mode: 'create' }
  | { mode: 'edit'; transporter: Transporter }

type TransporterFormValues = {
  CssClass: string
  ImageFile: File | null
  ImageUrl: string
  Name: string
  Priority: string
}

const TRANSPORTERS_TABLE_DEFAULT_LAYOUT = {
  columnOrder: ['transporter', 'params', 'image', 'status'],
  columnPinning: { left: ['transporter'] },
  density: 'compact',
} satisfies DataTableDefaultLayout

function useTransporterColumns({
  selectedTransporterType,
}: {
  selectedTransporterType: TransporterType | null
}) {
  return useMemo<DataTableColumn<Transporter>[]>(
    () => [
      {
        id: 'transporter',
        header: 'Перевізник',
        width: 300,
        minWidth: 260,
        fill: true,
        accessor: (transporter) => getTransporterName(transporter),
        cell: (transporter) => (
          <TransporterProfileCell
            transporter={transporter}
            typeName={transporter.TransporterType?.Name || selectedTransporterType?.Name}
          />
        ),
      },
      {
        id: 'params',
        header: 'Параметри',
        width: 280,
        minWidth: 240,
        accessor: (transporter) => transporter.Priority,
        cell: (transporter) => (
          <div className="transporters-config-cell">
            <TransporterSetting label={translate('Пріоритет')} value={displayValue(transporter.Priority)} />
          </div>
        ),
      },
      {
        id: 'image',
        header: 'Зображення',
        width: 132,
        minWidth: 120,
        enableSorting: false,
        cell: (transporter) => <TransporterImagePreview transporter={transporter} />,
      },
      {
        id: 'status',
        header: 'Статус',
        width: 120,
        minWidth: 100,
        accessor: (transporter) => (transporter.Deleted === true ? translate('Архів') : translate('Активний')),
        cell: (transporter) => <TransporterStatusTag transporter={transporter} />,
      },
    ],
    [selectedTransporterType],
  )
}

export function TransportersPage() {
  const { t } = useI18n()
  const { can, isLoading } = usePermissions()

  if (isLoading) {
    return <Text c="dimmed">{t('Завантаження')}</Text>
  }

  if (!can(PermissionKeys.Transporters.Page.View)) {
    return (
      <Alert color="red" icon={<CircleAlert size={18} />} title={t('Доступ заборонено')} variant="light">
        {t('Недостатньо прав для перегляду перевізників')}
      </Alert>
    )
  }

  return (
    <TransportersPageContent
      canArchive={can(PermissionKeys.Transporters.Transporter.Archive)}
      canCreate={can(PermissionKeys.Transporters.Transporter.Create)}
      canEdit={can(PermissionKeys.Transporters.Transporter.Edit)}
    />
  )
}

function TransportersPageContent({
  canArchive,
  canCreate,
  canEdit,
}: {
  canArchive: boolean
  canCreate: boolean
  canEdit: boolean
}) {
  const { t } = useI18n()
  const location = useLocation()
  const [initialSearchParams] = useState(() => readInitialUrlSearchParams(location))
  const [transporterTypes, setTransporterTypes] = useValueState<TransporterType[]>([])
  const [selectedTypeNetId, setSelectedTypeNetId] = useValueState<string | null>(
    () => initialSearchParams.get('type') || null,
  )
  const [transporters, setTransporters] = useValueState<Transporter[]>([])
  const [search, setSearch] = useValueState(() => initialSearchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useValueState<TransporterStatusFilter>(() =>
    readUrlEnumParam(initialSearchParams, 'status', ['active', 'all', 'archived'] as const, 'active'),
  )
  const [error, setError] = useValueState<string | null>(null)
  const [isLoadingTypes, setLoadingTypes] = useValueState(true)
  const [isLoadingTransporters, setLoadingTransporters] = useValueState(false)
  const [isArchiving, setArchiving, tryStartArchiving] = useBusyState()
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const [archiveTarget, setArchiveTarget] = useValueState<Transporter | null>(null)
  const [actionsTransporter, setActionsTransporter] = useValueState<Transporter | null>(null)
  const [editor, setEditor] = useValueState<TransporterEditorState | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [tableToolbarSlot, setTableToolbarSlot] = useState<HTMLDivElement | null>(null)
  const [reloadKey, reload] = useReducer((key: number) => key + 1, 0)
  const usableTransporterTypes = useMemo(
    () => transporterTypes.filter((transporterType) => Boolean(transporterType.NetUid) && isVisibleTransporterType(transporterType)),
    [transporterTypes],
  )
  const selectedTransporterType = useMemo(
    () => usableTransporterTypes.find((transporterType) => transporterType.NetUid === selectedTypeNetId) || null,
    [selectedTypeNetId, usableTransporterTypes],
  )
  const defaultTypeNetId = usableTransporterTypes[0]?.NetUid || null

  useUrlQuerySync({
    type:
      usableTransporterTypes.length === 0
        ? selectedTypeNetId || null
        : selectedTypeNetId && selectedTypeNetId !== defaultTypeNetId
          ? selectedTypeNetId
          : null,
    q: search.trim() || null,
    status: statusFilter !== 'active' ? statusFilter : null,
  })
  const visibleTransporters = useMemo(
    () =>
      transporters.filter((transporter) => {
        if (statusFilter === 'all') {
          return matchesTransporterSearch(transporter, search, selectedTransporterType)
        }

        const matchesStatus = statusFilter === 'archived' ? transporter.Deleted === true : transporter.Deleted !== true

        return matchesStatus && matchesTransporterSearch(transporter, search, selectedTransporterType)
      }),
    [search, selectedTransporterType, statusFilter, transporters],
  )
  const isBusy = isLoadingTypes || isLoadingTransporters
  const transporterColumns = useTransporterColumns({
    selectedTransporterType,
  })

  useEffect(() => {
    let cancelled = false

    async function loadTransporterTypes() {
      setLoadingTypes(true)
      setError(null)

      try {
        const nextTransporterTypes = await getTransporterTypes()
        const nextUsableTransporterTypes = nextTransporterTypes.filter(
          (transporterType) => Boolean(transporterType.NetUid) && isVisibleTransporterType(transporterType),
        )

        if (!cancelled) {
          setTransporterTypes(nextTransporterTypes)
          setSelectedTypeNetId((currentTypeNetId) => {
            if (
              currentTypeNetId &&
              nextUsableTransporterTypes.some((transporterType) => transporterType.NetUid === currentTypeNetId)
            ) {
              return currentTypeNetId
            }

            return nextUsableTransporterTypes[0]?.NetUid || null
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          setTransporterTypes([])
          setSelectedTypeNetId(null)
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити типи перевізників'))
        }
      } finally {
        if (!cancelled) {
          setLoadingTypes(false)
        }
      }
    }

    void loadTransporterTypes()

    return () => {
      cancelled = true
    }
  }, [reloadKey, setError, setLoadingTypes, setSelectedTypeNetId, setTransporterTypes, t])

  useEffect(() => {
    let cancelled = false

    async function loadTransporters() {
      if (!selectedTypeNetId) {
        setTransporters([])
        setLoadingTransporters(false)
        return
      }

      setLoadingTransporters(true)
      setError(null)

      try {
        const nextTransporters = await getTransportersByType(selectedTypeNetId)

        if (!cancelled) {
          setTransporters(nextTransporters)
        }
      } catch (loadError) {
        if (!cancelled) {
          setTransporters([])
          setError(loadError instanceof Error ? loadError.message : t('Не вдалося завантажити перевізників'))
        }
      } finally {
        if (!cancelled) {
          setLoadingTransporters(false)
        }
      }
    }

    void loadTransporters()

    return () => {
      cancelled = true
    }
  }, [reloadKey, selectedTypeNetId, setError, setLoadingTransporters, setTransporters, t])

  async function handleArchiveTransporter() {
    if (!canArchive || !archiveTarget?.NetUid || !canArchiveTransporter(archiveTarget)) {
      setArchiveTarget(null)
      return
    }

    if (!tryStartArchiving()) {
      return
    }
    setError(null)

    try {
      await archiveTransporter(archiveTarget.NetUid)
      setTransporters((currentTransporters) =>
        currentTransporters.map((transporter) =>
          transporter.NetUid === archiveTarget.NetUid
            ? {
                ...transporter,
                Deleted: true,
              }
            : transporter,
        ),
      )
      notifications.show({
        color: 'green',
        message: t('Перевізника архівовано'),
      })
      setArchiveTarget(null)
    } catch (archiveError) {
      setError(archiveError instanceof Error ? archiveError.message : t('Не вдалося архівувати перевізника'))
    } finally {
      setArchiving(false)
    }
  }

  function openCreateTransporter() {
    if (!canCreate) {
      return
    }

    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openTransporterActions(transporter: Transporter) {
    if (!canEdit && !canArchive) {
      return
    }

    setActionsTransporter(transporter)
  }

  function openEditTransporter(transporter: Transporter) {
    if (!canEdit) {
      return
    }

    setActionsTransporter(null)
    setFormError(null)
    setEditor({ mode: 'edit', transporter })
  }

  function openArchiveTransporter(transporter: Transporter) {
    if (!canArchive) {
      return
    }

    setActionsTransporter(null)
    setArchiveTarget(transporter)
  }

  async function handleSaveTransporter(values: TransporterFormValues) {
    const requiredPermissionGranted = editor?.mode === 'edit' ? canEdit : canCreate

    if (!requiredPermissionGranted) {
      return
    }

    const validationError = validateTransporterForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!selectedTransporterType?.Id) {
      setFormError(t('Оберіть тип перевізника'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildTransporterPayload(
        editor?.mode === 'edit' ? editor.transporter : undefined,
        values,
        selectedTransporterType,
      )

      if (editor?.mode === 'edit') {
        await updateTransporter(payload)
      } else {
        await createTransporter(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? t('Перевізника оновлено') : t('Перевізника створено'),
      })
      setEditor(null)
      reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : t('Не вдалося зберегти перевізника'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Stack className="transporters-page console-table-page" gap={8}>
      <div className="transporters-shell console-table-shell">
        <div className="app-filter-bar transporters-command-bar">
          <div className="transporters-command-search">
            <TextInput
              className="transporters-search-input"
              aria-label={t('Пошук')}
              leftSection={<Search size={15} />}
              placeholder={t('Пошук перевізника')}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <Select
              classNames={{ dropdown: 'transporters-filter-dropdown' }}
              className="transporters-status-filter"
              data={[
                { value: 'active', label: t('Активні') },
                { value: 'all', label: t('Усі') },
                { value: 'archived', label: t('Архів') },
              ]}
              label={t('Статус')}
              size="xs"
              value={statusFilter}
              onChange={(value) => setStatusFilter((value as TransporterStatusFilter | null) || 'active')}
            />
          </div>

          <div className="app-filter-actions transporters-toolbar-actions">
            <Tooltip label={t('Скинути')}>
              <Button
                aria-label={t('Скинути')}
                color="gray"
                disabled={!search}
                type="button"
                variant="default"
                onClick={() => setSearch('')}

                className="transporters-toolbar-action"
                title={t('Скинути')}
                leftSection={<RotateCcw size={17} />}
              >
                {t('Скинути')}
              </Button>
            </Tooltip>
            <Tooltip label={t('Оновити')}>
              <Button
                aria-label={t('Оновити')}
                color="gray"
                loading={isBusy}
                variant="default"
                onClick={() => reload()}

                className="transporters-toolbar-action"
                title={t('Оновити')}
                leftSection={<RefreshCw size={17} />}
              >
                {t('Оновити')}
              </Button>
            </Tooltip>
          </div>
          <div ref={setTableToolbarSlot} className="app-filter-table-toolbar-slot transporters-table-toolbar-slot" />
          <div className="transporters-create-actions">
            {canCreate && (
              <Button
                className="transporters-create-action"
                color={CREATE_ACTION_COLOR}
                disabled={!selectedTransporterType}
                leftSection={<Plus size={16} />}
                size="sm"
                onClick={openCreateTransporter}
              >
                {t('Створити')}
              </Button>
            )}
          </div>
        </div>

        {error && (
          <Alert className="console-table-alert" color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <div className="transporters-workspace">
          <aside className="transporters-type-rail" aria-label={t('Типи перевізників')}>
            <div className="app-section-title transporters-rail-header">
              <span>{t('Типи')}</span>
            </div>

            {isLoadingTypes ? (
              <div className="transporters-empty-state">{t('Завантаження типів перевізників')}</div>
            ) : usableTransporterTypes.length > 0 ? (
              <div className="transporters-type-scroll">
                <div className="transporters-type-list">
                  {usableTransporterTypes.map((transporterType) => {
                    const value = transporterType.NetUid || ''
                    const isActive = selectedTypeNetId === value
                    const count = getTransporterTypeCount(transporterType, selectedTypeNetId, transporters)

                    return (
                      <button
                        key={value}
                        className={`transporters-type-option${isActive ? ' is-active' : ''}`}
                        type="button"
                        onClick={() => setSelectedTypeNetId(value)}
                      >
                        <span className="transporters-type-option-name">{getTransporterTypeName(transporterType)}</span>
                        <span className="transporters-type-option-count">{count ?? ''}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="transporters-empty-state">{t('Типів перевізників не знайдено')}</div>
            )}
          </aside>

          <section className="transporters-roster console-table-body">
            <DataTable
              columns={transporterColumns}
              data={visibleTransporters}
              defaultLayout={TRANSPORTERS_TABLE_DEFAULT_LAYOUT}
              emptyText={selectedTypeNetId ? t('Перевізників не знайдено') : t('Оберіть тип перевізника')}
              getRowId={(transporter, index) => String(transporter.NetUid || transporter.Id || index)}
              height="100%"
              isLoading={isBusy}
              layoutVersion="transporters-table-3"
              minWidth={910}
              showLayoutControls
              tableId="transporters"
              toolbarPortalTarget={tableToolbarSlot}
              onRowClick={canEdit || canArchive ? openTransporterActions : undefined}
            />
          </section>
        </div>
      </div>

      <TransporterActionsModal
        canArchivePermission={canArchive}
        canEdit={canEdit}
        isArchiving={isArchiving}
        transporter={actionsTransporter}
        onArchive={openArchiveTransporter}
        onClose={() => setActionsTransporter(null)}
        onEdit={openEditTransporter}
      />

      <TransporterEditorModal
        key={editor ? `transporter-${editor.mode}-${editor.mode === 'edit' ? editor.transporter.NetUid || editor.transporter.Id : 'new'}` : 'transporter-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        title={
          <span style={{ fontFamily: 'var(--font-mono)' }}>
            {editor?.mode === 'edit' ? t('Редагувати перевізника') : t('Новий перевізник')}
          </span>
        }
        transporter={editor?.mode === 'edit' ? editor.transporter : undefined}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={handleSaveTransporter}
      />

      <AppModal
        centered
        opened={Boolean(archiveTarget)}
        title={t('Архівувати перевізника')}
        onClose={() => setArchiveTarget(null)}
      >
        <Stack gap={8}>
          <Text>
            {archiveTarget
              ? t('Перевізник "{name}" буде прибраний з активного списку.', { name: getTransporterName(archiveTarget) })
              : ''}
          </Text>
          <AppModalFooter>
            <Button color="gray" variant="default" onClick={() => setArchiveTarget(null)}>
              {t('Скасувати')}
            </Button>
            <Button color="red" loading={isArchiving} onClick={handleArchiveTransporter}>
              {t('Архівувати')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </Stack>
  )
}

function TransporterActionsModal({
  canArchivePermission,
  canEdit,
  isArchiving,
  transporter,
  onArchive,
  onClose,
  onEdit,
}: {
  canArchivePermission: boolean
  canEdit: boolean
  isArchiving: boolean
  transporter: Transporter | null
  onArchive: (transporter: Transporter) => void
  onClose: () => void
  onEdit: (transporter: Transporter) => void
}) {
  const { t } = useI18n()
  const isActive = transporter?.Deleted !== true
  const canArchive = canArchivePermission && transporter ? canArchiveTransporter(transporter) : false

  return (
    <AppModal
      centered
      opened={Boolean(transporter)}
      size={496}
      title={
        <span className="transporters-action-title">
          <span className={`transporters-action-status-dot${isActive ? ' is-active' : ''}`} />
          {transporter ? getTransporterName(transporter) : t('Перевізник')}
        </span>
      }
      onClose={onClose}
    >
      {transporter && (
        <Stack gap={8}>
          <Stack className="app-modal-actions" gap="xs">
            {canEdit && (
              <Button
                fullWidth
                color="dark"
                justify="flex-start"
                leftSection={
                  <span className="app-action-icon">
                    <ExternalLink size={20} color="var(--mantine-color-gray-7)" />
                  </span>
                }
                size="md"
                variant="subtle"
                onClick={() => onEdit(transporter)}
              >
                {t('Редагувати')}
              </Button>
            )}
          </Stack>

          {canArchivePermission && (
            <>
              <Divider />
              <Button
                fullWidth
                color="gray"
                disabled={!canArchive}
                justify="flex-start"
                leftSection={<Archive size={16} />}
                loading={isArchiving}
                title={getArchiveTooltip(transporter)}
                variant="light"
                onClick={() => onArchive(transporter)}
              >
                {t('Архівувати')}
              </Button>
            </>
          )}
        </Stack>
      )}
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
  title: ReactNode
  transporter?: Transporter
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
    <AppModal centered opened={opened} title={title} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(values)
        }}
      >
        <Stack gap={8}>
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <TextInput
            autoFocus
            label={translate('Назва')}
            required
            value={values.Name}
            onChange={(event) => setField('Name', event.currentTarget.value)}
          />
          <TextInput
            label={translate('Пріоритет')}
            type="number"
            value={values.Priority}
            onChange={(event) => setField('Priority', event.currentTarget.value)}
          />
          <TextInput
            label={translate('CSS клас')}
            value={values.CssClass}
            onChange={(event) => setField('CssClass', event.currentTarget.value)}
          />
          <TextInput
            label={translate('URL зображення')}
            value={values.ImageUrl}
            onChange={(event) => setField('ImageUrl', event.currentTarget.value)}
          />
          <FileInput
            accept="image/*"
            clearable
            label={translate('Зображення')}
            leftSection={<Upload size={16} />}
            value={values.ImageFile}
            onChange={(file) => setField('ImageFile', file)}
          />
          <AppModalFooter>
            <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={onClose}>
              {translate('Скасувати')}
            </Button>
            <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">
              {translate('Зберегти')}
            </Button>
          </AppModalFooter>
        </Stack>
      </form>
    </AppModal>
  )
}

function TransporterProfileCell({
  transporter,
  typeName,
}: {
  transporter: Transporter
  typeName?: string
}) {
  const name = getTransporterName(transporter)
  const displayType = displayValue(typeName)
  const title = [name, displayType].filter(Boolean).join('\n')

  return (
    <div className="transporters-profile-cell" title={nativeTitle(title)}>
      <div className="transporters-profile-copy">
        <span className="transporters-profile-name">{name}</span>
        <span className="transporters-profile-type">{displayType}</span>
      </div>
    </div>
  )
}

function TransporterSetting({
  label,
  value,
}: {
  label: string
  value: string
}) {
  if (!value) {
    return null
  }

  return (
    <span className="transporters-setting" title={nativeTitle(`${label}: ${value}`)}>
      <span className="transporters-setting-copy">
        <span>{label}</span>
        <strong>{value}</strong>
      </span>
    </span>
  )
}

function TransporterImagePreview({ transporter }: { transporter: Transporter }) {
  const name = getTransporterName(transporter)
  // Prefer the bundled logo mapped from the legacy CssClass (the per-transporter ImageUrl often points at
  // a dead asset host and 404s). Fall back to a custom uploaded ImageUrl, then to the icon-font carriers.
  const bundledLogo = resolveTransporterLogo(transporter.CssClass)

  if (bundledLogo) {
    return (
      <span className="transporters-image-preview is-filled" title={nativeTitle(name)}>
        <img alt={name} src={bundledLogo} />
      </span>
    )
  }

  // Semantic carriers (bus / self-pickup) BEFORE the raw ImageUrl: their ImageUrl points at the
  // dead :20001 host and 404s, so an ImageUrl-first order left the row blank (bug 75). Match by
  // CssClass or name, mirroring TransporterIcon.
  const cssClass = transporter.CssClass?.trim()
  const isBus = cssClass === 'bus_item_class' || /автобус|bus/i.test(name)
  const isSelfPickup = cssClass === 'self_checkout_item_class' || /самовивіз|self/i.test(name)

  if (isBus || isSelfPickup) {
    return (
      <span className="transporters-image-preview is-filled" title={nativeTitle(name)}>
        {isBus ? <Bus size={28} strokeWidth={1.5} /> : <Footprints size={28} strokeWidth={1.5} />}
      </span>
    )
  }

  const imageUrl = toProxiedAssetUrl(transporter.ImageUrl?.trim())

  if (imageUrl) {
    return (
      <span className="transporters-image-preview is-filled" title={nativeTitle(imageUrl)}>
        <img alt={name} src={imageUrl} />
      </span>
    )
  }

  return null
}

function TransporterStatusTag({ transporter }: { transporter: Transporter }) {
  const isArchived = transporter.Deleted === true

  return (
    <TableChip tone={isArchived ? 'neutral' : 'success'} value={isArchived ? translate('Архів') : translate('Активний')} />
  )
}

function getTransporterName(transporter: Transporter): string {
  return transporter.Name?.trim() || translate('Без назви')
}

function getTransporterTypeName(transporterType: TransporterType): string {
  return transporterType.Name?.trim() || translate('Без назви')
}

function isVisibleTransporterType(transporterType: TransporterType): boolean {
  return !hiddenTransporterTypeNames.has(getTransporterTypeName(transporterType))
}

function getTransporterTypeCount(
  transporterType: TransporterType,
  selectedTypeNetId: string | null,
  selectedTransporters: Transporter[],
): number | null {
  if (transporterType.NetUid === selectedTypeNetId) {
    return selectedTransporters.length
  }

  return Array.isArray(transporterType.Transporters) ? transporterType.Transporters.length : null
}

function matchesTransporterSearch(
  transporter: Transporter,
  search: string,
  selectedTransporterType: TransporterType | null,
): boolean {
  const query = search.trim().toLowerCase()

  if (!query) {
    return true
  }

  return [
    transporter.Name,
    transporter.ImageUrl,
    transporter.Priority,
    transporter.TransporterType?.Name,
    selectedTransporterType?.Name,
  ].some((value) => String(value ?? '').toLowerCase().includes(query))
}

function displayValue(value?: number | string | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  const normalized = value?.trim()
  return normalized || ''
}

function nativeTitle(value: string): string | undefined {
  const title = value.trim()

  return title ? title : undefined
}

function transporterToFormValues(transporter?: Transporter): TransporterFormValues {
  return {
    CssClass: transporter?.CssClass || '',
    ImageFile: null,
    ImageUrl: transporter?.ImageUrl || '',
    Name: transporter?.Name || '',
    Priority: typeof transporter?.Priority === 'number' ? String(transporter.Priority) : '',
  }
}

function validateTransporterForm(values: TransporterFormValues): string | null {
  if (!values.Name.trim()) {
    return translate('Вкажіть назву перевізника')
  }

  if (values.Priority.trim() && !Number.isFinite(Number(values.Priority))) {
    return translate('Вкажіть коректний пріоритет')
  }

  return null
}

function buildTransporterPayload(
  transporter: Transporter | undefined,
  values: TransporterFormValues,
  transporterType: TransporterType,
): FormData {
  const nextTransporter: Transporter = {
    ...(transporter || {}),
    CssClass: values.CssClass.trim(),
    ImageUrl: values.ImageUrl.trim(),
    Name: values.Name.trim(),
    Priority: values.Priority.trim() ? Number(values.Priority) : undefined,
    TransporterType: transporterType,
    TransporterTypeId: transporterType.Id,
  }
  const formData = new FormData()

  formData.append('entity', JSON.stringify(nextTransporter))

  if (values.ImageFile) {
    formData.append('image', values.ImageFile)
  }

  return formData
}

function canArchiveTransporter(transporter: Transporter): boolean {
  return Boolean(
    transporter.NetUid &&
      transporter.Deleted !== true &&
      transporter.CssClass !== archiveDisabledCssClass,
  )
}

function getArchiveTooltip(transporter: Transporter): string {
  if (transporter.Deleted) {
    return translate('Вже в архіві')
  }

  if (transporter.CssClass === archiveDisabledCssClass) {
    return translate('Архівація недоступна')
  }

  return translate('Архівувати')
}
