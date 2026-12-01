import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { processOffer } from '../api/salesOffersApi'
import { OfferCard } from './OfferCard'
import { OfferReasonDrawer } from './OfferReasonDrawer'
import { OFFER_PROCESSING_STATUS, type ClientShoppingCart } from '../types'

vi.mock('../api/salesOffersApi', () => ({
  processOffer: vi.fn(async () => undefined),
}))
vi.mock('../../auth/usePermissions', () => ({
  usePermissions: () => ({ can: () => true }),
}))
vi.mock('@mantine/notifications', () => ({
  notifications: { show: vi.fn() },
}))
vi.mock('../../products/components/ProductCardModal', () => ({
  ProductCardModal: ({ productNetId }: { productNetId: string | null }) => productNetId ? <div role="dialog">{productNetId}</div> : null,
}))

const item = { NetUid: 'item-1', Product: { NetUid: 'product-1', VendorCode: 'P-001', Name: 'Тестовий товар' }, Qty: 4, OrderedQty: 1, TotalAmount: 125.5 }
const offer: ClientShoppingCart = { NetUid: 'offer-1', Number: 'OF-123', IsOfferProcessed: true, OfferProcessingStatus: OFFER_PROCESSING_STATUS.PartiallyProcessed, OrderItems: [item] }
function renderOffer(overrides: Partial<React.ComponentProps<typeof OfferCard>> = {}) {
  const props = { offer, canDelete: true, canEdit: true, canExtendValidity: true, expanded: true,
    onCopyLink: vi.fn(), onDelete: vi.fn(), onOpenItemReason: vi.fn(), onOpenReason: vi.fn(), onRestart: vi.fn(), onToggle: vi.fn(), ...overrides }
  const view = render(<MantineProvider><I18nProvider><OfferCard {...props} /></I18nProvider></MantineProvider>)
  return { ...view, props }
}

describe('OfferCard actions and expanded lines', () => {
  it('keeps copying and deletion separate from expansion and exposes its current state', () => {
    const { props } = renderOffer()
    const toggle = screen.getByRole('button', { name: 'Згорнути' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Копіювати посилання' }))
    fireEvent.click(screen.getByRole('button', { name: 'Видалити' }))
    expect(props.onCopyLink).toHaveBeenCalledWith(offer)
    expect(props.onDelete).toHaveBeenCalledWith(offer)
    expect(props.onToggle).not.toHaveBeenCalled()
    fireEvent.click(toggle)
    expect(props.onToggle).toHaveBeenCalledWith(offer)
  })

  it('preserves product opening and the exact item passed to the accessible reason action', () => {
    const { props } = renderOffer()
    const table = screen.getByRole('table', { name: 'Товари пропозиції' })
    expect(within(table).getAllByRole('columnheader')).toHaveLength(5)
    fireEvent.click(within(table).getByRole('button', { name: 'Причини' }))
    expect(props.onOpenItemReason).toHaveBeenCalledWith(offer, item)
    fireEvent.click(within(table).getByRole('button', { name: 'Тестовий товар' }))
    expect(screen.getByRole('dialog').textContent).toBe('product-1')
  })

  it('does not expose mutation controls without permissions', () => {
    renderOffer({ canDelete: false, canEdit: false, canExtendValidity: false })
    expect(screen.queryByRole('button', { name: 'Видалити' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Причини' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Перезапустити' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Копіювати посилання' })).toBeTruthy()
  })

  it('only exposes restart for an unprocessed offer with extension permission', () => {
    const pending = { ...offer, OfferProcessingStatus: OFFER_PROCESSING_STATUS.NotProcessed }
    const { props } = renderOffer({ offer: pending })
    fireEvent.click(screen.getByRole('button', { name: 'Перезапустити' }))
    expect(props.onRestart).toHaveBeenCalledWith(pending)
    expect(screen.queryByRole('button', { name: 'Видалити' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Копіювати посилання' })).toBeNull()
  })

  it('preserves sibling OrderItems, Comment, ClientAgreement, and ValidUntil when saving a single-item reason', async () => {
    const siblingItem = {
      Comment: 'sibling note',
      NetUid: 'item-2',
      OrderedQty: 0,
      Product: { Name: 'Сусідній товар', NetUid: 'product-2', VendorCode: 'P-002' },
      Qty: 2,
    }
    const fullOffer: ClientShoppingCart = {
      ...offer,
      ClientAgreement: { Id: 77, NetUid: 'agreement-77' },
      Comment: 'offer-level comment',
      OrderItems: [item, siblingItem],
      ValidUntil: '2026-12-31T23:59:59',
    }
    const onSaved = vi.fn()

    render(
      <MantineProvider>
        <I18nProvider>
          <OfferReasonDrawer
            opened
            offer={fullOffer}
            targetItem={item}
            onClose={vi.fn()}
            onSaved={onSaved}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByLabelText('Коментар')).toBeNull()
    fireEvent.change(screen.getByLabelText('Причина'), { target: { value: 'Клієнт обрав аналог' } })
    fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))

    await waitFor(() => expect(processOffer).toHaveBeenCalledOnce())
    expect(vi.mocked(processOffer).mock.calls[0]?.[0]).toMatchObject({
      ClientAgreement: { Id: 77, NetUid: 'agreement-77' },
      Comment: 'offer-level comment',
      NetUid: 'offer-1',
      OrderItems: [
        expect.objectContaining({ Comment: 'Клієнт обрав аналог', NetUid: 'item-1' }),
        expect.objectContaining({ Comment: 'sibling note', NetUid: 'item-2' }),
      ],
      ValidUntil: '2026-12-31T23:59:59',
    })
    expect(onSaved).toHaveBeenCalledOnce()
  })
})
