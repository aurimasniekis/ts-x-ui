import * as React from 'react'
import { Button } from '@aurimasniekis/ts-x-ui'
import { CalendarToolbar, TimelineView, useCalendar, type TimelineEvent, type TimelineRow } from '@aurimasniekis/ts-x-ui/calendar'
import { toast } from '@aurimasniekis/ts-x-ui/notifications'
import { zone } from '../demo-events'
import { bookings, rooms, runs } from '../demo-timeline'
import { bool, story, variants } from '../story'

function Rooms({ fixed, busy }: { fixed?: boolean; busy?: boolean }) {
  const calendar = useCalendar({ timeZone: zone, defaultMode: 'day' })
  const [events] = React.useState(bookings)
  const [time, setTime] = React.useState<Date>()
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <CalendarToolbar
        calendar={calendar}
        modes={['day', 'week']}
        actions={
          <Button size="sm" onClick={() => setTime(new Date())}>
            Now
          </Button>
        }
      />
      <TimelineView
        label="Rooms"
        timeZone={zone}
        rows={rooms}
        events={events}
        range={calendar.range}
        hourWidth={calendar.mode === 'week' ? 40 : 120}
        showTime={time}
        rowHeight={fixed ? 48 : undefined}
        busy={busy}
        onSelectEvent={(e) => toast(e.title)}
      />
    </div>
  )
}

function Machines({ rows }: { rows: number }) {
  const all = React.useMemo(() => runs(rows), [rows])
  return <TimelineView label="Machines" timeZone={zone} rows={all.rows} events={all.events} range={all.range} rowHeight={40} maxHeight="36rem" />
}

const crews: TimelineRow[] = [
  { id: 'ferry', title: 'Night ferry', subtitle: 'Crew of 6' },
  { id: 'lock', title: 'Lock keepers', subtitle: '2 posts' },
  { id: 'tug', title: 'Tug', empty: 'Laid up for the winter' },
]

/** `to` is an address of your application. It makes the event a link. */
const shift = (row: string, id: string, title: string, start: string, end: string): TimelineEvent => ({ id, row, title, start, end, to: `/components/timeline-week?shift=${id}` })

/** Summer time ends on 25 October 2026 at 04:00, so the hour from 03:00 comes twice. */
const shifts = [
  shift('ferry', 'out', 'Crossing', '2026-10-25T01:00+03:00', '2026-10-25T03:30+03:00'),
  shift('ferry', 'back', 'Return', '2026-10-25T03:30+02:00', '2026-10-25T05:30+02:00'),
  shift('lock', 'night', 'Night watch', '2026-10-25T00:00+03:00', '2026-10-25T06:00+02:00'),
  shift('ferry', 'monday', 'Crossing', '2026-10-26T07:00+02:00', '2026-10-26T10:00+02:00'),
  shift('lock', 'tuesday', 'Gate service', '2026-10-27T09:00+02:00', '2026-10-27T12:00+02:00'),
]

export default [
  story({
    id: 'timeline',
    group: 'Calendar',
    title: 'Timeline',
    from: 'calendar',
    description: 'Rows of anything with time from left to right. Events are links: a click opens them here, a middle click in a new tab.',
    controls: { fixed: bool(), busy: bool() },
    render: ({ fixed, busy }) => <Rooms fixed={fixed} busy={busy} />,
  }),
  story({
    id: 'timeline-week',
    group: 'Calendar',
    title: 'Timeline of a week',
    from: 'calendar',
    description: 'The week in which summer time ends: the repeated hour is there twice. Shifts are links, and a row without any says why.',
    render: function Shifts() {
      const calendar = useCalendar({ timeZone: 'Europe/Vilnius', weekStart: 'sunday', defaultMode: 'week', defaultDate: '2026-10-25' })
      return (
        <div className="flex min-w-0 flex-col gap-3">
          <CalendarToolbar calendar={calendar} modes={['day', 'week']} />
          <TimelineView label="Shifts" timeZone="Europe/Vilnius" rows={crews} events={shifts} range={calendar.range} hourWidth={96} />
        </div>
      )
    },
  }),
  story({
    id: 'timeline-many',
    group: 'Calendar',
    title: 'Timeline with many rows',
    from: 'calendar',
    description: 'Every row has 40 events. Only what is in view is in the page, and the keyboard reaches all of it.',
    controls: { rows: variants(['120', '500']) },
    render: ({ rows }) => <Machines rows={Number(rows)} />,
  }),
]
