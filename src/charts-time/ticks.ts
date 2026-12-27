/**
 * Ticks on the clocks and calendar of a named zone, for uPlot's `splits` option.
 * The browser's own zone goes by its name too.
 * uPlot's own do this with `tzDate`, but a day tick then lands an hour off
 * midnight when the clocks change between the start of the axis and that day.
 */
import { addDays, DAY, dateKey, instantOf, keyAt, parseKey, utcOf, zoned } from '../core/zoned.js'

/** The room two ticks need where a change of the clocks brings them together, in px. */
const ROOM = 44

/**
 * zoneTicks places ticks from `from` to `to` (ms), `step` apart as uPlot chose it
 * for `space` px: a length of time, or from 28 days on a number of months or years.
 */
export function zoneTicks(from: number, to: number, step: number, space: number, timeZone: string): number[] {
  if (step >= DAY) return dayTicks(from, to, step, timeZone)

  // How far the clocks are ahead of UTC.
  const offset = (t: number) => {
    const p = zoned(t, timeZone)
    return utcOf(dateKey(p.y, p.m, p.d)) + ((p.h * 60 + p.min) * 60 + p.s) * 1000 - Math.floor(t / 1000) * 1000
  }
  // A look each day finds the offsets on both sides of a change, also of one that ends where the axis starts.
  const offsets = new Set([offset(from - 1), offset(to)])
  for (let t = from; t < to; t += DAY) offsets.add(offset(t))
  // A tick is where the clocks show a multiple of the step. A repeated time has two, a skipped one none.
  const all: number[] = []
  for (const o of offsets) for (let t = Math.ceil((from + o) / step) * step - o; t <= to; t += step) if (offset(t) === o) all.push(t)
  // Where the clocks skip a midnight, the day starts later. That moment gets a tick for its date.
  if (offsets.size > 1)
    for (let day = keyAt(from, timeZone), t = instantOf(day, 0, timeZone); t <= to; day = addDays(day, 1), t = instantOf(day, 0, timeZone)) {
      const { h, min } = zoned(t, timeZone)
      if (t >= from && (h || min)) all.push(t)
    }
  all.sort((a, b) => a - b)

  let last = -Infinity
  return all.filter((t) => {
    const fits = t - last >= step || ((t - last) / step) * space >= ROOM
    if (fits) last = t
    return fits
  })
}

/** Midnights, or where the clocks skip it, the start of the day. */
function dayTicks(from: number, to: number, step: number, tz: string): number[] {
  const months = step < 28 * DAY ? 0 : step < 365 * DAY ? Math.round(step / (30 * DAY)) : Math.round(step / (365 * DAY)) * 12
  let day = keyAt(from, tz)
  if (months) {
    const { y, m } = parseKey(day)
    day = dateKey(y, months < 12 ? m : 1, 1)
  }
  const next = () => {
    if (!months) return addDays(day, Math.round(step / DAY))
    const { y, m } = parseKey(day)
    const at = y * 12 + m - 1 + months
    return dateKey(Math.floor(at / 12), (at % 12) + 1, 1)
  }
  // As uPlot does: several days apart are counted from the first midnight in view.
  if (instantOf(day, 0, tz) < from) day = months ? next() : addDays(day, 1)
  const ticks: number[] = []
  // A day that the zone skipped altogether starts when the next one does.
  for (let t = instantOf(day, 0, tz); t <= to; day = next(), t = instantOf(day, 0, tz)) if (t !== ticks.at(-1)) ticks.push(t)
  return ticks
}
