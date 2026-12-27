import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type uPlot from 'uplot'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { stubCanvas } from '../../test/canvas.js'
import { TimeChart, type TimeChartProps } from './index.js'

// No zone is set, and the browser's own skips midnight: on 6 September 2026 the clocks go from 00:00 to 01:00.
vi.hoisted(() => {
  process.env.TZ = 'America/Santiago'
})

beforeAll(stubCanvas)

const ms = (iso: string) => Date.parse(iso)
type Axis = { _splits: number[]; _values: string[] }

async function draw(from: string, to: string, p: Partial<TimeChartProps> = {}, own = false) {
  let u!: uPlot
  const view = render(
    <TimeChart
      title="Load"
      times={[ms(from), ms(to)]}
      series={[{ label: 'In', values: [1, 2] }]}
      // `own` leaves the places of the ticks to uPlot.
      options={(o) => ({ ...o, width: 900, axes: [own ? { ...o.axes![0], splits: undefined } : o.axes![0]!, o.axes![1]!] })}
      onPlot={(x) => (u = x)}
      {...p}
    />,
  )
  await act(async () => {}) // uPlot sets its scales in a microtask
  const x = u.axes[0] as unknown as Axis
  return { at: x._splits, labels: x._values, view }
}

describe("TimeChart in the browser's own zone", () => {
  it('dates a day whose midnight the clocks skip', async () => {
    const { labels } = await draw('2026-09-04T10:00:00-04:00', '2026-09-09T10:00:00-03:00')
    expect(labels.filter((l) => !l.includes(':'))).toEqual(['5 Sept', '6 Sept', '7 Sept', '8 Sept', '9 Sept'])
  })

  it('dates the first moment of a day whose midnight is skipped, at the start of the axis', async () => {
    const from = '2026-09-06T01:00:00-03:00'
    const { at, labels } = await draw(from, '2026-09-07T01:00:00-03:00')
    expect([at[0], labels[0]]).toEqual([ms(from), '6 Sept'])
  })

  it.each([
    ['minutes', '2026-01-05T10:07:00-03:00', '2026-01-05T10:52:00-03:00'],
    ['hours', '2026-01-05T10:07:00-03:00', '2026-01-08T10:07:00-03:00'],
    ['several days', '2026-01-05T10:00:00-03:00', '2026-01-25T10:00:00-03:00'],
    ['months', '2026-05-05T10:00:00-04:00', '2026-08-25T10:00:00-04:00'],
  ])("puts ticks of %s where uPlot's are when the clocks do not change", async (_, from, to) => {
    const uplot = await draw(from, to, {}, true)
    uplot.view.unmount()
    expect((await draw(from, to)).at).toEqual(uplot.at)
  })

  it('names no zone, and gives formatTick the time and the span', async () => {
    const formatTick = vi.fn(() => 'tick')
    const [from, to] = ['2026-01-05T00:00:00-03:00', '2026-01-05T06:00:00-03:00']
    const { at } = await draw(from, to, { formatTick })
    for (const t of at) expect(formatTick).toHaveBeenCalledWith(t, ms(to) - ms(from))
    const plot = screen.getByRole('slider', { name: 'Load' })
    plot.focus()
    await userEvent.keyboard('{Home}')
    expect(plot).toHaveAttribute('aria-valuetext', '5 Jan 2026, 00:00:00, In 1')
  })
})
