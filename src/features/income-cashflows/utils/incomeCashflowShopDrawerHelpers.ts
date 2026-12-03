import { formatLocalDate, formatLocalInputDateTime } from '../../../shared/date/dateTime'
import type { DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { buildIncomeCashflowSaleTargets, getIncomeCashflowDebtTargetValue, selectIncomeCashflowDebtTargets } from '../incomeCashflowDebtTargets'
import { resolveIncomePaymentOrderType } from '../incomeCashflowMutationPolicy'
import { paymentAgreementWithoutDocumentaryRead, paymentClientWithoutDocumentaryRead } from '../incomeDocumentaryReadBoundary'
import type {
  Client,
  ClientAgreement,
  ClientInDebt,
  Currency,
  IncomePaymentOrder,
  NamedEntity,
  Organization,
  PaymentCurrencyRegister,
  PaymentMovement,
  PaymentRegister,
  RetailClient,
  Sale,
} from '../types'
import { IncomePaymentOperationType } from '../types'

export type FormState = {
  amount: number
  autoAllocate: boolean
  clientInvoiceSearch: string
  comment: string
  date: string
  exchangeRate: number
  isAccounting: boolean
  isManagementAccounting: boolean
  movementSearch: string
  organizationValue: string
  paymentRegisterValue: string
  retailClientSearch: string
  selectedAgreementValue: string
  selectedCurrencyValue: string
  selectedDebtValues: string[]
  selectedMovementValue: string
  selectedRetailClientValue: string
  selectedShopSaleValue: string
  time: string
}

export type ExchangeCalculationState = {
  key: string
  value: number
}

export type ApplyRetailAgreementsParams = {
  agreements: ClientAgreement[]
  amount?: number
  autoAllocate?: boolean
  paymentRegisters: PaymentRegister[]
  retailClient?: RetailClient | null
  sales: Sale[]
  selectedAgreementId?: string
  selectedSaleId?: string
}

export const SEARCH_DEBOUNCE_MS = 300
export const SHOP_DEBTS_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
} satisfies DataTableDefaultLayout

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
})

export type SelectOption = {
  label: string
  value: string
}

export type IncomeCashflowShopDrawerProps = {
  searchParams: URLSearchParams
  onClose: () => void
  onSaved: () => void
}

export function createInitialForm(queryAmount: number): FormState {
  const now = new Date()

  return {
    amount: queryAmount || 0,
    autoAllocate: false,
    clientInvoiceSearch: '',
    comment: '',
    date: formatLocalDate(now),
    exchangeRate: 0,
    isAccounting: false,
    isManagementAccounting: true,
    movementSearch: '',
    organizationValue: '',
    paymentRegisterValue: '',
    retailClientSearch: '',
    selectedAgreementValue: '',
    selectedCurrencyValue: '',
    selectedDebtValues: [],
    selectedMovementValue: '',
    selectedRetailClientValue: '',
    selectedShopSaleValue: '',
    time: toTimeValue(now),
  }
}

export function createExchangeCalculationKey({
  amount,
  exchangeRate,
  fromCurrencyId,
  toCurrencyId,
}: {
  amount: number
  exchangeRate: number
  fromCurrencyId?: number
  toCurrencyId?: number
}): string {
  return [amount, exchangeRate || 0, fromCurrencyId || 0, toCurrencyId || 0].join(':')
}

export function resolveCalculatedValue({
  amount,
  calculation,
  calculationKey,
  fromCurrencyId,
  toCurrencyId,
}: {
  amount: number
  calculation: ExchangeCalculationState | null
  calculationKey: string
  fromCurrencyId?: number
  toCurrencyId?: number
}): number {
  if (!amount || !fromCurrencyId || !toCurrencyId) {
    return 0
  }

  if (fromCurrencyId === toCurrencyId) {
    return amount
  }

  return calculation?.key === calculationKey ? calculation.value : 0
}

export function buildIncomePaymentOrder({
  activeMovement,
  debts,
  form,
  linkedSaleId,
  sales,
  selectedAgreement,
  selectedCurrency,
  selectedCurrencyRegister,
  selectedOrganization,
  selectedPaymentClient,
  selectedRegister,
}: {
  activeMovement: PaymentMovement
  debts: ClientInDebt[]
  form: FormState
  linkedSaleId: string
  sales: Sale[]
  selectedAgreement: ClientAgreement
  selectedCurrency: Currency
  selectedCurrencyRegister: PaymentCurrencyRegister
  selectedOrganization: Organization
  selectedPaymentClient: Client
  selectedRegister: PaymentRegister
}): IncomePaymentOrder {
  const selectedClientDebts = selectIncomeCashflowDebtTargets(
    debts,
    form.selectedDebtValues,
  )

  const selectedSaleTargets = buildIncomeCashflowSaleTargets(
    debts,
    form.selectedDebtValues,
  )
  const explicitSaleId = parsePositiveEntityId(
    form.selectedShopSaleValue || linkedSaleId,
  )
  const explicitSale = explicitSaleId == null
    ? null
    : sales.find((sale) => sale.Id === explicitSaleId) || null

  return {
    Amount: form.amount,
    ArrivalNumber: form.clientInvoiceSearch.trim() || getSaleDocumentNumber(explicitSale),
    Client: {
      ...paymentClientWithoutDocumentaryRead(selectedPaymentClient),
      ClientAgreements: [paymentAgreementWithoutDocumentaryRead(selectedAgreement)],
      ClientInDebts: selectedClientDebts,
    },
    ClientAgreement: paymentAgreementWithoutDocumentaryRead(selectedAgreement),
    Comment: form.comment.trim(),
    Currency: selectedCurrency,
    ExchangeRate:
      !currenciesMatch(selectedCurrency, selectedAgreement.Agreement?.Currency)
      && form.exchangeRate > 0
        ? form.exchangeRate
        : undefined,
    FromDate: toIsoDateTime(form.date, form.time),
    IncomePaymentOrderType: resolveIncomePaymentOrderType(
      selectedRegister.Type,
    ),
    IncomePaymentOrderSales: selectedSaleTargets.length > 0
      ? selectedSaleTargets
      : explicitSaleId == null
        ? []
        : [{ SaleId: explicitSaleId }],
    IsAccounting: form.isAccounting,
    IsManagementAccounting: form.isManagementAccounting,
    OperationType: IncomePaymentOperationType.ClientPayment,
    Organization: selectedOrganization,
    PaymentCurrencyRegister: selectedCurrencyRegister,
    PaymentMovementOperation: {
      PaymentMovement: activeMovement,
    },
    PaymentRegister: selectedRegister,
  }
}

export function validateForm({
  activeMovement,
  amount,
  selectedAgreement,
  selectedCurrency,
  selectedCurrencyRegister,
  selectedOrganization,
  selectedPaymentClient,
  selectedRegister,
  t,
}: {
  activeMovement: PaymentMovement | null
  amount: number
  selectedAgreement: ClientAgreement | null
  selectedCurrency: Currency | null
  selectedCurrencyRegister: PaymentCurrencyRegister | null
  selectedOrganization: Organization | null
  selectedPaymentClient: Client | null
  selectedRegister: PaymentRegister | null
  t: (value: string) => string
}): string | null {
  if (!amount || amount <= 0) {
    return t('Сума має бути більшою за нуль')
  }

  if (!selectedPaymentClient) {
    return t('Оберіть retail-клієнта')
  }

  if (!selectedAgreement?.Agreement) {
    return t('Оберіть договір')
  }

  if (!selectedOrganization) {
    return t('Оберіть організацію')
  }

  if (!selectedRegister) {
    return t('Оберіть касу або рахунок')
  }

  if (!selectedCurrency || !selectedCurrencyRegister) {
    return t('Оберіть валюту')
  }

  if (!activeMovement) {
    return t('Оберіть статтю руху коштів')
  }

  return null
}

export function validateDebtSelection({
  autoAllocate,
  linkedSaleId,
  selectedDebtValues,
  selectedShopSaleValue,
  t,
  visibleDebts,
}: {
  autoAllocate: boolean
  linkedSaleId: string
  selectedDebtValues: string[]
  selectedShopSaleValue: string
  t: (value: string) => string
  visibleDebts: ClientInDebt[]
}): string | null {
  if (
    parsePositiveEntityId(selectedShopSaleValue) != null ||
    parsePositiveEntityId(linkedSaleId) != null
  ) {
    return null
  }

  if (!selectedDebtValues.length) {
    return autoAllocate
      ? t('Оберіть рахунок для автоматичного рознесення')
      : visibleDebts.length
        ? t('Оберіть продаж магазину або рахунок для оплати')
        : t('Оберіть продаж магазину для оплати')
  }

  const visibleDebtValues = new Set(
    visibleDebts.map(getIncomeCashflowDebtTargetValue),
  )

  return selectedDebtValues.some((value) => visibleDebtValues.has(value))
    ? null
    : t('Оберіть рахунок для оплати')
}

export function matchesClientAgreementRouteId(
  agreement: ClientAgreement | null,
  routeAgreementId: string,
): boolean {
  if (!agreement || !routeAgreementId) {
    return false
  }

  return String(agreement.Id || '') === routeAgreementId ||
    String(agreement.AgreementId || '') === routeAgreementId ||
    getEntityValue(agreement.Agreement) === routeAgreementId
}

export function parsePositiveEntityId(value: string): number | null {
  const id = Number(value)

  return Number.isSafeInteger(id) && id > 0 ? id : null
}

export function validateClientInvoiceSelection({
  clientInvoiceSearch,
  selectedDebtValues,
  t,
}: {
  clientInvoiceSearch: string
  selectedDebtValues: string[]
  t: (value: string) => string
}): string | null {
  return clientInvoiceSearch.trim() && !selectedDebtValues.length
    ? t('Оберіть рахунок клієнта зі списку')
    : null
}

export function collectOrganizations(agreements: ClientAgreement[]): Organization[] {
  const organizations = new Map<string, Organization>()

  agreements.forEach((clientAgreement) => {
    const organization = clientAgreement.Agreement?.Organization
    const value = getEntityValue(organization)

    if (organization && value && !organizations.has(value)) {
      organizations.set(value, organization)
    }
  })

  return Array.from(organizations.values())
}

export function filterClientAgreementsByOrganization(agreements: ClientAgreement[], organization: Organization): ClientAgreement[] {
  return agreements.filter(
    (agreement) =>
      agreement.Agreement?.OrganizationId === organization.Id ||
      getEntityValue(agreement.Agreement?.Organization) === getEntityValue(organization),
  )
}

export function selectClientAgreement(
  agreements: ClientAgreement[],
  selectedAgreementId?: string,
  selectedSaleId?: string,
): ClientAgreement | null {
  if (selectedAgreementId) {
    const agreement = agreements.find(
      (item) =>
        String(item.Id || '') === selectedAgreementId ||
        String(item.AgreementId || '') === selectedAgreementId ||
        getEntityValue(item.Agreement) === selectedAgreementId,
    )

    if (agreement) {
      return agreement
    }
  }

  if (selectedSaleId) {
    const agreement = agreements.find((item) =>
      (item.Agreement?.ClientInDebts || []).some((debt) => matchesDebtSaleId(debt, selectedSaleId)),
    )

    if (agreement) {
      return agreement
    }
  }

  return selectDefaultClientAgreement(agreements)
}

export function selectDefaultClientAgreement(agreements: ClientAgreement[]): ClientAgreement | null {
  return agreements[0] || null
}

export function readPaymentClient(agreement: ClientAgreement | null, retailClient?: RetailClient | null): Client | null {
  return agreement?.Client || agreement?.Agreement?.Client || retailClient?.Client || null
}

export function collectClientDebts(client: Client | null, agreements: ClientAgreement[]): ClientInDebt[] {
  if (client?.ClientInDebts?.length) {
    return client.ClientInDebts
  }

  return agreements.flatMap((agreement) => agreement.Agreement?.ClientInDebts || [])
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
    (debt) =>
      debt.AgreementId === clientAgreement.AgreementId &&
      (!debt.Agreement ||
        debt.Agreement.OrganizationId === organization.Id ||
        getEntityValue(debt.Agreement.Organization) === getEntityValue(organization)),
  )
}

export function selectDefaultRegister(paymentRegisters: PaymentRegister[], organization: Organization | null, preferMain: boolean): PaymentRegister | null {
  const organizationRegisters = paymentRegisters.filter((register) => matchesRegister(register, organization))
  const mainRegister = preferMain ? organizationRegisters.find((register) => register.IsMain) : null

  return mainRegister || organizationRegisters[0] || null
}

export function matchesRegister(register: PaymentRegister, organization: Organization | null): boolean {
  if (!organization) {
    return true
  }

  return getEntityValue(register.Organization) === getEntityValue(organization) || register.OrganizationId === organization.Id
}

export function matchesDebtSaleId(debt: ClientInDebt, saleId: string): boolean {
  return String(debt.SaleId || debt.Sale?.Id || debt.ReSaleId || debt.ReSale?.Id || '') === saleId
}

export function getDebtValuesBySaleId(debts: ClientInDebt[], saleId: string): string[] {
  const values: string[] = []

  for (const debt of debts) {
    if (matchesDebtSaleId(debt, saleId)) {
      values.push(getIncomeCashflowDebtTargetValue(debt))
    }
  }

  return values
}

export function toEntityOptions<T extends NamedEntity>(entities: T[], getLabel: (entity: T) => string | undefined = getEntityName): SelectOption[] {
  const options: SelectOption[] = []

  for (const entity of entities) {
    const value = getEntityValue(entity)

    if (value) {
      options.push({
        label: getLabel(entity) || value,
        value,
      })
    }
  }

  return options
}

export function toCurrencyOptions(register?: PaymentRegister | null): SelectOption[] {
  const options: SelectOption[] = []

  for (const currencyRegister of register?.PaymentCurrencyRegisters || []) {
    const currency = currencyRegister.Currency
    const value = getEntityValue(currency)

    if (value) {
      const balance = typeof currencyRegister.Amount === 'number' ? ` (${moneyFormatter.format(currencyRegister.Amount)})` : ''

      options.push({
        label: `${currency?.Code || currency?.Name || value}${balance}`,
        value,
      })
    }
  }

  return options
}

export function toClientAgreementOptions(agreements: ClientAgreement[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const clientAgreement of agreements) {
    const agreement = clientAgreement.Agreement
    const currency = agreement?.Currency
    const value = getEntityValue(agreement)

    if (value) {
      options.push({
        label: joinTruthyParts(agreement?.Name || agreement?.Number || value, currency?.Code || currency?.Name),
        value,
      })
    }
  }

  return options
}

export function toRetailClientLabels(clients: RetailClient[]): string[] {
  const labels: string[] = []
  const seenLabels = new Set<string>()

  for (const client of clients) {
    appendUniqueTruthyLabel(labels, seenLabels, getRetailClientLabel(client))
  }

  return labels
}

export function toClientInvoiceOptions(debts: ClientInDebt[]): SelectOption[] {
  const options: SelectOption[] = []

  for (const debt of debts) {
    const label = getDebtDocumentNumber(debt)
    const value = getIncomeCashflowDebtTargetValue(debt)

    if (label && value) {
      options.push({ label, value })
    }
  }

  return options
}

export function filterUnallocatedShopSales(
  sales: Sale[],
  clientAgreement: ClientAgreement | null,
  debts: ClientInDebt[],
): Sale[] {
  if (!clientAgreement?.Id) {
    return []
  }

  const debtSaleIds = new Set(
    debts.flatMap((debt) => {
      const saleId = debt.SaleId || debt.Sale?.Id
      const outstandingCents = Math.round(readDebtTotal(debt) * 100)

      return saleId && outstandingCents !== 0 ? [saleId] : []
    }),
  )

  return sales.filter((sale) => {
    const lifeCycle = String(sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? '').toLowerCase()
    const saleAgreementId = sale.ClientAgreementId || sale.ClientAgreement?.Id
    const receiptAmount = sale.RetailPaidAmountUah || 0
    const outstandingAmount = getShopSaleOutstandingAmount(sale)

    return Boolean(
      sale.Id &&
      !sale.Deleted &&
      saleAgreementId === clientAgreement.Id &&
      (lifeCycle === '0' || lifeCycle === 'new') &&
      receiptAmount > 0 &&
      outstandingAmount > 0 &&
      !debtSaleIds.has(sale.Id),
    )
  })
}

export function toShopSaleOptions(sales: Sale[]): SelectOption[] {
  return sales.flatMap((sale) => {
    if (!sale.Id) {
      return []
    }

    const number = getSaleDocumentNumber(sale) || `#${sale.Id}`
    const date = formatDate(sale.Created)
    const outstanding = getShopSaleOutstandingAmount(sale)
    const details = [
      date,
      outstanding > 0 ? `${formatMoney(outstanding)} UAH` : '',
    ].filter(Boolean)

    return [{
      label: details.length ? `${number} · ${details.join(' · ')}` : number,
      value: String(sale.Id),
    }]
  })
}

export function toUniqueLabels<T extends NamedEntity>(entities: T[]): string[] {
  const labels: string[] = []
  const seenLabels = new Set<string>()

  for (const entity of entities) {
    appendUniqueTruthyLabel(labels, seenLabels, getEntityName(entity))
  }

  return labels
}

function appendUniqueTruthyLabel(labels: string[], seenLabels: Set<string>, label: string): void {
  if (label && !seenLabels.has(label)) {
    seenLabels.add(label)
    labels.push(label)
  }
}

function joinTruthyParts(...parts: Array<string | undefined>): string {
  const labels: string[] = []

  for (const part of parts) {
    if (part) {
      labels.push(part)
    }
  }

  return labels.join(' ')
}

export function includeEntity<T extends NamedEntity>(entities: T[], entity: T): T[] {
  const entityValue = getEntityValue(entity)

  if (!entityValue || entities.some((item) => getEntityValue(item) === entityValue)) {
    return entities
  }

  return [entity, ...entities]
}

export function getRetailClientLabel(client?: RetailClient | null): string {
  if (!client) {
    return ''
  }

  return joinTruthyParts(client.Name || client.FullName || getEntityName(client), client.PhoneNumber || '')
}

export function getEntityValue(entity?: NamedEntity | null): string {
  return String(entity?.NetUid || entity?.Id || '')
}

export function getEntityName(entity?: NamedEntity | null): string {
  return joinTruthyParts(entity?.FirstName || '', entity?.LastName || '') || entity?.FullName || entity?.Name || entity?.OperationName || entity?.Code || entity?.Number || ''
}

export function getDebtDocumentNumber(debt: ClientInDebt): string {
  return debt.Sale?.SaleNumber?.Value || debt.ReSale?.SaleNumber?.Value || debt.Sale?.NetUid || debt.ReSale?.NetUid || ''
}

export function getSaleDocumentNumber(sale?: Sale | null): string {
  return sale?.SaleNumber?.Value || sale?.NetUid || ''
}

export function getShopSaleOutstandingAmount(sale: Sale): number {
  const total = sale.Order?.TotalAmountLocal ||
    sale.TotalAmountLocal ||
    sale.Order?.TotalAmount ||
    sale.TotalAmount ||
    0
  const receiptAmount = sale.RetailPaidAmountUah || 0
  const accountingAmount = sale.RetailAccountingPaidAmountUah || 0

  if (
    !Number.isFinite(total) ||
    total <= 0 ||
    !Number.isFinite(receiptAmount) ||
    receiptAmount < 0 ||
    !Number.isFinite(accountingAmount) ||
    accountingAmount < 0
  ) {
    return 0
  }

  const outstandingCents = Math.round(total * 100) -
    Math.round(receiptAmount * 100) -
    Math.round(accountingAmount * 100)

  return Math.max(0, outstandingCents) / 100
}

export function getDebtDate(debt: ClientInDebt): string | undefined {
  return debt.Sale?.ChangedToInvoice || debt.ReSale?.ChangedToInvoice || debt.Sale?.Created || debt.ReSale?.Created
}

export function readDebtTotal(debt: ClientInDebt): number {
  return debt.Debt?.Total ?? debt.Sale?.TotalAmount ?? debt.ReSale?.TotalAmount ?? 0
}

export function currenciesMatch(first?: Currency | null, second?: Currency | null): boolean {
  const firstValue = getEntityValue(first)
  const secondValue = getEntityValue(second)

  return Boolean(firstValue && secondValue && firstValue === secondValue)
}

export function formatMoney(value?: number): string {
  return moneyFormatter.format(value || 0)
}

export function formatDate(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date)
}

export function toIsoDateTime(dateValue: string, timeValue: string): string {
  return formatLocalInputDateTime(dateValue, timeValue || '00:00')
}

export function toTimeValue(date: Date): string {
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${hours}:${minutes}`
}

export function toNumber(value: string | number | null): number {
  if (value == null) {
    return 0
  }

  const parsed = typeof value === 'number' ? value : Number(value.replace(',', '.'))

  return Number.isFinite(parsed) ? parsed : 0
}
