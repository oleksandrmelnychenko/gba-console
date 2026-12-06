import { Group, SegmentedControl, Text } from '@mantine/core'
import { LayoutList, ShoppingCart, Table2 } from 'lucide-react'
import { useMemo, useState, type RefObject } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import { TableChip } from '../../../../shared/ui/TableChip'
import { roundMoney } from '../../saleMoney'
import type { SalesUkraineOrderItem, SalesUkraineSale } from '../../types'
import { getWizardCartTotals } from './wizardCartTotals'
import { WizardShoppingCartGrid } from './WizardShoppingCartGrid'
import { WizardCartCards } from './WizardCartCards'
import { useWizardCartPricing } from './useWizardCartPricing'
import './wizard-cart-sheet.css'

const amountFormatter = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const qtyFormatter = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 3 })

export function WizardCartSheet({
  agreementNetId,
  busy,
  cartContainerRef,
  isVatSale = false,
  items,
  localCurrencyCode,
  overlayActive = false,
  sale,
  totalVat,
  useEurToUah,
  onCrossSell,
  onEditCart,
  onRemove,
  onRowClick,
}: {
  agreementNetId?: string | null
  busy: boolean
  cartContainerRef?: RefObject<HTMLElement | null>
  isVatSale?: boolean
  items: SalesUkraineOrderItem[]
  localCurrencyCode: string
  opened?: boolean
  overlayActive?: boolean
  sale?: SalesUkraineSale | null
  totalVat?: number
  useEurToUah: boolean
  onClose?: () => void
  onCrossSell?: (item: SalesUkraineOrderItem) => void
  onEditCart: () => void
  onOpen?: () => void
  onRemove?: (item: SalesUkraineOrderItem) => void
  onRowClick: (item: SalesUkraineOrderItem) => void
}) {
  const { t } = useI18n()
  const [toolbarTarget, setToolbarTarget] = useState<HTMLDivElement | null>(null)
  const [view, setView] = useState<'table' | 'cards'>('table')
  const { prices, retry } = useWizardCartPricing(items, agreementNetId, view === 'cards')
  const totals = useMemo(() => getWizardCartTotals(items, useEurToUah, sale), [items, useEurToUah, sale])

  return (
    <section
      ref={cartContainerRef}
      aria-label={t('Кошик')}
      className="wizard-cart-sheet-slot wizard-cart-inline"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (overlayActive) return
        if (event.key === 'F2') {
          event.preventDefault()
          event.stopPropagation()
          onEditCart()
        }
      }}
    >
      <div className="wizard-cart-inline__header app-table-chips">
        <Group className="wizard-cart-inline__title-group" gap={8} wrap="nowrap">
          <ShoppingCart aria-hidden size={18} />
          <Text fw={600} size="sm">{t('Кошик')}</Text>
          <TableChip value={items.length} />
          <SegmentedControl
            aria-label={t('Вигляд кошика')}
            className="wizard-cart-sheet__view"
            color="orange"
            data={[
              { value: 'table', label: <Group gap={6} wrap="nowrap"><Table2 size={15} /><span>{t('Таблиця')}</span></Group> },
              { value: 'cards', label: <Group gap={6} wrap="nowrap"><LayoutList size={15} /><span>{t('Картки')}</span></Group> },
            ]}
            size="xs"
            value={view}
            onChange={(value) => setView(value === 'cards' ? 'cards' : 'table')}
          />
        </Group>
        <div className="wizard-cart-inline__right">
          <div className="wizard-cart-sheet-summary__totals">
            <span className="wizard-cart-sheet-summary__quantity">
              {t('К-сть')}: <strong className="app-money">{qtyFormatter.format(totals.quantity)}</strong>
            </span>
            <span><strong className="app-money">{amountFormatter.format(totals.eur)}</strong><TableChip tone="source" value="EUR" /></span>
            <span><strong className="app-money">{amountFormatter.format(totals.local)}</strong><TableChip tone="source" value={localCurrencyCode} /></span>
            {totalVat != null && items.length > 0 && (
              <span className="wizard-cart-sheet__vat">
                {t('ПДВ')}: <strong className="app-money">{amountFormatter.format(roundMoney(totalVat))}</strong>
              </span>
            )}
          </div>
          <div ref={setToolbarTarget} className="wizard-cart-sheet__tools" />
        </div>
      </div>

      <div className="wizard-cart-inline__body">
        {view === 'cards' ? (
          <WizardCartCards
            agreementNetId={agreementNetId}
            busy={busy}
            items={items}
            localCurrencyCode={localCurrencyCode}
            prices={prices}
            onRetryPricing={retry}
            useEurToUah={useEurToUah}
            onCrossSell={onCrossSell}
            onRemove={onRemove}
            onRowClick={onRowClick}
          />
        ) : (
          <WizardShoppingCartGrid
            busy={busy}
            isVatSale={isVatSale}
            items={items}
            localCurrencyCode={localCurrencyCode}
            toolbarPortalTarget={toolbarTarget}
            totals={totals}
            useEurToUah={useEurToUah}
            onCrossSell={onCrossSell}
            onRemove={onRemove}
            onRowClick={onRowClick}
          />
        )}
      </div>
    </section>
  )
}
