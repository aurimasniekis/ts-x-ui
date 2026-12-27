import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backoffDelay, createWatch, type ChangeEvent, type EventSourceLike, type WatchState } from './watch.js'

class FakeSource implements EventSourceLike {
  static all: FakeSource[] = []
  static get last() {
    return FakeSource.all.at(-1)!
  }
  onerror: (() => void) | null = null
  closed = false
  private listeners = new Map<string, (e: MessageEvent<string>) => void>()
  constructor(readonly url: string) {
    FakeSource.all.push(this)
  }
  addEventListener(type: string, l: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, l)
  }
  emit(type: string, data: unknown = '') {
    this.listeners.get(type)?.({ data: JSON.stringify(data), lastEventId: '' } as MessageEvent<string>)
  }
  close() {
    this.closed = true
  }
}

const change = (seq: number): ChangeEvent => ({ seq, type: 'user', id: 'u1', action: 'updated' })

describe('createWatch', () => {
  let session: boolean | Error | Promise<boolean>
  let asked: number
  let states: WatchState[]
  let seen: number[]
  const onGap = vi.fn()
  let watch: ReturnType<typeof createWatch>

  beforeEach(() => {
    vi.useFakeTimers()
    FakeSource.all = []
    session = true
    asked = 0
    states = []
    seen = []
    onGap.mockReset()
    watch = createWatch({
      url: (after) => (after === undefined ? '/api/v1/changes?live=1' : `/api/v1/changes?after=${after}`),
      onChange: (c) => seen.push(c.seq),
      onGap,
      onState: (s) => states.push(s),
      checkSession: () => {
        asked++
        return session instanceof Error ? Promise.reject(session) : Promise.resolve(session)
      },
      createEventSource: (u) => new FakeSource(u),
      random: () => 1,
    })
    watch.start()
  })
  afterEach(() => {
    watch.stop()
    vi.useRealTimers()
  })

  it('starts live, then resumes after the last change it saw', async () => {
    expect(FakeSource.last.url).toBe('/api/v1/changes?live=1')
    FakeSource.last.emit('position', { seq: 7 })
    FakeSource.last.emit('change', change(9))
    expect(states.at(-1)).toBe('online')
    FakeSource.last.onerror?.()
    expect(FakeSource.last.closed).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(FakeSource.last.url).toBe('/api/v1/changes?after=9')
    expect(seen).toEqual([9])
  })

  it('resumes from the position when nothing changed yet', async () => {
    FakeSource.last.emit('position', { seq: 0 })
    FakeSource.last.onerror?.()
    await vi.advanceTimersByTimeAsync(1000)
    expect(FakeSource.last.url).toBe('/api/v1/changes?after=0')
  })

  it('backs off, and starts over after a success', async () => {
    for (const wait of [1000, 2000, 4000]) {
      FakeSource.last.onerror?.()
      const n = FakeSource.all.length
      await vi.advanceTimersByTimeAsync(wait - 1)
      expect(FakeSource.all).toHaveLength(n)
      await vi.advanceTimersByTimeAsync(1)
      expect(FakeSource.all).toHaveLength(n + 1)
    }
    FakeSource.last.emit('open')
    FakeSource.last.onerror?.()
    const n = FakeSource.all.length
    await vi.advanceTimersByTimeAsync(1000)
    expect(FakeSource.all).toHaveLength(n + 1)
  })

  const close = (how: string) => (how === 'end' ? FakeSource.last.emit('end') : FakeSource.last.onerror?.())

  it.each(['end', 'error'])('reconnects when the new session arrives after the stream closed (%s)', async (how) => {
    FakeSource.last.emit('position', { seq: 7 })
    session = false
    close(how)
    await vi.advanceTimersByTimeAsync(500)
    session = true
    await vi.advanceTimersByTimeAsync(1500)
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.last.url).toBe('/api/v1/changes?after=7')
    expect(asked).toBe(2)
  })

  it.each(['end', 'error'])('stops after asking three times when the session is over (%s)', async (how) => {
    session = false
    close(how)
    await vi.advanceTimersByTimeAsync(4999)
    expect(asked).toBe(2)
    expect(states.at(-1)).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(600_000)
    expect(asked).toBe(3)
    expect(FakeSource.all).toHaveLength(1)
    expect(states.at(-1)).toBe('idle')
  })

  it('keeps trying when the server goes down while the session is asked again', async () => {
    session = false
    close('end')
    await vi.advanceTimersByTimeAsync(0)
    session = new Error('unreachable')
    await vi.advanceTimersByTimeAsync(2000)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('asks nothing more after stop', async () => {
    session = false
    close('end')
    await vi.advanceTimersByTimeAsync(0)
    watch.stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(1)
  })

  it.each([true, false])('ignores an answer that arrives after stop (%s)', async (answer) => {
    let settle: (ok: boolean) => void = () => {}
    session = new Promise<boolean>((resolve) => (settle = resolve))
    close('end')
    watch.stop()
    settle(answer)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(1)
    expect(FakeSource.all).toHaveLength(1)
    expect(states.at(-1)).toBe('idle')
  })

  it('ignores a late "not signed in" about an earlier stream', async () => {
    session = false
    close('error')
    watch.reconnectNow() // before the answer is in
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.last.closed).toBe(false)
    expect(asked).toBe(1)
  })

  it('keeps trying, more and more slowly, while the server cannot say whether the session holds', async () => {
    session = new Error('unreachable')
    // Every stream fails at once, for five minutes.
    for (let second = 0; second < 300; second++) {
      if (!FakeSource.last.closed) close('error')
      await vi.advanceTimersByTimeAsync(1000)
    }
    expect(FakeSource.all.length).toBeGreaterThan(10)
    expect(FakeSource.all.length).toBeLessThan(20)
    expect(asked).toBeLessThanOrEqual(FakeSource.all.length)
  })

  it('reports a gap and ignores streams it has left', async () => {
    const old = FakeSource.last
    old.emit('gap', { after: 1, oldest: 5 })
    expect(onGap).toHaveBeenCalledOnce()
    old.onerror?.()
    await vi.advanceTimersByTimeAsync(0)
    watch.reconnectNow()
    expect(FakeSource.all).toHaveLength(2)
    old.emit('change', change(3))
    old.onerror?.()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(seen).toEqual([])
    expect(FakeSource.all).toHaveLength(2)
  })
})

it('backoffDelay stays between half a second and 30 s', () => {
  expect(backoffDelay(0, () => 0)).toBe(500)
  expect(backoffDelay(99, () => 1)).toBe(30_000)
})
