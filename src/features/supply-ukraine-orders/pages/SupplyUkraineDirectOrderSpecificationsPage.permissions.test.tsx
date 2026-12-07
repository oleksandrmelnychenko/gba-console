import { MantineProvider } from '@mantine/core'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PermissionKeys } from '../../../shared/auth/permissionKeys'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { getProductForOrderSpecifications } from '../../products/api/productsApi'
import {
  getPackingListSpecificationProducts,
  uploadProductSpecificationForInvoice,
} from '../../product-delivery-protocols/api/protocolSpecificationApi'
import type { ProductSpecificationParseConfiguration, SpecificationPackingList } from '../../product-delivery-protocols/specificationTypes'
import {
  getDirectSupplyOrderForSpecifications,
  getSupplyInvoiceItemsForSpecifications,
} from '../api/supplyUkraineOrdersApi'
import { SupplyUkraineDirectOrderSpecificationsPage } from './SupplyUkraineDirectOrderSpecificationsPage'

const allowedPermissions = new Set<string>()

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: (permission: string) => allowedPermissions.has(permission),
  }),
}))

vi.mock('../../products/api/productsApi', () => ({
  getProductForOrderSpecifications: vi.fn(),
}))

vi.mock('../../product-delivery-protocols/api/protocolSpecificationApi', () => ({
  addOrUpdateProductSpecification: vi.fn(),
  getPackingListSpecificationProducts: vi.fn(),
  getSpecificationDownloadUrls: vi.fn(),
  uploadProductSpecificationForInvoice: vi.fn(),
}))

vi.mock('../api/supplyUkraineOrdersApi', () => ({
  addDeliveryDocumentsToDirectSupplyInvoiceForSpecifications: vi.fn(),
  getDirectSupplyOrderForSpecifications: vi.fn(),
  getSupplyInvoiceItemsForSpecifications: vi.fn(),
  searchSupplyOrderServiceOrganizationsForSpecifications: vi.fn(async () => []),
}))

vi.mock('../../../shared/ui/AppDrawer', () => ({
  AppDrawer: ({ children, footer, opened }: { children: ReactNode; footer?: ReactNode; opened: boolean }) =>
    opened ? <section>{children}{footer}</section> : null,
}))

vi.mock('../../../shared/ui/AppModal', () => ({
  AppModalFooter: ({ children }: { children: import('react').ReactNode }) => <div>{children}</div>,
  AppModal: ({ children, opened }: { children: ReactNode; opened: boolean }) =>
    opened ? <section>{children}</section> : null,
}))

vi.mock('../../product-delivery-protocols/components/SpecificationProductsGrid', () => ({
  SpecificationProductsGrid: ({
    isLoading,
    packingList,
    onEditSpecification,
    onOpenProductCard,
  }: {
    isLoading?: boolean
    packingList: SpecificationPackingList
    onEditSpecification?: (item: { NetUid: string }) => void
    onOpenProductCard?: (productNetId: string) => void
  }) => isLoading ? <section aria-busy="true" /> : (
    <section>
      {packingList.PackingListPackageOrderItems?.map((row) => (
        <output key={row.NetUid || row.Id}>{row.SupplyInvoiceOrderItem?.Product?.VendorCode} {row.Qty}</output>
      ))}
      {onOpenProductCard && <button onClick={() => onOpenProductCard('product-1')}>product-card</button>}
      {onEditSpecification && <button onClick={() => onEditSpecification({ NetUid: 'item-1' })}>spec-edit</button>}
    </section>
  ),
}))

vi.mock('../../product-delivery-protocols/components/SpecificationTotals', () => ({
  SpecificationTotals: ({ packingList }: { packingList: { NetUid: string } }) =>
    <output>{packingList.NetUid}</output>,
}))

vi.mock('../../product-delivery-protocols/components/UploadProductSpecificationModal', () => ({
  UploadProductSpecificationModal: ({
    opened,
    onSubmit,
  }: {
    opened: boolean
    onSubmit: (
      configuration: ProductSpecificationParseConfiguration,
      date: string,
      file: File,
    ) => Promise<void>
  }) => opened ? (
    <button
      onClick={() => void onSubmit({
        CustomsValue: 2,
        Duty: 3,
        EndRow: 2,
        Price: 4,
        Qty: 5,
        SpecificationCode: 6,
        StartRow: 1,
        VATValue: 7,
        VendorCode: 1,
      }, '2026-08-18', new File(['x'], 'spec.xlsx'))}
    >
      upload-final
    </button>
  ) : null,
}))

vi.mock('../../product-delivery-protocols/components/UploadProductSpecificationResultModal', () => ({
  UploadProductSpecificationResultModal: () => null,
}))

vi.mock('../../product-delivery-protocols/components/UploadDeliveryDocumentsModal', () => ({
  UploadDeliveryDocumentsModal: () => null,
}))

vi.mock('../../product-delivery-protocols/components/SpecificationDownloadModal', () => ({
  SpecificationDownloadModal: () => null,
}))

vi.mock('../../product-delivery-protocols/components/ProductSpecificationEditDrawer', () => ({
  ProductSpecificationEditDrawer: () => null,
}))

vi.mock('../../products/components/ProductCardModal', () => ({
  ProductCardModal: ({
    loadProduct,
    productNetId,
  }: {
    loadProduct: typeof getProductForOrderSpecifications
    productNetId: string | null
  }) => productNetId ? (
    <output data-loader={loadProduct === getProductForOrderSpecifications ? 'scoped' : 'legacy'}>
      {productNetId}
    </output>
  ) : null,
}))

const ORDER = {
  NetUid: 'order-1',
  SupplyInvoices: [{ NetUid: 'invoice-1', Number: 'INV-1', PackingLists: [{ Id: 1, NetUid: 'pack-1' }] }],
}

const INVOICE = {
  NetUid: 'invoice-1',
  Number: 'INV-1',
  PackingLists: [{ Id: 1, NetUid: 'pack-1' }],
  SupplyInvoiceDeliveryDocuments: [],
}

const PACKING_LIST = {
  Id: 1,
  NetUid: 'pack-1',
  PackingListPackageOrderItems: [{ NetUid: 'item-1' }],
}

function renderPage(orderId = ORDER.NetUid) {
  return render(
    <MantineProvider>
      <I18nProvider>
        <MemoryRouter initialEntries={[`/orders/ukraine/all/edit/${orderId}/specifications`]}>
          <Routes>
            <Route
              path="/orders/ukraine/all/edit/:id/specifications"
              element={<SupplyUkraineDirectOrderSpecificationsPage />}
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </MantineProvider>,
  )
}

describe('Supply Ukraine direct-order specification permissions', () => {
  beforeEach(() => {
    allowedPermissions.clear()
    vi.clearAllMocks()
    vi.mocked(getDirectSupplyOrderForSpecifications).mockResolvedValue(ORDER)
    vi.mocked(getSupplyInvoiceItemsForSpecifications).mockResolvedValue(INVOICE)
    vi.mocked(getPackingListSpecificationProducts).mockResolvedValue(PACKING_LIST)
    vi.mocked(uploadProductSpecificationForInvoice).mockResolvedValue(null)
  })

  it('does not mount the model or call APIs without specification-page access', () => {
    renderPage()

    expect(screen.getByText('Доступ заборонено')).toBeTruthy()
    expect(getDirectSupplyOrderForSpecifications).not.toHaveBeenCalled()
  })

  it('keeps product-card read independent and injects the scoped loader', async () => {
    allowedPermissions.add(PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes)
    const withoutProductRead = renderPage()

    await waitFor(() => expect(getPackingListSpecificationProducts).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'product-card' })).toBeNull()
    withoutProductRead.unmount()

    vi.clearAllMocks()
    vi.mocked(getDirectSupplyOrderForSpecifications).mockResolvedValue(ORDER)
    vi.mocked(getSupplyInvoiceItemsForSpecifications).mockResolvedValue(INVOICE)
    vi.mocked(getPackingListSpecificationProducts).mockResolvedValue(PACKING_LIST)
    allowedPermissions.add(PermissionKeys.OrdersUkraine.Order.OpenProducts)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'product-card' }))

    const productCard = screen.getByText('product-1')
    expect(productCard.getAttribute('data-loader')).toBe('scoped')
  })

  it('rechecks specification upload permission at the final handler boundary', async () => {
    allowedPermissions.add(PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes)
    allowedPermissions.add(PermissionKeys.OrdersUkraine.SpecificationCodes.DownloadCodes)
    renderPage()

    fireEvent.click(await screen.findByRole('button', { name: 'Завантаження митних кодів' }))
    const finalSubmit = screen.getByRole('button', { name: 'upload-final' })

    allowedPermissions.delete(PermissionKeys.OrdersUkraine.SpecificationCodes.DownloadCodes)
    fireEvent.click(finalSubmit)
    expect(uploadProductSpecificationForInvoice).not.toHaveBeenCalled()

    allowedPermissions.add(PermissionKeys.OrdersUkraine.SpecificationCodes.DownloadCodes)
    fireEvent.click(finalSubmit)

    await waitFor(() => expect(uploadProductSpecificationForInvoice).toHaveBeenCalledWith(
      'invoice-1',
      expect.any(Object),
      '2026-08-18',
      expect.any(File),
      'direct-supply-order',
    ))
  })
})

it('drops the previous invoice and products while switching and shows only the new invoice’s list', async () => {
  allowedPermissions.clear()
  allowedPermissions.add(PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes)
  vi.clearAllMocks()
  const first = { NetUid: 'invoice-101', Number: '101', PackingLists: [{ Id: 1, NetUid: 'list-1', No: '2222', InvNo: '101' }] }
  const second = { NetUid: 'invoice-102', Number: '102', PackingLists: [{ Id: 2, NetUid: 'list-2', No: '222222', InvNo: '102' }] }
  const empty = { NetUid: 'empty-invoice', Number: '103', PackingLists: [] }
  let finishSecond!: (invoice: typeof second) => void
  const pending = new Promise<typeof second>((resolve) => { finishSecond = resolve })
  vi.mocked(getDirectSupplyOrderForSpecifications).mockResolvedValue({ ...ORDER, SupplyInvoices: [first, second, empty] })
  vi.mocked(getSupplyInvoiceItemsForSpecifications).mockImplementation(async (id) => {
    if (id === second.NetUid) return pending
    return id === first.NetUid ? first : empty
  })
  vi.mocked(getPackingListSpecificationProducts).mockImplementation(async (id) => ({
    ...PACKING_LIST,
    NetUid: id,
  }))
  renderPage()
  await waitFor(() => expect(getPackingListSpecificationProducts).toHaveBeenCalledWith('list-1', 'direct-supply-order'))
  expect(await screen.findByText('list-1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /^102/ }))
  expect(screen.queryByRole('button', { name: /^(2222|101)/, pressed: true })).toBeNull()
  expect(screen.queryByText('list-1')).toBeNull()
  finishSecond(second)
  await waitFor(() => expect(getPackingListSpecificationProducts).toHaveBeenCalledWith('list-2', 'direct-supply-order'))
  expect(screen.getByText('Пак листи інвойса № 102')).toBeTruthy()
  expect(screen.getByRole('button', { name: /^222222/, pressed: true })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /^103/ }))
  expect(await screen.findByText('Пак листи інвойса № 103')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /^222222/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^101/ }))
  expect(await screen.findByText('Пак листи інвойса № 101')).toBeTruthy()
  expect(screen.getByRole('button', { name: /^2222/, pressed: true })).toBeTruthy()
})

it('loads the three rows of DEV invoice 573694-1 from its packing list when the order header has no lists', async () => {
  allowedPermissions.clear()
  allowedPermissions.add(PermissionKeys.OrdersUkraine.Order.OpenSpecificationCodes)
  vi.clearAllMocks()
  const orderId = 'ca33d240-d435-4add-abb0-68cc22e70f08'
  const invoice = { Id: 886216, NetUid: '3f3c4dea-f2f3-4fee-aa68-09fa66156b2e', Number: '573694-1' }
  const list = { Id: 886231, NetUid: '239de519-e21b-4ec0-b53e-3865b575fc99', SupplyInvoiceId: invoice.Id, PlNo: invoice.Number }
  vi.mocked(getDirectSupplyOrderForSpecifications).mockResolvedValue({
    NetUid: orderId,
    SupplyInvoices: [{ ...invoice, PackingLists: [] }],
  })
  vi.mocked(getSupplyInvoiceItemsForSpecifications).mockResolvedValue({ ...invoice, PackingLists: [list] })
  vi.mocked(getPackingListSpecificationProducts).mockResolvedValue({
    ...list,
    TotalQuantity: 10,
    PackingListPackageOrderItems: [
      { Id: 5507586, Qty: 2, SupplyInvoiceOrderItem: { Product: { VendorCode: 'FE31397' } } },
      { Id: 5507587, Qty: 4, SupplyInvoiceOrderItem: { Product: { VendorCode: 'F026402028-BOSCH' } } },
      { Id: 5507588, Qty: 4, SupplyInvoiceOrderItem: { Product: { VendorCode: 'RW9626' } } },
    ],
  })
  renderPage(orderId)
  expect(await screen.findByText('FE31397 2')).toBeTruthy()
  expect(screen.getByText('F026402028-BOSCH 4')).toBeTruthy()
  expect(screen.getByText('RW9626 4')).toBeTruthy()
  expect(screen.getByText('Пак листи інвойса № 573694-1')).toBeTruthy()
  expect(getDirectSupplyOrderForSpecifications).toHaveBeenCalledWith(orderId)
  expect(getSupplyInvoiceItemsForSpecifications).toHaveBeenCalledWith(invoice.NetUid)
  expect(getPackingListSpecificationProducts).toHaveBeenCalledWith(list.NetUid, 'direct-supply-order')
})
