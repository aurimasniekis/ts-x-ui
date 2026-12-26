import type { CalendarEvent } from '@aurimasniekis/ts-x-ui/calendar'
import { addDays, instantOf, keyAt, startOfWeek } from '@aurimasniekis/ts-x-ui/calendar'

export const zone = 'Europe/Vilnius'
export const colors = { Work: '#6366f1', Family: '#10b981', Holidays: '#f59e0b' }

/** Events around the week of today. */
export function demoEvents(): CalendarEvent[] {
  const monday = startOfWeek(keyAt(Date.now(), zone), 'monday')
  const at = (day: number, time: number, minutes: number, title: string, calendar: keyof typeof colors, more: Partial<CalendarEvent> = {}): CalendarEvent => {
    const start = instantOf(addDays(monday, day), time * 60, zone)
    return { id: `${title}-${day}`, title, start, end: start + minutes * 60_000, calendar, color: colors[calendar], ...more }
  }
  const days = (day: number, n: number, title: string, calendar: keyof typeof colors, more: Partial<CalendarEvent> = {}): CalendarEvent => ({ id: `${title}-${day}`, title, start: addDays(monday, day), end: addDays(monday, day + n), allDay: true, calendar, color: colors[calendar], ...more })
  return [
    ...[0, 1, 2, 3, 4].map((d) => at(d, 9, 15, 'Stand-up', 'Work')),
    at(0, 10, 90, 'Planning', 'Work', { location: 'Room 4' }),
    at(1, 11, 60, 'Design review', 'Work', { location: 'Video call' }),
    at(1, 11.5, 90, 'Interview', 'Work', { status: 'tentative' }),
    at(1, 12, 45, 'Lunch with Mara', 'Family', { free: true }),
    at(2, 14, 120, 'Harbour inspection', 'Work', { status: 'proposed' }),
    at(3, 16, 60, 'Retrospective', 'Work', { status: 'cancelled' }),
    at(4, 18, 180, 'Night crossing', 'Family'),
    days(2, 3, 'Trade fair', 'Work'),
    days(1, 1, 'Epiphany', 'Holidays', { free: true }),
    days(9, 5, 'Winter holiday', 'Family'),
    at(8, 13, 60, 'Dentist', 'Family'),
    at(15, 10, 60, 'Quarterly numbers', 'Work'),
    ...[10, 11, 12, 13, 14].map((h, i) => at(16, h, 45, `Interview ${i + 1}`, 'Work')),
  ]
}
