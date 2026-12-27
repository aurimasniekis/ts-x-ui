import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { Button, IconButton } from '../components/button.js'
import { Segmented } from '../components/tabs.js'
import { useControlled } from '../hooks/index.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { AgendaView } from './agenda-view.js'
import { daysFrom, longDate, monthTitle, rangeTitle, type CalendarOptions } from './model.js'
import { MonthView } from './month-view.js'
import { usePrefs, type CalendarViewProps } from './parts.js'
import { addDays, addMonths, dayStart, keyAt, startOfMonth, startOfWeek, type DateKey } from './time.js'
import { WeekView, type WeekViewProps } from './week-view.js'

export type CalendarMode = 'day' | 'week' | 'month' | 'agenda'

export interface UseCalendarOptions extends CalendarOptions {
  mode?: CalendarMode
  defaultMode?: CalendarMode
  onModeChange?: (mode: CalendarMode) => void
  /** A day in the part that is shown, such as from the address. */
  date?: DateKey
  defaultDate?: DateKey
  onDateChange?: (date: DateKey) => void
  /** Days in the agenda (default 14). */
  agendaDays?: number
}

/** useCalendar keeps which part of the calendar is shown and moves it. `range` says which events to fetch. */
export function useCalendar(o: UseCalendarOptions = {}) {
  const { timeZone, weekStart } = usePrefs(o)
  const [mode, setMode] = useControlled<CalendarMode>({ value: o.mode, defaultValue: o.defaultMode ?? 'week', onChange: o.onModeChange })
  // A picked day stays. Without one the calendar shows the day of `since` in the zone as it is now: a server's zone can arrive late.
  const [since, setSince] = React.useState(Date.now)
  const [picked, setPicked] = React.useState(o.defaultDate)
  const date = o.date ?? picked ?? keyAt(since, timeZone)
  const shown = React.useRef(date)
  const latest = React.useRef(o)
  React.useLayoutEffect(() => {
    shown.current = date
    latest.current = o
  })
  const show = React.useCallback((to: DateKey) => {
    if (to === shown.current) return
    shown.current = to
    latest.current.onDateChange?.(to)
  }, [])
  const setDate = React.useCallback(
    (next: DateKey | ((prev: DateKey) => DateKey)) => {
      const to = typeof next === 'function' ? next(shown.current) : next
      // Also the day that is shown: the person picked it.
      if (latest.current.date === undefined) setPicked(to)
      show(to)
    },
    [show],
  )
  const agendaDays = o.agendaDays ?? 14
  const days = React.useMemo(() => {
    if (mode === 'month') return daysFrom(startOfWeek(startOfMonth(date), weekStart), 42)
    return mode === 'week' ? daysFrom(startOfWeek(date, weekStart), 7) : daysFrom(date, mode === 'day' ? 1 : agendaDays)
  }, [mode, date, weekStart, agendaDays])
  const [first, last] = [days[0]!, days.at(-1)!]
  const move = (by: 1 | -1) => setDate(mode === 'month' ? addMonths(date, by) : addDays(date, by * days.length))
  return {
    mode,
    setMode,
    date,
    setDate,
    days,
    title: mode === 'month' ? monthTitle(date) : mode === 'day' ? longDate(date) : rangeTitle(first, last),
    /** The instants of the days shown: from the first until before the second. */
    range: React.useMemo(() => ({ from: new Date(dayStart(first, timeZone)), to: new Date(dayStart(addDays(last, 1), timeZone)) }), [first, last, timeZone]),
    next: () => move(1),
    previous: () => move(-1),
    today: () => {
      const now = Date.now()
      setSince(now)
      setPicked(undefined)
      show(keyAt(now, timeZone))
    },
  }
}

export type CalendarState = ReturnType<typeof useCalendar>

const names = { day: 'Day', week: 'Week', month: 'Month', agenda: 'Agenda' }
const EVERY = ['day', 'week', 'month', 'agenda'] as const

export type CalendarToolbarPart = 'root' | 'title' | 'actions'

export interface CalendarToolbarProps extends Customizable<CalendarToolbarPart> {
  calendar: CalendarState
  modes?: readonly CalendarMode[]
  /** At the end, such as a button for a new event. */
  actions?: React.ReactNode
  className?: string
}

export function CalendarToolbar(given: CalendarToolbarProps) {
  const [custom, { calendar: c, modes = EVERY, actions }] = splitParts(useComponentProps('CalendarToolbar', given))
  const part = useParts<CalendarToolbarPart, object>('CalendarToolbar', custom)
  return part(
    'root',
    'div',
    { className: 'flex flex-wrap items-center gap-2' },
    <Button key="today" size="sm" onClick={c.today}>
      Today
    </Button>,
    <span key="move" className="flex">
      <IconButton label="Earlier" icon={<ChevronLeft />} size="icon-sm" onClick={c.previous} />
      <IconButton label="Later" icon={<ChevronRight />} size="icon-sm" onClick={c.next} />
    </span>,
    part('title', 'span', { key: 'title', 'aria-live': 'polite', className: 'tabular text-item text-primary' }, c.title),
    part(
      'actions',
      'div',
      { key: 'actions', className: 'ml-auto flex flex-wrap items-center gap-2' },
      modes.length > 1 ? <Segmented key="modes" size="sm" label="View" value={c.mode} onValueChange={c.setMode} options={modes.map((m) => ({ value: m, label: names[m] }))} /> : null,
      actions,
    ),
  )
}

export interface CalendarProps extends CalendarViewProps, Pick<WeekViewProps, 'onSelectSlot' | 'slotMinutes' | 'maxHeight'> {
  /** From useCalendar, with the same options, so that the application knows which events to fetch. */
  calendar: CalendarState
  modes?: readonly CalendarMode[]
  actions?: React.ReactNode
}

/** Calendar is the toolbar with the view it chose. Put the parts together yourself for another arrangement. */
export function Calendar(given: CalendarProps) {
  const { calendar: c, modes, actions, onSelectSlot, slotMinutes, maxHeight, ...view } = useComponentProps('Calendar', given)
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <CalendarToolbar calendar={c} modes={modes} actions={actions} />
      {c.mode === 'month' ? (
        <MonthView
          {...view}
          month={c.date}
          onSelectDay={(day) => {
            c.setDate(day)
            c.setMode('day')
          }}
        />
      ) : c.mode === 'agenda' ? (
        <AgendaView {...view} days={c.days} />
      ) : (
        <WeekView {...view} days={c.days} onSelectSlot={onSelectSlot} slotMinutes={slotMinutes} maxHeight={maxHeight} />
      )}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Calendar: ComponentTheme<CalendarProps>
    CalendarToolbar: ComponentTheme<CalendarToolbarProps, CalendarToolbarPart>
  }
}
