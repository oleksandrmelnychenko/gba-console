import { Anchor, Badge, Group, Stack, Text } from '@mantine/core'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import type {
  DirectSupplyOrder,
  PackingList,
  Product,
  SupplyInvoice,
  SupplyOrderInvoiceTotals,
} from '../types'
import {
  countPackingListItems,
  formatMoney,
  formatNumber,
  getInvoiceCurrencyCode,
  getInvoiceDisplayAmounts,
  getPackingListDisplayAmounts,
  isZeroQuantity,
  roundQuantity,
  sumPackingListQty,
  sumRows,
  type QuantityBalanceRow,
} from '../utils/directOrderInvoicesHelpers'

/* Bare mono number cell (§5.1). */
export function NumberCell({ value }: { value: string }) {
  return (
    <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>
      {value}
    </Text>
  )
}

export function ProductCodeCell({
  onOpenProductCard,
  product,
}: {
  onOpenProductCard: (productNetId: string) => void
  product?: Product | null
}) {
  const netId = product?.NetUid
  const code = product?.VendorCode || ''

  return netId ? (
    <Anchor
      c="dark.6"
      className="supply-invoice-product-link"
      component="button"
      fw={600}
      style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}
      type="button"
      underline="hover"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      <TableChip tone="product" value={code} />
    </Anchor>
  ) : (
    <TableChip tone="product" value={code} />
  )
}

export function ProductNameCell({
  onOpenProductCard,
  product,
}: {
  onOpenProductCard: (productNetId: string) => void
  product?: Product | null
}) {
  const netId = product?.NetUid
  const name = product?.Name || product?.NameUA || ''

  return netId ? (
    <Anchor
      c="dark.6"
      className="supply-invoice-product-link"
      component="button"
      size="sm"
      type="button"
      underline="hover"
      onClick={(event) => {
        event.stopPropagation()
        onOpenProductCard(netId)
      }}
    >
      {name}
    </Anchor>
  ) : (
    <Text size="sm">{name}</Text>
  )
}

export function InvoiceTotals({
  invoice,
  order,
}: {
  invoice: SupplyInvoice
  order: DirectSupplyOrder | null
}) {
  const { t } = useI18n()
  const currencyCode = getInvoiceCurrencyCode(invoice, order)
  const amounts = getInvoiceDisplayAmounts(invoice)

  return (
    <SummaryLine
      items={[
        [t('Позицій у пак листах'), formatNumber(countPackingListItems(invoice))],
        [t('Кількість у пак листах'), formatNumber(sumPackingListQty(invoice))],
        [t('Сума нетто'), formatMoney(amounts.net), currencyCode],
        [t('ПДВ'), formatMoney(amounts.vat), currencyCode],
        [t('Сума з ПДВ'), formatMoney(amounts.withVat), currencyCode],
        [t('Вага нетто'), formatNumber(invoice.TotalNetWeight)],
        [t('Вага брутто'), formatNumber(invoice.TotalGrossWeight)],
      ]}
    />
  )
}

export function PackListTotals({
  invoice,
  order,
  packList,
}: {
  invoice: SupplyInvoice | null
  order: DirectSupplyOrder | null
  packList: PackingList | null
}) {
  const { t } = useI18n()
  const currencyCode = getInvoiceCurrencyCode(invoice, order)

  if (packList) {
    const amounts = getPackingListDisplayAmounts(packList)

    return (
      <SummaryLine
        items={[
          [t('Позицій'), formatNumber(packList.PackingListPackageOrderItems?.length || 0)],
          [t('Кількість'), formatNumber(packList.TotalQuantity)],
          [t('Сума нетто'), formatMoney(amounts.net), currencyCode],
          [t('ПДВ'), formatMoney(amounts.vat), currencyCode],
          [t('Сума з ПДВ'), formatMoney(amounts.withVat), currencyCode],
          [t('Вага нетто'), formatNumber(packList.TotalNetWeight)],
          [t('Вага брутто'), formatNumber(packList.TotalGrossWeight)],
        ]}
      />
    )
  }

  if (!invoice) {
    return null
  }

  const amounts = getInvoiceDisplayAmounts(invoice)

  return (
    <SummaryLine
      items={[
        [t('Позицій у пак листах'), formatNumber(countPackingListItems(invoice))],
        [t('Кількість'), formatNumber(invoice.TotalQuantity)],
        [t('Сума нетто'), formatMoney(amounts.net), currencyCode],
        [t('ПДВ'), formatMoney(amounts.vat), currencyCode],
        [t('Сума з ПДВ'), formatMoney(amounts.withVat), currencyCode],
        [t('Вага нетто'), formatNumber(invoice.TotalNetWeight)],
        [t('Вага брутто'), formatNumber(invoice.TotalGrossWeight)],
      ]}
    />
  )
}

export function SummaryLine({ items }: { items: Array<[string, string, string?]> }) {
  return (
    <Group className="supply-invoices-totals" gap={8} wrap="wrap">
      {items.map(([label, value, currency]) => (
        <Stack className="supply-invoices-total" key={label} gap={4}>
          <Text className="app-section-title" fw={600} size="xs">{label}</Text>
          <Group gap={8} wrap="wrap">
            <Text fw={600} size="sm" style={{ fontFamily: 'var(--font-mono)', letterSpacing: 0 }}>{value}</Text>
            {currency && value && <TableChip tone="source" value={currency} />}
          </Group>
        </Stack>
      ))}
    </Group>
  )
}

export function QuantityBalanceSummary({
  actualLabel,
  differenceLabel,
  expectedLabel,
  rows,
}: {
  actualLabel: string
  differenceLabel: string
  expectedLabel: string
  rows: QuantityBalanceRow[]
}) {
  const { t } = useI18n()
  const expectedQty = sumRows(rows, 'expectedQty')
  const actualQty = sumRows(rows, 'actualQty')
  const difference = roundQuantity(expectedQty - actualQty)
  const isOverage = difference < 0
  const differenceValue = isOverage ? Math.abs(difference) : difference
  const currentDifferenceLabel = isOverage ? t('Перевищено') : differenceLabel
  const invalidRows = rows.filter((row) => row.isError).length

  return (
    <Group className="supply-invoices-balance" gap={12} wrap="wrap" role="status">
      <TableChip tone={invalidRows ? 'warning' : 'success'} value={invalidRows ? t('Є розбіжності') : t('Кількості збігаються')} />
      <span className="supply-invoices-balance-item"><span>{expectedLabel}:</span><TableChip tone="neutral" value={formatNumber(expectedQty)} /></span>
      <span className="supply-invoices-balance-item"><span>{actualLabel}:</span><TableChip tone="neutral" value={formatNumber(actualQty)} /></span>
      <span className="supply-invoices-balance-item"><span>{currentDifferenceLabel}:</span><TableChip tone="neutral" value={formatNumber(differenceValue)} /></span>
      {invalidRows > 0 && <TableChip tone="warning" value={invalidRows} />}
    </Group>
  )
}

export function BalanceBadge({ value }: { value: number }) {
  const { t } = useI18n()
  const isOk = isZeroQuantity(value)
  const isOverage = value < 0
  const label = isOverage ? `${t('Перевищено')} ${formatNumber(Math.abs(value))}` : formatNumber(value)

  return (
    <Badge className={isOk ? 'app-role-pill is-green' : isOverage ? 'app-role-pill is-red' : 'app-role-pill is-yellow'} variant="light">
      {label}
    </Badge>
  )
}

export function TotalsBadges({ totals }: { totals: SupplyOrderInvoiceTotals }) {
  const { t } = useI18n()
  const entries = Object.entries(totals).filter(([, value]) => typeof value === 'number' || typeof value === 'string')

  if (entries.length === 0) {
    return null
  }

  return (
    <Group gap="xs">
      {entries.slice(0, 6).map(([key, value]) => (
        <Badge key={key} className="app-role-pill is-gray" variant="light">
          {t(key)}: {String(value)}
        </Badge>
      ))}
    </Group>
  )
}
