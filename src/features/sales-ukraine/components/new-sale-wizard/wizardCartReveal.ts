const SETTLE_MS = 1200
const USER_SCROLL_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const

export function revealWizardCart(element: HTMLElement | null, behavior: ScrollBehavior): () => void {
  if (!element?.isConnected) return () => {}
  const container = findScrollContainer(element)

  if (!container) {
    element.scrollIntoView?.({ behavior, block: 'start' })

    return () => {}
  }

  scrollContainerToElement(container, element, behavior)

  if (typeof ResizeObserver === 'undefined') return () => {}

  let stopped = false
  const observer = new ResizeObserver(() => {
    if (!stopped) scrollContainerToElement(container, element, behavior)
  })
  const stop = () => {
    if (stopped) return
    stopped = true
    observer.disconnect()
    window.clearTimeout(timer)
    USER_SCROLL_EVENTS.forEach((type) => container.removeEventListener(type, stop))
  }
  const timer = window.setTimeout(stop, SETTLE_MS)

  observer.observe(container)
  observer.observe(element)
  Array.from(container.children).forEach((child) => observer.observe(child))
  USER_SCROLL_EVENTS.forEach((type) => container.addEventListener(type, stop, { passive: true }))

  return stop
}

function scrollContainerToElement(container: HTMLElement, element: HTMLElement, behavior: ScrollBehavior) {
  if (!element.isConnected) return
  const containerRect = container.getBoundingClientRect()
  const elementRect = element.getBoundingClientRect()

  if (elementRect.top >= containerRect.top && elementRect.bottom <= containerRect.bottom) return

  const maxTop = container.scrollHeight - container.clientHeight
  const top = Math.max(0, Math.min(maxTop, container.scrollTop + elementRect.top - containerRect.top))

  if (Math.abs(top - container.scrollTop) < 1) return

  container.scrollTo({ behavior, top })
}

function findScrollContainer(element: HTMLElement): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)

    if (overflowY === 'auto' || overflowY === 'scroll') return node
  }

  return null
}
