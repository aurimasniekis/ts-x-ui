/**
 * Days and times of day in a named time zone, without a date library.
 *
 * A day is a civil date written as a key, `2026-12-17`; arithmetic on keys is
 * done in UTC, where every day has 24 hours. Instants are milliseconds since
 * the epoch.
 */

export type DateKey = string

export const MINUTE = 60_000
export const DAY = 86_400_000

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

export function dateKey(y: number, m: number, d: number): DateKey {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`
}

export function parseKey(k: DateKey): { y: number; m: number; d: number } {
  const [y, m, d] = k.split('-').map(Number)
  return { y: y!, m: m!, d: d! }
}

// Date.UTC reads the years 0 to 99 as 1900 to 1999. They occur while a year is typed: 0002, 0020, 0202, 2026.
const utc = (y: number, m: number, d: number) => new Date(0).setUTCFullYear(y, m - 1, d)

export const utcOf = (k: DateKey) => {
  const { y, m, d } = parseKey(k)
  return utc(y, m, d)
}

/** The day of an instant in UTC, or of a wall clock written as one. */
export const keyOfUTC = (ms: number) => {
  const t = new Date(ms)
  return dateKey(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

export const addDays = (k: DateKey, n: number): DateKey => keyOfUTC(utcOf(k) + n * DAY)

const partFormats = new Map<string, Intl.DateTimeFormat>()

function partFormat(tz: string): Intl.DateTimeFormat {
  let f = partFormats.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    partFormats.set(tz, f)
  }
  return f
}

export interface ZonedParts {
  y: number
  m: number
  d: number
  h: number
  min: number
  s: number
}

/** zoned is the wall-clock date and time of an instant in a zone. */
export function zoned(ms: number, tz: string): ZonedParts {
  const p: Record<string, number> = {}
  for (const x of partFormat(tz).formatToParts(new Date(ms))) if (x.type !== 'literal') p[x.type] = Number(x.value)
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour! % 24, min: p.minute!, s: p.second! }
}

/** offset is how far the zone's wall clock is ahead of UTC at an instant. */
export function offset(ms: number, tz: string): number {
  const p = zoned(ms, tz)
  return utc(p.y, p.m, p.d) + ((p.h * 60 + p.min) * 60 + p.s) * 1000 - Math.floor(ms / 1000) * 1000
}

/** repeated says whether the clocks of a zone show this time twice, as when summer time ends. */
export function repeated(ms: number, tz: string): boolean {
  const own = offset(ms, tz)
  // The other instant with this time, under the offset from a day before or after.
  return [offset(ms - DAY, tz), offset(ms + DAY, tz)].some((o) => o !== own && offset(ms + own - o, tz) === o)
}

/**
 * instantOf is the instant a wall-clock time in a zone names. A time skipped
 * by a change to summer time moves forward; a repeated one takes the first.
 */
export function instantOf(k: DateKey, minutes: number, tz: string): number {
  const wall = utcOf(k) + minutes * MINUTE
  // A day to each side is past any offset, so a change nearby shows as two different ones.
  const offsets = [wall - DAY, wall, wall + DAY].map((t) => offset(t, tz))
  const real = offsets.filter((o) => offset(wall - o, tz) === o)
  // The larger offset is the earlier instant. In a gap the smaller one, from before the change, leads past it.
  return wall - (real.length ? Math.max(...real) : Math.min(...offsets))
}

/** keyAt is the day an instant falls on in a zone. */
export function keyAt(ms: number, tz: string): DateKey {
  const p = zoned(ms, tz)
  return dateKey(p.y, p.m, p.d)
}
