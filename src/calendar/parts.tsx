import * as React from 'react'
import { useTimeZone } from '../components/time-zone.js'
import { cn } from '../core/cn.js'
import { prefsOf, type CalendarEvent, type CalendarOptions, type Item, type Prefs } from './model.js'
import type { DateKey } from './time.js'

/** The options of a component, with the zone around it when it names none. */
export function usePrefs(o: CalendarOptions): Prefs {
  return prefsOf({ ...o, timeZone: useTimeZone(o.timeZone) })
}

/** What every view takes. */
export interface CalendarViewProps extends CalendarOptions {
  /** Keep the array stable between renders. */
  events: readonly CalendarEvent[]
  onSelectEvent?: (event: CalendarEvent) => void
  /** Id of the event that is open somewhere. */
  selected?: string
  /** Other events are being fetched: the ones shown are dimmed. */
  busy?: boolean
  /** Replaces what is inside an event's box. */
  renderEvent?: (event: CalendarEvent, own: React.ReactNode) => React.ReactNode
}

/** A free time somebody clicked. */
export interface CalendarSlot {
  day: DateKey
  start: Date
  end: Date
}

// The tint lies over the surface, so the theme's own text stays readable whatever the colour is.
export function eventStyle({ color, status, free }: CalendarEvent): React.CSSProperties {
  if (!color || status === 'proposed') return color ? { borderLeftColor: color } : {}
  return { backgroundColor: `color-mix(in srgb, ${color} ${free || status === 'cancelled' ? 10 : 22}%, var(--bg-surface))`, borderLeftColor: color }
}

// High contrast drops backgrounds and shadows, so edges and the selection are borders there.
export const eventClass = ({ status }: CalendarEvent, selected: boolean) =>
  cn(
    'border-l-[3px] border-l-secondary bg-surface-hover text-left text-primary transition-[filter] hover:brightness-110 -outline-offset-1 forced-colors:border forced-colors:border-l-[3px]',
    status === 'proposed' && 'border border-l-[3px] border-dashed border-accent bg-accent-soft',
    status === 'tentative' && 'border border-l-[3px] border-dashed border-strong',
    status === 'cancelled' && 'text-secondary line-through',
    selected && 'ring-2 ring-accent forced-colors:border-2 forced-colors:border-l-[3px] forced-colors:border-[Highlight]',
  )

export const EventTitle = ({ item }: { item: Item }) => (
  <>
    <span className="truncate font-medium">{item.event.title}</span>
    {item.event.marks && <span className="inline-flex shrink-0 items-center gap-1 [&_svg]:size-3">{item.event.marks}</span>}
  </>
)

const listeners = new Set<() => void>()
let now = Date.now()
let timer: ReturnType<typeof setInterval> | undefined
function subscribe(cb: () => void) {
  if (listeners.size === 0) {
    now = Date.now()
    timer = setInterval(() => {
      now = Date.now()
      listeners.forEach((l) => l())
    }, 30_000)
  }
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (listeners.size === 0) clearInterval(timer)
  }
}
/** Something of the current time, every half minute: draws again only when it changes. */
export const useNowOf = <T,>(of: (now: number) => T): T => React.useSyncExternalStore(subscribe, () => of(now), () => of(now))
const itself = (t: number) => t
/** The current time, every half minute: enough for the line that marks it. */
export const useNow = () => useNowOf(itself)
