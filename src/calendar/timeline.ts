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
import { clock, hourLabel, itemsOf, rangeTitle, shortDate, type CalendarEvent, type Item, type Prefs } from './model.js'
import { addDays, DAY_MINUTES, dayStart, keyAt, MINUTE, type DateKey } from './time.js'

export const HOUR_MS = 60 * MINUTE

/** An event of a row. */
export interface TimelineEvent extends CalendarEvent {
  /** The id of its row. An event of an unknown row is not drawn. */
  row: string
  /** An address of the application. It makes the event a link: people can open it in a new tab and copy its address. */
  to?: string
  /** Classes for the box of this event, such as for a kind of its own. */
  className?: string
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

/**
 * Extents in the order of their left edges, ready to be asked what is in view.
 * An event that was moved for its width can be out of order by less than
 * `MARGIN`.
 */
export interface Track<T extends Extent> {
  spans: readonly T[]
  /** The furthest right edge up to each span. It finds a long one that began before the view. */
  reach: readonly number[]
}

function trackOf<T extends Extent>(spans: readonly T[]): Track<T> {
  let far = -Infinity
  return { spans, reach: spans.map((s) => (far = Math.max(far, s.right))) }
}

/** The least width of an hour, in px. A week is then 84 px, room for a date with its year. */
export const MIN_HOUR_WIDTH = 0.5

const widthOf = (hourWidth: number) => Math.max(hourWidth, MIN_HOUR_WIDTH)
export const xOf = (t: number, range: TimeRange, hourWidth: number) => ((t - range.from) / HOUR_MS) * widthOf(hourWidth)

/**
 * The least an event is drawn at when the next one of its lane leaves it less
 * room: the width of its edge, so that it can be seen. The next one begins as
 * much later at most, and its box never begins before this one ends. Screens
 * draw whole pixels, so up to 1 px of an edge can still reach over the next.
 */
export const SLIVER = 3

// ---- Placement ------------------------------------------------------------------

export interface PlacedEvent extends Extent {
  item: Item
  /** Its place among the events of the row. */
  index: number
  /** Names it within the row, also when two events there have the same id. */
  key: string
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
 * When not all lanes of a row are shown: how many are, and the events that
 * must be among them if they can, by their `index`. Those are the ones on now,
 * so all of them overlap.
 */
export interface Shown {
  fit: number
  first: readonly number[]
}

/**
 * Two events of a lane: the second starts when the first has ended, or no more
 * than `tolerance` ms before that. Never two with the same start.
 */
const follows = (a: Item, b: Item, tolerance: number) => a.endAt - tolerance <= b.startAt && a.startAt < b.startAt

/** The lane of each item, from items in the order of their starts, and how many there are. */
function lanesOf(items: readonly Item[], tolerance: number): { lane: number[]; count: number } {
  /** The one that ends last in each lane: with a tolerance not always the last to start. */
  const last: Item[] = []
  const lane = items.map((item) => {
    let n = last.findIndex((o) => follows(o, item, tolerance))
    if (n < 0) n = last.length
    const before = last[n]
    last[n] = before && before.endAt > item.endAt ? { ...item, endAt: before.endAt } : item
    return n
  })
  return { lane, count: last.length }
}

/**
 * showFirst moves events into the lanes that are shown. Each trades places with
 * what is in its way, and that with what is then in its way, so the other times
 * of the row stay as they were.
 */
function showFirst(items: readonly Item[], lane: number[], tolerance: number, { fit, first }: Shown) {
  for (const n of first) {
    const from = lane[n]!
    if (from < fit) continue
    let to = 0
    while (to < fit && first.some((o) => lane[o] === to)) to++
    if (to === fit) return
    // The run of events in the two lanes that this one is part of.
    let run: number[] = []
    let end = -Infinity
    for (let i = 0; i < items.length; i++) {
      if (lane[i] !== from && lane[i] !== to) continue
      if (run.length && follows({ ...items[run.at(-1)!]!, endAt: end }, items[i]!, tolerance)) {
        if (run.includes(n)) break
        run = []
      }
      run.push(i)
      end = Math.max(end, items[i]!.endAt)
    }
    for (const i of run) lane[i] = lane[i] === from ? to : from
  }
}

/**
 * placeRow puts the events of one row on the axis. Events outside the range are
 * left out, those over an edge are cut there. Lanes follow the times alone: two
 * events share one when one ends no later than the other starts, or at most
 * `tolerance` ms later. The earlier one is then drawn up to where that begins.
 *
 * An event is `minWidth` wide where its lane has the room, else it ends where
 * the next one begins. No box in a lane overlaps another. Where more events end
 * a range than `SLIVER` px each can show, the last of them are 1 px each.
 */
export function placeRow(items: readonly Item[], range: TimeRange, hourWidth: number, minWidth: number, tolerance = 0, shown?: Shown): TimelineRowLayout {
  const { from, to } = range
  const width = xOf(to, range, hourWidth)
  const seen = new Map<string, number>()
  const sorted = items
    // An event without a length is in the range that it starts in.
    .filter((i) => i.startAt < to && (i.endAt > from || (i.startAt === i.endAt && i.startAt >= from)))
    .sort((a, b) => a.startAt - b.startAt || b.endAt - a.endAt || a.id.localeCompare(b.id))
  const { lane, count } = lanesOf(sorted, tolerance)
  if (shown) showFirst(sorted, lane, tolerance, shown)
  /** The last event of each lane. */
  const lanes: PlacedEvent[] = []
  const spans = sorted.map((item, index): PlacedEvent => {
    const before = lanes[lane[index]!]
    const start = xOf(Math.max(item.startAt, from), range, hourWidth)
    // One near the end of the range moves left for its width, into free room only.
    let left = start > width - minWidth ? Math.min(start, Math.max(width - minWidth, before?.right ?? 0)) : start
    left = Math.max(0, Math.min(left, width - SLIVER))
    if (before) {
      left = Math.min(width, Math.max(left, Math.min(before.left, start) + SLIVER))
      before.right = Math.min(before.right, left)
    }
    const right = Math.max(left, Math.min(width, Math.max(xOf(Math.min(item.endAt, to), range, hourWidth), left + minWidth)))
    const nth = seen.get(item.id) ?? 0
    seen.set(item.id, nth + 1)
    return (lanes[lane[index]!] = { item, index, key: nth ? `${item.id}\n${nth}` : item.id, left, right, lane: lane[index]!, cutStart: item.startAt < from, cutEnd: item.endAt > to })
  })
  // At the end of the range several can be left with almost no width. Each gets 1 px, and those before make room.
  /** Where the next event of each lane begins, and whether it was moved for its 1 px. */
  const next: { left: number; moved: boolean }[] = []
  for (let i = spans.length - 1; i >= 0; i--) {
    const s = spans[i]!
    const after = next[s.lane]
    s.right = Math.min(s.right, after?.left ?? width)
    const thin = s.right - s.left
    const moved = thin < 1 && (thin <= 0 || s.left >= width - SLIVER || !!after?.moved)
    if (moved) s.left = Math.max(0, s.right - 1)
    next[s.lane] = { left: s.left, moved }
  }
  return { ...trackOf(spans), lanes: count }
}

/** The events of a row that are on at a time, by their `index`. */
export const onAt = ({ spans }: TimelineRowLayout, t: number) => spans.filter((s) => s.item.startAt <= t && t < s.item.endAt).map((s) => s.index)

/**
 * rowItems sorts the events to their rows, in the order the rows are given. An
 * event of an unknown row is left out. It does not depend on the range or the
 * zoom, so keep the result when only those change.
 */
export function rowItems(rows: readonly { id: string }[], events: readonly TimelineEvent[], timeZone: string): Item[][] {
  const byRow = new Map<string, Item[]>(rows.map((r) => [r.id, []]))
  // All at once, so that the rows share the starts of their days.
  for (const item of itemsOf(events, timeZone)) byRow.get((item.event as TimelineEvent).row)?.push(item)
  return rows.map((r) => byRow.get(r.id)!)
}

/** placeRows places the items of each row on the axis. */
export const placeRows = (items: readonly (readonly Item[])[], range: TimeRange, hourWidth: number, minWidth: number, tolerance = 0): TimelineRowLayout[] =>
  items.map((row) => placeRow(row, range, hourWidth, minWidth, tolerance))

// ---- Header ---------------------------------------------------------------------

const STEPS = [5, 15, 30, 60, 120, 180, 360, 720, DAY_MINUTES, 7 * DAY_MINUTES].map((m) => m * MINUTE)

/** The smallest step that leaves 64 px between ticks, else a week. */
export const tickStep = (hourWidth: number) => STEPS.find((s) => (s / HOUR_MS) * hourWidth >= 64) ?? STEPS.at(-1)!

export interface Tick extends Extent {
  at: number
  /** A time of day, or from a day apart the date. Made when first read, so only ticks in view pay for it. */
  readonly text: string
}

/** severalDays says whether a range takes part of more than one day, so that timelineLabel says the day. */
export const severalDays = (range: TimeRange, timeZone: string) => keyAt(range.from, timeZone) !== keyAt(range.to - 1, timeZone)

/** timelineTicks are the ticks of a range: from its start until before its end. */
export function timelineTicks(range: TimeRange, hourWidth: number, p: Prefs): Track<Tick> {
  const tz = p.timeZone
  const width = widthOf(hourWidth)
  const step = tickStep(width)
  // Over a new year, a date alone does not say which one.
  const years = keyAt(range.from, tz).slice(0, 4) !== keyAt(range.to - 1, tz).slice(0, 4)
  const textOf = (at: number) => {
    if (step >= DAY_MINUTES * MINUTE) {
      const day = keyAt(at, tz)
      return years ? rangeTitle(day, day) : shortDate(day)
    }
    const { h, min } = zoned(at, tz)
    const time = p.hour12 && !min ? hourLabel(h, p) : clock(at, p)
    return repeated(at, tz) ? `${time} ${zoneLabel(at, tz)}` : time
  }
  const ticks = zoneTicks(range.from, range.to, step, (step / HOUR_MS) * width, tz).filter((at) => at < range.to)
  return trackOf(
    ticks.map((at) => {
      const x = xOf(at, range, hourWidth)
      // A point: the room of its text is within the margin of the view.
      let text: string | undefined
      return {
        at,
        left: x,
        right: x,
        get text() {
          return (text ??= textOf(at))
        },
      }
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
 * the last the height of all. A row without events is as high as one lane, and
 * none is lower than its `minHeight`, such as the height of its head. Draw
 * each row at exactly this height, or those below are off.
 */
export function rowTops(rows: readonly { lanes: number; minHeight?: number }[], laneHeight: number, padding = 0): number[] {
  const tops = [0]
  for (const r of rows) tops.push(tops.at(-1)! + Math.max(r.minHeight ?? 0, Math.max(1, r.lanes) * laneHeight + padding))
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
