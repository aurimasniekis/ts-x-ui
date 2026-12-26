import * as React from 'react'
import { formatDuration, relativeTime } from '../core/format.js'
import { useTimeFormat } from './time-zone.js'
import { Tooltip } from './tooltip.js'

/** One timer for every relative time on the page. */
const listeners = new Set<() => void>()
let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined

function subscribe(cb: () => void) {
  if (listeners.size === 0) {
    now = Date.now()
    timer = setInterval(() => {
      now = Date.now()
      listeners.forEach((l) => l())
    }, 1000)
  }
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) clearInterval(timer)
  }
}

/** useNowText re-renders with text derived from the current time, only when that text changes. */
function useNowText(text: (now: number) => string): string {
  return React.useSyncExternalStore(subscribe, () => text(now))
}

/** RelativeTime is "3 min ago", kept current, with the exact time in a tooltip, in the zone of the TimeZoneProvider. */
export function RelativeTime({ value, className }: { value: string | null | undefined; className?: string }) {
  const { formatExact } = useTimeFormat()
  const text = useNowText((n) => relativeTime(value, n))
  if (!value) return <span className={className}>–</span>
  return (
    <Tooltip content={formatExact(value)}>
      <time dateTime={value} className={className ? `whitespace-nowrap ${className}` : 'whitespace-nowrap'}>
        {text}
      </time>
    </Tooltip>
  )
}

/** Duration is the time from `start` to `end`; without an end it counts up. */
export function Duration({ start, end, className }: { start: string | null | undefined; end?: string | null; className?: string }) {
  const from = start ? Date.parse(start) : NaN
  const text = useNowText((n) => formatDuration((end ? Date.parse(end) : Math.max(n, from)) - from))
  return <span className={`tabular ${className ?? ''}`}>{text}</span>
}
