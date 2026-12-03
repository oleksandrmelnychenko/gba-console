import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiRequest } from '../api/apiClient'
import { I18nProvider } from '../i18n/I18nProvider'
import { realtimeBus, realtimeEvents } from './events'
import { DEFAULT_LAZY_HUB_IDLE_DISCONNECT_MS } from './lazyHubManager'
import { RealtimeProvider } from './RealtimeProvider'

const hub = vi.hoisted(() => {
  class FakeHubConnection {
    readonly handlers = new Map<string, (payload: unknown) => void>()
    readonly closeHandlers: Array<() => void> = []
    readonly reconnectedHandlers: Array<() => void> = []
    keepAliveIntervalInMilliseconds = 0
    serverTimeoutInMilliseconds = 0
    state = 'Disconnected'
    readonly url: string

    constructor(url: string) {
      this.url = url
    }

    on(name: string, handler: (payload: unknown) => void) {
      this.handlers.set(name, handler)
    }

    onclose(handler: () => void) {
      this.closeHandlers.push(handler)
    }

    onreconnected(handler: () => void) {
      this.reconnectedHandlers.push(handler)
    }

    start = vi.fn(async () => {
      this.state = 'Connected'
    })

    stop = vi.fn(async () => {
      this.state = 'Disconnected'
    })

    emit(name: string, payload: unknown) {
      this.handlers.get(name)?.(payload)
    }
  }

  return { FakeHubConnection, connections: [] as FakeHubConnection[] }
})

vi.mock('@microsoft/signalr', () => {
  class HubConnectionBuilder {
    private url = ''

    withUrl(url: string) {
      this.url = url
      return this
    }

    withAutomaticReconnect() {
      return this
    }

    configureLogging() {
      return this
    }

    build() {
      const connection = new hub.FakeHubConnection(this.url)
      hub.connections.push(connection)
      return connection
    }
  }

  return {
    HttpTransportType: { LongPolling: 4, None: 0, ServerSentEvents: 2, WebSockets: 1 },
    HubConnectionBuilder,
    HubConnectionState: {
      Connected: 'Connected',
      Connecting: 'Connecting',
      Disconnected: 'Disconnected',
      Disconnecting: 'Disconnecting',
      Reconnecting: 'Reconnecting',
    },
    LogLevel: { Warning: 3 },
  }
})

vi.mock('@mantine/notifications', () => ({
  notifications: { hide: vi.fn(), show: vi.fn() },
}))

vi.mock('../api/apiClient', () => ({
  apiRequest: vi.fn(),
}))

const authState = vi.hoisted(() => ({
  isAuthenticated: true,
  isLoading: false,
}))

vi.mock('../../features/auth/useAuth', () => ({
  useAuth: () => ({
    hasPermission: () => false,
    isAuthenticated: authState.isAuthenticated,
    isLoading: authState.isLoading,
    session: { userNetUid: 'operator' },
    user: { NetUid: 'operator' },
  }),
}))

const apiRequestMock = vi.mocked(apiRequest)

function findConnection(suffix: string) {
  return hub.connections.find((candidate) => candidate.url.endsWith(suffix))
}

function findConnections(suffix: string) {
  return hub.connections.filter((candidate) => candidate.url.endsWith(suffix))
}

async function renderProvider() {
  const view = render(
    <I18nProvider>
      <RealtimeProvider>
        <div />
      </RealtimeProvider>
    </I18nProvider>,
  )

  await act(async () => {
    await Promise.resolve()
  })

  return view
}

describe('RealtimeProvider lazy screen-scoped hubs', () => {
  beforeEach(() => {
    hub.connections.length = 0
    authState.isAuthenticated = true
    authState.isLoading = false
    vi.clearAllMocks()
    apiRequestMock.mockResolvedValue({ IsInProgress: false })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('connects only the 3 global hubs when no screen subscribes to lazy hubs', async () => {
    await renderProvider()

    const urls = hub.connections.map((connection) => connection.url)
    expect(urls).toHaveLength(3)
    expect(findConnection('/hubs/products/reservation')?.start).toHaveBeenCalledTimes(1)
    expect(findConnection('/hubs/supplies/orders')?.start).toHaveBeenCalledTimes(1)
    expect(findConnection('/hubs/data/sync')?.start).toHaveBeenCalledTimes(1)
    expect(findConnection('/hubs/exchangerates')).toBeUndefined()
    expect(findConnection('/hubs/resale')).toBeUndefined()
    expect(findConnection('/hubs/sales/cockpit')).toBeUndefined()
  })

  it('connects resale, salesCockpit, and exchangeRates hubs lazily on demand and forwards payloads', async () => {
    await renderProvider()

    const resaleListener = vi.fn()
    const cockpitListener = vi.fn()
    const ratesListener = vi.fn()

    let unsubResale!: () => void
    let unsubCockpit!: () => void
    let unsubRates!: () => void

    await act(async () => {
      unsubResale = realtimeBus.subscribe(realtimeEvents.resaleAvailabilitiesUpdated, resaleListener)
      unsubCockpit = realtimeBus.subscribe(realtimeEvents.salesCockpitTasksChanged, cockpitListener)
      unsubRates = realtimeBus.subscribe(realtimeEvents.exchangeRateUpdated, ratesListener)
      await Promise.resolve()
    })

    const resaleConnection = findConnection('/hubs/resale')
    const cockpitConnection = findConnection('/hubs/sales/cockpit')
    const ratesConnection = findConnection('/hubs/exchangerates')

    expect(resaleConnection?.start).toHaveBeenCalledTimes(1)
    expect(cockpitConnection?.start).toHaveBeenCalledTimes(1)
    expect(ratesConnection?.start).toHaveBeenCalledTimes(1)

    act(() => {
      resaleConnection?.emit('UpdatedReSaleAvailabilities', JSON.stringify([{ id: 1 }]))
      cockpitConnection?.emit('CockpitTasksChanged', JSON.stringify({ ChangedAtUtc: '2026-12-03T10:00:00Z' }))
      ratesConnection?.emit('ExchangeRateUpdated', JSON.stringify({ rate: 45 }))
    })

    expect(resaleListener).toHaveBeenCalledWith([{ id: 1 }])
    expect(cockpitListener).toHaveBeenCalledWith({ ChangedAtUtc: '2026-12-03T10:00:00Z' })
    expect(ratesListener).toHaveBeenCalledWith({ rate: 45 })

    unsubResale()
    unsubCockpit()
    unsubRates()
  })

  it('disconnects lazy hubs after the idle grace period and cancels disconnect if re-subscribed in time', async () => {
    vi.useFakeTimers()
    await renderProvider()

    let unsubResale1!: () => void
    await act(async () => {
      unsubResale1 = realtimeBus.subscribe(realtimeEvents.resaleAvailabilitiesUpdated, vi.fn())
      await Promise.resolve()
    })

    const firstResaleConnection = findConnection('/hubs/resale')
    expect(firstResaleConnection?.start).toHaveBeenCalledTimes(1)

    act(() => {
      unsubResale1()
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEFAULT_LAZY_HUB_IDLE_DISCONNECT_MS - 1_000)
    })
    expect(firstResaleConnection?.stop).not.toHaveBeenCalled()

    // Re-subscribe before the grace timer fires: reuses existing connection without recreating it.
    let unsubResale2!: () => void
    await act(async () => {
      unsubResale2 = realtimeBus.subscribe(realtimeEvents.resaleAvailabilitiesUpdated, vi.fn())
      await vi.advanceTimersByTimeAsync(2_000)
    })
    expect(findConnections('/hubs/resale')).toHaveLength(1)
    expect(firstResaleConnection?.stop).not.toHaveBeenCalled()

    act(() => {
      unsubResale2()
      unsubResale2()
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEFAULT_LAZY_HUB_IDLE_DISCONNECT_MS)
    })
    expect(firstResaleConnection?.stop).toHaveBeenCalledTimes(1)
  })

  it('stops active lazy hubs immediately on RealtimeProvider unmount', async () => {
    const view = await renderProvider()
    const unsubRates = realtimeBus.subscribe(realtimeEvents.govExchangeRateUpdated, vi.fn())

    await act(async () => {
      await Promise.resolve()
    })

    const ratesConnection = findConnection('/hubs/exchangerates')
    expect(ratesConnection?.start).toHaveBeenCalledTimes(1)

    view.unmount()
    expect(ratesConnection?.stop).toHaveBeenCalledTimes(1)

    unsubRates()
  })

  it('starts a lazy hub immediately if a subscriber is already mounted before RealtimeProvider authenticates', async () => {
    authState.isAuthenticated = false
    const view = await renderProvider()

    const unsubCockpit = realtimeBus.subscribe(realtimeEvents.salesCockpitTasksChanged, vi.fn())
    expect(findConnection('/hubs/sales/cockpit')).toBeUndefined()

    authState.isAuthenticated = true
    view.rerender(
      <I18nProvider>
        <RealtimeProvider>
          <div />
        </RealtimeProvider>
      </I18nProvider>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(findConnection('/hubs/sales/cockpit')?.start).toHaveBeenCalledTimes(1)
    unsubCockpit()
  })
})
