import { ChevronLeft, ChevronRight } from 'lucide-react'
import * as React from 'react'
import { IconButton } from '../components/button.js'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { daysFrom, longDate, monthTitle, weekdayShort, type CalendarOptions } from './model.js'
import { usePrefs, useNow } from './parts.js'
import { addDays, addMonths, keyAt, parseKey, startOfMonth, startOfWeek, type DateKey } from './time.js'

export type MiniMonthPart = 'root' | 'title' | 'day'

export interface MiniMonthProps extends Customizable<MiniMonthPart>, Pick<CalendarOptions, 'timeZone' | 'weekStart'> {
  /** The day picked; its month is shown until the arrows move it. */
  value: DateKey
  onValueChange: (day: DateKey) => void
  /** First and last day of the main view, marked in the month. */
  range?: readonly [DateKey, DateKey]
  /** Days with something on them get a dot. */
  marked?: ReadonlySet<DateKey>
  className?: string
}

/** MiniMonth is a small month to jump to a day. Arrow keys move between days; one day at a time is in the tab order. */
export function MiniMonth(given: MiniMonthProps) {
  const [custom, p] = splitParts(useComponentProps('MiniMonth', given))
  const part = useParts<MiniMonthPart, object>('MiniMonth', custom)
  const { value, onValueChange, range, marked } = p
  const { timeZone, weekStart } = usePrefs(p)
  const today = keyAt(useNow(), timeZone)
  const [month, setMonth] = React.useState(() => startOfMonth(value))
  const [focus, setFocus] = React.useState(value)
  const [seen, setSeen] = React.useState(value)
  const grid = React.useRef<HTMLDivElement>(null)
  const moved = React.useRef(false)

  // Follow the main view when it moves to another month.
  if (seen !== value) {
    setSeen(value)
    setMonth(startOfMonth(value))
    setFocus(value)
  }

  React.useEffect(() => {
    if (!moved.current) return
    moved.current = false
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus()
  }, [focus])

  const cells = daysFrom(startOfWeek(month, weekStart), 42)
  const { m } = parseKey(month)
  const go = (day: DateKey) => {
    moved.current = true
    setFocus(day)
    setMonth(startOfMonth(day))
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!step && e.key !== 'PageUp' && e.key !== 'PageDown') return
    e.preventDefault()
    go(step ? addDays(focus, step) : addMonths(focus, e.key === 'PageUp' ? -1 : 1))
  }

  return part(
    'root',
    'div',
    { className: 'w-full max-w-72 select-none' },
    <div key="head" className="mb-1 flex items-center justify-between pl-1.5">
      {part('title', 'span', { className: 'text-[13px] font-semibold text-primary', 'aria-live': 'polite' }, monthTitle(month))}
      <span className="flex">
        <IconButton label="Previous month" icon={<ChevronLeft />} size="icon-sm" onClick={() => setMonth(addMonths(month, -1))} />
        <IconButton label="Next month" icon={<ChevronRight />} size="icon-sm" onClick={() => setMonth(addMonths(month, 1))} />
      </span>
    </div>,
    <div key="names" className="grid grid-cols-7 text-center" aria-hidden="true">
      {cells.slice(0, 7).map((d) => (
        <span key={d} className="py-1 text-[10px] font-medium text-muted">
          {weekdayShort(d).slice(0, 2)}
        </span>
      ))}
    </div>,
    <div key="days" ref={grid} role="group" aria-label={`Days of ${monthTitle(month)}`} className="grid grid-cols-7 gap-y-0.5">
      {cells.map((d) => {
        const tabbable = cells.includes(focus) ? d === focus : d === month
        return part(
          'day',
          'button',
          {
            key: d,
            type: 'button',
            'data-day': d,
            tabIndex: tabbable ? 0 : -1,
            'aria-label': longDate(d) + (marked?.has(d) ? ', has events' : ''),
            'aria-current': d === today ? 'date' : undefined,
            'aria-pressed': d === value,
            onClick: () => onValueChange(d),
            onFocus: () => setFocus(d),
            onKeyDown,
            className: cn(
              'relative mx-auto flex size-7 items-center justify-center rounded-md text-[12px] tabular transition-colors hover:bg-surface-hover pointer-coarse:size-11',
              parseKey(d).m === m ? 'text-secondary' : 'text-muted',
              range && d >= range[0] && d <= range[1] && 'bg-surface-hover text-primary',
              d === today && 'font-semibold text-accent-fg',
              d === value && 'bg-accent-solid text-on-accent hover:bg-accent-solid-hover',
            ),
          },
          parseKey(d).d,
          marked?.has(d) ? <span key="dot" aria-hidden="true" className="absolute bottom-0.5 size-1 rounded-full bg-current" /> : null,
        )
      })}
    </div>,
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    MiniMonth: ComponentTheme<MiniMonthProps, MiniMonthPart>
  }
}
