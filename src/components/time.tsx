import * as React from 'react'
import { cn } from '../core/cn.js'
import { formatDuration, relativeTime } from '../core/format.js'
import { useComponentProps, useThemeClasses } from '../theme/parts.js'
import { foreignZone } from '../core/time-zone.js'
import { currentZone } from '../core/zone-names.js'
import { useTimeFormat, useTimeZone } from './time-zone.js'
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

export interface TimestampProps extends Omit<React.ComponentProps<'time'>, 'dateTime'> {
  /** An instant. A day written as `2026-03-29` stays that day, without a time. */
  value: string | number | Date | null | undefined
  /** What is written (default `date-time`). */
  format?: 'date' | 'date-time' | 'time'
  /** IANA name; wins over the zone around. */
  timeZone?: string
}

/**
 * Timestamp is a date or time in the zone of the TimeZoneProvider. When that is
 * not the browser's, a tooltip has the exact time and the zone. Children replace
 * the text, for another way of writing it.
 */
export function Timestamp(given: TimestampProps) {
  const { value, format = 'date-time', timeZone, className, children, ...props } = useComponentProps('Timestamp', given)
  const themed = useThemeClasses('Timestamp', { format })
  const f = useTimeFormat(timeZone)
  const full = f.formatDateTime(value)
  const classes = cn(themed, className) || undefined
  // A day has no time to write, and nothing exact to add.
  if (value === null || value === undefined || full === '–' || (children == null && format === 'time' && f.formatTime(value) === '–'))
    return (
      <span {...(props as React.ComponentProps<'span'>)} className={classes}>
        –
      </span>
    )
  const write = format === 'date' ? f.formatDate : format === 'time' ? f.formatTime : f.formatDateTime
  const exact = f.formatExact(value)
  const time = (
    <time {...props} dateTime={typeof value === 'string' ? value : new Date(value).toISOString()} className={classes}>
      {children ?? write(value)}
    </time>
  )
  // Without a zone to name there is nothing to add.
  return exact === full ? time : <Tooltip content={exact}>{time}</Tooltip>
}

export interface TimeZoneNoteProps extends Omit<React.ComponentProps<'p'>, 'children'> {
  /** IANA name; wins over the zone around. */
  timeZone?: string
}

/**
 * TimeZoneNote says "Times in Europe/Vilnius" as plain text when the zone of
 * the TimeZoneProvider is not the browser's, and is nothing otherwise. A tooltip
 * needs a mouse, so put it once on a page that shows times.
 */
export function TimeZoneNote(given: TimeZoneNoteProps) {
  const { timeZone, className, ...props } = useComponentProps('TimeZoneNote', given)
  const themed = useThemeClasses('TimeZoneNote')
  const foreign = foreignZone(useTimeZone(timeZone))
  if (!foreign) return null
  return (
    <p {...props} className={cn('text-meta font-normal wrap-anywhere text-muted', themed, className)}>
      Times in {currentZone(foreign)}
    </p>
  )
}

/** Duration is the time from `start` to `end`; without an end it counts up. */
export function Duration({ start, end, className }: { start: string | null | undefined; end?: string | null; className?: string }) {
  const from = start ? Date.parse(start) : NaN
  const text = useNowText((n) => formatDuration((end ? Date.parse(end) : Math.max(n, from)) - from))
  return <span className={`tabular ${className ?? ''}`}>{text}</span>
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Timestamp: ComponentTheme<TimestampProps, 'root'>
    TimeZoneNote: ComponentTheme<TimeZoneNoteProps, 'root'>
  }
}
