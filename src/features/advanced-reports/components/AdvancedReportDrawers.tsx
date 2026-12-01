import { Alert, Group, SimpleGrid, Text } from '@mantine/core'
import { CircleAlert } from 'lucide-react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import {
  DocumentDetailLayout,
  DocumentDetailRow,
  DocumentDetailSection,
  DocumentDetailSummary,
} from '../../../shared/ui/document-detail/DocumentDetail'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  displayValue,
  formatDateTime,
  formatMoney,
  formatMoneyWithCurrency,
  getActiveAssignedPaymentOrders,
  getActiveRelatedConsumableOrders,
  getAssignedPaymentOrderKey,
  getEntityName,
  getIncomePaymentOrderTypeLabel,
  getOutcomePaymentOrderTypeLabel,
  getPayedTo,
  getRelatedOrderKey,
  hasNumber,
  isActiveAssignedPaymentOrder,
} from '../advancedReportHelpers'
import type {
  AdvancedReportRow,
  AssignedIncomePaymentOrder,
  AssignedPaymentOrder,
  OutcomePaymentOrder,
} from '../types'

export function AdvancedReportDetailDrawer({
  row,
  onClose,
}: {
  row: AdvancedReportRow | null
  onClose: () => void
}) {
  const { t } = useI18n()
  const relatedOrders = getActiveRelatedConsumableOrders(row?.order)

  return (
    <AppDrawer opened={Boolean(row)} padding="md" size="xl" title={t('Авансовий звіт')} onClose={onClose}>
      {row && (
        <DocumentDetailLayout
          variant="inventory"
          summary={
            <DocumentDetailSummary
              variant="inventory"
              eyebrow={t('Авансовий звіт')}
              title={displayValue(row.number)}
              meta={formatDateTime(row.fromDate)}
              metrics={
                <Group gap={8}>
                  <Text className="app-money" fw={500}>
                    {formatMoney(row.amount)}
                  </Text>
                  <TableChip tone="source" value={row.currency} />
                </Group>
              }
            />
          }
        >
          <DocumentDetailSection title={t('Реквізити')}>
            <DetailItem label={t('Дата')} mono value={formatDateTime(row.fromDate)} />
            <DetailItem tone="document" label={t('Номер')} value={displayValue(row.number)} />
            <DetailItem
              tone="document"
              label={t('Видатковий ордер')}
              value={displayValue(row.order.Number || row.order.CustomNumber)}
            />
            <DetailItem tone="product" label={t('Організація')} value={displayValue(row.organization)} />
            <DetailItem tone="storage" label={t('Склад')} value={displayValue(row.storage)} />
            <DetailItem label={t('Сума')} mono value={formatMoney(row.amount)} />
            <DetailItem tone="source" label={t('Валюта')} mono value={displayValue(row.currency)} />
            <DetailItem label={t('Курс')} value={displayValue(row.order.ExchangeRate)} />
            <DetailItem
              label={t('Сума в EUR')}
              mono
              value={
                hasNumber(row.order.AfterExchangeAmount)
                  ? formatMoney(row.order.AfterExchangeAmount)
                  : displayValue(undefined)
              }
            />
            <DetailItem
              label={t('ПДВ %')}
              value={hasNumber(row.order.VatPercent) ? displayValue(row.order.VatPercent) : displayValue(undefined)}
            />
            <DetailItem
              label={t('ПДВ')}
              mono
              value={hasNumber(row.order.VAT) ? formatMoney(row.order.VAT) : displayValue(undefined)}
            />
            <DetailItem label={t('Кому видано')} value={displayValue(row.payedTo)} />
            <DetailItem tone="neutral" label={t('Роль')} value={displayValue(row.role)} />
            <DetailItem label={t('Рахунок')} value={displayValue(row.paymentRegister)} />
            <DetailItem label={t('Стаття руху')} value={displayValue(row.paymentMovement)} />
            <DetailItem tone="warning" label={t('Відповідальний')} value={displayValue(row.responsible)} />
            <DetailItem label={t('Різниця')} mono value={formatMoney(row.differenceAmount)} />
            <DetailItem label={t('Підзвіт')} value={row.isUnderReport ? t('Так') : t('Ні')} />
            <DetailItem label={t('Закрито')} value={row.order.IsUnderReportDone ? t('Так') : t('Ні')} />
            <DetailItem label={t('Бухгалтерський')} value={row.order.IsAccounting ? t('Так') : t('Ні')} />
            <DetailItem
              label={t('Управлінський')}
              value={row.order.IsManagementAccounting ? t('Так') : t('Ні')}
            />
            <DetailItem label={t('Вхідний номер')} value={displayValue(row.order.ArrivalNumber)} />
            <DetailItem label={t('Призначення платежу')} value={displayValue(row.order.PaymentPurpose)} />
          </DocumentDetailSection>

          <DocumentDetailSection title={t('Коментар')} stacked>
            <Text size="sm">{displayValue(row.comment)}</Text>
          </DocumentDetailSection>

          <DocumentDetailSection title={t('Пов’язані документи')} stacked>
            {relatedOrders.length > 0 ? (
              relatedOrders.map((item, index) => {
                const order = item.ConsumablesOrder
                const itemsCount = (order?.ConsumablesOrderItems || []).filter((orderItem) => !orderItem.Deleted).length

                return (
                  <SimpleGrid key={getRelatedOrderKey(item, index)} cols={{ base: 1, sm: 2 }}>
                    <DetailItem label={t('Документ')} value={displayValue(order?.Number)} />
                    <DetailItem label={t('Номер організації')} value={displayValue(order?.OrganizationNumber)} />
                    <DetailItem label={t('Дата організації')} mono value={formatDateTime(order?.OrganizationFromDate)} />
                    <DetailItem
                      label={t('Постачальник/отримувач')}
                      value={displayValue(getEntityName(order?.ConsumableProductOrganization))}
                    />
                    <DetailItem
                      tone="storage"
                      label={t('Склад')}
                      value={displayValue(getEntityName(order?.ConsumablesStorage))}
                    />
                    <DetailItem label={t('Позицій')} value={String(itemsCount)} />
                    <DetailItem label={t('Сума без ПДВ')} mono value={formatMoney(order?.TotalAmountWithoutVAT)} />
                    <DetailItem label={t('Сума з ПДВ')} mono value={formatMoney(order?.TotalAmount)} />
                  </SimpleGrid>
                )
              })
            ) : (
              <Text c="dimmed" size="sm">
                {t('Пов’язаних документів немає')}
              </Text>
            )}
          </DocumentDetailSection>
        </DocumentDetailLayout>
      )}
    </AppDrawer>
  )
}

export function AdvancedReportDocumentStructureDrawer({
  calculatedOrder,
  calculationError,
  isCalculating,
  onClose,
  row,
}: {
  calculatedOrder: OutcomePaymentOrder | null
  calculationError: string | null
  isCalculating: boolean
  onClose: () => void
  row: AdvancedReportRow | null
}) {
  const { t } = useI18n()
  const assignedOrders = getActiveAssignedPaymentOrders(row?.order.AssignedPaymentOrders)
  const rootAssignedOrder = isActiveAssignedPaymentOrder(row?.order.RootAssignedPaymentOrder)
    ? row.order.RootAssignedPaymentOrder
    : null
  const calculatedTotal = calculatedOrder?.Amount

  return (
    <AppDrawer opened={Boolean(row)} padding="md" size="xl" title={t('Структура документів')} onClose={onClose}>
      {row && (
        <DocumentDetailLayout
          variant="inventory"
          summary={
            <DocumentDetailSummary
              variant="inventory"
              eyebrow={t('Структура документів')}
              title={displayValue(row.order.Number || row.order.CustomNumber || row.number)}
              meta={formatDateTime(row.fromDate)}
              metrics={
                <Group gap={8}>
                  <Text className="app-money">{formatMoney(row.amount)}</Text>
                  <TableChip tone="source" value={row.currency} />
                </Group>
              }
            />
          }
        >
          {isCalculating && (
            <Alert color="gray" variant="light">
              {t('Перерахунок структури документів...')}
            </Alert>
          )}

          {calculationError && (
            <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
              {calculationError}
            </Alert>
          )}

          <DocumentDetailSection title={t('Реквізити')}>
            <DetailItem label={t('Документ')} value={getOutcomePaymentOrderTypeLabel(row.order, t)} />
            <DetailItem
              tone="document"
              label={t('Видатковий ордер')}
              value={displayValue(row.order.Number || row.order.CustomNumber || row.number)}
            />
            <DetailItem label={t('Дата')} mono value={formatDateTime(row.fromDate)} />
            <DetailItem label={t('Сума')} mono value={formatMoney(row.amount)} />
            <DetailItem
              label={t('Перерахована сума')}
              mono
              value={
                hasNumber(calculatedTotal)
                  ? formatMoneyWithCurrency(calculatedTotal, row.currency)
                  : displayValue(undefined)
              }
            />
            <DetailItem tone="source" label={t('Валюта')} mono value={displayValue(row.currency)} />
            <DetailItem label={t('Курс')} value={displayValue(row.order.ExchangeRate)} />
            <DetailItem
              label={t('Сума в EUR')}
              mono
              value={
                hasNumber(row.order.AfterExchangeAmount)
                  ? formatMoney(row.order.AfterExchangeAmount)
                  : displayValue(undefined)
              }
            />
            <DetailItem
              label={t('ПДВ %')}
              value={hasNumber(row.order.VatPercent) ? displayValue(row.order.VatPercent) : displayValue(undefined)}
            />
            <DetailItem
              label={t('ПДВ')}
              mono
              value={hasNumber(row.order.VAT) ? formatMoney(row.order.VAT) : displayValue(undefined)}
            />
            <DetailItem tone="product" label={t('Організація')} value={displayValue(row.organization)} />
            <DetailItem label={t('Рахунок')} value={displayValue(row.paymentRegister)} />
            <DetailItem label={t('Стаття руху')} value={displayValue(row.paymentMovement)} />
            <DetailItem label={t('Вхідний номер')} value={displayValue(row.order.ArrivalNumber)} />
            <DetailItem label={t('Призначення платежу')} value={displayValue(row.order.PaymentPurpose)} />
            <DetailItem label={t('Кому видано')} value={displayValue(row.payedTo)} />
            <DetailItem tone="warning" label={t('Відповідальний')} value={displayValue(row.responsible)} />
            <DetailItem label={t('Коментар')} value={displayValue(row.comment)} />
            <DetailItem label={t('Бухгалтерський')} value={row.order.IsAccounting ? t('Так') : t('Ні')} />
            <DetailItem
              label={t('Управлінський')}
              value={row.order.IsManagementAccounting ? t('Так') : t('Ні')}
            />
            <DetailItem label={t('Підзвіт')} value={row.isUnderReport ? t('Так') : t('Ні')} />
            <DetailItem
              tone="document"
              label={t('Авансовий звіт')}
              value={displayValue(row.order.AdvanceNumber || row.number)}
            />
          </DocumentDetailSection>

          <DocumentDetailSection title={t('Пов’язані документи')} stacked>
            {rootAssignedOrder && !rootAssignedOrder.Deleted && (
              <AssignedPaymentOrderBlock
                assignedPaymentOrder={rootAssignedOrder}
                calculatedTotal={calculatedTotal}
                parentOrder={row.order}
                title={t('Кореневий документ')}
              />
            )}

            {assignedOrders.length > 0 ? (
              assignedOrders.map((assignedPaymentOrder, index) => (
                <AssignedPaymentOrderBlock
                  key={getAssignedPaymentOrderKey(assignedPaymentOrder, index)}
                  assignedPaymentOrder={assignedPaymentOrder}
                  calculatedTotal={calculatedTotal}
                  parentOrder={row.order}
                  title={`${t('Пов’язаний документ')} ${index + 1}`}
                />
              ))
            ) : !rootAssignedOrder || rootAssignedOrder.Deleted ? (
              <Text c="dimmed" size="sm">
                {t('Структура документів відсутня')}
              </Text>
            ) : null}
          </DocumentDetailSection>
        </DocumentDetailLayout>
      )}
    </AppDrawer>
  )
}

function AssignedPaymentOrderBlock({
  assignedPaymentOrder,
  calculatedTotal,
  parentOrder,
  title,
}: {
  assignedPaymentOrder: AssignedPaymentOrder
  calculatedTotal?: number
  parentOrder: OutcomePaymentOrder
  title: string
}) {
  const { t } = useI18n()
  const rawOutcome = assignedPaymentOrder.AssignedOutcomePaymentOrder || assignedPaymentOrder.RootOutcomePaymentOrder
  const assignedOutcome = rawOutcome && !rawOutcome.Deleted ? rawOutcome : null
  const rawIncome = assignedPaymentOrder.AssignedIncomePaymentOrder || assignedPaymentOrder.RootIncomePaymentOrder
  const assignedIncome = rawIncome && !rawIncome.Deleted ? rawIncome : null

  return (
    <DocumentDetailSection title={title} stacked>
      <AdvanceReportStructureSummary
        assignedPaymentOrder={assignedPaymentOrder}
        calculatedTotal={calculatedTotal}
        parentOrder={parentOrder}
      />
      {assignedOutcome && <AssignedOutcomeOrderView order={assignedOutcome} />}
      {assignedIncome && <AssignedIncomeOrderView order={assignedIncome} />}
      {!assignedOutcome && !assignedIncome && (
        <Text c="dimmed" size="sm">
          {t('Пов’язаний документ не завантажено')}
        </Text>
      )}
    </DocumentDetailSection>
  )
}

function AdvanceReportStructureSummary({
  assignedPaymentOrder,
  calculatedTotal,
  parentOrder,
}: {
  assignedPaymentOrder: AssignedPaymentOrder
  calculatedTotal?: number
  parentOrder: OutcomePaymentOrder
}) {
  const { t } = useI18n()
  const rawOutcome = assignedPaymentOrder.AssignedOutcomePaymentOrder || assignedPaymentOrder.RootOutcomePaymentOrder
  const assignedOutcome = rawOutcome && !rawOutcome.Deleted ? rawOutcome : null
  const rawIncome = assignedPaymentOrder.AssignedIncomePaymentOrder || assignedPaymentOrder.RootIncomePaymentOrder
  const assignedIncome = rawIncome && !rawIncome.Deleted ? rawIncome : null
  const parentCurrency =
    parentOrder.PaymentCurrencyRegister?.Currency?.Code ||
    parentOrder.PaymentCurrencyRegister?.Currency?.Name ||
    assignedOutcome?.PaymentCurrencyRegister?.Currency?.Code ||
    assignedOutcome?.PaymentCurrencyRegister?.Currency?.Name ||
    assignedIncome?.Currency?.Code ||
    assignedIncome?.Currency?.Name
  const assignedCurrency =
    assignedIncome?.Currency?.Code ||
    assignedIncome?.Currency?.Name ||
    assignedOutcome?.PaymentCurrencyRegister?.Currency?.Code ||
    assignedOutcome?.PaymentCurrencyRegister?.Currency?.Name ||
    parentCurrency
  const advanceReportTotal = hasNumber(calculatedTotal) ? calculatedTotal : parentOrder.Amount

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing={8} verticalSpacing={8}>
      <DetailItem tone="document" label={t('Авансовий звіт')} value={displayValue(parentOrder.AdvanceNumber)} />
      <DetailItem
        label={t('Дата авансового звіту')}
        value={formatDateTime(assignedOutcome?.Created || assignedOutcome?.FromDate || parentOrder.FromDate)}
      />
      <DetailItem
        label={t('Сума авансового звіту')}
        mono
        value={formatMoneyWithCurrency(advanceReportTotal, parentCurrency)}
      />
      <DetailItem
        label={t('Сума зв’язки')}
        mono
        value={formatMoneyWithCurrency(assignedPaymentOrder.Amount, assignedCurrency)}
      />
    </SimpleGrid>
  )
}

function AssignedOutcomeOrderView({ order }: { order: OutcomePaymentOrder }) {
  const { t } = useI18n()

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing={8} verticalSpacing={8}>
      <DetailItem label={t('Документ')} value={getOutcomePaymentOrderTypeLabel(order, t)} />
      <DetailItem
        tone="document"
        label={t('Номер')}
        value={displayValue(order.Number || order.CustomNumber || order.AdvanceNumber)}
      />
      <DetailItem label={t('Дата')} value={formatDateTime(order.FromDate)} />
      <DetailItem label={t('Сума')} mono value={formatMoney(order.Amount)} />
      <DetailItem
        tone="source"
        label={t('Валюта')}
        mono
        value={displayValue(
          order.PaymentCurrencyRegister?.Currency?.Code || order.PaymentCurrencyRegister?.Currency?.Name,
        )}
      />
      <DetailItem label={t('Отримувач')} value={displayValue(getPayedTo(order))} />
    </SimpleGrid>
  )
}

function AssignedIncomeOrderView({ order }: { order: AssignedIncomePaymentOrder }) {
  const { t } = useI18n()

  return (
    <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }} spacing={8} verticalSpacing={8}>
      <DetailItem label={t('Документ')} value={getIncomePaymentOrderTypeLabel(order, t)} />
      <DetailItem tone="document" label={t('Номер')} value={displayValue(order.Number)} />
      <DetailItem label={t('Дата')} value={formatDateTime(order.FromDate)} />
      <DetailItem label={t('Сума')} mono value={formatMoney(order.Amount)} />
      <DetailItem tone="source" label={t('Валюта')} mono value={displayValue(order.Currency?.Code || order.Currency?.Name)} />
      <DetailItem label={t('Платник')} value={displayValue(getEntityName(order.Colleague))} />
    </SimpleGrid>
  )
}

function DetailItem({
  label,
  mono,
  tone,
  value,
}: {
  label: string
  mono?: boolean
  tone?: 'product' | 'source' | 'warning' | 'document' | 'neutral' | 'storage'
  value: string
}) {
  return <DocumentDetailRow label={label} mono={mono} value={tone ? <TableChip tone={tone} value={value} /> : value} />
}
