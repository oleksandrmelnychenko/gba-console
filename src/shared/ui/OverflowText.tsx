import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { Tooltip } from '@mantine/core'

export type OverflowTextProps = {
  children: string
  className?: string
  openDelay?: number
  strong?: boolean
}

function OverflowTextInner({
  children,
  className,
  openDelay = 350,
  strong = false,
}: OverflowTextProps) {
  const [hoveredOverflow, setHoveredOverflow] = useState(false)
  const timerRef = useRef<number | null>(null)
  const [tooltipOpened, setTooltipOpened] = useState(false)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handlePointerEnter = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (children.trim().length === 0) {
        return
      }
      const element = event.currentTarget
      if (element.scrollWidth <= element.clientWidth + 1) {
        return
      }
      setHoveredOverflow(true)
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        setTooltipOpened(true)
      }, openDelay)
    },
    [children, openDelay],
  )

  const handlePointerLeave = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setTooltipOpened(false)
    setHoveredOverflow(false)
  }, [])

  const node = strong ? (
    <strong
      className={className}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {children}
    </strong>
  ) : (
    <span
      className={className}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {children}
    </span>
  )

  if (!hoveredOverflow) {
    return node
  }

  return (
    <Tooltip label={children} opened={tooltipOpened} withArrow withinPortal>
      {node}
    </Tooltip>
  )
}

export const OverflowText = memo(OverflowTextInner)
