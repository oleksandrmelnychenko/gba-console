import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { CircleAlert, Plus, Save } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { DocumentaryDebtNotice } from '../../../shared/debt/DocumentaryDebtNotice'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDateInput } from '../../../shared/ui/AppDateInput'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { AppModal, AppModalFooter } from '../../../shared/ui/AppModal'
import { SearchableSelect } from '../../../shared/ui/SearchableSelect'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { PermissionGate } from '../../auth/components/PermissionGate'
import { formatDebtAmount, getDebtBalanceLines } from '../../sales-debtors/model/debtorCurrency'
import { DebtAgingInfo } from '../../sales-debtors/components/DebtAgingInfo'
import { getKnownAgingDays } from '../../sales-debtors/model/debtorAging'
import { IncomeCashflowClientDebtTable } from '../components/IncomeCashflowClientDebtTable'
import { PaymentPurposeAutocomplete } from '../components/PaymentPurposeAutocomplete'
import { useIncomeCashflowClientFormController } from '../hooks/useIncomeCashflowClientFormController'
import { INCOME_CASHFLOW_TEXT_LIMITS } from '../incomeCashflowFormValidation'
import { getIncomeCreatePermissionByOperationType } from '../permissions'
import { IncomePaymentOperationType, PaymentRegisterType } from '../types'
import { currenciesMatch, formatMoney, parseOperationType, toNumber } from '../utils/incomeCashflowClientFormHelpers'
import './income-cashflows-page.css'

export function IncomeCashflowClientFormPage() {
  const { t } = useI18n()
  const [searchParams] = useSearchParams()
  const operationType = parseOperationType(searchParams.get('operationType'))

  return (
    <PermissionGate
      fallback={<Alert color="red">{t('Немає права створювати цей прибутковий ордер')}</Alert>}
      permissionKey={getIncomeCreatePermissionByOperationType(operationType)}
    >
      <IncomeCashflowClientFormPageContent />
    </PermissionGate>
  )
}

function IncomeCashflowClientFormPageContent() {
  const { t } = useI18n()
  const {
    activeMovement,
    agreementCurrency,
    agreementOptions,
    canCreateMovement,
    clientDebtTotal,
    closeOverlay,
    confirmSubmission,
    counterpartyOptions,
    currencyOptions,
    documentaryIndex,
    documentaryPresentation,
    error,
    form,
    handleAgreementChanged,
    handleAmountChanged,
    handleCounterpartySearchChanged,
    handleCounterpartySubmit,
    handleCreateMovement,
    handleDebtChecked,
    handleMovementSearchChanged,
    handleMovementSubmit,
    handleOperationChanged,
    handleOrganizationChanged,
    handlePayerSearchChanged,
    handleRegisterChanged,
    handleRegisterTypeChanged,
    handleSearchTypeChanged,
    handleSubmit,
    handleVatRateChanged,
    isLoading,
    isResolvingCounterparty,
    isSaving,
    isSupplierSearch,
    maxOverdueDays,
    movementOptions,
    operationOptions,
    operationType,
    organizationOptions,
    payerOptions,
    paymentPurposeSuggestionScope,
    pendingSubmission,
    registerOptions,
    registerType,
    searchTypeOptions,
    selectedClient,
    selectedClientAgreement,
    selectedCurrency,
    selectedOrganization,
    selectedRegister,
    setPendingSubmission,
    title,
    totalDebt,
    updateForm,
    visibleDebts,
  } = useIncomeCashflowClientFormController()

  return (
    <>
      <AppDrawer
        className="income-cashflow-client-form-drawer income-cashflow-compact-form"
        opened
        position="right"
        size="wide"
        title={
          <Group className="income-cashflow-client-form__titlebar" gap="sm" wrap="nowrap">
            <span className="income-cashflow-client-form__title">{title}</span>
            <SegmentedControl
              aria-label={t('Тип оплати')}
              className="income-cashflow-client-form__tabs income-cashflow-client-form__register-tabs"
              data={[
                { label: t('Каса'), value: String(PaymentRegisterType.Cash) },
                { label: t('Банк'), value: String(PaymentRegisterType.Bank) },
              ]}
              disabled={isLoading || isSaving || Boolean(pendingSubmission)}
              value={String(registerType)}
              onChange={handleRegisterTypeChanged}
            />
          </Group>
        }
        onClose={closeOverlay}
        footer={
          <Button
            color={CREATE_ACTION_COLOR}
            disabled={isLoading || isResolvingCounterparty || isSaving || Boolean(pendingSubmission)}
            form="income-cashflow-client-form"
            leftSection={<Save size={16} />}
            loading={isSaving}
            type="submit"
          >
            {t('Зберегти')}
          </Button>
        }
      >
        <form className="income-cashflow-client-form" id="income-cashflow-client-form" onSubmit={handleSubmit}>
          <Stack gap="md">
            <Stack gap={8}>
              <Text className="app-section-title" fw={600} size="sm">
                {t('Тип надходження')}
              </Text>
              <div className="income-cashflow-client-form__tabs-scroll">
                <SegmentedControl
                  aria-label={t('Тип надходження')}
                  className="income-cashflow-client-form__tabs income-cashflow-client-form__operation-tabs"
                  data={operationOptions}
                  disabled={isLoading || isSaving}
                  value={String(operationType)}
                  onChange={handleOperationChanged}
                />
              </div>
            </Stack>

            {error && (
              <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
                {error}
              </Alert>
            )}

            <Stack gap="sm">
              <Text className="app-section-title" fw={600} size="sm">
                {t('Організація та контрагент')}
              </Text>

              <SimpleGrid
                className="income-cashflow-client-form__primary-fields"
                cols={{ base: 1, md: 2 }}
                style={{ alignItems: 'end' }}
              >
                <Select
                  data={organizationOptions}
                  disabled={!organizationOptions.length || isLoading || isResolvingCounterparty || isSaving}
                  label={t('Організація')}
                  required
                  searchable
                  value={form.organizationValue || null}
                  onChange={handleOrganizationChanged}
                />
                <SearchableSelect
                  data={counterpartyOptions}
                  disabled={isLoading || isResolvingCounterparty || isSaving}
                  label={t('Контрагент')}
                  placeholder={t('Почніть вводити назву')}
                  required
                  value={form.counterpartySearch}
                  onChange={handleCounterpartySearchChanged}
                  onOptionSubmit={handleCounterpartySubmit}
                />
              </SimpleGrid>

              {operationType === IncomePaymentOperationType.ClientPayment && (
                <SearchableSelect
                  data={payerOptions}
                  disabled={isLoading || isResolvingCounterparty || isSaving}
                  filter={({ options }) => options}
                  aria-label={t('Пошук за платниками')}
                  placeholder={t('Почніть вводити платника')}
                  value={form.payerSearch}
                  onChange={handlePayerSearchChanged}
                  onOptionSubmit={handleCounterpartySubmit}
                />
              )}

              <Stack gap={8}>
                <Text className="income-cashflow-client-form__field-label" size="sm">
                  {t('Тип контрагента')}
                </Text>
                <div className="income-cashflow-client-form__tabs-scroll">
                  <SegmentedControl
                    aria-label={t('Тип контрагента')}
                    className="income-cashflow-client-form__tabs income-cashflow-client-form__counterparty-tabs"
                    data={searchTypeOptions}
                    disabled={isLoading || isResolvingCounterparty || isSaving}
                    value={String(form.searchType)}
                    onChange={handleSearchTypeChanged}
                  />
                </div>
              </Stack>
            </Stack>

            <Stack gap="sm">
              <Text className="app-section-title" fw={600} size="sm">
                {t('Реквізити надходження')}
              </Text>

              <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
                <TextInput
                  className="cashflow-field-number"
                  disabled={isLoading || isSaving}
                  label={t('Вхідний номер')}
                  maxLength={INCOME_CASHFLOW_TEXT_LIMITS.arrivalNumber}
                  value={form.entranceNumber}
                  onChange={(event) => updateForm({ entranceNumber: event.currentTarget.value })}
                />
                <AppDateInput
                  className="cashflow-field-date"
                  disabled={isLoading || isSaving}
                  label={t('Дата')}
                  required
                  type="date"
                  value={form.date}
                  onChange={(event) => updateForm({ date: event.currentTarget.value })}
                />
                <TextInput
                  className="cashflow-field-time"
                  disabled={isLoading || isSaving}
                  label={t('Час')}
                  required
                  type="time"
                  value={form.time}
                  onChange={(event) => updateForm({ time: event.currentTarget.value })}
                />
              </SimpleGrid>
              <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
                <Select
                  data={registerOptions}
                  disabled={!selectedOrganization || isLoading || isSaving}
                  label={t('Каса / рахунок')}
                  required
                  searchable
                  value={form.paymentRegisterValue || null}
                  onChange={handleRegisterChanged}
                />
                <Select
                  className="cashflow-field-currency"
                  data={currencyOptions}
                  disabled={!selectedRegister || isLoading || isSaving}
                  label={t('Валюта')}
                  required
                  searchable
                  value={form.selectedCurrencyValue || null}
                  onChange={(value) =>
                    updateForm({
                      calculatedValue: 0,
                      exchangeRate: 0,
                      selectedCurrencyValue: value || '',
                    })
                  }
                />
                <Select
                  className="cashflow-field-agreement"
                  data={agreementOptions}
                  disabled={!agreementOptions.length || isLoading || isSaving}
                  label={t('Договір')}
                  required
                  searchable
                  value={form.selectedAgreementValue || null}
                  onChange={handleAgreementChanged}
                />
              </SimpleGrid>
              <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
                <NumberInput
                  className="cashflow-field-amount"
                  allowNegative={false}
                  decimalScale={2}
                  disabled={isLoading || isSaving}
                  label={t('Сума')}
                  min={0}
                  required
                  value={form.amount}
                  onChange={handleAmountChanged}
                />
                <NumberInput
                  className="cashflow-field-rate"
                  allowNegative={false}
                  decimalScale={6}
                  disabled={isLoading || isSaving}
                  label={t('Курс')}
                  min={0}
                  value={form.exchangeRate}
                  onChange={(value) => updateForm({ exchangeRate: toNumber(value) })}
                />
                <NumberInput
                  className="cashflow-field-vat"
                  allowNegative={false}
                  decimalScale={2}
                  disabled={isLoading || isSaving}
                  label={t('Ставка ПДВ')}
                  max={100}
                  min={0}
                  value={form.vatRate}
                  onChange={handleVatRateChanged}
                />
                <NumberInput
                  className="cashflow-field-amount"
                  allowNegative={false}
                  decimalScale={2}
                  disabled={isLoading || isSaving}
                  label={t('Сума ПДВ')}
                  max={form.amount}
                  min={0}
                  value={form.vatAmount}
                  onChange={(value) => updateForm({ vatAmount: toNumber(value) })}
                />
              </SimpleGrid>
              <SimpleGrid className="cashflow-fields-row" cols={{ base: 1, md: 3 }} style={{ alignItems: 'end' }}>
                <Group className="cashflow-field-article" align="flex-end" gap="xs" wrap="nowrap">
                  <SearchableSelect
                    data={movementOptions}
                    disabled={isLoading || isSaving}
                    label={t('Стаття руху коштів')}
                    maxLength={INCOME_CASHFLOW_TEXT_LIMITS.movementName}
                    required
                    style={{ flex: 1 }}
                    value={form.movementSearch}
                    onChange={handleMovementSearchChanged}
                    onOptionSubmit={handleMovementSubmit}
                  />
                  {canCreateMovement && (
                    <Tooltip label={t('Створити статтю')} withArrow>
                      <ActionIcon
                        aria-label={t('Створити статтю')}
                        color={CREATE_ACTION_COLOR}
                        disabled={Boolean(activeMovement) || !form.movementSearch.trim() || isLoading || isSaving}
                        size={36}
                        type="button"
                        variant="outline"
                        onClick={() => void handleCreateMovement()}
                      >
                        <Plus size={17} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                </Group>
              </SimpleGrid>
            </Stack>

            {form.amount > 0 && agreementCurrency && selectedCurrency && (
              <div className="income-cashflow-client-form__exchange-summary">
                <span>{t('До зарахування')}</span>
                <strong className="app-money">
                  {formatMoney(
                    currenciesMatch(selectedCurrency, agreementCurrency)
                      ? form.amount
                      : (form.calculatedValue || form.amount),
                  )}{' '}
                  {agreementCurrency.Code || agreementCurrency.Name}
                </strong>
                <small>
                  {selectedCurrency.Code || selectedCurrency.Name} → {agreementCurrency.Code || agreementCurrency.Name}
                </small>
              </div>
            )}

            <Stack gap="sm">
              <Text className="app-section-title" fw={600} size="sm">
                {t('Деталі та облік')}
              </Text>

              <SimpleGrid cols={{ base: 1, md: 2 }} style={{ alignItems: 'start' }}>
                <PaymentPurposeAutocomplete
                  {...paymentPurposeSuggestionScope}
                  disabled={isLoading || isResolvingCounterparty || isSaving}
                  label={t('Призначення платежу')}
                  value={form.paymentPurpose}
                  onChange={(value) => updateForm({ paymentPurpose: value })}
                />
                <Textarea
                  autosize
                  disabled={isLoading || isSaving}
                  label={t('Коментар')}
                  maxLength={INCOME_CASHFLOW_TEXT_LIMITS.comment}
                  maxRows={4}
                  minRows={1}
                  value={form.comment}
                  onChange={(event) => updateForm({ comment: event.currentTarget.value })}
                />
              </SimpleGrid>

              <Group className="income-cashflow-client-form__accounting-flags" gap="lg">
                <Checkbox
                  checked={form.isManagementAccounting}
                  disabled={isLoading || isSaving}
                  label={t('Управлінський облік')}
                  onChange={(event) => updateForm({ isManagementAccounting: event.currentTarget.checked })}
                />
                <Checkbox
                  checked={form.isAccounting}
                  disabled={isLoading || isSaving}
                  label={t('Бухгалтерський облік')}
                  onChange={(event) => updateForm({ isAccounting: event.currentTarget.checked })}
                />
              </Group>
            </Stack>

            {!isSupplierSearch && selectedClient && (
              <Stack className="income-cashflow-client-form__debts" gap="sm">
                <Group align="flex-start" className="income-cashflow-client-form__debts-header" justify="space-between" wrap="wrap">
                  <div className="income-cashflow-client-form__debts-identity">
                    <Text className="app-section-title" fw={600} size="sm">{t('Борги та рахунки клієнта')}</Text>
                  </div>

                  <div className="income-cashflow-client-form__debt-metrics">
                    {clientDebtTotal?.Aging !== undefined ? (
                      <div className="income-cashflow-client-form__debt-metric">
                        <span>{t('Макс. відоме прострочення, днів')}</span>
                        <strong>{getKnownAgingDays(clientDebtTotal.Aging) ?? t('Не визначено')}</strong>
                      </div>
                    ) : documentaryPresentation.present ? (
                      <div className="income-cashflow-client-form__debt-metric">
                        <span>{t('Макс. відоме прострочення, днів')}</span>
                        <strong>{documentaryPresentation.overdueDays ?? t('Не визначено')}</strong>
                      </div>
                    ) : maxOverdueDays > 0 && (
                      <div className="income-cashflow-client-form__debt-metric is-danger">
                        <span>{t('Макс. вік боргу')}</span>
                        <strong>{maxOverdueDays} {t('днів')}</strong>
                      </div>
                    )}
                    {getDebtBalanceLines(clientDebtTotal).map((line) => (
                      <div key={`${line.label}-${line.currencyCode}`} className="income-cashflow-client-form__debt-metric">
                        <span>{t(line.label)}</span>
                        <strong className="app-money">{formatDebtAmount(line.value, formatMoney, t('Не визначено'))} {line.currencyCode || t('Локальні валюти')}</strong>
                      </div>
                    ))}
                    <DebtAgingInfo aging={clientDebtTotal?.Aging} currencies={clientDebtTotal?.Currencies} />
                    {selectedClientAgreement?.CurrentAmount ? (
                      <div className="income-cashflow-client-form__debt-metric">
                        <span>{t('Баланс договору')}</span>
                        <strong className="app-money">
                          {formatMoney(selectedClientAgreement.CurrentAmount)} {agreementCurrency?.Code || ''}
                        </strong>
                      </div>
                    ) : null}
                    {totalDebt > 0 && (
                      <div className="income-cashflow-client-form__debt-metric is-accent">
                        <span>{t('Борг за договором')}</span>
                        <strong className="app-money">{formatMoney(totalDebt)} {agreementCurrency?.Code || ''}</strong>
                      </div>
                    )}
                  </div>
                </Group>

                {operationType === IncomePaymentOperationType.ClientPayment ? (
                  <Checkbox
                    className="income-cashflow-client-form__auto-allocate"
                    checked={form.autoAllocate}
                    disabled={isSaving}
                    label={t('Автоматично рознести оплату по боргах')}
                    onChange={(event) => updateForm({ autoAllocate: event.currentTarget.checked })}
                  />
                ) : null}

                {documentaryPresentation.present && (
                  <Stack gap="xs">
                    <Text size="sm">
                      {t('Відоме прострочення')}: {documentaryPresentation.knownOverdue === null ? t('Не визначено') : formatMoney(documentaryPresentation.knownOverdue)} {agreementCurrency?.Code || ''}
                      {' · '}{t('Кредитовий залишок')}: {documentaryPresentation.creditBalance === null ? t('Не визначено') : formatMoney(documentaryPresentation.creditBalance)} {agreementCurrency?.Code || ''}
                    </Text>
                    <DocumentaryDebtNotice presentation={documentaryPresentation} asOf={documentaryIndex.overlay?.AsOfBusinessDay} />
                  </Stack>
                )}

                {visibleDebts.length > 0 ? (
                  <div className="income-cashflow-client-form__debts-table-shell">
                    <IncomeCashflowClientDebtTable
                      documentaryIndex={documentaryIndex}
                      currencyCode={agreementCurrency?.Code || ''}
                      debts={visibleDebts}
                      disabled={isSaving}
                      selectedDebtValues={form.selectedDebtValues}
                      onChecked={handleDebtChecked}
                    />
                  </div>
                ) : (
                  <Text className="income-cashflow-client-form__debts-empty" size="sm">
                    {t('По вибраному договору боргів немає')}
                  </Text>
                )}
              </Stack>
            )}
          </Stack>
        </form>
      </AppDrawer>

      <AppModal
        opened={Boolean(pendingSubmission)}
        title={t('Підтвердити створення прибуткового ордера')}
        onClose={() => {
          if (!isSaving) {
            setPendingSubmission(null)
          }
        }}
      >
        <Stack gap="md">
          <Text size="sm">{t('Створити прибутковий ордер із вказаними даними?')}</Text>
          <AppModalFooter>
            <Button
              color="gray"
              disabled={isSaving}
              variant="light"
              onClick={() => setPendingSubmission(null)}
            >
              {t('Скасувати')}
            </Button>
            <Button
              color={CREATE_ACTION_COLOR}
              disabled={isSaving}
              loading={isSaving}
              onClick={() => void confirmSubmission()}
            >
              {t('Підтвердити')}
            </Button>
          </AppModalFooter>
        </Stack>
      </AppModal>
    </>
  )
}
