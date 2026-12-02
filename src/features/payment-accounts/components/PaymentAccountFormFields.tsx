import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { ArrowLeft, CircleAlert, Pencil, Save } from 'lucide-react'
import type { FormEvent, ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { formatEuroValuation } from '../euroValuation'
import type { BankItem, PaymentCurrencyRegister } from '../types'
import { PaymentRegisterType } from '../types'
import {
  formatMoney,
  getPaymentRegisterTypeLabel,
  parseAmount,
  shouldShowCurrencyBalance,
  toDateInputValue,
  toMonthInputValue,
} from './paymentAccountActivityHelpers'
import { InfoCell } from './PaymentAccountSharedCells'
import type {
  CurrencyDraft,
  PaymentAccountFormCardState,
  PaymentAccountFormHeaderState,
  PaymentAccountFormState,
} from './paymentAccountFormTypes'

export function PaymentAccountFormShell({
  children,
  footer,
  isEditMode,
  onClose,
  title,
}: {
  children: ReactNode
  footer: ReactNode
  isEditMode: boolean
  onClose: () => void
  title: ReactNode
}) {
  if (isEditMode) {
    return (
      <AppDrawer
        className="payment-account-form-drawer app-compact-form"
        opened
        position="right"
        size="wide"
        title={title}
        onClose={onClose}
        footer={footer}
      >
        {children}
      </AppDrawer>
    )
  }

  return (
    <AppModal className="payment-account-create-modal app-compact-form" opened size={900} title={title} onClose={onClose}>
      <Card className="app-section-card" withBorder padding={12} radius="md">{children}</Card>
      <AppModalFooter>{footer}</AppModalFooter>
    </AppModal>
  )
}

export function PaymentAccountFormCard({
  state,
  onChangeCurrency,
  onChangeForm,
  onOpenCurrencyActivity,
  onSetAccountType,
  onSubmit,
}: {
  state: PaymentAccountFormCardState
  onChangeCurrency: (index: number, patch: Partial<CurrencyDraft>) => void
  onChangeForm: (patch: Partial<PaymentAccountFormState>) => void
  onOpenCurrencyActivity: (register: PaymentCurrencyRegister) => void
  onSetAccountType: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const { t } = useI18n()
  const {
    account,
    bankOptions,
    banks,
    canSave,
    currencyDrafts,
    error,
    form,
    isEditMode,
    isFormDisabled,
    isLoading,
    isSaving,
    organizationOptions,
  } = state

  return (
    <form id="payment-account-form" onSubmit={onSubmit}>
      <Stack gap={8}>
        {error && (
          <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
            {error}
          </Alert>
        )}

        {!canSave && (
          <Alert color="yellow" icon={<CircleAlert size={18} />} variant="light">
            {t('Немає прав для збереження рахунку')}
          </Alert>
        )}

        <SegmentedControl
          aria-label={t('Тип')}
          className="payment-account-type-tabs"
          data={[
            { label: t('Каса'), value: String(PaymentRegisterType.Cash) },
            { label: t('Банківська картка'), value: String(PaymentRegisterType.Card) },
            { label: t('Банк'), value: String(PaymentRegisterType.Bank) },
          ]}
          disabled={isLoading || isSaving || isEditMode}
          value={String(form.type)}
          onChange={onSetAccountType}
        />

        <SimpleGrid className="payment-account-fields" cols={{ base: 1, md: 2 }} spacing={8} verticalSpacing={8}>
          <TextInput
            disabled={isFormDisabled}
            label={t('Назва')}
            required
            value={form.name}
            onChange={(event) => onChangeForm({ name: event.currentTarget.value })}
          />
          <Select
            data={organizationOptions}
            disabled={isFormDisabled || isEditMode}
            label={t('Організація')}
            required
            searchable
            value={form.organizationNetId || null}
            onChange={(value) => onChangeForm({ organizationNetId: value || '' })}
          />
        </SimpleGrid>

        {form.type === PaymentRegisterType.Bank && (
          <BankFields
            banks={banks}
            bankOptions={bankOptions}
            disabled={isFormDisabled}
            form={form}
            onChange={onChangeForm}
          />
        )}

        {form.type === PaymentRegisterType.Card && (
          <CardFields
            bankOptions={bankOptions}
            disabled={isFormDisabled}
            form={form}
            onChange={onChangeForm}
          />
        )}

        <div className={isEditMode ? 'payment-account-overview' : undefined}>
          <CurrencySelector
            drafts={currencyDrafts}
            isEditMode={isEditMode}
            isSingle={form.type !== PaymentRegisterType.Cash}
            isDisabled={isLoading || isSaving}
            onChange={onChangeCurrency}
            onOpenCurrencyActivity={onOpenCurrencyActivity}
          />
          {isEditMode && (
            <SimpleGrid className="payment-account-overview__meta" cols={{ base: 1, sm: 3 }}>
              <InfoCell
                label={t('Поточний еквівалент EUR')}
                value={<span className="app-money app-table-number">{t(formatEuroValuation(account.TotalEuroAmount))}</span>}
              />
              <InfoCell label={t('Тип')} value={getPaymentRegisterTypeLabel(form.type, t)} />
              <InfoCell label={t('Статус')} value={form.isActive ? t('Основний') : t('Звичайний')} />
            </SimpleGrid>
          )}
        </div>
      </Stack>
    </form>
  )
}

export function PaymentAccountFormHeader({
  state,
  onCancel,
  onCancelEdit,
  onEdit,
}: {
  state: PaymentAccountFormHeaderState
  onCancel: () => void
  onCancelEdit: () => void
  onEdit: () => void
}) {
  const { t } = useI18n()
  const { canSave, isEditing, isEditMode, isLoading, isSaving } = state

  return (
    <Group justify="flex-end" gap="xs" wrap="wrap">
      <Button color="gray" leftSection={<ArrowLeft size={16} />} type="button" variant="default" onClick={onCancel}>
        {t('Назад')}
      </Button>
      {isEditMode && canSave && !isEditing && (
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={isLoading || isSaving}
          leftSection={<Pencil size={16} />}
          type="button"
          onClick={onEdit}
        >
          {t('Редагувати')}
        </Button>
      )}
      {isEditMode && isEditing && (
        <Button color="gray" disabled={isLoading || isSaving} type="button" variant="default" onClick={onCancelEdit}>
          {t('Скасувати')}
        </Button>
      )}
      {(!isEditMode || isEditing) && (
        <Button
          color={CREATE_ACTION_COLOR}
          disabled={isLoading || !canSave}
          leftSection={<Save size={16} />}
          loading={isSaving}
          form="payment-account-form"
          type="submit"
        >
          {t('Зберегти')}
        </Button>
      )}
    </Group>
  )
}

function BankFields({
  banks,
  bankOptions,
  disabled,
  form,
  onChange,
}: {
  banks: BankItem[]
  bankOptions: Array<{ label: string; value: string }>
  disabled: boolean
  form: PaymentAccountFormState
  onChange: (patch: Partial<PaymentAccountFormState>) => void
}) {
  const { t } = useI18n()

  return (
    <SimpleGrid className="payment-account-fields" cols={{ base: 1, md: 2 }} spacing={8} verticalSpacing={8}>
      <Select
        clearable
        data={bankOptions}
        disabled={disabled}
        label={t('Банк')}
        searchable
        value={form.bankName || null}
        onChange={(value) => {
          const bank = banks.find((item) => item.Name === value) || null

          onChange({
            bankName: value || '',
            city: bank?.City || form.city,
          })
        }}
      />
      <AppDateInput
        maw={170}
        disabled={disabled}
        label={t('Дата відкриття')}
        type="date"
        value={toDateInputValue(form.fromDate)}
        onChange={(event) => onChange({ fromDate: event.currentTarget.value })}
      />
      <TextInput disabled={disabled} label={t('Номер рахунку')} value={form.accountNumber} onChange={(event) => onChange({ accountNumber: event.currentTarget.value })} />
      <TextInput disabled={disabled} label={t('BIC')} value={form.sortCode} onChange={(event) => onChange({ sortCode: event.currentTarget.value })} />
      <TextInput disabled={disabled} label={t('IBAN')} value={form.iban} onChange={(event) => onChange({ iban: event.currentTarget.value })} />
      <TextInput disabled={disabled} label={t('Swift')} value={form.swiftCode} onChange={(event) => onChange({ swiftCode: event.currentTarget.value })} />
      <TextInput disabled={disabled} label={t('Місто')} value={form.city} onChange={(event) => onChange({ city: event.currentTarget.value })} />
      <Checkbox
        className="payment-account-form-checkbox"
        checked={form.isActive}
        disabled={disabled}
        label={t('Основний')}
        onChange={(event) => onChange({ isActive: event.currentTarget.checked })}
      />
    </SimpleGrid>
  )
}

function CardFields({
  bankOptions,
  disabled,
  form,
  onChange,
}: {
  bankOptions: Array<{ label: string; value: string }>
  disabled: boolean
  form: PaymentAccountFormState
  onChange: (patch: Partial<PaymentAccountFormState>) => void
}) {
  const { t } = useI18n()

  return (
    <SimpleGrid className="payment-account-fields" cols={{ base: 1, md: 2 }} spacing={8} verticalSpacing={8}>
      <Select
        clearable
        data={bankOptions}
        disabled={disabled}
        label={t('Банк')}
        required
        searchable
        value={form.bankName || null}
        onChange={(value) => onChange({ bankName: value || '' })}
      />
      <TextInput
        disabled={disabled}
        label={t('Номер картки')}
        required
        value={form.accountNumber}
        onChange={(event) => onChange({ accountNumber: event.currentTarget.value })}
      />
      <TextInput
        disabled={disabled}
        label={t('Термін дії')}
        required
        type="month"
        value={toMonthInputValue(form.fromDate)}
        onChange={(event) => onChange({ fromDate: event.currentTarget.value })}
      />
      <Checkbox
        className="payment-account-form-checkbox"
        checked={form.isForRetail}
        disabled={disabled}
        label={t('Для інтернет-магазину')}
        onChange={(event) => onChange({ isForRetail: event.currentTarget.checked })}
      />
    </SimpleGrid>
  )
}

function CurrencySelector({
  drafts,
  isEditMode,
  isDisabled,
  isSingle,
  onChange,
  onOpenCurrencyActivity,
}: {
  drafts: CurrencyDraft[]
  isEditMode: boolean
  isDisabled: boolean
  isSingle: boolean
  onChange: (index: number, patch: Partial<CurrencyDraft>) => void
  onOpenCurrencyActivity: (register: PaymentCurrencyRegister) => void
}) {
  const { t } = useI18n()
  const visibleDrafts = drafts.filter((draft) => (isEditMode ? shouldShowCurrencyBalance(draft) : true))

  return (
    <Stack className={isEditMode ? 'payment-account-currency-selector is-summary' : 'payment-account-currency-selector'} gap="sm">
      <Group className="payment-account-section-heading" gap="xs">
        <Text className="app-section-title" fw={600}>{t('Валюти')}</Text>
        {isSingle && (
          <Badge color="gray" variant="light">
            {t('Одна валюта')}
          </Badge>
        )}
      </Group>
      {visibleDrafts.length === 0 && (
        <Text c="dimmed" size="sm">
          {t('Валюти відсутні')}
        </Text>
      )}
      <SimpleGrid className={isEditMode ? undefined : 'payment-account-create-currencies'} cols={isEditMode ? 1 : { base: 1, sm: 2, lg: 3 }}>
        {visibleDrafts.map((draft) => {
          const index = drafts.indexOf(draft)
          const label = draft.currency.Code || draft.currency.Name || t('Валюта')

          if (isEditMode) {
            return (
              <Card
                className="payment-account-currency-summary"
                key={draft.original?.NetUid || draft.original?.Id || draft.currency.NetUid || draft.currency.Id || draft.currency.Code}
                withBorder
                radius="sm"
                padding="sm"
              >
                <Group justify="space-between" gap={8}>
                  <Stack gap={2}>
                    <TableChip tone="source" value={label} />
                    <Text c="dimmed" size="xs">
                      {draft.currency.Name || label}
                    </Text>
                  </Stack>
                  <Group gap={8}>
                    <Text className="payment-account-currency-summary__amount">
                      {formatMoney(parseAmount(draft.amount))}
                    </Text>
                    {draft.original?.NetUid && (
                      <Button
                        className="payment-account-currency-summary__action"
                        disabled={isDisabled}
                        size="xs"
                        type="button"
                        variant="outline"
                        onClick={() => onOpenCurrencyActivity(draft.original as PaymentCurrencyRegister)}
                      >
                        {t('Рух валюти')}
                      </Button>
                    )}
                  </Group>
                </Group>
              </Card>
            )
          }

          return (
            <Card className="payment-account-create-currency" key={draft.currency.NetUid || draft.currency.Id || draft.currency.Code || index} withBorder radius="sm" padding={8}>
              <Group gap={8} wrap="nowrap">
                <Checkbox
                  checked={draft.selected}
                  disabled={isDisabled}
                  label={<TableChip tone="source" value={label} />}
                  onChange={(event) => onChange(index, { selected: event.currentTarget.checked })}
                />
                <TextInput
                  maw={160}
                  classNames={{ input: 'app-money' }}
                  disabled={isDisabled || !draft.selected}
                  inputMode="decimal"
                  aria-label={`${t('Сума')} ${label}`}
                  maxLength={14}
                  value={draft.amount}
                  onChange={(event) => onChange(index, { amount: event.currentTarget.value.slice(0, 14) })}
                />
              </Group>
            </Card>
          )
        })}
      </SimpleGrid>
    </Stack>
  )
}
