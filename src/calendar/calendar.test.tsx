import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AgendaView, Calendar, MiniMonth, MonthView, rangeTitle, useCalendar, WeekView, type CalendarEvent, type UseCalendarOptions } from './index.js'
import { itemsOf } from './model.js'

const zone = { timeZone: 'Europe/Vilnius' }
const events: CalendarEvent[] = [
  { id: 'standup', title: 'Stand-up', start: '2026-01-06T09:00:00+02:00', end: '2026-01-06T09:15:00+02:00', calendar: 'Work' },
  { id: 'trip', title: 'Trip', start: '2026-01-07', end: '2026-01-10', allDay: true },
  { id: 'late', title: 'Night shift', start: '2026-01-06T22:00:00+02:00', end: '2026-01-07T06:00:00+02:00', status: 'cancelled' },
]
const week = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09', '2026-01-10', '2026-01-11']
beforeEach(() => void vi.setSystemTime('2026-01-06T09:30:00Z'))

it('reads events: whole days keep their dates in any zone, a day or more becomes a bar, broken times are left out', () => {
  expect(itemsOf([events[1]!], 'America/New_York')[0]!.bar).toEqual({ from: '2026-01-07', to: '2026-01-10' })
  expect(itemsOf([{ id: 'x', title: 'x', start: '2026-01-06T10:00:00Z', end: '2026-01-07T10:00:00Z' }], 'UTC')[0]!.bar).toEqual({ from: '2026-01-06', to: '2026-01-08' })
  expect(itemsOf([{ id: 'x', title: 'x', start: 'soon', end: 'later' }], 'UTC')).toEqual([])
})

it('names ranges', () => {
  expect(rangeTitle('2026-12-14', '2026-12-20')).toBe('14 – 20 Dec 2026')
  expect(rangeTitle('2026-12-28', '2027-01-03')).toBe('28 Dec 2026 – 3 Jan 2027')
})

describe('WeekView', () => {
  it('puts events on their days, also on both sides of midnight, and says what they are', async () => {
    const onSelectEvent = vi.fn()
    render(<WeekView {...zone} days={week} events={events} onSelectEvent={onSelectEvent} />)
    const tuesday = screen.getByRole('group', { name: 'Tuesday 6 January 2026' })
    expect(within(tuesday).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Stand-up, 09:00 – 09:15, Work', 'Night shift, 22:00 – 06:00, cancelled'])
    expect(within(screen.getByRole('group', { name: /^Wednesday 7/ })).getByRole('button')).toHaveAccessibleName(/Night shift/)
    await userEvent.click(screen.getByRole('button', { name: /^Trip, Wed 7 Jan to Fri 9 Jan$/ }))
    expect(onSelectEvent).toHaveBeenCalledWith(events[1])
  })
})

describe('MonthView', () => {
  it('counts what does not fit and opens the day', async () => {
    const onSelectDay = vi.fn()
    const many = Array.from({ length: 5 }, (_, i): CalendarEvent => ({ id: `e${i}`, title: `Event ${i}`, start: `2026-01-06T1${i}:00:00+02:00`, end: `2026-01-06T1${i}:30:00+02:00` }))
    render(<MonthView {...zone} month="2026-01-15" events={many} onSelectDay={onSelectDay} />)
    expect(screen.getAllByRole('button', { name: /^1\d:00 Event \d, until 1\d:30$/ })).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: '3 more on Tuesday 6 January 2026' }))
    expect(onSelectDay).toHaveBeenCalledWith('2026-01-06')
    expect(screen.getByRole('button', { name: 'Tuesday 6 January 2026, 5 events' })).toHaveAttribute('aria-current', 'date')
  })
})

describe('AgendaView', () => {
  it('lists the days that have events, with what is left of the night', () => {
    render(<AgendaView {...zone} days={week} events={events} />)
    expect(screen.getAllByRole('region')).toHaveLength(4)
    expect(screen.getByText('Until 06:00')).toBeInTheDocument()
    expect(screen.getByText('Today')).toBeInTheDocument()
  })
  it('says when there is nothing', () => {
    render(<AgendaView {...zone} days={week} events={[]} />)
    expect(screen.getByText('Nothing planned')).toBeInTheDocument()
  })
})

it('MiniMonth moves with the keyboard across months', async () => {
  const pick = vi.fn()
  render(<MiniMonth {...zone} value="2026-01-31" onValueChange={pick} />)
  screen.getByRole('button', { name: 'Saturday 31 January 2026' }).focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByText('February 2026')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Sunday 1 February 2026' })).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  expect(pick).toHaveBeenCalledWith('2026-02-01')
})

it('Calendar moves by what it shows and says which events to fetch', async () => {
  const user = userEvent.setup()
  let range!: { from: Date; to: Date }
  function App(o: UseCalendarOptions) {
    const calendar = useCalendar(o)
    range = calendar.range
    return <Calendar {...o} calendar={calendar} events={events} />
  }
  render(<App {...zone} />)
  expect(screen.getByText('5 – 11 Jan 2026')).toBeInTheDocument()
  expect(range.from.toISOString()).toBe('2026-01-04T22:00:00.000Z')
  await user.click(screen.getByRole('button', { name: 'Later' }))
  expect(screen.getByText('12 – 18 Jan 2026')).toBeInTheDocument()
  await user.click(screen.getByRole('radio', { name: 'Month' }))
  await user.click(screen.getByRole('button', { name: /^Tuesday 6 January/ }))
  expect(screen.getByRole('radio', { name: 'Day' })).toBeChecked()
  expect(screen.getAllByText('Tuesday 6 January 2026').length).toBeGreaterThan(0)
})
