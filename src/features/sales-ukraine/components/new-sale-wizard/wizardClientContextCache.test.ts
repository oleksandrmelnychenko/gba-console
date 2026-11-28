import { describe, expect, it, vi } from 'vitest'
import { createWizardClientContextCache } from './wizardClientContextCache'

describe('wizardClientContextCache', () => {
  it('deduplicates concurrent in-flight requests and serves warm TTL hits across wizard steps', async () => {
    let currentNow = 1_000
    let resolveClient!: (value: { FullName: string; NetUid: string }) => void
    const getHeaderClient = vi.fn(
      () =>
        new Promise<{ FullName: string; NetUid: string }>((resolve) => {
          resolveClient = resolve
        }),
    )

    const cache = createWizardClientContextCache({
      getHeaderClient,
      now: () => currentNow,
      ttlMs: 30_000,
    })

    const first = cache.getHeaderClient('client-1', 'create')
    const second = cache.getHeaderClient('client-1', 'create')
    expect(getHeaderClient).toHaveBeenCalledTimes(1)

    resolveClient({ FullName: 'ТОВ Тест', NetUid: 'client-1' })
    await expect(first).resolves.toEqual({ FullName: 'ТОВ Тест', NetUid: 'client-1' })
    await expect(second).resolves.toEqual({ FullName: 'ТОВ Тест', NetUid: 'client-1' })

    currentNow += 15_000
    await expect(cache.getHeaderClient('client-1', 'create')).resolves.toEqual({
      FullName: 'ТОВ Тест',
      NetUid: 'client-1',
    })
    expect(getHeaderClient).toHaveBeenCalledTimes(1)

    currentNow += 20_000
    getHeaderClient.mockResolvedValueOnce({ FullName: 'ТОВ Оновлено', NetUid: 'client-1' })
    await expect(cache.getHeaderClient('client-1', 'create')).resolves.toEqual({
      FullName: 'ТОВ Оновлено',
      NetUid: 'client-1',
    })
    expect(getHeaderClient).toHaveBeenCalledTimes(2)
  })

  it('invalidates debt and registry snapshots when debtRefreshVersion advances or clear() runs', async () => {
    const getGroupedDebts = vi
      .fn()
      .mockResolvedValueOnce([{ Debt: { Total: 100 } }])
      .mockResolvedValueOnce([{ Debt: { Total: 250 } }])
      .mockResolvedValueOnce([{ Debt: { Total: 300 } }])

    const cache = createWizardClientContextCache({
      getGroupedDebts,
      ttlMs: 30_000,
    })

    await expect(cache.getGroupedDebts('client-1', 0)).resolves.toEqual([{ Debt: { Total: 100 } }])
    await expect(cache.getGroupedDebts('client-1', 0)).resolves.toEqual([{ Debt: { Total: 100 } }])
    expect(getGroupedDebts).toHaveBeenCalledTimes(1)

    await expect(cache.getGroupedDebts('client-1', 1)).resolves.toEqual([{ Debt: { Total: 250 } }])
    expect(getGroupedDebts).toHaveBeenCalledTimes(2)

    cache.clear()
    await expect(cache.getGroupedDebts('client-1', 1)).resolves.toEqual([{ Debt: { Total: 300 } }])
    expect(getGroupedDebts).toHaveBeenCalledTimes(3)
  })

  it('does not cache rejected promises so retries immediately hit the API again', async () => {
    const getAgreements = vi
      .fn()
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce([{ NetUid: 'agreement-1' }])

    const cache = createWizardClientContextCache({
      getAgreements,
      ttlMs: 30_000,
    })

    await expect(cache.getAgreements('client-1')).rejects.toThrow('network error')
    await expect(cache.getAgreements('client-1')).resolves.toEqual([{ NetUid: 'agreement-1' }])
    expect(getAgreements).toHaveBeenCalledTimes(2)
  })
})
