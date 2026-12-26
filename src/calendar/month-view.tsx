import * as React from 'react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { layoutBars } from './layout.js'
import { clock, daysFrom, eventLabel, isWorkingDay, itemsOf, longDate, monthTitle, weekdayShort } from './model.js'
import { usePrefs, eventClass, eventStyle, EventTitle, useNow, type CalendarViewProps } from './parts.js'
import { addDays, daysBetween, keyAt, parseKey, startOfMonth, startOfWeek, type DateKey } from './time.js'

/** Where the first line of events starts in a day, and the distance between lines: targets need 24 pixels. */
const TOP = 30
const LINE = 24

export type MonthViewPart = 'root' | 'day' | 'event' | 'more'

export interface MonthViewProps extends CalendarViewProps, Customizable<MonthViewPart> {
  /** Any day of the month. */
  month: DateKey
  /** A click on a day's number, or on "3 more". */
  onSelectDay?: (day: DateKey) => void
  /** Lines of events per day (default 3); the rest is counted. */
  maxPerDay?: number
  className?: string
}

/** MonthView shows six weeks. In a narrow place events become dots, and a day opens with onSelectDay. */
export function MonthView(given: MonthViewProps) {
  const [custom, p] = splitParts(useComponentProps('MonthView', given))
  const part = useParts<MonthViewPart, object>('MonthView', custom)
  const { month, events, onSelectDay, onSelectEvent, maxPerDay = 3, selected, busy, renderEvent = (_, own) => own } = p
  const prefs = usePrefs(p)
  const tz = prefs.timeZone
  const today = keyAt(useNow(), tz)
  const first = startOfWeek(startOfMonth(month), prefs.weekStart)
  const m = parseKey(month).m

  const weeks = React.useMemo(() => {
    const items = itemsOf(events, tz)
      .map((item) => {
        const from = item.bar?.from ?? keyAt(item.startAt, tz)
        // An evening that ends after midnight belongs to its first day.
        return { item, from, to: item.bar?.to ?? addDays(from, 1) }
      })
      .sort((a, b) => Number(!!b.item.bar) - Number(!!a.item.bar) || a.item.startAt - b.item.startAt)
    return [0, 1, 2, 3, 4, 5].map((w) => {
      const start = addDays(first, w * 7)
      const end = addDays(start, 7)
      const here = items.filter((i) => i.to > start && i.from < end)
      // layoutBars breaks ties by id; the order in the list keeps earlier events on top.
      const placed = here.map((i, n) => ({ id: String(n).padStart(6, '0'), start: Math.max(0, daysBetween(start, i.from)), end: Math.min(7, daysBetween(start, i.to)) }))
      const { rows } = layoutBars(placed)
      const all = here.map(({ item }, n) => ({ item, ...placed[n]!, row: rows.get(placed[n]!.id)! }))
      const days = daysFrom(start, 7).map((day, d) => {
        const on = all.filter((b) => b.start <= d && d < b.end)
        return { day, on, over: on.some((b) => b.row >= maxPerDay) }
      })
      // The last line is needed for the count where there is more.
      const shown = all.filter((b) => b.row < maxPerDay - 1 || (b.row < maxPerDay && !days.slice(b.start, b.end).some((d) => d.over)))
      return { start, days: days.map((d) => ({ ...d, hidden: d.on.filter((b) => !shown.includes(b)).length })), shown }
    })
  }, [events, tz, first, maxPerDay])

  return part(
    'root',
    'div',
    { role: 'group', 'aria-label': monthTitle(month), className: cn('@container overflow-hidden rounded-lg border border-subtle bg-surface transition-opacity', busy && 'opacity-60') },
    <div key="names" aria-hidden="true" className="grid grid-cols-7 border-b border-subtle">
      {daysFrom(first, 7).map((d) => (
        <span key={d} className="px-2 py-1.5 text-micro text-muted">
          {weekdayShort(d)}
        </span>
      ))}
    </div>,
    ...weeks.map(({ start, days, shown }) => (
      <div key={start} className="relative grid grid-cols-7 border-b border-subtle last:border-b-0">
        {days.map(({ day, on, hidden }, d) => {
          const inside = parseKey(day).m === m
          const number = <span className={cn('tabular inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12.5px]', day === today ? 'bg-accent-solid font-semibold text-on-accent' : inside ? 'text-primary' : 'text-muted')}>{parseKey(day).d}</span>
          const label = `${longDate(day)}${on.length ? `, ${on.length} ${on.length === 1 ? 'event' : 'events'}` : ''}`
          return part(
            'day',
            'div',
            { key: day, className: cn('min-w-0 border-l border-subtle p-1 first:border-l-0', (!inside || !isWorkingDay(day, prefs)) && 'bg-canvas/40'), style: { gridColumn: d + 1, gridRow: 1 } },
            onSelectDay ? (
              <button key="n" type="button" aria-label={label} aria-current={day === today ? 'date' : undefined} onClick={() => onSelectDay(day)} className="rounded-full hover:bg-surface-hover @max-xl:flex @max-xl:min-h-11 @max-xl:w-full @max-xl:flex-col @max-xl:items-center @max-xl:rounded-md">
                {number}
                <Dots colors={on.map((b) => b.item.event.color)} />
              </button>
            ) : (
              <span key="n" aria-current={day === today ? 'date' : undefined}>
                <span className="sr-only">{label}</span>
                <span aria-hidden="true">
                  {number}
                  <Dots colors={on.map((b) => b.item.event.color)} />
                </span>
              </span>
            ),
            <div key="space" aria-hidden="true" className="@max-xl:hidden" style={{ height: maxPerDay * LINE + 2 }} />,
            hidden > 0
              ? part(
                  'more',
                  onSelectDay ? 'button' : 'span',
                  { key: 'more', ...(onSelectDay && { type: 'button', onClick: () => onSelectDay(day), 'aria-label': `${hidden} more on ${longDate(day)}` }), className: 'absolute z-[1] rounded-xs px-1.5 text-[11.5px] leading-[22px] font-medium text-secondary hover:bg-surface-hover hover:text-primary @max-xl:hidden', style: { top: TOP + (maxPerDay - 1) * LINE, left: `calc(${(d / 7) * 100}% + 4px)` } },
                  `${hidden} more`,
                )
              : null,
          )
        })}
        {shown.map(({ item, start: s, end: e, row }) =>
          part(
            'event',
            'button',
            {
              key: `${item.id}`,
              type: 'button',
              'aria-label': eventLabel(item, prefs, true),
              onClick: () => onSelectEvent?.(item.event),
              style: { top: TOP + row * LINE, left: `calc(${(s / 7) * 100}% + 4px)`, width: `calc(${((e - s) / 7) * 100}% - 8px)`, ...eventStyle(item.event) },
              className: cn(eventClass(item.event, item.id === selected), 'absolute z-[1] flex h-[22px] min-w-0 items-center gap-1 overflow-hidden rounded-xs px-1.5 text-[11.5px] @max-xl:hidden'),
            },
            renderEvent(
              item.event,
              <>
                {!item.bar && <span className="tabular shrink-0 text-secondary">{clock(item.startAt, prefs)}</span>}{' '}
                <EventTitle item={item} />
              </>,
            ),
          ),
        )}
      </div>
    )),
  )
}

const Dots = ({ colors }: { colors: (string | undefined)[] }) => (
  <span aria-hidden="true" className="flex h-2 justify-center gap-0.5 @xl:hidden">
    {colors.slice(0, 3).map((c, i) => (
      <span key={i} className="size-1.5 rounded-full bg-accent" style={c ? { backgroundColor: c } : undefined} />
    ))}
  </span>
)

declare module '../theme/registry.js' {
  interface ComponentThemes {
    MonthView: ComponentTheme<MonthViewProps, MonthViewPart>
  }
}
