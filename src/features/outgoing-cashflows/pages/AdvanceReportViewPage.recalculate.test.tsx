import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import type { AdvanceReportConsumablesOrder } from '../advanceReportTypes'
import {
  calculateAdvanceReportOrder,
  getAdvanceReportOrder,
  updateAdvanceReportOrder,
} from '../api/advanceReportApi'
import { AdvanceReportViewPage } from './AdvanceReportViewPage'

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'
const allowedPermissions = new Set<string>()
let pendingModalSubmissions: Array<{ files: File[]; order: AdvanceReportConsumablesOrder }> = []

vi.mock('@mantine/notifications', () => ({
  notifications: { show: vi.fn() },
}))

vi.mock('../../auth/components/PermissionGate', () => ({
  PermissionGate: ({
    children,
    fallback = null,
    permissionKey,
  }: {
    children: ReactNode
    fallback?: ReactNode
    permissionKey: string
  }) => (allowedPermissions.has(permissionKey) ? children : fallback),
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: (permission: string) => allowedPermissions.has(permission),
  }),
}))

vi.mock('../../../shared/ui/AppDrawer', () => ({
  AppDrawer: ({ children, footer, title }: { children: ReactNode; footer?: ReactNode; title: ReactNode }) => (
    <div>
      <div>{title}</div>
      {children}
      {footer}
    </div>
  ),
}))

vi.mock('../../../shared/ui/AppModal', () => ({
  AppModal: ({ children, opened }: { children: ReactNode; opened: boolean }) => (opened ? <div>{children}</div> : null),
  AppModalFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

vi.mock('../components/AdvanceReportConsumableOrderModal', () => ({
  AdvanceReportConsumableOrderModal: ({
    opened,
    onAdd,
    onClose,
  }: {
    opened: boolean
    onAdd: (order: AdvanceReportConsumablesOrder, files: File[]) => void
    onClose: () => void
  }) =>
    opened ? (
      <button
        type="button"
        onClick={() => {
          const next = pendingModalSubmissions.shift()
          if (next) {
            onAdd(next.order, next.files)
          }
          onClose()
        }}
      >
        confirm-add-consumable
      </button>
    ) : null,
}))

vi.mock('../api/advanceReportApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/advanceReportApi')>(),
  calculateAdvanceReportOrder: vi.fn(),
  getAdvanceReportOrder: vi.fn(),
  updateAdvanceReportOrder: vi.fn(),
}))

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/accounting/outgoing-cashflow/order-1/advanced-report/view']}>
      <MantineProvider>
        <I18nProvider>
          <Routes>
            <Route path="/accounting/outgoing-cashflow/:id/advanced-report/view" element={<AdvanceReportViewPage />} />
            <Route path="/accounting/outgoing-cashflow" element={<div>outgoing-list</div>} />
          </Routes>
        </I18nProvider>
      </MantineProvider>
    </MemoryRouter>,
  )
}

describe('AdvanceReportViewPage recalculation & empty-GUID row isolation', () => {
  beforeEach(() => {
    allowedPermissions.clear()
    allowedPermissions.add(PermissionKeys.AdvancedReports.Report.Open)
    allowedPermissions.add(PermissionKeys.AdvancedReports.Report.Edit)
    pendingModalSubmissions = []
    vi.clearAllMocks()

    vi.mocked(getAdvanceReportOrder).mockResolvedValue({
      AdvanceNumber: 'AR-100',
      Amount: 1000,
      CompanyCarFuelings: [],
      IsUnderReport: true,
      IsUnderReportDone: false,
      NetUid: 'order-1',
      OutcomePaymentOrderConsumablesOrders: [],
      PaymentCurrencyRegister: {
        Currency: { Code: 'UAH', Name: 'Гривня' },
        PaymentRegister: { Name: 'Каса', Type: 0 },
      },
    })
    vi.mocked(calculateAdvanceReportOrder).mockImplementation(async (nextOrder) => ({
      ...nextOrder,
      Amount: 1200,
      OutcomePaymentOrderConsumablesOrders: (nextOrder.OutcomePaymentOrderConsumablesOrders || []).map(
        (entry) => ({
          ...entry,
          NetUid: EMPTY_GUID,
          ConsumablesOrder: entry.ConsumablesOrder
            ? {
                ...entry.ConsumablesOrder,
                NetUid: EMPTY_GUID,
                ConsumablesOrderItems: (entry.ConsumablesOrder.ConsumablesOrderItems || []).map((item) => ({
                  ...item,
                  NetUid: EMPTY_GUID,
                })),
              }
            : undefined,
        }),
      ),
    }))
    vi.mocked(updateAdvanceReportOrder).mockResolvedValue({ NetUid: 'order-1' })
  })

  it('preserves advance Amount = 1000 and outcome settlement banner on overspend, and deletes only the clicked empty-GUID row while keeping sibling files', async () => {
    const fileOne = new File(['scan-1'], 'scan-1.pdf', { type: 'application/pdf' })
    const fileTwo = new File(['scan-2'], 'scan-2.pdf', { type: 'application/pdf' })

    pendingModalSubmissions.push(
      {
        files: [fileOne],
        order: {
          ConsumablesOrderItems: [
            {
              ConsumableProduct: { Name: 'Папір A4', VendorCode: 'P-1' },
              Id: 0,
              NetUid: EMPTY_GUID,
              PricePerItem: 600,
              Qty: 1,
              TotalPrice: 500,
              TotalPriceWithVAT: 600,
              VAT: 100,
            },
          ],
          Id: 0,
          NetUid: EMPTY_GUID,
        },
      },
      {
        files: [fileTwo],
        order: {
          ConsumablesOrderItems: [
            {
              ConsumableProduct: { Name: 'Картридж лазерний', VendorCode: 'P-2' },
              Id: 0,
              NetUid: EMPTY_GUID,
              PricePerItem: 600,
              Qty: 1,
              TotalPrice: 500,
              TotalPriceWithVAT: 600,
              VAT: 100,
            },
          ],
          Id: 0,
          NetUid: EMPTY_GUID,
        },
      },
    )

    renderPage()

    const addButton = await screen.findByRole('button', { name: 'Додати товар / послугу' })

    await act(async () => {
      fireEvent.click(addButton)
    })
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'confirm-add-consumable' }))
    })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Додати товар / послугу' }))
    })
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'confirm-add-consumable' }))
    })

    expect(await screen.findByText('Папір A4')).toBeTruthy()
    expect(screen.getByText('Картридж лазерний')).toBeTruthy()
    expect(screen.getAllByText('Видатковий касовий ордер').length).toBeGreaterThanOrEqual(2)

    const deleteButtons = screen.getAllByTitle('Видалити')
    expect(deleteButtons).toHaveLength(2)

    await act(async () => {
      fireEvent.click(deleteButtons[0])
    })

    await waitFor(() => expect(screen.queryByText('Папір A4')).toBeNull())
    expect(screen.getByText('Картридж лазерний')).toBeTruthy()
    expect(screen.getByText('Прибутковий касовий ордер')).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    })

    await waitFor(() => expect(updateAdvanceReportOrder).toHaveBeenCalledTimes(1))
    const [, savedOrder, uploadedFiles] = vi.mocked(updateAdvanceReportOrder).mock.calls[0]
    expect(savedOrder.Amount).toBe(1000)
    expect(savedOrder.OutcomePaymentOrderConsumablesOrders).toHaveLength(1)
    expect(uploadedFiles).toEqual([fileTwo])
  })

  it('ignores stale in-flight recalculation after navigating to another :id', async () => {
    const staleCalculateDeferred: {
      resolve?: (value: Awaited<ReturnType<typeof calculateAdvanceReportOrder>>) => void
    } = {}

    vi.mocked(getAdvanceReportOrder)
      .mockResolvedValueOnce({
        AdvanceNumber: 'AR-100',
        Amount: 1000,
        CompanyCarFuelings: [],
        IsUnderReport: true,
        IsUnderReportDone: false,
        NetUid: 'order-1',
        OutcomePaymentOrderConsumablesOrders: [],
      })
      .mockResolvedValueOnce({
        AdvanceNumber: 'AR-200',
        Amount: 2500,
        CompanyCarFuelings: [],
        IsUnderReport: true,
        IsUnderReportDone: false,
        NetUid: 'order-2',
        OutcomePaymentOrderConsumablesOrders: [],
      })

    vi.mocked(calculateAdvanceReportOrder).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          staleCalculateDeferred.resolve = resolve
        }),
    )

    pendingModalSubmissions.push({
      files: [],
      order: {
        ConsumablesOrderItems: [
          {
            ConsumableProduct: { Name: 'Товар зі старого звіту', VendorCode: 'OLD-1' },
            Id: 0,
            NetUid: EMPTY_GUID,
            PricePerItem: 300,
            Qty: 1,
            TotalPrice: 250,
            TotalPriceWithVAT: 300,
            VAT: 50,
          },
        ],
        Id: 0,
        NetUid: EMPTY_GUID,
      },
    })

    render(
      <MemoryRouter initialEntries={['/accounting/outgoing-cashflow/order-1/advanced-report/view']}>
        <MantineProvider>
          <I18nProvider>
            <Link to="/accounting/outgoing-cashflow/order-2/advanced-report/view">go-order-2</Link>
            <Routes>
              <Route
                path="/accounting/outgoing-cashflow/:id/advanced-report/view"
                element={<AdvanceReportViewPage />}
              />
            </Routes>
          </I18nProvider>
        </MantineProvider>
      </MemoryRouter>,
    )

    expect((await screen.findAllByText('AR-100')).length).toBeGreaterThanOrEqual(1)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Додати товар / послугу' }))
    })
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'confirm-add-consumable' }))
    })
    expect(staleCalculateDeferred.resolve).toBeDefined()

    await act(async () => {
      fireEvent.click(screen.getByText('go-order-2'))
    })

    expect((await screen.findAllByText('AR-200')).length).toBeGreaterThanOrEqual(1)

    await act(async () => {
      staleCalculateDeferred.resolve?.({
        AdvanceNumber: 'AR-100',
        Amount: 1000,
        NetUid: 'order-1',
        OutcomePaymentOrderConsumablesOrders: [
          {
            ConsumablesOrder: {
              ConsumablesOrderItems: [
                {
                  ConsumableProduct: { Name: 'Товар зі старого звіту', VendorCode: 'OLD-1' },
                  NetUid: 'item-old',
                  TotalPriceWithVAT: 300,
                },
              ],
              NetUid: 'cons-old',
            },
            NetUid: 'entry-old',
          },
        ],
      })
    })

    expect(screen.getAllByText('AR-200').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText('AR-100')).toBeNull()
    expect(screen.queryByText('Товар зі старого звіту')).toBeNull()
  })
})
