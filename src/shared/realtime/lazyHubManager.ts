import type { HubConnection } from '@microsoft/signalr'
import { realtimeBus, type RealtimeEventName } from './events'
import { manageConnections } from './hubConnectionManager'

export const DEFAULT_LAZY_HUB_IDLE_DISCONNECT_MS = 15_000

export type LazyHubSpec = {
  events: readonly RealtimeEventName[]
  createConnection: () => HubConnection
}

type LazyHubController = {
  events: ReadonlySet<RealtimeEventName>
  handleDemandChange: () => void
  stopNow: () => void
}

export function manageLazyHubs(
  specs: readonly LazyHubSpec[],
  isDisposed: () => boolean,
  options?: { idleDisconnectMs?: number },
): () => void {
  const idleDisconnectMs = options?.idleDisconnectMs ?? DEFAULT_LAZY_HUB_IDLE_DISCONNECT_MS

  const controllers: LazyHubController[] = specs.map((spec) => {
    const eventSet = new Set(spec.events)
    let stopCurrent: (() => void) | null = null
    let idleTimer: ReturnType<typeof window.setTimeout> | null = null
    let hubStopped = false

    const clearIdleTimer = () => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer)
        idleTimer = null
      }
    }

    const getDemandCount = () =>
      spec.events.reduce((total, eventName) => total + realtimeBus.getSubscriberCount(eventName), 0)

    const stopHub = () => {
      clearIdleTimer()
      hubStopped = true
      if (stopCurrent) {
        const stop = stopCurrent
        stopCurrent = null
        stop()
      }
    }

    const ensureStarted = () => {
      clearIdleTimer()
      if (stopCurrent || isDisposed()) {
        return
      }

      hubStopped = false
      const connection = spec.createConnection()
      stopCurrent = manageConnections([connection], () => isDisposed() || hubStopped)
    }

    const scheduleStop = () => {
      if (idleTimer !== null || !stopCurrent) {
        return
      }

      idleTimer = window.setTimeout(() => {
        idleTimer = null
        if (getDemandCount() === 0) {
          stopHub()
        }
      }, idleDisconnectMs)
    }

    const handleDemandChange = () => {
      if (isDisposed()) {
        return
      }

      if (getDemandCount() > 0) {
        ensureStarted()
      } else {
        scheduleStop()
      }
    }

    if (getDemandCount() > 0) {
      ensureStarted()
    }

    return {
      events: eventSet,
      handleDemandChange,
      stopNow: stopHub,
    }
  })

  const unsubscribe = realtimeBus.onSubscriberCountChange((eventName) => {
    controllers.forEach((controller) => {
      if (controller.events.has(eventName)) {
        controller.handleDemandChange()
      }
    })
  })

  return () => {
    unsubscribe()
    controllers.forEach((controller) => controller.stopNow())
  }
}
