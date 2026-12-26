/** A small reader of five-field cron expressions, for checking and explaining them before the server does. */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MACROS: Record<string, string> = { '@hourly': '0 * * * *', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@weekly': '0 0 * * 0', '@monthly': '0 0 1 * *', '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *' }

interface Spec {
  name: string
  min: number
  max: number
  names?: string[]
}
const SPECS: Spec[] = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: ['', ...MONTHS] },
  { name: 'day of week', min: 0, max: 7, names: DAYS },
]

interface Field {
  text: string
  any: boolean
  values: ReadonlySet<number>
}
export interface Cron {
  expression: string
  fields: [Field, Field, Field, Field, Field]
}

function readField(text: string, s: Spec): Field {
  const values = new Set<number>()
  const num = (t: string): number => {
    const i = s.names?.findIndex((n) => n && n.slice(0, 3).toLowerCase() === t.toLowerCase()) ?? -1
    const n = i >= 0 ? i : /^\d+$/.test(t) ? Number(t) : NaN
    if (!(n >= s.min && n <= s.max)) throw new Error(`"${t}" is no ${s.name} (${s.min} to ${s.max})`)
    return n
  }
  for (const item of text.split(',')) {
    const [range = '', step, extra] = item.split('/')
    if (extra !== undefined || (step !== undefined && !/^[1-9]\d*$/.test(step))) throw new Error(`"${item}" has a wrong step for the ${s.name}`)
    let [from, to] = [s.min, s.names === DAYS ? 6 : s.max]
    if (range !== '*') {
      const ends = range.split('-')
      if (ends.length > 2) throw new Error(`"${item}" is no range for the ${s.name}`)
      from = num(ends[0]!)
      to = ends[1] !== undefined ? num(ends[1]) : step ? to : from
      if (to < from) throw new Error(`"${range}" goes backwards in the ${s.name}`)
    }
    for (let v = from; v <= to; v += Number(step ?? 1)) values.add(s.names === DAYS ? v % 7 : v)
  }
  return { text, any: text === '*', values }
}

/** parseCron reads an expression or throws an Error that says what is wrong. */
export function parseCron(expression: string): Cron {
  const e = expression.trim()
  const parts = (MACROS[e.toLowerCase()] ?? e).split(/\s+/)
  if (e.startsWith('@') && !MACROS[e.toLowerCase()]) throw new Error(`"${e}" is not known; use ${Object.keys(MACROS).slice(0, 5).join(', ')}`)
  if (parts.length !== 5) throw new Error('Five fields are needed: minute, hour, day of month, month, day of week')
  return { expression: e, fields: parts.map((p, i) => readField(p, SPECS[i]!)) as Cron['fields'] }
}

const and = (list: string[]) => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const two = (n: number) => String(n).padStart(2, '0')
const ordered = (f: Field) => [...f.values].sort((a, b) => a - b)
function runs(f: Field, name: (n: number) => string): string {
  const v = ordered(f)
  if (v.length > 2 && v.every((x, i) => i === 0 || x === v[i - 1]! + 1)) return `${name(v[0]!)} to ${name(v.at(-1)!)}`
  return and(v.map(name))
}
const every = (f: Field) => Number(/^\*\/(\d+)$/.exec(f.text)?.[1] ?? 0)

/** describeCron says in words when an expression runs. */
export function describeCron(cron: Cron | string): string {
  const [minute, hour, dom, month, dow] = (typeof cron === 'string' ? parseCron(cron) : cron).fields
  let time: string
  if (minute.any && hour.any) time = 'Every minute'
  else if (every(minute) && hour.any) time = every(minute) === 1 ? 'Every minute' : `Every ${every(minute)} minutes`
  else if (minute.values.size * hour.values.size <= 4 && !hour.any) time = `At ${and(ordered(hour).flatMap((h) => ordered(minute).map((m) => `${two(h)}:${two(m)}`)))}`
  else {
    const m = minute.any ? 'Every minute' : every(minute) > 1 ? `Every ${every(minute)} minutes` : ordered(minute).join() === '0' ? 'On the hour' : `At ${runs(minute, String)} minutes past the hour`
    const h = hour.any ? 'every hour' : every(hour) > 1 ? `every ${every(hour)} hours` : `from ${runs(hour, (n) => `${two(n)}:00`)}`
    time = `${m}, ${h}`
  }
  const days: string[] = []
  if (!dom.any) days.push(every(dom) > 1 ? `every ${every(dom)} days of the month` : `on day ${runs(dom, String)} of the month`)
  if (!dow.any) days.push(`on ${runs(dow, (n) => DAYS[n]!)}`)
  return [time, days.join(' or '), month.any ? '' : `in ${runs(month, (n) => MONTHS[n - 1]!)}`].filter(Boolean).join(', ')
}

/** The clock of a zone at an instant, as if it were UTC. */
function wall(at: number, zone: string | undefined): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second)
}

/** nextRuns gives the next times an expression runs in a time zone (default: the browser's). Times that a clock change skips are left out. */
export function nextRuns(cron: Cron | string, { count = 3, from = new Date(), timeZone }: { count?: number; from?: Date; timeZone?: string } = {}): Date[] {
  const [minute, hour, dom, month, dow] = (typeof cron === 'string' ? parseCron(cron) : cron).fields
  const out: Date[] = []
  const t = new Date(wall(from.getTime(), timeZone))
  t.setUTCSeconds(0, 0)
  t.setUTCMinutes(t.getUTCMinutes() + 1)
  const end = t.getTime() + 9 * 366 * 86_400_000 // 29 February may be eight years away
  while (out.length < count && t.getTime() < end) {
    if (!month.values.has(t.getUTCMonth() + 1)) {
      t.setUTCMonth(t.getUTCMonth() + 1, 1)
      t.setUTCHours(0, 0)
      continue
    }
    const [inMonth, inWeek] = [dom.values.has(t.getUTCDate()), dow.values.has(t.getUTCDay())]
    // With both given, either is enough: the rule of cron.
    if (!(dom.any || dow.any ? inMonth && inWeek : inMonth || inWeek)) {
      t.setUTCDate(t.getUTCDate() + 1)
      t.setUTCHours(0, 0)
      continue
    }
    if (!hour.values.has(t.getUTCHours())) {
      t.setUTCHours(t.getUTCHours() + 1, 0)
      continue
    }
    if (minute.values.has(t.getUTCMinutes())) {
      const clock = t.getTime()
      let at = clock - (wall(clock, timeZone) - clock)
      at = clock - (wall(at, timeZone) - at)
      if (wall(at, timeZone) === clock && at > from.getTime()) out.push(new Date(at))
    }
    t.setUTCMinutes(t.getUTCMinutes() + 1)
  }
  return out
}
