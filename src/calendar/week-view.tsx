import * as React from 'react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { layoutBars, layoutDay, type Placed } from './layout.js'
import { clock, clockRange, covers, DAY_MINUTES, eventLabel, hourLabel, isWorkingDay, itemsOf, longDate, weekdayShort, zoneLabel, type Item, type Prefs } from './model.js'
import { usePrefs, eventClass, eventStyle, EventTitle, useNow, type CalendarSlot, type CalendarViewProps } from './parts.js'
import { addDays, daysBetween, dayStart, instantOf, keyAt, MINUTE, minuteOfDay, parseKey, type DateKey } from './time.js'

/** Height of an hour, and the least an event is drawn at, in pixels: 24 is the smallest target that is easy to hit. */
const HOUR = 52
const MIN_BLOCK = 24
const px = (minutes: number) => (minutes / 60) * HOUR

export type WeekViewPart = 'root' | 'dayHeader' | 'event'

export interface WeekViewProps extends CalendarViewProps, Customizable<WeekViewPart> {
  /** The days shown, such as seven of a week, or one. */
  days: readonly DateKey[]
  /** A click on free time. Also offer a button, for those without a mouse. */
  onSelectSlot?: (slot: CalendarSlot) => void
  /** Minutes a clicked time is rounded down to, and its length (default 30). */
  slotMinutes?: number
  maxHeight?: string
  className?: string
}

/** WeekView is a grid of hours: all-day events in a lane on top, others side by side where they overlap. */
export function WeekView(given: WeekViewProps) {
  const [custom, p] = splitParts(useComponentProps('WeekView', given))
  const part = useParts<WeekViewPart, object>('WeekView', custom)
  const { days, events, onSelectEvent, onSelectSlot, slotMinutes = 30, selected, busy, renderEvent = (_, own) => own, maxHeight = '44rem' } = p
  const prefs = usePrefs(p)
  const tz = prefs.timeZone
  const now = useNow()
  const today = keyAt(now, tz)
  const scroller = React.useRef<HTMLDivElement>(null)
  const first = days[0]!
  const after = addDays(days.at(-1)!, 1)
  const items = React.useMemo(() => itemsOf(events, tz), [events, tz])

  React.useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, px(prefs.dayStart - 45))
  }, [prefs.dayStart])

  const bars = React.useMemo(() => {
    const all = items.filter((i) => i.bar && i.bar.to > first && i.bar.from < after)
    const placed = all.map((i) => ({ id: i.id, start: Math.max(0, daysBetween(first, i.bar!.from)), end: Math.min(days.length, daysBetween(first, i.bar!.to)) }))
    const { rows } = layoutBars(placed)
    return all.map((item, n) => ({ item, ...placed[n]!, row: rows.get(item.id)! }))
  }, [items, first, after, days.length])

  const columns = React.useMemo(
    () =>
      days.map((day) => {
        const [from, to] = [dayStart(day, tz), dayStart(addDays(day, 1), tz)]
        const timed = new Map(items.filter((i) => !i.bar && covers(i, day, from, to)).map((i) => [i.id, i]))
        const spans = [...timed.values()].map((i) => {
          const start = i.startAt <= from ? 0 : minuteOfDay(i.startAt, tz)
          return { id: i.id, start, end: i.endAt >= to ? DAY_MINUTES : Math.max(minuteOfDay(i.endAt, tz), start) }
        })
        return { day, blocks: layoutDay(spans, (MIN_BLOCK / HOUR) * 60).map((b) => ({ ...b, item: timed.get(b.id)! })) }
      }),
    [days, items, tz],
  )

  const grid = { gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }
  const event = (item: Item, own: React.ReactNode, props: { className: string; style: React.CSSProperties }) =>
    part('event', 'button', { key: item.id, type: 'button', onClick: () => onSelectEvent?.(item.event), 'aria-label': eventLabel(item, prefs), style: { ...props.style, ...eventStyle(item.event) }, className: cn(eventClass(item.event, item.id === selected), props.className) }, renderEvent(item.event, own))

  return part(
    'root',
    'div',
    { className: 'flex min-h-0 flex-col overflow-x-auto rounded-lg border border-subtle bg-surface', style: { maxHeight } },
    <div key="in" className={cn('flex min-h-0 flex-1 flex-col transition-opacity', busy && 'opacity-60')} style={{ minWidth: `${3.5 + days.length * 5}rem` }}>
      {/* Every row keeps the gutter of the hours' scrollbar, so that the columns line up. */}
      <div className="grid shrink-0 [scrollbar-gutter:stable] overflow-hidden border-b border-subtle" style={grid}>
        <div className="flex items-end justify-end px-1.5 pb-1.5 text-[10px] text-muted" title={tz}>
          {zoneLabel(now, tz)}
        </div>
        {days.map((d) =>
          part(
            'dayHeader',
            'div',
            { key: d, className: cn('flex items-baseline gap-1.5 border-l border-subtle px-2 pt-2 pb-1.5', !isWorkingDay(d, prefs) && 'bg-canvas/40') },
            <span key="w" className={cn('text-micro', d === today ? 'text-accent-fg' : 'text-muted')}>
              {weekdayShort(d)}
            </span>,
            <span key="d" aria-current={d === today ? 'date' : undefined} className={cn('tabular inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[15px] font-semibold', d === today ? 'bg-accent-solid text-on-accent' : 'text-primary')}>
              {parseKey(d).d}
            </span>,
          ),
        )}
      </div>

      <div className="grid max-h-32 shrink-0 [scrollbar-gutter:stable] overflow-x-hidden overflow-y-auto border-b border-subtle" style={grid}>
        <div className="px-1.5 py-1 text-right text-[10px] leading-5 text-muted">All day</div>
        <div className="relative grid auto-rows-[22px] gap-y-0.5 py-1" style={{ gridColumn: `2 / span ${days.length}`, gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, minHeight: 30 }}>
          {days.map((d, i) => (
            <div key={d} aria-hidden="true" className={cn('absolute inset-y-0 border-l border-subtle', !isWorkingDay(d, prefs) && 'bg-canvas/40')} style={{ left: `${(i / days.length) * 100}%`, width: `${100 / days.length}%` }} />
          ))}
          {bars.map(({ item, start, end, row }) => event(item, <EventTitle item={item} />, { className: 'relative z-[1] mx-1 flex min-w-0 items-center gap-1 rounded-xs px-1.5 text-[11.5px] leading-[22px]', style: { gridColumn: `${start + 1} / ${end + 1}`, gridRow: row + 1 } }))}
        </div>
      </div>

      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a region that scrolls has to be reachable by keyboard */}
      <div ref={scroller} role="region" aria-label="Hours" tabIndex={0} className="relative min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain -outline-offset-2">
        <div className="grid" style={{ ...grid, height: px(DAY_MINUTES) }}>
          <div className="relative" aria-hidden="true">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} className="tabular absolute right-1.5 -translate-y-1/2 text-[10.5px] text-muted" style={{ top: px(h * 60) }}>
                {hourLabel(h, prefs)}
              </span>
            ))}
          </div>
          {columns.map(({ day, blocks }) => (
            <div key={day} role="group" aria-label={longDate(day)} className="relative border-l border-subtle bg-[linear-gradient(to_bottom,var(--border-subtle)_1px,transparent_1px)]" style={{ backgroundSize: `100% ${HOUR}px` }}>
              <Shade day={day} prefs={prefs} />
              {onSelectSlot && (
                <button
                  type="button"
                  aria-hidden="true"
                  tabIndex={-1}
                  className="absolute inset-0 size-full cursor-default"
                  onClick={(e) => {
                    const minute = Math.floor((((e.clientY - e.currentTarget.getBoundingClientRect().top) / HOUR) * 60) / slotMinutes) * slotMinutes
                    const start = instantOf(day, minute, tz)
                    // From the start and not from the clock, which skips or repeats an hour on some days.
                    onSelectSlot({ day, start: new Date(start), end: new Date(start + slotMinutes * MINUTE) })
                  }}
                />
              )}
              {blocks.map((b) => {
                const height = Math.max(px(b.end - b.start), MIN_BLOCK) - 2
                return event(b.item, <BlockText block={b} height={height} prefs={prefs} />, {
                  className: cn('absolute z-[1] overflow-hidden rounded-sm px-1.5 text-[11.5px] leading-[14px] hover:z-10 focus-visible:z-20', height < 34 ? 'py-[3px]' : 'flex flex-col justify-start py-1'),
                  style: { top: px(b.start) + 1, height, left: `calc(${(b.column / b.columns) * 100}% + 2px)`, width: `calc(${(b.span / b.columns) * 100}% - 4px)` },
                })
              })}
              {day === today && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[15] flex items-center" style={{ top: px(minuteOfDay(now, tz)) - 4 }}>
                  <span className="-ml-1 size-2 rounded-full bg-danger forced-colors:border-4 forced-colors:border-[Highlight]" />
                  <span className="h-0.5 flex-1 bg-danger forced-colors:border-t-2 forced-colors:border-[Highlight]" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>,
  )
}

/** Outside working hours. */
function Shade({ day, prefs }: { day: DateKey; prefs: Prefs }) {
  if (!isWorkingDay(day, prefs)) return <div aria-hidden="true" className="absolute inset-0 bg-canvas/40" />
  return (
    <>
      <div aria-hidden="true" className="absolute inset-x-0 top-0 bg-canvas/40" style={{ height: px(prefs.dayStart) }} />
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 bg-canvas/40" style={{ top: px(prefs.dayEnd) }} />
    </>
  )
}

function BlockText({ block: { item }, height, prefs }: { block: Placed & { item: Item }; height: number; prefs: Prefs }) {
  if (height < 34)
    return (
      <span className="flex min-w-0 items-center gap-1">
        <EventTitle item={item} />{' '}
        <span className="tabular shrink-0 text-secondary">{clock(item.startAt, prefs)}</span>
      </span>
    )
  return (
    <>
      <span className="flex min-w-0 items-center gap-1">
        <EventTitle item={item} />
      </span>{' '}
      <span className="tabular block truncate text-secondary">{clockRange(item, prefs)}</span>{' '}
      {height > 60 && item.event.location && <span className="block truncate text-secondary">{item.event.location}</span>}
    </>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    WeekView: ComponentTheme<WeekViewProps, WeekViewPart>
  }
}
