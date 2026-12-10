import { Alert, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { CircleAlert, Share2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import {
  DocumentDetailLayout,
  DocumentDetailRow,
  DocumentDetailSection,
  DocumentDetailSummary,
} from '../../../shared/ui/document-detail/DocumentDetail'
import { CREATE_ACTION_COLOR } from '../../../shared/ui/page-header-actions/PageHeaderActions'
import { TableChip } from '../../../shared/ui/TableChip'
import { getAccountingCashFlowRecordPaymentStatus } from '../../accounting-cash-flow/accountingCashFlowPaymentStatus'
import {
  getActiveIncomeAssignedPaymentOrders,
  getIncomeAssignedOutcome,
  getIncomeDocumentStructureOutcomeToCalculate,
  getOutcomeOrderKey,
  hasIncomeDocumentStructure,
  INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE,
  isClientPaymentReassignable,
  type IncomeDocumentStructureCalculationState,
} from '../incomeDocumentStructureHelpers'
import { incomePaymentAllocationView } from '../incomePaymentAllocationSummary'
import { getIncomeCancelUnavailableReason } from '../incomeCashflowMutationPolicy'
import '../pages/income-cashflow-detail.css'
import {
  PaymentRegisterType,
  type AssignedPaymentOrder,
  type IncomeCashflowRow,
  type IncomePaymentOrder,
  type IncomePaymentOrderSale,
  type NamedEntity,
  type OutcomePaymentOrder,
} from '../types'

const dateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'short',
})

const moneyFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})

export function IncomeCashflowDetailDrawer({
  error = null,
  isLoading = false,
  opened,
  row,
  structureCalculation = INCOME_DOCUMENT_STRUCTURE_CALCULATION_IDLE,
  onClose,
  onCancel,
  onReassign,
}: {
  error?: string | null
  isLoading?: boolean
  opened?: boolean
  row: IncomeCashflowRow | null
  structureCalculation?: IncomeDocumentStructureCalculationState
  onClose: () => void
  onCancel?: (row: IncomeCashflowRow) => void
  onReassign?: (row: IncomeCashflowRow) => void
}) {
  const { t } = useI18n()
  const isOpened = opened ?? Boolean(row)

  if (!isOpened && !row && !isLoading && !error) {
    return null
  }

  const income = row?.income
  const cancelReason = onCancel && income ? getIncomeCancelUnavailableReason(income, t) : null
  const currency = income?.Currency?.Code || income?.Currency?.Name || '—'
  const registerType = income?.PaymentRegister?.Type
  const registerKind = registerType === PaymentRegisterType.Cash ? t('Каса')
    : registerType === PaymentRegisterType.Bank ? t('Банк')
    : registerType === PaymentRegisterType.Card ? t('Картка') : null

  return (
    <AppDrawer
      opened={isOpened}
      padding="md"
      classNames={{ title: 'income-cashflow-view__sheet-title' }}
      size="wide"
      title={
        <span className="income-cashflow-view__header">
          <span>{getIncomePaymentOrderTitle(income, t)}{income?.Number ? ` · ${income.Number}` : ''}</span>
          {row && onCancel && (
            <Button
              color="red"
              size="xs"
              variant="light"
              disabled={Boolean(cancelReason)}
              title={cancelReason ?? undefined}
              onClick={() => onCancel(row)}
            >
              {t('Скасувати')}
            </Button>
          )}
          {row && income && onReassign && isClientPaymentReassignable(income) && (
            <Button
              color={CREATE_ACTION_COLOR}
              leftSection={<Share2 size={16} />}
              size="xs"
              variant="filled"
              onClick={() => onReassign(row)}
            >
              {t('Переназначити клієнта')}
            </Button>
          )}
        </span>
      }
      onClose={onClose}
    >
      {isLoading ? (
        <Stack align="center" justify="center" mih={220}>
          <Text c="dimmed" size="sm">
            {t('Завантаження деталей прибуткового ордера')}
          </Text>
        </Stack>
      ) : error ? (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      ) : row && income ? (
        <div className="income-cashflow-view">
          <DocumentDetailLayout
            variant="inventory"
            summary={
              <DocumentDetailSummary
                variant="inventory"
                eyebrow={getIncomePaymentOrderTitle(income, t)}
                title={displayValue(income.Number)}
                status={income.IsCanceled ? <TableChip tone="danger" value={t('Скасовано')} /> : undefined}
                meta={
                  <>
                    <span className="income-cashflow-view__date">{formatDateTime(income.FromDate)}</span>
                    {registerKind && <TableChip value={registerKind} />}
                    {income.IsAccounting && <TableChip tone="success" value={t('Бухгалтерський')} />}
                    {income.IsManagementAccounting && <TableChip tone="success" value={t('Управлінський')} />}
                    <span className="income-cashflow-view__payer">
                      {displayValue(income.Colleague && (income.AssignedPaymentOrders?.length || 0) > 0
                        ? joinTruthyParts(row.payer, t('Повернення')) : row.payer)}
                    </span>
                  </>
                }
                metrics={
                  <>
                    <IncomeDetailMetric label={t('Сума')} currency={currency} value={formatMoney(income.Amount)} />
                    <IncomeDetailMetric label={t('Сума в EUR (управлінська)')} currency="EUR" value={hasNumber(income.ManagementEuroAmount) ? formatMoney(income.ManagementEuroAmount) : hasNumber(income.EuroAmount) ? formatMoney(income.EuroAmount) : '—'} />
                    <IncomeDetailMetric label={t('Сума в EUR (по взаєморозрахунках)')} currency="EUR" value={hasNumber(income.EuroAmount) ? formatMoney(income.EuroAmount) : '—'} />
                    <IncomeDetailMetric label={`${t('ПДВ')} · ${hasNumber(income.VatPercent) ? income.VatPercent : 0}%`} currency={currency} value={hasNumber(income.VAT) ? formatMoney(income.VAT) : '—'} />
                  </>
                }
              />
            }
          >
            <div className="income-cashflow-view__metadata">
              <DocumentDetailSection title={t('Платіж')} stacked>
                <IncomeDetailField label={t('Тип операції')} value={displayValue(row.operationType)} />
                <IncomeDetailField label={t('Стаття руху')} value={displayValue(row.paymentMovement)} />
                <IncomeDetailField label={t('Рахунок')} value={displayValue(row.paymentRegister)} />
                <IncomeDetailField label={t('Призначення платежу')} value={displayValue(income.PaymentPurpose)} />
                <IncomeDetailField label={t('Вхідний номер')} mono value={displayValue(income.ArrivalNumber)} />
              </DocumentDetailSection>
              <DocumentDetailSection title={t('Облік')} stacked>
                <IncomeDetailField chip="product" label={t('Організація')} value={displayValue(row.organization)} />
                <IncomeDetailField chip="warning" label={t('Відповідальний')} value={displayValue(row.responsible)} />
                <IncomeDetailField chip="neutral" label={t('Договір')} value={displayValue(getIncomeAgreementName(income))} />
                <IncomeDetailField label={t('Курс')} mono value={displayValue(income.ExchangeRate)} />
                {hasNumber(income.AgreementExchangedAmount) && (
                  <DocumentDetailRow label={t('Сума у валюті договору')} value={
                    <IncomeDetailAmount value={formatMoney(income.AgreementExchangedAmount)} currency={income.ClientAgreement?.Agreement?.Currency?.Code || income.ClientAgreement?.Agreement?.Currency?.Name || income.OrganizationClientAgreement?.Currency?.Code || income.OrganizationClientAgreement?.Currency?.Name} />
                  } />
                )}
              </DocumentDetailSection>
            </div>
            {income.Comment ? (
              <DocumentDetailSection title={t('Коментар')} stacked>
                <Text className="income-cashflow-view__comment" size="sm">{income.Comment}</Text>
              </DocumentDetailSection>
            ) : null}
            <IncomeOrderSalesSection income={income} />
            {hasIncomeDocumentStructure(income) && <IncomeDocumentStructure income={income} structureCalculation={structureCalculation} />}
          </DocumentDetailLayout>
        </div>
      ) : null}
    </AppDrawer>
  )
}

function IncomeDetailAmount({ currency, value }: { currency?: string; value: string }) {
  if (!value) return null
  return <span className="income-cashflow-view__amount">
    <span className="app-money">{value}</span>
    {currency && <TableChip tone="source" value={currency} />}
  </span>
}

function IncomeDetailMetric({ currency, label, value }: { currency: string; label: string; value: string }) {
  return <div className="income-cashflow-view__metric">
    <span>{label}</span>
    <IncomeDetailAmount currency={currency} value={value} />
  </div>
}

function IncomeDetailField({ label, mono, value, chip }: {
  label: string
  mono?: boolean
  value: string
  chip?: 'neutral' | 'product' | 'warning'
}) {
  if (!value.trim() || value === '—' || value === '-') return null
  return <DocumentDetailRow label={label} mono={mono} value={chip ? <TableChip tone={chip} value={value} /> : value} />
}

function IncomeOrderSalesSection({ income }: { income: IncomePaymentOrder }) {
  const { t } = useI18n()
  const sales = income.IncomePaymentOrderSales ?? []
  const view = incomePaymentAllocationView(income)
  if (!view.applicable) return null
  const summary = view.summary
  return (
    <DocumentDetailSection title={t('Рахунки та продажі')} subtitle={sales.length} stacked>
      {summary ? <>
        <DocumentDetailRow label={t('Розподілено у валюті платежу')} value={<IncomeDetailAmount currency={summary.PaymentCurrencyCode} value={formatMoney(summary.AllocatedPaymentAmount!)} />} />
        <DocumentDetailRow label={t('Розподілено в EUR')} value={<IncomeDetailAmount currency={summary.AccountingBaseCurrencyCode} value={formatMoney(summary.AllocatedAccountingBaseAmount!)} />} />
        <DocumentDetailRow label={t('Нерозподілено')} value={<IncomeDetailAmount currency={summary.PaymentCurrencyCode} value={formatMoney(summary.UnallocatedPaymentAmount!)} />} />
        {summary.UnallocatedPaymentAmount! > 0 && <Text size="sm">{t('Нерозподілена сума не прив’язана до продажів.')}</Text>}
      </> : <>
        {income.IncomePaymentOrderSales?.length === 0 && <Text size="sm">{t('Прив’язаних рахунків і продажів немає.')}</Text>}
        <Alert color="yellow">{t('Суми розподілу не підтверджені. Нерозподілений залишок не визначено.')}</Alert>
      </>}
      {sales.length > 0 && <div className="income-cashflow-view__table-scroll" role="region" aria-label={t('Рахунки та продажі')} tabIndex={0}>
        <table className="app-static-table">
          <thead><tr>
            <th>{t('Тип')}</th><th>{t('Номер рахунку')}</th><th>{t('Дата')}</th>
            <th className="app-table-cell-number">{t('Розподілено у валюті платежу')}</th>
            <th className="app-table-cell-number">{t('Розподілено в EUR')}</th><th>{t('Оплата')}</th>
          </tr></thead>
          <tbody>{sales.map((sale, index) => {
            const document = sale.Sale || sale.ReSale || null
            const proof = view.allocation(sale)
            return <tr key={getIncomeOrderSaleKey(sale, index)}>
              <td>{sale.ReSale ? t('Ресейл') : t('Продаж')}</td>
              <td><TableChip tone="document" value={document?.SaleNumber?.Value} /></td>
              <td className="income-cashflow-view__date">{formatDateTime(sale.Created || document?.Created)}</td>
              <td className="app-table-cell-number">{proof ? <IncomeDetailAmount value={formatMoney(proof.PaymentAmount!)} currency={summary!.PaymentCurrencyCode} /> : t('Не визначено')}</td>
              <td className="app-table-cell-number">{proof ? <IncomeDetailAmount value={formatMoney(proof.AccountingBaseAmount!)} currency={summary!.AccountingBaseCurrencyCode} /> : t('Не визначено')}</td>
              <td><IncomePaymentStatusBadge value={document} /></td>
            </tr>
          })}</tbody>
        </table>
      </div>}
    </DocumentDetailSection>
  )
}

function IncomePaymentStatusBadge({ value }: { value: unknown }) {
  const { t } = useI18n()
  const status = getAccountingCashFlowRecordPaymentStatus(value)

  if (!status) return null

  const tone = status.kind === 'paid' ? 'success'
    : status.kind === 'unpaid' ? 'danger'
    : status.kind === 'partial' ? 'warning' : 'neutral'

  return <TableChip tone={tone} value={t(status.label)} />
}

function IncomeDocumentStructure({
  income,
  structureCalculation,
}: {
  income: IncomePaymentOrder
  structureCalculation: IncomeDocumentStructureCalculationState
}) {
  const { t } = useI18n()
  const rootAssignedOrder = income.RootAssignedPaymentOrder && !income.RootAssignedPaymentOrder.Deleted
    ? income.RootAssignedPaymentOrder
    : null
  const assignedOrders = getActiveIncomeAssignedPaymentOrders(income.AssignedPaymentOrders)
  const outcomeToCalculate = getIncomeDocumentStructureOutcomeToCalculate(income)
  const calculatedOutcomeKey = getOutcomeOrderKey(outcomeToCalculate)
  const calculatedTotal = structureCalculation.calculatedOutcome?.Amount
  const getCalculatedTotalForAssignedOrder = (assignedOrder: AssignedPaymentOrder): number | undefined =>
    calculatedOutcomeKey && getOutcomeOrderKey(getIncomeAssignedOutcome(assignedOrder)) === calculatedOutcomeKey
      ? calculatedTotal
      : undefined

  return (
    <DocumentDetailSection title={t('Структура документів')} stacked>
      {structureCalculation.isCalculating && (
        <Alert color="gray" variant="light">
          {t('Перерахунок структури документів...')}
        </Alert>
      )}

      {structureCalculation.error && (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {structureCalculation.error}
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm" verticalSpacing="xs">
        <DetailItem label={t('Прибутковий ордер')} value={<TableChip tone="document" value={income.Number} />} />
        <DetailItem label={t('Дата')} mono value={formatDateTime(income.FromDate)} />
        <DetailItem label={t('Сума')} mono value={<IncomeDetailAmount value={hasNumber(income.Amount) ? formatMoney(income.Amount) : ''} currency={income.Currency?.Code || income.Currency?.Name} />} />
        <DetailItem
          label={t('Перерахована сума')}
          mono
          value={hasNumber(calculatedTotal) ? <IncomeDetailAmount value={formatMoney(calculatedTotal)} currency={getOutcomeCurrency(outcomeToCalculate)} /> : displayValue(undefined)}
        />
        <DetailItem label={t('Платник')} value={displayValue(getIncomePayerName(income))} />
      </SimpleGrid>

      {rootAssignedOrder && (
        <IncomeAssignedPaymentOrderBlock
          assignedOrder={rootAssignedOrder}
          calculatedTotal={getCalculatedTotalForAssignedOrder(rootAssignedOrder)}
          title={t('Кореневий документ')}
        />
      )}

      {assignedOrders.length > 0 ? (
        assignedOrders.map((assignedOrder, index) => (
          <IncomeAssignedPaymentOrderBlock
            key={getAssignedKey(assignedOrder, index)}
            assignedOrder={assignedOrder}
            calculatedTotal={getCalculatedTotalForAssignedOrder(assignedOrder)}
            title={`${t('Пов’язаний документ')} ${index + 1}`}
          />
        ))
      ) : !rootAssignedOrder ? (
        <Text c="dimmed" size="sm">
          {t('Структура документів відсутня')}
        </Text>
      ) : null}
    </DocumentDetailSection>
  )
}

function IncomeAssignedPaymentOrderBlock({
  assignedOrder,
  calculatedTotal,
  title,
}: {
  assignedOrder: AssignedPaymentOrder
  calculatedTotal?: number
  title: string
}) {
  const { t } = useI18n()
  const outcome = getIncomeAssignedOutcome(assignedOrder)

  return (
    <Stack gap="xs">
      <Text className="income-cashflow-view__related-title">{title}</Text>
      <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm" verticalSpacing="xs">
        <DetailItem label={t('Номер зв’язки')} value={<TableChip tone="document" value={assignedOrder.Number} />} />
        <DetailItem label={t('Сума зв’язки')} mono value={formatMoney(assignedOrder.Amount)} />
        <DetailItem
          label={t('Сума авансового звіту')}
          mono
          value={hasNumber(calculatedTotal) ? <IncomeDetailAmount value={formatMoney(calculatedTotal)} currency={getOutcomeCurrency(outcome)} /> : displayValue(undefined)}
        />
      </SimpleGrid>

      {outcome ? (
        <IncomeAssignedOutcomeOrderView order={outcome} />
      ) : (
        <Text c="dimmed" size="sm">
          {t('Пов’язаний видатковий документ не завантажено')}
        </Text>
      )}
    </Stack>
  )
}

function IncomeAssignedOutcomeOrderView({ order }: { order: OutcomePaymentOrder }) {
  const { t } = useI18n()

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="sm" verticalSpacing="xs">
      <DetailItem label={t('Документ')} value={getOutcomePaymentOrderTypeLabel(order, t)} />
      <DetailItem label={t('Номер')} value={<TableChip tone="document" value={order.Number || order.CustomNumber || order.AdvanceNumber} />} />
      <DetailItem label={t('Авансовий звіт')} value={<TableChip tone="document" value={order.AdvanceNumber} />} />
      <DetailItem label={t('Дата')} mono value={formatDateTime(order.FromDate)} />
      <DetailItem label={t('Сума')} mono value={<IncomeDetailAmount value={hasNumber(order.Amount) ? formatMoney(order.Amount) : ''} currency={getOutcomeCurrency(order)} />} />
      <DetailItem label={t('Отримувач')} value={displayValue(getOutcomePayedTo(order))} />
    </SimpleGrid>
  )
}

function DetailItem({ label, mono, value }: { label: string; mono?: boolean; value: ReactNode }) {
  return <DocumentDetailRow label={label} mono={mono} value={value} />
}

function getIncomePayerName(income: IncomePaymentOrder): string | undefined {
  if (income.Client) {
    return getEntityName(income.Client)
  }

  if (income.Colleague) {
    return joinTruthyParts(income.Colleague.FirstName, income.Colleague.LastName) || getEntityName(income.Colleague)
  }

  return getEntityName(income.SupplyOrganization)
}

function getIncomeAgreementName(income: IncomePaymentOrder): string | undefined {
  const clientAgreement = income.ClientAgreement?.Agreement

  if (clientAgreement) {
    return joinTruthyParts(clientAgreement.Name || clientAgreement.Number, clientAgreement.Currency?.Code || clientAgreement.Currency?.Name)
  }

  const supplyAgreement = income.SupplyOrganizationAgreement

  if (supplyAgreement) {
    return joinTruthyParts(supplyAgreement.Name || supplyAgreement.Number, supplyAgreement.Currency?.Code || supplyAgreement.Currency?.Name)
  }

  return undefined
}

function getIncomePaymentOrderTitle(income: IncomePaymentOrder | undefined, t: (value: string) => string): string {
  const registerType = income?.PaymentRegister?.Type

  if (registerType === PaymentRegisterType.Cash) {
    return t('Прибутковий касовий ордер')
  }

  if (registerType === PaymentRegisterType.Bank) {
    return t('Прибутковий банківський ордер')
  }

  if (registerType === PaymentRegisterType.Card) {
    return t('Прибутковий картковий ордер')
  }

  return t('Прибутковий ордер')
}

function getOutcomePaymentOrderTypeLabel(order: OutcomePaymentOrder, t: (value: string) => string): string {
  if (order.IsUnderReport) {
    return t('Авансовий звіт')
  }

  const registerType = order.PaymentCurrencyRegister?.PaymentRegister?.Type ?? order.PaymentRegister?.Type

  if (registerType === PaymentRegisterType.Cash) {
    return t('Видатковий касовий ордер')
  }

  if (registerType === PaymentRegisterType.Bank) {
    return t('Видатковий банківський ордер')
  }

  if (registerType === PaymentRegisterType.Card) {
    return t('Видатковий картковий ордер')
  }

  return order.OperationTypeName || t('Видатковий ордер')
}

function getOutcomeCurrency(order: OutcomePaymentOrder | null): string | undefined {
  return order?.PaymentCurrencyRegister?.Currency?.Code
    || order?.PaymentCurrencyRegister?.Currency?.Name
}

function getOutcomePayedTo(order: OutcomePaymentOrder): string | undefined {
  return getEntityName(order.Client)
    || getPersonFullName(order.Colleague)
    || getOrganizationDisplayName(order.Organization)
    || getEntityName(order.User)
}

function getPersonFullName(person?: NamedEntity | null): string | undefined {
  return joinTruthyParts(person?.FirstName, person?.LastName, person?.MiddleName) || getEntityName(person)
}

function joinTruthyParts(...parts: Array<string | undefined>): string {
  const nextParts: string[] = []

  for (const part of parts) {
    if (part) {
      nextParts.push(part)
    }
  }

  return nextParts.join(' ')
}

function getEntityName(entity?: NamedEntity | null): string | undefined {
  return entity?.FullName || entity?.LastName || entity?.Name || entity?.OperationName || entity?.Code
}

function getAssignedKey(assignedOrder: { NetUid?: string; Id?: number }, index: number): string {
  return String(assignedOrder.NetUid || assignedOrder.Id || `assigned-${index}`)
}

function getIncomeOrderSaleKey(sale: IncomePaymentOrderSale, index: number): string {
  const saleDocument = sale.Sale || sale.ReSale

  return String(sale.NetUid || sale.Id || saleDocument?.NetUid || saleDocument?.Id || `income-sale-${index}`)
}

function formatDateTime(value?: string): string {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return dateTimeFormatter.format(date)
}

function formatMoney(value?: number): string {
  const amount = typeof value === 'number' && Number.isFinite(value) ? value : 0

  return moneyFormatter.format(amount)
}

function hasNumber(value?: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function displayValue(value?: string | number | null): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  return value || ''
}
