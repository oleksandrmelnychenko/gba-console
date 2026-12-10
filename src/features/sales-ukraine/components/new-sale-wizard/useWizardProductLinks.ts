import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getProductLinks } from './newSaleWizardApi'
import { compareWizardRelatedProducts, type WizardSaleProduct } from './wizardSaleProduct'

type LinkState = { items: WizardSaleProduct[]; parentNetUid: string | null; scopeKey: string | null; failed?: boolean }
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
  const abortRef = useRef<AbortController | null>(null)
  const resetFocusRef = useRef(onResetFocus)
  useLayoutEffect(() => { resetFocusRef.current = onResetFocus })

  const publish = useCallback((items: WizardSaleProduct[], parent: string | null, key: string) => {
    setLinkState(previous => !previous.failed && previous.items === items && previous.parentNetUid === parent && previous.scopeKey === key
      ? previous : { items, parentNetUid: parent, scopeKey: key })
  }, [])

  useLayoutEffect(() => {
    cacheRef.current.clear()
    return () => { abortRef.current?.abort() }
  }, [scopeKey])

  const resetLinks = useCallback(() => {
    abortRef.current?.abort()
    setLinkState(EMPTY_LINKS)
    setResetRevision((revision) => revision + 1)
  }, [])

  const patchLinks = useCallback((patch: (product: WizardSaleProduct) => WizardSaleProduct) => {
    const patchedLists = new Map<WizardSaleProduct[], WizardSaleProduct[]>()
    const patchItems = (items: WizardSaleProduct[]) => {
      const existing = patchedLists.get(items)
      if (existing) return existing
      const next = items.map(patch)
      const result = next.every((item, index) => item === items[index]) ? items : next
      patchedLists.set(items, result)
      return result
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
    abortRef.current = controller
    const handle = setTimeout(() => {
      void getProductLinks(parentNetUid, agreementNetId, controller.signal).then((items) => {
        if (controller.signal.aborted) return
        const ordered = [...items]
          .sort((a, b) => compareWizardRelatedProducts(a, b, isVatSale))
        const cache = cacheRef.current
        cache.set(parentNetUid, ordered)
        if (cache.size > 100) {
          const oldestKey = cache.keys().next().value
          if (oldestKey) cache.delete(oldestKey)
        }
        publish(ordered, parentNetUid, scopeKey)
        resetFocusRef.current()
      }).catch(() => {
        if (controller.signal.aborted) return
        setLinkState({ items: [], parentNetUid, scopeKey, failed: true })
        resetFocusRef.current()
      })
    }, 240)
    return () => {
      controller.abort()
      clearTimeout(handle)
    }
  }, [parentNetUid, agreementNetId, isVatSale, scopeKey, resetRevision, publish])

  return { linkState, linkScopeKey: scopeKey, patchLinks, resetLinks }
}
