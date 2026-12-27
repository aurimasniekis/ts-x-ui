import * as React from 'react'
import { Button } from '@aurimasniekis/ts-x-ui'
import { CalendarToolbar, TimelineView, useCalendar } from '@aurimasniekis/ts-x-ui/calendar'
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
    id: 'timeline-many',
    group: 'Calendar',
    title: 'Timeline with many rows',
    from: 'calendar',
    description: 'Every row has 40 events. Only what is in view is in the page, and the keyboard reaches all of it.',
    controls: { rows: variants(['120', '500']) },
    render: ({ rows }) => <Machines rows={Number(rows)} />,
  }),
]
