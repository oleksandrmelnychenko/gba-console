import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { getProductByNetId, updateProductPlacements } from '../api/productsApi'
import type { Product } from '../types'
import { ProductStockSummary } from './ProductDetailPage'

const permission = vi.hoisted(() => ({ edit: true }))
vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ hasPermission: () => permission.edit }) }))
vi.mock('../api/productsApi', async importOriginal => ({
  ...await importOriginal<typeof import('../api/productsApi')>(),
  getProductByNetId: vi.fn(), updateProductPlacements: vi.fn(),
}))
const netId = 'd98b4833-1f5f-499a-bcea-d2fd7845cbe6'
function product(free = 50, qty = 195, identity = netId): Product {
  return { Id: 39263966, NetUid: identity, ProductAvailabilities: [{ StorageId: 3024, ProductId: 39263966, Amount: free, Storage: {
    Id: 3024, Name: 'СКЛАД -3', ProductPlacements: [{ Id: 1, StorageId: 3024, ProductId: 39263966, StorageNumber: '5', RowNumber: '5', CellNumber: '5', Qty: qty, EditableQty: Math.min(free, qty) }],
  } }] }
}
function ui(value = product(), reserved = 145, onProductSaved?: (product: Product | null) => void) {
  return <MemoryRouter><MantineProvider env="test"><I18nProvider><ProductStockSummary product={value} onProductSaved={onProductSaved} reservation={{ TotalReservedUK: reserved }} reservationError={null} /></I18nProvider></MantineProvider></MemoryRouter>
}
const entry = () => screen.getByRole('button', { name: 'СКЛАД -3: Місця зберігання' })
async function open() { fireEvent.click(entry()); return screen.findByRole('button', { name: 'Оновити розміщення' }) }
beforeEach(() => { vi.clearAllMocks(); permission.edit = true; vi.mocked(getProductByNetId).mockResolvedValue(product()); vi.mocked(updateProductPlacements).mockResolvedValue([]) })

describe('fresh product placements', () => {
  it('distinguishes available stock from recorded placements and fetches on every opening', async () => {
    render(ui()); await open()
    expect(screen.getByText('Вільно на складі: 50')).toBeTruthy()
    expect(screen.getByRole('row', { name: /5.*50/ })).toBeTruthy()
    expect(getProductByNetId).toHaveBeenCalledWith(netId, expect.any(AbortSignal))
    fireEvent.click(entry())
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Оновити розміщення' })).toBeNull())
    vi.mocked(getProductByNetId).mockResolvedValue(product(30, 175))
    await open()
    expect(screen.getByText('Вільно на складі: 30')).toBeTruthy()
    expect(screen.getByRole('row', { name: /5.*30/ })).toBeTruthy()
    expect(getProductByNetId).toHaveBeenCalledTimes(2)
  })
  it('refreshes a stale warehouse tile from the same read as the editor', async () => {
    const fresh = product(23, 36)
    vi.mocked(getProductByNetId).mockResolvedValue(fresh)
    const updateCard = vi.fn()
    const view = render(ui(product(36, 36), 13, updateCard))
    await open()
    expect(updateCard).toHaveBeenCalledWith(fresh)
    view.rerender(ui(fresh, 13, updateCard))
    expect(within(entry()).getByText('23')).toBeTruthy()
    expect(screen.getByText('Вільно на складі: 23')).toBeTruthy()
    expect(getProductByNetId).toHaveBeenCalledTimes(1)
  })
  it('hides editing until a fresh request succeeds and retries failures', async () => {
    vi.mocked(getProductByNetId).mockRejectedValueOnce(new Error('Unavailable'))
    render(ui()); fireEvent.click(entry())
    await screen.findByText(/Редагування недоступне/)
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Повторити' }))
    await screen.findByRole('button', { name: 'Редагувати' })
    expect(getProductByNetId).toHaveBeenCalledTimes(2)
  })
  it('ignores and aborts a late response after closing and reopening', async () => {
    let resolve!: (value: Product | null) => void
    const promise = new Promise<Product | null>(done => { resolve = done })
    const old = { promise, resolve }
    vi.mocked(getProductByNetId).mockReturnValueOnce(old.promise)
    render(ui()); fireEvent.click(entry())
    expect(screen.getByRole('status').textContent).toContain('Оновлення розміщень')
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    const signal = vi.mocked(getProductByNetId).mock.calls[0][1]
    fireEvent.click(entry()); await open()
    await act(async () => { old.resolve(product(999, 999)); await old.promise })
    expect(signal?.aborted).toBe(true)
    expect(screen.getByRole('row', { name: /5.*50/ })).toBeTruthy()
    expect(screen.queryByText(/999/)).toBeNull()
  })
  it('supports keyboard opening and an empty fresh placement list', async () => {
    const empty = product(); empty.ProductAvailabilities![0].Storage!.ProductPlacements = []
    vi.mocked(getProductByNetId).mockResolvedValue(empty)
    render(ui(empty)); fireEvent.keyDown(entry(), { key: 'Enter' })
    await screen.findByText('Розміщення не записані')
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    expect(screen.getByText('Вільно на складі: 50')).toBeTruthy()
  })
  it('does not replace a missing warehouse with zero or allow stale edits', async () => {
    vi.mocked(getProductByNetId).mockResolvedValue({ NetUid: netId, ProductAvailabilities: [] })
    render(ui()); fireEvent.click(entry())
    await screen.findByText(/Склад більше не доступний/)
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    expect(screen.queryByText('Вільно на складі: 0')).toBeNull()
  })
  it('preserves permission checks after successful refresh', async () => {
    permission.edit = false; render(ui()); await open()
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    expect(screen.getByRole('row', { name: /5.*50/ })).toBeTruthy()
  })
  it.each([23, 18])('saves %i available units from the 36 recorded in cell 5/5/5', async qty => {
    const snapshot = product(23, 36)
    vi.mocked(getProductByNetId).mockResolvedValue(snapshot)
    render(ui(snapshot, 13))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Редагувати' }))
    const dialog = within(screen.getByRole('dialog', { name: /Місця зберігання$/ }))
    expect(dialog.getByText('Вільно на складі: 23')).toBeTruthy()
    expect(dialog.queryByText(/36|Кількість за розміщеннями|має збігатися/)).toBeNull()
    const quantity = dialog.getByDisplayValue('23')
    fireEvent.change(quantity, { target: { value: String(qty) } })
    fireEvent.click(dialog.getByRole('button', { name: 'Зберегти' }))
    await waitFor(() => expect(updateProductPlacements).toHaveBeenCalledWith([
      expect.objectContaining({ Id: 1, ProductId: 39263966, StorageId: 3024, Qty: qty, StorageNumber: '5', RowNumber: '5', CellNumber: '5' }),
    ]))
  })

  it('checks the sum across cells and permits saving again after correction', async () => {
    const snapshot = product(23, 36)
    vi.mocked(getProductByNetId).mockResolvedValue(snapshot)
    render(ui(snapshot, 13))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Редагувати' }))
    const dialog = within(screen.getByRole('dialog', { name: /Місця зберігання$/ }))
    fireEvent.click(dialog.getByRole('button', { name: 'Додати місце' }))
    const added = within(dialog.getAllByRole('row')[2])
    const [rack, row, cell] = added.getAllByRole('textbox')
    for (const field of [rack, row, cell]) fireEvent.change(field, { target: { value: '6' } })
    fireEvent.change(added.getByDisplayValue('0'), { target: { value: '1' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Зберегти' }))
    expect(dialog.getByText(/перевищує вільний залишок/)).toBeTruthy()
    expect(updateProductPlacements).not.toHaveBeenCalled()
    fireEvent.change(dialog.getByDisplayValue('23'), { target: { value: '22' } })
    expect(dialog.queryByText(/перевищує вільний залишок/)).toBeNull()
    fireEvent.click(dialog.getByRole('button', { name: 'Зберегти' }))
    await waitFor(() => expect(updateProductPlacements).toHaveBeenCalledWith([
      expect.objectContaining({ Id: 1, Qty: 22 }), expect.objectContaining({ Qty: 1, CellNumber: '6' }),
    ]))
  })
  it('accepts a partial assignment on the current DEV product card', async () => {
    const snapshot = product(90, 90)
    snapshot.ProductAvailabilities![0].Storage!.ProductPlacements = [{
      Id: 5228865, ProductId: 39263966, StorageId: 3024, ConsignmentItemId: 5956885,
      StorageNumber: 'N', RowNumber: 'N', CellNumber: 'N', Qty: 90, EditableQty: 90,
    }]
    vi.mocked(getProductByNetId).mockResolvedValue(snapshot)
    render(ui(snapshot, 0))
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Редагувати' }))
    const dialog = within(screen.getByRole('dialog', { name: /Місця зберігання$/ }))
    const rack = dialog.getAllByDisplayValue('N')[0]
    fireEvent.change(rack, { target: { value: '5' } })
    fireEvent.change(dialog.getByDisplayValue('90'), { target: { value: '89' } })
    fireEvent.click(dialog.getByRole('button', { name: 'Зберегти' }))
    await waitFor(() => expect(updateProductPlacements).toHaveBeenCalledWith([
      expect.objectContaining({ Id: 5228865, StorageId: 3024, ConsignmentItemId: 5956885, Qty: 89, StorageNumber: '5' }),
    ]))
  })
  it('unmounts the previous product request before showing another product', async () => {
    let resolve!: (value: Product | null) => void
    const pending = new Promise<Product | null>(done => { resolve = done })
    vi.mocked(getProductByNetId).mockReturnValueOnce(pending)
    const view = render(ui()); fireEvent.click(entry())
    const signal = vi.mocked(getProductByNetId).mock.calls[0][1]
    const next = product(20, 40, '22222222-2222-4222-8222-222222221445')
    view.rerender(ui(next))
    vi.mocked(getProductByNetId).mockResolvedValue(next)
    await open()
    await act(async () => { resolve(product(999, 999)); await pending })
    expect(signal?.aborted).toBe(true)
    expect(screen.getByText('Вільно на складі: 20')).toBeTruthy()
    expect(screen.queryByText(/999/)).toBeNull()
  })
  it('blocks editing when an explicit refresh fails after a successful read', async () => {
    render(ui()); await open()
    vi.mocked(getProductByNetId).mockRejectedValueOnce(new Error('Unavailable'))
    fireEvent.click(screen.getByRole('button', { name: 'Оновити розміщення' }))
    await screen.findByText(/Редагування недоступне/)
    expect(screen.queryByRole('button', { name: 'Редагувати' })).toBeNull()
    expect(screen.queryByText('Вільно на складі: 50')).toBeNull()
  })

})

describe('placement imported from 1C', () => {
  const hint = 'Потрібно ще оновити розміщення після синхронізації з 1с'
  function imported(flag: boolean): Product {
    const value = product(74, 74)
    const row = value.ProductAvailabilities![0].Storage!.ProductPlacements![0]
    Object.assign(row, { StorageNumber: 'A4', RowNumber: '4', CellNumber: '1', NeedsUpdateAfterOneCSync: flag })
    return value
  }
  it('marks the free quantity and the opened warehouse form with the same hint', async () => {
    vi.mocked(getProductByNetId).mockResolvedValue(imported(true))
    render(ui(imported(true)))
    const mark = entry().querySelector(`[aria-label="${hint}"][title="${hint}"]`)
    expect(mark).not.toBeNull()
    await open()
    const form = screen.getByRole('dialog', { name: /Місця зберігання$/ })
    expect(form.querySelector(`[aria-label="${hint}"][title="${hint}"]`)).not.toBeNull()
    expect(screen.getByRole('row', { name: /A4 \/ 4 \/ 1.*74/ })).toBeTruthy()
  })
  it('shows no hint once the placement was updated in GBA', async () => {
    vi.mocked(getProductByNetId).mockResolvedValue(imported(false))
    render(ui(imported(false)))
    expect(screen.queryByLabelText(hint)).toBeNull()
    await open()
    expect(screen.queryByLabelText(hint)).toBeNull()
  })
})
