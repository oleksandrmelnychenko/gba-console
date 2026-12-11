import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../../shared/i18n/I18nProvider'
import { getWizardCartTotals } from './wizardCartTotals'
import { WizardCartSheet } from './WizardCartSheet'

vi.mock('./wizardCartTotals', async importOriginal => {
  const actual = await importOriginal<typeof import('./wizardCartTotals')>()
  return { ...actual, getWizardCartTotals: vi.fn(actual.getWizardCartTotals) }
})

it('defaults to table view inline without a toggle button and shares one totals calculation', () => {
  const items = [{ NetUid: 'item', Qty: 2, TotalAmount: 20, TotalAmountLocal: 800, Product: { VendorCode: 'CODE', CurrentPrice: 10 } }]
  const props = { busy: false, localCurrencyCode: 'UAH', useEurToUah: false,
    onEditCart: vi.fn(), onRowClick: vi.fn() }
  const ui = (rows = items) => <MantineProvider env="test"><I18nProvider><WizardCartSheet {...props} items={rows} /></I18nProvider></MantineProvider>
  vi.mocked(getWizardCartTotals).mockClear()
  const view = render(ui())
  expect(screen.queryByRole('button', { name: 'Показати кошик' })).toBeNull()
  expect((screen.getByLabelText('Таблиця') as HTMLInputElement).checked).toBe(true)
  expect(getWizardCartTotals).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByLabelText('Картки'))
  expect(screen.getByRole('img', { name: 'CODE' })).toBeTruthy()
  expect(getWizardCartTotals).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByLabelText('Таблиця'))
  expect(getWizardCartTotals).toHaveBeenCalledOnce()
  view.rerender(ui([{ ...items[0], Qty: 3, TotalAmount: 30 }]))
  expect(getWizardCartTotals).toHaveBeenCalledTimes(2)
  expect(screen.getAllByText('30,00').length).toBeGreaterThan(0)
})
