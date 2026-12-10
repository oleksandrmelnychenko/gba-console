import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { getProductByNetId, getProductLinks, getProductReservationByNetId } from '../api/productsApi'
import type { Product, ProductReservation } from '../types'
import { ProductsPage } from './ProductsPage'

const callbacks = vi.hoisted(() => ({ saved: null as null | ((product: Product | null) => void) }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ hasPermission: () => true }) }))
vi.mock('../../../shared/realtime/events', () => ({ realtimeEvents: {}, useRealtimeEvent: () => {} }))
vi.mock('../components/ProductPriceSourcePanel', () => ({ ProductPriceSourcePanel: () => null }))
vi.mock('../components/ShopImageGallery', () => ({ ShopImageGallery: () => null }))
vi.mock('./ProductDetailPage', async original => ({ ...await original<typeof import('./ProductDetailPage')>(),
  ProductActionDrawer: ({ onProductSaved }: { onProductSaved: (product: Product | null) => void }) => {
    callbacks.saved = onProductSaved
    return null
  },
}))
vi.mock('../api/productsApi', async original => ({ ...await original<typeof import('../api/productsApi')>(),
  getProductByNetId: vi.fn(), getProductLinks: vi.fn(), getProductReservationByNetId: vi.fn(),
  getProducts: vi.fn(async () => []), getProductSiblings: vi.fn(async () => ({ Cards: [] })), getProductSiblingCounts: vi.fn(async () => []),
}))
const loadProduct = vi.mocked(getProductByNetId), loadReserves = vi.mocked(getProductReservationByNetId)
const first: Product & { NextSearchedProducts: Product[] } = { NetUid: 'A', VendorCode: 'CODE-A', NameUA: 'Товар А', Description: 'Initial', NextSearchedProducts: [{ NetUid: 'B', VendorCode: 'CODE-B', NameUA: 'Товар Б' }] }
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function renderPage(netUid = 'A') {
  return render(<MantineProvider env="test"><I18nProvider><MemoryRouter initialEntries={[`/products?netId=${netUid}`]}><ProductsPage /></MemoryRouter></I18nProvider></MantineProvider>)
}
beforeEach(() => {
  vi.mocked(getProductLinks).mockReset().mockResolvedValue([])
  loadProduct.mockReset().mockResolvedValue(first)
  loadReserves.mockReset().mockResolvedValue({})
  callbacks.saved = null
})

it('uses one route read, displays the card before reserves and retries only failed reserves', async () => {
  const reserves = deferred<ProductReservation>()
  loadReserves.mockReturnValueOnce(reserves.promise)
  const view = renderPage()
  await waitFor(() => expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-A'))
  expect(screen.getByRole('status').textContent).toBe('Завантаження резервів')
  await waitFor(() => expect(loadReserves).toHaveBeenCalledOnce())
  expect(loadProduct).toHaveBeenCalledOnce()
  await act(async () => reserves.reject(new Error('Reserves offline')))
  expect(screen.getByText('Reserves offline')).toBeTruthy()
  const retry = deferred<ProductReservation>()
  loadReserves.mockReturnValueOnce(retry.promise)
  const button = screen.getByRole('button', { name: 'Повторити завантаження резервів' })
  fireEvent.click(button)
  fireEvent.click(button)
  expect(loadReserves).toHaveBeenCalledTimes(2)
  expect(loadProduct).toHaveBeenCalledOnce()
  await act(async () => retry.resolve({ TotalReservedUK: 17 }))
  expect(screen.getByText('17')).toBeTruthy()
  expect(screen.queryByText('Reserves offline')).toBeNull()
})

it('keeps known details visible during a failed full refresh', async () => {
  loadReserves.mockResolvedValueOnce({ TotalReservedUK: 17 })
  const view = renderPage()
  await screen.findByText('17')
  const product = deferred<Product | null>(), reserves = deferred<ProductReservation>()
  loadProduct.mockReturnValueOnce(product.promise)
  loadReserves.mockReturnValueOnce(reserves.promise)
  fireEvent.click(screen.getByRole('button', { name: 'Оновити' }))
  expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-A')
  await act(async () => { product.reject(new Error('Product offline')); reserves.reject(new Error('Reserves offline')) })
  expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-A')
  expect(screen.getByText('17')).toBeTruthy()
  expect(screen.getByText('Product offline')).toBeTruthy()
})

it('publishes saved details without rereading and rejects callbacks from a previous selection', async () => {
  const view = renderPage()
  await waitFor(() => expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-A'))
  const oldSaved = callbacks.saved!
  act(() => oldSaved({ ...first, VendorCode: 'SAVED-A' }))
  expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('SAVED-A')
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 300)) })
  expect(loadProduct).toHaveBeenCalledOnce()
  loadProduct.mockResolvedValueOnce({ NetUid: 'B', VendorCode: 'CODE-B', NameUA: 'Товар Б' })
  fireEvent.click(screen.getByRole('button', { name: /CODE-B/ }))
  await waitFor(() => expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-B'))
  act(() => oldSaved({ ...first, VendorCode: 'LATE-A' }))
  expect(view.container.querySelector('.product-inline-code')?.textContent).toBe('CODE-B')
  expect(loadProduct).toHaveBeenCalledTimes(2)
})

it('distinguishes a failed links request from a successfully loaded empty list', async () => {
  const product = { NetUid: '47385d7b-d7b5-4810-92ed-30c7c8d9df4e', VendorCode: '900082-AL' }
  loadProduct.mockResolvedValue(product)
  vi.mocked(getProductLinks)
    .mockRejectedValueOnce(new Error('Не вдалося завантажити звʼязки товару.'))
    .mockResolvedValueOnce([])
  renderPage(product.NetUid)
  const linksTab = await screen.findByRole('button', { name: 'Звʼязки' })
  fireEvent.click(linksTab)
  await screen.findByText('Не вдалося завантажити звʼязки товару.')
  expect(screen.queryByText('Звʼязків не знайдено')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Комплектуючі' }))
  fireEvent.click(linksTab)
  await screen.findByText('Звʼязків не знайдено')
  expect(screen.queryByText('Не вдалося завантажити звʼязки товару.')).toBeNull()
})

it('opens the linked product by its NetUid from the assortment links table', async () => {
  const parent = { NetUid: '9a170133-ad47-40db-98d5-ad5e9f5474c8', VendorCode: '62221CNT' }
  const block = {
    NetUid: '501678dc-5b33-47d6-8988-2ef7bc0f3859',
    VendorCode: '62221-01CNT',
    NameUA: 'Блок підкачки сепаратора',
    MainOriginalNumber: 'for 84212300',
    PackingStandard: '1.000',
    AvailableQtyUk: 9,
    LinkComment: 'блок',
  }
  loadProduct.mockImplementation(async (id) => id === block.NetUid ? block : parent)
  vi.mocked(getProductLinks).mockResolvedValueOnce([
    { NetUid: '17ea2845-a779-4aee-8fb7-2319fd4f4c88', VendorCode: '5002FPCNT', LinkComment: 'фильтр' },
    block,
    { NetUid: '782ecaad-28ea-4a61-ab03-27855802f53c', VendorCode: '62221-02CNT', LinkComment: 'крышка' },
  ]).mockResolvedValue([])
  const view = renderPage(parent.NetUid)
  fireEvent.click(await screen.findByRole('button', { name: 'Звʼязки' }))
  const row = (await screen.findByText('62221-01CNT')).closest('tr')!
  expect(getProductLinks).toHaveBeenCalledWith(parent.NetUid, expect.any(AbortSignal))
  expect(row.textContent).toContain(block.NameUA)
  expect(row.textContent).toContain(block.MainOriginalNumber)
  expect(row.textContent).toContain(block.LinkComment)
  expect(screen.getByText('5002FPCNT').closest('tr')?.textContent).toContain('фильтр')
  expect(screen.getByText('62221-02CNT').closest('tr')?.textContent).toContain('крышка')
  fireEvent.click(row)
  await waitFor(() => expect(view.container.querySelector('.product-inline-code')?.textContent).toBe(block.VendorCode))
  expect(loadProduct.mock.calls.some(([id]) => id === block.NetUid)).toBe(true)
})
