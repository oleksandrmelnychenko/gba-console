import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DirectSupplyOrder, SupplyInvoice } from '../types'
import { DirectOrderInvoicesSummary, type InvoiceAmountsChange } from './DirectOrderInvoicesSummary'

vi.mock('../../../shared/i18n/useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key }),
}))

describe('DirectOrderInvoicesSummary', () => {
  it('shows the attached invoice facts and documents on the logistics path', () => {
    renderSummary({
      ClientAgreement: {
        Agreement: {
          Currency: { Code: 'USD' },
        },
      },
      SupplyInvoices: [
        {
          DateFrom: '2026-08-25T03:00:00',
          InvoiceDocuments: [
            {
              DocumentUrl: 'http://files.example.test/invoice.jpg',
              FileName: 'invoice.jpg',
              NetUid: '890bc878-7c89-4052-8875-c55b4122d230',
            },
            {
              Deleted: true,
              FileName: 'deleted.pdf',
              NetUid: '55ec3d6c-4004-4c64-85d3-558c63455d1e',
            },
          ],
          NetUid: 'f7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-2435-A',
          SupplyInvoiceDeliveryDocuments: [
            {
              DocumentUrl: 'http://files.example.test/invoice.jpg',
              FileName: 'invoice.jpg',
              NetUid: '890bc878-7c89-4052-8875-c55b4122d230',
            },
          ],
          TotalNetPrice: 31439.43,
          TotalNetPriceWithVat: 37727.32,
          TotalQuantity: 47,
          TotalVatAmount: 6287.89,
        },
      ],
    })

    const invoice = screen.getByRole('group', { name: 'Інвойс INV-2435-A' })

    expect(within(invoice).getByText('INV-2435-A')).not.toBeNull()
    expect(within(invoice).getByText(/25\.08\.26/)).not.toBeNull()
    expect(within(invoice).getByText('USD')).not.toBeNull()
    expect(within(invoice).getByText('47')).not.toBeNull()
    expect(within(invoice).getByRole('group', { name: 'Сума нетто' }).textContent).toMatch(/31\s439,43/)
    expect(within(invoice).getByText(/6\s287,89/)).not.toBeNull()
    expect(within(invoice).getByText(/37\s727,32/)).not.toBeNull()
    expect(within(invoice).getByRole('link', { name: 'invoice.jpg' }).getAttribute('href'))
      .toBe('http://files.example.test/invoice.jpg')
    expect(within(invoice).queryAllByRole('link', { name: 'invoice.jpg' })).toHaveLength(1)
    expect(within(invoice).queryByText('deleted.pdf')).toBeNull()
  })

  it('shows every attached invoice independently', () => {
    renderSummary({
      SupplyInvoices: [
        {
          NetUid: 'a7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-2435-A',
          TotalNetPrice: 100.01,
        },
        {
          NetUid: 'b7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-2435-B',
          TotalNetPrice: 200.02,
        },
      ],
    })

    const firstInvoice = screen.getByRole('group', { name: 'Інвойс INV-2435-A' })
    const secondInvoice = screen.getByRole('group', { name: 'Інвойс INV-2435-B' })

    expect(within(firstInvoice).getByRole('group', { name: 'Сума нетто' }).textContent).toContain('100,01')
    expect(within(secondInvoice).getByRole('group', { name: 'Сума нетто' }).textContent).toContain('200,02')
  })

  it('allows the discount to be edited after the invoice exists', () => {
    const onSaveDiscount = vi.fn().mockResolvedValue(undefined)

    renderSummary({
      SupplyInvoices: [
        {
          DeliveryAmount: 50,
          DiscountAmount: 25,
          NetPrice: 1_000,
          NetUid: 'a7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-EDIT',
          TotalNetPrice: 0,
        },
      ],
    }, { canEditAmounts: true, onSaveAmounts: onSaveDiscount })

    const invoice = screen.getByRole('group', { name: 'Інвойс INV-EDIT' })
    const discountInput = within(invoice).getByRole('textbox', { name: 'Знижка' })

    expect(within(invoice).getByRole('group', { name: 'Сума нетто' }).textContent).toMatch(/1\s000,00/)
    expect(within(invoice).getByRole('group', { name: 'До сплати' }).textContent).toMatch(/1\s025,00/)

    fireEvent.change(discountInput, { target: { value: '125.37' } })
    fireEvent.click(within(invoice).getAllByRole('button', { name: 'Зберегти доставку і знижку' })[1])

    expect(onSaveDiscount).toHaveBeenCalledWith(
      expect.objectContaining({ Number: 'INV-EDIT' }),
      { deliveryAmount: 50, discountAmount: 125.37 },
    )
    expect(within(invoice).getByRole('group', { name: 'До сплати' }).textContent).toContain('924,63')
  })

  it('allows the delivery amount to be entered on the logistics path', () => {
    const onSaveAmounts = vi.fn().mockResolvedValue(undefined)

    renderSummary({
      SupplyInvoices: [
        {
          DeliveryAmount: 0,
          DiscountAmount: 0,
          NetPrice: 1_000,
          NetUid: 'c7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-DELIVERY',
        },
      ],
    }, { canEditAmounts: true, onSaveAmounts })

    const invoice = screen.getByRole('group', { name: 'Інвойс INV-DELIVERY' })
    const deliveryInput = within(invoice).getByRole('textbox', { name: 'Доставка' }) as HTMLInputElement
    const saveButtons = within(invoice).getAllByRole('button', { name: 'Зберегти доставку і знижку' }) as HTMLButtonElement[]

    expect(deliveryInput.disabled).toBe(false)
    expect(saveButtons[0].disabled).toBe(true)

    fireEvent.change(deliveryInput, { target: { value: '240.5' } })

    expect(within(invoice).getByRole('group', { name: 'До сплати' }).textContent).toMatch(/1\s240,50/)

    fireEvent.click(saveButtons[0])

    expect(onSaveAmounts).toHaveBeenCalledWith(
      expect.objectContaining({ Number: 'INV-DELIVERY' }),
      { deliveryAmount: 240.5, discountAmount: 0 },
    )
  })

  it('shows delivery as read-only without the edit invoice right', () => {
    renderSummary({
      SupplyInvoices: [
        {
          DeliveryAmount: 75,
          NetPrice: 1_000,
          NetUid: 'd7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-READONLY',
        },
      ],
    })

    const invoice = screen.getByRole('group', { name: 'Інвойс INV-READONLY' })

    expect(within(invoice).queryByRole('textbox', { name: 'Доставка' })).toBeNull()
    expect(within(invoice).getByRole('group', { name: 'Доставка' }).textContent).toContain('75,00')
  })

  it('rejects a discount greater than invoice net plus delivery', () => {
    const onSaveDiscount = vi.fn().mockResolvedValue(undefined)

    renderSummary({
      SupplyInvoices: [
        {
          DeliveryAmount: 50,
          DiscountAmount: 0,
          NetPrice: 1_000,
          NetUid: 'a7c7de11-1c08-4835-8a69-d217b808a53e',
          Number: 'INV-LIMIT',
        },
      ],
    }, { canEditAmounts: true, onSaveAmounts: onSaveDiscount })

    const invoice = screen.getByRole('group', { name: 'Інвойс INV-LIMIT' })

    fireEvent.change(within(invoice).getByRole('textbox', { name: 'Знижка' }), {
      target: { value: '1050.01' },
    })

    expect(within(invoice).getByText(/Знижка не може перевищувати/)).not.toBeNull()
    expect((within(invoice).getAllByRole('button', { name: 'Зберегти доставку і знижку' })[1] as HTMLButtonElement).disabled).toBe(true)
    expect(onSaveDiscount).not.toHaveBeenCalled()
  })

  it('renders no invoice block before an invoice is attached', () => {
    renderSummary({ SupplyInvoices: [] })

    expect(screen.queryByText('Інвойс')).toBeNull()
    expect(screen.queryByText('Документів немає')).toBeNull()
  })
})

function renderSummary(
  order: DirectSupplyOrder,
  options: {
    canEditAmounts?: boolean
    onSaveAmounts?: (invoice: SupplyInvoice, amounts: InvoiceAmountsChange) => Promise<void>
  } = {},
) {
  render(
    <MantineProvider env="test">
      <DirectOrderInvoicesSummary
        canEditAmounts={options.canEditAmounts}
        order={order}
        onSaveAmounts={options.onSaveAmounts}
      />
    </MantineProvider>,
  )
}
