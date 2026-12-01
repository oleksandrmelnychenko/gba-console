import { useBusyState } from '../../../shared/hooks/useBusyState'
import { useValueState } from '../../../shared/hooks/useValueState'
import { TableChip } from '../../../shared/ui/TableChip'
import { ActionIcon, Alert, Box, Button, Checkbox, Group, NumberInput, Popover, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Plus, Save } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { translate } from '../../../shared/i18n/translate'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import type { DataTableColumn } from '../../../shared/ui/data-table/types'
import { TableRowAction } from '../../../shared/ui/table-row-action'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { usePermissions } from '../../auth/usePermissions'
import { createClientResourceOrganization, createClientResourceVatRate, createClientResourceTaxInspection, deleteClientResourceOrganization, deleteClientResourceTaxInspection, getClientResourceCurrencies, getClientResourceOrganizations, getClientResourceStorages, getClientResourceTaxInspections, getClientResourceVatRates, updateClientResourceOrganization, updateClientResourceTaxInspection } from '../api/clientResourcesApi'
import type { ClientResourceCurrency, ClientResourceOrganization, ClientResourceStorage, ClientResourceTaxInspection, ClientResourceVatRate } from '../types'
import { isBusinessOrganizationVisible } from '../clientResourcePolicies'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { ORGANIZATION_CREATE_PERMISSION, ORGANIZATION_DELETE_PERMISSION, ORGANIZATION_EDIT_PERMISSION, RESOURCE_MONO_STYLE, TAX_INSPECTION_CREATE_PERMISSION, TAX_INSPECTION_DELETE_PERMISSION, TAX_INSPECTION_EDIT_PERMISSION, TYPE_TAXATION_OPTIONS, UKRAINE_CULTURE, VAT_RATE_CREATE_PERMISSION, buildOrganizationPayload, buildTaxInspectionPayload, displayCurrency, displayTranslatedEntity, displayValue, formatVatRate, getAlternativeTranslation, getEntityKey, getTranslationNames, matchesSearch, organizationToFormValues, taxInspectionToFormValues, toEntityOptions, toOptionalEntityId, useClientResourcePagination, useResourceData, validateOrganizationForm, withCurrentEntityOption, type ClientResourceDeleteTarget, type ClientResourceSection, type OrganizationEditorState, type OrganizationFormValues, type TaxInspectionEditorState, type TaxInspectionFormValues } from './clientResourcesHelpers'
import { ResourceDataTable, TruncatedCell, DeleteResourceModal, ModalActions, ResourcePanel, PanelToolbar, Loadable } from './clientResourcesShared'

export function OrganizationsPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourceOrganization[]>(getClientResourceOrganizations, [])
  const currenciesState = useResourceData<ClientResourceCurrency[]>(getClientResourceCurrencies, [])
  const storagesState = useResourceData<ClientResourceStorage[]>(getClientResourceStorages, [])
  const taxInspectionsState = useResourceData<ClientResourceTaxInspection[]>(getClientResourceTaxInspections, [])
  const vatRatesState = useResourceData<ClientResourceVatRate[]>(getClientResourceVatRates, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<OrganizationEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filtered = useMemo(
    () =>
      state.data.filter((organization) =>
        isBusinessOrganizationVisible(organization) && matchesSearch(search, [
          organization.Name,
          organization.FullName,
          organization.Code,
          organization.USREOU,
          organization.TIN,
          organization.SROI,
          organization.PhoneNumber,
          organization.Address,
          ...getTranslationNames(organization.OrganizationTranslations),
        ]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)
  const supportError = currenciesState.error || storagesState.error || taxInspectionsState.error || vatRatesState.error
  const isLoadingSupport = currenciesState.isLoading
    || storagesState.isLoading
    || taxInspectionsState.isLoading
    || vatRatesState.isLoading

  function openCreateOrganization() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditOrganization(organization: ClientResourceOrganization) {
    setFormError(null)
    setEditor({ mode: 'edit', organization })
  }

  async function saveOrganization(
    values: OrganizationFormValues,
    extraVatRates: ClientResourceVatRate[] = [],
  ) {
    const validationError = validateOrganizationForm(values)

    if (validationError) {
      setFormError(validationError)
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const mergedVatRates = extraVatRates.length > 0
        ? [...vatRatesState.data, ...extraVatRates]
        : vatRatesState.data
      const payload = buildOrganizationPayload(editor?.organization, values, {
        currencies: currenciesState.data,
        storages: storagesState.data,
        taxInspections: taxInspectionsState.data,
        vatRates: mergedVatRates,
      })
      const savedOrganization = editor?.mode === 'edit'
        ? await updateClientResourceOrganization(payload)
        : await createClientResourceOrganization(payload)

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Організацію оновлено') : translate('Організацію створено'),
      })
      setEditor(null)

      if (extraVatRates.length > 0) {
        vatRatesState.reload()
      }
      if (savedOrganization) {
        state.reload()
      }
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти організацію'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteOrganization() {
    if (deleteTarget?.type !== 'organization') {
      return
    }

    const netId = deleteTarget.organization.NetUid

    if (!netId) {
      setFormError(translate('Організація не має NetUid'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceOrganization(netId)
      notifications.show({ color: 'green', message: translate('Організацію видалено') })
      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити організацію'))
    } finally {
      setSaving(false)
    }
  }
  const organizationHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={ORGANIZATION_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateOrganization}>
          Нова організація
        </Button>
      </PermissionGate>
    </Group>
  )

  const organizationHandlersRef = useRef({ openEditOrganization, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    organizationHandlersRef.current = { openEditOrganization, setDeleteTarget, setFormError }
  })
  const organizationColumns = useMemo<DataTableColumn<ClientResourceOrganization>[]>(
    () => [
      {
        id: 'name',
        header: 'Назва',
        accessor: (organization) => displayTranslatedEntity(organization.Name, organization.OrganizationTranslations),
        cell: (organization) => (
          <TableChip tone="product" value={displayTranslatedEntity(organization.Name, organization.OrganizationTranslations)} />
        ),
        maxWidth: 190,
        width: 190,
      },
      {
        id: 'fullName',
        header: 'Повна назва',
        accessor: (organization) => organization.FullName,
        cell: (organization) => <TruncatedCell value={organization.FullName} />,
        maxWidth: 230,
        width: 230,
      },
      {
        id: 'code',
        header: 'Код',
        accessor: (organization) => organization.Code,
        cell: (organization) => <TableChip value={organization.Code} />,
        maxWidth: 100,
        width: 100,
      },
      {
        id: 'usreou',
        header: 'ЄДРПОУ',
        accessor: (organization) => organization.USREOU,
        cell: (organization) => <TableChip value={organization.USREOU} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'tin',
        header: 'ІПН',
        accessor: (organization) => organization.TIN,
        cell: (organization) => <TableChip value={organization.TIN} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'currency',
        header: 'Валюта',
        accessor: (organization) => displayCurrency(organization.Currency),
        cell: (organization) => <TableChip tone="source" value={displayCurrency(organization.Currency)} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'taxInspection',
        header: 'Податкова',
        accessor: (organization) => organization.TaxInspection?.InspectionName,
        cell: (organization) => <TruncatedCell value={organization.TaxInspection?.InspectionName} />,
        maxWidth: 170,
        width: 170,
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
        cell: (organization) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={ORGANIZATION_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати організацію")}
                onClick={() => organizationHandlersRef.current.openEditOrganization(organization)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={ORGANIZATION_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!organization.NetUid}
                label={translate("Видалити організацію")}
                onClick={() => {
                  organizationHandlersRef.current.setFormError(null)
                  organizationHandlersRef.current.setDeleteTarget({ type: 'organization', organization })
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
    <ResourcePanel action={organizationHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading || isLoadingSupport}
        onRefresh={() => {
          state.reload()
          currenciesState.reload()
          storagesState.reload()
          taxInspectionsState.reload()
          vatRatesState.reload()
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
      <Loadable renderWhenEmpty state={state} emptyTitle="Організацій не знайдено">
        <ResourceDataTable
          columns={organizationColumns}
          data={pagination.data}
          emptyText={translate("За цим пошуком немає організацій")}
          layoutVersion="client-resources-organizations-table-2"
          minWidth={1102}
          tableId="organizations"
        />
      </Loadable>
      <OrganizationEditorModal
        key={editor ? `organization-${editor.mode}-${getEntityKey(editor.organization)}` : 'organization-closed'}
        currencies={currenciesState.data}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        organization={editor?.organization}
        storages={storagesState.data}
        taxInspections={taxInspectionsState.data}
        title={editor?.mode === 'edit' ? translate('Редагувати організацію') : translate('Нова організація')}
        vatRates={vatRatesState.data}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveOrganization}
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
        onConfirm={confirmDeleteOrganization}
      />
    </ResourcePanel>
  )
}

function OrganizationEditorModal({
  currencies,
  error,
  isSaving,
  opened,
  organization,
  storages,
  taxInspections,
  title,
  vatRates,
  onClose,
  onSave,
}: {
  currencies: ClientResourceCurrency[]
  error: string | null
  isSaving: boolean
  opened: boolean
  organization?: ClientResourceOrganization
  storages: ClientResourceStorage[]
  taxInspections: ClientResourceTaxInspection[]
  title: string
  vatRates: ClientResourceVatRate[]
  onClose: () => void
  onSave: (values: OrganizationFormValues, extraVatRates: ClientResourceVatRate[]) => void
}) {
  const { can } = usePermissions()
  const [values, setValues] = useValueState<OrganizationFormValues>(() =>
    organizationToFormValues(organization),
  )
  const alternativeTranslation = getAlternativeTranslation(organization)

  function setField<K extends keyof OrganizationFormValues>(key: K, value: OrganizationFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  // Inline VAT-rate creation (legacy parity: the organization VAT-rate dropdown could add a new rate value).
  const [extraVatRates, setExtraVatRates] = useValueState<ClientResourceVatRate[]>([])
  const [newVatRateValue, setNewVatRateValue] = useValueState<number | ''>('')
  const [isVatPopoverOpen, setVatPopoverOpen] = useValueState(false)
  const [isCreatingVatRate, setCreatingVatRate, tryStartCreatingVatRate] = useBusyState()
  const availableVatRates = useMemo(
    () => withCurrentEntityOption([...vatRates, ...extraVatRates], organization?.VatRate),
    [vatRates, extraVatRates, organization?.VatRate],
  )
  const availableCurrencies = useMemo(
    () => withCurrentEntityOption(currencies, organization?.Currency),
    [currencies, organization?.Currency],
  )
  const availableStorages = useMemo(
    () => withCurrentEntityOption(storages, organization?.Storage),
    [storages, organization?.Storage],
  )
  const availableTaxInspections = useMemo(
    () => withCurrentEntityOption(taxInspections, organization?.TaxInspection),
    [taxInspections, organization?.TaxInspection],
  )

  async function handleCreateVatRate() {
    if (!can(VAT_RATE_CREATE_PERMISSION)) {
      notifications.show({
        color: 'red',
        message: translate('Недостатньо прав для додавання ставки ПДВ'),
      })
      return
    }

    if (typeof newVatRateValue !== 'number' || Number.isNaN(newVatRateValue)) {
      return
    }

    if (!tryStartCreatingVatRate()) {
      return
    }

    try {
      const created = await createClientResourceVatRate(newVatRateValue)

      if (created && typeof created.Id === 'number') {
        setExtraVatRates((current) =>
          current.some((item) => item.Id === created.Id) ? current : [...current, created],
        )
        setField('VatRateId', String(created.Id))
        setNewVatRateValue('')
        setVatPopoverOpen(false)
      }
    } catch (createError) {
      notifications.show({
        color: 'red',
        message: createError instanceof Error ? createError.message : translate('Не вдалося створити ставку ПДВ'),
      })
    } finally {
      setCreatingVatRate(false)
    }
  }

  return (
    <AppModal centered className="client-resources-modal" opened={opened} size="xl" title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSave(values, extraVatRates)
        }}
      >
        <Stack className="app-compact-form" gap="md">
          {error ? (
            <Alert color="red" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {error}
            </Alert>
          ) : null}
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <TextInput
              autoFocus
              label={translate("Назва")}
              required
              value={values.Name}
              onChange={(event) => setField('Name', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Повна назва")}
              value={values.FullName}
              onChange={(event) => setField('FullName', event.currentTarget.value)}
            />
            {alternativeTranslation ? (
              <TextInput
                label={translate("Додаткова назва")}
                value={values.TranslationName}
                onChange={(event) => setField('TranslationName', event.currentTarget.value)}
              />
            ) : null}
            <Select
              allowDeselect={false}
              data={[{ value: UKRAINE_CULTURE, label: translate('Україна') }]}
              disabled
              label={translate("Країна")}
              value={UKRAINE_CULTURE}
            />
            <Select
              clearable
              data={toEntityOptions(availableCurrencies, (currency) => currency.Code ? `${currency.Code} · ${displayValue(currency.Name)}` : displayValue(currency.Name))}
              label={translate("Валюта")}
              placeholder={translate("Оберіть валюту")}
              value={values.CurrencyId}
              onChange={(value) => setField('CurrencyId', value || '')}
            />
            <Select
              clearable
              data={toEntityOptions(availableStorages, (storage) => displayValue(storage.Name))}
              label={translate("Основний склад продажу")}
              placeholder={translate("Оберіть основний склад продажу")}
              value={values.StorageId}
              onChange={(value) => setField('StorageId', value || '')}
            />
            <Select
              clearable
              data={toEntityOptions(availableTaxInspections, (inspection) => displayValue(inspection.InspectionName))}
              label={translate("Податкова")}
              placeholder={translate("Оберіть податкову")}
              value={values.TaxInspectionId}
              onChange={(value) => setField('TaxInspectionId', value || '')}
            />
            <Select
              allowDeselect={false}
              data={TYPE_TAXATION_OPTIONS.map((option) => ({
                ...option,
                label: translate(option.label),
              }))}
              label={translate("Система оподаткування")}
              value={values.TypeTaxation}
              onChange={(value) => setField('TypeTaxation', value || '0')}
            />
            <Group align="end" gap="xs" wrap="nowrap">
              <Select
                clearable
                searchable
                style={{ flex: 1 }}
                data={toEntityOptions(availableVatRates, (vatRate) => formatVatRate(vatRate))}
                label={translate("Ставка ПДВ")}
                placeholder={translate("Без ставки")}
                value={values.VatRateId}
                onChange={(value) => setField('VatRateId', value || '')}
              />
              <PermissionGate permissionKey={VAT_RATE_CREATE_PERMISSION}>
                <Popover opened={isVatPopoverOpen} position="bottom-end" shadow="md" withArrow onChange={setVatPopoverOpen}>
                  <Popover.Target>
                    <ActionIcon aria-label={translate('Додати ставку ПДВ')} size={36} variant="light" onClick={() => setVatPopoverOpen((open) => !open)}>
                      <Plus size={16} />
                    </ActionIcon>
                  </Popover.Target>
                  <Popover.Dropdown>
                    <Group align="end" gap="xs" wrap="nowrap">
                      <NumberInput
                        label={translate('Нова ставка ПДВ, %')}
                        max={100}
                        min={0}
                        value={newVatRateValue}
                        w={150}
                        onChange={(value) => setNewVatRateValue(typeof value === 'number' ? value : '')}
                      />
                      <Button
                        color={CREATE_ACTION_COLOR}
                        disabled={typeof newVatRateValue !== 'number'}
                        loading={isCreatingVatRate}
                        size="sm"
                        onClick={() => void handleCreateVatRate()}
                      >
                        {translate('Додати')}
                      </Button>
                    </Group>
                  </Popover.Dropdown>
                </Popover>
              </PermissionGate>
            </Group>
            {organization?.Id && organization.PaymentRegisters?.length ? (
              <Select
                allowDeselect={false}
                data={toEntityOptions(organization.PaymentRegisters, (register) => displayValue(register.Name))}
                label={translate("Основний банківський рахунок")}
                placeholder={translate("Оберіть рахунок")}
                value={values.MainPaymentRegisterId}
                onChange={(value) =>
                  setField(
                    'MainPaymentRegisterId',
                    value || toOptionalEntityId(organization?.PaymentRegisters?.[0]?.Id),
                  )}
              />
            ) : null}
            <TextInput
              label={translate("Код")}
              value={values.Code}
              onChange={(event) => setField('Code', event.currentTarget.value)}
            />
            <TextInput
              label={translate("ІПН")}
              value={values.TIN}
              onChange={(event) => setField('TIN', event.currentTarget.value)}
            />
            <TextInput
              label={translate("ЄДРПОУ")}
              value={values.USREOU}
              onChange={(event) => setField('USREOU', event.currentTarget.value)}
            />
            <TextInput
              label={translate("КВЕД")}
              value={values.SROI}
              onChange={(event) => setField('SROI', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Реєстраційний номер")}
              value={values.RegistrationNumber}
              onChange={(event) => setField('RegistrationNumber', event.currentTarget.value)}
            />
            <AppDateInput
              label={translate("Дата реєстрації")}
              type="date"
              value={values.RegistrationDate}
              onChange={(event) => setField('RegistrationDate', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Номер ПФУ")}
              value={values.PFURegistrationNumber}
              onChange={(event) => setField('PFURegistrationNumber', event.currentTarget.value)}
            />
            <AppDateInput
              label={translate("Дата ПФУ")}
              type="date"
              value={values.PFURegistrationDate}
              onChange={(event) => setField('PFURegistrationDate', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Телефон")}
              value={values.PhoneNumber}
              onChange={(event) => setField('PhoneNumber', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Директор")}
              value={values.Manager}
              onChange={(event) => setField('Manager', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Адреса")}
              value={values.Address}
              onChange={(event) => setField('Address', event.currentTarget.value)}
            />
          </SimpleGrid>
          <Group gap="xl">
            <Checkbox
              checked={values.IsIndividual}
              label={translate("Фізична особа")}
              onChange={(event) => setField('IsIndividual', event.currentTarget.checked)}
            />
            <Checkbox
              checked={values.IsVatAgreements}
              label={translate("ПДВ договори")}
              onChange={(event) => setField('IsVatAgreements', event.currentTarget.checked)}
            />
          </Group>
          <Box component="fieldset" m={0} p={0} style={{ border: 0, minWidth: 0 }}>
            <Text component="legend" c="gray.9" fw={500} mb={4} size="xs">{translate('Світ цін')}</Text>
            <SegmentedControl
              data={[
                { label: translate('Контех'), value: 'fenix' },
                { label: 'AMG', value: 'amg' },
              ]}
              value={values.PriceSourceIsAmg ? 'amg' : 'fenix'}
              onChange={(value) => setField('PriceSourceIsAmg', value === 'amg')}
            />
          </Box>
          {organization && values.PriceSourceIsAmg !== (organization.PriceSourceIsAmg === true) ? (
            <Alert color="orange" icon={<CircleAlert size={18} strokeWidth={1.8} />} variant="light">
              {translate('Світ цін визначає ціни й націнки для всіх договорів організації. Змінити його можна лише поки в організації немає документів.')}
            </Alert>
          ) : null}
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

export function TaxInspectionsPanel({ section }: { section: ClientResourceSection }) {
  const state = useResourceData<ClientResourceTaxInspection[]>(getClientResourceTaxInspections, [])
  const [search, setSearch] = useValueState('')
  const [editor, setEditor] = useValueState<TaxInspectionEditorState | null>(null)
  const [deleteTarget, setDeleteTarget] = useValueState<ClientResourceDeleteTarget | null>(null)
  const [formError, setFormError] = useValueState<string | null>(null)
  const [isSaving, setSaving, tryStartSaving] = useBusyState()
  const filtered = useMemo(
    () =>
      state.data.filter((inspection) =>
        matchesSearch(search, [
          inspection.InspectionName,
          inspection.InspectionNumber,
          inspection.InspectionRegionCode,
          inspection.InspectionRegionName,
          inspection.InspectionType,
          inspection.InspectionUSREOU,
          inspection.InspectionAddress,
        ]),
    ),
    [search, state.data],
  )
  const pagination = useClientResourcePagination(filtered)

  function openCreateTaxInspection() {
    setFormError(null)
    setEditor({ mode: 'create' })
  }

  function openEditTaxInspection(taxInspection: ClientResourceTaxInspection) {
    setFormError(null)
    setEditor({ mode: 'edit', taxInspection })
  }

  async function saveTaxInspection(values: TaxInspectionFormValues) {
    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      const payload = buildTaxInspectionPayload(editor?.taxInspection, values)

      if (editor?.mode === 'edit') {
        await updateClientResourceTaxInspection(payload)
      } else {
        await createClientResourceTaxInspection(payload)
      }

      notifications.show({
        color: 'green',
        message: editor?.mode === 'edit' ? translate('Податкову інспекцію оновлено') : translate('Податкову інспекцію створено'),
      })
      setEditor(null)
      state.reload()
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : translate('Не вдалося зберегти налогову інспекцію'))
    } finally {
      setSaving(false)
    }
  }

  async function confirmDeleteTaxInspection() {
    if (deleteTarget?.type !== 'taxInspection') {
      return
    }

    const netId = deleteTarget.taxInspection.NetUid

    if (!netId) {
      setFormError(translate('Податкова інспекція не має ідентифікатора'))
      return
    }

    if (!tryStartSaving()) {
      return
    }
    setFormError(null)

    try {
      await deleteClientResourceTaxInspection(netId)
      notifications.show({ color: 'green', message: translate('Податкову інспекцію видалено') })
      setDeleteTarget(null)
      state.reload()
    } catch (deleteError) {
      setFormError(deleteError instanceof Error ? deleteError.message : translate('Не вдалося видалити налогову інспекцію'))
    } finally {
      setSaving(false)
    }
  }
  const taxInspectionHeaderAction = (
    <Group gap="xs" wrap="nowrap">
      <PermissionGate permissionKey={TAX_INSPECTION_CREATE_PERMISSION}>
        <Button color={CREATE_ACTION_COLOR} leftSection={<Plus size={16} />} size="xs" onClick={openCreateTaxInspection}>
          Нова інспекція
        </Button>
      </PermissionGate>
    </Group>
  )

  const taxInspectionHandlersRef = useRef({ openEditTaxInspection, setDeleteTarget, setFormError })
  useLayoutEffect(() => {
    taxInspectionHandlersRef.current = { openEditTaxInspection, setDeleteTarget, setFormError }
  })
  const taxInspectionColumns = useMemo<DataTableColumn<ClientResourceTaxInspection>[]>(
    () => [
      {
        id: 'name',
        header: 'Назва',
        accessor: (inspection) => inspection.InspectionName,
        cell: (inspection) => <TruncatedCell value={inspection.InspectionName} />,
        maxWidth: 210,
        width: 210,
      },
      {
        id: 'number',
        header: 'Код ДПІ',
        accessor: (inspection) => inspection.InspectionNumber,
        cell: (inspection) => <TableChip value={inspection.InspectionNumber} />,
        maxWidth: 110,
        width: 110,
      },
      {
        id: 'regionCode',
        header: 'Код району',
        accessor: (inspection) => inspection.InspectionRegionCode,
        cell: (inspection) => <TableChip tone="document" value={inspection.InspectionRegionCode} />,
        maxWidth: 130,
        width: 130,
      },
      {
        id: 'region',
        header: 'Район',
        accessor: (inspection) => inspection.InspectionRegionName,
        cell: (inspection) => <TruncatedCell value={inspection.InspectionRegionName} />,
        maxWidth: 180,
        width: 180,
      },
      {
        id: 'type',
        header: 'Тип',
        accessor: (inspection) => inspection.InspectionType,
        cell: (inspection) => <TableChip tone="document" value={inspection.InspectionType} />,
        maxWidth: 120,
        width: 120,
      },
      {
        id: 'usreou',
        header: 'ЄДРПОУ',
        accessor: (inspection) => inspection.InspectionUSREOU,
        cell: (inspection) => <TableChip value={inspection.InspectionUSREOU} />,
        maxWidth: 130,
        width: 130,
      },
      {
        id: 'address',
        header: 'Адреса',
        accessor: (inspection) => inspection.InspectionAddress,
        cell: (inspection) => <TruncatedCell value={inspection.InspectionAddress} />,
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
        cell: (inspection) => (
          <Group gap={4} justify="flex-end" wrap="nowrap">
            <PermissionGate permissionKey={TAX_INSPECTION_EDIT_PERMISSION}>
              <TableRowAction
                action="edit"
                label={translate("Редагувати податкову інспекцію")}
                onClick={() => taxInspectionHandlersRef.current.openEditTaxInspection(inspection)}
              />
            </PermissionGate>
            <PermissionGate permissionKey={TAX_INSPECTION_DELETE_PERMISSION}>
              <TableRowAction
                action="delete"
                disabled={!inspection.NetUid}
                label={translate("Видалити налогову інспекцію")}
                onClick={() => {
                  taxInspectionHandlersRef.current.setFormError(null)
                  taxInspectionHandlersRef.current.setDeleteTarget({ type: 'taxInspection', taxInspection: inspection })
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
    <ResourcePanel action={taxInspectionHeaderAction} section={section}>
      <PanelToolbar
        isLoading={state.isLoading}
        onRefresh={state.reload}
        onSearchChange={setSearch}
        pagination={pagination}
        searchValue={search}
      />
      <Loadable renderWhenEmpty state={state} emptyTitle="Налогових інспекцій не знайдено">
        <ResourceDataTable
          columns={taxInspectionColumns}
          data={pagination.data}
          emptyText={translate("За цим пошуком немає інспекцій")}
          layoutVersion="client-resources-tax-inspections-table-2"
          minWidth={1052}
          tableId="tax-inspections"
        />
      </Loadable>
      <TaxInspectionEditorModal
        key={editor ? `tax-inspection-${editor.mode}-${getEntityKey(editor.taxInspection)}` : 'tax-inspection-closed'}
        error={formError}
        isSaving={isSaving}
        opened={Boolean(editor)}
        taxInspection={editor?.taxInspection}
        title={editor?.mode === 'edit' ? translate('Редагувати податкову інспекцію') : translate('Нова інспекція')}
        onClose={() => {
          if (!isSaving) {
            setEditor(null)
            setFormError(null)
          }
        }}
        onSave={saveTaxInspection}
      />
      <DeleteResourceModal
        error={formError}
        isSaving={isSaving}
        opened={deleteTarget?.type === 'taxInspection'}
        target={deleteTarget}
        onClose={() => {
          if (!isSaving) {
            setDeleteTarget(null)
            setFormError(null)
          }
        }}
        onConfirm={confirmDeleteTaxInspection}
      />
    </ResourcePanel>
  )
}

function TaxInspectionEditorModal({
  error,
  isSaving,
  opened,
  taxInspection,
  title,
  onClose,
  onSave,
}: {
  error: string | null
  isSaving: boolean
  opened: boolean
  taxInspection?: ClientResourceTaxInspection
  title: string
  onClose: () => void
  onSave: (values: TaxInspectionFormValues) => void
}) {
  const [values, setValues] = useValueState<TaxInspectionFormValues>(() => taxInspectionToFormValues(taxInspection))

  function setField<K extends keyof TaxInspectionFormValues>(key: K, value: TaxInspectionFormValues[K]) {
    setValues((currentValues) => ({
      ...currentValues,
      [key]: value,
    }))
  }

  return (
    <AppModal centered className="client-resources-modal" opened={opened} size="lg" title={<span style={RESOURCE_MONO_STYLE}>{title}</span>} onClose={onClose}>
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
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <TextInput
              autoFocus
              label={translate("Назва")}
              value={values.InspectionName}
              onChange={(event) => setField('InspectionName', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Код ДПІ")}
              value={values.InspectionNumber}
              onChange={(event) => setField('InspectionNumber', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Тип")}
              value={values.InspectionType}
              onChange={(event) => setField('InspectionType', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Район")}
              value={values.InspectionRegionName}
              onChange={(event) => setField('InspectionRegionName', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Код району")}
              value={values.InspectionRegionCode}
              onChange={(event) => setField('InspectionRegionCode', event.currentTarget.value)}
            />
            <TextInput
              label={translate("ЄДРПОУ")}
              value={values.InspectionUSREOU}
              onChange={(event) => setField('InspectionUSREOU', event.currentTarget.value)}
            />
            <TextInput
              label={translate("Адреса")}
              value={values.InspectionAddress}
              onChange={(event) => setField('InspectionAddress', event.currentTarget.value)}
            />
          </SimpleGrid>
          <ModalActions isSaving={isSaving} onClose={onClose} />
        </Stack>
      </form>
    </AppModal>
  )
}
