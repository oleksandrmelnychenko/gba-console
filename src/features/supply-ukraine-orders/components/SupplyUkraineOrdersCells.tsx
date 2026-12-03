import { Badge } from '@mantine/core'
import { ReceiptText } from 'lucide-react'
import { Fragment } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { TableChip } from '../../../shared/ui/TableChip'
import type { SupplyUkraineOrderRow } from '../types'
import {
  displayTableValue,
  formatCompactDateTimeCell,
  formatMoneyCell,
  getStorageTagTone,
  nativeTitle,
  type OrderMetaItem,
} from '../utils/supplyUkraineOrdersHelpers'

export function OrderMainGridCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()
  const supplier = displayTableValue(row.supplier)
  const orderNumber = displayTableValue(row.number)
  const createdDate = formatCompactDateTimeCell(row.createdDate)
  const orderDate = formatCompactDateTimeCell(row.orderDate)
  const invoiceNumber = displayTableValue(row.invoiceNumber)
  const invoiceDate = formatCompactDateTimeCell(row.invoiceDate)
  const metaItems: OrderMetaItem[] = []

  if (orderDate) {
    metaItems.push({ label: t('від'), value: orderDate, strong: true })
  }

  if (createdDate && createdDate !== orderDate) {
    metaItems.push({ label: t('ств.'), value: createdDate })
  }

  if (invoiceNumber) {
    metaItems.push({ label: t('інв.'), value: invoiceNumber })
  }

  if (invoiceDate) {
    metaItems.push({ label: t('дата інв.'), value: invoiceDate })
  }

  if (row.source) {
    metaItems.push({ label: t('джерело'), tag: true, tagTone: 'cyan', value: row.source })
  }

  for (const storage of row.storages?.length ? row.storages : row.storage ? [row.storage] : []) {
    metaItems.push({
      label: t('склад'),
      tag: true,
      tagTone: getStorageTagTone(storage),
      value: storage,
    })
  }

  return (
    <div className="supply-order-main-cell">
      <div className="supply-order-main-body">
        <div className="supply-order-main-title-row">
          {orderNumber ? (
            <span className="supply-order-main-number" title={nativeTitle(orderNumber)}>
              <span aria-hidden>№</span>
              {orderNumber}
            </span>
          ) : null}
          <span className="supply-order-main-title" title={nativeTitle(supplier)}>{supplier}</span>
        </div>
        {metaItems.length ? <OrderMetaLine items={metaItems} /> : null}
      </div>
    </div>
  )
}

export function OrderOrganizationGridCell({ row }: { row: SupplyUkraineOrderRow }) {
  const organization = displayTableValue(row.organization)
  const agreement = displayTableValue(row.agreement)

  return (
    <span className="supply-order-organization-cell">
      <TableChip tone="product" value={organization} />
      {agreement ? (
        <TableChip tone="document" value={agreement} />
      ) : null}
    </span>
  )
}

export function OrderResponsibleGridCell({ value }: { value: string }) {
  return (
    <span className="supply-order-responsible-cell" title={nativeTitle(value)}><TableChip tone="warning" value={value} /></span>
  )
}

export function InvoiceMainCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()
  const invoiceNumber = displayTableValue(row.invoiceNumber)
  const orderNumber = displayTableValue(row.number)
  const agreement = displayTableValue(row.agreement)

  return (
    <div className="supply-invoice-main-cell">
      <span className="supply-invoice-icon" aria-hidden>
        <ReceiptText size={14} />
      </span>
      <div className="supply-invoice-copy">
        <div className="supply-invoice-main-line">
          <span className="supply-invoice-label">{t('Інвойс')}</span>
          <span className="app-table-chip is-document supply-invoice-number" title={nativeTitle(invoiceNumber)}>{invoiceNumber}</span>
        </div>
        <div className="supply-invoice-meta">
          <span className="supply-order-meta-value is-strong" title={nativeTitle(orderNumber)}>
            <span>{t('Замовлення')}</span>
            <strong>{orderNumber}</strong>
          </span>
          {agreement ? (
            <span className="supply-invoice-agreement-chip">
              <TableChip tone="document" value={agreement} />
            </span>
          ) : null}
          {row.storage ? (
            <OrderMetaValue label={t('склад')} tag tagTone={getStorageTagTone(row.storage)} value={row.storage} />
          ) : null}
        </div>
      </div>
    </div>
  )
}

function OrderMetaValue({
  label,
  strong = false,
  tag = false,
  tagTone = 'neutral',
  value,
}: OrderMetaItem) {
  const tagToneClass = tag ? ` is-tag-${tagTone}` : ''

  return (
    <span
      className={`supply-order-meta-value${strong ? ' is-strong' : ''}${tag ? ' is-tag' : ''}${tagToneClass}`}
      title={nativeTitle(`${label} ${value}`)}
    >
      {tag ? null : <span>{label}</span>}
      <strong>{value}</strong>
    </span>
  )
}

function OrderMetaLine({
  items,
}: {
  items: OrderMetaItem[]
}) {
  return (
    <div className="supply-order-main-meta">
      {items.map((item, index) => (
        <Fragment key={`${item.label}-${item.value}-${index}`}>
          {index > 0 && !item.tag ? <OrderMetaSeparator /> : null}
          <OrderMetaValue {...item} />
        </Fragment>
      ))}
    </div>
  )
}

function OrderMetaSeparator() {
  return <span className="supply-order-meta-separator" aria-hidden />
}

export function OrderMoneyCell({ currency, value }: { currency?: string; value?: number }) {
  const amount = formatMoneyCell(value)
  const currencyLabel = displayTableValue(currency)

  return (
    <span className="supply-order-money-cell">
      <span className="supply-order-money-amount" title={nativeTitle(amount)}>{amount}</span>
      <span className="supply-order-money-currency"><TableChip tone="source" value={currencyLabel} /></span>
    </span>
  )
}

export function OrderMetricValue({ label, value }: { label: string; value: string }) {
  return (
    <span className="supply-order-metric-value">
      <span className="supply-order-metric-label">{label}</span>
      <span className="supply-order-metric-number">{value}</span>
    </span>
  )
}

export function OrderPlacedCell({ value }: { value?: boolean }) {
  const { t } = useI18n()

  return (
    <span className="supply-order-status-cell">
      {value
        ? <OrderStatusTag tone="success">{t('Так')}</OrderStatusTag>
        : <OrderStatusTag tone="neutral">{t('Ні')}</OrderStatusTag>}
    </span>
  )
}

export function OrderKindCell({ row }: { row: SupplyUkraineOrderRow }) {
  const { t } = useI18n()

  return (
    <span className="supply-order-status-cell">
      {row.kind === 'invoice'
        ? <OrderStatusTag tone="neutral">{t('Інвойс')}</OrderStatusTag>
        : row.kind === 'direct'
          ? <OrderStatusTag tone="info">{t('Замовлення')}</OrderStatusTag>
          : <OrderStatusTag tone="accent">{t('Поставка')}</OrderStatusTag>}
    </span>
  )
}

function OrderStatusTag({
  children,
  tone,
}: {
  children: string
  tone: 'accent' | 'info' | 'neutral' | 'success'
}) {
  const className = [
    'app-role-pill',
    tone === 'accent' ? 'is-orange' : '',
    tone === 'neutral' ? 'is-gray' : '',
    tone === 'success' ? 'is-green' : '',
  ].filter(Boolean).join(' ')

  return (
    <Badge className={className} size="sm" variant="light">
      {children}
    </Badge>
  )
}
