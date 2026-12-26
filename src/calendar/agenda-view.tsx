import * as React from 'react'
import { CalendarX2 } from 'lucide-react'
import { Badge } from '../components/badge.js'
import { EmptyState } from '../components/feedback.js'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { byStart, clock, clockRange, covers, itemsOf, shortDate, type Item, type Prefs } from './model.js'
import { usePrefs, useNow, type CalendarViewProps } from './parts.js'
import { addDays, dayStart, keyAt, type DateKey } from './time.js'

export type AgendaViewPart = 'root' | 'dayHeader' | 'event'

export interface AgendaViewProps extends CalendarViewProps, Customizable<AgendaViewPart> {
  days: readonly DateKey[]
  /** Shown when nothing happens on these days. */
  empty?: React.ReactNode
  className?: string
}

const status = { tentative: <Badge>Tentative</Badge>, proposed: <Badge tone="accent">Proposed</Badge>, cancelled: <Badge tone="danger">Cancelled</Badge>, confirmed: null }

function timeOn(i: Item, from: number, to: number, p: Prefs): string {
  if (i.bar || (i.startAt < from && i.endAt > to)) return 'All day'
  if (i.startAt < from) return `Until ${clock(i.endAt, p)}`
  return i.endAt > to ? `From ${clock(i.startAt, p)}` : clockRange(i, p)
}

/** AgendaView lists days with what happens on them; days without events are left out. The best view for phones. */
export function AgendaView(given: AgendaViewProps) {
  const [custom, p] = splitParts(useComponentProps('AgendaView', given))
  const part = useParts<AgendaViewPart, object>('AgendaView', custom)
  const { days, events, onSelectEvent, selected, busy, empty, renderEvent = (_, own) => own } = p
  const prefs = usePrefs(p)
  const tz = prefs.timeZone
  const now = useNow()
  const today = keyAt(now, tz)
  const groups = React.useMemo(() => {
    const items = itemsOf(events, tz)
    return days
      .map((day) => {
        const [from, to] = [dayStart(day, tz), dayStart(addDays(day, 1), tz)]
        return { day, from, to, items: items.filter((i) => covers(i, day, from, to)).sort(byStart) }
      })
      .filter((g) => g.items.length > 0)
  }, [days, events, tz])

  return part(
    'root',
    'div',
    { className: cn('overflow-clip rounded-lg border border-subtle bg-surface transition-opacity', busy && 'opacity-60') },
    ...(groups.length === 0 ? [<React.Fragment key="empty">{empty ?? <EmptyState icon={CalendarX2} title="Nothing planned" description="There are no events on these days." />}</React.Fragment>] : []),
    ...groups.map((g) => (
      <section key={g.day} aria-label={shortDate(g.day)} className="border-b border-subtle last:border-b-0">
        {part(
          'dayHeader',
          'h2',
          { className: 'sticky top-(--shell-top,0px) z-[1] flex items-center gap-2 border-b border-subtle bg-surface px-4 py-2 text-section text-primary' },
          shortDate(g.day),
          g.day === today && <Badge key="today" tone="accent">Today</Badge>,
          g.day === addDays(today, 1) && (
            <span key="tomorrow" className="text-meta font-normal text-muted">
              Tomorrow
            </span>
          ),
        )}
        <ul>
          {g.items.map((i) => (
            <li key={i.id}>
              {part(
                'event',
                'button',
                { type: 'button', onClick: () => onSelectEvent?.(i.event), className: cn('flex w-full items-stretch gap-3 px-4 py-2 text-left -outline-offset-2 transition-colors hover:bg-surface-hover pointer-coarse:min-h-11', i.id === selected && 'bg-accent-soft') },
                renderEvent(
                  i.event,
                  <>
                    <span className="tabular w-28 shrink-0 pt-px text-[12.5px] text-secondary">{timeOn(i, g.from, g.to, prefs)}</span>
                    <span aria-hidden="true" className="w-[3px] shrink-0 rounded-full bg-accent" style={i.event.color ? { backgroundColor: i.event.color } : undefined} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13.5px] font-medium">
                        <span className={cn('min-w-0 break-words', i.event.status === 'cancelled' ? 'text-muted line-through' : i.endAt <= now ? 'text-muted' : 'text-primary')}>{i.event.title}</span>
                        {i.event.marks && <span className="inline-flex items-center gap-1 [&_svg]:size-3">{i.event.marks}</span>}
                        {status[i.event.status ?? 'confirmed']}
                      </span>
                      <span className="mt-0.5 block truncate text-meta font-normal text-muted">{[i.event.location, i.event.calendar].filter(Boolean).join(' · ')}</span>
                    </span>
                  </>,
                ),
              )}
            </li>
          ))}
        </ul>
      </section>
    )),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    AgendaView: ComponentTheme<AgendaViewProps, AgendaViewPart>
  }
}
