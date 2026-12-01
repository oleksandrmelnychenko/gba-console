import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { theme } from '../../../shared/theme/theme'
import { SaleDetail } from '../components/OnlineShopSaleDetail'
import type { SalesOnlineShopSale } from '../types'
import { SalesOnlineShopGridRow, SalesOnlineShopPage } from './SalesOnlineShopPage'
import {
  getOrderItemUahAmount,
  mergeExpandedSaleDetails,
  needsSaleDetails,
} from './salesOnlineShopHelpers'

const { usePermissionsMock } = vi.hoisted(() => ({
  usePermissionsMock: vi.fn(() => ({ can: () => false, isLoading: false })),
}))

vi.mock('../../auth/usePermissions', () => ({
  usePermissions: usePermissionsMock,
}))

vi.mock('../../sales-ukraine/components/SaleDocumentsMenu', () => ({
  SaleDocumentsMenu: () => <button type="button">Документи</button>,
}))

describe('SaleDetail', () => {
  it('places the transporter icon and name in the value column', () => {
    const sale = {
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: 'КАв00002566' },
      Transporter: { Name: 'Нова пошта' },
    } as unknown as SalesOnlineShopSale

    render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SaleDetail sale={sale} />
        </I18nProvider>
      </MantineProvider>,
    )

    const label = screen.getByText('Перевізник')
    const row = label.closest('.sale-detail-row')
    const value = row?.querySelector('.sale-detail-row-value')
    const icon = screen.getByRole('img', { name: 'Нова пошта' })

    expect(value).toBeTruthy()
    expect(label.classList.contains('sale-detail-row-label')).toBe(true)
    expect(value?.textContent).toBe('Нова пошта')
    expect(value?.contains(icon)).toBe(true)
    expect(label.parentElement).toBe(row)
  })
})

describe('SalesOnlineShopGridRow shipment acceptance', () => {
  it.each([true, false])('labels the action according to IsAcceptedToPacking=true semantics (IsVatSale=%s)', (isVatSale) => {
    const sale = {
      BaseLifeCycleStatus: { Name: 'New', SaleLifeCycleType: 0 },
      ChangedToInvoice: '2026-08-04T05:06:33Z',
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: false,
      IsImported: false,
      IsVatSale: isVatSale,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: 'КАв00002566' },
    } as unknown as SalesOnlineShopSale
    const noop = vi.fn()

    render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            canEditSale={false}
            canExpand={false}
            canExportSaleDocuments
            canOpenDeliveryDetails={false}
            canOpenSale={false}
            canPrintConsignmentNote={false}
            canUnlock={false}
            canViewAudit={false}
            canWillNotShip
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-1"
            onOpenAudit={noop}
            onOpenConsignment={noop}
            onOpenDetails={noop}
            onOpenDiscount={noop}
            onOpenEditor={noop}
            onOpenSale={noop}
            onToggleExpand={noop}
            onUnlock={noop}
            onWillNotShip={noop}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByRole('button', {
      name: 'Розблокувати для відвантаження',
    })).toBeTruthy()
    expect(screen.queryByText(/не буде відвантажено/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Документи' })).toBeTruthy()
  })

  it('does not show ! or packing unlock action for 1C-imported online-shop sales', () => {
    const sale = {
      BaseLifeCycleStatus: { Name: 'Packaging', SaleLifeCycleType: 1 },
      ChangedToInvoice: '2026-11-20T05:06:33Z',
      ClientAgreement: { Agreement: { Name: 'Договір Фенікс' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: false,
      IsImported: true,
      IsVatSale: false,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: '00000039999' },
    } as unknown as SalesOnlineShopSale
    const noop = vi.fn()

    const { container } = render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            canEditSale={false}
            canExpand={false}
            canExportSaleDocuments
            canOpenDeliveryDetails={false}
            canOpenSale={false}
            canPrintConsignmentNote={false}
            canUnlock={false}
            canViewAudit={false}
            canWillNotShip
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-imported"
            onOpenAudit={noop}
            onOpenConsignment={noop}
            onOpenDetails={noop}
            onOpenDiscount={noop}
            onOpenEditor={noop}
            onOpenSale={noop}
            onToggleExpand={noop}
            onUnlock={noop}
            onWillNotShip={noop}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByRole('button', { name: 'Розблокувати для відвантаження' })).toBeNull()
    expect(container.querySelector('.sg-bang:not(.sg-bang-placeholder)')).toBeNull()
    expect(screen.getByRole('button', { name: 'Документи' })).toBeTruthy()
  })

  it('keeps the payment document available before a VAT sale becomes a consignment note', () => {
    const sale: SalesOnlineShopSale = {
      BaseLifeCycleStatus: { Name: 'New', SaleLifeCycleType: 0 },
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: false,
      IsVatSale: true,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: 'КАв00002566' },
    }
    const noop = vi.fn()

    render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            canEditSale={false}
            canExpand={false}
            canExportSaleDocuments
            canOpenDeliveryDetails={false}
            canOpenSale={false}
            canPrintConsignmentNote={false}
            canUnlock={false}
            canViewAudit={false}
            canWillNotShip={false}
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-1"
            onOpenAudit={noop}
            onOpenConsignment={noop}
            onOpenDetails={noop}
            onOpenDiscount={noop}
            onOpenEditor={noop}
            onOpenSale={noop}
            onToggleExpand={noop}
            onUnlock={noop}
            onWillNotShip={noop}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByRole('button', { name: 'Документи' })).toBeTruthy()
  })

  it('uses export_before_packing instead of role type for VAT documents and TTN', async () => {
    const sale = {
      BaseLifeCycleStatus: { Name: 'Packaging', SaleLifeCycleType: 1 },
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: false,
      IsVatSale: true,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: 'КАв00002566' },
      TransporterId: 1,
    } as unknown as SalesOnlineShopSale
    const noop = vi.fn()
    const props = {
      canEditSale: false,
      canExpand: false,
      canExportSaleDocuments: true,
      canOpenDeliveryDetails: false,
      canOpenSale: false,
      canPrintConsignmentNote: true,
      canUnlock: false,
      canViewAudit: false,
      canWillNotShip: false,
      isExpanded: false,
      onOpenAudit: noop,
      onOpenConsignment: noop,
      onOpenDetails: noop,
      onOpenDiscount: noop,
      onOpenEditor: noop,
      onOpenSale: noop,
      onToggleExpand: noop,
      onUnlock: noop,
      onWillNotShip: noop,
      sale,
      saleKey: 'sale-1',
    }
    const view = render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow {...props} canExportBeforePacking={false} />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByRole('button', { name: 'Документи' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Дії' })).toBeNull()

    view.rerender(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow {...props} canExportBeforePacking />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByRole('button', { name: 'Документи' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Дії' }))
    expect(await screen.findByText('Друк ТТН')).toBeTruthy()
  })

  it.each([
    ['Packaged', 2],
    ['Shipping', 3],
    ['Received', 4],
    ['Await', 5],
  ])('does not expose packing acceptance after the server window: %s', (name, lifecycle) => {
    const sale = {
      BaseLifeCycleStatus: { Name: name, SaleLifeCycleType: lifecycle },
      ChangedToInvoice: '2026-08-04T05:06:33Z',
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: false,
      IsVatSale: true,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [] },
      SaleNumber: { Value: 'КАв00002566' },
    } as unknown as SalesOnlineShopSale
    const noop = vi.fn()

    render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            canEditSale={false}
            canExpand={false}
            canExportSaleDocuments={false}
            canOpenDeliveryDetails={false}
            canOpenSale={false}
            canPrintConsignmentNote={false}
            canUnlock={false}
            canViewAudit={false}
            canWillNotShip
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-1"
            onOpenAudit={noop}
            onOpenConsignment={noop}
            onOpenDetails={noop}
            onOpenDiscount={noop}
            onOpenEditor={noop}
            onOpenSale={noop}
            onToggleExpand={noop}
            onUnlock={noop}
            onWillNotShip={noop}
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByRole('button', {
      name: 'Розблокувати для відвантаження',
    })).toBeNull()
  })

  it('keeps row details and business actions independently permission-scoped', async () => {
    const sale = {
      BaseLifeCycleStatus: { Name: 'Packaging', SaleLifeCycleType: 1 },
      ClientAgreement: { Agreement: { Name: 'Договір' }, Client: { FullName: 'Клієнт' } },
      IsAcceptedToPacking: true,
      NetUid: 'dc8d6ccc-e2f3-4011-a73f-9be8a570b2ae',
      Order: { OrderItems: [{ NetUid: 'item-1' }] },
      SaleNumber: { Value: 'КАв00002566' },
      Transporter: { Name: 'Нова пошта' },
      TransporterId: 1,
    } as unknown as SalesOnlineShopSale
    const handlers = {
      onOpenAudit: vi.fn(),
      onOpenConsignment: vi.fn(),
      onOpenDetails: vi.fn(),
      onOpenDiscount: vi.fn(),
      onOpenEditor: vi.fn(),
      onOpenSale: vi.fn(),
      onToggleExpand: vi.fn(),
      onUnlock: vi.fn(),
      onWillNotShip: vi.fn(),
    }

    const { rerender } = render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            {...handlers}
            canEditSale={false}
            canExpand={false}
            canExportSaleDocuments={false}
            canOpenDeliveryDetails={false}
            canOpenSale={false}
            canPrintConsignmentNote={false}
            canUnlock={false}
            canViewAudit={false}
            canWillNotShip={false}
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-1"
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.queryByRole('button', { name: 'Відкрити продаж' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Деталі' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Дії' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Нова пошта' })).toBeNull()

    rerender(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            {...handlers}
            canEditSale={false}
            canExpand
            canExportSaleDocuments
            canOpenDeliveryDetails
            canOpenSale
            canPrintConsignmentNote
            canUnlock={false}
            canViewAudit
            canWillNotShip={false}
            canExportBeforePacking={false}
            isExpanded={false}
            sale={sale}
            saleKey="sale-1"
          />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByRole('button', { name: 'Відкрити продаж' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Деталі' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Нова пошта' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Розгорнути' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Дії' }))
    expect(await screen.findByText('Дані доставки')).toBeTruthy()
    expect(screen.getByText('Друк ТТН')).toBeTruthy()
    expect(screen.getByText('Історія редагувань')).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: 'Розблокувати' })).toBeNull()
  })
})

describe('SalesOnlineShopPage page boundary', () => {
  it('does not mount the orders or image-search workspaces without page view', () => {
    render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopPage />
        </I18nProvider>
      </MantineProvider>,
    )

    expect(screen.getByText('Доступ заборонено')).toBeTruthy()
    expect(screen.queryByText('Режим інтернет-магазину')).toBeNull()
  })
})

describe('BUG-1253 online shop registry payment status', () => {
  it.each([
    { receipts: 5000, accountingPaid: null, accountingStatus: 0, expected: 'Оплачено частково (ПО)', color: 'orange' },
    { receipts: 5000, accountingPaid: 2712.36, accountingStatus: 3, expected: 'Оплачено (ПО)', color: 'green' },
    { receipts: 5000, accountingPaid: 2712.35, accountingStatus: 3, expected: 'Оплачено частково (ПО)', color: 'orange' },
    { receipts: null, accountingPaid: 7712.36, accountingStatus: 3, expected: 'Оплачено (ПО)', color: 'green' },
    { receipts: 8000, accountingPaid: null, accountingStatus: 0, expected: 'Оплачено (ПО)', color: 'green' },
    { receipts: 0, accountingPaid: 0, accountingStatus: 0, expected: 'Неоплаченно (ПО)', color: 'red' },
    { receipts: null, accountingPaid: null, accountingStatus: 3, expected: 'Оплачено частково (ПО)', color: 'orange' },
    { receipts: 5000, accountingPaid: null, accountingStatus: 1, expected: 'Оплачено (ПО)', color: 'green' },
    { receipts: 5000, accountingPaid: -1, accountingStatus: 1, expected: 'Статус оплати невідомий (ПО)', color: null },
  ])(
    'shows $expected for receipts=$receipts, accountingPaid=$accountingPaid, status=$accountingStatus',
    ({ receipts, accountingPaid, accountingStatus, expected, color }) => {
      const sale: SalesOnlineShopSale = {
        BaseLifeCycleStatus: { SaleLifeCycleType: 0 },
        BaseSalePaymentStatus: { SalePaymentStatusType: accountingStatus },
        ClientAgreement: { Agreement: { Currency: { Code: 'UAH' } } },
        IsFullPayment: true,
        RetailClient: { Name: 'МагазинА' },
        RetailPaidAmountUah: receipts,
        RetailAccountingPaidAmountUah: accountingPaid,
        SaleNumber: { Value: 'КСН00002860' },
        TotalAmountLocal: 7712.363,
        TotalAmount: 148.03,
      }
      renderPaymentRow(sale)
      expect(screen.getByText(expected).style.color).toBe(color ? `var(--mantine-color-${color}-6)` : '')
      expect(screen.getByText('Рахунок')).toBeTruthy()
      // Presentation must not mutate the persisted accounting status sent by the API.
      expect(sale.BaseSalePaymentStatus?.SalePaymentStatusType).toBe(accountingStatus)
    },
  )

  it('compares UAH receipts with the UAH total of a foreign-currency sale and preserves ЧО', () => {
    renderPaymentRow({
      BaseSalePaymentStatus: { SalePaymentStatusType: 0 },
      ClientAgreement: { Agreement: { Currency: { Code: 'EUR' } } },
      RetailClient: { Name: 'МагазинА' },
      IsFullPayment: false,
      RetailPaidAmountUah: 5000,
      RetailAccountingPaidAmountUah: 1000,
      TotalAmountLocal: 148.03,
      TotalAmountEurToUah: 7712.363,
    })
    expect(screen.getByText('Оплачено частково (ЧО)')).toBeTruthy()
  })

  it('does not invent a paid status when the sale total is unavailable', () => {
    renderPaymentRow({
      BaseSalePaymentStatus: { SalePaymentStatusType: 0, Name: 'Неоплачено' },
      RetailClient: { Name: 'МагазинА' },
      RetailPaidAmountUah: 5000,
      IsFullPayment: true,
    })
    expect(screen.getByText('Статус оплати невідомий (ПО)')).toBeTruthy()
  })

  it('hides VAT lines on non-VAT online shop rows and expanded details, and preserves expanded items across list reloads', () => {
    expect(getOrderItemUahAmount({ TotalAmountEurToUah: 0 }, 10, 42)).toBe(420)
    expect(getOrderItemUahAmount({ TotalAmountEurToUah: 0 }, 0, 42)).toBe(0)
    expect(needsSaleDetails({ NetUid: 'sale-no-items' })).toBe(true)

    const hydrated: SalesOnlineShopSale = {
      HasDetails: true,
      NetUid: 'sale-expanded',
      Order: { OrderItems: [{ NetUid: 'item-1', Qty: 2 }] },
    }
    const listReload: SalesOnlineShopSale[] = [{ HasDetails: false, NetUid: 'sale-expanded' }]
    const merged = mergeExpandedSaleDetails(listReload, [hydrated], new Set(['sale-expanded']))
    expect(merged.sales[0]?.Order?.OrderItems).toEqual([{ NetUid: 'item-1', Qty: 2 }])
    expect(merged.rehydrate).toEqual(['sale-expanded'])

    renderPaymentRow({
      ClientAgreement: { Agreement: { Currency: { Code: 'UAH' } } },
      IsVatSale: false,
      NetUid: 'non-vat-1',
      SaleNumber: { Value: 'К0001' },
      TotalAmountLocal: 1200,
    })
    expect(screen.queryByText(/^ПДВ\b/)).toBeNull()
  })

  function renderPaymentRow(sale: SalesOnlineShopSale) {
    const noop = vi.fn()
    return render(
      <MantineProvider theme={theme}>
        <I18nProvider>
          <SalesOnlineShopGridRow
            sale={sale} saleKey="bug-1253" isExpanded={false}
            canEditSale={false} canExpand={false} canExportSaleDocuments={false}
            canOpenDeliveryDetails={false} canOpenSale={false} canPrintConsignmentNote={false}
            canUnlock={false} canViewAudit={false} canWillNotShip={false} canExportBeforePacking={false}
            onOpenAudit={noop} onOpenConsignment={noop} onOpenDetails={noop}
            onOpenDiscount={noop} onOpenEditor={noop} onOpenSale={noop}
            onToggleExpand={noop} onUnlock={noop} onWillNotShip={noop}
          />
        </I18nProvider>
      </MantineProvider>,
    )
  }
})
