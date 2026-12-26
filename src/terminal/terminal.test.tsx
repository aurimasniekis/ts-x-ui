import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fromRecords, indexAt, LiveTerminal, parseCast, renderTo, setTerminalWasm, terminalClock, TerminalPlayer, terminalStream, type TerminalEvent, type TerminalSink } from './index.js'

const log: string[] = []
const text = (d: string | Uint8Array) => (typeof d === 'string' ? d : new TextDecoder().decode(d))
vi.mock('ghostty-web', () => {
  const sub = () => ({ dispose: () => {} })
  class Terminal {
    rows = 24
    options = { fontSize: 13 }
    buffer = { active: { cursorY: 0 } }
    typed?: (d: string) => void
    constructor(public o: { disableStdin: boolean }) {}
    open = (el: HTMLElement) => void el.append(document.createElement('canvas'))
    write = (d: string | Uint8Array) => void log.push(text(d))
    resize = (c: number, r: number) => void log.push(`resize ${c}x${r}`)
    reset = () => void log.push('reset')
    dispose = () => void log.push('dispose')
    onData = (f: (d: string) => void) => (f('typed'), sub())
    onResize = sub
    onCursorMove = sub
    attachCustomWheelEventHandler = () => {}
  }
  return { Terminal, Ghostty: { load: () => Promise.resolve({}) } }
})
beforeEach(() => {
  log.length = 0
  setTerminalWasm('/x.wasm')
})

const records = [
  { seq: 1, t: 1_000_000, k: 'open', cols: 120, rows: 40 },
  { seq: 2, t: 1_500_000, k: 'o', d: btoa('hello') },
  { seq: 3, t: 2_000_000, k: 'gap' },
  { seq: 4, t: 9_000_000, k: 'size', cols: 100, rows: 30 },
  { seq: 5, t: 9_100_000, k: 'close', exit_code: 0, reason: 'done' },
]
const surface = { write: (d: string | Uint8Array) => void log.push(text(d)), resize: (c: number, r: number) => void log.push(`resize ${c}x${r}`), reset: () => void log.push('reset') }

describe('events', () => {
  it('come from the records of a server; gaps and the end are not drawn', () => {
    const events = fromRecords(records)
    expect(events.map((e) => e.at)).toEqual([0, 500, 1000, 8000, 8100])
    expect(renderTo(surface, events, events.length)).toEqual({ cols: 100, rows: 30, gaps: 1, truncated: false, exit: { code: 0, reason: 'done' } })
    expect(log).toEqual(['reset', 'resize 120x40', 'hello', 'resize 100x30'])
    expect([0, 499, 500, 99_999].map((t) => indexAt(events, t))).toEqual([1, 1, 2, 5])
  })
  it('come from asciinema recordings of version 2 and 3', () => {
    const out = [{ at: 0, type: 'resize', cols: 90, rows: 20 }, { at: 500, type: 'output', data: 'a' }, { at: 1500, type: 'marker', label: 'Tests' }, { at: 1750, type: 'resize', cols: 100, rows: 30 }]
    expect(parseCast('{"version":2,"width":90,"height":20}\n[0.5,"o","a"]\n[1,"i","x"]\n[1.5,"m","Tests"]\n[1.75,"r","100x30"]\n[2,"o","cut')).toEqual(out)
    expect(parseCast('{"version":3,"term":{"cols":90,"rows":20}}\n# note\n[0.5,"o","a"]\n[1,"m","Tests"]\n[0.25,"r","100x30"]\n[0.25,"x","1"]')).toEqual([...out, { at: 2000, type: 'exit', code: 1 }])
    expect(() => parseCast('hello')).toThrow(/not an asciinema recording/)
    expect(() => parseCast('{"version":1}')).toThrow(/version 1/)
    expect(() => parseCast('{"version":2}\nbroken\n[1,"o","a"]')).toThrow(/Line 2/)
  })
  it('have a clock', () => expect([0, 65_000, 3_725_000].map(terminalClock)).toEqual(['0:00', '1:05', '1:02:05']))
})

describe('TerminalPlayer', () => {
  const events: TerminalEvent[] = [{ at: 0, type: 'resize', cols: 80, rows: 24 }, { at: 100, type: 'output', data: 'one' }, { at: 120, type: 'marker', label: 'Later' }, { at: 60_000, type: 'output', data: 'two' }]
  it('shows the end first, seeks, and shortens long pauses while it plays', async () => {
    const user = userEvent.setup()
    render(<TerminalPlayer label="Build" events={events} maxIdle={50} />)
    await waitFor(() => expect(log).toContain('two'))
    expect(screen.getByText('1:00 / 1:00')).toBeInTheDocument()
    log.length = 0
    await user.click(screen.getByRole('button', { name: /Later/ }))
    expect(log).toEqual(['reset', 'resize 80x24', 'one'])
    await user.click(screen.getByRole('button', { name: 'Replay from the start' }))
    await waitFor(() => expect(log.at(-1)).toBe('two'), { timeout: 2000 })
    expect(await screen.findByRole('button', { name: 'Play' })).toBeInTheDocument()
  })
  it('says when nothing was recorded', () => {
    render(<TerminalPlayer label="Build" events={[]} />)
    expect(screen.getByText('Nothing was recorded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Play' })).toBeDisabled()
  })
})

describe('LiveTerminal', () => {
  it('draws what its source sends, starts over on a new connection and disconnects', async () => {
    let sink!: TerminalSink
    const stop = vi.fn()
    const source = (s: TerminalSink) => ((sink = s), stop)
    const { unmount } = render(<LiveTerminal label="Shell" source={source} />)
    expect(await screen.findByText('Waiting for the screen…')).toBeInTheDocument()
    await waitFor(() => expect(sink).toBeDefined())
    act(() => {
      sink.start({ cols: 100, rows: 30, skipped: true })
      sink.status('live')
      sink.push([{ at: 0, type: 'output', data: 'hi' }, { at: 1, type: 'exit', code: 2 }])
    })
    expect(log.slice(-3)).toEqual(['reset', 'resize 100x30', 'hi'])
    expect(screen.getByRole('status')).toHaveTextContent('Live · watch-only')
    expect(await screen.findByText('Exited 2')).toBeInTheDocument()
    expect(screen.getByText(/Earlier output/)).toBeInTheDocument()
    unmount()
    expect(stop).toHaveBeenCalled()
    expect(log.at(-1)).toBe('dispose')
  })
  it('passes on what is typed only when asked to', async () => {
    const typed = vi.fn()
    render(<LiveTerminal label="Shell" source={() => () => {}} onInput={typed} />)
    await waitFor(() => expect(typed).toHaveBeenCalledWith('typed'))
  })
  it('reads an event stream and asks again when it is refused', () => {
    vi.useFakeTimers()
    const made: FakeSource[] = []
    class FakeSource extends EventTarget {
      static CLOSED = 2
      readyState = 1
      constructor(public url: string) {
        super()
        made.push(this)
      }
      close = () => void (this.readyState = 2)
      send = (type: string, data: unknown) => this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }))
    }
    vi.stubGlobal('EventSource', FakeSource)
    const sink = { start: vi.fn(), push: vi.fn(), status: vi.fn() }
    const stop = terminalStream('/s')(sink)
    made[0]!.close()
    made[0]!.dispatchEvent(new Event('error'))
    expect(sink.status).toHaveBeenLastCalledWith('waiting')
    vi.advanceTimersByTime(3000)
    made[1]!.send('start', { cols: 80, rows: 24, skipped: 3 })
    made[1]!.send('records', records.slice(0, 2))
    made[1]!.send('records', records.slice(1, 3))
    expect(sink.push.mock.calls.map(([e]) => (e as TerminalEvent[]).map((x) => x.type))).toEqual([['resize', 'output'], ['gap']])
    made[1]!.send('end', null)
    expect(sink.status).toHaveBeenLastCalledWith('ended')
    stop()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
})
