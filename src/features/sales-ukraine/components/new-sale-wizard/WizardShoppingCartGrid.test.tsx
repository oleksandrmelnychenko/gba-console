import { MantineProvider } from '@mantine/core'
import { render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../../shared/i18n/I18nProvider'
import { DataTable } from '../../../../shared/ui/data-table/DataTable'
import type { SalesUkraineOrderItem } from '../../types'
import { WizardShoppingCartGrid } from './WizardShoppingCartGrid'

function renderWithProviders(content: ReactNode) {
  return render(
    <MantineProvider env="test">
      <I18nProvider>{content}</I18nProvider>
    </MantineProvider>,
  )
}

describe('WizardShoppingCartGrid toolbar and 1C columns', () => {
  beforeEach(() => {
    // Fill-width tables wait for a viewport measurement; jsdom has no layout.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1920)
  })
  afterEach(() => vi.restoreAllMocks())

  it.each([false, true])('renders the toolbar only in the cart sheet slot when populated=%s, retaining header controls', (populated) => {
    const items: SalesUkraineOrderItem[] = populated ? [{
      NetUid: 'cart-row-1',
      Product: { NameUA: 'Амортизатор', VendorCode: 'KI00085', UCGFEA: '8708299000', MeasureUnit: { Name: 'шт' } },
      Qty: 2,
      Discount: 20,
      TotalAmount: 48.96,
      TotalAmountEurToUah: 2448,
      User: { FullName: 'Тестовий Менеджер' },
      Updated: '2026-12-02T14:59:12',
    }] : []
    const grid = (toolbarPortalTarget: Element | null) => (
      <MantineProvider env="test">
        <I18nProvider><WizardShoppingCartGrid isVatSale items={items} localCurrencyCode="UAH" toolbarPortalTarget={toolbarPortalTarget} useEurToUah /></I18nProvider>
      </MantineProvider>
    )
    const toolbarSlot = document.body.appendChild(document.createElement('div'))
    const view = render(grid(null))
    expect(document.querySelector('.data-table-toolbar')).toBeNull()
    view.rerender(grid(toolbarSlot))
    expect(view.container.querySelector('.data-table-toolbar')).toBeNull()
    const toolbar = within(toolbarSlot.querySelector('.data-table-toolbar') as HTMLElement)
    expect(toolbar.getByRole('button', { name: 'Колонки' })).toBeTruthy()
    expect(toolbar.getByRole('button', { name: 'Висота рядків' })).toBeTruthy()
    const productHeader = within(screen.getByRole('columnheader', { name: /^Номенклатура/ }))
    expect(productHeader.getByLabelText('Колонки')).toBeTruthy()
    expect(productHeader.getByRole('button', { name: /^Номенклатура.*Сортувати за зростанням$/ })).toBeTruthy()
    expect(productHeader.getByLabelText('Змінити ширину колонки')).toBeTruthy()
    if (populated) {
      expect(screen.getByRole('columnheader', { name: /^Митний код/ })).toBeTruthy()
      expect(screen.getByRole('columnheader', { name: /^Артикул/ })).toBeTruthy()
      expect(screen.getByRole('columnheader', { name: /^Ціна зі зн\. \(EUR\)/ })).toBeTruthy()
      expect(screen.getByText('Амортизатор')).toBeTruthy()
      expect(screen.getByText('8708299000')).toBeTruthy()
    } else {
      expect(screen.getByText('Кошик порожній')).toBeTruthy()
    }
    view.unmount()
    toolbarSlot.remove()
  })

  it('leaves the toolbar enabled by default for other tables', () => {
    const view = renderWithProviders(
      <DataTable
        columns={[{ id: 'name', header: 'Товар', accessor: (row: { name: string }) => row.name }]}
        data={[]}
        tableId="default-toolbar-test"
      />,
    )
    const toolbar = view.container.querySelector('.data-table-toolbar')
    expect(toolbar).toBeTruthy()
    expect(within(toolbar as HTMLElement).getByRole('button', { name: 'Колонки' })).toBeTruthy()
  })
})
