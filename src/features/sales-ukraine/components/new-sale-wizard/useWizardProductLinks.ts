import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getProductLinks } from './newSaleWizardApi'
import type { WizardSaleProduct } from './wizardSaleProduct'

type LinkState = { items: WizardSaleProduct[]; parentNetUid: string | null; scopeKey: string | null }
const EMPTY_LINKS: LinkState = { items: [], parentNetUid: null, scopeKey: null }

export function useWizardProductLinks({
  agreementNetId,
  saleNetUid,
  isVatSale,
  dataRevision,
  parentNetUid,
  onResetFocus,
}: {
  agreementNetId: string | null
  saleNetUid: string | undefined
  isVatSale: boolean
  dataRevision: number
  parentNetUid: string | undefined
  onResetFocus: () => void
}) {
  const scopeKey = JSON.stringify([agreementNetId, isVatSale, saleNetUid || '00000000-0000-0000-0000-000000000000', dataRevision])
  const [linkState, setLinkState] = useState<LinkState>(EMPTY_LINKS)
  const [resetRevision, setResetRevision] = useState(0)
  const cacheRef = useRef(new Map<string, WizardSaleProduct[]>())
  const resetFocusRef = useRef(onResetFocus)
  useLayoutEffect(() => { resetFocusRef.current = onResetFocus })

  const publish = useCallback((items: WizardSaleProduct[], parent: string | null, key: string) => {
    setLinkState(previous => previous.items === items && previous.parentNetUid === parent && previous.scopeKey === key
      ? previous : { items, parentNetUid: parent, scopeKey: key })
  }, [])

  useLayoutEffect(() => {
    cacheRef.current.clear()
  }, [scopeKey])

  const resetLinks = useCallback(() => {
    setLinkState(EMPTY_LINKS)
    setResetRevision((revision) => revision + 1)
  }, [])

  const patchLinks = useCallback((patch: (product: WizardSaleProduct) => WizardSaleProduct) => {
    const patchItems = (items: WizardSaleProduct[]) => {
      const next = items.map(patch)
      return next.every((item, index) => item === items[index]) ? items : next
    }
    cacheRef.current.forEach((items, key) => cacheRef.current.set(key, patchItems(items)))
    setLinkState((previous) => {
      const items = patchItems(previous.items)
      return items === previous.items ? previous : { ...previous, items }
    })
  }, [])

  useEffect(() => {
    if (!parentNetUid || !agreementNetId) return
    const cached = cacheRef.current.get(parentNetUid)
    if (cached) {
      publish(cached, parentNetUid, scopeKey)
      resetFocusRef.current()
      return
    }
    const controller = new AbortController()
    const handle = setTimeout(() => {
      void getProductLinks(parentNetUid, agreementNetId, controller.signal).then((items) => {
        if (controller.signal.aborted) return
        const cache = cacheRef.current
        cache.set(parentNetUid, items)
        if (cache.size > 100) {
          const oldestKey = cache.keys().next().value
          if (oldestKey) cache.delete(oldestKey)
        }
        publish(items, parentNetUid, scopeKey)
        resetFocusRef.current()
      }).catch(() => {
        if (controller.signal.aborted) return
        publish(EMPTY_LINKS.items, parentNetUid, scopeKey)
        resetFocusRef.current()
      })
    }, 240)
    return () => {
      controller.abort()
      clearTimeout(handle)
    }
  }, [parentNetUid, agreementNetId, scopeKey, resetRevision, publish])

  return { linkState, linkScopeKey: scopeKey, patchLinks, resetLinks }
}
