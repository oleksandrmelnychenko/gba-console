import { Alert, Badge, Stack, Text, Tooltip } from '@mantine/core'
import { CircleAlert, Receipt, Tag, Truck } from 'lucide-react'
import { isValidElement, useMemo, type ReactNode } from 'react'
import { getEurToUahNote } from '../eurToUahNote'
import { useI18n } from '../../../shared/i18n/useI18n'
import { translate } from '../../../shared/i18n/translate'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { saleAgreementLabel, saleAgreementTitle } from '../../../shared/saleAgreementLabel'
import { TransporterIcon } from '../../../shared/transporter-icons/TransporterIcon'
import { AppDrawer } from '../../../shared/ui/AppDrawer'
import { DataTable } from '../../../shared/ui/data-table/DataTable'
import type { DataTableColumn, DataTableDefaultLayout } from '../../../shared/ui/data-table/types'
import { DocumentDetailSummary } from '../../../shared/ui/document-detail/DocumentDetail'
import { OverflowText } from '../../../shared/ui/OverflowText'
import { TableChip } from '../../../shared/ui/TableChip'
import { getSaleLifecycleStatusKey, getStatusTypeKey } from '../saleStatus'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../types'

const SALE_SUMMARY_PRODUCTS_TABLE_DEFAULT_LAYOUT = {
  density: 'compact',
  columnPinning: { left: ['product'] },
} satisfies DataTableDefaultLayout

const STATUS_COLORS: Record<string, string> = {
  Await: 'yellow',
  InvoiceChanged: 'blue',
  New: 'orange',
  OrderClosed: 'gray',
  Packaged: 'green',
  Packaging: 'green',
  Received: 'teal',
  Shipping: 'cyan',
  TransporterChanged: 'blue',
}

const STATUS_LABELS: Record<string, string> = {
  Await: 'Очікування',
  InvoiceChanged: 'Редаговані накладні',
  New: 'Рахунок',
  OrderClosed: 'Закриті рахунки',
  Packaged: 'Накладна',
  Packaging: 'Накладна',
  Received: 'Отримано',
  Shipping: 'Відправлено',
  TransporterChanged: 'Історія змін перевізника',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  0: 'Неоплачено',
  1: 'Оплачено',
  2: 'Оплачено',
  3: 'Оплачено частково',
  4: 'Повернення',
}

const amountFormatter = new Intl.NumberFormat('uk-UA', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
})
const rowDateFormatter = new Intl.DateTimeFormat('uk-UA')
const rowTimeFormatter = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' })

export function SaleSummaryDrawer({
  error = null,
  isLoading = false,
  opened,
  sale,
  onClose,
}: {
  error?: string | null
  isLoading?: boolean
  opened: boolean
  sale: SalesUkraineSale | null
  onClose: () => void
}) {
  const { t } = useI18n()

  if (!opened && !sale && !isLoading && !error) {
    return null
  }

  return (
    <AppDrawer
      opened={opened}
      position="right"
      size="full"
      title={t('Деталі продажу')}
      onClose={onClose}
    >
      {isLoading ? (
        <Stack align="center" justify="center" mih={220}>
          <Text c="dimmed" size="sm">
            {t('Завантаження деталей продажу')}
          </Text>
        </Stack>
      ) : error ? (
        <Alert color="red" icon={<CircleAlert size={18} />} variant="light">
          {error}
        </Alert>
      ) : sale ? (
        <SaleDetail sale={sale} />
      ) : null}
    </AppDrawer>
  )
}

function SaleDetail({ sale }: { sale: SalesUkraineSale }) {
  const { t } = useI18n()
  const orderItems = Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : []
  const positionPlural = new Intl.PluralRules('uk').select(orderItems.length)
  const date = getSaleDate(sale)
  const primaryAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const secondaryAmount = getSecondaryAmount(sale)
  const vatAmount = sale.IsVatSale ? getNumber(sale.Order?.TotalVat) : null
  const currencyCode = getSaleCurrencyCode(sale)
  const secondaryCurrencyCode = getSecondaryAmountCode(sale)
  const showUahPrices = currencyCode !== 'UAH'
  const uahRate = getSaleUahRate(sale)
  const transporterName = getSaleTransporterName(sale)
  const transporter = sale.Transporter ?? sale.UpdateDataCarrier?.[0]?.Transporter
  const transporterValue: ReactNode = transporterName ? (
    <span
      style={{
        alignItems: 'center',
        display: 'inline-flex',
        gap: 8,
        gridColumn: 3,
        justifyContent: 'flex-end',
        minWidth: 0,
      }}
    >
      <TransporterIcon
        cssClass={transporter?.CssClass}
        imageUrl={getTransporterImageUrl(sale)}
        name={transporterName}
        size={18}
      />
      <OverflowText strong>{transporterName}</OverflowText>
    </span>
  ) : (
    transporterName
  )

  return (
    <div className="sale-detail-sheet">
      <DocumentDetailSummary
        variant="inventory"
        eyebrow={t('Продаж')}
        title={displayValue(getSaleClientDisplayName(sale))}
        meta={<>
          <TableChip tone="document" value={sale.SaleNumber?.Value} />
          {date && <span className="sale-detail-date">{formatDate(date)} {formatTime(date)}</span>}
          <TableChip value={saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name)} title={saleAgreementTitle(sale.ClientAgreement?.Agreement?.Name)} />
          <div className="sale-detail-status-strip">
            <Badge className={`app-role-pill sale-detail-pill ${getSaleStatusPillClass(sale)}`} variant="light">
              {getSaleStatusLabel(sale)}
            </Badge>
            <span className={`app-role-pill sale-detail-pill ${getPaymentStatusPillClass(sale)}`}>
              {displayValue(`${getPaymentStatusLabel(sale)}${getRetailPaymentSuffix(sale)}`)}
            </span>
            {sale.IsFullPayment && <span className="app-role-pill sale-detail-pill is-green">{t('Повна оплата')}</span>}
            {sale.IsVatSale && <span className="app-role-pill sale-detail-pill">{t('ПДВ')}</span>}
            {sale.IsLocked && <span className="app-role-pill sale-detail-pill is-red">{t('Заблоковано')}</span>}
            {sale.IsPrinted && <span className="app-role-pill sale-detail-pill is-gray">{t('Друковано')}</span>}
          </div>
        </>}
        metrics={<div className="document-detail-metric">
          <span>{t('Сума')}</span>
          <strong>{formatAmount(primaryAmount)} <TableChip tone="source" value={currencyCode} /></strong>
        </div>}
      />

      <div className="sale-detail-metrics">
        <SaleDetailMetric label={t('Позиції')} value={displayValue(orderItems.length)} />
        <SaleDetailMetric label={t('ПДВ')} value={formatAmount(vatAmount)} />
        <SaleDetailMetric
          label={<TableChip tone="source" value={secondaryCurrencyCode} />}
          value={isNonVatEurAgreement(sale) ? (
            <Tooltip label={t(getEurToUahNote(sale))}>
              <span>{formatAmount(secondaryAmount)}</span>
            </Tooltip>
          ) : formatAmount(secondaryAmount)}
        />
        <SaleDetailMetric label={t('Менеджер')} value={<TableChip tone="warning" value={getSaleUserName(sale)} />} />
      </div>

      <div className="sale-detail-sections">
        <SaleDetailSection
          icon={<Receipt size={15} />}
          title={t('Продаж')}
          rows={[
            [t('Номер'), <TableChip tone="document" value={sale.SaleNumber?.Value} />],
            [t('Дата'), date ? `${formatDate(date)} ${formatTime(date)}` : ''],
            [t('Статус'), getSaleStatusLabel(sale)],
            [t('Оплата'), getPaymentStatusLabel(sale)],
          ]}
        />
        <SaleDetailSection
          icon={<Tag size={15} />}
          title={t('Клієнт і договір')}
          rows={[
            [t('Клієнт'), getSaleClientName(sale)],
            [t('Покупець'), getRetailClientLine(sale)],
            [t('Договір'), <TableChip value={saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name)} title={saleAgreementTitle(sale.ClientAgreement?.Agreement?.Name)} />],
            [t('Організація'), <TableChip tone="product" value={getOrganizationDisplayName(sale.ClientAgreement?.Agreement?.Organization)} />],
            [
              t('Телефон'),
              sale.ClientAgreement?.Client?.MobileNumber || sale.ClientAgreement?.Client?.PhoneNumber || sale.ClientAgreement?.Client?.ClientNumber,
            ],
          ]}
        />
        <SaleDetailSection
          icon={<Truck size={15} />}
          title={t('Доставка')}
          rows={[
            [t('Перевізник'), transporterValue],
            [t('Отримувач'), sale.DeliveryRecipient?.FullName],
            [t('Телефон'), sale.DeliveryRecipient?.MobilePhone],
            [t('Адреса'), getSaleDeliveryAddress(sale)],
            [t('ТТН'), <TableChip tone="document" value={sale.CustomersOwnTtn?.Number || sale.TTN} />],
          ]}
        />
      </div>

      {sale.Comment && (
        <section className="sale-detail-comment">
          <span>{t('Коментар')}</span>
          <p>{sale.Comment}</p>
        </section>
      )}

      <section className="sale-detail-products">
        <div className="sale-detail-section-header">
          <Text className="sale-detail-section-title sale-detail-products-title">
            {t('Товари')} · {orderItems.length} {t(positionPlural === 'one' ? 'позиція' : positionPlural === 'few' ? 'позиції' : 'позицій')}
          </Text>
        </div>

        <SaleDetailProductsTable items={orderItems} currencyCode={currencyCode} showUah={showUahPrices} uahRate={uahRate} />
      </section>
    </div>
  )
}

function SaleDetailMetric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="sale-detail-metric">
      <div className="sale-detail-metric-label">{label}</div>
      {typeof value === 'string' ? <OverflowText strong>{value}</OverflowText> : <div>{value}</div>}
    </div>
  )
}

function SaleDetailSection({
  icon,
  rows,
  title,
}: {
  icon: ReactNode
  rows: Array<[string, unknown]>
  title: string
}) {
  return (
    <section className="sale-detail-info-section">
      <div className="sale-detail-section-header">
        <span className="sale-detail-section-icon" aria-hidden="true">
          {icon}
        </span>
        <div>
          <Text className="app-section-title sale-detail-section-title">{title}</Text>
        </div>
      </div>

      <div className="sale-detail-rows">
        {rows.map(([label, value]) => (
          <div key={label} className="sale-detail-row">
            <span className="sale-detail-row-label">{label}</span>
            <div className="sale-detail-row-value">{isValidElement(value) ? value : <OverflowText strong>{displayValue(value)}</OverflowText>}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

function SaleDetailProductsTable({
  currencyCode,
  items,
  showUah,
  uahRate,
}: {
  currencyCode: string
  items: SalesUkraineOrderItem[]
  showUah: boolean
  uahRate: number | null
}) {
  const { t } = useI18n()
  const rows = useMemo(() => items.map((item, index) => {
    const amount = getNumber(item.TotalAmountLocal) ?? getNumber(item.TotalAmount)
    const qty = getNumber(item.Qty)
    const uahAmount = showUah ? getOrderItemUahAmount(item, amount, uahRate) : null
    return {
      id: String(item.NetUid || item.Id || index),
      name: getOrderItemProductName(item),
      code: getOrderItemProductCode(item),
      qty,
      price: amount != null && qty ? amount / qty : null,
      uahPrice: uahAmount != null && qty ? uahAmount / qty : null,
      amount,
      uahAmount,
    }
  }), [items, showUah, uahRate])
  const columns = useMemo<DataTableColumn<(typeof rows)[number]>[]>(() => [
    {
      id: 'product', header: t('Товар'), width: 360, minWidth: 240, fill: true,
      accessor: (row) => `${row.name} ${row.code}`,
      cell: (row) => <div className="sale-detail-product-copy">
        <OverflowText className="sale-detail-product-title">{displayValue(row.name)}</OverflowText>
        <TableChip tone="product" value={row.code} />
      </div>,
    },
    { id: 'qty', header: t('К-сть'), width: 110, minWidth: 100, align: 'right', numeric: true, accessor: (row) => row.qty },
    { id: 'price', header: `${t('Ціна')} ${currencyCode}`, width: 130, minWidth: 110, align: 'right', numeric: true,
      accessor: (row) => row.price, cell: (row) => <span className="sale-detail-money">{formatAmount(row.price)}</span> },
    ...(showUah ? [{ id: 'uahPrice', header: `${t('Ціна')} UAH`, width: 140, minWidth: 110, align: 'right' as const, numeric: true,
      accessor: (row: (typeof rows)[number]) => row.uahPrice,
      cell: (row: (typeof rows)[number]) => <span className="sale-detail-money">{formatAmount(row.uahPrice)}</span> }] : []),
    { id: 'amount', header: t('Сума'), width: 180, minWidth: 150, align: 'right', numeric: true,
      accessor: (row) => row.amount,
      cell: (row) => <div className="sale-detail-money sale-detail-money-total">
        <span>{formatAmount(row.amount)} <TableChip tone="source" value={currencyCode} /></span>
        {row.uahAmount != null && <span>{formatAmount(row.uahAmount)} <TableChip tone="source" value="UAH" /></span>}
      </div>,
    },
  ], [currencyCode, showUah, t])

  return <div className="sale-detail-products-table">
    <DataTable
      tableId="sale-detail-products"
      layoutVersion={showUah ? 'uah-1' : 'base-1'}
      columns={columns}
      data={rows}
      getRowId={(row) => row.id}
      height="auto"
      maxHeight={420}
      minWidth={showUah ? 780 : 640}
      defaultLayout={SALE_SUMMARY_PRODUCTS_TABLE_DEFAULT_LAYOUT}
      emptyText={t('Товарів не знайдено')}
    />
  </div>
}

function getSaleDate(sale: SalesUkraineSale): Date | null {
  return parseDate(sale.ChangedToInvoice || sale.Updated || sale.Created || sale.FromDate)
}

function getSaleClientName(sale: SalesUkraineSale): string {
  const client = sale.ClientAgreement?.Client

  return (
    client?.FullName?.trim()
    || [client?.LastName, client?.FirstName, client?.MiddleName].filter(Boolean).join(' ').trim()
    || client?.MobileNumber?.trim()
    || ''
  )
}

function getSaleClientDisplayName(sale: SalesUkraineSale): string {
  const baseName = getSaleClientName(sale)
  const root = sale.ClientAgreement?.Client?.RootClient

  if (!root) {
    return baseName
  }

  const rootName = root.FullName?.trim() || [root.LastName, root.FirstName].filter(Boolean).join(' ').trim()

  return rootName ? `${rootName} (${baseName})` : baseName
}

function getRetailClientLine(sale: SalesUkraineSale): string {
  const retail = sale.RetailClient

  if (!retail) {
    return ''
  }

  return [retail.PhoneNumber?.trim(), retail.Name?.trim() || retail.FullName?.trim()].filter(Boolean).join(' - ')
}

function getSaleUserName(sale: SalesUkraineSale): string {
  const user = sale.UpdateUser || sale.User
  const surnameFirst = [user?.LastName, user?.FirstName].filter(Boolean).join(' ').trim()

  return (
    surnameFirst
    || user?.FullName?.trim()
    || user?.Name?.trim()
    || user?.Abbreviation?.trim()
    || ''
  )
}

function getSaleStatusKey(sale: SalesUkraineSale): string {
  return getSaleLifecycleStatusKey(sale.BaseLifeCycleStatus?.SaleLifeCycleType ?? sale.BaseLifeCycleStatus?.Name)
}

function getSaleStatusLabel(sale: SalesUkraineSale): string {
  const statusKey = getSaleStatusKey(sale)
  const label = translate(STATUS_LABELS[statusKey] || sale.BaseLifeCycleStatus?.Name || displayValue(statusKey))

  return sale.IsVatSale ? `(${translate('ПДВ')}) ${label}` : label
}

function getPaymentStatusLabel(sale: SalesUkraineSale): string {
  const key = getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)

  return translate(PAYMENT_STATUS_LABELS[key] || sale.BaseSalePaymentStatus?.Name || '')
}

function getPaymentStatusTone(sale: SalesUkraineSale): string {
  switch (getStatusTypeKey(sale.BaseSalePaymentStatus?.SalePaymentStatusType)) {
    case '0':
      return 'danger'
    case '1':
    case '2':
      return 'success'
    case '3':
      return 'warning'
    case '4':
      return 'info'
    default:
      return 'neutral'
  }
}

function getSaleStatusPillClass(sale: SalesUkraineSale): string {
  return getPillClassFromColor(STATUS_COLORS[getSaleStatusKey(sale)])
}

function getPaymentStatusPillClass(sale: SalesUkraineSale): string {
  return getPillClassFromTone(getPaymentStatusTone(sale))
}

function getPillClassFromTone(tone: string): string {
  switch (tone) {
    case 'danger':
      return 'is-red'
    case 'success':
      return 'is-green'
    case 'warning':
      return 'is-orange'
    case 'info':
      return ''
    default:
      return 'is-gray'
  }
}

function getPillClassFromColor(color?: string): string {
  switch (color) {
    case 'green':
    case 'teal':
      return 'is-green'
    case 'orange':
      return 'is-orange'
    case 'yellow':
      return 'is-yellow'
    case 'red':
      return 'is-red'
    case 'gray':
      return 'is-gray'
    default:
      return ''
  }
}

function getRetailPaymentSuffix(sale: SalesUkraineSale): string {
  if (!sale.RetailClient) {
    return ''
  }

  return sale.IsFullPayment ? ' (ПО)' : ' (ЧО)'
}

function getSaleCurrencyCode(sale: SalesUkraineSale): string {
  return sale.ClientAgreement?.Agreement?.Currency?.Code || ''
}

function isNonVatEurAgreement(sale: SalesUkraineSale): boolean {
  return !sale.ClientAgreement?.Agreement?.WithVATAccounting && getSaleCurrencyCode(sale) === 'EUR'
}

function getSecondaryAmount(sale: SalesUkraineSale): number | null {
  return isNonVatEurAgreement(sale) ? getNumber(sale.TotalAmountEurToUah) : getNumber(sale.TotalAmount)
}

function getSecondaryAmountCode(sale: SalesUkraineSale): string {
  return isNonVatEurAgreement(sale) ? 'UAH' : 'EUR'
}

function getSaleUahRate(sale: SalesUkraineSale): number | null {
  const currencyCode = getSaleCurrencyCode(sale)

  if (currencyCode === 'UAH') {
    return null
  }

  const primaryAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const uahAmount = getNumber(sale.TotalAmountEurToUah)

  return primaryAmount && uahAmount ? uahAmount / primaryAmount : null
}

function getOrderItemUahAmount(
  item: SalesUkraineOrderItem,
  primaryAmount: number | null,
  uahRate?: number | null,
): number | null {
  const directAmount = getNumber(item.TotalAmountEurToUah)

  if (directAmount != null) {
    return directAmount
  }

  return primaryAmount != null && uahRate ? primaryAmount * uahRate : null
}

function getOrderItemProductName(item: SalesUkraineOrderItem): string {
  return item.Product?.NameUA || item.Product?.Name || ''
}

function getOrderItemProductCode(item: SalesUkraineOrderItem): string {
  return item.Product?.VendorCode || item.Product?.Articul || item.Product?.MainOriginalNumber || ''
}

function getSaleTransporterName(sale: SalesUkraineSale): string {
  return (
    sale.Transporter?.Name
    || sale.Transporter?.Title
    || sale.UpdateDataCarrier?.[0]?.Transporter?.Name
    || sale.UpdateDataCarrier?.[0]?.Transporter?.Title
    || ''
  )
}

function getTransporterImageUrl(sale: SalesUkraineSale): string {
  if (isSelfCheckoutTransporter(sale.Transporter) || isSelfCheckoutTransporter(sale.UpdateDataCarrier?.[0]?.Transporter)) {
    return ''
  }

  return sale.Transporter?.ImageUrl?.trim() || sale.UpdateDataCarrier?.[0]?.Transporter?.ImageUrl?.trim() || ''
}

function isSelfCheckoutTransporter(transporter: { CssClass?: string | null } | null | undefined): boolean {
  return transporter?.CssClass === 'self_checkout_item_class'
}

function getSaleDeliveryAddress(sale: SalesUkraineSale): string {
  const address = sale.DeliveryRecipientAddress
  const carrier = sale.UpdateDataCarrier?.[0]

  return (
    address?.Value
    || [address?.City, address?.Department].filter(Boolean).join(', ')
    || [carrier?.City, carrier?.Department].filter(Boolean).join(', ')
    || ''
  )
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value !== 'string' || !value) {
    return null
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number)
    const dateOnly = new Date(year, month - 1, day)

    return Number.isNaN(dateOnly.getTime()) ? null : dateOnly
  }

  const parsed = new Date(value)

  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatDate(value: Date | null): string {
  return value ? rowDateFormatter.format(value) : ''
}

function formatTime(value: Date | null): string {
  return value ? rowTimeFormatter.format(value) : ''
}

function formatAmount(value: number | null): string {
  return typeof value === 'number' ? amountFormatter.format(value) : displayValue(value)
}

function getNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }

  if (typeof value === 'string') {
    const parsed = Number(value)

    return Number.isFinite(parsed) ? parsed : null
  }

  return null
}

function displayValue(value: unknown): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : ''
  }

  if (typeof value === 'string') {
    return value.trim() || ''
  }

  return ''
}
