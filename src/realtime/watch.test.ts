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
  let signals: AbortSignal[]
  let states: WatchState[]
  let seen: number[]
  const onGap = vi.fn()
  const onStart = vi.fn()
  let watch: ReturnType<typeof createWatch>

  beforeEach(() => {
    vi.useFakeTimers()
    FakeSource.all = []
    session = true
    asked = 0
    signals = []
    states = []
    seen = []
    onGap.mockReset()
    onStart.mockReset()
    watch = createWatch({
      url: (after) => (after === undefined ? '/api/v1/changes?live=1' : `/api/v1/changes?after=${after}`),
      onChange: (c) => seen.push(c.seq),
      onGap,
      onStart,
      onState: (s) => states.push(s),
      checkSession: (signal) => {
        asked++
        signals.push(signal)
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

  it('says once that it started, at the first position, also after a failed attempt', async () => {
    FakeSource.last.emit('open')
    FakeSource.last.onerror?.()
    await vi.advanceTimersByTimeAsync(1000)
    expect(onStart).not.toHaveBeenCalled()
    FakeSource.last.emit('position', { seq: 7 })
    FakeSource.last.emit('position', { seq: 7 })
    expect(onStart).toHaveBeenCalledTimes(1)
    FakeSource.last.onerror?.()
    await vi.advanceTimersByTimeAsync(1000)
    FakeSource.last.emit('position', { seq: 7 })
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('does not call onStart when the changes of the last seconds follow', async () => {
    FakeSource.last.emit('position', { seq: 7, within: 12 })
    FakeSource.last.emit('change', change(8))
    expect(onStart).not.toHaveBeenCalled()
    expect(seen).toEqual([8])
    FakeSource.last.onerror?.()
    await vi.advanceTimersByTimeAsync(1000)
    expect(FakeSource.last.url).toBe('/api/v1/changes?after=8')
  })

  describe('the mark for replayed changes', () => {
    let marks: (boolean | undefined)[]
    let other: ReturnType<typeof createWatch>

    beforeEach(() => {
      watch.stop()
      FakeSource.all = []
      marks = []
      other = createWatch({
        url: (after) => (after === undefined ? '/changes?live=1&within=12' : `/changes?after=${after}`),
        onChange: (c) => marks.push(c.replayed),
        onGap,
        checkSession: () => Promise.resolve(true),
        createEventSource: (u) => new FakeSource(u),
        random: () => 1,
      })
      other.start()
    })
    afterEach(() => other.stop())

    const emit = (...seqs: number[]) => seqs.forEach((seq) => FakeSource.last.emit('change', change(seq)))
    const reconnect = async () => {
      FakeSource.last.onerror?.()
      await vi.advanceTimersByTimeAsync(1000)
    }

    it('is on changes up to latest, also when latest itself does not come, and not on later ones', () => {
      FakeSource.last.emit('position', { seq: 4, within: 12, latest: 7 })
      emit(5, 6, 8)
      expect(marks).toEqual([true, true, undefined])
    })

    it('includes latest itself', () => {
      FakeSource.last.emit('position', { seq: 4, within: 12, latest: 5 })
      emit(5, 6)
      expect(marks).toEqual([true, undefined])
    })

    it('is never set when the position has no latest, as from an older server', () => {
      FakeSource.last.emit('position', { seq: 4, within: 12 })
      emit(5, 6)
      expect(marks).toEqual([undefined, undefined])
    })

    it('keeps the first latest over a reconnect, which sends no position', async () => {
      FakeSource.last.emit('position', { seq: 4, within: 12, latest: 6 })
      await reconnect()
      emit(5, 7)
      expect(marks).toEqual([true, undefined])
    })

    it('is not set on numbers that start again, as after a restore from a backup', () => {
      FakeSource.last.emit('position', { seq: 90, within: 12, latest: 100 })
      emit(91, 92, 51, 52)
      expect(marks).toEqual([true, true, undefined, undefined])
    })

    it('keeps it over a later start, which continues', () => {
      FakeSource.last.emit('position', { seq: 4, within: 12, latest: 6 })
      other.stop()
      other.start()
      expect(FakeSource.last.url).toBe('/changes?after=4')
      emit(5, 7)
      expect(marks).toEqual([true, undefined])
    })
  })

  it('calls onStart when covers says that the changes do not reach back far enough', () => {
    const start = vi.fn()
    const covers = vi.fn(() => false)
    const own = createWatch({ url: () => '/changes', onChange: () => {}, onGap, onStart: start, covers, checkSession: () => Promise.resolve(true), createEventSource: (u) => new FakeSource(u) })
    own.start()
    FakeSource.last.emit('position', { seq: 7, within: 12 })
    expect(covers).toHaveBeenCalledWith(12)
    expect(start).toHaveBeenCalledTimes(1)
    own.stop()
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

  it('waits first and asks then, so that the pages of a restarted server do not ask at once', async () => {
    FakeSource.last.onerror?.()
    await vi.advanceTimersByTimeAsync(999)
    expect(asked).toBe(0)
    expect(FakeSource.all).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(asked).toBe(1)
    expect(FakeSource.all).toHaveLength(2)
  })

  const close = (how: string) => (how === 'end' ? FakeSource.last.emit('end') : FakeSource.last.onerror?.())

  it.each(['end', 'error'])('reconnects when the new session arrives after the stream closed (%s)', async (how) => {
    FakeSource.last.emit('position', { seq: 7 })
    session = false
    close(how)
    // The first question comes after the wait of 1 s, and the next one 1 s later.
    await vi.advanceTimersByTimeAsync(1500)
    expect(FakeSource.all).toHaveLength(1)
    session = true
    await vi.advanceTimersByTimeAsync(500)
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
    await vi.advanceTimersByTimeAsync(1000)
    session = new Error('unreachable')
    // No answer is not "signed in": nothing reconnects until there is one.
    await vi.advanceTimersByTimeAsync(2000)
    expect(asked).toBe(2)
    expect(FakeSource.all).toHaveLength(1)
    session = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(asked).toBe(3)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('asks nothing more after stop', async () => {
    session = false
    close('end')
    await vi.advanceTimersByTimeAsync(1000)
    watch.stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(1)
  })

  it.each([true, false])('ignores an answer that arrives after stop (%s)', async (answer) => {
    let settle: (ok: boolean) => void = () => {}
    session = new Promise<boolean>((resolve) => (settle = resolve))
    close('end')
    await vi.advanceTimersByTimeAsync(1000)
    watch.stop()
    settle(answer)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(1)
    expect(FakeSource.all).toHaveLength(1)
    expect(states.at(-1)).toBe('idle')
  })

  it('asks at once on reconnectNow, and reconnects only with the answer', async () => {
    let settle: (ok: boolean) => void = () => {}
    session = new Promise<boolean>((resolve) => (settle = resolve))
    close('error')
    watch.reconnectNow()
    expect(asked).toBe(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSource.all).toHaveLength(1)
    settle(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('does not reconnect on reconnectNow when nobody is signed in', async () => {
    session = false
    close('error')
    watch.reconnectNow()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(3)
    expect(FakeSource.all).toHaveLength(1)
    expect(states.at(-1)).toBe('idle')
  })

  it('ignores a late "not signed in" from a question that was asked again', async () => {
    let settle: (ok: boolean) => void = () => {}
    session = new Promise<boolean>((resolve) => (settle = resolve))
    close('error')
    await vi.advanceTimersByTimeAsync(1000) // the question is on its way
    session = true
    watch.reconnectNow()
    await vi.advanceTimersByTimeAsync(0)
    settle(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(asked).toBe(2)
    expect(FakeSource.all).toHaveLength(2)
    expect(FakeSource.last.closed).toBe(false)
  })

  it('keeps asking, more and more slowly, while the server cannot say whether the session holds', async () => {
    session = new Error('unreachable')
    close('error')
    await vi.advanceTimersByTimeAsync(300_000)
    expect(asked).toBeGreaterThan(10)
    expect(asked).toBeLessThan(20)
    // Not knowing who is signed in, it opens no stream.
    expect(FakeSource.all).toHaveLength(1)
    session = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('counts no answer within 15 s as unknown, and aborts the question', async () => {
    session = new Promise<boolean>(() => {})
    close('error')
    await vi.advanceTimersByTimeAsync(15_999)
    expect(signals[0]!.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(signals[0]!.aborted).toBe(true)
    expect(FakeSource.all).toHaveLength(1)
    session = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(asked).toBe(2)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('ignores an answer that arrives after the time limit', async () => {
    let settle: (ok: boolean) => void = () => {}
    session = new Promise<boolean>((resolve) => (settle = resolve))
    close('error')
    await vi.advanceTimersByTimeAsync(16_000)
    settle(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(FakeSource.all).toHaveLength(1)
  })

  it.each(['reconnectNow', 'stop'] as const)('aborts the question that is on its way on %s', async (what) => {
    session = new Promise<boolean>(() => {})
    close('error')
    await vi.advanceTimersByTimeAsync(1000)
    watch[what]()
    expect(signals[0]!.aborted).toBe(true)
  })

  it.each(['reconnectNow', 'stop'] as const)('leaves no time limit behind when a question is given up on %s', async (what) => {
    session = new Promise<boolean>(() => {})
    close('error')
    await vi.advanceTimersByTimeAsync(1000)
    watch[what]()
    // After reconnectNow, that of the new question.
    expect(vi.getTimerCount()).toBe(what === 'stop' ? 0 : 1)
  })

  it('asks before it connects when started with askFirst', async () => {
    watch.stop()
    session = false
    watch.start({ askFirst: true })
    expect(states.at(-1)).toBe('connecting')
    await vi.advanceTimersByTimeAsync(0)
    expect(asked).toBe(1)
    expect(FakeSource.all).toHaveLength(1)
    session = true
    await vi.advanceTimersByTimeAsync(1000)
    expect(FakeSource.all).toHaveLength(2)
  })

  it('reports a gap and ignores streams it has left', async () => {
    const old = FakeSource.last
    old.emit('gap', { after: 1, oldest: 5 })
    expect(onGap).toHaveBeenCalledOnce()
    old.onerror?.()
    await vi.advanceTimersByTimeAsync(0)
    watch.reconnectNow()
    await vi.advanceTimersByTimeAsync(0)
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
