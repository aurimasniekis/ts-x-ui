import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type uPlot from 'uplot'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { formatTimeTick, TimeChart, type TimeChartProps } from './index.js'

// jsdom has no canvas: accept every call.
beforeAll(() => {
  const ctx = new Proxy({} as Record<string | symbol, unknown>, { get: (t, k) => (k in t ? t[k] : k === 'canvas' ? document.createElement('canvas') : k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: (t, k, v) => ((t[k] = v), true) })
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never
  globalThis.Path2D ??= class {
    moveTo() {}
    lineTo() {}
    rect() {}
    arc() {}
    arcTo() {}
    closePath() {}
    addPath() {}
    bezierCurveTo() {}
  } as never
})

const start = Date.UTC(2026, 0, 1)
const times = [0, 1, 2, 3, 4].map((h) => start + h * 3_600_000)
const series = [
  { label: 'In', values: [1, 2, null, 4, 5] },
  { label: 'Out', values: [5, 4, 3, 2, 1] },
]
const Chart = (p: Partial<TimeChartProps>) => <TimeChart title="Traffic" times={times} series={series} unit="MB" formatTime={(t) => `${(t - start) / 3_600_000}h`} {...p} />
const made = async (p: Partial<TimeChartProps> = {}) => {
  let u!: uPlot
  const view = render(<Chart onPlot={(x) => (u = x)} {...p} />)
  await act(async () => {}) // uPlot sets its scales in a microtask
  return { plot: screen.getByRole('slider', { name: 'Traffic' }), u: () => u, ...view }
}

describe('TimeChart', () => {
  it('is read with the keyboard, says gaps and names events', async () => {
    const onCursor = vi.fn()
    const { plot } = await made({ onCursor, annotations: [{ at: times[2]! + 60_000, label: 'Deployed' }] })
    plot.focus()
    await userEvent.keyboard('{Home}')
    expect(plot).toHaveAttribute('aria-valuetext', '0h, In 1 MB, Out 5 MB')
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(plot).toHaveAttribute('aria-valuetext', '2h, In –, Out 3 MB, Deployed')
    expect(onCursor).toHaveBeenLastCalledWith(2)
    await userEvent.keyboard('{Escape}')
    expect(onCursor).toHaveBeenLastCalledWith(null)
  })

  it('zooms with the keyboard and keeps the zoom when data arrives', async () => {
    const { plot, u, rerender } = await made()
    plot.focus()
    await userEvent.keyboard('{Home}{ArrowRight}{ArrowRight}+')
    expect([u().scales.x!.min, u().scales.x!.max]).toEqual([times[1], times[3]])
    rerender(<Chart onPlot={() => {}} times={[...times, start + 5 * 3_600_000]} />)
    await act(async () => {})
    expect(u().scales.x!.max).toBe(times[3])
    await userEvent.click(screen.getByRole('button', { name: 'Reset zoom' }))
    expect(u().scales.x!.max).toBe(start + 5 * 3_600_000)
  })

  it('hides a series without making a new plot', async () => {
    const onPlot = vi.fn()
    const { plot } = await made({ onPlot })
    await userEvent.click(screen.getByRole('button', { name: 'In' }))
    plot.focus()
    await userEvent.keyboard('{Home}')
    expect(plot).toHaveAttribute('aria-valuetext', '0h, Out 5 MB')
    expect(onPlot).toHaveBeenCalledTimes(1)
  })

  it('takes the colours of the theme around it, and new ones when that changes', async () => {
    const onPlot = vi.fn()
    const { container } = render(
      <div data-theme="dark" style={{ '--chart-1': 'red' } as React.CSSProperties}>
        <Chart onPlot={onPlot} />
      </div>,
    )
    await act(async () => container.querySelector<HTMLElement>('[data-theme]')!.style.setProperty('--chart-1', 'blue'))
    expect(onPlot).toHaveBeenCalledTimes(2)
  })

  it('has a table, and draws again after it', async () => {
    const { u } = await made()
    const before = u()
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    expect(within(screen.getByRole('table', { name: 'Traffic' })).getByRole('row', { name: '2h – 3 MB' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show as chart' }))
    expect(u()).not.toBe(before)
  })

  it('takes a tooltip and a legend of your own', async () => {
    const { plot } = await made({ renderTooltip: (r) => <b>Reading {r.index}</b>, renderLegend: (items) => <i>{items.map((i) => i.label).join('+')}</i> })
    expect(screen.getByText('In+Out')).toBeInTheDocument()
    plot.focus()
    await userEvent.keyboard('{End}')
    expect(screen.getByText('Reading 4')).toBeInTheDocument()
  })

  it('shows empty and loading', () => {
    const { rerender } = render(<Chart times={undefined} series={[]} loading />)
    expect(screen.getByRole('figure')).toHaveAttribute('aria-busy', 'true')
    rerender(<Chart series={[{ label: 'In', values: [null, null] }]} />)
    expect(screen.getByText('No data for this period')).toBeInTheDocument()
  })
})

it('writes ticks as short as the span allows', () => {
  const noon = new Date(2026, 0, 5, 12, 30).getTime()
  expect(formatTimeTick(noon, 3_600_000)).toBe('12:30')
  expect(formatTimeTick(new Date(2026, 0, 5).getTime(), 86_400_000)).toBe('5 Jan')
  expect(formatTimeTick(noon, 400 * 86_400_000)).toBe('Jan 2026')
})
