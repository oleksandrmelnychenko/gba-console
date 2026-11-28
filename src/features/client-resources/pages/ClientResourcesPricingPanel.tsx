import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { TableChip } from '../../../shared/ui/TableChip'
import { Alert, Button, Checkbox, Group, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { AppModal } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { translate } from '../../../shared/i18n/translate'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { changeClientResourcePricingPriority, createClientResourceCurrency, createClientResourcePricing, deleteClientResourceCurrency, deleteClientResourcePricing, getClientResourceBasePricings, getClientResourceCurrencies, getClientResourcePricings, getClientResourcePricingTypes, updateClientResourceCurrency, updateClientResourcePricing } from '../api/clientResourcesApi'
import type { ClientResourceCurrency, ClientResourcePricing, ClientResourcePricingType } from '../types'
import { canDeletePricing, canEditPricing, getSortedPricingSourceDefinitions } from '../clientResourcePolicies'
import { CURRENCY_CREATE_PERMISSION, CURRENCY_DELETE_PERMISSION, CURRENCY_EDIT_PERMISSION, PRICING_CREATE_PERMISSION, PRICING_DELETE_PERMISSION, PRICING_EDIT_PERMISSION, PRICING_PRIORITY_PERMISSION, RESOURCE_MONO_STYLE, buildCurrencyPayload, buildPricingPayload, currencyToFormValues, displayCurrency, displayTranslatedEntity, displayValue, findEntityById, formatPercent, getEntityKey, getTranslationNames, matchesSearch, pricingToFormValues, shouldShowCalculatedPriceOptions, toEntityOptions, toOptionalEntityId, useClientResourcePagination, useResourceData, validateCurrencyForm, validatePricingForm, type ClientResourceDeleteTarget, type ClientResourceSection, type CurrencyEditorState, type CurrencyFormValues, type PricingEditorState, type PricingFormValues, type PricingSourceFormValues } from './clientResourcesHelpers'
import { ResourceDataTable, TruncatedCell, DeleteResourceModal, ModalActions, ResourcePanel, PanelToolbar, Loadable, BooleanBadge, TranslationBadges } from './clientResourcesShared'

export function PricingPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourcePricing[]>(getClientResourcePricings, [])
  const currenciesState = useResourceData<ClientResourceCurrency[]>(getClientResourceCurrencies, [])
  const priceTypesState = useResourceData<ClientResourcePricingType[]>(getClientResourcePricingTypes, [])
  const basePricingsState = useResourceData<ClientResourcePricing[]>(getClientResourceBasePricings, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<PricingEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filtered = useMemo(
    () =>
      state.data.filter((pricing) =>
        matchesSearch(search, [
          pricing.Name,
          pricing.Comment,
          pricing.Currency?.Name,
          pricing.PriceType?.Name,
          ...getTranslationNames(pricing.PricingTranslations),
        ]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)
  const supportError = currenciesState.error || priceTypesState.error || basePricingsState.error
  const isLoadingSupport = currenciesState.isLoading || priceTypesState.isLoading || basePricingsState.isLoading
  const isPricingSupportBlocked = Boolean(supportError) || currenciesState.data.length === 0 || priceTypesState.data.length === 0

  function openCreatePricing() {
    if (isPricingSupportBlocked) {
      setFormError(supportError || translate('Довідники цін ще не завантажені'))
      return
    }

    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditPricing(pricing: ClientResourcePricing) {
    if (!canEditPricing(pricing)) {
      notifications.show({
        color: 'yellow',
        message: translate('Для синхронізованого правила можна редагувати лише розрахункову націнку'),
      })
      return
    }

    setFormError(null)
    setEditor({ mode: 'edit', pricing })
  }

  function requestDeletePricing(pricing: ClientResourcePricing) {
    if (!canDeletePricing(pricing)) {
      notifications.show({
        color: 'yellow',
        message: translate('Цінове правило керується синхронізацією з 1С'),
      })
      return
    }

    setFormError(null)
    setDeleteTarget({ type: 'pricing', pricing })
  }

  async function savePricing(values: PricingFormValues) {
    if (isPricingSupportBlocked) {
      setFormError(supportError || translate('Довідники цін ще не завантажені'))
      return
    }

    if (!findEntityById(currenciesState.data, values.CurrencyId)) {
      setFormError(translate('Оберіть валюту'))
      return
    }

    if (!findEntityById(priceTypesState.data, values.PriceTypeId)) {
      setFormError(translate('Оберіть тип ціни'))
      return
    }

    const validationError = validatePricingForm(values, priceTypesState.data, editor?.pricing)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildPricingPayload(editor?.pricing, values, {
        basePricings: basePricingsState.data,
        currencies: currenciesState.data,
        priceTypes: priceTypesState.data,
      })

      if (editor?.mode === 'edit') {
        await updateClientResourcePricing(payload)
      } else {
        await createClientResourcePricing(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Правило оновлено') : translate('Правило створено'),
      })
      setEditor(null)
      state.reload()
      basePricingsState.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти правило'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeletePricing() {
    if (deleteTarget?.type !== 'pricing') {
      return
    }

    const netId = deleteTarget.pricing.NetUid

    if (!netId) {
      setFormError(translate('Правило не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourcePricing(netId)
      notifications.show({ color: 'green', message: translate('Правило видалено') })
      setDeleteTarget(null)
      state.reload()
      basePricingsState.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити правило'))
    } finally {
      setSaving(false)
    }
  }

  async function changePricingPriority(pricing: ClientResourcePricing, raise: boolean) {
    if (!pricing.Id) {
      return
    }

    if (!tryStartSaving()) {
      return
    }

    try {
      await changeClientResourcePricingPriority(pricing.Id, raise)
      state.reload()
    } catch (priorityError) {
      notifications.show({
        color: 'red',
        message: priorityError instanceof Error ? priorityError.message : translate('Не вдалося змінити пріоритет'),
      })
    } finally {
      setSaving(false)
    }
  }
  const pricingHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={PRICING_CREATE_PERMISSION}>
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={isPricingSupportBlocked}
          leftSection={<Plus size={16} />}
          loading={isLoadingSupport}
          size="xs"
          onClick={openCreatePricing}
        >
          Нове правило
        </Button>
      </PermissionGate>
    </Group>
  )

  return (
    <ResourcePanel action={pricingHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading || isLoadingSupport}
        onRefresh={() => {
          state.reload()
          currenciesState.reload()
          priceTypesState.reload()
          basePricingsState.reload()
        }}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      {supportError ? (
        <Alert className="console-table-alert" color="yellow" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
          {supportError}
        </Alert>
      ) : null}
      <Loadable renderWhenEmpty state={state} emptyTitle="Цінових правил не знайдено">
        <PricingResourceTable
          isSaving={isSaving}
          pricings={pagination.data}
          onChangePriority={changePricingPriority}
          onDelete={requestDeletePricing}
          onEdit={openEditPricing}
        />
      </Loadable>
      <PricingEditorModal
        key={editor ? `pricing-${editor.mode}-${getEntityKey(editor.pricing)}` : 'pricing-closed'}
        basePricings={basePricingsState.data}
        currencies={currenciesState.data}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        priceTypes={priceTypesState.data}
        pricing={editor?.pricing}
        title={editor?.mode === 'edit'
          ? translate(editor.pricing?.IsSourceManaged && !editor.pricing.SourceFieldsEditable ? 'Редагувати націнку' : 'Редагувати правило')
          : translate('Нове правило')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={savePricing}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'pricing'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeletePricing}
      />
    </ResourcePanel>
  )
}

type PricingResourceTableProps = {
  isSaving: boolean
  pricings: ClientResourcePricing[]
  onChangePriority: (pricing: ClientResourcePricing, raise: boolean) => void
  onDelete: (pricing: ClientResourcePricing) => void
  onEdit: (pricing: ClientResourcePricing) => void
}

function PricingResourceTable({
  isSaving,
  pricings,
  onChangePriority,
  onDelete,
  onEdit,
}: PricingResourceTableProps) {
  const columns = useMemo<DataTableColumn<ClientResourcePricing>[]>(
    () => [
      {
        id: 'priority',
        header: 'Пріоритет',
        accessor: (pricing) => pricing.SortingPriority,
        maxWidth: 120,
        width: 120,
        cell: (pricing) => <Text size="sm">{displayValue(pricing.SortingPriority)}</Text>,
      },
      {
        id: 'name',
        header: 'Назва',
        accessor: (pricing) => displayTranslatedEntity(pricing.Name, pricing.PricingTranslations),
        cell: (pricing) => (
          <TruncatedCell value={displayTranslatedEntity(pricing.Name, pricing.PricingTranslations)} />
        ),
        maxWidth: 210,
        width: 210,
      },
      {
        id: 'markup',
        header: 'Націнка',
        accessor: (pricing) => pricing.ExtraCharge,
        cell: (pricing) => {
          const definitions = pricing.IsSourceManaged ? getSortedPricingSourceDefinitions(pricing) : []

          return (
            <Group gap={8} wrap="nowrap">
              {definitions.length > 0 ? definitions.map((definition) => (
                <TableChip
                  key={definition.ImportedForAmg ? 'amg' : 'fenix'}
                  tone="document"
                  value={`${definition.ImportedForAmg ? 'AMG' : translate('Контех')} ${formatPercent(definition.ExtraCharge)}`}
                />
              )) : <TableChip tone="document" value={formatPercent(pricing.ExtraCharge)} />}
              {pricing.IsSourceManaged && !pricing.SourceFieldsEditable ? (
                <TableChip tone="source" value="1С" />
              ) : null}
            </Group>
          )
        },
        maxWidth: 260,
        width: 200,
      },
      {
        id: 'currency',
        header: 'Валюта',
        accessor: (pricing) => displayCurrency(pricing.Currency),
        cell: (pricing) => <TableChip tone="source" value={displayCurrency(pricing.Currency)} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'priceType',
        header: 'Тип ціни',
        accessor: (pricing) => pricing.PriceType?.Name,
        cell: (pricing) => <TableChip tone="product" value={pricing.PriceType?.Name} />,
        maxWidth: 150,
        width: 150,
      },
      {
        id: 'base',
        header: 'База',
        accessor: (pricing) => displayTranslatedEntity(pricing.BasePricing?.Name, pricing.BasePricing?.PricingTranslations),
        cell: (pricing) => (
          <TableChip tone="product" value={displayTranslatedEntity(pricing.BasePricing?.Name, pricing.BasePricing?.PricingTranslations)} />
        ),
        maxWidth: 170,
        width: 170,
      },
      {
        id: 'vat',
        header: 'ПДВ',
        accessor: (pricing) => pricing.ForVat,
        cell: (pricing) => <BooleanBadge value={pricing.ForVat} />,
        maxWidth: 80,
        width: 80,
      },
      {
        id: 'actions',
        header: '',
        align: 'right',
        width: 152,
        minWidth: 152,
        rowActions: true,
        enableHiding: false,
        enableReorder: false,
        enableResizing: false,
        enableSorting: false,
        cell: (pricing) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={PRICING_PRIORITY_PERMISSION}>
              <Group gap={4} wrap="nowrap">
                <TableRowAction
                  action="move-up"
                  disabled={!pricing.Id || isSaving}
                  label={translate("Підняти пріоритет")}
                  onClick={() => onChangePriority(pricing, true)}
                />
                <TableRowAction
                  action="move-down"
                  disabled={!pricing.Id || isSaving}
                  label={translate("Опустити пріоритет")}
                  onClick={() => onChangePriority(pricing, false)}
                />
              </Group>
            </PermissionGate>
            <PermissionGate permissionKey={PRICING_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                disabled={!pricing.NetUid || !canEditPricing(pricing) || isSaving}
                label={pricing.IsSourceManaged && !pricing.SourceFieldsEditable
                  ? translate(canEditPricing(pricing) ? 'Редагувати націнку' : 'Керується синхронізацією з 1С')
                  : translate('Редагувати правило')}
                onClick={() => onEdit(pricing)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={PRICING_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!pricing.NetUid || !canDeletePricing(pricing)}
                label={pricing.IsSourceManaged
                  ? translate('Керується синхронізацією з 1С')
                  : translate('Видалити правило')}
                onClick={() => onDelete(pricing)}
              />
            </PermissionGate>
          </Group>
        ),
      },
    ],
    [isSaving, onChangePriority, onDelete, onEdit],
  )

  return (
    <ResourceDataTable
      columns={columns}
      data={pricings}
      emptyText={translate("За цим пошуком немає правил")}
      layoutVersion="client-resources-pricing-table-2"
      minWidth={1022}
      tableId="pricing"
    />
  )
}

export function CurrenciesPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourceCurrency[]>(getClientResourceCurrencies, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<CurrencyEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filtered = useMemo(
    () =>
      state.data.filter((currency) =>
        matchesSearch(search, [currency.Name, currency.Code, ...getTranslationNames(currency.CurrencyTranslations)]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)

  function openCreateCurrency() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditCurrency(currency: ClientResourceCurrency) {
    setFormError(null)
    setEditor({ mode: 'edit', currency })
  }

  async function saveCurrency(values: CurrencyFormValues) {
    const validationError = validateCurrencyForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildCurrencyPayload(editor?.currency, values)

      if (editor?.mode === 'edit') {
        await updateClientResourceCurrency(payload)
      } else {
        await createClientResourceCurrency(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Валюту оновлено') : translate('Валюту створено'),
      })
      setEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти валюту'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteCurrency() {
    if (deleteTarget?.type !== 'currency') {
      return
    }

    const netId = deleteTarget.currency.NetUid

    if (!netId) {
      setFormError(translate('Валюта не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceCurrency(netId)
      notifications.show({ color: 'green', message: translate('Валюту видалено') })
      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити валюту'))
    } finally {
      setSaving(false)
    }
  }
  const currencyHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={CURRENCY_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateCurrency}>
          Нова валюта
        </Button>
      </PermissionGate>
    </Group>
  )

  const currencyHandlersRef = useRef({ openEditCurrency, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    currencyHandlersRef.current = { openEditCurrency, setDeleteTarget, setFormError }
  })
  const currencyColumns = useMemo<DataTableColumn<ClientResourceCurrency>[]>(
    () => [
      {
        id: 'code',
        header: 'Код',
        accessor: (currency) => currency.Code,
        cell: (currency) => <TableChip tone="source" value={currency.Code} />,
        maxWidth: 90,
        width: 90,
      },
      {
        id: 'name',
        header: 'Назва',
        accessor: (currency) => currency.Name,
        cell: (currency) => <TruncatedCell value={currency.Name} />,
        maxWidth: 190,
        width: 190,
      },
      {
        id: 'translations',
        header: 'Переклади',
        accessor: (currency) => (currency.CurrencyTranslations || []).map((translation) => translation.CultureCode).join(', '),
        cell: (currency) => <TranslationBadges translations={currency.CurrencyTranslations} />,
        maxWidth: 180,
        width: 180,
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
        cell: (currency) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={CURRENCY_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати валюту")}
                onClick={() => currencyHandlersRef.current.openEditCurrency(currency)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={CURRENCY_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!currency.NetUid}
                label={translate("Видалити валюту")}
                onClick={() => {
                  currencyHandlersRef.current.setFormError(null)
                  currencyHandlersRef.current.setDeleteTarget({ type: 'currency', currency })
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
    <ResourcePanel action={currencyHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading}
        onRefresh={state.reload}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable renderWhenEmpty state={state} emptyTitle="Валют не знайдено">
        <ResourceDataTable
          columns={currencyColumns}
          data={pagination.data}
          emptyText={translate("За цим пошуком немає валют")}
          layoutVersion="client-resources-currencies-table-2"
          minWidth={532}
          tableId="currencies"
        />
      </Loadable>
      <CurrencyEditorModal
        key={editor ? `currency-${editor.mode}-${getEntityKey(editor.currency)}` : 'currency-closed'}
        currency={editor?.currency}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        title={editor?.mode === 'edit' ? translate('Редагувати валюту') : translate('Нова валюта')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveCurrency}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'currency'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteCurrency}
      />
    </ResourcePanel>
  )
}

function PricingEditorModal({
  basePricings,
  currencies,
  error,
  isSaving,
  opened,
  priceTypes,
  pricing,
  title,
  onClose,
  onSave,
}: {
  basePricings: ClientResourcePricing[]
  currencies: ClientResourceCurrency[]
  error: string | null
  isSaving: boolean
  opened: boolean
  priceTypes: ClientResourcePricingType[]
  pricing?: ClientResourcePricing
  title: string
  onClose: () => void
  onSave: (values: PricingFormValues) => void
}) {
  const [values, setValues] = useValueState<PricingFormValues>(() =>
    pricingToFormValues(pricing, { basePricings, currencies, priceTypes }),
  )
  const selectedPriceType = findEntityById(priceTypes, values.PriceTypeId) || pricing?.PriceType
  const isSourceManaged = pricing?.IsSourceManaged === true
  const hasSourceDefinitions = isSourceManaged && values.SourceDefinitions.length > 0
  const sourceFieldsEditable = isSourceManaged && pricing?.SourceFieldsEditable === true
  const lockSharedFields = isSourceManaged && !sourceFieldsEditable
  const showCalculatedPriceOptions = !hasSourceDefinitions && shouldShowCalculatedPriceOptions(selectedPriceType, pricing)

  function setField<K extends keyof PricingFormValues>(key: K, value: PricingFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  function setSourceField<K extends keyof PricingSourceFormValues>(
    importedForAmg: boolean,
    key: K,
    value: PricingSourceFormValues[K],
  ) {
    setValues((currentValues) => ({
      ...currentValues,
      SourceDefinitions: currentValues.SourceDefinitions.map((definition) =>
        definition.ImportedForAmg === importedForAmg ? { ...definition, [key]: value } : definition,
      ),
    }))
  }

  return (
    <AppModal centered className="client-resources-modal client-resources-compact-editor" opened={opened} size="lg" title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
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
          {isSourceManaged ? (
            <Text c="gray.8" size="xs">
              {translate(!hasSourceDefinitions
                ? 'Можна змінити лише націнку'
                : sourceFieldsEditable
                  ? 'Націнки, базові ціни й ПДВ задаються окремо для Контех і AMG'
                  : 'Націнки задаються окремо для Контех і AMG')}
            </Text>
          ) : null}
          <div className="client-resources-form-card">
          <Text className="app-section-title" size="sm">{translate('Параметри ціни')}</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput
              autoFocus
              disabled={lockSharedFields}
              label={translate("Назва")}
              required
              value={values.Name}
              onChange={(event) => setField('Name', event.currentTarget.value)}
            />
            <TextInput
              disabled={lockSharedFields}
              label={translate("Коментар")}
              value={values.Comment}
              onChange={(event) => setField('Comment', event.currentTarget.value)}
            />
            <Select
              allowDeselect={false}
              data={toEntityOptions(currencies, (currency) => displayCurrency(currency))}
              disabled={lockSharedFields}
              label={translate("Валюта")}
              value={values.CurrencyId}
              onChange={(value) => setField('CurrencyId', value || toOptionalEntityId(currencies[0]?.Id))}
            />
            <Select
              allowDeselect={false}
              data={toEntityOptions(priceTypes, (priceType) => displayValue(priceType.Name))}
              disabled={lockSharedFields}
              label={translate("Тип ціни")}
              value={values.PriceTypeId}
              onChange={(value) => {
                const nextPriceTypeId = value || toOptionalEntityId(priceTypes[0]?.Id)
                const nextPriceType = findEntityById(priceTypes, nextPriceTypeId)

                setValues((currentValues) => ({
                  ...currentValues,
                  BasePricingId: shouldShowCalculatedPriceOptions(nextPriceType, pricing)
                    ? currentValues.BasePricingId || toOptionalEntityId(basePricings[0]?.Id)
                    : '',
                  ExtraCharge: shouldShowCalculatedPriceOptions(nextPriceType, pricing) ? currentValues.ExtraCharge : '0',
                  PriceTypeId: nextPriceTypeId,
                }))
              }}
            />
            {showCalculatedPriceOptions ? (
              <>
                <Select
                  allowDeselect={false}
                  data={toEntityOptions(basePricings, (basePricing) =>
                    displayTranslatedEntity(basePricing.Name, basePricing.PricingTranslations),
                  )}
                  disabled={isSourceManaged}
                  label={translate("Базова ціна")}
                  value={values.BasePricingId}
                  onChange={(value) => setField('BasePricingId', value || toOptionalEntityId(basePricings[0]?.Id))}
                />
                <TextInput
                  label={translate("Націнка, %")}
                  type="number"
                  value={values.ExtraCharge}
                  onChange={(event) => setField('ExtraCharge', event.currentTarget.value)}
                />
              </>
            ) : null}
          </SimpleGrid>
          {hasSourceDefinitions ? null : (
            <Checkbox
              checked={values.ForVat}
              disabled={isSourceManaged}
              label={translate("Для ПДВ")}
              onChange={(event) => setField('ForVat', event.currentTarget.checked)}
            />
          )}
          </div>
          {hasSourceDefinitions ? (
            <div className="client-resources-form-card">
              <Text className="app-section-title" size="sm">{translate('Контех і AMG')}</Text>
              {values.SourceDefinitions.map((definition) => {
                const world = definition.ImportedForAmg ? 'AMG' : translate('Контех')

                return (
                  <Stack gap={8} key={definition.ImportedForAmg ? 'amg' : 'fenix'}>
                    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                      {definition.BasePricingId || sourceFieldsEditable ? (
                        <Select
                          clearable={sourceFieldsEditable}
                          data={toEntityOptions(basePricings, (basePricing) =>
                            displayTranslatedEntity(basePricing.Name, basePricing.PricingTranslations),
                          )}
                          disabled={!sourceFieldsEditable}
                          label={translate('Базова ціна {world}', { world })}
                          value={definition.BasePricingId || null}
                          onChange={(value) => setSourceField(definition.ImportedForAmg, 'BasePricingId', value || '')}
                        />
                      ) : null}
                      <TextInput
                        label={translate('Націнка {world}, %', { world })}
                        type="number"
                        value={definition.ExtraCharge}
                        onChange={(event) => setSourceField(definition.ImportedForAmg, 'ExtraCharge', event.currentTarget.value)}
                      />
                    </SimpleGrid>
                    <Checkbox
                      checked={definition.ForVat}
                      disabled={!sourceFieldsEditable}
                      label={translate('Для ПДВ {world}', { world })}
                      onChange={(event) => setSourceField(definition.ImportedForAmg, 'ForVat', event.currentTarget.checked)}
                    />
                  </Stack>
                )
              })}
            </div>
          ) : null}
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}

function CurrencyEditorModal({
  currency,
  error,
  isSaving,
  opened,
  title,
  onClose,
  onSave,
}: {
  currency?: ClientResourceCurrency
  error: string | null
  isSaving: boolean
  opened: boolean
  title: string
  onClose: () => void
  onSave: (values: CurrencyFormValues) => void
}) {
  const [values, setValues] = useValueState<CurrencyFormValues>(() => currencyToFormValues(currency))

  function setField<K extends keyof CurrencyFormValues>(key: K, value: CurrencyFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal" opened={opened} title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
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
          <TextInput
            autoFocus
            label={translate("Назва")}
            required
            value={values.Name}
            onChange={(event) => setField('Name', event.currentTarget.value)}
          />
          <TextInput
            label={translate("Код")}
            value={values.Code}
            onChange={(event) => setField('Code', event.currentTarget.value)}
          />
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}
