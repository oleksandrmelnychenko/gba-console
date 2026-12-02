import { ActionIcon, Box } from '@mantine/core'
import { X } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useI18n } from '../../../../shared/i18n/useI18n'
import type { SalesUkraineOrderItem } from '../../types'
import type { WizardSplitOrderItem } from './wizardSplitSale'
import type { WizardCartSelection } from './wizardCartMutation'
import { WizardCartEditTable } from './WizardCartEditTable'
import { getCurrentCartEditRows, getSplitCartEditRows } from './wizardCartEditModel'
export type { WizardCartSelection } from './wizardCartMutation'

export function EditShoppingCartOverlay({
  busy = false,
  currentItems,
  isSplit,
  isVatSale = false,
  onClose,
  onEdit,
  selected,
  splitItems,
  useEurToUah = true,
}: {
  busy?: boolean
  currentItems: SalesUkraineOrderItem[]
  isSplit: boolean
  isVatSale?: boolean
  onClose: () => void
  onEdit: (selection: WizardCartSelection) => void
  selected: WizardCartSelection | null
  splitItems: WizardSplitOrderItem[]
  useEurToUah?: boolean
}) {
  const { t } = useI18n()
  const rootRef = useRef<HTMLDivElement | null>(null)

  const selectedList = selected?.list
  const selectedIndex = selected?.index
  useEffect(() => {
    if (selectedIndex == null) {
      return
    }

    const row = rootRef.current?.querySelector('.data-table-row.is-selected')
    row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selectedList, selectedIndex, currentItems, splitItems, isSplit])

  const currentRows = useMemo(
    () => getCurrentCartEditRows(currentItems, { isVatSale, useEurToUah }),
    [currentItems, isVatSale, useEurToUah],
  )
  const splitRows = useMemo(
    () => getSplitCartEditRows(splitItems, { isVatSale, useEurToUah }),
    [isVatSale, splitItems, useEurToUah],
  )

  return (
    <Box
      className="new-sale-cart-edit-overlay"
      ref={rootRef}
      aria-modal="true"
      aria-label={t('Редагування кошика')}
      role="dialog"
    >
      <Box className="new-sale-cart-edit-overlay__frame">
        <ActionIcon
          aria-label={t('Закрити')}
          className="new-sale-cart-edit-overlay__close"
          size={32}
          variant="subtle"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </ActionIcon>
        <Box className="new-sale-cart-edit-overlay__content">
          <WizardCartEditTable
            busy={busy}
            discountHeader={t('% Руч. зн.')}
            list="current"
            onEdit={onEdit}
            rows={currentRows}
            selectedIndex={selected?.list === 'current' ? selected.index : null}
            title=""
          />
          {isSplit && (
            <WizardCartEditTable
              busy={busy}
              discountHeader={t('% Зн.')}
              list="split"
              onEdit={onEdit}
              rows={splitRows}
              selectedIndex={selected?.list === 'split' ? selected.index : null}
              title={t('Нова накладна з рахунку')}
            />
          )}
        </Box>
      </Box>
    </Box>
  )
}
