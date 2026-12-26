import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BarChart, cssColor, Donut, foldOther, Gauge, Heatmap, MeterBar, niceScale, seriesColor, Sparkline } from './index.js'

describe('scales and colours', () => {
  it('rounds the axis up', () => {
    expect(niceScale(87)).toEqual({ max: 100, ticks: [0, 25, 50, 75, 100] })
    expect(niceScale(0.3).ticks).toEqual([0, 0.1, 0.2, 0.3])
    expect(niceScale(0)).toEqual({ max: 1, ticks: [0, 1] })
  })
  it('never uses a slot twice', () => {
    expect(seriesColor(7)).toBe('chart-other')
    expect(cssColor('chart-2')).toBe('var(--chart-2)')
    expect(cssColor('success')).toBe('var(--accent-success)')
    expect(cssColor('rebeccapurple')).toBe('rebeccapurple')
    const items = [5, 1, 9, 2].map((value, i) => ({ label: String(i), value }))
    expect(foldOther(items, 2)).toEqual([items[0], items[2], { label: 'Other', value: 3, color: 'chart-other' }])
  })
})

describe('BarChart', () => {
  const data = [
    { key: 'mon', label: 'Mon', title: 'Monday', value: { ok: 8, failed: 2 } },
    { key: 'tue', label: 'Tue', title: 'Tuesday', value: { ok: 4 } },
  ]
  const series = [
    { key: 'ok', label: 'Succeeded' },
    { key: 'failed', label: 'Failed', color: 'danger' },
  ]
  it('is read with the arrow keys, and opens a bar', async () => {
    const onSelect = vi.fn()
    render(<BarChart title="Runs" data={data} series={series} onSelect={onSelect} />)
    const plot = screen.getByRole('slider', { name: 'Runs' })
    plot.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(plot).toHaveAttribute('aria-valuetext', 'Monday, Succeeded 8, Failed 2')
    await userEvent.keyboard('{End}{Enter}')
    expect(onSelect).toHaveBeenCalledWith(data[1])
  })
  it('hides a series from the legend', async () => {
    render(<BarChart title="Runs" data={data} series={series} />)
    await userEvent.click(screen.getByRole('button', { name: 'Failed' }))
    screen.getByRole('slider').focus()
    await userEvent.keyboard('{Home}')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', 'Monday, Succeeded 8')
  })
  it('shows its numbers as a table', async () => {
    render(<BarChart title="Runs" data={data} series={series} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show as table' }))
    const row = within(screen.getByRole('table', { name: 'Runs' })).getByRole('row', { name: /Monday/ })
    expect(within(row).getAllByRole('cell').map((c) => c.textContent)).toEqual(['8', '2'])
  })
  it('shows loading, empty and error', () => {
    const { rerender } = render(<BarChart title="Runs" data={undefined} loading />)
    expect(screen.getByRole('figure')).toHaveAttribute('aria-busy', 'true')
    rerender(<BarChart title="Runs" data={[]} empty="No runs yet" />)
    expect(screen.getByText('No runs yet')).toBeInTheDocument()
    rerender(<BarChart title="Runs" data={undefined} error={new Error('x')} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})

it('Heatmap moves over its cells', async () => {
  render(<Heatmap label="Activity" rows={['Mon', 'Tue']} columns={['0', '1', '2']} values={[[1, 2, 3], [4, null, 6]]} />)
  const plot = screen.getByRole('slider', { name: 'Activity' })
  plot.focus()
  await userEvent.keyboard('{ArrowRight}{ArrowDown}')
  expect(plot).toHaveAttribute('aria-valuetext', 'Tue, 0: 4')
  await userEvent.keyboard('{ArrowRight}')
  expect(plot).toHaveAttribute('aria-valuetext', 'Tue, 1: –')
})

it('Donut lists every part with its share', () => {
  render(<Donut title="Models" data={[{ label: 'A', value: 3 }, { label: 'B', value: 1 }]} />)
  expect(within(screen.getByRole('list', { name: 'Models' })).getAllByRole('listitem').map((l) => l.textContent)).toEqual(['A375%', 'B125%'])
})

it('meters say their value and state', () => {
  const thresholds = [{ from: 90, color: 'danger', label: 'Almost full' }]
  render(
    <>
      <MeterBar label="Disk" value={93} thresholds={thresholds} />
      <Gauge label="Memory" value={null} />
      <Sparkline label="Requests, 3 now" values={[1, null, 2, 3]} />
    </>,
  )
  expect(screen.getByRole('meter', { name: 'Disk' })).toHaveAttribute('aria-valuetext', '93%, Almost full')
  expect(screen.getByRole('meter', { name: 'Memory' })).toHaveAttribute('aria-valuetext', 'Unknown')
  expect(screen.getByRole('img', { name: 'Requests, 3 now' })).toBeInTheDocument()
})
