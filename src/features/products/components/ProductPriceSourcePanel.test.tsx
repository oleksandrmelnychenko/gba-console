import { MantineProvider } from '@mantine/core'
import { act, fireEvent, render, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../../shared/i18n/I18nProvider'
import { theme } from '../../../shared/theme/theme'

const getProductSourcePriceComparison = vi.fn()

vi.mock('../api/productsApi', () => ({
  getProductSourcePriceComparison: (...args: unknown[]) => getProductSourcePriceComparison(...args),
}))

import { ProductPriceSourcePanel } from './ProductPriceSourcePanel'

afterEach(() => {
  getProductSourcePriceComparison.mockReset()
})

describe('ProductPriceSourcePanel', () => {
  it('shows only the Контех prices without a source switch', async () => {
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: {
        IsAvailable: true,
        IsLinked: true,
        Prices: [{ PriceEur: 1.7514, PricingName: 'ЦО1' }],
      },
      Fenix: {
        IsAvailable: true,
        IsLinked: true,
        Prices: [{ PriceEur: 2.002, PricingName: 'ЦО1' }],
      },
      LocalCurrencyCode: 'UAH',
      ProductNetId: 'product-source-panel-1',
    })

    const view = renderPanel('product-source-panel-1')

    await waitFor(() => {
      expect(getProductSourcePriceComparison).toHaveBeenCalledWith(
        'product-source-panel-1',
        expect.any(AbortSignal),
      )
    })
    expect(await view.findByText('2,00')).toBeTruthy()
    expect(view.queryByText('1,75')).toBeNull()
    expect(view.queryByRole('radio')).toBeNull()
    expect(view.queryByRole('radiogroup')).toBeNull()
    expect(view.queryByText('AMG')).toBeNull()
  })

  it('loads fresh prices when the page refresh generation changes', async () => {
    const productNetId = 'product-source-panel-refresh'
    getProductSourcePriceComparison.mockResolvedValue({
      ProductNetId: productNetId,
      Amg: { IsAvailable: true, IsLinked: true, Prices: [] },
      Fenix: { IsAvailable: true, IsLinked: true, Prices: [{ PriceEur: 10, PricingName: 'ЦО2' }] },
    })
    const firstView = renderPanel(productNetId)
    await firstView.findByText('10,00')
    firstView.unmount()
    getProductSourcePriceComparison.mockResolvedValue({
      ProductNetId: productNetId,
      Amg: { IsAvailable: true, IsLinked: true, Prices: [] },
      Fenix: { IsAvailable: true, IsLinked: true, Prices: [{ PriceEur: 12, PricingName: 'ЦО2' }] },
    })
    const refreshedView = renderPanel(productNetId, 1)
    await refreshedView.findByText('12,00')
    expect(getProductSourcePriceComparison).toHaveBeenCalledTimes(2)
  })

  it('refreshes in place when the refresh generation changes', async () => {
    const id = 'source-refresh-in-place'
    const comparison = { ProductNetId: id, Amg: { IsAvailable: true, IsLinked: true, Prices: [{ PriceEur: 1, PricingName: 'ЦР' }] },
      Fenix: { IsAvailable: true, IsLinked: true, Prices: [{ PriceEur: 2, PricingName: 'ЦР' }] } }
    getProductSourcePriceComparison.mockResolvedValueOnce(comparison)
    const view = renderPanel(id)
    await view.findByText('2,00')
    getProductSourcePriceComparison.mockResolvedValueOnce({ ...comparison, Fenix: { ...comparison.Fenix, Prices: [{ PriceEur: 3, PricingName: 'ЦР' }] } })
    view.rerender(panel(id, 1))
    await view.findByText('3,00')
    expect(getProductSourcePriceComparison).toHaveBeenCalledTimes(2)
  })

  it('retries a failed source read in place without duplicate requests', async () => {
    getProductSourcePriceComparison.mockRejectedValueOnce(new Error('Source offline'))
    const view = renderPanel('source-retry-ui')
    await view.findByText('Source offline')
    let finish!: (value: unknown) => void
    getProductSourcePriceComparison.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    const retry = view.getByRole('button', { name: 'Повторити завантаження цін' })
    fireEvent.click(retry)
    fireEvent.click(retry)
    expect(getProductSourcePriceComparison).toHaveBeenCalledTimes(2)
    expect(view.getByRole('alert').textContent).toContain('Source offline')
    await act(async () => finish({ ProductNetId: 'source-retry-ui', Fenix: { IsAvailable: true, IsLinked: true, Prices: [{ PriceEur: 18, PricingName: 'ЦР' }] } }))
    expect(view.getByText('18,00')).toBeTruthy()
    expect(view.queryByRole('alert')).toBeNull()
  })

  it('omits the sync timestamp', async () => {
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: { IsAvailable: true, IsLinked: true, Prices: [], SyncedAtUtc: '2026-10-19T12:04:43.9337367' },
      Fenix: {
        IsAvailable: true,
        IsLinked: true,
        Prices: [{ PriceEur: 1.54, PricingName: 'ЦО2' }],
        SyncedAtUtc: '2026-10-19T12:41:05.1109628',
      },
      LocalCurrencyCode: 'UAH',
      ProductNetId: 'product-source-panel-synced',
    })

    const view = renderPanel('product-source-panel-synced')

    await view.findByText('1,54')
    expect(view.queryByText(/Дані синку від/)).toBeNull()
  })

  it('shows all six prices for 12853CNT as base/VAT pairs without 1C labels', async () => {
    const productNetId = '86b8ed53-5b49-4992-8b53-e074815da101'
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: { IsAvailable: true, IsLinked: true, Prices: [] },
      Fenix: {
        IsAvailable: true,
        IsLinked: true,
        Prices: [
          { PricingName: 'ЦО2 (НДС)', PriceEur: 63.35, PriceLocal: 3151.6625 },
          { PricingName: 'ЦР', PriceEur: 82.9885, PriceLocal: 4128.677875, ExtraChargePercent: 31 },
          { PricingName: 'ЦО1', PriceEur: 82.355, PriceLocal: 4097.16125, ExtraChargePercent: 30 },
          { PricingName: 'ЦР (НДС)', PriceEur: 82.9885, PriceLocal: 4128.677875, ExtraChargePercent: 31 },
          { PricingName: 'ЦО2', PriceEur: 63.35, PriceLocal: 3151.6625 },
          { PricingName: 'ЦО1 (НДС)', PriceEur: 82.355, PriceLocal: 4097.16125, ExtraChargePercent: 30 },
        ].map((price) => ({ ...price, BasePriceEur: 63.35, Owner: '1c' })),
      },
      LocalCurrencyCode: 'UAH',
      ProductNetId: productNetId,
    })

    const view = renderPanel(productNetId)

    await view.findByText('ЦР')
    expect(view.getByText('EUR')).toBeTruthy()
    expect(view.getByText('UAH')).toBeTruthy()
    const rows = Array.from(view.container.querySelectorAll<HTMLElement>('.product-inline-price-row'))
    const expectedRows = [
      ['ЦР', '82,99', '4 128,68', '63,35'],
      ['ЦР (НДС)', '82,99', '4 128,68', '63,35'],
      ['ЦО1', '82,36', '4 097,16', '63,35'],
      ['ЦО1 (НДС)', '82,36', '4 097,16', '63,35'],
      ['ЦО2', '63,35', '3 151,66'],
      ['ЦО2 (НДС)', '63,35', '3 151,66'],
    ]
    expect(rows).toHaveLength(expectedRows.length)
    expectedRows.forEach((values, index) => {
      for (const value of values) expect(within(rows[index]).getByText(value)).toBeTruthy()
    })
    expect(view.getAllByText('+31%')).toHaveLength(2)
    expect(view.getAllByText('+30%')).toHaveLength(2)
    expect(view.queryAllByText(/^1[СC]$/u)).toHaveLength(0)
  })

  it('shows a GBA product its own Контех prices instead of the unlinked notice', async () => {
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: { IsAvailable: true, IsLinked: true, IsNative: true, Prices: [{ Owner: 'gba', PriceEur: 5, PricingName: 'ЦО2' }] },
      Fenix: {
        IsAvailable: true,
        IsLinked: true,
        IsNative: true,
        Prices: [
          { Owner: 'gba', PriceEur: 7, PricingName: 'ЦР' },
          { FromOtherWorld: true, Owner: '1c', PriceEur: 9, PricingName: 'ЦО1' },
        ],
      },
      LocalCurrencyCode: 'UAH',
      ProductNetId: 'product-source-panel-native',
    })

    const view = renderPanel('product-source-panel-native')

    expect(await view.findByText('7,00')).toBeTruthy()
    expect(view.queryByText('5,00')).toBeNull()
    expect(view.queryByText('Товар не прив’язаний до джерела')).toBeNull()
    expect(view.getByText('GBA')).toBeTruthy()
    expect(view.queryByText(/^1[СC]$/u)).toBeNull()
    expect(view.getByText('з AMG')).toBeTruthy()
  })

  it('says a GBA product has no Контех prices yet', async () => {
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: { IsAvailable: true, IsLinked: true, IsNative: true, Prices: [{ Owner: 'gba', PriceEur: 7, PricingName: 'ЦР' }] },
      Fenix: { IsAvailable: true, IsLinked: true, IsNative: true, Prices: [] },
      ProductNetId: 'product-source-panel-native-empty',
    })

    const view = renderPanel('product-source-panel-native-empty')

    expect(await view.findByText('Ціни ще не задано')).toBeTruthy()
    expect(view.queryByText('7,00')).toBeNull()
  })

  it('keeps the unlinked notice for an older server without native sets', async () => {
    getProductSourcePriceComparison.mockResolvedValue({
      Amg: { IsAvailable: false, IsLinked: false },
      Fenix: { IsAvailable: false, IsLinked: false },
      ProductNetId: 'product-source-panel-unlinked',
    })

    const view = renderPanel('product-source-panel-unlinked')

    expect(await view.findByText('Товар не прив’язаний до джерела')).toBeTruthy()
  })
})

function renderPanel(productNetId: string, refreshKey = 0) {
  return render(panel(productNetId, refreshKey))
}

function panel(productNetId: string, refreshKey = 0) {
  return (
    <MantineProvider theme={theme}>
      <I18nProvider>
        <ProductPriceSourcePanel
          effectivePrices={[
            { Pricing: { Name: 'ЦР' }, RetailPriceEUR: 1, RetailPriceLocal: 42 },
            { Pricing: { Name: 'ЦО1' }, RetailPriceEUR: 1.2, RetailPriceLocal: 50 },
            { Pricing: { Name: 'ЦО2' }, RetailPriceEUR: 1.4, RetailPriceLocal: 71.61 },
          ]}
          productNetId={productNetId}
          refreshKey={refreshKey}
        />
      </I18nProvider>
    </MantineProvider>
  )
}
