import * as React from 'react'
import { flushSync } from 'react-dom'
import { Tooltip as T } from 'radix-ui'
import { TooltipBox } from '../components/tooltip-box.js'
import { cn } from '../core/cn.js'
import { useMediaQuery } from '../core/platform.js'
import { composeRefs, useControlled, useEvent } from '../hooks/index.js'
import { NavLink } from '../navigation/adapter.js'
import { splitParts, useComponentProps, useParts, type Customizable, type PartRenderer } from '../theme/parts.js'
import { DAY_MINUTES, rangeTitle, shortDate, timelineLabel, timelineTimes, zoneLabel, zoneStands, type CalendarOptions, type Item, type Prefs } from './model.js'
import { eventClass, eventStyle, EventTitle, useNow, useNowOf, usePrefs } from './parts.js'
import { HOUR_MS, inView, MIN_HOUR_WIDTH, onAt, placeRow, placeRows, rowItems, rowsInView, rowTops, severalDays, SLIVER, tickStep, timelineDays, timelineTicks, xOf, type PlacedEvent, type TimelineEvent, type TimelineRowLayout, type TimeRange } from './timeline.js'
import { keyAt, MINUTE } from './time.js'

/** Sizes in pixels. Rows are placed before they are drawn, so every height is known here. */
const HEAD = 176
const NARROW_HEAD = 96
/** Below this width of its own the heads of the rows are narrow. */
const NARROW = 640
const HEADER = 52
/** Above and below the lanes of a row together, and between two lanes. */
const PAD = 4
const GAP = 2
/** A lane when rows grow, and the least size of an event: a target that is easy to hit. Its width gives way to the next event of its lane. */
const FINE = { lane: 32, least: 24 }
const COARSE = { lane: 46, least: 44 }
/** The title of a wider event stays beside the head while the event goes on behind it. */
const SHORT = 48
/** The view is followed in steps, so that most scroll events draw nothing. */
const STEP = 100
/** A scroll by wheel or finger that also goes up or down counts as sideways from this many px, and from a quarter of the way up or down. */
const SLANT = 8
/** A gesture ends after this many ms without a scroll event. */
const GESTURE = 150
/** A scroll this many ms after a wheel or a finger is taken for theirs. */
const INPUT = 500
/** Between the text of an event and the edge of the window. */
const TIP_MARGIN = 8

export interface TimelineRow {
  /** Unique among the rows: events name their row by it. */
  id: string
  title: string
  subtitle?: React.ReactNode
  /** Shown in the row while it has no events in the range, such as "No schedule for this day". */
  empty?: React.ReactNode
}

export type TimelineViewPart = 'root' | 'header' | 'corner' | 'row' | 'rowHead' | 'event' | 'empty' | 'more' | 'now'

export interface TimelineViewProps extends Pick<CalendarOptions, 'timeZone' | 'hour12'>, Customizable<TimelineViewPart> {
  /** Accessible name. */
  label: string
  /** In the order they are shown. Keep the array stable between renders. */
  rows: readonly TimelineRow[]
  /** Keep the array stable between renders. */
  events: readonly TimelineEvent[]
  /**
   * From the first instant until before the second, such as `range` of useCalendar.
   * When it changes, the time at the left edge stays there if the new range has
   * it. When the width of the view changes with it, as on a turned phone, the
   * time an eighth from the left stays instead. If the range moved on past that
   * time, its new start is shown. Otherwise it starts as at first. See `follow`
   * for how that differs with it.
   */
  range: { from: Date; to: Date }
  /** Pixels for an hour (default 120). Small values show days instead of hours. */
  hourWidth?: number
  /**
   * Every row is this high, in pixels, for rows whose events normally do not
   * overlap. Overlapping events share the height while each stays easy to hit.
   * The rest is counted in the head of the row, and a click there shows it.
   * Those on now are shown before the others. A row also opens when a refetch or
   * the time hides the event with the focus.
   * Without it rows grow with the events that overlap.
   */
  rowHeight?: number
  /**
   * An overlap of up to this many minutes takes no lane of its own (default 0).
   * The earlier event is drawn shorter, up to where the later one begins. Its
   * name, text and times stay the true ones.
   */
  tolerance?: number
  /**
   * The time to start at (default now, or the start of a range without it).
   * Another time scrolls there. The same time again does not, also as another
   * `Date`, so a button for one fixed time works only once. With `follow` or
   * `defaultFollow`, another time scrolls only while the view follows.
   */
  showTime?: Date
  /**
   * While true, the view keeps `showTime`, or now without it, where it opens:
   * an eighth from the left, also as the clock goes on and when the range changes
   * to one that has it. It ends when the reader moves the view sideways; up and
   * down does not count. After that neither another `showTime` nor another
   * `range` moves it, except that the time at the left edge stays, or the
   * nearest one of the new range. True again goes back and follows: a "Now"
   * button. Keep it in state and set it from `onFollowChange`.
   */
  follow?: boolean
  /** Instead of `follow`, for a view that keeps this itself. */
  defaultFollow?: boolean
  /** Called with false, once, when the reader moves a view that follows. */
  onFollowChange?: (follow: boolean) => void
  /** A plain click or Enter. An event with `to` then stays on the page; in a new tab it still opens as a link. */
  onSelectEvent?: (event: TimelineEvent) => void
  /** Id of the event that is open somewhere. */
  selected?: string
  /** Other events are being fetched: the ones shown are dimmed. */
  busy?: boolean
  /** Replaces what is inside an event's box. `box` is the size of that box as drawn, in pixels. */
  renderEvent?: (event: TimelineEvent, own: React.ReactNode, box: { width: number; height: number }) => React.ReactNode
  /**
   * The accessible name and tooltip of an event. `own` is the usual one: title,
   * times, location, calendar and status. Keep it whole and add to it, so that
   * people who speak to their device can still say what they see.
   */
  eventLabel?: (event: TimelineEvent, own: string) => string
  /**
   * Replaces what is inside the head of a row. It adds no height: a row is as
   * high as its lanes, or `rowHeight`, and what does not fit is cut off.
   */
  renderRowHead?: (row: TimelineRow, own: React.ReactNode) => React.ReactNode
  /** Default 44rem. */
  maxHeight?: string
  className?: string
  style?: React.CSSProperties
  ref?: React.Ref<HTMLDivElement>
}

/**
 * TimelineView has rows of anything, such as rooms, people or machines, with
 * time from left to right. Only what is in view is in the page. The keyboard
 * reaches every event.
 */
export function TimelineView(given: TimelineViewProps) {
  const [custom, p] = splitParts(useComponentProps('TimelineView', given))
  // Apart from what scrolls, so that a scroll leaves `part` as it is and draws only what comes into view.
  return <Grid {...p} part={useParts<TimelineViewPart, object>('TimelineView', custom)} />
}

type Place = { row: string; key: string }

/** What all events share. It only changes when the view gets other props. */
interface Shared {
  part: PartRenderer<TimelineViewPart>
  labelOf: (item: Item) => string
  timesOf: (item: Item) => ReturnType<typeof timelineTimes>
  renderEvent: NonNullable<TimelineViewProps['renderEvent']>
  renderRowHead: NonNullable<TimelineViewProps['renderRowHead']>
  onClick: (e: React.MouseEvent<HTMLElement>, event: TimelineEvent) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>, at: Place) => void
  onFocus: (e: React.FocusEvent<HTMLElement>, at: Place) => void
  onBlur: (e: React.FocusEvent<HTMLElement>) => void
  onHeadFocus: (e: React.FocusEvent<HTMLElement>, row: string) => void
  onHeadBlur: (e: React.FocusEvent<HTMLElement>) => void
  /** A click on the button of a row that is open or not. */
  onMore: (row: string, open: boolean) => void
  /** Closes the text of the event with the focus. */
  onDismiss: () => void
  /** The one event in the Tab order. */
  stop: React.RefObject<HTMLElement | null>
}

interface RowSize {
  height: number
  /** Of one lane. */
  lane: number
  /** Events in lanes from this one on are not shown. */
  lanes: number
  /** How many those are, or would be if the row was not open. */
  more: number
  open: boolean
}

const NONE: ReadonlySet<string> = new Set()
const plain = (_: unknown, own: React.ReactNode) => own
/** For useSyncExternalStore: what never changes. */
const never = () => () => {}

interface GridProps extends Omit<TimelineViewProps, keyof Customizable<never> | 'className' | 'style'> {
  part: PartRenderer<TimelineViewPart>
}

function Grid({ part, ref, maxHeight = '44rem', rows, events, range: given, rowHeight, tolerance: minutes = 0, showTime, follow: followProp, defaultFollow, onFollowChange, onSelectEvent, selected, busy, renderEvent = plain, renderRowHead = plain, eventLabel, ...o }: GridProps) {
  const root = React.useRef<HTMLDivElement>(null)
  const setRoot = React.useMemo(() => composeRefs(ref, root), [ref])
  const about = React.useId()
  const { timeZone, hour12 } = usePrefs(o)
  const prefs = usePrefsOf(timeZone, hour12)
  const [from, to] = [given.from.getTime(), given.to.getTime()]
  const range = React.useMemo<TimeRange>(() => ({ from, to }), [from, to])
  const hourWidth = Math.max(o.hourWidth ?? 120, MIN_HOUR_WIDTH)
  const tolerance = minutes > 0 ? minutes * MINUTE : 0
  const size = useMediaQuery('(pointer: coarse)') ? COARSE : FINE
  // False on the server, and in the browser while it hydrates what came from there.
  const inBrowser = React.useSyncExternalStore(never, () => true, () => false)
  const { view, at, read, started } = useView(root, () => (inBrowser ? guessView(showTime?.getTime(), range, hourWidth) : UNKNOWN))
  const narrow = view.width < NARROW
  const width = xOf(to, range, hourWidth)

  // Three steps, so that a zoom does not work out the events again, and a scroll neither.
  const items = React.useMemo(() => rowItems(rows, events, timeZone), [rows, events, timeZone])
  const placed = React.useMemo(() => placeRows(items, range, hourWidth, size.least, tolerance), [items, range, hourWidth, size.least, tolerance])
  // With rows of one height: that height, and the lanes that fit in it.
  const fixed = rowHeight === undefined ? undefined : Math.max(rowHeight, size.least + GAP + PAD, ...(rows.some((r) => r.subtitle) ? [12 + 18 + 16] : []))
  const fit = fixed === undefined ? Infinity : Math.max(1, Math.floor((fixed - PAD) / (size.least + GAP)))
  // A narrow head has no room for the "+2" beside the name, so all of them get wider by the button.
  const head = !narrow ? HEAD : placed.some((row) => row.lanes > fit) ? NARROW_HEAD + size.least + 4 : NARROW_HEAD
  // Where not all lanes are shown, those with an event on now go first. As text, so that the view is drawn only when they change.
  const live = useNowOf((now) => placed.flatMap((row, i) => (row.lanes > fit ? [[i, ...onAt(row, now)].join()] : [])).join(';'))
  const layouts = React.useMemo(() => {
    const all = [...placed]
    for (const [i, ...first] of live ? live.split(';').map((r) => r.split(',').map(Number)) : []) if (first.length) all[i!] = placeRow(items[i!]!, range, hourWidth, size.least, tolerance, { fit, first })
    return all
  }, [placed, live, items, range, hourWidth, size.least, tolerance, fit])

  const [active, setActive] = React.useState<Place>()
  /** Whether that event still has the focus. */
  const [held, setHeld] = React.useState(false)
  /** The event that the keyboard brought the focus to, and whose text is shown. */
  const [tip, setTip] = React.useState<Place>()
  const [opened, setOpened] = React.useState(NONE)
  /** The row whose head has the focus. */
  const [headRow, setHeadRow] = React.useState<string>()
  const current = React.useMemo(() => {
    const row = active ? rows.findIndex((r) => r.id === active.row) : -1
    const placed = row < 0 ? undefined : layouts[row]!.spans.find((s) => s.key === active!.key)
    return placed && { row, placed }
  }, [active, rows, layouts])

  // A refetch or the clock can put the event with the focus among those that are not shown. Its row opens, and stays
  // open: closing it when the focus leaves would move what a person is about to click.
  const hiddenRow = held && current && current.placed.lane >= fit ? rows[current.row]!.id : undefined
  if (hiddenRow !== undefined && !opened.has(hiddenRow)) setOpened(new Set(opened).add(hiddenRow))
  const sizes = React.useMemo(() => {
    const need = (r: TimelineRow, lines: number) => 12 + lines * 18 + (r.subtitle ? 16 : 0)
    return rows.map((row, i): RowSize => {
      const { lanes, spans } = layouts[i]!
      const grown = Math.max(Math.max(1, lanes) * size.lane + PAD, need(row, narrow ? 2 : 1))
      if (fixed === undefined) return { height: grown, lane: size.lane, lanes: Infinity, more: 0, open: false }
      const more = lanes > fit ? spans.filter((s) => s.lane >= fit).length : 0
      const open = more > 0 && opened.has(row.id)
      if (open) return { height: Math.max(grown, fixed), lane: size.lane, lanes: Infinity, more, open }
      return { height: fixed, lane: (fixed - PAD) / Math.max(1, Math.min(lanes, fit)), lanes: fit, more, open }
    })
  }, [rows, layouts, fixed, fit, size, narrow, opened])
  const tops = React.useMemo(() => rowTops(sizes.map((s) => ({ lanes: 1, minHeight: s.height })), 0), [sizes])
  const total = tops.at(-1)!

  // What is in view, without the header and the heads that lie over it.
  const see = {
    left: view.left,
    width: view.width - head + STEP,
    // A shorter list leaves the old position behind until the browser corrects it.
    top: Math.min(view.top, Math.max(0, total - view.height + HEADER)),
    height: view.height - HEADER + STEP,
  }
  const { first, end } = rowsInView(tops, see.top, see.height)
  // One event is in the Tab order: the last one that had the focus while it is shown, else the first in view, else the nearest one.
  const stopAt = current && current.placed.lane < sizes[current.row]!.lanes ? current : firstStop(layouts, sizes, rowsInView(tops, see.top, see.height, 0), see)
  // Rows with the focus stay drawn while they are scrolled away.
  const away = [stopAt?.row ?? -1, headRow === undefined ? -1 : rows.findIndex((r) => r.id === headRow)].filter((i) => i >= 0 && (i < first || i >= end))
  const drawn = [...new Set([...Array.from({ length: end - first }, (_, n) => first + n), ...away])].sort((a, b) => a - b)

  // ---- Scrolling ----

  // By its time: written inline it is another object at every render.
  const show = showTime?.getTime()
  const [follow, setFollow] = useControlled({ value: followProp, defaultValue: defaultFollow ?? false, onChange: onFollowChange })
  // With these props only a view that follows goes to a time on its own.
  const managed = followProp !== undefined || defaultFollow !== undefined
  // Draws again as the clock goes on, only while now is followed.
  const tick = useNowOf((now) => (follow && show === undefined ? now : 0))
  const shown = React.useRef<{ from: number; to: number; hourWidth: number; width: number; show?: number; follow: boolean }>(undefined)
  /** The time an eighth from the left, which a zoom and another width keep. */
  const anchor = React.useRef<Anchor>(undefined)
  /** The time last kept at the left edge, and where that left it. */
  const kept = React.useRef<{ left: number; time: number }>(undefined)
  /** Where the view last left itself sideways. While it follows, another position is the reader's. */
  const own = React.useRef<Placed>(undefined)
  /** The callback was told that the reader moved the view. */
  const told = React.useRef(false)
  const leave = () => {
    told.current = true
    setFollow(false)
  }
  const hand = React.useRef<Hand>({ input: false, resized: false, moves: 0, last: { left: 0, top: 0 } })
  /** Takes the time from where the view is now, if someone else moved it there. */
  const takeReader = (el: HTMLElement, hourWidth: number) => {
    if (!anchor.current || !movedFrom(el, anchor.current)) return false
    anchor.current = anchorOf(el, el.offsetWidth - head, hourWidth)
    hand.current.moves++
    return true
  }
  /** Counts the times a view that follows has to take its place again. */
  const [cuts, setCuts] = React.useState(0)
  // Every way to scroll ends here: wheel, touch, scrollbar, keys and focus.
  const onScrolled = useEvent(() => {
    const el = root.current
    if (!el) return
    const h = hand.current
    h.gesture ??= { from: h.last, byHand: false }
    h.gesture.byHand ||= h.input
    h.last = { left: el.scrollLeft, top: el.scrollTop }
    clearTimeout(h.ends)
    h.ends = setTimeout(() => {
      h.gesture = undefined
      h.moves = 0
    }, GESTURE)
    if (shown.current && el.clientWidth) takeReader(el, shown.current.hourWidth)
    if (!follow || told.current) return
    const placed = own.current
    if (movedByReader(el, own, h)) leave()
    // Cut at a size that has passed: nothing else would bring it back before the clock does.
    else if (own.current !== placed && h.resized && !h.input && !h.gesture?.byHand) setCuts((n) => n + 1)
  })
  React.useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const h = hand.current
    // Only tells the reader's own scrolling, by wheel, finger or arrow keys, from a script, which has none.
    let over: ReturnType<typeof setTimeout>
    const onInput = () => {
      h.input = true
      clearTimeout(over)
      over = setTimeout(() => (h.input = false), INPUT)
    }
    // Enter and Space open an event beside the view, which is no scroll of the reader's.
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey) onInput()
    }
    let settled: ReturnType<typeof setTimeout>
    let drawn = 0
    const unsettle = () => {
      clearTimeout(settled)
      cancelAnimationFrame(drawn)
    }
    // Over only after a frame was drawn: on a busy page the time passes before
    // the view has looked at what the resize did.
    const onResize = () => {
      h.resized = true
      unsettle()
      settled = setTimeout(() => {
        drawn = requestAnimationFrame(() => (settled = setTimeout(() => (h.resized = false))))
      }, GESTURE)
    }
    window.addEventListener('resize', onResize, { passive: true })
    const inputs = ['wheel', 'touchstart', 'touchmove'] as const
    for (const type of inputs) el.addEventListener(type, onInput, { passive: true })
    el.addEventListener('keydown', onKey, { passive: true })
    el.addEventListener('scroll', onScrolled, { passive: true })
    return () => {
      window.removeEventListener('resize', onResize)
      for (const type of inputs) el.removeEventListener(type, onInput)
      el.removeEventListener('keydown', onKey)
      el.removeEventListener('scroll', onScrolled)
      clearTimeout(over)
      unsettle()
      clearTimeout(h.ends)
      h.input = false
      h.resized = false
      h.gesture = undefined
      h.moves = 0
    }
  }, [root, onScrolled])
  React.useLayoutEffect(() => {
    const el = root.current
    // Where the view opens depends on its width, as the heads do: not before that is measured.
    if (!el || !view.measured) return
    const old = shown.current
    // A view that was never shown has no position yet: it opens when it is.
    if (!old && !el.clientWidth) return
    // A new zoom can arrive before the new width is read, on which the heads depend: after that.
    // So can another range as a hidden view is shown, before its position is read.
    if (el.clientWidth && (el.clientWidth !== view.width || view.hidden)) return read()
    // A hidden view has no position. It does all this when it is shown, from what it showed last.
    if (!follow && !el.clientWidth) return
    // Its outer width, so that a scrollbar that comes or goes moves nothing.
    const width = el.offsetWidth
    shown.current = { from, to, hourWidth, width, show, follow }
    // A view that follows has nothing to come back to: when it is shown again, nobody has moved it.
    if (follow && !el.clientWidth) {
      own.current = undefined
      return
    }
    let following = follow
    // Followed again, maybe before the range with now is there: where the view is
    // was not a move against this, and the next move counts.
    if (follow && old && !old.follow) {
      told.current = false
      own.current = { left: el.scrollLeft, content: el.scrollWidth }
    }
    // The reader can have moved it before the browser told: do not write over that.
    if (following && old?.follow && !told.current && movedByReader(el, own, hand.current)) {
      following = false
      at.current.left = el.scrollLeft
      leave()
    }
    const moved = old !== undefined && el.clientWidth > 0 && takeReader(el, old.hourWidth)
    const room = Math.max(0, el.clientWidth - head)
    const inside = (t: number) => t >= from && t < to
    const asked = !managed && show !== undefined && !Object.is(show, old?.show)
    const target = following ? (show ?? Date.now()) : NaN
    const followed = inside(target)
    let left: number
    let keep: number | undefined
    /** The remembered time, where it stays the same. */
    let same: Anchor | undefined
    /** The reader's position stays as it is. */
    let theirs = false
    // With another width in the same draw, another range keeps the remembered time too, if it has it.
    const turned = old && !asked && old.width !== width && anchor.current?.start === undefined ? anchor.current : undefined
    const turnedTime = turned ? old!.from + turned.hours * HOUR_MS : NaN
    if (followed) left = xOf(target, { from, to }, hourWidth) - room / 8
    else if (turned && (old!.from !== from || old!.to !== to) && inside(turnedTime)) {
      same = { ...turned, hours: (turnedTime - from) / HOUR_MS }
      left = same.hours * hourWidth - (width - head) / 8
    } else if (!old || asked || old.from !== from || old.to !== to) {
      // The browser rounds positions. Without the time kept before, a range that moves often would drift.
      const before = !old || asked ? NaN : kept.current?.left === at.current.left ? kept.current.time : old.from + (at.current.left / old.hourWidth) * HOUR_MS
      if (inside(before)) keep = before
      // A reader who moved the view stays as near to that time as the new range allows.
      else if (old && managed && !following) keep = before < from ? from : to
      // It dropped out because the range moved on, as "the last 24 hours" do: the new start is nearest.
      else if (old && to > old.to && from < old.to && before < from) keep = from
      const start = keep ?? startOf(show, range)
      // At a new start a little of what was before stays in view.
      left = xOf(start, { from, to }, hourWidth) - (keep === undefined ? room / 8 : 0)
    } else if (old.hourWidth !== hourWidth || old.width !== width) {
      // Writing would end a scroll that is going on, also one of a wheel or finger that
      // has not moved the view yet, and undo a position set just now. Over a zoom the
      // position means another time, so there it is written.
      theirs = old.hourWidth === hourWidth && (moved || hand.current.input || hand.current.moves > 1)
      // A zoom and another width keep the time an eighth from the left, where the view
      // opens. It is remembered and not read again, so that it comes back however often
      // a phone is turned.
      // A scroll that moved it is taken from where it is now, at this width.
      const scrolled = theirs && (moved || hand.current.moves > 1)
      same = scrolled ? anchorOf(el, width - head, hourWidth) : (anchor.current ?? anchorOf(el, old.width - head, old.hourWidth))
      // A view at the start of its range stays there at another width.
      left = theirs ? el.scrollLeft : same.start === hourWidth ? 0 : same.hours * hourWidth - (width - head) / 8
    } else return
    // Writing a position ends a scroll that is running. A range that moves every
    // second asks for a thirtieth of a pixel, which is left until it adds up to one.
    const exact = keep === undefined && !followed && !same
    if (!theirs && (exact || Math.abs(el.scrollLeft - Math.max(0, left)) >= 1)) el.scrollLeft = Math.max(0, left)
    started.current = true
    read()
    own.current = { left: at.current.left, content: el.scrollWidth }
    // The view's own way is no part of a gesture that goes on.
    hand.current.last = at.current
    if (hand.current.gesture) hand.current.gesture.from = at.current
    if (following) told.current = false
    anchor.current = same ? { ...same, left: at.current.left, content: el.scrollWidth } : anchorOf(el, width - head, hourWidth)
    // Not where the content ended before the position asked for: the view shows an earlier time then.
    kept.current = keep === undefined || Math.abs(at.current.left - left) >= 1 ? undefined : { left: at.current.left, time: keep }
    // `tick`, `view.width`, `view.hidden`: a view that follows goes on with the clock, its own size and being shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- leave is new at every render, and the rest of it does not change
  }, [from, to, hourWidth, show, head, follow, managed, tick, cuts, view.measured, view.width, view.hidden, root, at, read])

  // Rows that grow, come or go above the view do not move what is in it.
  const before = React.useRef({ rows, tops })
  React.useLayoutEffect(() => {
    const old = before.current
    before.current = { rows, tops }
    const el = root.current
    const y = at.current.top
    if (!el || old.tops === tops || y <= 0) return
    const partly = rowsInView(old.tops, y, 1, 0).first
    const whole = old.tops[partly]! < y && old.tops[partly + 1]! < y + el.clientHeight - HEADER ? partly + 1 : partly
    const now = rows.findIndex((r) => r.id === old.rows[whole]?.id)
    const by = now < 0 ? 0 : tops[now]! - old.tops[whole]!
    if (!by) return
    el.scrollTop = y + by
    read()
    hand.current.last = at.current
    if (hand.current.gesture) hand.current.gesture.from = at.current
  }, [rows, tops, root, at, read])

  // ---- Focus and keys ----

  const stop = React.useRef<HTMLElement>(null)
  /** The event that has the focus, also after it was taken away. */
  const focused = React.useRef<HTMLElement>(undefined)
  /** The time that Up and Down keep over several rows. */
  const time = React.useRef<number>(undefined)
  const latest = React.useRef({ tops, sizes, head })
  React.useLayoutEffect(() => {
    latest.current = { tops, sizes, head }
  })

  // An event that a refetch removed gives its focus to the view, not to the page.
  const lost = !!active && !current
  React.useLayoutEffect(() => {
    if (!lost) return
    // Nobody has the focus now, unless a person moved it elsewhere meanwhile.
    if (focused.current && (!document.activeElement || document.activeElement === document.body)) root.current?.focus({ preventScroll: true })
    focused.current = undefined
    setActive(undefined)
    setHeld(false)
    setTip(undefined)
  }, [lost, root])

  // So does the head of a row that is removed, by a filter for example.
  const headLost = headRow !== undefined && !rows.some((r) => r.id === headRow)
  React.useLayoutEffect(() => {
    if (!headLost) return
    if (!document.activeElement || document.activeElement === document.body) root.current?.focus({ preventScroll: true })
    setHeadRow(undefined)
  }, [headLost, root])

  const reveal = (row: number, s: PlacedEvent) => {
    const el = root.current
    if (!el) return
    // The reader asked for this event, so a move to it is theirs, also right after a resize.
    hand.current.resized = false
    const { tops, sizes, head } = latest.current
    const [w, h] = [el.clientWidth - head, el.clientHeight - HEADER]
    let [x, y] = [el.scrollLeft, el.scrollTop]
    if (s.right - s.left > w ? s.left > x || s.right < x + w : s.left < x) x = s.left - 8
    else if (s.right - s.left <= w && s.right > x + w) x = s.right - w + 8
    const top = tops[row]! + s.lane * sizes[row]!.lane
    if (top < y) y = top
    else if (top + sizes[row]!.lane + PAD > y + h) y = top + sizes[row]!.lane + PAD - h
    el.scrollLeft = x
    el.scrollTop = y
    flushSync(read)
    // The page can have to scroll too.
    stop.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const focusOn = (row: number, s: PlacedEvent) => {
    const { id } = rows[row]!
    flushSync(() => {
      setActive({ row: id, key: s.key })
      if (s.lane >= sizes[row]!.lanes) setOpened((all) => new Set(all).add(id))
    })
    stop.current?.focus({ preventScroll: true })
    reveal(row, s)
  }

  const onKeyDown = useEvent((e: React.KeyboardEvent<HTMLElement>, place: Place) => {
    if (e.altKey || e.metaKey || e.shiftKey) return
    const row = rows.findIndex((r) => r.id === place.row)
    const spans = layouts[row]?.spans
    const n = spans?.findIndex((s) => s.key === place.key) ?? -1
    if (!spans || n < 0) return
    const go = (row: number, s: PlacedEvent | undefined) => {
      if (!s) return
      e.preventDefault()
      focusOn(row, s)
    }
    if (e.ctrlKey) {
      const filled = (r: TimelineRowLayout) => r.spans.length > 0
      if (e.key !== 'Home' && e.key !== 'End') return
      const to = e.key === 'Home' ? layouts.findIndex(filled) : layouts.findLastIndex(filled)
      return go(to, layouts[to]!.spans.at(e.key === 'Home' ? 0 : -1))
    }
    switch (e.key) {
      case 'ArrowLeft':
        return go(row, spans[n - 1])
      case 'ArrowRight':
        return go(row, spans[n + 1])
      case 'Home':
        return go(row, spans[0])
      case 'End':
        return go(row, spans.at(-1))
      case ' ':
        // A link knows only Enter, and an event should not differ by its address.
        if (!(e.currentTarget instanceof HTMLAnchorElement)) return
        e.preventDefault()
        return e.currentTarget.click()
      case 'ArrowUp':
      case 'ArrowDown': {
        const by = e.key === 'ArrowUp' ? -1 : 1
        let to = row + by
        while (layouts[to]?.spans.length === 0) to += by
        if (!layouts[to]) return
        const t = time.current ?? Math.max(from, spans[n]!.item.startAt)
        go(to, nearest(layouts[to]!.spans, t))
        time.current = t
      }
    }
  })
  const onFocus = useEvent((e: React.FocusEvent<HTMLElement>, place: Place) => {
    focused.current = e.currentTarget
    time.current = undefined
    if (active?.row !== place.row || active.key !== place.key) setActive(place)
    setHeld(true)
    // Not after a click or a tap: a pointer has the tooltip of the browser.
    setTip(e.currentTarget.matches(':focus-visible') ? place : undefined)
  })
  const onBlur = useEvent((e: React.FocusEvent<HTMLElement>) => {
    const el = e.currentTarget
    // Some browsers also tell when the element is taken away. That is not leaving it.
    queueMicrotask(() => {
      if (!el.isConnected || focused.current !== el || document.activeElement === el) return
      focused.current = undefined
      setHeld(false)
      setTip(undefined)
    })
  })
  const onDismiss = useEvent(() => setTip(undefined))
  /** What had the focus last in the head of a row, also in a menu it opened elsewhere in the page. */
  const headFocused = React.useRef<HTMLElement>(undefined)
  const onHeadFocus = useEvent((e: React.FocusEvent<HTMLElement>, row: string) => {
    headFocused.current = e.target
    setHeadRow(row)
  })
  const onHeadBlur = useEvent((e: React.FocusEvent<HTMLElement>) => {
    // On to another control of the same head. The check below would run before it has the focus, and take the row away.
    if (e.currentTarget.contains(e.relatedTarget)) return
    const el = e.target
    queueMicrotask(() => {
      // Still the focused element when only the window lost the focus.
      if (headFocused.current === el && el.isConnected && document.activeElement !== el) setHeadRow(undefined)
    })
  })
  const onClick = useEvent((e: React.MouseEvent<HTMLElement>, event: TimelineEvent) => {
    if (event.to !== undefined) {
      const { target } = e.currentTarget as HTMLAnchorElement
      // The browser opens it: in a new tab, a new window, or as a download.
      if (!onSelectEvent || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (target && target !== '_self')) return
      e.preventDefault()
    }
    onSelectEvent?.(event)
  })
  const onMore = useEvent((row: string, shown: boolean) => {
    const open = !shown
    // An event with the focus would open the row again.
    if (!open && active?.row === row) setActive(undefined)
    setOpened((all) => {
      const next = new Set(all)
      if (open) next.add(row)
      else next.delete(row)
      return next
    })
  })

  // Times are slow to write, and the label and the box of an event both say them.
  const timesOf = React.useMemo(() => {
    const made = new WeakMap<Item, ReturnType<typeof timelineTimes>>()
    const standAt = zoneStands(prefs.timeZone)
    return (item: Item) => {
      let times = made.get(item)
      if (!times) made.set(item, (times = timelineTimes(item, prefs, standAt)))
      return times
    }
  }, [prefs])
  const labelOf = React.useMemo(() => {
    // A label takes time to make, and an event comes into view again and again.
    const made = new WeakMap<Item, string>()
    const several = severalDays(range, timeZone)
    return (item: Item) => {
      let label = made.get(item)
      if (label === undefined) {
        const own = timelineLabel(item, prefs, several, timesOf(item))
        made.set(item, (label = eventLabel ? eventLabel(item.event as TimelineEvent, own) : own))
      }
      return label
    }
  }, [range, timeZone, prefs, timesOf, eventLabel])
  const shared = React.useMemo<Shared>(
    () => ({ part, labelOf, timesOf, renderEvent, renderRowHead, onClick, onKeyDown, onFocus, onBlur, onHeadFocus, onHeadBlur, onMore, onDismiss, stop }),
    [part, labelOf, timesOf, renderEvent, renderRowHead, onClick, onKeyDown, onFocus, onBlur, onHeadFocus, onHeadBlur, onMore, onDismiss],
  )

  const ticks = React.useMemo(() => timelineTicks(range, hourWidth, prefs), [range, hourWidth, prefs])
  const days = React.useMemo(() => timelineDays(range, hourWidth, timeZone), [range, hourWidth, timeZone])
  const seen = inView(ticks, see.left, see.width)
  // Ticks that are days themselves have the whole range above them.
  const dates = tickStep(hourWidth) >= DAY_MINUTES * MINUTE
  const spans = dates ? [{ day: 'range', left: 0, right: width, text: rangeTitle(keyAt(from, timeZone), keyAt(Math.max(from, to - 1), timeZone)) }] : inView(days, see.left, see.width).map((d) => ({ ...d, text: shortDate(d.day) }))
  const zone = zoneLabel(from, timeZone)
  const listed = rows.length > 0

  return part(
    'root',
    'div',
    {
      ref: setRoot,
      role: 'region',
      'aria-label': o.label,
      'aria-describedby': about,
      'aria-busy': busy || undefined,
      // A region that scrolls has to be reachable by keyboard.
      tabIndex: 0,
      // Time goes from left to right on every page.
      dir: 'ltr',
      // While it follows, only the view itself moves it, not the browser's scroll anchoring.
      className: cn('relative isolate overflow-auto overscroll-x-contain rounded-lg border border-subtle bg-surface -outline-offset-2', follow && '[overflow-anchor:none]'),
      // What gets the focus does not end up below the header or the heads.
      style: { maxHeight, scrollPaddingTop: HEADER, scrollPaddingLeft: head },
    },
    // The view positions what has a style and reads the result at once. With reduced motion the stylesheet gives
    // everything a 1 ms transition, and the old size would still be there.
    <div key="in" className={cn('relative transition-opacity motion-reduce:[&_[style]]:transition-none', busy && 'opacity-60')} style={{ width: head + width, minWidth: '100%' }}>
      <p id={about} className="sr-only">
        {`${count(rows.length, 'row')}, times in ${zone}. Only what is in view can be read here. On an event, the arrow keys, Home and End reach all others.`}
      </p>
      {part(
        'header',
        'div',
        { 'aria-hidden': true, className: 'sticky top-0 z-[4] flex border-b border-subtle bg-surface', style: { height: HEADER } },
        part('corner', 'div', { key: 'corner', title: timeZone, className: 'sticky left-0 z-[1] flex shrink-0 items-end border-r border-subtle bg-surface px-3 pb-1.5 text-[10.5px] text-muted', style: { width: head } }, zone),
        <div key="axis" className="relative min-w-0 flex-1">
          {spans.map((d) => (
            <div key={d.day} className="absolute top-0 h-[26px] overflow-clip border-l border-subtle" style={{ left: d.left, width: d.right - d.left }}>
              <span className="tabular sticky inline-block max-w-full truncate px-2 pt-1.5 text-[11.5px] leading-[18px] font-medium text-primary" style={{ left: head }}>
                {d.text}
              </span>
            </div>
          ))}
          {seen.map((t) => (
            <span key={t.at} className="tabular absolute bottom-0 h-6 border-l border-subtle pl-2 text-[10.5px] leading-6 whitespace-nowrap text-muted" style={{ left: t.left }}>
              {t.text}
            </span>
          ))}
          <Now range={range} hourWidth={hourWidth}>
            {(left) => <span className="absolute bottom-0 size-2 -translate-x-1/2 rounded-full bg-danger forced-colors:border-4 forced-colors:border-[Highlight]" style={{ left }} />}
          </Now>
        </div>,
      )}
      <div className="relative" style={{ height: total }}>
        {/* One layer of lines for all rows. */}
        <div aria-hidden="true" className="absolute inset-y-0 right-0" style={{ left: head }}>
          {seen.map((t) => (
            <span key={t.at} className="absolute inset-y-0 border-l border-subtle" style={{ left: t.left }} />
          ))}
        </div>
        {/* The list has no name of its own: the region has it, and it would be read twice. */}
        {listed && (
          <div role="list">
            {drawn.map((i) => {
              const row = rows[i]!
              const pinned = stopAt?.row === i ? stopAt.placed : undefined
              return <Row key={row.id} row={row} index={i} count={rows.length} layout={layouts[i]!} size={sizes[i]!} top={tops[i]!} left={see.left} width={see.width} head={head} pinned={pinned} tip={tip?.row === row.id ? tip.key : undefined} selected={selected} shared={shared} />
            })}
          </div>
        )}
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-[2]" style={{ left: head }}>
          <Now range={range} hourWidth={hourWidth}>
            {(left) => part('now', 'div', { className: 'absolute inset-y-0 w-0.5 -translate-x-1/2 bg-danger forced-colors:border-l-2 forced-colors:border-[Highlight]', style: { left } })}
          </Now>
        </div>
      </div>
    </div>,
  )
}

/** The same object while nothing in it changes. */
function usePrefsOf(timeZone: string, hour12: boolean): Prefs {
  const made = usePrefs({ timeZone, hour12 })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a timeline shows only these two
  return React.useMemo(() => made, [timeZone, hour12])
}

const count = (n: number, what: string) => (n === 1 ? `1 ${what}` : `${n || 'no'} ${what}s`)

/** The event nearest to a time, the first of equals. */
function nearest(spans: readonly PlacedEvent[], t: number): PlacedEvent | undefined {
  let best: PlacedEvent | undefined
  let least = Infinity
  for (const s of spans) {
    const away = Math.max(s.item.startAt - t, t - s.item.endAt, 0)
    if (away < least) [best, least] = [s, away]
  }
  return best
}

/** The first event in view, else the first of a row below, else the last of the rows above. */
function firstStop(layouts: readonly TimelineRowLayout[], sizes: readonly RowSize[], rows: { first: number; end: number }, see: { left: number; width: number }): { row: number; placed: PlacedEvent } | undefined {
  for (let row = rows.first; row < rows.end; row++) {
    const placed = inView(layouts[row]!, see.left, see.width - STEP, 0).find((s) => s.lane < sizes[row]!.lanes)
    if (placed) return { row, placed }
  }
  const filled = (from: number, by: number) => {
    let row = from
    while (layouts[row]?.spans.length === 0) row += by
    // Every row with events has one in its first lane, which is always shown.
    const placed = layouts[row]?.spans.find((s) => s.lane < sizes[row]!.lanes)
    return placed && { row, placed }
  }
  return filled(rows.first, 1) ?? filled(rows.first - 1, -1)
}

interface Anchor {
  /** Where the view was left, and how wide its content was then. */
  left: number
  content: number
  /** From the start of the range to an eighth from the left. */
  hours: number
  /** The zoom at which the view was at the start of the range, if it was. */
  start?: number
}

/** `room` is what is beside the heads. */
function anchorOf(el: HTMLElement, room: number, hourWidth: number): Anchor {
  const left = el.scrollLeft
  return { left, content: el.scrollWidth, hours: (left + room / 8) / hourWidth, start: left <= 0 ? hourWidth : undefined }
}

/**
 * The view is elsewhere than the anchor was left, and not because the browser
 * cut the position when the view got wider or the content narrower. A cut
 * position is where the anchor is left from then on, with the same time.
 */
function movedFrom(el: HTMLElement, anchor: Anchor): boolean {
  const x = el.scrollLeft
  // Browsers round positions to their pixels.
  if (Math.abs(x - anchor.left) <= 1) return false
  if (x > anchor.left || x < Math.min(anchor.content, el.scrollWidth) - el.clientWidth - 1) return true
  anchor.left = x
  anchor.content = el.scrollWidth
  return false
}

/** Where the view left itself sideways, and how wide its content was then. */
interface Placed {
  left: number
  content: number
}

/** What tells a gesture of a hand from other moves. */
interface Hand {
  /** A wheel or a finger was on the view just now. */
  input: boolean
  /** The window got another size just now, as on a turned phone. */
  resized: boolean
  /** How often the scroll that is going on was found to have moved the view sideways. */
  moves: number
  /** Where the view was last seen. */
  last: { left: number; top: number }
  /** The scroll that is going on, if one is: from where, and whether by hand. */
  gesture?: { from: { left: number; top: number }; byHand: boolean }
  /** The timer that ends the gesture. */
  ends?: ReturnType<typeof setTimeout>
}

/**
 * The view is elsewhere sideways than it left itself, and not because the
 * browser cut the position when the view got wider or the content narrower, or
 * because a hand that scrolled up or down was not quite straight.
 *
 * While a window is turned or resized, a size can pass before the view looks,
 * and the position cut at it is then at no end that can still be seen. So just
 * after that, a move back without a hand is the browser's.
 */
function movedByReader(el: HTMLElement, own: { current?: Placed }, hand: Hand): boolean {
  const placed = own.current
  const x = el.scrollLeft
  // Browsers round positions to their pixels.
  if (!placed || !el.clientWidth || Math.abs(x - placed.left) <= 1) return false
  const from = hand.gesture?.from ?? hand.last
  const side = Math.abs(x - from.left)
  const down = Math.abs(el.scrollTop - from.top)
  if ((hand.gesture?.byHand || hand.input) && down > 1 && (side < SLANT || side * 4 < down)) {
    own.current = { left: x, content: el.scrollWidth }
    return false
  }
  // A cut position is at the end, of the content as it is or as it was: the
  // heads of the rows can have got wider since the browser cut it.
  const passed = hand.resized && !hand.input && !hand.gesture?.byHand
  if (x > placed.left || (!passed && x < Math.min(placed.content, el.scrollWidth) - el.clientWidth - 1)) return true
  own.current = { left: x, content: el.scrollWidth }
  return false
}

/** Where a view starts that has no time to keep. */
function startOf(show: number | undefined, { from, to }: TimeRange): number {
  return [show ?? NaN, Date.now()].find((t) => t >= from && t < to) ?? from
}

/** A usual size, at the left edge. */
const UNKNOWN = { left: 0, width: 1280, height: 800 }

/**
 * A guess at the size of a view that is not measured yet, and at where it opens,
 * so that its first draw has most of what stays. Its rows are there from that
 * draw on, for the caller's effects and refs and for what suspends inside them.
 */
function guessView(show: number | undefined, range: TimeRange, hourWidth: number): typeof UNKNOWN {
  const width = Math.min(UNKNOWN.width, window.innerWidth)
  const room = width - (width < NARROW ? NARROW_HEAD : HEAD)
  // As the browser will cut it: not before the start, nor past the end.
  const left = Math.max(0, Math.min(xOf(startOf(show, range), range, hourWidth) - room / 8, xOf(range.to, range, hourWidth) - room))
  return { left, width, height: Math.min(UNKNOWN.height, window.innerHeight) }
}

const stepped = (n: number) => Math.floor(Math.max(0, n) / STEP) * STEP

/** Follows the size and the scroll position of the view. */
function useView(root: React.RefObject<HTMLDivElement | null>, guess: () => typeof UNKNOWN) {
  // Until it is measured, what is guessed.
  const [view, setView] = React.useState(() => {
    const g = guess()
    return { ...g, left: stepped(g.left), top: 0, measured: false, hidden: false }
  })
  /** The view has written where it opens. Before, its position says nothing. */
  const started = React.useRef(false)
  /** The exact position. The browser moves it when the content gets smaller. */
  const at = React.useRef({ left: 0, top: 0 })
  const read = React.useCallback(() => {
    const el = root.current
    if (!el) return
    at.current = { left: el.scrollLeft, top: el.scrollTop }
    const left = started.current ? stepped(el.scrollLeft) : undefined
    const next = { top: stepped(el.scrollTop), width: el.clientWidth || UNKNOWN.width, height: el.clientHeight || UNKNOWN.height, measured: true, hidden: !el.clientWidth }
    // Until it has started, the guessed position stays: the left edge would be drawn for nothing.
    setView((v) => (v.left === (left ?? v.left) && v.top === next.top && v.width === next.width && v.height === next.height && v.measured && v.hidden === next.hidden ? v : { ...next, left: left ?? v.left }))
  }, [root])
  React.useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    read()
    // In the same frame, before the browser draws the new position. Some browsers
    // tell about a scroll frames later, so while it lasts every frame looks itself.
    let frame = 0
    let still = 0
    const look = () => {
      const { left, top } = at.current
      flushSync(read)
      still = left === at.current.left && top === at.current.top ? still + 1 : 0
      frame = still < 10 ? requestAnimationFrame(look) : 0
    }
    const onScroll = () => {
      still = 0
      flushSync(read)
      frame ||= requestAnimationFrame(look)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const sized = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(read)
    sized?.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', onScroll)
      sized?.disconnect()
    }
  }, [root, read])
  return { view, at, read, started }
}

/** On its own, so that its clock does not draw the events again. */
function Now({ range, hourWidth, children }: { range: TimeRange; hourWidth: number; children: (left: number) => React.ReactNode }) {
  const now = useNow()
  return now >= range.from && now < range.to ? children(xOf(now, range, hourWidth)) : null
}

interface RowProps {
  row: TimelineRow
  index: number
  count: number
  layout: TimelineRowLayout
  size: RowSize
  top: number
  left: number
  width: number
  head: number
  /** Drawn also while it is not in view, and in the Tab order. */
  pinned?: PlacedEvent
  /** The key of the event whose text is shown. */
  tip?: string
  selected?: string
  shared: Shared
}

const Row = React.memo(function Row({ row, index, count: all, layout, size, top, left, width, head, pinned, tip, selected, shared }: RowProps) {
  const { part, renderRowHead, onHeadFocus, onHeadBlur, onMore } = shared
  const { height, more, open } = size
  const events = inView(layout, left, width).filter((s) => s.lane < size.lanes)
  // At its place in the order, so that React does not move the element with the focus.
  if (pinned && !events.includes(pinned)) {
    const after = events.findIndex((s) => s.index > pinned.index)
    events.splice(after < 0 ? events.length : after, 0, pinned)
  }
  const two = height - 12 - (row.subtitle ? 16 : 0) >= 36
  // On what is in the row and not on the row, or what scrolls below the heads shows through it.
  const line = index < all - 1 && 'border-b border-subtle'
  const own = (
    <span className="block min-w-0 flex-1">
      <span title={row.title} className={cn('block text-[13px] leading-[18px] font-medium text-primary', two ? 'line-clamp-2 break-words' : 'truncate')}>
        {row.title}
      </span>
      {row.subtitle && <span className="block truncate text-[11.5px] leading-4 text-muted">{row.subtitle}</span>}
    </span>
  )
  return part(
    'row',
    'div',
    { role: 'listitem', 'aria-setsize': all, 'aria-posinset': index + 1, 'data-index': index, className: 'absolute inset-x-0 flex', style: { top, height } },
    part(
      'rowHead',
      'div',
      { key: 'head', onFocus: (e: React.FocusEvent<HTMLElement>) => onHeadFocus(e, row.id), onBlur: onHeadBlur, className: cn('sticky left-0 z-[3] flex shrink-0 gap-1 overflow-hidden border-r border-subtle bg-surface', line, head === HEAD ? 'px-3' : 'px-2', height > 66 ? 'items-start pt-1.5' : 'items-center'), style: { width: head } },
      renderRowHead(row, own),
      more > 0 &&
        part(
          'more',
          'button',
          {
            key: 'more',
            type: 'button',
            'aria-expanded': open,
            'aria-label': open ? `Less of ${row.title}` : `+${more} more in ${row.title}`,
            onClick: () => onMore(row.id, open),
            className: 'tabular relative inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-sm bg-surface-hover px-1 text-[11.5px] text-secondary -outline-offset-1 hover:text-primary pointer-coarse:h-11 pointer-coarse:min-w-11',
          },
          open ? 'Less' : `+${more}`,
        ),
    ),
    <div key="track" role="group" aria-label={`${row.title}, ${count(layout.spans.length, 'event')}`} className={cn('relative min-w-0 flex-1', line)}>
      {layout.spans.length === 0 && row.empty !== undefined && part('empty', 'div', { className: 'sticky inline-flex h-full max-w-full items-center px-3 text-[12.5px] text-muted', style: { left: head } }, row.empty)}
      {events.map((s) => (
        <Event key={s.key} row={row.id} placed={s} top={PAD / 2 + s.lane * size.lane + GAP / 2} height={size.lane - GAP} head={head} stop={s === pinned} tip={s.key === tip} selected={s.item.id === selected} shared={shared} />
      ))}
    </div>,
  )
})

interface EventProps {
  row: string
  placed: PlacedEvent
  top: number
  height: number
  head: number
  stop: boolean
  tip: boolean
  selected: boolean
  shared: Shared
}

const Event = React.memo(function Event({ row, placed, top, height, head, stop, tip, selected, shared }: EventProps) {
  const { part, labelOf, timesOf, renderEvent, onClick, onKeyDown, onFocus, onBlur, onDismiss } = shared
  const { item, left, right, cutStart, cutEnd } = placed
  const event = item.event as TimelineEvent
  const width = right - left
  const label = labelOf(item)
  const at = { row, key: placed.key }
  const link = event.to !== undefined
  const box = part(
    'event',
    link ? NavLink : 'button',
    {
      ...(link ? { to: event.to } : { type: 'button' }),
      ref: stop ? shared.stop : undefined,
      tabIndex: stop ? 0 : -1,
      'aria-label': label,
      // Also says for a link that it is the open event, and not the page.
      'aria-current': selected ? 'true' : undefined,
      // Short events have no room for their title. Not beside our own tooltip, or a pointer gets both.
      title: tip ? undefined : label,
      onClick: (e: React.MouseEvent<HTMLElement>) => onClick(e, event),
      onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => onKeyDown(e, at),
      onFocus: (e: React.FocusEvent<HTMLElement>) => onFocus(e, at),
      onBlur,
      // Its edge would be wider than a sliver, and so cover what follows.
      style: { left, top, width, height, ...eventStyle(event), ...(width < 2 * SLIVER && { borderLeftWidth: Math.min(SLIVER, width), borderRightWidth: 0 }) },
      className: cn(eventClass(event, selected), 'absolute flex items-center overflow-clip rounded-sm text-[11.5px] leading-[14px] hover:z-[1] focus-visible:z-[1]', cutStart && 'rounded-l-none', cutEnd && 'rounded-r-none', width > 32 && 'px-1.5', event.className),
    },
    <span key="in" className={cn('block max-w-full min-w-0', width > SHORT && 'sticky')} style={width > SHORT ? { left: head + 8 } : undefined}>
      {renderEvent(event, <Text item={item} width={width} height={height} times={timesOf(item)} />, { width, height })}
    </span>,
  )
  return (
    <>
      {box}
      {/* Beside the event and not around it, so that the element with the focus stays. */}
      {tip && (
        <T.Provider>
          <T.Root open>
            <T.Trigger asChild>
              {/* Wider to the left by the margin of the tooltip. It counts as scrolled away when it
                  is within that margin of an edge, as a thin event at the end of the range always is. */}
              <span aria-hidden="true" className="pointer-events-none absolute" style={{ left: left - TIP_MARGIN, top, width: width + TIP_MARGIN, height }} />
            </T.Trigger>
            {/* Also where the pointer is coarse: only a keyboard opens it. */}
            <TooltipBox side="top" hideWhenDetached collisionPadding={TIP_MARGIN} className="pointer-coarse:flex" onEscapeKeyDown={onDismiss}>
              {label}
            </TooltipBox>
          </T.Root>
        </T.Provider>
      )}
    </>
  )
})

function Text({ item, width, height, times }: { item: Item; width: number; height: number; times: ReturnType<typeof timelineTimes> }) {
  const { start, end, day } = times
  if (height < 40)
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <EventTitle item={item} />{' '}
        {width > (day ? 110 : 200) && !item.event.allDay && <span className="tabular shrink-0 text-secondary">{start}</span>}
      </span>
    )
  return (
    <>
      <span className="flex min-w-0 items-center gap-1">
        <EventTitle item={item} />
      </span>{' '}
      {!item.event.allDay && <span className="tabular block truncate text-secondary">{end ? `${start} – ${end}` : start}</span>}{' '}
      {height > 56 && item.event.location && <span className="block truncate text-secondary">{item.event.location}</span>}
    </>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    TimelineView: ComponentTheme<TimelineViewProps, TimelineViewPart>
  }
}
