import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { getTotalActForEditing } from '../api/shellApi'
import { WarehouseUkrainePage } from './WarehouseUkrainePage'

const permissionState = vi.hoisted(() => ({ granted: new Set<string>() }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ hasPermission: (permissionKey: string) => permissionState.granted.has(permissionKey) }),
}))

vi.mock('../api/shellApi', () => ({
  getTotalActForEditing: vi.fn(),
}))

vi.mock('../components/SalesTab', () => ({
  SalesTab: ({ canCreateShipment, canPrintEditAct, canPrintInvoice, onCreateShipment }: {
    canCreateShipment: boolean
    canPrintEditAct: boolean
    canPrintInvoice: boolean
    onCreateShipment: () => void
  }) => (
    <div data-testid="sales-tab-content">
      <div className="app-filter-bar" data-testid="sales-filter" />
      <div className="console-table-body" data-testid="sales-table" />
      <span data-testid="invoice-print-right">{String(canPrintInvoice)}</span>
      <span data-testid="edit-act-print-right">{String(canPrintEditAct)}</span>
      <button disabled={!canCreateShipment} type="button" onClick={onCreateShipment}>Create shipment</button>
    </div>
  ),
}))

vi.mock('../components/ShipmentsTab', () => ({
  ShipmentsTab: ({ createRequest, permissions }: {
    createRequest?: number
    permissions: Record<string, boolean>
  }) => (
    <div data-create-request={createRequest} data-permissions={JSON.stringify(permissions)} data-testid="shipments-tab-content">
      <div className="app-filter-bar" data-testid="shipments-filter" />
      <div className="console-table-body" data-testid="shipments-table" />
    </div>
  ),
}))

vi.mock('../components/OrdersTab', () => ({
  OrdersTab: () => <div data-testid="orders-tab-content" />,
}))

vi.mock('../components/EditingTab', () => ({
  EditingTab: () => <div data-testid="editing-tab-content" />,
}))

vi.mock('../components/InvoiceRegisterTab', () => ({
  InvoiceRegisterTab: () => <div data-testid="invoice-register-tab-content" />,
}))

vi.mock('../components/DocumentVerificationTab', () => ({
  DocumentVerificationTab: () => <div data-testid="verification-tab-content" />,
}))

function LocationSearchMirror() {
  const location = useLocation()
  return <span data-testid="location-search">{location.search}</span>
}

function renderPage(initialEntries: string[] = ['/warehouse/ukraine']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <MantineProvider>
        <I18nProvider>
          <WarehouseUkrainePage />
          <LocationSearchMirror />
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  permissionState.granted = new Set(Object.values(PermissionKeys.Warehouses.Ukraine).flatMap((value) =>
    typeof value === 'object' ? Object.values(value) : [],
  ))
  permissionState.granted.add(PermissionKeys.SalesUkraine.Sale.Edit)
  vi.mocked(getTotalActForEditing).mockReset()
  vi.mocked(getTotalActForEditing).mockResolvedValue(0)
})

describe('WarehouseUkrainePage layout', () => {
  it('keeps the primary tabs, active filter bar, and table content inside one shared shell', () => {
    const { container } = renderPage()

    const page = container.querySelector('.warehouse-ukraine-page.console-table-page')
    const shell = page?.querySelector(':scope > .warehouse-ukraine-shell.console-table-shell')
    const tabs = shell?.querySelector(':scope > .warehouse-ukraine-tabs.pill-tabs')
    const activePanel = shell?.querySelector(':scope > .warehouse-ukraine-tab-panel')
    const filterBar = screen.getByTestId('sales-filter')
    const tableContent = screen.getByTestId('sales-table')

    expect(page).not.toBeNull()
    expect(shell).not.toBeNull()
    expect(page?.querySelectorAll('.console-table-shell')).toHaveLength(1)
    expect(shell?.firstElementChild).toBe(tabs)
    expect(tabs?.nextElementSibling).toBe(activePanel)
    expect(activePanel?.contains(filterBar)).toBe(true)
    expect(activePanel?.contains(tableContent)).toBe(true)
    expect((tabs?.compareDocumentPosition(filterBar) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect((tabs?.compareDocumentPosition(tableContent) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  })

  it('keeps the same shared wrapper when switching the primary tab', async () => {
    const { container } = renderPage()

    const shellBefore = container.querySelector('.warehouse-ukraine-page > .warehouse-ukraine-shell.console-table-shell')
    const tabsBefore = shellBefore?.querySelector(':scope > .warehouse-ukraine-tabs.pill-tabs')
    const salesFilter = screen.getByTestId('sales-filter')

    fireEvent.click(within(tabsBefore as HTMLElement).getAllByRole('button')[1])

    const shipmentsFilter = await screen.findByTestId('shipments-filter')
    const shipmentsTable = screen.getByTestId('shipments-table')
    const shellAfter = container.querySelector('.warehouse-ukraine-page > .warehouse-ukraine-shell.console-table-shell')
    const tabsAfter = shellAfter?.querySelector(':scope > .warehouse-ukraine-tabs.pill-tabs')
    const salesPanel = salesFilter.closest('.warehouse-ukraine-tab-panel') as HTMLElement | null
    const shipmentsPanel = shipmentsFilter.closest('.warehouse-ukraine-tab-panel') as HTMLElement | null

    expect(shellAfter).toBe(shellBefore)
    expect(tabsAfter).toBe(tabsBefore)
    expect(container.querySelectorAll('.warehouse-ukraine-page .console-table-shell')).toHaveLength(1)
    expect(shipmentsPanel?.contains(shipmentsTable)).toBe(true)
    expect((tabsAfter?.compareDocumentPosition(shipmentsFilter) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    expect(salesPanel?.style.display).toBe('none')
    expect(shipmentsPanel?.style.display).toBe('')
  })

  it('opens shipment creation instead of the sale wizard from the invoices tab', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'Create shipment' }))

    const shipments = await screen.findByTestId('shipments-tab-content')
    const shipmentsPanel = shipments.closest('.warehouse-ukraine-tab-panel') as HTMLElement | null

    expect(shipments.dataset.createRequest).toBe('1')
    expect(shipmentsPanel?.style.display).toBe('')
    expect(screen.getByRole('button', { name: 'Відвантаження' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps tab access independent from create, edit, carry-out and print actions', async () => {
    permissionState.granted = new Set([
      PermissionKeys.Warehouses.Ukraine.Page.View,
      PermissionKeys.Warehouses.Ukraine.Invoices.Open,
      PermissionKeys.Warehouses.Ukraine.Shipments.Open,
      PermissionKeys.Warehouses.Ukraine.Shipment.Create,
    ])

    renderPage()

    expect(screen.queryByRole('button', { name: 'Протокол актів редагування накладних' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Реєстр накладних' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Звірка' })).toBeNull()
    expect((screen.getByRole('button', { name: 'Create shipment' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByTestId('invoice-print-right').textContent).toBe('false')
    expect(screen.getByTestId('edit-act-print-right').textContent).toBe('false')
    expect(getTotalActForEditing).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Відвантаження' }))
    const permissions = JSON.parse((await screen.findByTestId('shipments-tab-content')).dataset.permissions || '{}')

    expect(permissions).toEqual({
      canCarryOut: false,
      canCreate: true,
      canEdit: false,
      canPrintInvoice: false,
      canPrintShipment: false,
    })
  })

  it('restores the active tab from ?tab= URL parameter and updates the URL when switching tabs', async () => {
    renderPage(['/warehouse/ukraine?tab=orders'])

    expect(await screen.findByTestId('orders-tab-content')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Замовлення на Україну' }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(screen.getByRole('button', { name: 'Звірка' }))

    expect(await screen.findByTestId('verification-tab-content')).toBeTruthy()
    expect(screen.getByTestId('location-search').textContent).toBe('?tab=verification')
  })
})
