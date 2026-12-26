/** Days, weeks and months of the calendar. What days and times are in a zone is in core. */
import { addDays, dateKey, DAY, instantOf, parseKey, utcOf, zoned, type DateKey } from '../core/zoned.js'

export { addDays, dateKey, instantOf, keyAt, MINUTE, parseKey, zoned, type DateKey, type ZonedParts } from '../core/zoned.js'

export type WeekStart = 'monday' | 'sunday' | 'saturday'

export const DAY_MINUTES = 24 * 60

export const isDateKey = (s: unknown): s is DateKey => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`))

/** Whole days from a to b. */
export const daysBetween = (a: DateKey, b: DateKey) => Math.round((utcOf(b) - utcOf(a)) / DAY)

/** weekday is 0 for Sunday to 6 for Saturday. */
export const weekday = (k: DateKey) => new Date(utcOf(k)).getUTCDay()

const WEEK_START: Record<WeekStart, number> = { sunday: 0, monday: 1, saturday: 6 }

export function startOfWeek(k: DateKey, start: WeekStart): DateKey {
  return addDays(k, -((weekday(k) - WEEK_START[start] + 7) % 7))
}

export function startOfMonth(k: DateKey): DateKey {
  const { y, m } = parseKey(k)
  return dateKey(y, m, 1)
}

export function addMonths(k: DateKey, n: number): DateKey {
  const { y, m, d } = parseKey(k)
  const t = new Date(Date.UTC(y, m - 1 + n, 1))
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  return dateKey(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(d, last))
}

// ---- Zones ----------------------------------------------------------------------

/** dayStart is the instant a day begins in a zone. */
export const dayStart = (k: DateKey, tz: string) => instantOf(k, 0, tz)

/** minuteOfDay is the wall-clock time of an instant, in minutes after midnight. */
export function minuteOfDay(ms: number, tz: string): number {
  const p = zoned(ms, tz)
  return p.h * 60 + p.min + p.s / 60
}

/** parseHHMM reads "09:30" as minutes after midnight. */
export function parseHHMM(s: string | undefined, fallback: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s ?? '')
  if (!m) return fallback
  const v = Number(m[1]) * 60 + Number(m[2])
  return v >= 0 && v <= DAY_MINUTES ? v : fallback
}
