import { TableChip } from '../../../shared/ui/TableChip'
import { ActionIcon, Alert, Box, Button, Group, Loader, Stack, Text, TextInput, ThemeIcon, Tooltip } from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CircleAlert, DatabaseX, RefreshCw, RotateCcw, Save, Search, Trash2 } from 'lucide-react'
import { useContext, useMemo, useState, type ReactNode } from 'react'
import { translate } from '../../../shared/i18n/translate'
import { useI18n } from '../../../shared/i18n/useI18n'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { Paginator } from '../../../shared/ui/paginator/Paginator'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { ClientResourceEntity, ClientResourceTranslation } from '../types'
import { CLIENT_RESOURCE_TABLE_DEFAULT_LAYOUT, ClientResourcesFilterPatternContext, ClientResourcesLoadingContext, ClientResourcesPanelActionContext, ClientResourcesTableToolbarContext, RESOURCE_MONO_STYLE, displayValue, getDeleteTargetMessage, getEntityKey, getTranslationNames, normalizeTableIdPart, type ClientResourceDeleteTarget, type ClientResourcePagination, type ClientResourceSection, type ResourceDataTableProps, type ResourceIcon, type ResourceLoadState } from './clientResourcesHelpers'

export function ResourceDataTable<TData extends ClientResourceEntity>({
  columns,
  data,
  emptyText,
  fillHeight,
  layoutVersion = 'client-resources-table-3',
  minWidth = 760,
  showLayoutControls = true,
  portalToolbar = true,
  tableId,
}: ResourceDataTableProps<TData>) {
  const usesFilterPattern = useContext(ClientResourcesFilterPatternContext)
  const isLoading = useContext(ClientResourcesLoadingContext)
  const tableToolbar = useContext(ClientResourcesTableToolbarContext)
  const shouldFillHeight = fillHeight ?? usesFilterPattern

  const table = (
    <DataTable
      columns={columns}
      data={data}
      defaultLayout={CLIENT_RESOURCE_TABLE_DEFAULT_LAYOUT}
      emptyText={emptyText}
      getRowId={(row, index) => getEntityKey(row, index)}
      height={shouldFillHeight ? '100%' : undefined}
      isLoading={isLoading}
      layoutVersion={layoutVersion}
      loadingText={translate('Завантаження')}
      maxHeight={shouldFillHeight ? undefined : 'min(56vh, 620px)'}
      minWidth={minWidth}
      showLayoutControls={showLayoutControls}
      tableId={`client-resources-${normalizeTableIdPart(tableId)}`}
      toolbarPortalTarget={usesFilterPattern && portalToolbar ? tableToolbar?.target : undefined}
    />
  )

  return usesFilterPattern ? (
    <div className={`client-resources-table${shouldFillHeight ? ' is-fill-height' : ' is-auto-height'}`}>
      {table}
    </div>
  ) : table
}

export function TruncatedCell({ mono = false, value }: { mono?: boolean; value: unknown }) {
  const text = displayValue(value)

  return (
    <Text
      component="span"
      className={`client-resources-truncated-cell${mono ? ' is-mono' : ''}`}
      title={text || undefined}
    >
      {text}
    </Text>
  )
}

export function DeleteResourceModal({
  error,
  isSaving,
  opened,
  target,
  onClose,
  onConfirm,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  target: ClientResourceDeleteTarget | null
  onClose: () => void
  onConfirm: () => void
}) {
  return (
    <AppModal centered className="client-resources-modal" opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{translate("Видалити запис")}</span>} onClose={onClose}>
      <Stack className="app-compact-form" gap="md">
        {error ? (
          <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
            {error}
          </Alert>
        ) : null}
        <Text size="sm">{getDeleteTargetMessage(target)}</Text>
        <AppModalFooter>
          <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={onClose}>
            Скасувати
          </Button>
          <Button color="red" leftSection={<Trash2 size={16} />} loading={isSaving} onClick={onConfirm}>
            Видалити
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}

export function ModalActions({ isSaving, onClose }: { isSaving: boolean; onClose: () => void }) {
  return (
    <AppModalFooter>
      <Button color="gray" disabled={isSaving} type="button" variant="default" onClick={onClose}>
        Скасувати
      </Button>
      <Button color={CREATE_ACTION_COLOR} leftSection={<Save size={16} />} loading={isSaving} type="submit">
        Зберегти
      </Button>
    </AppModalFooter>
  )
}

export function ResourcePanel({
  action,
  children,
}: {
  action?: ReactNode
  children: ReactNode
  section: ClientResourceSection
}) {
  const [tableToolbarTarget, setTableToolbarTarget] = useState<HTMLDivElement | null>(null)
  const tableToolbarContext = useMemo(
    () => ({ setTarget: setTableToolbarTarget, target: tableToolbarTarget }),
    [tableToolbarTarget],
  )

  return (
    <ClientResourcesFilterPatternContext.Provider value>
      <ClientResourcesTableToolbarContext.Provider
        value={tableToolbarContext}
      >
        <ClientResourcesPanelActionContext.Provider value={action}>
          <section className="client-resources-panel console-table-shell is-filtered">
            {children}
          </section>
        </ClientResourcesPanelActionContext.Provider>
      </ClientResourcesTableToolbarContext.Provider>
    </ClientResourcesFilterPatternContext.Provider>
  )
}

export function PanelToolbar({
  action,
  filter,
  isLoading,
  onRefresh,
  onSearchChange,
  pagination,
  searchValue,
}: {
  action?: ReactNode
  filter?: ReactNode
  isLoading: boolean
  onRefresh?: () => void
  onSearchChange?: (value: string) => void
  pagination?: ClientResourcePagination
  searchValue?: string
}) {
  const { t } = useI18n()
  const panelAction = useContext(ClientResourcesPanelActionContext)
  const tableToolbar = useContext(ClientResourcesTableToolbarContext)
  const visibleAction = action ?? panelAction

  return (
    <div className="app-filter-bar client-resources-filter-bar">
      <div className={`app-filter-fields client-resources-filter-fields${filter ? ' has-filter' : ''}`}>
        {filter}
        {onSearchChange ? (
          <TextInput
            className="client-resources-search"
            aria-label={t('Пошук')}
            leftSection={<Search size={16} strokeWidth={1.8} />}
            onChange={(event) => {
              pagination?.onReset()
              onSearchChange(event.currentTarget.value)
            }}
            placeholder={t('Назва або код')}
            value={searchValue}
          />
        ) : null}
      </div>
      <div className="app-filter-actions client-resources-filter-actions">
        {onSearchChange ? (
          <Tooltip label={t('Скинути')}>
            <ActionIcon
              aria-label={t('Скинути')}
              color="gray"
              disabled={!searchValue}
              size={34}
              type="button"
              variant="light"
              onClick={() => {
                pagination?.onReset()
                onSearchChange('')
              }}
            >
              <RotateCcw size={17} />
            </ActionIcon>
          </Tooltip>
        ) : null}
        {pagination ? (
          <Paginator
            isLoading={isLoading}
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            onPageChange={pagination.onPageChange}
            onPageSizeChange={pagination.onPageSizeChange}
            onRefresh={onRefresh}
          />
        ) : onRefresh ? (
          <RefreshControl isLoading={isLoading} onRefresh={onRefresh} />
        ) : null}
      </div>
      <div ref={tableToolbar?.setTarget} className="app-filter-table-toolbar-slot" />
      {visibleAction ? <div className="client-resources-create-actions">{visibleAction}</div> : null}
    </div>
  )
}

export function RefreshControl({ isLoading, onRefresh }: { isLoading: boolean; onRefresh: () => void }) {
  const { t } = useI18n()
  const usesFilterPattern = useContext(ClientResourcesFilterPatternContext)

  return (
    <Tooltip label={t('Оновити')}>
      <ActionIcon
        aria-label={t('Оновити')}
        color="gray"
        loading={isLoading}
        size={usesFilterPattern ? 34 : undefined}
        type="button"
        variant={usesFilterPattern ? 'light' : 'subtle'}
        onClick={onRefresh}
      >
        <RefreshCw size={18} strokeWidth={1.8} />
      </ActionIcon>
    </Tooltip>
  )
}

export function Loadable<T>({
  children,
  emptyTitle,
  renderWhenEmpty = false,
  state,
}: {
  children: ReactNode
  emptyTitle: string
  renderWhenEmpty?: boolean
  state: ResourceLoadState<T[]>
}) {
  const { t } = useI18n()

  if (state.isLoading) {
    if (renderWhenEmpty) {
      return (
        <ClientResourcesLoadingContext.Provider value>
          <Box className="client-resources-panel-body">{children}</Box>
        </ClientResourcesLoadingContext.Provider>
      )
    }

    return (
      <Box className="client-resources-state">
        <Loader size="sm" />
        <Text size="sm" c="dimmed">
          {t('Завантаження')}
        </Text>
      </Box>
    )
  }

  if (state.error) {
    return (
      <Alert
        color="red"
        icon={<CircleAlert size={18} strokeWidth={1.8} />}
        title={t('Не вдалося завантажити дані')}
        variant="light"
      >
        <Group justify="space-between" gap="sm">
          <Text size="sm">{state.error}</Text>
          <Button size="xs" variant="light" color="red" onClick={state.reload}>
            {t('Повторити')}
          </Button>
        </Group>
      </Alert>
    )
  }

  if (!renderWhenEmpty && !state.data.length) {
    return <EmptyState title={emptyTitle} />
  }

  return <Box className="client-resources-panel-body">{children}</Box>
}

export function EmptyState({
  icon: Icon = DatabaseX,
  message,
  title,
}: {
  icon?: ResourceIcon
  message?: string
  title: string
}) {
  const { t } = useI18n()

  return (
    <Box className="client-resources-empty">
      <ThemeIcon color="gray" variant="light" radius="xl" size={44}>
        <Icon size={22} strokeWidth={1.8} />
      </ThemeIcon>
      <div>
        <Text fw={700}>{t(title)}</Text>
        {message ? (
          <Text size="sm" c="dimmed" mt={4}>
            {t(message)}
          </Text>
        ) : null}
      </div>
    </Box>
  )
}

export function BooleanBadge({ value }: { value?: boolean }) {
  const { t } = useI18n()

  return (
    <TableChip tone={value ? 'success' : 'neutral'} value={value ? t('Так') : t('Ні')} />
  )
}

export function TranslationBadges({ translations }: { translations?: ClientResourceTranslation[] }) {
  const names = getTranslationNames(translations)

  if (!names.length) {
    return <>—</>
  }

  return (
    <Group gap={8}>
      {names.map((name) => (
        <TableChip key={name} value={name} />
      ))}
    </Group>
  )
}
