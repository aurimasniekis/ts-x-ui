import { describe, expect, it, vi } from 'vitest'
import { formatDate, formatDateTime, formatTime, timeFormatIn } from './format.js'
import { validZone, zoneFormat } from './time-zone.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

// Summer time starts in Vilnius on 29 March 2026 at 01:00 UTC, and ends on 25 October at the same time.
const winter = '2026-03-29T00:30:00Z'
const summer = '2026-03-29T01:30:00Z'
const first = '2026-10-25T00:30:00Z'
const second = '2026-10-25T01:30:00Z'

describe('timeFormatIn', () => {
  it('runs in another zone than it shows', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/New_York'))

  it('shows a zone over the changes of summer time', () => {
    const f = timeFormatIn('Europe/Vilnius')
    expect(f.formatDateTime(winter)).toBe('29 Mar 2026, 02:30:00')
    expect(f.formatDateTime(summer)).toBe('29 Mar 2026, 04:30:00')
    expect(f.formatDate(winter)).toBe('29 Mar 2026')
    expect(f.formatTime(summer)).toBe('04:30:00')
    // The same time of day twice: the name of the zone tells them apart.
    expect(f.formatTime(first)).toBe('03:30:00')
    expect(f.formatTime(second)).toBe('03:30:00')
    expect(f.formatExact(first)).toMatch(/^25 Oct 2026, 03:30:00 (EEST|GMT\+3) \(Europe\/Vilnius\)$/)
    expect(f.formatExact(second)).toMatch(/^25 Oct 2026, 03:30:00 (EET|GMT\+2) \(Europe\/Vilnius\)$/)
    expect(timeFormatIn('UTC').formatExact(winter)).toBe('29 Mar 2026, 00:30:00 UTC')
  })

  it.each([undefined, '', 'Mars/Olympus', 'America/New_York'])('is as before in the zone of the browser: %s', (tz) => {
    const f = timeFormatIn(tz)
    const before = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    for (const t of [winter, summer, first, second]) {
      expect(f.formatDateTime(t)).toBe(before.format(new Date(t)))
      expect(f.formatExact(t)).toBe(before.format(new Date(t)))
    }
    expect(f.formatDateTime(winter)).toBe('28 Mar 2026, 20:30:00')
    expect([f.formatDate(null), f.formatExact('0001-01-01T00:00:00Z')]).toEqual(['–', '–'])
  })

  it('leaves the plain functions in the zone of the browser, also as callbacks', () => {
    timeFormatIn('Europe/Vilnius')
    expect([winter].map(formatDate)).toEqual(['28 Mar 2026'])
    expect([winter].map(formatDateTime)).toEqual(['28 Mar 2026, 20:30:00'])
    expect([winter].map(formatTime)).toEqual(['20:30:00'])
  })

  it('writes a missing time as a dash in every zone', () => {
    for (const none of [null, undefined, '', 'nonsense', '0001-01-01T00:00:00Z']) expect(timeFormatIn('Europe/Vilnius').formatExact(none)).toBe('–')
  })

  it('keeps a day without a time in a zone', () => {
    const chicago = timeFormatIn('America/Chicago')
    for (const write of [chicago.formatDate, chicago.formatDateTime, chicago.formatExact]) expect(write('2026-03-29')).toBe('29 Mar 2026')
    expect(chicago.formatDate(new Date('2026-03-29T00:00:00Z'))).toBe('28 Mar 2026')
  })

  it('does not call another name of the browser’s zone foreign', () => {
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone
    const alias = { 'America/New_York': 'US/Eastern', UTC: 'Etc/UTC' }[own] ?? own
    expect(timeFormatIn(alias).formatExact(winter)).toBe(timeFormatIn(alias).formatDateTime(winter))
  })

  it('never takes an empty name for a zone', () => {
    zoneFormat(undefined, {})
    expect(validZone('')).toBe(false)
  })

  it('gives the same functions for the same zone', () => expect(timeFormatIn('Europe/Vilnius')).toBe(timeFormatIn('Europe/Vilnius')))
})
