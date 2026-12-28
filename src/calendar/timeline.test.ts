import { describe, expect, it, vi } from 'vitest'
import { itemsOf, prefsOf, timelineLabel, timelineTimes, zoneStands, type CalendarEvent } from './model.js'
import { inView, MARGIN, MIN_HOUR_WIDTH, onAt, placeRow, placeRows, rowItems, rowsInView, rowTops, severalDays, tickStep, timelineDays, timelineTicks, type TimelineEvent, type TimeRange } from './timeline.js'
import { dayStart } from './time.js'

const HOUR = 3_600_000
const VILNIUS = 'Europe/Vilnius'
const day = (k: string, tz = 'UTC'): TimeRange => ({ from: dayStart(k, tz), to: dayStart(k, tz) + 24 * HOUR })
const whole = (from: string, to: string, tz: string): TimeRange => ({ from: dayStart(from, tz), to: dayStart(to, tz) })
const at = (h: number) => Date.UTC(2026, 0, 6) + h * HOUR
const event = (id: string, from: number, to: number, row = 'a'): TimelineEvent => ({ id, row, title: id, start: at(from), end: at(to) })
const place = (events: CalendarEvent[], minWidth = 24) => placeRow(itemsOf(events, 'UTC'), day('2026-01-06'), 100, minWidth)
/** How often a date is taken apart in a zone: the slow step behind days and times. */
function zoneReads(run: () => void) {
  const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts')
  run()
  const n = spy.mock.calls.length
  spy.mockRestore()
  return n
}
const ids = (spans: readonly { item: { id: string } }[]) => spans.map((s) => s.item.id)

describe('ticks and days', () => {
  it.each([
    [200, 30],
    [128, 30],
    [120, 60],
    [64, 60],
    [40, 120],
    [30, 180],
    [12, 360],
    [6, 720],
    [3, 24 * 60],
    [1, 7 * 24 * 60],
    [0.01, 7 * 24 * 60],
    [768, 5],
    [256, 15],
  ])('at %s px an hour are %s minutes apart', (hourWidth, minutes) => expect(tickStep(hourWidth)).toBe(minutes * 60_000))

  const ticks = (range: TimeRange, timeZone: string, hourWidth = 64, hour12 = false) => timelineTicks(range, hourWidth, prefsOf({ timeZone, hour12 })).spans
  const texts = (range: TimeRange, tz: string, hourWidth?: number) => ticks(range, tz, hourWidth).map((t) => t.text)

  it('leaves out the tick at the end of the range', () => {
    const all = ticks(day('2026-01-06'), 'UTC')
    expect(all).toHaveLength(24)
    expect([all[0]!.text, all.at(-1)!.text, all.at(-1)!.left]).toEqual(['00:00', '23:00', 23 * 64])
  })

  it('skips the hour that a day of 23 hours does not have', () => {
    const range = whole('2026-03-29', '2026-03-30', VILNIUS)
    const all = texts(range, VILNIUS)
    expect(all).toHaveLength(23)
    expect(all.slice(2, 5)).toEqual(['02:00', '04:00', '05:00'])
    expect(timelineDays(range, 64, VILNIUS).spans).toEqual([{ day: '2026-03-29', left: 0, right: 23 * 64 }])
  })

  it('names the zone on both ticks of a repeated hour', () => {
    const range = whole('2026-10-25', '2026-10-26', VILNIUS)
    const all = texts(range, VILNIUS)
    expect(all).toHaveLength(25)
    expect(all.slice(2, 6)).toEqual(['02:00', '03:00 EEST', '03:00 EET', '04:00'])
    expect(timelineDays(range, 64, VILNIUS).spans[0]!.right).toBe(25 * 64)
    // Also when the range begins between the two.
    expect(texts({ from: range.from + 4 * HOUR, to: range.to }, VILNIUS)[0]).toBe('03:00 EET')
  })

  it('follows a day of 24.5 hours', () => {
    // Lord Howe Island turns its clocks back by half an hour.
    const range = whole('2026-04-05', '2026-04-06', 'Australia/Lord_Howe')
    expect(range.to - range.from).toBe(24.5 * HOUR)
    expect(timelineDays(range, 128, 'Australia/Lord_Howe').spans[0]!.right).toBe(24.5 * 128)
    const all = texts(range, 'Australia/Lord_Howe', 128)
    expect(all.slice(2, 6)).toEqual(['01:00', expect.stringMatching(/^01:30 /), expect.stringMatching(/^01:30 /), '02:00'])
    expect(all.at(-1)).toBe('23:30')
  })

  it('puts ticks on the clocks of a zone off by three quarters of an hour', () => {
    const range = whole('2026-01-06', '2026-01-07', 'Asia/Kathmandu')
    expect(ticks(range, 'Asia/Kathmandu').slice(0, 2).map((t) => [t.text, t.left])).toEqual([['00:00', 0], ['01:00', 64]])
  })

  it('writes 12-hour times, and dates from a day apart', () => {
    expect(ticks(day('2026-01-06'), 'UTC', 64, true)[13]!.text).toBe('1 pm')
    expect(texts(whole('2026-01-05', '2026-01-08', 'UTC'), 'UTC', 3)).toEqual(['Mon 5 Jan', 'Tue 6 Jan', 'Wed 7 Jan'])
  })

  it('cuts the first and last day to the range', () => {
    expect(timelineDays({ from: at(12), to: at(30) }, 10, 'UTC').spans).toEqual([
      { day: '2026-01-06', left: 0, right: 120 },
      { day: '2026-01-07', left: 120, right: 180 },
    ])
  })

  it('leaves out a day that the zone skipped', () => {
    const days = timelineDays(whole('2011-12-29', '2012-01-01', 'Pacific/Apia'), 10, 'Pacific/Apia').spans
    expect(days.map((d) => d.day)).toEqual(['2011-12-29', '2011-12-31'])
  })
})

describe('placement', () => {
  it('cuts events at both edges and leaves out those outside', () => {
    const row = place([event('before', -5, 0), event('early', -2, 1), event('late', 23, 26), event('over', -1, 25), event('after', 24, 25)])
    expect(row.spans.map((s) => [s.item.id, s.left, s.right, s.cutStart, s.cutEnd])).toEqual([
      ['early', 0, 100, true, false],
      ['over', 0, 2400, true, true],
      ['late', 2300, 2400, false, true],
    ])
  })

  const boxes = (row: ReturnType<typeof place>) => row.spans.map((s) => [s.item.id, s.left, s.right, s.lane])

  it('keeps events that follow each other in one lane, however short', () => {
    const row = place([event('a', 1, 1.05), event('b', 1.05, 1.1), event('c', 1.1, 2), event('d', 5, 5.1), event('e', 6, 7)])
    expect(row.lanes).toBe(1)
    expect(boxes(row)).toEqual([
      ['a', 100, expect.closeTo(105), 0],
      ['b', expect.closeTo(105), expect.closeTo(110), 0],
      ['c', expect.closeTo(110), 200, 0],
      // Room enough: the least width.
      ['d', 500, 524, 0],
      ['e', 600, 700, 0],
    ])
  })

  it('draws a sliver of an event with less room, and never over the next', () => {
    const row = place([event('a', 1, 1.001), event('b', 1.001, 2), event('c', 3, 3.001), event('d', 3.001, 3.002), event('e', 3.002, 4)])
    expect(row.lanes).toBe(1)
    expect(boxes(row).map((b) => b.slice(1, 3))).toEqual([
      [100, 103],
      [103, 200],
      [300, 303],
      // Each as much later as the one before needs, never more than 3 px after its start.
      [303, expect.closeTo(303.2)],
      [expect.closeTo(303.2), 400],
    ])
  })

  it('moves an event at the end of the range into free room only', () => {
    expect(boxes(place([event('a', 1, 2), event('end', 23.9, 24)]))[1]).toEqual(['end', 2376, 2400, 0])
    expect(boxes(place([event('a', 23.5, 23.8), event('end', 23.9, 24)]))).toEqual([
      ['a', 2350, expect.closeTo(2380), 0],
      ['end', expect.closeTo(2380), 2400, 0],
    ])
    expect(boxes(place([event('a', 23, 23.9), event('end', 23.9, 24)]))).toEqual([
      ['a', 2300, expect.closeTo(2390), 0],
      ['end', expect.closeTo(2390), 2400, 0],
    ])
    expect(boxes(place([event('a', 23, 23.999), event('end', 23.999, 24)]))).toEqual([
      ['a', 2300, 2397, 0],
      ['end', 2397, 2400, 0],
    ])
  })

  it('gives events that overlap or start together lanes of their own', () => {
    expect(place([event('a', 1, 2), event('b', 1.5, 3)]).lanes).toBe(2)
    expect(place([event('a', 1, 1), event('b', 1, 1)]).lanes).toBe(2)
    expect(boxes(place([event('a', 1, 2), event('zero', 1, 1)])).map((b) => [b[0], b[3]])).toEqual([['a', 0], ['zero', 1]])
    // One without a length can be followed by one that starts later.
    expect(place([event('a', 1, 1), event('b', 1.1, 2)]).lanes).toBe(1)
  })

  it('keeps a tolerated overlap in one lane, and draws the earlier event shorter', () => {
    const items = itemsOf([event('a', 1, 2), event('b', 2 - 1 / 60, 3)], 'UTC')
    const tolerant = (minutes: number) => placeRow(items, day('2026-01-06'), 120, 24, minutes * 60_000)
    expect(tolerant(0).lanes).toBe(2)
    expect(tolerant(0.5).lanes).toBe(2)
    expect(tolerant(1).lanes).toBe(1)
    expect(boxes(tolerant(1))).toEqual([
      ['a', 120, expect.closeTo(238), 0],
      ['b', expect.closeTo(238), 360, 0],
    ])
    // What is drawn gives way, not what is said.
    expect(tolerant(1).spans[0]!.item.endAt).toBe(at(2))
    expect(placeRows([items], day('2026-01-06'), 120, 24, 60_000)[0]!.lanes).toBe(1)
    // Also with a tolerance, events that start together need two lanes.
    expect(placeRow(itemsOf([event('c', 1, 1.01), event('d', 1, 1.01)], 'UTC'), day('2026-01-06'), 120, 24, 60_000).lanes).toBe(2)
  })

  it('tolerates no more than asked of a long event, after a short one in its last minute', () => {
    const items = itemsOf([event('long', 1, 3), event('short', 3 - 1 / 60, 3 - 0.5 / 60), event('next', 3 - 0.4 / 60, 4), event('early', 3 - 2 / 60, 4)], 'UTC')
    const lanes = placeRow(items, day('2026-01-06'), 120, 24, 60_000).spans.map((s) => [s.item.id, s.lane])
    expect(lanes).toEqual([
      ['long', 0],
      // Two minutes before the long one ends: more than is tolerated.
      ['early', 1],
      ['short', 0],
      ['next', 0],
    ])
  })

  it('moves an event that is on now into a shown lane with a tolerance, and covers nothing', () => {
    const items = itemsOf([event('a', 1, 3), event('now', 2, 4), event('after', 3 - 1 / 60, 5)], 'UTC')
    const row = placeRow(items, day('2026-01-06'), 100, 24, 60_000, { fit: 1, first: [1] })
    expect(row.spans.map((s) => [s.item.id, s.lane])).toEqual([
      ['a', 1],
      ['now', 0],
      ['after', 1],
    ])
    expect(row.spans[0]!.right).toBeLessThanOrEqual(row.spans[2]!.left)
  })

  it('uses the width of a touch screen only as far as there is room', () => {
    expect(boxes(place([event('a', 1, 1.3), event('b', 1.3, 1.4)], 44)).map((b) => b.slice(1, 3))).toEqual([
      [100, 130],
      [130, 174],
    ])
  })

  it('moves an event that is on now into a shown lane, and leaves other times alone', () => {
    const events = [event('a', 1, 4), event('now', 2, 6), event('b', 5, 7), event('later', 8, 9), event('beside', 8, 9.5)]
    const plain = place(events)
    const lanes = (row: typeof plain) => Object.fromEntries(row.spans.map((s) => [s.item.id, s.lane]))
    expect(lanes(plain)).toEqual({ a: 0, now: 1, b: 0, beside: 0, later: 1 })
    const first = onAt(plain, at(4.5))
    expect(first).toEqual([1])
    const raised = placeRow(itemsOf(events, 'UTC'), day('2026-01-06'), 100, 24, 0, { fit: 1, first })
    // It trades places with what it overlaps; after that both are as before.
    expect(lanes(raised)).toEqual({ a: 1, now: 0, b: 1, beside: 0, later: 1 })
    expect(raised.lanes).toBe(2)
  })

  it('shows as many of the events that are on now as fit', () => {
    const events = [event('a', 1, 4), event('b', 2, 5), event('c', 3, 6)]
    const raised = placeRow(itemsOf(events, 'UTC'), day('2026-01-06'), 100, 24, 0, { fit: 2, first: [1, 2] })
    expect(raised.spans.map((s) => s.lane).sort()).toEqual([0, 1, 2])
    expect(raised.spans.filter((s) => s.lane < 2).map((s) => s.item.id)).toEqual(['b', 'c'])
  })

  it('covers whole days with an all-day event', () => {
    const row = placeRow(itemsOf([{ id: 'a', title: 'a', allDay: true, start: '2026-10-25', end: '2026-10-26' }], VILNIUS), whole('2026-10-24', '2026-10-27', VILNIUS), 10, 24)
    expect([row.spans[0]!.left, row.spans[0]!.right]).toEqual([240, 490])
  })

  it('keeps the rows in their order, with empty ones, and leaves out unknown rows', () => {
    const items = rowItems([{ id: 'b' }, { id: 'a' }, { id: 'none' }], [event('1', 1, 2), event('2', 1, 2, 'b'), event('3', 1, 2, 'b'), event('4', 1, 2, 'gone')], 'UTC')
    const rows = placeRows(items, day('2026-01-06'), 100, 24)
    expect(rows.map((r) => [ids(r.spans), r.lanes])).toEqual([
      [['2', '3'], 2],
      [['1'], 1],
      [[], 0],
    ])
  })
})

describe('placement of many and of awkward events', () => {
  const rows = [{ id: 'a' }, { id: 'b' }]
  const allDay = (i: number): TimelineEvent => ({ id: `${i}`, row: i % 2 ? 'a' : 'b', title: 'x', allDay: true, start: '2026-01-06', end: '2026-01-07' })
  const long = (i: number): TimelineEvent => event(`${i}`, 0, 30, i % 2 ? 'a' : 'b')

  it('works out the start of a day once, for all rows', () => {
    const one = zoneReads(() => rowItems(rows, [allDay(0), allDay(1)], VILNIUS))
    expect(zoneReads(() => rowItems(rows, Array.from({ length: 200 }, (_, i) => allDay(i)), VILNIUS))).toBe(one)
  })

  it('does not work out the days of long events, and nothing again for a zoom', () => {
    const events = [...Array.from({ length: 20 }, (_, i) => long(i)), ...Array.from({ length: 20 }, (_, i) => allDay(i + 20))]
    const reads = zoneReads(() => rowItems(rows, events.slice(0, 20), VILNIUS))
    expect(reads).toBe(0)
    const items = rowItems(rows, events, VILNIUS)
    const range = day('2026-01-06')
    expect(zoneReads(() => [10, 20].map((w) => placeRows(items, range, w, 24)))).toBe(0)
    // A view that asks still gets them.
    expect(items[1]![0]!.bar).toEqual({ from: '2026-01-06', to: '2026-01-08' })
  })

  it.each([
    [57.6, 24],
    [105.6, 44],
  ])('gives one lane to touching events of exactly the least width, at %s px an hour', (hourWidth, minWidth) => {
    const events = Array.from({ length: 40 }, (_, i) => event(`${i}`, (i * 25) / 60, ((i + 1) * 25) / 60))
    expect(placeRow(itemsOf(events, 'UTC'), day('2026-01-06'), hourWidth, minWidth).lanes).toBe(1)
  })

  // Six of ten minutes before midnight, at 5 px an hour: less than 1 px each, and no room after them.
  it('leaves none without width at the end of the range, and none over another', () => {
    const events = Array.from({ length: 6 }, (_, i) => event(`${i}`, 23 + i / 6, 23 + (i + 1) / 6))
    const { spans, lanes } = placeRow(itemsOf(events, 'UTC'), day('2026-01-06'), 5, 24)
    expect(lanes).toBe(1)
    for (const [n, s] of spans.entries()) {
      expect(s.right - s.left).toBeGreaterThanOrEqual(1)
      expect(s.left).toBeGreaterThanOrEqual(spans[n - 1]?.right ?? 0)
      expect(s.right).toBeLessThanOrEqual(24 * 5)
    }
  })

  it('does not let events with the same id cover each other', () => {
    const row = place([event('a', 1, 3), event('a', 2, 4)])
    expect(row.spans.map((s) => s.lane)).toEqual([0, 1])
  })

  it('draws no hour narrower than the least', () => {
    const range = whole('2026-01-01', '2026-02-01', 'UTC')
    const at = (hourWidth: number) => [
      placeRow(itemsOf([{ id: 'a', title: 'a', start: range.from, end: range.to }], 'UTC'), range, hourWidth, 24).spans[0]!.right,
      timelineDays(range, hourWidth, 'UTC').spans.at(-1)!.right,
      timelineTicks(range, hourWidth, prefsOf({ timeZone: 'UTC' })).spans.map((t) => t.left),
    ]
    expect(at(0.1)).toEqual(at(MIN_HOUR_WIDTH))
    expect(at(0.1)[0]).toBe(31 * 24 * MIN_HOUR_WIDTH)
  })
})

describe('the text of ticks', () => {
  const prefs = prefsOf({ timeZone: 'UTC' })

  it('is made only when read', () => {
    let count = 0
    const reads = zoneReads(() => (count = timelineTicks(whole('2026-01-01', '2027-01-01', 'UTC'), 64, prefs).spans.length))
    expect(count).toBe(8760)
    // One read for a tick finds its place; its text would take three more.
    expect(reads).toBeLessThan(2 * count)
  })

  it('has the year where the range goes into another', () => {
    const texts = (from: string, to: string) => timelineTicks(whole(from, to, 'UTC'), 3, prefs).spans.map((t) => t.text)
    expect(texts('2026-12-31', '2027-01-02')).toEqual(['31 Dec 2026', '1 Jan 2027'])
    expect(texts('2026-12-30', '2027-01-01')).toEqual(['Wed 30 Dec', 'Thu 31 Dec'])
  })
})

describe('what is in view', () => {
  const row = place([event('long', 0, 20), event('a', 1, 2), event('b', 5, 6), event('c', 10, 11), event('d', 22, 23)])

  it('finds an event longer than the view, which began before it', () => {
    expect(ids(inView(row, 800, 100, 0))).toEqual(['long'])
    expect(ids(inView(row, 950, 100, 0))).toEqual(['long', 'c'])
  })

  it('takes what overlaps an edge, not what only touches it', () => {
    expect(ids(inView(row, 200, 300, 0))).toEqual(['long'])
    expect(ids(inView(row, 199, 302, 0))).toEqual(['long', 'a', 'b'])
  })

  it('takes a little more on each side', () => {
    expect(ids(inView(row, 200 + MARGIN - 1, 100))).toEqual(['long', 'a', 'b'])
    expect(ids(inView(row, 200 + MARGIN, 100))).toEqual(['long', 'b'])
  })

  it('works at both ends and on nothing', () => {
    expect(ids(inView(row, 0, 100, 0))).toEqual(['long'])
    expect(ids(inView(row, 2250, 150, 0))).toEqual(['d'])
    expect(inView(row, 2400, 100, 0)).toEqual([])
    expect(inView(place([]), 0, 100)).toEqual([])
  })

  it.each([
    ['23', '2026-03-29', 23],
    ['25', '2026-10-25', 25],
  ])('gives the ticks, events and days of a range of %s hours', (_, key, hours) => {
    const range = whole(key, key.replace(/..$/, (d) => String(Number(d) + 1)), VILNIUS)
    const prefs = prefsOf({ timeZone: VILNIUS })
    const ticks = timelineTicks(range, 100, prefs)
    const end = inView(ticks, hours * 100 - 250, 250, 0)
    expect(end.map((t) => t.text)).toEqual(['22:00', '23:00'])
    expect(end.at(-1)!.left).toBe((hours - 1) * 100)
    expect(inView(ticks, 0, 250, 0).map((t) => t.text)).toEqual(['01:00', '02:00'])
    const all = placeRow(itemsOf([{ id: 'all', title: 'all', start: range.from, end: range.to }], VILNIUS), range, 100, 24)
    expect(ids(inView(all, hours * 100 - 1, 500, 0))).toEqual(['all'])
    expect(inView(timelineDays(range, 100, VILNIUS), 1000, 100).map((d) => d.day)).toEqual([key])
  })

  it('finds rows of different heights', () => {
    const tops = rowTops([{ lanes: 1 }, { lanes: 3 }, { lanes: 0 }, { lanes: 1 }], 30, 2)
    // The empty row is as high as a row of one lane.
    expect(tops).toEqual([0, 32, 124, 156, 188])
    expect(rowsInView(tops, 0, 32, 0)).toEqual({ first: 0, end: 1 })
    expect(rowsInView(tops, 40, 50, 0)).toEqual({ first: 1, end: 2 })
    expect(rowsInView(tops, 123, 2, 0)).toEqual({ first: 1, end: 3 })
    expect(rowsInView(tops, 156, 500, 0)).toEqual({ first: 3, end: 4 })
    expect(rowsInView(tops, 500, 100, 0)).toEqual({ first: 4, end: 4 })
    expect(rowsInView(tops, 130, 10, 100)).toEqual({ first: 0, end: 4 })
    expect(rowsInView(rowTops([], 30), 0, 100)).toEqual({ first: 0, end: 0 })
  })

  it('makes no row lower than its least height', () => {
    expect(rowTops([{ lanes: 1, minHeight: 48 }, { lanes: 3, minHeight: 48 }, { lanes: 0, minHeight: 10 }], 30, 2)).toEqual([0, 48, 140, 172])
  })

  it('finds rows of one height', () => {
    const rows = { count: 100, height: 40 }
    expect(rowsInView(rows, 0, 400, 0)).toEqual({ first: 0, end: 10 })
    expect(rowsInView(rows, 399, 2, 0)).toEqual({ first: 9, end: 11 })
    expect(rowsInView(rows, 400, 400)).toEqual({ first: 5, end: 25 })
    expect(rowsInView(rows, 3900, 400, 0)).toEqual({ first: 97, end: 100 })
    expect(rowsInView(rows, 9000, 400, 0)).toEqual({ first: 100, end: 100 })
    expect(rowsInView({ count: 0, height: 40 }, 0, 400)).toEqual({ first: 0, end: 0 })
  })

  it('works out a step of a scroll over 120 rows of 40 events in under 5 ms', () => {
    const rows = Array.from({ length: 120 }, (_, r) => ({ id: `${r}` }))
    const events = rows.flatMap((r) => Array.from({ length: 40 }, (_, i) => event(`${r.id}-${i}`, i * 0.6, i * 0.6 + (i % 7 ? 0.5 : 4), r.id)))
    const range = day('2026-01-06')
    const placed = placeRows(rowItems(rows, events, 'UTC'), range, 120, 24)
    const tops = rowTops(placed, 32, 4)
    const ticks = timelineTicks(range, 120, prefsOf({ timeZone: 'UTC' }))
    const days = timelineDays(range, 120, 'UTC')

    const steps = 200
    let drawn = 0
    const began = performance.now()
    for (let n = 0; n < steps; n++) {
      const x = (n / steps) * 2000
      const { first, end } = rowsInView(tops, (n / steps) * tops.at(-1)!, 800)
      for (const r of placed.slice(first, end)) drawn += inView(r, x, 1200).length
      drawn += inView(ticks, x, 1200).length + inView(days, x, 1200).length
    }
    expect((performance.now() - began) / steps).toBeLessThan(5)
    expect(drawn).toBeGreaterThan(0)
  })
})

describe('the label', () => {
  const label = (start: string, end: string, more: Partial<CalendarEvent> = {}, sayDay = false) =>
    timelineLabel(itemsOf([{ id: 'a', title: 'Run', start, end, ...more }], VILNIUS)[0]!, prefsOf({ timeZone: VILNIUS }), sayDay)

  it('says the day where the range covers more than one', () => {
    expect(severalDays(whole('2026-01-06', '2026-01-07', VILNIUS), VILNIUS)).toBe(false)
    expect(severalDays(whole('2026-01-06', '2026-01-08', VILNIUS), VILNIUS)).toBe(true)
    expect(label('2026-01-06T09:00+02:00', '2026-01-06T10:00+02:00', {}, true)).toBe('Run, 09:00 – 10:00, Tue 6 Jan')
    expect(label('2026-01-06T09:00+02:00', '2026-01-06T10:00+02:00', { location: 'Hall', calendar: 'Work' }, true)).toBe('Run, 09:00 – 10:00, Hall, Tue 6 Jan, Work')
    expect(label('2026-01-06T22:00+02:00', '2026-01-07T00:00+02:00', {}, true)).toBe('Run, 22:00 – 00:00, Tue 6 Jan')
    expect(label('2026-01-06T09:00+02:00', '2026-01-06T09:00+02:00', {}, true)).toBe('Run, 09:00, Tue 6 Jan')
    expect(label('2026-01-06T23:00+02:00', '2026-01-07T00:30+02:00', {}, true)).toBe('Run, Tue 6 Jan 23:00 – Wed 7 Jan 00:30')
  })

  it('always says the days of an event of 24 hours or more, and of an all-day one', () => {
    expect(label('2026-01-06T00:00+02:00', '2026-01-07T00:00+02:00')).toBe('Run, Tue 6 Jan 00:00 – Wed 7 Jan 00:00')
    // A day of 25 hours holds all 24 of them.
    expect(label('2026-10-25T00:00+03:00', '2026-10-25T23:00+02:00')).toBe('Run, Sun 25 Oct 00:00 EEST – Sun 25 Oct 23:00 EET')
    expect(label('2026-01-06', '2026-01-07', { allDay: true })).toBe('Run, Tue 6 Jan, all day')
  })

  it('gives the times within a day, also until midnight', () => {
    expect(label('2026-01-06T09:00+02:00', '2026-01-06T10:30+02:00', { location: 'Hall', status: 'tentative' })).toBe('Run, 09:00 – 10:30, Hall, tentative')
    expect(label('2026-01-06T22:00+02:00', '2026-01-07T00:00+02:00')).toBe('Run, 22:00 – 00:00')
    expect(label('2026-01-06T09:00+02:00', '2026-01-06T09:00+02:00')).toBe('Run, 09:00')
  })

  it('gives the dates over midnight, also of a long event', () => {
    expect(label('2026-01-06T23:00+02:00', '2026-01-07T00:30+02:00')).toBe('Run, Tue 6 Jan 23:00 – Wed 7 Jan 00:30')
    expect(label('2026-01-06T09:00+02:00', '2026-01-07T11:00+02:00')).toBe('Run, Tue 6 Jan 09:00 – Wed 7 Jan 11:00')
  })

  it('names the zones over a repeated hour and a change of the clocks', () => {
    expect(label('2026-10-25T03:30+03:00', '2026-10-25T03:30+02:00')).toBe('Run, 03:30 EEST – 03:30 EET')
    expect(label('2026-10-25T03:10+02:00', '2026-10-25T03:20+02:00')).toBe('Run, 03:10 EET – 03:20 EET')
    expect(label('2026-03-29T02:00+02:00', '2026-03-29T05:00+03:00')).toBe('Run, 02:00 EET – 05:00 EEST')
  })

  it('says the year of an event that goes into another one', () => {
    expect(label('2026-01-06T00:00+02:00', '2027-01-06T00:00+02:00')).toBe('Run, Tue 6 Jan 2026 00:00 – Wed 6 Jan 2027 00:00')
    expect(label('2026-12-31T22:00+02:00', '2027-01-01T00:00+02:00', {}, true)).toBe('Run, 22:00 – 00:00, Thu 31 Dec')
    expect(label('2026-12-30', '2027-01-02', { allDay: true })).toBe('Run, Wed 30 Dec 2026 to Fri 1 Jan 2027')
  })

  it('says an all-day event as the calendar does', () => {
    expect(label('2026-01-06', '2026-01-08', { allDay: true })).toBe('Run, Tue 6 Jan to Wed 7 Jan')
  })
})

describe('the times of many events', () => {
  // Changes of the clocks by an hour and by half of one, a skipped day, and zones without any.
  it.each([
    ['Europe/Vilnius', '2026-03-29'],
    ['Europe/Vilnius', '2026-10-25'],
    ['Australia/Lord_Howe', '2026-04-05'],
    ['America/Santiago', '2026-04-05'],
    ['America/Havana', '2026-11-01'],
    ['Africa/Casablanca', '2026-02-15'],
    ['Pacific/Apia', '2011-12-30'],
    ['Asia/Kathmandu', '2026-01-01'],
    ['UTC', '2026-12-31'],
  ])('are the same with what is kept for their days as without: %s around %s', (tz, date) => {
    const p = prefsOf({ timeZone: tz })
    const middle = Date.parse(`${date}T00:00:00Z`)
    const events = Array.from({ length: 24 * 8 * 2 }, (_, n) => {
      const start = middle + (n / 2 - 96) * HOUR
      return { id: `${n}`, title: 'Run', start, end: start + [0, 0.5, 1, 26][n % 4]! * HOUR }
    })
    const kept = zoneStands(tz)
    // Nothing kept is how each time was worked out before.
    for (const item of itemsOf(events, tz)) expect(timelineTimes(item, p, kept)).toEqual(timelineTimes(item, p, () => undefined))
  })

  it('takes no date apart for each of them', () => {
    const p = prefsOf({ timeZone: VILNIUS })
    const items = itemsOf(Array.from({ length: 200 }, (_, n) => ({ id: `${n}`, title: 'Run', start: at(n / 20), end: at(n / 20 + 0.5) })), VILNIUS)
    const kept = zoneStands(VILNIUS)
    // Four instants for each of its two days, with their offset and name.
    expect(zoneReads(() => items.forEach((i) => timelineTimes(i, p, kept)))).toBeLessThanOrEqual(16)
  })
})
