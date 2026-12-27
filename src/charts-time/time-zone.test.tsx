import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type uPlot from 'uplot'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { stubCanvas } from '../../test/canvas.js'
import { TimeZoneProvider } from '../components/time-zone.js'
import { formatTimeTick, TimeChart, type TimeChartProps, type TimeRange } from './index.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

beforeAll(stubCanvas)

const ms = (iso: string) => Date.parse(iso)
const between = (from: string, to: string): TimeRange => ({ from: ms(from), to: ms(to) })
// uPlot chooses the step between ticks by the room there is.
const widths = { 450: (o: uPlot.Options) => ({ ...o, width: 450 }), 900: (o: uPlot.Options) => ({ ...o, width: 900 }) }

const Chart = ({ range, ...p }: Partial<TimeChartProps> & { range: TimeRange }) => <TimeChart title="Load" times={[range.from, range.to]} range={range} series={[{ label: 'In', values: [1, 2] }]} options={widths[900]} {...p} />

/** The ticks of the time axis: their labels, and their instants in UTC. */
const axis = (u: uPlot) => {
  const x = u.axes[0] as unknown as { _splits: number[]; _values: string[] }
  return { labels: x._values, at: x._splits.map((t) => new Date(t).toISOString().slice(5, 16).replace('T', ' ')) }
}

async function ticks(timeZone: string | undefined, from: string, to: string, width: keyof typeof widths = 900) {
  let u!: uPlot
  const view = render(<Chart timeZone={timeZone} range={between(from, to)} options={widths[width]} onPlot={(x) => (u = x)} />)
  await act(async () => {}) // uPlot sets its scales in a microtask
  const out = axis(u)
  view.unmount()
  return out
}

describe('TimeChart in a time zone', () => {
  it('places hours on the clocks of a zone with a half hour offset', async () => {
    const { at, labels } = await ticks('Asia/Kolkata', '2026-01-05T00:00:00+05:30', '2026-01-05T06:00:00+05:30', 450)
    expect(labels).toEqual(['5 Jan', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00'])
    expect(at[1]).toBe('01-04 19:30')
  })

  it('has a day of 23 hours when summer time starts', async () => {
    const { at, labels } = await ticks('Europe/Vilnius', '2026-03-29T00:00:00+02:00', '2026-03-30T00:00:00+03:00')
    // 03:00 to 04:00 does not exist, and 04:00 is too close to 02:00 for a label of its own.
    expect(labels).toEqual(['29 Mar', '02:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '30 Mar'])
    expect([at[0], at[2], at.at(-1)]).toEqual(['03-28 22:00', '03-29 03:00', '03-29 21:00'])
  })

  it('has a day of 25 hours when summer time ends', async () => {
    const { at, labels } = await ticks('Europe/Vilnius', '2026-10-25T00:00:00+03:00', '2026-10-26T00:00:00+02:00')
    expect(labels).toEqual(['25 Oct', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00', '26 Oct'])
    expect([at[0], at[2], at.at(-1)]).toEqual(['10-24 21:00', '10-25 02:00', '10-25 22:00'])
  })

  it('leaves the skipped hour out and writes the repeated one twice', async () => {
    expect((await ticks('Europe/Vilnius', '2026-03-29T01:00:00+02:00', '2026-03-29T06:00:00+03:00', 450)).labels).toEqual(['01:00', '02:00', '04:00', '05:00', '06:00'])
    const autumn = await ticks('Europe/Vilnius', '2026-10-25T01:00:00+03:00', '2026-10-25T05:00:00+02:00', 450)
    expect(autumn.labels).toEqual(['01:00', '02:00', '03:00', '03:00', '04:00', '05:00'])
    expect(autumn.at.slice(2, 4)).toEqual(['10-25 00:00', '10-25 01:00'])
  })

  it.each([
    ['spring', '2026-03-29T01:00:00+02:00', '2026-04-03T12:00:00+03:00', ['30 Mar', '31 Mar', '1 Apr', '2 Apr', '3 Apr'], ['03-29 21:00', '04-02 21:00']],
    ['autumn', '2026-10-25T01:00:00+03:00', '2026-10-30T12:00:00+02:00', ['26 Oct', '27 Oct', '28 Oct', '29 Oct', '30 Oct'], ['10-25 22:00', '10-29 22:00']],
  ])('keeps days at midnight when the axis starts before the change in %s', async (_, from, to, days, ends) => {
    const { at, labels } = await ticks('Europe/Vilnius', from, to, 450)
    expect(labels).toEqual(days)
    expect([at[0], at.at(-1)]).toEqual(ends)
  })

  it('starts a day when the clocks skip its midnight', async () => {
    const { at, labels } = await ticks('America/Santiago', '2026-09-03T12:00:00-04:00', '2026-09-08T12:00:00-03:00', 450)
    expect(labels).toEqual(['4 Sept', '5 Sept', '6 Sept', '7 Sept', '8 Sept'])
    expect(at[2]).toBe('09-06 04:00')
    // 01:00, the first time of that day.
    expect(formatTimeTick(ms('2026-09-06T04:00:00Z'), 86_400_000, 'America/Santiago')).toBe('6 Sept')
  })

  it.each([undefined, 'Asia/Kolkata'])('writes the date once a day when the ticks are hours apart over several days (%s)', async (zone) => {
    const offset = zone ? '+05:30' : '-05:00'
    const { labels } = await ticks(zone, `2026-01-05T00:00:00${offset}`, `2026-01-08T00:00:00${offset}`)
    expect(labels).toEqual(['5 Jan', '06:00', '12:00', '18:00', '6 Jan', '06:00', '12:00', '18:00', '7 Jan', '06:00', '12:00', '18:00', '8 Jan'])
  })

  it('has a date on a day whose midnight is skipped, between ticks hours apart', async () => {
    const { at, labels } = await ticks('America/Santiago', '2026-09-05T12:00:00-04:00', '2026-09-06T12:00:00-03:00', 450)
    expect(labels).toContain('6 Sept')
    expect(at[labels.indexOf('6 Sept')]).toBe('09-06 04:00')
  })

  it('has the date where the axis starts at the first moment of such a day', async () => {
    const { at, labels } = await ticks('America/Santiago', '2026-09-06T01:00:00-03:00', '2026-09-06T13:00:00-03:00', 450)
    expect([at[0], labels[0]]).toEqual(['09-06 04:00', '6 Sept'])
  })

  it('has one tick for a day that the zone skipped altogether', async () => {
    // Samoa went from 29 December 2011 to 31 December.
    const { at, labels } = await ticks('Pacific/Apia', '2011-12-28T00:00:00-10:00', '2012-01-02T00:00:00+14:00', 450)
    expect(labels).toEqual(['28 Dec', '29 Dec', '31 Dec', '1 Jan', '2 Jan'])
    expect(new Set(at).size).toBe(at.length)
  })

  it('gives uPlot the zone for what it writes itself', async () => {
    let u!: uPlot
    const range = between('2026-01-05T00:00:00Z', '2026-01-05T06:00:00Z')
    render(<Chart range={range} timeZone="Asia/Kolkata" options={(o) => ({ ...o, width: 900, axes: [{ ...o.axes![0], values: '{HH}:{mm}' }, o.axes![1]!] })} onPlot={(x) => (u = x)} />)
    await act(async () => {})
    expect(axis(u).labels[0]).toBe('05:30')
  })

  it('places months and years on their first day', async () => {
    const months = await ticks('Asia/Kolkata', '2026-01-15T00:00:00Z', '2026-12-15T00:00:00Z')
    expect(months.labels.slice(0, 2)).toEqual(['Feb 2026', 'Mar 2026'])
    expect(months.at[0]).toBe('01-31 18:30')
    const years = await ticks('Asia/Kolkata', '2020-06-01T00:00:00Z', '2030-06-01T00:00:00Z')
    expect(years.labels[0]).toBe('Jan 2021')
    expect(years.at[0]).toBe('12-31 18:30')
  })

  it('takes the zone around it, its own before that, and draws again when it changes', async () => {
    const range = between('2026-01-05T00:00:00Z', '2026-01-05T06:00:00Z')
    let u!: uPlot
    const Page = ({ around, own }: { around?: string; own?: string }) => (
      <TimeZoneProvider timeZone={around}>
        <Chart range={range} timeZone={own} onPlot={(x) => (u = x)} />
      </TimeZoneProvider>
    )
    const view = render(<Page around="Asia/Kolkata" />)
    await act(async () => {})
    expect(axis(u).labels[0]).toBe('05:30')
    view.rerender(<Page around="Asia/Kolkata" own="Europe/Vilnius" />)
    await act(async () => {})
    expect(axis(u).labels[0]).toBe('02:00')
    view.rerender(<Page around="Asia/Kolkata" own="" />)
    await act(async () => {})
    expect(axis(u).labels[0]).toBe('19:00')
  })

  it('writes the tooltip and the table in the zone, and names it', async () => {
    const range = between('2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z')
    render(<Chart range={range} timeZone="Europe/Vilnius" />)
    await act(async () => {})
    const plot = screen.getByRole('slider', { name: 'Load' })
    plot.focus()
    await userEvent.keyboard('{Home}')
    expect(plot).toHaveAttribute('aria-valuetext', '25 Oct 2026, 03:30:00 EEST (Europe/Vilnius), In 1')
    await userEvent.keyboard('{End}')
    expect(plot).toHaveAttribute('aria-valuetext', '25 Oct 2026, 03:30:00 EET (Europe/Vilnius), In 2')
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    expect(within(screen.getByRole('table', { name: 'Load' })).getByRole('row', { name: '25 Oct 2026, 03:30:00 EET (Europe/Vilnius) 2' })).toBeInTheDocument()
  })

  it('zooms synchronised charts in different zones to the same time, and keeps it for new data', async () => {
    const range = between('2026-01-05T00:00:00Z', '2026-01-05T08:00:00Z')
    const plots: Record<string, uPlot> = {}
    const onKolkata = (u: uPlot) => (plots.kolkata = u)
    const onVilnius = (u: uPlot) => (plots.vilnius = u)
    const Pair = ({ to }: { to: number }) => (
      <>
        <Chart title="A" syncKey="zones" range={{ from: range.from, to }} timeZone="Asia/Kolkata" onPlot={onKolkata} />
        <Chart title="B" syncKey="zones" range={{ from: range.from, to }} timeZone="Europe/Vilnius" onPlot={onVilnius} />
      </>
    )
    const view = render(<Pair to={range.to} />)
    await act(async () => {})
    screen.getByRole('slider', { name: 'A' }).focus()
    await userEvent.keyboard('+')
    view.rerender(<Pair to={range.to + 3_600_000} />)
    await act(async () => {})
    for (const u of Object.values(plots)) expect([u.scales.x!.min, u.scales.x!.max]).toEqual([ms('2026-01-05T02:00:00Z'), ms('2026-01-05T06:00:00Z')])
    expect(axis(plots.kolkata!).labels[0]).toBe('07:30')
    expect(axis(plots.vilnius!).labels[0]).toBe('04:00')
  })

  it.each([
    ['spring', '2026-03-08T10:00:00-04:00', '2026-03-11T10:00:00-04:00', ['9 Mar', '10 Mar', '11 Mar']],
    ['autumn', '2026-11-01T10:00:00-05:00', '2026-11-04T10:00:00-05:00', ['2 Nov', '3 Nov', '4 Nov']],
  ])('without a zone, dates every day of an axis that starts after the change in %s', async (_, from, to, days) => {
    const { labels } = await ticks(undefined, from, to)
    expect(labels.filter((l) => !l.includes(':'))).toEqual(days)
  })

  it("without a zone, keeps uPlot's ticks and their dates when the browser cannot name its zone", async () => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...real.call(this), timeZone: 'Etc/Unknown' }
    })
    const { labels } = await ticks(undefined, '2026-03-08T10:00:00-04:00', '2026-03-11T10:00:00-04:00')
    spy.mockRestore()
    expect(labels.slice(0, 2)).toEqual(['8 Mar', '8 Mar'])
  })

  it('formats a tick in a zone when asked', () => {
    const t = ms('2026-01-04T18:30:00Z')
    expect(formatTimeTick(t, 3_600_000, 'Asia/Kolkata')).toBe('5 Jan')
    expect(formatTimeTick(t, 3_600_000)).toBe('13:30')
    expect(formatTimeTick(t, 3_600_000, '')).toBe('13:30')
  })
})
