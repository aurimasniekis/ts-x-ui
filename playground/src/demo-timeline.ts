import type { TimelineEvent, TimelineRow } from '@aurimasniekis/ts-x-ui/calendar'
import { colors, zone } from './demo-events'
import { addDays, instantOf, keyAt } from '@aurimasniekis/ts-x-ui/calendar'

export const rooms: TimelineRow[] = [
  { id: 'harbour', title: 'Harbour room', subtitle: '12 seats' },
  { id: 'lighthouse', title: 'Lighthouse', subtitle: '4 seats' },
  { id: 'dock', title: 'Dock hall with the long table', subtitle: '40 seats' },
  { id: 'crow', title: 'Crow’s nest', subtitle: '2 seats', empty: 'No bookings in this time' },
  { id: 'galley', title: 'Galley', subtitle: 'Kitchen' },
]

/** Bookings of the rooms today. */
export function bookings(): TimelineEvent[] {
  const today = keyAt(Date.now(), zone)
  const book = (row: string, time: number, hours: number, title: string, calendar: keyof typeof colors, more: Partial<TimelineEvent> = {}): TimelineEvent => {
    const start = instantOf(today, time * 60, zone)
    const id = `${row}-${time}`
    return { id, row, title, start, end: start + hours * 3_600_000, calendar, color: colors[calendar], to: `/components/timeline?booking=${id}`, ...more }
  }
  return [
    book('harbour', 9, 1.5, 'Planning', 'Work'),
    book('harbour', 12, 1, 'Interview', 'Work', { status: 'tentative' }),
    book('harbour', 12.5, 2, 'Design review', 'Work'),
    book('harbour', 13, 1, 'Supplier call', 'Work', { status: 'proposed' }),
    // Short ones, one after the other: they share a lane, each as wide as its time.
    book('lighthouse', 9, 0.1, 'Keys', 'Work', { label: 'Keys, 09:00 – 09:06, at the front desk' }),
    book('lighthouse', 9.1, 0.1, 'Door check', 'Work'),
    book('lighthouse', 9.2, 0.75, 'Briefing', 'Work', { className: 'font-semibold' }),
    book('lighthouse', 11, 0.25, 'Stand-up', 'Work'),
    book('lighthouse', 11.25, 0.25, 'Handover', 'Work'),
    book('lighthouse', 15, 2, 'Retrospective', 'Work', { status: 'cancelled' }),
    book('dock', -6, 40, 'Trade fair', 'Holidays'),
    book('galley', 12, 1.5, 'Lunch', 'Family', { free: true }),
    book('galley', 18, 5, 'Birthday', 'Family'),
  ]
}

/** Many machines with 40 runs each, around the clock for two days. */
export function runs(machines: number) {
  const from = instantOf(keyAt(Date.now(), zone), 0, zone)
  const rows = Array.from({ length: machines }, (_, r): TimelineRow => ({ id: `m${r + 1}`, title: `Machine ${r + 1}` }))
  const events = rows.flatMap((row, r) =>
    Array.from({ length: 40 }, (_, n): TimelineEvent => {
      const start = from + (n * 72 + ((r * 37) % 60)) * 60_000
      return { id: `${row.id}-${n + 1}`, row: row.id, title: `Run ${n + 1}`, start, end: start + (20 + ((r * 7 + n * 13) % 50)) * 60_000, to: `/components/timeline-many?run=${row.id}-${n + 1}`, color: n % 9 === 4 ? colors.Holidays : colors.Work }
    }),
  )
  return { rows, events, range: { from: new Date(from), to: new Date(instantOf(addDays(keyAt(from, zone), 2), 0, zone)) } }
}
