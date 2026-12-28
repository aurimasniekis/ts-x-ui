import type * as React from 'react'
import { browserZone, validZone, zoneFormat as fmt, zoneLabel } from '../core/time-zone.js'
import { keyOfUTC, offset, repeated } from '../core/zoned.js'
import { addDays, DAY_MINUTES, dayStart, daysBetween, keyAt, parseHHMM, parseKey, weekday, type DateKey, type WeekStart } from './time.js'

/** CalendarEvent is what the views draw. */
export interface CalendarEvent {
  id: string
  title: string
  /** An instant; for all-day events the first day as `2026-01-31`. */
  start: string | number | Date
  /** An instant; for all-day events the day after the last. */
  end: string | number | Date
  allDay?: boolean
  /** Name of the calendar it is in. */
  calendar?: string
  /** A CSS colour for its edge and tint; the text keeps the theme's colour. */
  color?: string
  location?: string
  /** Proposed events are dashed; cancelled ones struck through. */
  status?: 'confirmed' | 'tentative' | 'proposed' | 'cancelled'
  /** Drawn weaker: the time is not taken. */
  free?: boolean
  /** Small marks after the title, such as a lock with a label. */
  marks?: React.ReactNode
}

/** How days and times are shown. */
export interface CalendarOptions {
  /** Default: the zone of the TimeZoneProvider, else the browser's. */
  timeZone?: string
  hour12?: boolean
  /** Default monday. */
  weekStart?: WeekStart
  /** Outside of these the grid is shaded (default 09:00 to 17:00, Monday to Friday); null shades nothing. */
  workingHours?: { start: string; end: string; /** 0 is Sunday. */ days?: readonly number[] } | null
}

export interface Prefs {
  timeZone: string
  hour12: boolean
  weekStart: WeekStart
  dayStart: number
  dayEnd: number
  workingDays: readonly number[]
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

export function prefsOf({ timeZone, hour12 = false, weekStart = 'monday', workingHours }: CalendarOptions): Prefs {
  const w = workingHours === null ? { start: '00:00', end: '24:00', days: EVERY_DAY } : workingHours
  return {
    timeZone: timeZone && validZone(timeZone) ? timeZone : browserZone(),
    hour12,
    weekStart,
    dayStart: parseHHMM(w?.start, 9 * 60),
    dayEnd: parseHHMM(w?.end, 17 * 60),
    workingDays: w?.days ?? [1, 2, 3, 4, 5],
  }
}

/** An event with its times worked out for a zone. */
export interface Item {
  event: CalendarEvent
  id: string
  startAt: number
  endAt: number
  /** A bar across days: the first day, and the day after the last. */
  bar?: { from: DateKey; to: DateKey }
}

const DAY_MS = 86_400_000

export function itemsOf(events: readonly CalendarEvent[], tz: string): Item[] {
  // Finding the start of a day is slow, and many events share their days.
  const starts = new Map<DateKey, number>()
  const startOf = (k: DateKey) => {
    let at = starts.get(k)
    if (at === undefined) starts.set(k, (at = dayStart(k, tz)))
    return at
  }
  return events.flatMap((event): Item[] => {
    const id = event.id
    if (event.allDay) {
      const day = (v: CalendarEvent['start']) => (typeof v === 'string' ? v.slice(0, 10) : keyAt(new Date(v).getTime(), tz))
      const from = day(event.start)
      const end = day(event.end)
      const to = end > from ? end : addDays(from, 1)
      return [{ event, id, startAt: startOf(from), endAt: startOf(to), bar: { from, to } }]
    }
    const startAt = new Date(event.start).getTime()
    const endAt = Math.max(new Date(event.end).getTime(), startAt)
    if (Number.isNaN(startAt) || Number.isNaN(endAt)) return []
    // A timed event of a day or more reads better as a bar.
    if (endAt - startAt < DAY_MS) return [{ event, id, startAt, endAt }]
    // Its days are worked out when a view first asks: a timeline never does.
    let bar: Item['bar']
    return [
      {
        event,
        id,
        startAt,
        endAt,
        get bar() {
          return (bar ??= { from: keyAt(startAt, tz), to: addDays(keyAt(endAt - 1, tz), 1) })
        },
      },
    ]
  })
}

/** covers says whether an item takes part of a day, which is [from, to). An event without a length counts on its day. */
export function covers(i: Item, day: DateKey, from: number, to: number): boolean {
  if (i.bar) return i.bar.from <= day && day < i.bar.to
  return i.startAt < to && (i.endAt > from || (i.startAt === i.endAt && i.startAt >= from))
}

/** All-day first, then by start, longer first. */
export const byStart = (a: Item, b: Item) => Number(!!b.bar) - Number(!!a.bar) || a.startAt - b.startAt || b.endAt - a.endAt || a.event.title.localeCompare(b.event.title)

// ---- Text ---------------------------------------------------------------------

/** A day through UTC, where its key and its instant agree. */
const civil = (k: DateKey) => {
  const { y, m, d } = parseKey(k)
  return new Date(Date.UTC(y, m - 1, d, 12))
}

/** 14:30, or 2:30 pm */
export function clock(ms: number, p: Prefs): string {
  const s = fmt(p.timeZone, { hour: p.hour12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: p.hour12 ? 'h12' : 'h23' }).format(new Date(ms))
  return p.hour12 ? s.replace(/\s?([ap])\.?m\.?$/i, (_, x: string) => ` ${x.toLowerCase()}m`) : s
}
export const clockRange = (i: Item, p: Prefs) => (i.endAt > i.startAt ? `${clock(i.startAt, p)} – ${clock(i.endAt, p)}` : clock(i.startAt, p))
/** 14:00, or 2 pm */
export const hourLabel = (h: number, p: Prefs) => (p.hour12 ? `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}` : `${String(h).padStart(2, '0')}:00`)
/** Thu */
export const weekdayShort = (k: DateKey) => fmt('UTC', { weekday: 'short' }).format(civil(k))
// Browsers disagree about a comma after the weekday.
const plain = (s: string) => s.replace(',', '')
/** Thursday 17 December 2026 */
export const longDate = (k: DateKey) => plain(fmt('UTC', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(civil(k)))
/** Thu 17 Dec */
export const shortDate = (k: DateKey) => plain(fmt('UTC', { weekday: 'short', day: 'numeric', month: 'short' }).format(civil(k)))
/** December 2026 */
export const monthTitle = (k: DateKey) => fmt('UTC', { month: 'long', year: 'numeric' }).format(civil(k))
/** 14 – 20 Dec 2026, or 28 Dec 2026 – 3 Jan 2027 */
export function rangeTitle(first: DateKey, last: DateKey): string {
  const [a, b] = [parseKey(first), parseKey(last)]
  const full = fmt('UTC', { day: 'numeric', month: 'short', year: 'numeric' })
  if (first === last) return full.format(civil(last))
  if (a.y !== b.y) return `${full.format(civil(first))} – ${full.format(civil(last))}`
  if (a.m !== b.m) return `${fmt('UTC', { day: 'numeric', month: 'short' }).format(civil(first))} – ${full.format(civil(last))}`
  return `${a.d} – ${full.format(civil(last))}`
}

export const isWorkingDay = (k: DateKey, p: Prefs) => p.workingDays.includes(weekday(k))
/** The n days from the first. */
export const daysFrom = (first: DateKey, n: number) => Array.from({ length: n }, (_, i) => addDays(first, i))

/** What an event says to assistive technology, in the order it is written, so that saying what one sees finds it. */
export function eventLabel(i: Item, p: Prefs, startFirst = false): string {
  const e = i.event
  const when = i.bar ? (daysBetween(i.bar.from, i.bar.to) > 1 ? `${shortDate(i.bar.from)} to ${shortDate(addDays(i.bar.to, -1))}` : 'all day') : clockRange(i, p)
  return labelOf(e, startFirst && !i.bar ? `${clock(i.startAt, p)} ${e.title}` : e.title, startFirst && !i.bar ? i.endAt > i.startAt && `until ${clock(i.endAt, p)}` : when)
}

const labelOf = (e: CalendarEvent, title: string, when: string | false, day?: string) => [title, when, e.location, day, e.calendar, e.status && e.status !== 'confirmed' ? e.status : ''].filter(Boolean).join(', ')

/** How a zone's clocks stand while they do not change. */
export type Stand = { offset: number; label: string } | undefined

/**
 * zoneStands says for an instant how the clocks of a zone stand, where they do
 * not change from the UTC day before it until the one after. Then no time there
 * is shown twice. Asking the browser is slow and many events share their days,
 * so keep the result for as long as the zone is the same.
 */
export function zoneStands(tz: string): (t: number) => Stand {
  const days = new Map<number, Stand>()
  return (t) => {
    const day = Math.floor(t / DAY_MS)
    if (days.has(day)) return days.get(day)
    // At both ends of this day, and a day before and after them.
    const stands = [-1, 0, 1, 2].map((n) => ({ offset: offset((day + n) * DAY_MS, tz), label: zoneLabel((day + n) * DAY_MS, tz) }))
    const one = stands.every((s) => s.offset === stands[0]!.offset && s.label === stands[0]!.label) ? stands[0] : undefined
    days.set(day, one)
    return one
  }
}

/**
 * The times of an event on a timeline, where no column says the day and time
 * passes evenly: with the dates when it leaves its day, the years when it leaves
 * its year, and the zone names when the clocks change inside it or show one of
 * its times twice. An event of 24 hours or more always has its days.
 * `standAt` is zoneStands of the zone, to share between events.
 */
export function timelineTimes({ startAt, endAt }: Item, p: Prefs, standAt = zoneStands(p.timeZone)): { start: string; end?: string; /** Of an event that stays in it. */ day?: DateKey } {
  const tz = p.timeZone
  const dayOf = (t: number) => {
    const stand = standAt(t)
    return stand ? keyOfUTC(t + stand.offset) : keyAt(t, tz)
  }
  const nameAt = (t: number) => standAt(t)?.label ?? zoneLabel(t, tz)
  const twice = (t: number) => !standAt(t) && repeated(t, tz)
  // The last instant of the event: one that ends at midnight stays in its day.
  const [first, last] = [dayOf(startAt), dayOf(Math.max(startAt, endAt - 1))]
  // One of 24 hours can stay in a day of 25: without dates it would read "00:00 – 00:00".
  const leaves = endAt - startAt >= DAY_MS || first !== last
  const zones = nameAt(startAt) !== nameAt(endAt) || twice(startAt) || twice(endAt)
  const at = (t: number) => [leaves && datedDay(dayOf(t), first, last), clock(t, p), zones && nameAt(t)].filter(Boolean).join(' ')
  return { start: at(startAt), end: endAt > startAt ? at(endAt) : undefined, day: leaves ? undefined : first }
}

/** Over a new year, a date alone does not say which one. */
const datedDay = (k: DateKey, first: DateKey, last: DateKey) => (parseKey(first).y === parseKey(last).y ? shortDate(k) : `${shortDate(k)} ${parseKey(k).y}`)

/**
 * The label on a timeline. With `sayDay`, for a range of more than one day, it
 * also says the day of an event that stays in it, after what is written in its
 * box, so that saying what one sees finds it.
 */
export function timelineLabel(i: Item, p: Prefs, sayDay = false, times?: ReturnType<typeof timelineTimes>): string {
  const e = i.event
  if (e.allDay) {
    const { from, to } = i.bar!
    const last = addDays(to, -1)
    return labelOf(e, e.title, from === last ? `${shortDate(from)}, all day` : `${datedDay(from, from, last)} to ${datedDay(last, from, last)}`)
  }
  const { start, end, day } = times ?? timelineTimes(i, p)
  return labelOf(e, e.title, end ? `${start} – ${end}` : start, sayDay && day ? shortDate(day) : undefined)
}

export { DAY_MINUTES, zoneLabel }
