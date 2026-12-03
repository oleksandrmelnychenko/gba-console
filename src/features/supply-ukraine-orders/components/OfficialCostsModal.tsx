import { Alert, Button, Card, FileInput, NumberInput, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { notifications } from '@mantine/notifications'
import { CircleAlert, Receipt } from 'lucide-react'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useSingleFlight } from '../../../shared/hooks/useSingleFlight'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { useAuth } from '../../auth/useAuth'
import {
  createSupplyOrderUkraineDeliveryExpense,
  getSupplyOrderServiceConsumableProducts,
  searchSupplyOrderServiceOrganizations,
  updateSupplyOrderUkraineDeliveryExpense,
} from '../api/supplyUkraineOrdersApi'
import type { ProductDeliveryExpense, SupplyUkraineOrderRow } from '../types'
import {
  addSelectedOrganization,
  addSelectedProduct,
  createInitialOfficialCostsState,
  getEntityKey,
  getServiceAgreementLabel,
  normalizeDateTimeInput,
  officialCostsReducer,
  PERMISSION_TO_UKRAINE_OFFICIAL_COSTS,
  SUPPLY_ORGANIZATION_SEARCH_DEBOUNCE_MS,
  toNonNegativeNumber,
  toSelectOptions,
  type OfficialCostsForm,
} from '../utils/supplyUkraineOrdersHelpers'

export function OfficialCostsModal({
  row,
  onClose,
  onSaved,
}: {
  row: SupplyUkraineOrderRow
  onClose: () => void
  onSaved: () => void
}) {
  const runActionOnce = useSingleFlight()
  const { t } = useI18n()
  const { hasPermission } = useAuth()
  const expense = row.order?.DeliveryExpenses?.[0] || null
  const [state, dispatch] = useReducer(officialCostsReducer, expense, createInitialOfficialCostsState)
  const { error, form, isLoading, isSaving, organizations, products } = state
  const [organizationSearch, setOrganizationSearch] = useState('')
  const [debouncedOrganizationSearch] = useDebouncedValue(
    organizationSearch,
    SUPPLY_ORGANIZATION_SEARCH_DEBOUNCE_MS,
  )
  const organizationsRef = useRef(organizations)

  useEffect(() => {
    organizationsRef.current = organizations
  }, [organizations])

  useEffect(() => {
    let cancelled = false

    async function loadDictionaries() {
      dispatch({ type: 'loadStart' })
      setOrganizationSearch('')

      try {
        const nextProducts = await getSupplyOrderServiceConsumableProducts('')

        if (!cancelled) {
          dispatch({
            organizations: addSelectedOrganization([], expense?.SupplyOrganization || null),
            products: addSelectedProduct(nextProducts, expense?.ConsumableProduct || null),
            type: 'loadSuccess',
          })
        }
      } catch (loadError) {
        if (!cancelled) {
          dispatch({
            error: loadError instanceof Error ? loadError.message : t('Не вдалося завантажити довідники'),
            type: 'loadFailure',
          })
        }
      }
    }

    void loadDictionaries()

    return () => {
      cancelled = true
    }
  }, [expense, t])

  useEffect(() => {
    const value = debouncedOrganizationSearch.trim()

    if (!value) {
      return
    }

    let cancelled = false

    async function loadOrganizations() {
      const selectedOrganization =
        organizationsRef.current.find((organization) => getEntityKey(organization) === form.serviceOrganizationKey) ||
        (getEntityKey(expense?.SupplyOrganization) === form.serviceOrganizationKey ? expense?.SupplyOrganization || null : null)

      try {
        const nextOrganizations = await searchSupplyOrderServiceOrganizations(value)

        if (!cancelled) {
          dispatch({
            organizations: addSelectedOrganization(nextOrganizations, selectedOrganization),
            type: 'setOrganizations',
          })
        }
      } catch (searchError) {
        if (!cancelled) {
          dispatch({
            error: searchError instanceof Error ? searchError.message : t('Не вдалося завантажити постачальників послуг'),
            type: 'setError',
          })
        }
      }
    }

    void loadOrganizations()

    return () => {
      cancelled = true
    }
  }, [debouncedOrganizationSearch, expense?.SupplyOrganization, form.serviceOrganizationKey, t])

  const selectedOrganization = useMemo(
    () => organizations.find((organization) => getEntityKey(organization) === form.serviceOrganizationKey) || null,
    [form.serviceOrganizationKey, organizations],
  )
  const selectedAgreement = useMemo(
    () => (selectedOrganization?.SupplyOrganizationAgreements || []).find((agreement) => getEntityKey(agreement) === form.serviceAgreementKey) || null,
    [form.serviceAgreementKey, selectedOrganization],
  )
  const selectedProduct = useMemo(
    () => products.find((product) => getEntityKey(product) === form.consumableProductKey) || null,
    [form.consumableProductKey, products],
  )
  const organizationOptions = useMemo(
    () => toSelectOptions(organizations, (organization) => organization.Name || String(organization.Id || '')),
    [organizations],
  )
  const agreementOptions = useMemo(
    () => toSelectOptions(selectedOrganization?.SupplyOrganizationAgreements || [], getServiceAgreementLabel),
    [selectedOrganization],
  )
  const productOptions = useMemo(
    () => toSelectOptions(products, (product) => product.Name || String(product.Id || '')),
    [products],
  )

  function updateForm(patch: Partial<OfficialCostsForm>) {
    dispatch({ patch, type: 'patchForm' })
  }

  function changeOrganization(value: string | null) {
    const organization = organizations.find((item) => getEntityKey(item) === value) || null
    const agreement = organization?.SupplyOrganizationAgreements?.[0] || null

    updateForm({
      serviceAgreementKey: getEntityKey(agreement),
      serviceOrganizationKey: value || '',
    })
  }

  async function saveOfficialCosts() {
    return runActionOnce('saveOfficialCosts', async () => {
      if (!hasPermission(PERMISSION_TO_UKRAINE_OFFICIAL_COSTS)) {
        dispatch({ error: t('Недостатньо прав для збереження офіційних витрат доставки'), type: 'setError' })
        return
      }

      if (!row.order?.Id) {
        dispatch({ error: t('Поставка не завантажена'), type: 'setError' })
        return
      }

      if (!selectedOrganization || !selectedAgreement || !form.invoiceNumber.trim()) {
        dispatch({ error: t('Заповніть організацію, договір і номер інвойса'), type: 'setError' })
        return
      }

      dispatch({ isSaving: true, type: 'setSaving' })
      dispatch({ error: null, type: 'setError' })

      const payload: ProductDeliveryExpense = {
        ...expense,
        AccountingGrossAmount: Number(form.accountingGrossAmount || 0),
        AccountingVatPercent: Number(form.accountingVatPercent || 0),
        ConsumableProduct: selectedProduct,
        ConsumableProductId: selectedProduct?.Id ?? null,
        FromDate: normalizeDateTimeInput(form.fromDate),
        GrossAmount: Number(form.grossAmount || 0),
        InvoiceNumber: form.invoiceNumber.trim(),
        SupplyOrderUkraineId: row.order.Id,
        SupplyOrganization: selectedOrganization,
        SupplyOrganizationAgreement: selectedAgreement,
        SupplyOrganizationAgreementId: selectedAgreement.Id,
        SupplyOrganizationId: selectedOrganization.Id,
        VatPercent: Number(form.vatPercent || 0),
      }

      try {
        if (expense?.Id) {
          await updateSupplyOrderUkraineDeliveryExpense(payload)
        } else {
          await createSupplyOrderUkraineDeliveryExpense(payload, form.actDocuments)
        }

        notifications.show({ color: 'green', message: t('Офіційні витрати доставки збережено') })
        onSaved()
      } catch (saveError) {
        dispatch({
          error: saveError instanceof Error ? saveError.message : t('Не вдалося зберегти офіційні витрати доставки'),
          type: 'setError',
        })
      } finally {
        dispatch({ isSaving: false, type: 'setSaving' })
      }
    })
  }

  return (
    <AppModal
      centered
      opened={Boolean(row)}
      size={1120}
      title={<span className="supply-orders-official-costs-title">{t('Офіційні витрати доставки')}</span>}
      onClose={onClose}
    >
      <Stack className="app-compact-form supply-orders-official-costs" gap="md">
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        <Card className="app-section-card supply-orders-official-costs-card" withBorder radius="md" padding="md">
          <Stack gap="md">
            <Text className="app-section-title" fw={600} size="sm">
              {t('Дані витрат')}
            </Text>

            <SimpleGrid className="supply-orders-official-costs-grid" cols={{ base: 1, md: 2 }} spacing="md">
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={organizationOptions}
                disabled={isLoading || isSaving}
                label={t('Постачальник послуг')}
                nothingFoundMessage={t('Нічого не знайдено')}
                searchable
                searchValue={organizationSearch}
                value={form.serviceOrganizationKey || null}
                onChange={(value) => {
                  changeOrganization(value)
                  setOrganizationSearch('')
                }}
                onSearchChange={setOrganizationSearch}
              />
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={agreementOptions}
                disabled={isLoading || isSaving || !selectedOrganization}
                label={t('Договір')}
                searchable
                value={form.serviceAgreementKey || null}
                onChange={(value) => updateForm({ serviceAgreementKey: value || '' })}
              />
              <Select
                className="supply-orders-official-costs-field is-mono"
                data={productOptions}
                disabled={isLoading || isSaving}
                label={t('Тип')}
                searchable
                value={form.consumableProductKey || null}
                onChange={(value) => updateForm({ consumableProductKey: value || '' })}
              />
              <TextInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Номер інвойса')}
                value={form.invoiceNumber}
                onChange={(event) => updateForm({ invoiceNumber: event.currentTarget.value })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Вартість брутто')}
                min={0}
                value={form.grossAmount}
                onChange={(value) => updateForm({ grossAmount: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('ПДВ %')}
                min={0}
                value={form.vatPercent}
                onChange={(value) => updateForm({ vatPercent: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Бух. вартість брутто')}
                min={0}
                value={form.accountingGrossAmount}
                onChange={(value) => updateForm({ accountingGrossAmount: toNonNegativeNumber(value) })}
              />
              <NumberInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Бух. ПДВ %')}
                min={0}
                value={form.accountingVatPercent}
                onChange={(value) => updateForm({ accountingVatPercent: toNonNegativeNumber(value) })}
              />
              <AppDateInput
                className="supply-orders-official-costs-field is-mono"
                disabled={isSaving}
                label={t('Дата')}
                type="datetime-local"
                value={form.fromDate}
                onChange={(event) => updateForm({ fromDate: event.currentTarget.value })}
              />
              <FileInput
                clearable
                multiple
                className="supply-orders-official-costs-field"
                disabled={isSaving || Boolean(expense?.Id)}
                label={t('Акти надання послуг')}
                value={form.actDocuments}
                onChange={(files) => updateForm({ actDocuments: files })}
              />
            </SimpleGrid>
          </Stack>
        </Card>

        <AppModalFooter>
          <Button disabled={isSaving} variant="default" onClick={onClose}>
            {t('Скасувати')}
          </Button>
          <Button
            color={CREATE_ACTION_COLOR}
            leftSection={<Receipt size={16} />}
            loading={isSaving}
            onClick={saveOfficialCosts}
          >
            {t('Зберегти')}
          </Button>
        </AppModalFooter>
      </Stack>
    </AppModal>
  )
}
