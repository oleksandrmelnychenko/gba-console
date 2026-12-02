import { Box, Text } from '@mantine/core'
import { TableChip } from '../../../../shared/ui/TableChip'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { getWizardConvertedCurrencyCode } from './wizardProductPricing'
import {
  getWizardProductNumber,
  getWizardRelatedAvailabilityStatus,
  type WizardSaleProduct,
} from './wizardSaleProduct'

const amountFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2, minimumFractionDigits: 2 })
const qtyFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 })

export function WizardRelatedProductMetrics({ product, setQty, isVatSale, localCurrencyCode }: {
  product: WizardSaleProduct
  setQty?: number
  isVatSale: boolean
  localCurrencyCode: string
}) {
  const { t } = useI18n()
  const localPrice = getWizardProductNumber(product.CurrentPriceEurToUah) ?? getWizardProductNumber(product.CurrentLocalPrice) ?? 0
  const availability = getWizardRelatedAvailabilityStatus(product, isVatSale)
  const unit = product.MeasureUnit?.Name?.trim() ?? ''
  const qtyValue = unit ? `${qtyFormatter.format(availability.qty)} ${unit}` : qtyFormatter.format(availability.qty)

  const statusMeta = availability.status === 'available'
    ? { label: t('Доступні'), labelClass: 'is-available', chipTone: 'success' as const }
    : availability.status === 'on_way'
      ? { label: t('В дорозі'), labelClass: 'is-on-way', chipTone: 'warning' as const }
      : { label: t('Немає в наявності'), labelClass: 'is-unavailable', chipTone: 'neutral' as const }

  return (
    <Box className="new-sale-related-row__metrics">
      <Box className="new-sale-related-row__metric">
        <Text className={`new-sale-related-row__metric-label ${statusMeta.labelClass}`}>{statusMeta.label}</Text>
        {/* Search-payload sellable qty (stable across focus) so the number does
            not jump when switching between analogues as the detailed snapshot
            loads for the focused row (bug #17). */}
        <TableChip tone={statusMeta.chipTone} value={qtyValue} />
        {setQty != null && (
          <Text className="new-sale-related-row__set-qty">{t('У комплекті')}: {qtyFormatter.format(setQty)}</Text>
        )}
      </Box>
      <Box className="new-sale-related-row__metric">
        <TableChip tone="source" value="EUR" />
        <Text className="new-sale-related-row__amount app-money">{amountFormatter.format(getWizardProductNumber(product.CurrentPrice) ?? 0)}</Text>
      </Box>
      <Box className="new-sale-related-row__metric">
        <TableChip tone="source" value={getWizardConvertedCurrencyCode(localCurrencyCode)} />
        <Text className="new-sale-related-row__amount app-money">{amountFormatter.format(localPrice)}</Text>
      </Box>
    </Box>
  )
}
