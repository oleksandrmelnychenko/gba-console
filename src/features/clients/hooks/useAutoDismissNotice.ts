import { useEffect } from 'react'
import { useValueState } from '../../../shared/hooks/useValueState'
import { INFORMATION_NOTICE_TIMEOUT_MS } from '../utils/clientEditHelpers'

export function useAutoDismissNotice(noticeKey: string | null) {
  const [dismissedNoticeKey, setDismissedNoticeKey] = useValueState<string | null>(null)
  const visible = Boolean(noticeKey && dismissedNoticeKey !== noticeKey)

  useEffect(() => {
    if (!noticeKey || !visible) {
      return
    }

    const timeout = window.setTimeout(() => {
      setDismissedNoticeKey(noticeKey)
    }, INFORMATION_NOTICE_TIMEOUT_MS)

    return () => window.clearTimeout(timeout)
  }, [noticeKey, setDismissedNoticeKey, visible])

  return {
    dismiss: () => {
      if (noticeKey) {
        setDismissedNoticeKey(noticeKey)
      }
    },
    visible,
  }
}
