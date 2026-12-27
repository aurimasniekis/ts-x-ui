import { afterAll, describe, expect, it, vi } from 'vitest'

// The zone of the process is the browser's. The formats are kept, so each zone loads them anew.
const before = process.env.TZ
afterAll(() => {
  if (before === undefined) delete process.env.TZ
  else process.env.TZ = before
})

describe.each(['America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Europe/Vilnius', 'UTC'])('a day without a time, in a browser in %s', (own) => {
  const load = async () => {
    process.env.TZ = own
    vi.resetModules()
    return import('./format.js')
  }

  it.each([undefined, 'America/Chicago', 'Asia/Tokyo'])('is that day, without an hour, with the zone %s', async (zone) => {
    const f = (await load()).timeFormatIn(zone)
    for (const write of [f.formatDate, f.formatDateTime, f.formatExact]) expect(write('2026-11-15')).toBe('15 Nov 2026')
    expect(f.formatTime('2026-11-15')).toBe('–')
  })

  it('is so for the plain functions, and no day at all stays a dash', async () => {
    const f = await load()
    expect([f.formatDate('2026-11-15'), f.formatDateTime('2026-11-15'), f.formatTime('2026-11-15')]).toEqual(['15 Nov 2026', '15 Nov 2026', '–'])
    expect([f.formatDate('0001-01-01'), f.formatDateTime('2026-99-99')]).toEqual(['–', '–'])
  })

  it('writes a day that does not exist as a dash, in every formatter', async () => {
    const m = await load()
    const f = m.timeFormatIn('Asia/Tokyo')
    // Chromium and Firefox would read the first as 3 March.
    for (const none of ['2026-02-31', '2026-02-29', '2026-04-31', '2026-02-00', '2026-02-31T10:00:00Z', '2026-02-31 10:00']) {
      for (const write of [f.formatDate, f.formatDateTime, f.formatTime, f.formatExact, m.formatDate, m.formatDateTime, m.formatTime, m.relativeTime]) expect(write(none), none).toBe('–')
    }
    expect([f.formatDate('2028-02-29'), f.formatDate('0099-03-01T12:00:00Z')]).toEqual(['29 Feb 2028', '1 Mar 99'])
  })

  it('leaves an instant in the zone of the browser', async () => {
    const f = await load()
    const local = new Intl.DateTimeFormat('en-GB', { timeZone: own, day: 'numeric', month: 'short', year: 'numeric' })
    expect(f.formatDate('2026-11-15T00:00:00Z')).toBe(local.format(new Date('2026-11-15T00:00:00Z')))
  })
})
