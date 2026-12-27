/**
 * What a timeline draws and where: rows of anything, time from left to right.
 * The axis is elapsed time, so an hour is always as wide and a day can be 23 or
 * 25 hours wide. Pure functions, so they are tested on their own
 * (timeline.test.ts).
 *
 * The first part places everything once for a range and a zoom. The second
 * picks what is in view, and is cheap enough for every step of a scroll.
 */
import { zoneTicks } from '../core/ticks.js'
import { zoneLabel } from '../core/time-zone.js'
import { repeated, zoned } from '../core/zoned.js'
import { layoutBars } from './layout.js'
import { clock, hourLabel, itemsOf, shortDate, type CalendarEvent, type Item, type Prefs } from './model.js'
import { addDays, DAY_MINUTES, dayStart, keyAt, MINUTE, type DateKey } from './time.js'

const HOUR_MS = 60 * MINUTE

export interface TimelineEvent extends CalendarEvent {
  /** The id of its row. */
  row: string
}

/** From the first instant until before the second, in milliseconds. */
export interface TimeRange {
  from: number
  to: number
}

/** Something on the axis, in pixels from the start of the range. */
export interface Extent {
  left: number
  right: number
}

/** Extents in the order of their left edges, ready to be asked what is in view. */
export interface Track<T extends Extent> {
  spans: readonly T[]
  /** The furthest right edge up to each span. It finds a long one that began before the view. */
  reach: readonly number[]
}

function trackOf<T extends Extent>(spans: readonly T[]): Track<T> {
  let far = -Infinity
  return { spans, reach: spans.map((s) => (far = Math.max(far, s.right))) }
}

const xOf = (t: number, range: TimeRange, hourWidth: number) => ((t - range.from) / HOUR_MS) * hourWidth

// ---- Placement ------------------------------------------------------------------

export interface PlacedEvent extends Extent {
  item: Item
  /** From 0, the top. */
  lane: number
  /** It goes on before the start of the range, or after its end. */
  cutStart: boolean
  cutEnd: boolean
}

export interface TimelineRowLayout extends Track<PlacedEvent> {
  /** 0 for a row without events. */
  lanes: number
}

/**
 * placeRow puts the events of one row on the axis. Events outside the range are
 * left out, those over an edge are cut there. None is narrower than `minWidth`,
 * and lanes follow the drawn widths, so short events never cover each other.
 */
export function placeRow(items: readonly Item[], range: TimeRange, hourWidth: number, minWidth: number): TimelineRowLayout {
  const { from, to } = range
  const width = xOf(to, range, hourWidth)
  const spans = items
    // An event without a length is in the range that it starts in.
    .filter((i) => i.startAt < to && (i.endAt > from || (i.startAt === i.endAt && i.startAt >= from)))
    .sort((a, b) => a.startAt - b.startAt || b.endAt - a.endAt || a.id.localeCompare(b.id))
    .map((item): PlacedEvent => {
      // One at the very end of the range moves left to keep its width.
      const left = Math.max(0, Math.min(xOf(Math.max(item.startAt, from), range, hourWidth), width - minWidth))
      const right = Math.max(xOf(Math.min(item.endAt, to), range, hourWidth), left + minWidth)
      return { item, left, right, lane: 0, cutStart: item.startAt < from, cutEnd: item.endAt > to }
    })
  const { rows, count } = layoutBars(spans.map((s) => ({ id: s.item.id, start: s.left, end: s.right })))
  for (const s of spans) s.lane = rows.get(s.item.id)!
  return { ...trackOf(spans), lanes: count }
}

/** placeRows places the events of each row, in the order the rows are given. An event of an unknown row is left out. */
export function placeRows(rows: readonly { id: string }[], events: readonly TimelineEvent[], timeZone: string, range: TimeRange, hourWidth: number, minWidth: number): TimelineRowLayout[] {
  const byRow = new Map<string, TimelineEvent[]>(rows.map((r) => [r.id, []]))
  for (const e of events) byRow.get(e.row)?.push(e)
  return rows.map((r) => placeRow(itemsOf(byRow.get(r.id)!, timeZone), range, hourWidth, minWidth))
}

// ---- Header ---------------------------------------------------------------------

const STEPS = [5, 15, 30, 60, 120, 180, 360, 720, DAY_MINUTES, 7 * DAY_MINUTES].map((m) => m * MINUTE)

/** The smallest step that leaves 64 px between ticks, else a week. */
export const tickStep = (hourWidth: number) => STEPS.find((s) => (s / HOUR_MS) * hourWidth >= 64) ?? STEPS.at(-1)!

export interface Tick extends Extent {
  at: number
  /** A time of day, or from a day apart the date. */
  text: string
}

/** timelineTicks are the ticks of a range: from its start until before its end. */
export function timelineTicks(range: TimeRange, hourWidth: number, p: Prefs): Track<Tick> {
  const tz = p.timeZone
  const step = tickStep(hourWidth)
  const text = (at: number) => {
    if (step >= DAY_MINUTES * MINUTE) return shortDate(keyAt(at, tz))
    const { h, min } = zoned(at, tz)
    const time = p.hour12 && !min ? hourLabel(h, p) : clock(at, p)
    return repeated(at, tz) ? `${time} ${zoneLabel(at, tz)}` : time
  }
  const ticks = zoneTicks(range.from, range.to, step, (step / HOUR_MS) * hourWidth, tz).filter((at) => at < range.to)
  return trackOf(
    ticks.map((at) => {
      const x = xOf(at, range, hourWidth)
      // A point: the room of its text is within the margin of the view.
      return { at, text: text(at), left: x, right: x }
    }),
  )
}

export interface DaySpan extends Extent {
  day: DateKey
}

/** timelineDays are the days of a range, as much of each as is in it. */
export function timelineDays(range: TimeRange, hourWidth: number, timeZone: string): Track<DaySpan> {
  const spans: DaySpan[] = []
  for (let day = keyAt(range.from, timeZone); dayStart(day, timeZone) < range.to; day = addDays(day, 1)) {
    const left = xOf(Math.max(dayStart(day, timeZone), range.from), range, hourWidth)
    const right = xOf(Math.min(dayStart(addDays(day, 1), timeZone), range.to), range, hourWidth)
    // A zone can skip a whole day.
    if (right > left) spans.push({ day, left, right })
  }
  return trackOf(spans)
}

// ---- What is in view ------------------------------------------------------------

/** Drawn on each side of the view, in pixels, so that a scroll shows no gaps before the next drawing. */
export const MARGIN = 200

/** The first index of a rising list for which the test holds, else its length. */
function firstWhere(length: number, test: (i: number) => boolean): number {
  let lo = 0
  let hi = length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (test(mid)) hi = mid
    else lo = mid + 1
  }
  return lo
}

/**
 * inView picks the events, ticks or days of a track that show between `left` and
 * `left + width`, or within the margin of it, also one that began before.
 */
export function inView<T extends Extent>({ spans, reach }: Track<T>, left: number, width: number, margin = MARGIN): T[] {
  const start = left - margin
  const end = left + width + margin
  const lo = firstWhere(reach.length, (i) => reach[i]! > start)
  const hi = firstWhere(spans.length, (i) => spans[i]!.left >= end)
  return spans.slice(lo, hi).filter((s) => s.right > start)
}

/**
 * rowTops is where each row starts when rows grow by their lanes, and after
 * the last the height of all. A row without events is as high as one lane.
 */
export function rowTops(rows: readonly { lanes: number }[], laneHeight: number, padding = 0): number[] {
  const tops = [0]
  for (const r of rows) tops.push(tops.at(-1)! + Math.max(1, r.lanes) * laneHeight + padding)
  return tops
}

/** The rows from `first` until before `end`. */
export interface RowsInView {
  first: number
  end: number
}

/**
 * rowsInView says which rows show between `top` and `top + height`, measured
 * from the first row, or within the margin of it. `rows` is the result of
 * rowTops, or for rows of one height their number and that height.
 */
export function rowsInView(rows: readonly number[] | { count: number; height: number }, top: number, height: number, margin = MARGIN): RowsInView {
  const start = top - margin
  const end = top + height + margin
  if ('count' in rows) {
    const clamp = (n: number) => Math.max(0, Math.min(rows.count, n))
    return { first: clamp(Math.floor(start / rows.height)), end: clamp(Math.ceil(end / rows.height)) }
  }
  const count = rows.length - 1
  return { first: firstWhere(count, (i) => rows[i + 1]! > start), end: firstWhere(count, (i) => rows[i]! >= end) }
}
