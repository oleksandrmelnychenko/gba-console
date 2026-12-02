import { ScrollArea, Text } from '@mantine/core'
import { CreditCard } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { TableChip } from '../../../shared/ui/TableChip'
import {
  getCompactOrganizationName,
  getMaskedPaymentRegisterNumber,
  getPaymentCardBrand,
  getPaymentCardBrandLabel,
  getPaymentRegisterCurrency,
  isSeoActionCellEventTarget,
} from '../onlineShopSeoHelpers'
import type { OnlineShopPaymentRegister } from '../types'
import { displayValue } from '../utils'

export function SeoShopDataSection({
  action,
  children,
  className,
  count,
  hideCount,
  title,
}: {
  action?: ReactNode
  children: ReactNode | ((toolbarPortalTarget: Element | null) => ReactNode)
  className?: string
  count: number
  hideCount?: boolean
  title: ReactNode
}) {
  const [toolbarPortalTarget, setToolbarPortalTarget] = useState<HTMLDivElement | null>(null)

  return (
    <section className={['seo-shop-data-section', className].filter(Boolean).join(' ')}>
      <div className="seo-shop-data-section-header">
        <div className="seo-shop-data-section-title">
          <span className="seo-shop-data-section-copy">
            <Text className="seo-shop-data-section-name">{title}</Text>
          </span>
        </div>

        <div className="seo-shop-data-section-meta">
          {!hideCount ? <Text className="seo-shop-data-section-count">{count}</Text> : null}
          {typeof children === 'function' ? (
            <div ref={setToolbarPortalTarget} className="app-filter-table-toolbar-slot seo-shop-data-section-table-toolbar" />
          ) : null}
          {action ? <div className="seo-shop-data-section-actions">{action}</div> : null}
        </div>
      </div>

      <div className="seo-shop-data-section-body">
        {typeof children === 'function' ? children(toolbarPortalTarget) : children}
      </div>
    </section>
  )
}

export function SeoShopCardList({
  cards,
  emptyText,
  isLoading,
  loadingText,
  maxHeight,
  onSelectCard,
}: {
  cards: OnlineShopPaymentRegister[]
  emptyText: ReactNode
  isLoading?: boolean
  isSaving: boolean
  loadingText: ReactNode
  maxHeight?: string
  onSelectCard?: (register: OnlineShopPaymentRegister) => Promise<void>
}) {
  return (
    <div className="seo-shop-data-list">
      <ScrollArea.Autosize mah={maxHeight} type="auto">
        <div className="seo-shop-data-list-body is-bank-card-tiles">
          {isLoading ? (
            <div className="seo-shop-data-list-empty">{loadingText}</div>
          ) : cards.length ? (
            cards.map((register, index) => {
              const registerKey = String(register.NetUid || register.Id || index)
              const isSelected = Boolean(register.IsSelected)
              const cardBrand = getPaymentCardBrand(register)
              const organizationName = displayValue(getCompactOrganizationName(register.Organization))

              return (
                <div
                  className={`seo-shop-data-list-item is-bank-card is-${cardBrand}${isSelected ? ' is-active' : ''}`}
                  key={registerKey}
                  role={onSelectCard ? 'button' : undefined}
                  tabIndex={onSelectCard ? 0 : undefined}
                  onClick={onSelectCard ? (event) => {
                    if (isSeoActionCellEventTarget(event.target)) {
                      return
                    }

                    void onSelectCard(register)
                  } : undefined}
                  onKeyDown={onSelectCard ? (event) => {
                    if (isSeoActionCellEventTarget(event.target)) {
                      return
                    }

                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      void onSelectCard(register)
                    }
                  } : undefined}
                >
                  <div className="seo-shop-bank-card-surface">
                    <div className="seo-shop-bank-card-top">
                      <span className="seo-shop-bank-card-chip" aria-hidden>
                        <CreditCard size={16} />
                      </span>
                      <span className={`seo-shop-bank-card-brand is-${cardBrand}`}>
                        <span className="seo-shop-bank-card-brand-mark" aria-hidden />
                        {getPaymentCardBrandLabel(cardBrand)}
                      </span>
                    </div>

                    <Text className="seo-shop-bank-card-number">
                      {displayValue(getMaskedPaymentRegisterNumber(register))}
                    </Text>

                    <div className="seo-shop-bank-card-bottom">
                      <TableChip tone="product" value={organizationName} />
                      <span className="seo-shop-bank-card-badges">
                        <span className={`seo-shop-bank-card-state${isSelected ? ' is-active' : ' is-inactive'}`}>
                          {isSelected ? 'Вибрана' : 'Не вибрана'}
                        </span>
                        <TableChip tone="source" value={displayValue(getPaymentRegisterCurrency(register))} />
                      </span>
                    </div>
                  </div>
                </div>
              )
            })
          ) : (
            <div className="seo-shop-data-list-empty">
              <CreditCard size={20} strokeWidth={1.6} aria-hidden />
              <span>{emptyText}</span>
            </div>
          )}
        </div>
      </ScrollArea.Autosize>
    </div>
  )
}
