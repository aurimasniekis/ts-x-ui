import * as React from 'react'
import { Button } from '@aurimasniekis/ts-x-ui'
import { TimelineView, type TimelineEvent, type TimelineRow } from '@aurimasniekis/ts-x-ui/calendar'
import { useMediaQuery } from '@aurimasniekis/ts-x-ui/hooks'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/screens/timeline-turn')({ component: Turned })

const DAY = 86_400_000
const MINUTE = 60_000

const rows: TimelineRow[] = [{ id: 'a', title: 'Line 1' }]

/** The second begins in the last minute of the first. */
function close(today: number): TimelineEvent[] {
  const event = (id: string, start: number, end: number): TimelineEvent => ({ id, row: 'a', title: id, start: today + start * MINUTE, end: today + end * MINUTE })
  return [event('First', 540, 600), event('Second', 599, 660)]
}

/** A view that does not follow, on a phone that is turned, for the browser tests. */
function Turned() {
  const [today] = React.useState(() => Math.floor(Date.now() / DAY) * DAY)
  const [events] = React.useState(() => close(today))
  const [later, setLater] = React.useState(false)
  const range = React.useMemo(() => ({ from: new Date(today + (later ? 120 * MINUTE : 0)), to: new Date(today + DAY) }), [today, later])
  const landscape = useMediaQuery('(orientation: landscape)')
  const [chosen, setChosen] = React.useState<number>()
  const [tolerance, setTolerance] = React.useState(0)
  const [follows] = React.useState(() => new URLSearchParams(window.location.search).has('follow'))
  const [follow, setFollow] = React.useState(true)
  return (
    <main className="flex min-w-0 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setChosen(180)}>
          180 px
        </Button>
        <Button size="sm" onClick={() => setChosen(240)}>
          240 px
        </Button>
        <Button size="sm" aria-pressed={tolerance > 0} onClick={() => setTolerance((t) => (t ? 0 : 1))}>
          Tolerate a minute
        </Button>
        <Button size="sm" aria-pressed={later} onClick={() => setLater((l) => !l)}>
          Two hours later
        </Button>
        {follows && <output aria-label="Following">{follow ? 'yes' : 'no'}</output>}
      </div>
      <TimelineView {...(follows && { follow, onFollowChange: setFollow })} label="Departures" timeZone="UTC" rows={rows} events={events} range={range} hourWidth={chosen ?? (landscape ? 240 : 180)} rowHeight={48} tolerance={tolerance} />
    </main>
  )
}
