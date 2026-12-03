import { formatLocalDate, formatLocalInputDateTime } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import {
  ACCOUNTING_OPERATION_ID,
  getAccountingOperation,
  getAccountingOperationByPayloadType,
  getAccountingOperationLabel,
} from '../../accounting/accountingOperationCatalog'
import { attachIncomeCounterpartyToOrder, validateIncomeCounterpartySelection } from '../incomeCashflowCounterpartyContract'
import {
  buildIncomeCashflowSaleTargets,
  getIncomeCashflowDebtTargetValue,
  resolveIncomeCashflowPaymentTargets,
  selectIncomeCashflowDebtTargets,
} from '../incomeCashflowDebtTargets'
import {
  getAllowedIncomeCounterpartySearchTypes,
  resolveIncomePaymentOrderType,
  shouldAllocateIncomePaymentToSales,
  shouldAutoAllocateIncomePaymentByDefault,
} from '../incomeCashflowMutationPolicy'
import type {
  Client,
  ClientAgreement,
  ClientInDebt,
  Currency,
  IncomePaymentOrder,
  NamedEntity,
  Organization,
  OrganizationWithDefaults,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
  SupplyOrganization,
  SupplyOrganizationAgreement,
} from '../types'
import { IncomeCounterpartySearchType, IncomePaymentOperationType, PaymentRegisterType } from '../types'

export type FormState = {
  amount: number
  autoAllocate: boolean
  calculatedValue: number
  comment: string
  counterpartySearch: string
  date: string
  entranceNumber: string
  exchangeRate: number
  isAccounting: boolean
  isManagementAccounting: boolean
  movementSearch: string
  organizationValue: string
  payerSearch: string
  paymentPurpose: string
  paymentRegisterValue: string
  searchType: IncomeCounterpartySearchType
  selectedAgreementValue: string
  selectedCurrencyValue: string
  selectedDebtValues: string[]
  selectedMovementValue: string
  time: string
  vatAmount: number
  vatRate: number
}

export type SelectOption = {
  label: string
  value: string
}

export type DebtSummary = {
  maxOverdueDays: number
  totalDebt: number
}

export type AgreementsLoadState = 'idle' | 'loading' | 'loaded' | 'failed'

export type PendingIncomeCashflowSubmission = {
  autoAllocate: boolean
  payload: IncomePaymentOrder
}

export const INCOME_CASHFLOWS_PATH = '/accounting/income-cashflows'
export const SEARCH_DEBOUNCE_MS = 300
export const CLIENT_DEBTS_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})

export function createInitialForm(operationType: IncomePaymentOperationType): FormState {
  const now = new Date()

  return {
    amount: 0,
    autoAllocate: shouldAutoAllocateIncomePaymentByDefault(operationType),
    calculatedValue: 0,
    comment: '',
    counterpartySearch: '',
    date: formatLocalDate(now),
    entranceNumber: '',
    exchangeRate: 0,
    isAccounting: false,
    isManagementAccounting: true,
    movementSearch: '',
    organizationValue: '',
    payerSearch: '',
    paymentPurpose: '',
    paymentRegisterValue: '',
    searchType: operationType === IncomePaymentOperationType.SupplierReturn ? IncomeCounterpartySearchType.Supplier : IncomeCounterpartySearchType.Client,
    selectedAgreementValue: '',
    selectedCurrencyValue: '',
    selectedDebtValues: [],
    selectedMovementValue: '',
    time: toTimeValue(now),
    vatAmount: 0,
    vatRate: 0,
  }
}

export function isAmgOrganization(
  organization: Organization | null | undefined,
): boolean {
  return organization?.PriceSourceIsAmg === true
}

export function buildIncomePaymentOrder({
  counterpartyPayloadKind,
  debts,
  form,
  operationType,
  paymentAmountInDebtCurrency,
  registerType,
  selectedClient,
  selectedClientAgreement,
  selectedCurrency,
  selectedCurrencyRegister,
  selectedMovement,
  selectedOrganization,
  selectedRegister,
  selectedSupplyAgreement,
  selectedSupplyOrganization,
}: {
  counterpartyPayloadKind: 'client' | 'supplier' | null
  debts: ClientInDebt[]
  form: FormState
  operationType: IncomePaymentOperationType
  paymentAmountInDebtCurrency: number | null
  registerType: PaymentRegisterType
  selectedClient: Client | null
  selectedClientAgreement: ClientAgreement | null
  selectedCurrency: Currency
  selectedCurrencyRegister: PaymentCurrencyRegister
  selectedMovement: PaymentMovement
  selectedOrganization: Organization
  selectedRegister: PaymentRegister
  selectedSupplyAgreement: SupplyOrganizationAgreement | null
  selectedSupplyOrganization: SupplyOrganization | null
}): IncomePaymentOrder {
  const shouldAllocateSales = shouldAllocateIncomePaymentToSales(
    operationType,
    counterpartyPayloadKind !== 'client',
  )
  const paymentTargets = shouldAllocateSales
    ? resolveIncomeCashflowPaymentTargets({
        autoAllocate: form.autoAllocate,
        debts,
        paymentAmountInDebtCurrency,
        selectedDebtValues: form.selectedDebtValues,
      })
    : { clientDebts: [], saleTargets: [] }
  const targetAgreementCurrency = counterpartyPayloadKind === 'supplier'
    ? selectedSupplyAgreement?.Currency || null
    : selectedClientAgreement?.Agreement?.Currency || null
  const order: IncomePaymentOrder = {
    Amount: form.amount,
    ArrivalNumber: form.entranceNumber.trim(),
    Comment: form.comment.trim(),
    Currency: selectedCurrency,
    ExchangeRate:
      !currenciesMatch(selectedCurrency, targetAgreementCurrency)
      && form.exchangeRate > 0
        ? form.exchangeRate
        : undefined,
    FromDate: toIsoDateTime(form.date, form.time),
    IncomePaymentOrderType: resolveIncomePaymentOrderType(
      selectedRegister.Type ?? registerType,
    ),
    IncomePaymentOrderSales: paymentTargets.saleTargets,
    IsAccounting: form.isAccounting,
    IsManagementAccounting: form.isManagementAccounting,
    OperationType: operationType,
    Organization: selectedOrganization,
    PaymentCurrencyRegister: selectedCurrencyRegister,
    PaymentMovementOperation: {
      PaymentMovement: selectedMovement,
    },
    PaymentPurpose: form.paymentPurpose.trim(),
    PaymentRegister: selectedRegister,
    VAT: form.vatAmount,
    VatPercent: form.vatRate,
  }

  return attachIncomeCounterpartyToOrder(order, {
    counterpartyPayloadKind,
    selectedClient,
    selectedClientAgreement,
    selectedClientDebts: paymentTargets.clientDebts,
    selectedSupplyAgreement,
    selectedSupplyOrganization,
  })
}

export function summarizeClientDebts(debts: ClientInDebt[]): DebtSummary {
  const summary: DebtSummary = {
    maxOverdueDays: 0,
    totalDebt: 0,
  }

  for (const debt of debts) {
    summary.totalDebt += readDebtTotal(debt)
    summary.maxOverdueDays = Math.max(summary.maxOverdueDays, debt.Debt?.Days || 0)
  }

  return summary
}

export function validateForm({
  activeMovement,
  agreementsLoadState,
  amount,
  operationType,
  searchType,
  selectedClient,
  selectedClientAgreement,
  selectedCurrency,
  selectedOrganization,
  selectedRegister,
  selectedSupplyAgreement,
  selectedSupplyOrganization,
  t,
}: {
  activeMovement: PaymentMovement | null
  agreementsLoadState: AgreementsLoadState
  amount: number
  operationType: IncomePaymentOperationType
  searchType: IncomeCounterpartySearchType
  selectedClient: Client | null
  selectedClientAgreement: ClientAgreement | null
  selectedCurrency: Currency | null
  selectedOrganization: Organization | null
  selectedRegister: PaymentRegister | null
  selectedSupplyAgreement: SupplyOrganizationAgreement | null
  selectedSupplyOrganization: SupplyOrganization | null
  t: (value: string) => string
}): string | null {
  if (!amount || amount <= 0) {
    return t('Сума має бути більшою за нуль')
  }

  if (!activeMovement) {
    return t('Оберіть статтю руху коштів')
  }

  const counterpartyError = validateIncomeCounterpartySelection({
    agreementsLoaded: agreementsLoadState === 'loaded',
    operationType,
    searchType,
    selectedClient,
    selectedClientAgreement,
    selectedSupplyAgreement,
    selectedSupplyOrganization,
    t,
  })

  if (counterpartyError) {
    return counterpartyError
  }

  if (!selectedOrganization) {
    return t('Оберіть організацію')
  }

  if (!selectedRegister) {
    return t('Оберіть касу або рахунок')
  }

  if (!selectedCurrency) {
    return t('Оберіть валюту')
  }

  return null
}

export function validateDebtSelection({
  autoAllocate,
  operationType,
  paymentAmountInDebtCurrency,
  selectedDebtValues,
  t,
  visibleDebts,
}: {
  autoAllocate: boolean
  operationType: IncomePaymentOperationType
  paymentAmountInDebtCurrency: number | null
  selectedDebtValues: string[]
  t: (value: string) => string
  visibleDebts: ClientInDebt[]
}): string | null {
  if (
    operationType !== IncomePaymentOperationType.ClientPayment ||
    !visibleDebts.length
  ) {
    return null
  }

  if (!selectedDebtValues.length) {
    if (!autoAllocate) {
      return null
    }

    const paymentTargets = resolveIncomeCashflowPaymentTargets({
      autoAllocate,
      debts: visibleDebts,
      paymentAmountInDebtCurrency,
      selectedDebtValues,
    })

    return paymentTargets.clientDebts.length > 0 &&
      paymentTargets.clientDebts.length === paymentTargets.saleTargets.length
      ? null
      : t('Не вдалося визначити продаж для вибраного боргу')
  }

  const visibleDebtValues = new Set(
    visibleDebts.map(getIncomeCashflowDebtTargetValue),
  )

  if (selectedDebtValues.some((value) => !visibleDebtValues.has(value))) {
    return t('Оберіть рахунок для оплати')
  }

  const selectedDebts = selectIncomeCashflowDebtTargets(
    visibleDebts,
    selectedDebtValues,
  )
  const serializedTargets = buildIncomeCashflowSaleTargets(
    visibleDebts,
    selectedDebtValues,
  )

  return selectedDebts.length === serializedTargets.length
    ? null
    : t('Не вдалося визначити продаж для вибраного боргу')
}

export function parseRegisterType(value: string | null): PaymentRegisterType {
  return value === String(PaymentRegisterType.Bank) ? PaymentRegisterType.Bank : PaymentRegisterType.Cash
}

export function parseOperationType(value: string | null): IncomePaymentOperationType {
  const operationType = Number(value)
  const operation = getAccountingOperationByPayloadType('income', operationType)

  if (
    operation?.id === ACCOUNTING_OPERATION_ID.IncomeSupplierReturn
    || operation?.id === ACCOUNTING_OPERATION_ID.IncomeOtherWithCounterparties
    || operation?.id === ACCOUNTING_OPERATION_ID.IncomeClientPayment
  ) {
    return operationType as IncomePaymentOperationType
  }

  return IncomePaymentOperationType.ClientPayment
}

export function getTitle(operationType: IncomePaymentOperationType, registerType: PaymentRegisterType, t: (value: string) => string): string {
  const registerTitle = registerType === PaymentRegisterType.Bank ? t('банківський') : t('касовий')
  const operation = getAccountingOperationByPayloadType('income', operationType)
  const operationId = operation?.id || ACCOUNTING_OPERATION_ID.IncomeClientPayment

  return `${t(getAccountingOperationLabel(operationId, registerType, 'form'))}, ${registerTitle}`
}

export function getOperationOptions(registerType: PaymentRegisterType, t: (value: string) => string) {
  const suffix = registerType === PaymentRegisterType.Bank ? t('банк') : t('каса')

  return [
    ACCOUNTING_OPERATION_ID.IncomeClientPayment,
    ACCOUNTING_OPERATION_ID.IncomeSupplierReturn,
    ACCOUNTING_OPERATION_ID.IncomeOtherWithCounterparties,
  ].map((operationId) => {
    const operation = getAccountingOperation(operationId)

    return {
      label: `${t(getAccountingOperationLabel(operationId, registerType))} (${suffix})`,
      value: String(operation.payloadOperationTypes[0]),
    }
  })
}

export function getSearchTypeOptions(operationType: IncomePaymentOperationType, t: (value: string) => string) {
  return getAllowedIncomeCounterpartySearchTypes(operationType).map((searchType) => ({
    label:
      searchType === IncomeCounterpartySearchType.Supplier
        ? t('Постачальники')
        : searchType === IncomeCounterpartySearchType.Manufacturer
          ? t('Виробники')
          : t('Клієнти'),
    value: String(searchType),
  }))
}

export function pickOrganizationsByClientAgreements(organizations: OrganizationWithDefaults[], agreements: ClientAgreement[]) {
  const organizationIds = collectTruthyIds(agreements, (agreement) => agreement.Agreement?.OrganizationId)

  return organizations.filter((organization) => organization.Id && organizationIds.has(organization.Id))
}

export function pickOrganizationsBySupplyAgreements(organizations: OrganizationWithDefaults[], agreements: SupplyOrganizationAgreement[]) {
  const organizationIds = collectTruthyIds(agreements, (agreement) => agreement.Organization?.Id)

  return organizations.filter((organization) => organization.Id && organizationIds.has(organization.Id))
}

export function selectPreferredOrganization(
  organizations: OrganizationWithDefaults[],
  selectedValue: string,
): OrganizationWithDefaults | null {
  return organizations.find(
    (organization) => getEntityValue(organization) === selectedValue,
  ) || organizations[0] || null
}

function collectTruthyIds<T>(items: T[], readId: (item: T) => number | undefined): Set<number> {
  const ids = new Set<number>()

  for (const item of items) {
    const id = readId(item)

    if (id) {
      ids.add(id)
    }
  }

  return ids
}

export function filterClientAgreementsByOrganization(agreements: ClientAgreement[], organization: Organization): ClientAgreement[] {
  return agreements.filter((agreement) => agreement.Agreement?.OrganizationId === organization.Id)
}

export function filterSupplyAgreementsByOrganization(
  agreements: SupplyOrganizationAgreement[],
  organization: Organization,
): SupplyOrganizationAgreement[] {
  return agreements.filter((agreement) => agreement.Organization?.Id === organization.Id)
}

export function selectDefaultClientAgreement(agreements: ClientAgreement[]): ClientAgreement | null {
  const agreementsWithDebt = agreements.filter((agreement) => (agreement.Agreement?.ClientInDebts || []).length > 0)

  return agreementsWithDebt.length === 1 ? agreementsWithDebt[0] : agreements[0] || null
}

export function collectClientDebts(client: Client | null, agreements: ClientAgreement[]): ClientInDebt[] {
  if (client?.ClientInDebts?.length) {
    return client.ClientInDebts
  }

  const debts: ClientInDebt[] = []

  for (const agreement of agreements) {
    for (const debt of agreement.Agreement?.ClientInDebts || []) {
      debts.push(debt)
    }
  }

  return debts
}

export function filterClientDebts(
  debts: ClientInDebt[],
  organization: Organization | null,
  clientAgreement: ClientAgreement | null,
): ClientInDebt[] {
  if (!organization || !clientAgreement?.Agreement) {
    return []
  }

  return debts.filter(
    (debt) => {
      if (debt.AgreementId !== clientAgreement.AgreementId) {
        return false
      }

      const debtOrganizationId =
        debt.Agreement?.OrganizationId ??
        debt.Agreement?.Organization?.Id

      return debtOrganizationId == null ||
        debtOrganizationId === organization.Id
    },
  )
}

export function selectDefaultRegister(
  paymentRegisters: PaymentRegister[],
  organization: OrganizationWithDefaults | Organization | null,
  registerType: PaymentRegisterType,
): PaymentRegister | null {
  const mainRegister = (organization as OrganizationWithDefaults | null)?.MainPaymentRegister
  let firstRegister: PaymentRegister | null = null

  for (const register of paymentRegisters) {
    if (!matchesRegister(register, organization, registerType)) {
      continue
    }

    if (!firstRegister) {
      firstRegister = register
    }

    if (register.NetUid && register.NetUid === mainRegister?.NetUid) {
      return register
    }
  }

  return firstRegister
}

export function matchesRegister(register: PaymentRegister, organization: OrganizationWithDefaults | Organization | null, registerType: PaymentRegisterType): boolean {
  if (Number(register.Type) !== registerType) {
    return false
  }

  if (!organization) {
    return true
  }

  return getEntityValue(register.Organization) === getEntityValue(organization) || register.OrganizationId === organization.Id
}

export function toEntityOptions<T extends NamedEntity>(entities: T[], getLabel: (entity: T) => string | undefined = getEntityName): SelectOption[] {
  const options: SelectOption[] = []

  for (const entity of entities) {
    const value = getEntityValue(entity)

    if (!value) {
      continue
    }

    options.push({
      label: getLabel(entity) || value,
      value,
    })
  }

  return options
}

export function toClientAgreementOptions(agreements: ClientAgreement[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const clientAgreement of agreements) {
    const agreement = clientAgreement.Agreement
    const currency = agreement?.Currency
    const value = getEntityValue(agreement)

    if (!value) {
      continue
    }

    options.push({
      label: joinTruthyParts([agreement?.Name || agreement?.Number || value, currency?.Code || currency?.Name]),
      value,
    })
  }

  return options
}

export function toSupplyAgreementOptions(agreements: SupplyOrganizationAgreement[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const agreement of agreements) {
    const currency = agreement.Currency
    const value = getEntityValue(agreement)

    if (!value) {
      continue
    }

    options.push({
      label: joinTruthyParts([agreement.Name || agreement.Number || value, currency?.Code || currency?.Name]),
      value,
    })
  }

  return options
}

export function toUniqueLabels<T extends NamedEntity>(entities: T[]): string[] {
  const labels: string[] = []
  const seenLabels = new Set<string>()

  for (const entity of entities) {
    const label = getEntityName(entity)

    if (!label || seenLabels.has(label)) {
      continue
    }

    seenLabels.add(label)
    labels.push(label)
  }

  return labels
}

export function includeEntity<T extends NamedEntity>(entities: T[], entity: T): T[] {
  const entityValue = getEntityValue(entity)

  if (!entityValue || entities.some((item) => getEntityValue(item) === entityValue)) {
    return entities
  }

  return [entity, ...entities]
}

export function getEntityValue(entity?: NamedEntity | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

export function getEntityName(entity?: NamedEntity | null): string {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code || entity?.Number || ''
}

export function currenciesMatch(
  left?: Currency | null,
  right?: Currency | null,
): boolean {
  if (!left || !right) {
    return false
  }

  if (left.Id && right.Id) {
    return left.Id === right.Id
  }

  if (left.NetUid && right.NetUid) {
    return left.NetUid === right.NetUid
  }

  return Boolean(
    left.Code &&
    right.Code &&
    left.Code.trim().toUpperCase() === right.Code.trim().toUpperCase(),
  )
}

function joinTruthyParts(parts: Array<string | null | undefined>, separator = ' '): string {
  const labels: string[] = []

  for (const part of parts) {
    if (part) {
      labels.push(part)
    }
  }

  return labels.join(separator)
}

export function getDebtDocumentNumber(debt: ClientInDebt): string {
  return debt.Sale?.SaleNumber?.Value || debt.ReSale?.SaleNumber?.Value || debt.Sale?.NetUid || debt.ReSale?.NetUid || ''
}

export function getDebtDate(debt: ClientInDebt): string | undefined {
  return debt.Sale?.ChangedToInvoice || debt.ReSale?.ChangedToInvoice || debt.Sale?.Created || debt.ReSale?.Created
}

export function readDebtTotal(debt: ClientInDebt): number {
  return debt.Debt?.Total || debt.Sale?.TotalAmount || debt.ReSale?.TotalAmount || 0
}

export function calculateVatAmount(amount: number, vatRate: number): number {
  if (!amount || !vatRate) {
    return 0
  }

  return Math.round((amount * vatRate * 100) / (100 + vatRate)) / 100
}

export function toIsoDateTime(dateValue: string, timeValue: string): string {
  return formatLocalInputDateTime(dateValue, timeValue || '00:00')
}

export function toTimeValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}

export function toNumber(value: string | number): number {
  const parsed = typeof value === 'number' ? value : Number(value.replace(',', '.'))

  return Number.isFinite(parsed) ? parsed : 0
}

export function formatMoney(value?: number): string {
  return typeof value === 'number' && Number.isFinite(value) ? moneyFormatter.format(value) : '—'
}

export function formatDate(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return dateTimeFormatter.format(date)
}
