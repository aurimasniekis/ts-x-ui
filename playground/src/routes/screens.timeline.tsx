import * as React from 'react'
import { Button } from '@aurimasniekis/ts-x-ui'
import { TimelineView, type TimelineEvent, type TimelineRow } from '@aurimasniekis/ts-x-ui/calendar'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/screens/timeline')({ component: Following })

const DAY = 86_400_000
const HOUR = 3_600_000

const rows: TimelineRow[] = Array.from({ length: 24 }, (_, i) => ({ id: `${i}`, title: `Line ${i + 1}` }))

/** Events every three hours of the days around, and two rows that end in a very short one. */
function departures(today: number): TimelineEvent[] {
  return [-1, 0, 1].flatMap((day) =>
    rows.flatMap(({ id }) => {
      const from = today + day * DAY
      const event = (name: string, start: number, end: number): TimelineEvent => ({ id: `${id}-${day}-${name}`, row: id, title: name, start: from + start, end: from + end })
      const some = [2, 5, 8, 11, 14, 17].map((h) => event(`Run ${h}`, h * HOUR, (h + 2) * HOUR))
      // At 120 px an hour 3 minutes are 6 px and 4 minutes 8 px: what is left for the last one.
      const tail = id === '0' ? 3 : id === '1' ? 4 : 0
      return tail ? [...some, event('Late', 22 * HOUR, DAY - tail * 60_000), event('Last', DAY - tail * 60_000, DAY - (tail - 1) * 60_000)] : [...some, event('Night', 20 * HOUR, DAY)]
    }),
  )
}

/** A view that follows the clock, for the browser tests. */
function Following() {
  const [today] = React.useState(() => Math.floor(Date.now() / DAY) * DAY)
  const [events] = React.useState(() => departures(today))
  const [{ day, at, follow }, set] = React.useState<{ day: number; at?: number; follow: boolean }>({ day: 0, follow: true })
  const [changes, setChanges] = React.useState(0)
  const [zoom, setZoom] = React.useState(false)
  // A field in the head of the first row that asks for the focus as it mounts.
  const [field] = React.useState(() => new URLSearchParams(window.location.search).has('field'))
  const range = React.useMemo(() => ({ from: new Date(today + day * DAY), to: new Date(today + (day + 1) * DAY) }), [today, day])
  return (
    <main className="flex min-w-0 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => set({ day: 0, follow: true })}>
          Now
        </Button>
        <Button size="sm" onClick={() => set({ day: 1, at: today + DAY + 8 * HOUR, follow: true })}>
          Tomorrow at 8
        </Button>
        <Button size="sm" onClick={() => set((s) => ({ ...s, day: 1, at: today + DAY + 14 * HOUR }))}>
          Only the range and time
        </Button>
        <Button size="sm" onClick={() => setZoom((z) => !z)}>
          Zoom
        </Button>
        <output aria-label="Following">{`${follow ? 'yes' : 'no'}, ${changes} changes`}</output>
      </div>
      <TimelineView
        label="Departures"
        timeZone="UTC"
        rows={rows}
        renderRowHead={(row, own) => (field && row.id === '0' ? <input autoFocus aria-label="Find a line" className="w-full min-w-0" /> : own)}
        events={events}
        range={range}
        showTime={at === undefined ? undefined : new Date(at)}
        hourWidth={zoom ? 60 : 120}
        maxHeight="24rem"
        follow={follow}
        onFollowChange={(follow) => {
          setChanges((n) => n + 1)
          set((s) => ({ ...s, follow }))
        }}
      />
    </main>
  )
}
