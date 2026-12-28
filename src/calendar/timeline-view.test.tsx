import { act, createEvent, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationProvider, type NavigationAdapter } from '../navigation/adapter.js'
import { createTheme, ThemeProvider } from '../theme/index.js'
import { TimelineView, type TimelineRow, type TimelineViewProps } from './timeline-view.js'
import type { TimelineEvent } from './timeline.js'

const HOUR = 3_600_000
const START = Date.parse('2026-01-06T00:00:00Z')
const range = { from: new Date(START), to: new Date(START + 24 * HOUR) }
const next = { from: range.to, to: new Date(START + 48 * HOUR) }
const event = (row: string, hour: number, hours = 1, more: Partial<TimelineEvent> = {}): TimelineEvent => ({ id: `${row}-${hour}`, row, title: `${row} at ${hour}`, start: START + hour * HOUR, end: START + (hour + hours) * HOUR, ...more })
const row = (id: string, more: Partial<TimelineRow> = {}): TimelineRow => ({ id, title: `Room ${id}`, ...more })

// jsdom lays nothing out: the view is 1000 px of which 176 are heads, and 452 px of which 52 are the header.
let scroll: PropertyDescriptor[] = []
const offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!
const sizes = { clientWidth: 1000, clientHeight: 452, scrollWidth: 100_000 }
beforeEach(() => {
  vi.useFakeTimers({ now: START + 0.5 * HOUR, toFake: ['Date', 'setInterval', 'clearInterval'] })
  scroll = Object.keys(sizes).map((k) => Object.getOwnPropertyDescriptor(Element.prototype, k)!)
  for (const [k, v] of Object.entries(sizes)) Object.defineProperty(Element.prototype, k, { configurable: true, get: () => v })
  // Without a scrollbar both widths are one, also in tests that set their own.
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.clientWidth
    },
  })
})
afterEach(() => {
  Object.keys(sizes).forEach((k, i) => Object.defineProperty(Element.prototype, k, scroll[i]!))
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth)
  vi.useRealTimers()
})

const rows = [row('a'), row('b'), row('c')]
const some = [event('a', 1), event('a', 3), event('a', 6), event('b', 2, 2), event('c', 0, 1), event('c', 5, 1)]
function view(props: Partial<TimelineViewProps> = {}) {
  const all: TimelineViewProps = { label: 'Rooms', timeZone: 'UTC', rows, events: some, range, ...props }
  const { rerender } = render(<TimelineView {...all} />)
  return { again: (more: Partial<TimelineViewProps>) => rerender(<TimelineView {...all} {...more} />) }
}
const region = () => screen.getByRole('region', { name: 'Rooms' })
const get = (name: string | RegExp) => screen.getByRole('button', { name: typeof name === 'string' ? new RegExp(`^${name},`) : name })
const has = (name: string) => screen.queryByRole('button', { name: new RegExp(`^${name},`) }) !== null
const focus = (name: string) => act(() => get(name).focus())
const scrollTo = (left: number, top = 0) => {
  region().scrollLeft = left
  region().scrollTop = top
  fireEvent.scroll(region())
}
const many = Array.from({ length: 120 }, (_, i) => row(String(i + 1)))
const crowd = many.flatMap((r) => Array.from({ length: 24 }, (_, h) => event(r.id, h, 0.5)))

describe('what is drawn', () => {
  it('is only what is in view, in rows that say their place among all', () => {
    view({ rows: many, events: crowd })
    const shown = screen.getAllByRole('listitem')
    expect(shown.length).toBeLessThan(25)
    expect(shown[1]).toHaveAttribute('aria-posinset', '2')
    expect(shown[1]).toHaveAttribute('aria-setsize', '120')
    expect(within(shown[1]!).getByRole('group')).toHaveAccessibleName('Room 2, 24 events')
    expect(within(shown[1]!).getAllByRole('button').length).toBeLessThan(13)
    expect(region()).toHaveAccessibleDescription(/^120 rows, times in UTC/)
  })
  it('draws at most twice as many events as it opens with, none from the left edge', () => {
    const renderEvent = vi.fn((_: TimelineEvent, own: React.ReactNode) => own)
    view({ renderEvent, rows: many, events: crowd, showTime: new Date(START + 20 * HOUR) })
    expect(has('1 at 20')).toBe(true)
    // The window of jsdom is larger than the view, so the first draw has more rows than stay.
    expect(renderEvent.mock.calls.length).toBeLessThanOrEqual(2 * screen.getAllByRole('button').length)
    expect(renderEvent.mock.calls.filter(([e]) => Number(e.start) < START + 10 * HOUR)).toHaveLength(0)
  })
  it('keeps the page as it is while what is in a row loads, in a transition', async () => {
    let arrive = (_: string) => {}
    const loading = new Promise<string>((done) => (arrive = done))
    const Later = () => <>{React.use(loading)}</>
    function Page() {
      const [open, setOpen] = React.useState(false)
      return (
        <React.Suspense fallback={<p>Loading</p>}>
          <button type="button" onClick={() => React.startTransition(() => setOpen(true))}>
            Open
          </button>
          {open && <TimelineView label="Rooms" timeZone="UTC" rows={rows} events={some} range={range} renderEvent={() => <Later />} />}
        </React.Suspense>
      )
    }
    render(<Page />)
    await act(async () => screen.getByRole('button', { name: 'Open' }).click())
    expect(screen.queryByText('Loading')).toBeNull()
    expect(screen.queryByRole('region')).toBeNull()
    await act(async () => arrive('Ready'))
    expect(get('a at 1')).toHaveTextContent('Ready')
  })
  it('has its rows for the refs and effects of the caller as it mounts', () => {
    const seen: string[] = []
    function Page() {
      const found = React.useRef<HTMLSpanElement>(null)
      const host = React.useRef<HTMLDivElement>(null)
      React.useLayoutEffect(() => {
        seen.push(found.current?.textContent ?? 'no ref')
        host.current!.querySelector<HTMLElement>('button[tabindex="0"]')?.focus()
      }, [])
      return (
        <div ref={host}>
          <TimelineView label="Rooms" timeZone="UTC" rows={rows} events={some} range={range} renderRowHead={(r, own) => (r.id === 'a' ? <span ref={found}>{r.title}</span> : own)} />
        </div>
      )
    }
    render(<Page />)
    expect(seen).toEqual(['Room a'])
    expect(get('a at 1')).toHaveFocus()
  })
  it('has its rows on the server, and hydrates them', async () => {
    const failed = vi.fn()
    const page = <TimelineView label="Rooms" timeZone="UTC" rows={rows} events={some} range={range} />
    const host = document.body.appendChild(document.createElement('div'))
    let root: ReturnType<typeof hydrateRoot> | undefined
    // Removed also after a failure: the other tests look at the whole page.
    try {
      host.innerHTML = renderToString(page)
      expect(within(host).getByRole('button', { name: /^a at 1,/ })).toBeInTheDocument()
      root = await act(async () => hydrateRoot(host, page, { onRecoverableError: failed }))
      expect(within(host).getByRole('button', { name: /^a at 1,/ })).toBeInTheDocument()
      expect(failed).not.toHaveBeenCalled()
    } finally {
      act(() => root?.unmount())
      host.remove()
    }
  })
  it('follows the scroll', () => {
    view({ rows: many, events: crowd })
    expect(has('60 at 20')).toBe(false)
    scrollTo(20 * 120 - 100, 59 * 36)
    expect(has('60 at 20')).toBe(true)
    expect(has('60 at 2')).toBe(false)
    expect(has('2 at 1')).toBe(false)
  })
  it('leaves out events of unknown rows and outside of the range', () => {
    view({ events: [event('a', 1), event('x', 1), event('a', 30)] })
    expect(screen.getAllByRole('button')).toHaveLength(1)
  })
  it('keeps two events with one id apart', () => {
    const error = vi.spyOn(console, 'error')
    view({ events: [event('a', 1), { ...event('a', 1), title: 'twin' }, { ...event('a', 1), row: 'b', title: 'other row' }] })
    expect(screen.getAllByRole('button')).toHaveLength(3)
    focus('twin')
    expect(get('twin')).toHaveFocus()
    expect(error).not.toHaveBeenCalled()
  })
  it('says the times, and the day in a longer range', () => {
    const { again } = view()
    expect(get('a at 1')).toHaveAccessibleName('a at 1, 01:00 – 02:00')
    again({ range: { from: range.from, to: next.to } })
    expect(get('a at 1')).toHaveAccessibleName('a at 1, 01:00 – 02:00, Tue 6 Jan')
  })
  it('draws no event again when only the clock goes on', () => {
    const renderEvent = vi.fn((_: unknown, own: React.ReactNode) => own)
    view({ renderEvent })
    const line = () => document.querySelector<HTMLElement>('[data-part=now]')!.style.left
    const [calls, left] = [renderEvent.mock.calls.length, line()]
    act(() => vi.advanceTimersByTime(60_000))
    expect(line()).not.toBe(left)
    expect(renderEvent).toHaveBeenCalledTimes(calls)
  })
  it('draws no event again for a short scroll', () => {
    const renderEvent = vi.fn((_: unknown, own: React.ReactNode) => own)
    view({ renderEvent, rows: many, events: crowd })
    scrollTo(300, 300)
    const calls = renderEvent.mock.calls.length
    scrollTo(330, 350)
    expect(renderEvent).toHaveBeenCalledTimes(calls)
  })
})

describe('the keyboard', () => {
  const press = (keys: string) => userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).keyboard(keys)
  it('has one event in the Tab order', async () => {
    view()
    const stops = () => screen.getAllByRole('button').filter((b) => b.tabIndex === 0)
    expect(stops()).toEqual([get('a at 1')])
    focus('b at 2')
    expect(stops()).toEqual([get('b at 2')])
  })
  it.each([
    ['a at 3', '{ArrowLeft}', 'a at 1'],
    ['a at 3', '{ArrowRight}', 'a at 6'],
    ['a at 1', '{ArrowLeft}', 'a at 1'],
    ['a at 6', '{ArrowRight}', 'a at 6'],
    ['a at 6', '{Home}', 'a at 1'],
    ['a at 1', '{End}', 'a at 6'],
    ['a at 1', '{Control>}{End}{/Control}', 'c at 5'],
    ['c at 5', '{Control>}{Home}{/Control}', 'a at 1'],
    ['c at 5', '{ArrowUp}', 'b at 2'],
    ['a at 6', '{ArrowUp}', 'a at 6'],
    // The time is kept over a row that has nothing near it.
    ['a at 6', '{ArrowDown}{ArrowDown}', 'c at 5'],
    ['a at 1', '{ArrowDown}{ArrowDown}', 'c at 0'],
  ])('from %s with %s to %s', async (from, keys, to) => {
    view()
    focus(from)
    await press(keys)
    expect(get(to)).toHaveFocus()
  })
  it('skips rows without events', async () => {
    view({ events: [event('a', 1), event('c', 5)] })
    focus('a at 1')
    await press('{ArrowDown}')
    expect(get('c at 5')).toHaveFocus()
  })
  it('goes to the last of 120 rows and back', async () => {
    view({ rows: many, events: crowd })
    focus('1 at 0')
    await press('{Control>}{End}{/Control}')
    expect(get('120 at 23')).toHaveFocus()
    expect(region().scrollTop).toBe(120 * 36 - 400)
    expect(has('119 at 22')).toBe(true)
    await press('{Control>}{Home}{/Control}')
    expect(get('1 at 0')).toHaveFocus()
    expect(region().scrollTop).toBe(0)
  })
  it('keeps the event with the focus while it is scrolled away, at its place in the order', () => {
    view({ rows: many, events: crowd })
    focus('2 at 3')
    const el = get('2 at 3')
    scrollTo(1500, 0)
    expect(el).toHaveFocus()
    const names = within(screen.getAllByRole('listitem')[1]!).getAllByRole('button').map((b) => b.getAttribute('aria-label')!.split(',')[0])
    expect(names.slice(0, 2)).toEqual(['2 at 3', '2 at 11'])
    scrollTo(1500, 3000)
    expect(el).toHaveFocus()
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-posinset', '2')
  })
  it.each([
    ['the button for more', /^\+1 more in Room 3$/, {}],
    ['a link of renderRowHead', /^About Room 3$/, { renderRowHead: (r: TimelineRow) => <a href="#about">About {r.title}</a> }],
  ] as [string, RegExp, Partial<TimelineViewProps>][])('keeps %s with the focus while its row is scrolled away', async (_, name, props) => {
    // Overlaps the event at 1, and is not on yet at 00:30.
    view({ rows: many, events: [...crowd, event('3', 0.6, 0.6)], rowHeight: 40, ...props })
    const el = screen.getByRole(props.renderRowHead ? 'link' : 'button', { name })
    act(() => el.focus())
    scrollTo(0, 3000)
    expect(el).toHaveFocus()
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-posinset', '3')
    // Once the focus is elsewhere, the row goes.
    await act(async () => el.blur())
    scrollTo(0, 3100)
    expect(el).not.toBeInTheDocument()
  })
  it('always leaves an event to tab to, also where none is in view', () => {
    view({ rows: many, events: [event('1', 1)] })
    scrollTo(1500, 3000)
    expect(get('1 at 1').tabIndex).toBe(0)
  })
  it('keeps the focus over a refetch, and gives it to the view when its event is gone', () => {
    const { again } = view()
    focus('a at 3')
    const el = get('a at 3')
    again({ events: some.map((e) => ({ ...e })) })
    expect(el).toHaveFocus()
    again({ events: some.filter((e) => e.id !== 'a-3') })
    expect(region()).toHaveFocus()
  })
  it('gives the focus to the view when the row with it in its head is removed', () => {
    const { again } = view({ events: [...some, event('a', 1.2)], rowHeight: 40 })
    act(() => screen.getByRole('button', { name: /more in Room a$/ }).focus())
    again({ rows: rows.slice(1) })
    expect(region()).toHaveFocus()
  })
  it('does not take the focus from elsewhere when a row whose head had it is removed', async () => {
    const { again } = view({ events: [...some, event('a', 1.2)], rowHeight: 40 })
    const more = screen.getByRole('button', { name: /more in Room a$/ })
    act(() => more.focus())
    await act(async () => more.blur())
    again({ rows: rows.slice(1) })
    expect(document.body).toHaveFocus()
  })
  it('does not take the focus from elsewhere', async () => {
    const { again } = view()
    focus('a at 3')
    await act(async () => get('a at 3').blur())
    again({ events: [] })
    expect(document.body).toHaveFocus()
  })
})

describe('selecting', () => {
  it('tells which event, by click and by key', async () => {
    const onSelectEvent = vi.fn()
    view({ onSelectEvent, selected: 'a-3' })
    fireEvent.click(get('a at 1'))
    expect(onSelectEvent).toHaveBeenLastCalledWith(some[0])
    focus('b at 2')
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    await user.keyboard('{Enter}')
    await user.keyboard(' ')
    expect(onSelectEvent).toHaveBeenCalledTimes(3)
    expect(get('a at 3')).toHaveAttribute('aria-current', 'true')
  })
  const to = '/rooms/a?event=1'
  const navigated = vi.fn()
  const adapter: NavigationAdapter = {
    // As a router does: it takes over plain clicks that nobody else took.
    Link: ({ to, exact: _, onClick, ...p }) => (
      // eslint-disable-next-line jsx-a11y/anchor-has-content -- children come with the props
      <a
        {...p}
        href={to}
        onClick={(e) => {
          onClick?.(e)
          if (e.defaultPrevented || e.ctrlKey) return
          e.preventDefault()
          navigated(to)
        }}
      />
    ),
    navigate: () => {},
    usePathname: () => '/rooms/a',
  }
  const links = (onSelectEvent?: () => void) => {
    navigated.mockClear()
    render(
      <NavigationProvider adapter={adapter}>
        <TimelineView label="Rooms" timeZone="UTC" rows={rows} events={[event('a', 1, 1, { to })]} range={range} onSelectEvent={onSelectEvent} />
      </NavigationProvider>,
    )
    return screen.getByRole('link', { name: /^a at 1,/ })
  }
  it('makes an event with an address a link of the application', () => {
    const link = links()
    expect(link).toHaveAttribute('href', to)
    fireEvent.click(link)
    expect(navigated).toHaveBeenCalledWith(to)
  })
  it('stays on the page with onSelectEvent, but leaves a click for a new tab to the browser', async () => {
    const onSelectEvent = vi.fn()
    const link = links(onSelectEvent)
    const click = createEvent.click(link)
    fireEvent(link, click)
    expect(click.defaultPrevented).toBe(true)
    expect(onSelectEvent).toHaveBeenCalledTimes(1)
    act(() => link.focus())
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).keyboard(' ')
    expect(onSelectEvent).toHaveBeenCalledTimes(2)
    const other = createEvent.click(link, { ctrlKey: true })
    fireEvent(link, other)
    expect(other.defaultPrevented).toBe(false)
    expect(onSelectEvent).toHaveBeenCalledTimes(2)
    expect(navigated).not.toHaveBeenCalled()
  })
})

describe('rows', () => {
  const heights = () => screen.getAllByRole('listitem').map((r) => r.style.height)
  const overlap = [event('a', 1, 2), event('a', 2, 2), event('a', 2.5, 2), event('b', 1)]
  it('grow by the events that overlap', () => {
    view({ events: overlap })
    expect(heights()).toEqual(['100px', '36px', '36px'])
  })
  it('of a fixed height share it, and count what does not fit', () => {
    view({ events: overlap, rowHeight: 60 })
    expect(heights()).toEqual(['60px', '60px', '60px'])
    expect([has('a at 1'), has('a at 2'), has('a at 2.5')]).toEqual([true, true, false])
    fireEvent.click(get(/^\+1 more in Room a$/))
    expect(has('a at 2.5')).toBe(true)
    expect(heights()).toEqual(['100px', '60px', '60px'])
    focus('a at 2.5')
    fireEvent.click(get(/^Less of Room a$/))
    expect(has('a at 2.5')).toBe(false)
    expect(heights()[0]).toBe('60px')
  })
  it('keep one lane over a tolerated overlap, with the true times', () => {
    const close = [event('a', 1), event('a', 2 - 1 / 60, 1, { id: 'next', title: 'after' })]
    const { again } = view({ events: close, rowHeight: 40 })
    expect(screen.getByRole('button', { name: /^\+1 more in Room a$/ })).toBeInTheDocument()
    again({ tolerance: 1 })
    expect(screen.queryByRole('button', { name: /more in Room a$/ })).toBeNull()
    expect(get('a at 1')).toHaveAccessibleName('a at 1, 01:00 – 02:00')
    expect(parseFloat(get('a at 1').style.width)).toBeCloseTo(118)
  })
  it('of a fixed height open for the keyboard', async () => {
    view({ events: overlap, rowHeight: 40 })
    focus('a at 1')
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).keyboard('{End}')
    expect(get('a at 2.5')).toHaveFocus()
  })
  it('without events say so in their own words', () => {
    view({ rows: [row('a', { empty: 'No schedule for this day' }), row('b', { empty: 'Closed' }), row('c')], events: [event('b', 1)] })
    expect(within(screen.getByRole('group', { name: 'Room a, no events' })).getByText('No schedule for this day')).toBeInTheDocument()
    expect(screen.queryByText('Closed')).toBeNull()
  })
  it('that grow above the view do not move what is in it', () => {
    const { again } = view({ rows: many, events: crowd })
    scrollTo(0, 720)
    again({ events: [...crowd, event('3', 1, 3), event('3', 1.2, 3)] })
    expect(region().scrollTop).toBe(720 + 64)
    // At the top people see what is new there.
    scrollTo(0, 0)
    again({ events: crowd })
    expect(region().scrollTop).toBe(0)
  })
})

describe('the position', () => {
  // The 824 px beside the heads show an eighth of what was before.
  const left = (hour: number, width = 120) => Math.max(0, hour * width - 824 / 8)
  it('starts at now, or at the start of a range without it', () => {
    vi.setSystemTime(START + 9 * HOUR)
    const { again } = view()
    expect(region().scrollLeft).toBe(left(9))
    again({ range: next })
    expect(region().scrollLeft).toBe(0)
  })
  it('starts at a given time, and goes to another one', () => {
    const { again } = view({ showTime: new Date(START + 12 * HOUR) })
    expect(region().scrollLeft).toBe(left(12))
    again({ showTime: new Date(START + 6 * HOUR) })
    expect(region().scrollLeft).toBe(left(6))
  })
  const moved = (by: number, end = by) => ({ from: new Date(START + by), to: new Date(START + 48 * HOUR + end) })
  it.each([
    ['moves by a minute', moved(HOUR / 60), 3000 - 2],
    ['gets a later end', moved(0, HOUR), 3000],
  ])('keeps the time at the left edge when the range %s', (_, to, at) => {
    const { again } = view({ range: moved(0) })
    scrollTo(3000)
    again({ range: to })
    expect(region().scrollLeft).toBe(at)
  })
  it('keeps the time at the left edge from a day to its week', () => {
    const day = (d: number) => new Date(START + d * 24 * HOUR)
    // A Thursday of a later week, at 10:00.
    const { again } = view({ range: { from: day(9), to: day(10) } })
    scrollTo(10 * 120)
    again({ range: { from: day(6), to: day(13) }, hourWidth: 40 })
    expect(region().scrollLeft).toBe((3 * 24 + 10) * 40)
  })
  it('stays at the start of a moving range that is read at its very beginning', () => {
    vi.setSystemTime(START + 24 * HOUR)
    const { again } = view({ range: moved(0) })
    scrollTo(0)
    for (const by of [HOUR / 60, HOUR]) {
      again({ range: moved(by) })
      expect(region().scrollLeft).toBe(0)
    }
  })
  // Now is Tuesday 09:00 of the week that is read at Thursday.
  it.each([
    ['its Monday at its start', 0, () => 0],
    ['today at now', 1, () => left(9)],
  ])('opens a day of a week: %s', (_, d, at) => {
    const day = (n: number) => new Date(START + n * 24 * HOUR)
    vi.setSystemTime(START + 33 * HOUR)
    const { again } = view({ range: { from: day(0), to: day(7) }, hourWidth: 40 })
    scrollTo((3 * 24 + 10) * 40)
    again({ range: { from: day(d), to: day(d + 1) }, hourWidth: 120 })
    expect(region().scrollLeft).toBe(at())
  })
  it('starts as at first when the range got shorter', () => {
    vi.setSystemTime(START + 9 * HOUR)
    const { again } = view({ range: moved(0) })
    scrollTo(40 * 120)
    again({ range: { from: range.from, to: new Date(START + 30 * HOUR) } })
    expect(region().scrollLeft).toBe(left(9))
  })
  it('starts another day at its beginning', () => {
    const { again } = view()
    scrollTo(1200)
    again({ range: next })
    expect(region().scrollLeft).toBe(0)
  })
  it('does not drift with a range that moves often, in a browser that keeps whole pixels', () => {
    const { again } = view({ range: moved(0), hourWidth: 40 })
    let x = 0
    Object.defineProperty(region(), 'scrollLeft', { configurable: true, get: () => x, set: (v: number) => (x = Math.floor(v)) })
    scrollTo(1000)
    // A minute is two thirds of a pixel.
    for (let n = 1; n <= 60; n++) again({ range: moved((n * HOUR) / 60) })
    expect(Math.abs(x - (1000 - 40))).toBeLessThanOrEqual(1)
  })
  // Writing a position ends a scroll that is running, so a range that moves every second must not.
  it('writes no position for a move of less than a pixel, and does not drift', () => {
    const { again } = view({ range: moved(0) })
    let x = 0
    const write = vi.fn((v: number) => void (x = v))
    Object.defineProperty(region(), 'scrollLeft', { configurable: true, get: () => x, set: write })
    scrollTo(3000)
    write.mockClear()
    // A second is a thirtieth of a pixel.
    for (let n = 1; n <= 20; n++) again({ range: moved(n * 1000) })
    expect(write).not.toHaveBeenCalled()
    for (let n = 21; n <= 600; n++) again({ range: moved(n * 1000) })
    // Ten minutes are 20 px.
    expect(write.mock.calls.length).toBeLessThanOrEqual(20)
    expect(Math.abs(x - (3000 - 20))).toBeLessThanOrEqual(1)
  })
  it('does not scroll again for showTime written inline', () => {
    const { again } = view({ showTime: new Date(START + 12 * HOUR) })
    scrollTo(300)
    again({ showTime: new Date(START + 12 * HOUR), events: [...some] })
    expect(region().scrollLeft).toBe(300)
    again({ showTime: new Date(START + 12 * HOUR), range: { from: range.from, to: next.to } })
    expect(region().scrollLeft).toBe(300)
    again({ showTime: new Date(START + 13 * HOUR) })
    expect(region().scrollLeft).toBe(left(13))
  })
  it('stays where people scrolled while other props change', () => {
    const showTime = new Date(START + 12 * HOUR)
    const { again } = view({ showTime })
    scrollTo(300)
    again({ showTime, range: { ...range }, events: [...some], busy: true })
    expect(region().scrollLeft).toBe(300)
    expect(region()).toHaveAttribute('aria-busy', 'true')
  })
  it('keeps the time an eighth from the left over a zoom', () => {
    const { again } = view()
    scrollTo(1200 - 824 / 8)
    again({ hourWidth: 240 })
    expect(region().scrollLeft).toBe(2400 - 824 / 8)
  })

  // As a phone that is turned: 1000 px wide and 700 px, of which 176 are heads.
  describe('keeps the time an eighth from the left over another width', () => {
    // Not under 640 px, where the heads get narrow.
    let width = 1000
    beforeEach(() => {
      width = 1000
      Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => width })
    })
    type Again = ReturnType<typeof view>['again']
    const zoom = (again: Again, hourWidth: number) => again({ hourWidth })
    // jsdom tells nobody about a size: the view reads it at a scroll.
    const resize = (to: number) => {
      width = to
      fireEvent.scroll(region())
    }
    /** The hours from the start of the range to an eighth from the left. */
    const eighth = (hourWidth: number) => (region().scrollLeft + (width - 176) / 8) / hourWidth

    for (const first of ['the width', 'hourWidth', 'both at once'])
      it(`and zoom, however often, with ${first} first`, () => {
        const { again } = view({ hourWidth: 180 })
        scrollTo(1000)
        const at = eighth(180)
        const turn = (w: number, h: number) => {
          if (first === 'both at once') {
            width = w
            return zoom(again, h)
          }
          if (first === 'the width') resize(w)
          zoom(again, h)
          if (first === 'hourWidth') resize(w)
        }
        for (let n = 0; n < 3; n++) {
          turn(700, 240)
          expect(eighth(240)).toBeCloseTo(at)
          turn(1000, 180)
          expect(region().scrollLeft).toBeCloseTo(1000)
        }
      })

    it('without a zoom, and a view at the start of its range stays there', () => {
      view({ range: next })
      scrollTo(1000)
      resize(700)
      expect(region().scrollLeft).toBe(1000 + 824 / 8 - 524 / 8)
      scrollTo(0)
      resize(1000)
      expect(region().scrollLeft).toBe(0)
    })

    it('from the start of its range, and back to it', () => {
      const { again } = view({ range: next, hourWidth: 180 })
      for (let n = 0; n < 2; n++) {
        zoom(again, 240)
        resize(700)
        expect(eighth(240)).toBeCloseTo(824 / 8 / 180)
        zoom(again, 180)
        resize(1000)
        expect(region().scrollLeft).toBe(0)
      }
    })

    it('but not against a position that was set as the width changed', () => {
      view()
      scrollTo(1000)
      width = 700
      scrollTo(2200)
      expect(region().scrollLeft).toBe(2200)
      // From then on that is the place that comes back.
      act(() => region().dispatchEvent(new Event('scroll')))
      resize(1000)
      resize(700)
      expect(region().scrollLeft).toBe(2200)
    })

    it('but not against a key press that has moved it back, before the browser shows the scroll', () => {
      view()
      // At the very end, where a move back of a pixel is not read as the reader's.
      scrollTo(99_000)
      fireEvent.keyDown(region(), { key: 'ArrowLeft' })
      region().scrollLeft = 98_999
      resize(700)
      expect(region().scrollLeft).toBe(98_999)
    })

    it('but not against Enter on an event, which opens it and is no scroll', () => {
      view()
      scrollTo(300)
      focus('a at 3')
      fireEvent.keyDown(get('a at 3'), { key: 'Enter' })
      resize(700)
      expect(region().scrollLeft).toBe(300 + 824 / 8 - 524 / 8)
    })

    it('but not against a scroll that goes on', () => {
      view()
      let x = 0
      const write = vi.fn((v: number) => void (x = v))
      Object.defineProperty(region(), 'scrollLeft', { configurable: true, get: () => x, set: write })
      scrollTo(1000)
      write.mockClear()
      // A scroll that has moved twice, and a width that changes between two of its steps.
      scrollTo(1100)
      scrollTo(1200)
      write.mockClear()
      resize(700)
      expect(write).not.toHaveBeenCalled()
      scrollTo(1300)
      resize(800)
      expect(region().scrollLeft).toBe(1300)
    })

    it('with another range in the same draw', () => {
      const days = { from: range.from, to: next.to }
      const later = { from: new Date(START + HOUR), to: next.to }
      const { again } = view({ range: days, hourWidth: 180 })
      scrollTo(1000)
      const at = eighth(180)
      for (let n = 0; n < 3; n++) {
        width = 700
        again({ range: later, hourWidth: 240 })
        expect(eighth(240)).toBeCloseTo(at - 1)
        width = 1000
        again({ range: days, hourWidth: 180 })
        expect(region().scrollLeft).toBeCloseTo(1000)
      }
    })
  })

  it('keeps the time of a hidden view whose range changes', () => {
    let width = 1000
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => width })
    const moved = (hours: number) => ({ from: new Date(START + hours * HOUR), to: new Date(START + 48 * HOUR) })
    const { again } = view({ range: moved(0) })
    let x = 0
    // Hidden, a view has no position. Shown again, the browser has its old one.
    Object.defineProperty(region(), 'scrollLeft', { configurable: true, get: () => (width ? x : 0), set: (v: number) => void (width && (x = v)) })
    scrollTo(2500)
    width = 0
    fireEvent.scroll(region())
    again({ range: moved(2) })
    width = 1000
    fireEvent.scroll(region())
    expect(region().scrollLeft).toBe(2500 - 2 * 120)
  })
})

describe('customizing', () => {
  it('has parts, theme classes and a ref', () => {
    const ref = React.createRef<HTMLDivElement>()
    const theme = createTheme({ name: 't', components: { TimelineView: { classNames: { rowHead: 'from-theme' } } } })
    render(
      <ThemeProvider theme={theme} storage={false}>
        <TimelineView ref={ref} className="mine" classNames={{ event: 'own-event' }} slotProps={{ event: { 'data-x': 1 } }} label="Rooms" timeZone="UTC" rows={rows} events={some} range={range} renderRowHead={(r, own) => <>{own} no. {r.id}</>} renderEvent={(e) => <i>{e.id}</i>} />
      </ThemeProvider>,
    )
    expect(ref.current).toBe(region())
    expect(region()).toHaveClass('mine')
    expect(get('a at 1')).toHaveClass('own-event')
    expect(get('a at 1')).toHaveAttribute('data-x', '1')
    expect(get('a at 1')).toHaveTextContent('a-1')
    expect(document.querySelector('[data-part=rowHead]')).toHaveClass('from-theme')
    expect(document.querySelector('[data-part=rowHead]')).toHaveTextContent('Room a no. a')
  })
})

describe('names and classes of an event', () => {
  it('takes eventLabel for the name and tooltip, with the usual one to add to, and a class', () => {
    view({ events: [event('a', 1, 1, { status: 'cancelled', className: 'kind-x' })], eventLabel: (e, own) => `${own}, for ${e.row}` })
    const name = 'a at 1, 01:00 – 02:00, cancelled, for a'
    expect(get('a at 1')).toHaveAccessibleName(name)
    expect(get('a at 1')).toHaveAttribute('title', name)
    expect(get('a at 1')).toHaveClass('kind-x', 'absolute')
  })
})

describe('the text of an event', () => {
  // jsdom does not tell how the focus arrived.
  const arrives = (byKeyboard: boolean) => {
    const real = Element.prototype.matches
    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector) {
      return selector === ':focus-visible' ? byKeyboard : real.call(this, selector)
    })
  }
  afterEach(() => void vi.restoreAllMocks())
  // Hidden too: with nothing laid out, its event counts as scrolled out of view.
  const tooltip = () => screen.queryByRole('tooltip', { hidden: true })

  it('is shown when the keyboard brings the focus, until Escape or the focus leaves', async () => {
    arrives(true)
    view()
    await act(async () => get('a at 1').focus())
    expect(tooltip()).toHaveTextContent('a at 1, 01:00 – 02:00')
    await act(async () => void fireEvent.keyDown(get('a at 1'), { key: 'Escape' }))
    expect(tooltip()).toBeNull()
    expect(get('a at 1')).toHaveFocus()
    await act(async () => get('a at 3').focus())
    expect(tooltip()).toHaveTextContent('a at 3')
    await act(async () => get('a at 3').blur())
    expect(tooltip()).toBeNull()
  })
  it('takes the place of the browser’s own, also on a touch screen', async () => {
    arrives(true)
    view()
    const name = get('a at 1').getAttribute('title')
    await act(async () => get('a at 1').focus())
    expect(get('a at 1')).not.toHaveAttribute('title')
    expect(get('a at 1')).toHaveAttribute('aria-label', name)
    // Unlike a Tooltip, which touch never opens.
    expect(document.querySelector('[data-radix-popper-content-wrapper] > *')).toHaveClass('pointer-coarse:flex')
  })
  it('does not come back with an event that was removed', async () => {
    arrives(true)
    const { again } = view()
    await act(async () => get('a at 1').focus())
    await act(async () => again({ events: some.slice(1) }))
    await act(async () => again({ events: some }))
    expect(tooltip()).toBeNull()
  })
  it('is left to the browser after a click', async () => {
    arrives(false)
    view()
    await act(async () => get('a at 1').focus())
    expect(tooltip()).toBeNull()
  })
})

describe('thin events and narrow views', () => {
  it('draws the edge of an event under 6 px no wider than the event', () => {
    // 4 px of room before the next one.
    view({ events: [event('a', 1, 0.01, { title: 'thin' }), event('a', 1 + 4 / 120, 1)] })
    expect(parseFloat(get('thin').style.width)).toBeCloseTo(4)
    expect(get('thin').style.borderLeftWidth).toBe('3px')
    expect(get('thin').style.borderRightWidth).toBe('0px')
  })
  it('widens narrow heads by the button for more, only when a row has one', () => {
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => 390 })
    const head = () => document.querySelector<HTMLElement>('[data-part=rowHead]')!.style.width
    const { again } = view({ rowHeight: 34 })
    expect(head()).toBe('96px')
    again({ events: [event('a', 1), event('a', 1.5)] })
    expect(head()).toBe('124px')
  })
})

describe('rows of one height', () => {
  const two = [event('a', 0, 0.75, { title: 'first' }), event('a', 0.25, 4, { title: 'on' })]
  const height = () => screen.getAllByRole('listitem')[0]!.style.height
  const later = () => act(async () => void vi.advanceTimersByTime(30 * 60_000))

  it('shows an event that is on now before others, also when that changes', () => {
    view({ events: two, rowHeight: 34 })
    expect([has('first'), has('on')]).toEqual([true, false])
    act(() => vi.advanceTimersByTime(30 * 60_000))
    expect([has('first'), has('on')]).toEqual([false, true])
    expect(screen.getByRole('button', { name: '+1 more in Room a' })).toBeInTheDocument()
  })
  it('does not grow with time for an event that had the focus', async () => {
    view({ events: two, rowHeight: 34 })
    await act(async () => get('first').focus())
    await act(async () => get('first').blur())
    await later()
    expect(height()).toBe('34px')
    expect(has('first')).toBe(false)
    expect(get('on')).toHaveAttribute('tabindex', '0')
  })
  it('grows with time for the event that has the focus, and stays so when the focus leaves', async () => {
    view({ events: two, rowHeight: 34 })
    await act(async () => get('first').focus())
    await later()
    expect(height()).not.toBe('34px')
    expect(get('first')).toHaveFocus()
    await act(async () => get('first').blur())
    expect(height()).not.toBe('34px')
    expect(has('first')).toBe(true)
  })
  it('closes by "Less" while the event still has the focus', async () => {
    view({ events: two, rowHeight: 34 })
    await act(async () => get('first').focus())
    await later()
    fireEvent.click(screen.getByRole('button', { name: 'Less of Room a' }))
    expect(height()).toBe('34px')
  })
  it('closes by "Less" also when pressing it takes the focus from the event', async () => {
    view({ events: two, rowHeight: 34 })
    await act(async () => get('first').focus())
    await later()
    const less = screen.getByRole('button', { name: 'Less of Room a' })
    fireEvent.mouseDown(less)
    await act(async () => less.focus())
    fireEvent.click(less)
    expect(height()).toBe('34px')
  })
  it('puts a shown event in the Tab order when none is in view', () => {
    // Now the second is shown and the first, earlier by start, is not.
    vi.setSystemTime(START + HOUR)
    view({ events: two, rowHeight: 34 })
    scrollTo(2000)
    expect(get('on')).toHaveAttribute('tabindex', '0')
    expect(has('first')).toBe(false)
  })
})

describe('following the clock', () => {
  // The 824 px beside the heads show an eighth of what was before.
  const left = (hours: number, width = 120) => hours * width - 824 / 8
  const at = (hours: number) => new Date(START + hours * HOUR)
  const days = { from: range.from, to: next.to }
  const onFollowChange = vi.fn()
  beforeEach(() => {
    onFollowChange.mockClear()
    vi.setSystemTime(at(9))
  })
  /** Time passes, and the clock of the view ticks. */
  const until = (hours: number) =>
    act(() => {
      vi.setSystemTime(START + hours * HOUR - 30_000)
      vi.advanceTimersByTime(30_000)
    })
  /** A view whose application keeps `follow` as it is told. */
  function following(props: Partial<TimelineViewProps> = {}, strict = false) {
    let given: Partial<TimelineViewProps> = { range: days, follow: true, ...props }
    let set: (more: Partial<TimelineViewProps>) => void
    function App() {
      const [state, setState] = React.useState(given)
      set = (more) => setState((old) => (given = { ...old, ...more }))
      return (
        <TimelineView
          label="Rooms"
          timeZone="UTC"
          rows={rows}
          events={some}
          range={days}
          {...state}
          onFollowChange={(follow) => {
            onFollowChange(follow)
            set({ follow })
          }}
        />
      )
    }
    render(<App />, strict ? { wrapper: React.StrictMode } : undefined)
    return { again: (more: Partial<TimelineViewProps>) => act(() => set(more)) }
  }

  it('keeps now where it opens as the clock goes on', () => {
    following()
    expect(region().scrollLeft).toBe(left(9))
    until(10)
    expect(region().scrollLeft).toBe(left(10))
    fireEvent.scroll(region())
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it('goes on over midnight into a new range', () => {
    vi.setSystemTime(at(23.5))
    const { again } = following({ range })
    until(24.25)
    again({ range: next })
    expect(region().scrollLeft).toBe(Math.max(0, left(0.25)))
    until(27)
    expect(region().scrollLeft).toBe(left(3))
  })
  it('keeps showTime, not the clock, where there is one', () => {
    following({ showTime: at(12) })
    until(11)
    expect(region().scrollLeft).toBe(left(12))
  })
  it.each([false, true])('stops when the reader moves the view, and says so once (StrictMode: %s)', (strict) => {
    const { again } = following({ hourWidth: 120 }, strict)
    scrollTo(3000)
    scrollTo(3100)
    scrollTo(3200)
    expect(onFollowChange.mock.calls).toEqual([[false]])
    until(10)
    expect(region().scrollLeft).toBe(3200)
    again({ showTime: at(2) })
    expect(region().scrollLeft).toBe(3200)
    // The time at the left edge stays while the range has it.
    again({ range: { from: at(1), to: days.to } })
    expect(region().scrollLeft).toBe(3200 - 120)
    expect(onFollowChange).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['later', { from: at(48), to: at(72) }, 0],
    // The browser cuts this to the end.
    ['earlier', { from: at(-48), to: at(-24) }, 24 * 120],
  ])('shows the nearest time of a %s range that does not have it, not now', (_, to, position) => {
    const { again } = following({ range })
    scrollTo(1200)
    vi.setSystemTime(to.from.getTime() + 9 * HOUR)
    again({ range: to })
    expect(region().scrollLeft).toBe(position)
  })
  it('goes back and follows again with follow', () => {
    const { again } = following()
    scrollTo(3000)
    again({ follow: true })
    expect(region().scrollLeft).toBe(left(9))
    until(10)
    expect(region().scrollLeft).toBe(left(10))
    scrollTo(100)
    expect(onFollowChange).toHaveBeenCalledTimes(2)
  })
  it.each([
    ['the reader had moved it', true],
    ['it still followed', false],
  ])('goes to the time of another day given with follow and the range at once, when %s', (_, scrolled) => {
    const { again } = following({ range, showTime: at(8) })
    if (scrolled) scrollTo(2000)
    again({ follow: true, range: next, showTime: at(24 + 14) })
    expect(region().scrollLeft).toBe(left(14))
    until(10)
    expect(region().scrollLeft).toBe(left(14))
  })
  it('counts the next move when follow is true again before the range with now is there', () => {
    const { again } = following({ range: next, showTime: at(24 + 8) })
    vi.setSystemTime(at(9))
    scrollTo(2000)
    again({ follow: true, showTime: undefined })
    // Neither the clock nor up and down takes the old position for a new move.
    until(10)
    scrollTo(2000, 10)
    expect(onFollowChange).toHaveBeenCalledTimes(1)
    scrollTo(1500, 10)
    expect(onFollowChange).toHaveBeenCalledTimes(2)
    // It does not follow now, so the other range does not take it to now.
    again({ range })
    expect(region().scrollLeft).toBe(24 * 120)
  })
  it('goes to now when the range with it arrives after follow', () => {
    const { again } = following({ range: next, showTime: at(24 + 8) })
    scrollTo(2000)
    again({ follow: true, showTime: undefined })
    again({ range })
    expect(region().scrollLeft).toBe(left(9))
    expect(onFollowChange).toHaveBeenCalledTimes(1)
  })
  it('opens at showTime without following, and then leaves the position alone', () => {
    const { again } = following({ follow: false, showTime: at(12) })
    expect(region().scrollLeft).toBe(left(12))
    again({ showTime: at(6) })
    until(10)
    expect(region().scrollLeft).toBe(left(12))
  })
  it('opens at now without following', () => {
    following({ follow: false })
    expect(region().scrollLeft).toBe(left(9))
  })
  it('keeps it itself with defaultFollow', () => {
    const changed = vi.fn()
    const { again } = view({ range: days, defaultFollow: true, onFollowChange: changed })
    until(10)
    expect(region().scrollLeft).toBe(left(10))
    scrollTo(3000)
    until(11)
    again({ showTime: at(2) })
    expect(region().scrollLeft).toBe(3000)
    expect(changed.mock.calls).toEqual([[false]])
  })
  it('keeps the time where it opens over a zoom', () => {
    const { again } = following()
    again({ hourWidth: 40 })
    expect(region().scrollLeft).toBe(left(9, 40))
    fireEvent.scroll(region())
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it('does not write over a move that the browser has not told about yet', () => {
    following()
    region().scrollLeft = 3000
    until(10)
    expect(region().scrollLeft).toBe(3000)
    expect(onFollowChange.mock.calls).toEqual([[false]])
  })
  it('takes another program that moves it for the reader, but not one that names the same place', () => {
    following()
    scrollTo(left(9) + 0.6)
    until(10)
    expect(onFollowChange).not.toHaveBeenCalled()
    expect(region().scrollLeft).toBe(left(10))
    scrollTo(0)
    expect(onFollowChange.mock.calls).toEqual([[false]])
  })
  it('goes on following up and down', () => {
    following({ rows: many, events: crowd, range })
    scrollTo(left(9), 3000)
    until(10)
    expect(region().scrollLeft).toBe(left(10))
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it('does not take a position that the browser cut for a move', () => {
    following({ showTime: at(47) })
    const content = 176 + 48 * 120
    Object.defineProperty(region(), 'scrollWidth', { configurable: true, value: content })
    scrollTo(content - 1000)
    expect(onFollowChange).not.toHaveBeenCalled()
    scrollTo(content - 1100)
    expect(onFollowChange).toHaveBeenCalled()
  })
  it('without follow goes to another showTime after a scroll, as before', () => {
    const { again } = view({ range: days })
    until(10)
    expect(region().scrollLeft).toBe(left(9))
    scrollTo(3000)
    again({ showTime: at(2) })
    expect(region().scrollLeft).toBe(left(2))
  })
})

describe('following, by hand and slightly slanted', () => {
  const onFollowChange = vi.fn()
  beforeEach(() => {
    onFollowChange.mockClear()
    vi.useFakeTimers({ now: START + 9 * HOUR, toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  })
  const start = 9 * 120 - 824 / 8
  const days = { from: range.from, to: next.to }
  const open = () => view({ range: days, rows: many, events: crowd, defaultFollow: true, onFollowChange })
  /** A step of a wheel or a finger, as a trackpad gives many in one gesture. */
  const step = (x: number, y: number, input: 'wheel' | 'touchMove' | 'script' = 'wheel') => {
    if (input !== 'script') fireEvent[input](region())
    scrollTo(region().scrollLeft + x, region().scrollTop + y)
    act(() => vi.advanceTimersByTime(16))
  }
  const rest = () => act(() => vi.advanceTimersByTime(1000))

  it.each([
    [1, 30],
    [2, 20],
    [3, 20],
    [-3, -20],
  ])('keeps following over steps of %i sideways and %i down', (x, y) => {
    open()
    if (y < 0) step(0, 1000)
    rest()
    for (let n = 0; n < 12; n++) step(x, y)
    expect(onFollowChange).not.toHaveBeenCalled()
    // Nor does what is left of the way count with the next one.
    rest()
    step(0, 30)
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it('judges each gesture on its own', () => {
    open()
    for (let gesture = 0; gesture < 5; gesture++) {
      for (let n = 0; n < 4; n++) step(1, 30)
      rest()
    }
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it.each([
    [6, 20],
    [20, 20],
    [150, 0],
    [2, 0],
  ])('stops over steps of %i sideways and %i down', (x, y) => {
    open()
    for (let n = 0; n < 12; n++) step(x, y)
    expect(onFollowChange.mock.calls).toEqual([[false]])
  })
  it('keeps following under a finger that is not quite straight', () => {
    open()
    for (let n = 0; n < 12; n++) step(1, 30, 'touchMove')
    expect(onFollowChange).not.toHaveBeenCalled()
  })
  it('takes a script that moves it both ways for a move, however long the way down', () => {
    open()
    step(0, 30)
    rest()
    step(-100, 2000, 'script')
    expect(onFollowChange.mock.calls).toEqual([[false]])
  })
  it('keeps following when the clock ticks in a slanted gesture', () => {
    open()
    for (let n = 0; n < 5; n++) step(1, 30)
    act(() => {
      vi.setSystemTime(START + 10 * HOUR - 30_000)
      vi.advanceTimersByTime(30_000)
    })
    expect(region().scrollLeft).toBe(start + 120)
    for (let n = 0; n < 5; n++) step(1, 30)
    expect(onFollowChange).not.toHaveBeenCalled()
  })
})

describe('a view that mounts hidden', () => {
  it.each([{}, { follow: false }])('opens at showTime when it is shown (%o)', (props) => {
    let width = 0
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => width })
    view({ ...props, showTime: new Date(START + 12 * HOUR) })
    width = 1000
    fireEvent.scroll(region())
    expect(region().scrollLeft).toBe(12 * 120 - 824 / 8)
  })
})

describe('on a narrow view', () => {
  it('opens with the narrow heads at once', () => {
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => 360 })
    view({ showTime: new Date(START + 12 * HOUR) })
    expect(region().scrollLeft).toBe(12 * 120 - (360 - 96) / 8)
  })
})

describe('the text of an event', () => {
  // The browser tests show the effect: a thin event at the edge counts as scrolled away without this.
  it('hangs on a box that reaches the margin of the tooltip further to the left', () => {
    const matches = Element.prototype.matches
    const visible = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string) {
      return s === ':focus-visible' || matches.call(this, s)
    })
    view()
    focus('a at 3')
    const [box, anchor] = [get('a at 3'), document.querySelector<HTMLElement>('span[aria-hidden=true].absolute')!]
    expect(parseFloat(anchor.style.left)).toBe(parseFloat(box.style.left) - 8)
    expect(parseFloat(anchor.style.width)).toBe(parseFloat(box.style.width) + 8)
    visible.mockRestore()
  })
})

describe('renderEvent', () => {
  it('gets the size of the box as drawn', () => {
    view({ renderEvent: (e, own, box) => <>{own} <span data-testid={e.id}>{`${box.width} × ${box.height}`}</span></> })
    const box = get(/^a at 1,/)
    expect(screen.getByTestId('a-1')).toHaveTextContent(`${parseFloat(box.style.width)} × ${parseFloat(box.style.height)}`)
    expect(screen.getByTestId('b-2')).toHaveTextContent('240 × 30')
  })
})
