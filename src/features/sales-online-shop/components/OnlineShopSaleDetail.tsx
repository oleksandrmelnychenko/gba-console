import { Badge, Box, Text, Tooltip } from '@mantine/core'
import { Globe, Receipt, ReceiptText, Tag, Truck } from 'lucide-react'
import { isValidElement, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/useI18n'
import { getOrganizationDisplayName } from '../../../shared/organizations/organizationDisplayName'
import { saleAgreementLabel } from '../../../shared/saleAgreementLabel'
import { TransporterNameWithIcon } from '../../../shared/transporter-icons/TransporterIcon'
import { OverflowText } from '../../../shared/ui/OverflowText'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  displayValue,
  formatAmount,
  formatDate,
  formatTime,
  getNumber,
  getOrderItemProductCode,
  getOrderItemProductName,
  getOrderItemUahAmount,
  getPaymentStatusLabel,
  getPaymentStatusPillClass,
  getRetailClientLine,
  getRetailPaymentSuffix,
  getSaleClientDisplayName,
  getSaleClientName,
  getSaleCurrencyCode,
  getSaleDate,
  getSaleDeliveryAddress,
  getSaleStatusKey,
  getSaleStatusLabel,
  getSaleStatusPillClass,
  getSaleTransporterName,
  getSaleUahRate,
  getSaleUserName,
  getSecondaryAmount,
  getSecondaryAmountCode,
  isUnpaidSale,
  type SalesOnlineShopSaleWithDelivery,
} from '../pages/salesOnlineShopHelpers'
import type { SalesOnlineShopOrderItem, SalesOnlineShopSale } from '../types'

export function SaleSourceIcon({ sale }: { sale: SalesOnlineShopSale }) {
  const { t } = useI18n()
  const source = sale.Order?.OrderSource
  const lifecycleStatusKey = getSaleStatusKey(sale)
  const isInvoiceStage = lifecycleStatusKey === 'Packaging' || lifecycleStatusKey === 'Packaged'

  const indicator =
    source === 0
      ? { icon: <Globe size={14} />, label: t('Інтернет-магазин') }
      : source === 2
        ? { icon: <Tag size={14} />, label: t('Пропозиція') }
        : isInvoiceStage
          ? { icon: <ReceiptText size={14} />, label: t('Накладна') }
          : { icon: <Receipt size={14} />, label: t('Рахунок') }

  return (
    <Tooltip label={indicator.label}>
      <Box c="gray.6" style={{ display: 'inline-flex' }}>
        {indicator.icon}
      </Box>
    </Tooltip>
  )
}

export function SaleDetail({ sale }: { sale: SalesOnlineShopSale }) {
  const { t } = useI18n()
  const orderItems = Array.isArray(sale.Order?.OrderItems) ? sale.Order.OrderItems : []
  const date = getSaleDate(sale)
  const primaryAmount = getNumber(sale.TotalAmountLocal) ?? getNumber(sale.TotalAmount)
  const secondaryAmount = getSecondaryAmount(sale)
  const vatAmount = sale.IsVatSale ? getNumber(sale.Order?.TotalVat) : null
  const currencyCode = getSaleCurrencyCode(sale)
  const secondaryCurrencyCode = getSecondaryAmountCode(sale)
  const deliverySale = sale as SalesOnlineShopSaleWithDelivery
  const retailClientLine = getRetailClientLine(sale)
  const showUahPrices = !sale.IsVatSale && currencyCode !== 'UAH'
  const uahRate = getSaleUahRate(sale)
  const clientRows: Array<[string, unknown]> = [
    [t('Клієнт'), getSaleClientName(sale)],
    [t('Договір'), saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name)],
    [t('Організація'), <TableChip tone="product" value={getOrganizationDisplayName(sale.ClientAgreement?.Agreement?.Organization)} />],
    [t('Телефон'), sale.ClientAgreement?.Client?.MobileNumber || sale.ClientAgreement?.Client?.PhoneNumber],
  ]

  if (retailClientLine) {
    clientRows.splice(1, 0, [t('Retail-клієнт'), retailClientLine])
  }

  return (
    <div className="sale-detail-sheet">
      <section className="sale-detail-hero">
        <div className="sale-detail-hero-copy">
          <div className="sale-detail-kicker">
            <SaleSourceIcon sale={sale} />
            <TableChip tone="document" value={sale.SaleNumber?.Value} />
            {date && (
              <>
                <span className="sale-detail-dot" />
                <span>
                  {formatDate(date)} {formatTime(date)}
                </span>
              </>
            )}
          </div>
          <OverflowText className="sale-detail-title">
            {displayValue(getSaleClientDisplayName(sale))}
          </OverflowText>
          <OverflowText className="sale-detail-subtitle">
            {displayValue(saleAgreementLabel(sale.ClientAgreement?.Agreement?.Name))}
          </OverflowText>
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
            {sale.MisplacedSaleId && <span className="app-role-pill sale-detail-pill is-red">{t('Часткова продажа')}</span>}
            {sale.IsPrinted && <span className="app-role-pill sale-detail-pill is-gray">{t('Друковано')}</span>}
          </div>
        </div>

        <div className={`sale-detail-total${isUnpaidSale(sale) ? ' is-unpaid' : ''}`}>
          <span className="sale-detail-total-label">{t('Сума')}</span>
          <strong className="app-money">{formatAmount(primaryAmount)}</strong>
          <TableChip tone="source" value={currencyCode} />
        </div>
      </section>

      <div className="sale-detail-metrics">
        <SaleDetailMetric label={t('Позиції')} value={displayValue(orderItems.length)} />
        <SaleDetailMetric label={t('ПДВ')} value={formatAmount(vatAmount)} />
        <SaleDetailMetric label={displayValue(secondaryCurrencyCode)} value={formatAmount(secondaryAmount)} />
        <div className="sale-detail-metric"><span>{t('Менеджер')}</span><TableChip tone="warning" value={getSaleUserName(sale)} /></div>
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
          rows={clientRows}
        />
        <SaleDetailSection
          icon={<Truck size={15} />}
          title={t('Доставка')}
          rows={[
            [
              t('Перевізник'),
              <TransporterNameWithIcon
                cssClass={sale.Transporter?.CssClass}
                imageUrl={sale.Transporter?.ImageUrl}
                name={getSaleTransporterName(sale)}
                size={18}
              />,
            ],
            [t('Отримувач'), deliverySale.DeliveryRecipient?.FullName],
            [t('Телефон'), deliverySale.DeliveryRecipient?.MobilePhone],
            [t('Адреса'), getSaleDeliveryAddress(sale)],
            [t('ТТН'), deliverySale.CustomersOwnTtn?.Number || sale.TTN],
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
          <div>
            <Text className="sale-detail-section-title">{t('Товари')}</Text>
            <Text className="sale-detail-section-subtitle">
              {orderItems.length} {t('позицій')}
            </Text>
          </div>
        </div>

        <div className="sale-detail-products-table">
          <div className={`sale-detail-products-head${showUahPrices ? ' has-uah-price' : ''}`}>
            <span>{t('Товар')}</span>
            <span>{t('К-сть')}</span>
            <span>{t('Ціна')}</span>
            {showUahPrices && <span>{t('Ціна')} UAH</span>}
            <span>{t('Сума')}</span>
          </div>
          <div className="sale-detail-products-body">
            {orderItems.length > 0 ? (
              orderItems.map((item, index) => (
                <SaleDetailProductRow
                  key={String(item.NetUid || item.Id || index)}
                  item={item}
                  currencyCode={currencyCode}
                  showUah={showUahPrices}
                  uahRate={uahRate}
                />
              ))
            ) : (
              <div className="sale-detail-products-empty">{t('Товарів не знайдено')}</div>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}

function SaleDetailMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="sale-detail-metric">
      <span>{label}</span>
      <OverflowText strong>{value}</OverflowText>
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
            {isValidElement(value) ? (
              <div className="sale-detail-row-value">{value}</div>
            ) : (
              <OverflowText strong>{displayValue(value)}</OverflowText>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function SaleDetailProductRow({
  currencyCode,
  item,
  showUah,
  uahRate,
}: {
  currencyCode: string
  item: SalesOnlineShopOrderItem
  showUah?: boolean
  uahRate?: number | null
}) {
  const amount = getNumber(item.TotalAmountLocal) ?? getNumber(item.TotalAmount)
  const qty = getNumber(item.Qty)
  const unitPrice = amount != null && qty ? amount / qty : null
  const uahAmount = showUah ? getOrderItemUahAmount(item, amount, uahRate) : null
  const uahUnitPrice = uahAmount != null && qty ? uahAmount / qty : null

  return (
    <div className={`sale-detail-product-row${showUah ? ' has-uah-price' : ''}`}>
      <div className="sale-detail-product-name">
        <span className="sale-detail-product-icon" aria-hidden="true">
          <Tag size={14} />
        </span>
        <div className="sale-detail-product-copy">
          <OverflowText className="sale-detail-product-title">
            {displayValue(getOrderItemProductName(item))}
          </OverflowText>
          <OverflowText className="sale-detail-product-subtitle">
            {displayValue(getOrderItemProductCode(item))}
          </OverflowText>
        </div>
      </div>
      <span className="sale-detail-product-value is-numeric">{displayValue(qty)}</span>
      <span className="app-money sale-detail-product-value">{formatAmount(unitPrice)}</span>
      {showUah && (
        <span className="app-money sale-detail-product-value is-uah">
          {formatAmount(uahUnitPrice)} <small>UAH</small>
        </span>
      )}
      <span className="app-money sale-detail-product-amount">
        {formatAmount(amount)} <small>{displayValue(currencyCode)}</small>
        {uahAmount != null && <small className="sale-detail-product-uah">{formatAmount(uahAmount)} грн</small>}
      </span>
    </div>
  )
}
