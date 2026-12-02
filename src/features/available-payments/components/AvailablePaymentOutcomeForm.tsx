import {
  Button,
  Checkbox,
  Group,
  Loader,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core'
import { Plus } from 'lucide-react'
import type { FormEvent } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { TableChip } from '../../../shared/ui/TableChip'
import type {
  AvailablePaymentMovement,
  AvailablePaymentRegister,
  AvailablePaymentTaskModel,
  AvailablePaymentsOrganization,
} from '../types'
import {
  calculateVatAmount,
  displayValue,
  formatAmount,
  getAvailableOrganizations,
  getEntityValue,
  getPaymentMovementLabel,
  type OutcomeFormState,
  selectDefaultRegister,
  toNumber,
} from './availablePaymentDetailHelpers'
import { InfoCell } from './AvailablePaymentTaskTabs'

export function AvailablePaymentOutcomeForm({
  canCreateMovement,
  filteredRegisters,
  form,
  isLoadingDictionaries,
  isSaving,
  movements,
  outcomeModels,
  registers,
  selectedMovement,
  selectedOrganization,
  selectedRegister,
  onCreateMovement,
  onMovementSearchChange,
  onSubmit,
  updateForm,
}: {
  canCreateMovement: boolean
  filteredRegisters: AvailablePaymentRegister[]
  form: OutcomeFormState
  isLoadingDictionaries: boolean
  isSaving: boolean
  movements: AvailablePaymentMovement[]
  outcomeModels: AvailablePaymentTaskModel[]
  registers: AvailablePaymentRegister[]
  selectedMovement: AvailablePaymentMovement | null
  selectedOrganization: AvailablePaymentsOrganization | null
  selectedRegister: AvailablePaymentRegister | null
  onCreateMovement: () => void
  onMovementSearchChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  updateForm: (patch: Partial<OutcomeFormState>) => void
}) {
  const { t } = useI18n()
  const organizationOptions = getAvailableOrganizations(outcomeModels, registers).map((organization) => ({
    label: organization.Name || organization.FullName || getEntityValue(organization),
    value: getEntityValue(organization),
  }))
  const recipientName =
    outcomeModels[0]?.payForClient?.Name
    || outcomeModels[0]?.payForClient?.FullName
    || selectedOrganization?.Name
    || outcomeModels[0]?.organization?.Name
    || ''
  const baseOutcomeAmount = outcomeModels.reduce((sum, model) => sum + (model.paymentAmount ?? model.grossPrice ?? 0), 0)
  const taskCurrencyCode = outcomeModels[0]?.currencyCode || ''
  const selectedCurrencyRegister =
    (selectedRegister?.PaymentCurrencyRegisters || []).find((currencyRegister) => getEntityValue(currencyRegister) === form.selectedCurrencyValue) || null

  return (
    <form id="available-payment-outcome-form" onSubmit={onSubmit}>
      <Stack className="app-section-card available-payment-outcome-form" gap={8} p={12}>
        <Group justify="space-between">
          <Text className="app-section-title" fw={600}>
            {t('Новий видатковий ордер')}
          </Text>
          <TableChip tone="neutral" value={String(outcomeModels.length)} />
        </Group>

        {isLoadingDictionaries ? (
          <Group justify="center" py="md">
            <Loader size="sm" />
          </Group>
        ) : (
          <>
            <div className="available-payment-outcome-row">
              <InfoCell label={t('Отримувач')} value={displayValue(recipientName)} />
              <InfoCell
                label={t('Сума до оплати')}
                mono
                value={<Group gap={8}><span>{formatAmount(baseOutcomeAmount)}</span><TableChip tone="source" value={taskCurrencyCode} /></Group>}
              />
            </div>

            <div className="available-payment-outcome-row">
              <TextInput
                disabled={isSaving}
                label={t('Номер')}
                value={form.customNumber}
                onChange={(event) => updateForm({ customNumber: event.currentTarget.value })}
              />
              <AppDateInput
                disabled={isSaving}
                label={t('Від якої дати')}
                type="date" className="available-payment-outcome-date"
                value={form.date}
                onChange={(event) => updateForm({ date: event.currentTarget.value })}
              />
              <TextInput
                disabled={isSaving}
                label={t('Час')}
                type="time" className="available-payment-outcome-time"
                value={form.time}
                onChange={(event) => updateForm({ time: event.currentTarget.value })}
              />
            </div>

            <div className="available-payment-outcome-row">
              <Select
                data={organizationOptions}
                disabled={isSaving}
                label={t('Організація')}
                searchable
                value={form.organizationValue || null}
                onChange={(value) => {
                  const organization =
                    getAvailableOrganizations(outcomeModels, registers).find(
                      (item) => getEntityValue(item) === value,
                    ) || null
                  const nextRegister = selectDefaultRegister(registers, organization)
                  const nextCurrency = nextRegister?.PaymentCurrencyRegisters?.[0] || null

                  updateForm({
                    organizationValue: value || '',
                    registerValue: nextRegister ? getEntityValue(nextRegister) : '',
                    selectedCurrencyValue: nextCurrency ? getEntityValue(nextCurrency) : '',
                  })
                }}
              />
              <Select
                data={filteredRegisters.map((register) => ({
                  label: register.Name || getEntityValue(register),
                  value: getEntityValue(register),
                }))}
                disabled={isSaving || !selectedOrganization}
                label={t('Грошові рахунки')}
                searchable
                value={form.registerValue || null}
                onChange={(value) => {
                  const register = filteredRegisters.find((item) => getEntityValue(item) === value) || null
                  const currencyRegister = register?.PaymentCurrencyRegisters?.[0] || null

                  updateForm({
                    registerValue: value || '',
                    selectedCurrencyValue: currencyRegister ? getEntityValue(currencyRegister) : '',
                  })
                }}
              />
              <Stack gap={8}>
                <Select
                  data={(selectedRegister?.PaymentCurrencyRegisters || []).map((currencyRegister) => ({
                    label: currencyRegister.Currency?.Code || currencyRegister.Currency?.Name || getEntityValue(currencyRegister),
                    value: getEntityValue(currencyRegister),
                  }))}
                  disabled={isSaving || !selectedRegister}
                  label={t('Валюта')}
                  searchable
                  value={form.selectedCurrencyValue || null}
                  onChange={(value) => updateForm({ selectedCurrencyValue: value || '' })}
                />
                {selectedCurrencyRegister && (
                  <Text c="dimmed" size="xs">
                    {t('Залишки')}: {' '}
                    <span className="app-money">
                      {`${formatAmount(selectedCurrencyRegister.Amount)} ${selectedCurrencyRegister.Currency?.Code || ''}`.trim()}
                    </span>
                  </Text>
                )}
              </Stack>
            </div>

            <div className="available-payment-outcome-row">
              <NumberInput className="available-payment-outcome-number"
                allowNegative={false}
                decimalScale={2}
                disabled={isSaving}
                label={t('Сума')}
                min={0}
                value={form.amount}
                onChange={(value) => updateForm({ amount: toNumber(value) })}
              />
              <NumberInput className="available-payment-outcome-number"
                allowNegative={false}
                decimalScale={4}
                disabled={isSaving}
                label={t('Курс обміну')}
                min={0}
                value={form.exchangeRate}
                onChange={(value) => updateForm({ exchangeRate: toNumber(value) })}
              />
              <NumberInput className="available-payment-outcome-number"
                allowNegative={false}
                decimalScale={2}
                disabled={isSaving}
                label={t('Ставка ПДВ')}
                min={0}
                value={form.vatRate}
                onChange={(value) => updateForm({ vatRate: toNumber(value) })}
              />
              <NumberInput className="available-payment-outcome-number"
                decimalScale={2}
                label={t('Сума ПДВ')}
                readOnly
                value={calculateVatAmount(form.amount, form.vatRate)}
              />
              <Stack gap={8}>
                <Select
                  data={movements.map((movement) => ({
                    label: getPaymentMovementLabel(movement),
                    value: getEntityValue(movement),
                  }))}
                  disabled={isSaving}
                  label={t('Статті руху грошових коштів')}
                  searchable
                  searchValue={form.movementSearch}
                  value={form.movementValue || null}
                  onChange={(value) => {
                    const movement = movements.find((item) => getEntityValue(item) === value) || null

                    updateForm({
                      movementSearch: getPaymentMovementLabel(movement),
                      movementValue: value || '',
                    })
                  }}
                  onSearchChange={onMovementSearchChange}
                />
                {canCreateMovement && (
                  <Button
                    disabled={isSaving || Boolean(selectedMovement) || !form.movementSearch.trim()}
                    leftSection={<Plus size={16} />}
                    size="xs"
                    type="button"
                    onClick={onCreateMovement}
                  >
                    {t('Створити статтю')}
                  </Button>
                )}
              </Stack>
            </div>

            <div className="available-payment-outcome-row">
              <TextInput
                disabled={isSaving}
                label={t('Призначення платежу')}
                value={form.paymentPurpose}
                onChange={(event) => updateForm({ paymentPurpose: event.currentTarget.value })}
              />
              <Textarea
                disabled={isSaving}
                label={t('Коментар')}
                value={form.comment}
                onChange={(event) => updateForm({ comment: event.currentTarget.value })}
              />
            </div>

            <Group gap="lg">
              <Checkbox
                checked={form.isManagementAccounting}
                disabled={isSaving}
                label={t('Управлінський облік')}
                onChange={(event) => updateForm({ isManagementAccounting: event.currentTarget.checked })}
              />
              <Checkbox
                checked={form.isAccounting}
                disabled={isSaving}
                label={t('Бухгалтерський облік')}
                onChange={(event) => updateForm({ isAccounting: event.currentTarget.checked })}
              />
            </Group>
          </>
        )}
      </Stack>
    </form>
  )
}
