import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import type * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { applyChanges, RealtimeProvider, useLiveEvent, type Affected } from './index.js'
import type { EventSourceLike } from './watch.js'

class FakeSource implements EventSourceLike {
  onerror: (() => void) | null = null
  private listeners = new Map<string, (e: MessageEvent<string>) => void>()
  constructor(readonly url: string) {}
  addEventListener(type: string, l: (e: MessageEvent<string>) => void) {
    this.listeners.set(type, l)
  }
  emit(type: string, data: unknown = '') {
    this.listeners.get(type)?.({ data: JSON.stringify(data), lastEventId: '' } as MessageEvent<string>)
  }
  close() {}
}

describe('what was fetched before the first position of the stream', () => {
  let sources: FakeSource[]
  /** What the server holds. A request answers with what it was when the request was made. */
  let server: string
  let delay: number

  beforeEach(() => {
    vi.useFakeTimers()
    sources = []
    server = 'old'
    delay = 0
    pageAge(2000)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const source = () => sources.at(-1)!
  const position = () => act(() => source().emit('position', { seq: 4 }))
  const answer = () => {
    const now = server
    return new Promise<string>((resolve) => setTimeout(resolve, delay, now))
  }

  const load = vi.fn(answer)
  const loadSession = vi.fn(answer)
  const loadLater = vi.fn(answer)
  const states: string[] = []
  const affected: Affected = { ship: [['ships'], ['later']] }
  const change = (seq: number) => act(() => source().emit('change', { seq, type: 'ship', id: '1', action: 'updated' }))

  function Ships() {
    const q = useQuery({ queryKey: ['ships'], queryFn: () => load() })
    states.push(q.status)
    return <p>ships {q.data}</p>
  }
  function Session() {
    useQuery({ queryKey: ['session'], queryFn: () => loadSession() })
    return null
  }
  function Later() {
    const q = useQuery({ queryKey: ['later'], queryFn: () => loadLater(), retry: false })
    return <p>later {q.data}</p>
  }

  /** Both clocks of a page that was opened this long ago. */
  function pageAge(ms: number) {
    vi.spyOn(performance, 'now').mockReturnValue(ms)
    vi.setSystemTime(performance.timeOrigin + ms)
  }
  const within = () => new URL(source().url, 'http://x').searchParams.get('within')

  async function start(prepare?: (qc: QueryClient) => void, extra?: React.ReactNode) {
    load.mockClear()
    loadSession.mockClear()
    loadLater.mockClear()
    states.length = 0
    const qc = new QueryClient()
    prepare?.(qc)
    const client = createClient({ fetch: () => Promise.resolve(Response.json({ authenticated: true })) })
    const create = (url: string) => {
      const s = new FakeSource(url)
      sources.push(s)
      return s
    }
    const tree = ({ later = false, enabled = true, provider = true }) => {
      const children = (
        <>
          <Ships />
          <Session />
          {later && <Later />}
          {extra}
        </>
      )
      return (
        <QueryClientProvider client={qc}>
          <ApiProvider client={client}>
            {provider ? (
              <RealtimeProvider createEventSource={create} affected={affected} enabled={enabled}>
                {children}
              </RealtimeProvider>
            ) : (
              children
            )}
          </ApiProvider>
        </QueryClientProvider>
      )
    }
    const view = render(tree({}))
    await pass(1)
    return {
      qc,
      switchOn: () => view.rerender(tree({})),
      showLater: () => view.rerender(tree({ later: true })),
      switchOff: (later = false) => view.rerender(tree({ later, enabled: false })),
      removeProvider: () => view.rerender(tree({ provider: false })),
    }
  }

  it('is fetched again, so a change made in between is shown', async () => {
    await start()
    expect(screen.getByText('ships old')).toBeInTheDocument()
    server = 'new'
    position()
    await pass(1)
    expect(screen.getByText('ships new')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
    expect(loadSession).toHaveBeenCalledTimes(1)
  })

  it('is fetched again when the first attempt failed before its position', async () => {
    await start()
    act(() => source().onerror?.())
    server = 'new'
    await pass(5000)
    expect(sources).toHaveLength(2)
    expect(source().url).toContain('live=1')
    position()
    await pass(1)
    expect(screen.getByText('ships new')).toBeInTheDocument()
  })

  it('is fetched again after a first fetch that was still running, without loading anew', async () => {
    delay = 100
    await start()
    server = 'new'
    position()
    await pass(100)
    expect(screen.getByText('ships old')).toBeInTheDocument()
    await pass(100)
    expect(screen.getByText('ships new')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
    expect(states.slice(states.indexOf('success'))).not.toContain('pending')
  })

  it('is left alone when a later fetch has replaced the running one', async () => {
    const { qc } = await start()
    delay = 100
    void qc.invalidateQueries({ queryKey: ['ships'] })
    position()
    // The position has asked for nothing yet; this is a change that arrives now.
    void qc.invalidateQueries({ queryKey: ['ships'] })
    await pass(500)
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('does not include a query that starts after the position', async () => {
    const { showLater } = await start()
    position()
    showLater()
    await pass(500)
    expect(loadLater).toHaveBeenCalledTimes(1)
  })

  it('is not fetched again by a connection that continues', async () => {
    await start()
    position()
    await pass(1)
    act(() => source().onerror?.())
    await pass(5000)
    expect(source().url).toContain('after=4')
    position()
    await pass(1)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('leaves out a query that has only failed', async () => {
    const { showLater } = await start()
    loadLater.mockImplementationOnce(() => Promise.reject(new Error('no')))
    showLater()
    await pass(1)
    position()
    await pass(500)
    expect(loadLater).toHaveBeenCalledTimes(1)
  })

  describe('when the server replays the last seconds', () => {
    const covered = () => act(() => source().emit('position', { seq: 4, within: Number(within()) }))

    it('asks for the age of the page and a margin, and nothing is fetched twice', async () => {
      await start()
      expect(source().url).toBe('/api/v1/changes?live=1&within=12')
      covered()
      await pass(1000)
      expect(load).toHaveBeenCalledTimes(1)
      expect(loadSession).toHaveBeenCalledTimes(1)
    })

    it('fetches what a replayed change affects', async () => {
      await start()
      act(() => source().emit('position', { seq: 4, within: Number(within()), latest: 5 }))
      server = 'new'
      change(5)
      await pass(200)
      expect(screen.getByText('ships new')).toBeInTheDocument()
      expect(load).toHaveBeenCalledTimes(2)
      expect(loadSession).toHaveBeenCalledTimes(1)
    })

    it('marks what a listener already got before a later start as replayed', async () => {
      const got: [number, boolean | undefined][] = []
      function Listener() {
        useLiveEvent('ship', (e) => got.push([e.seq, e.replayed]))
        return null
      }
      const view = await start(undefined, <Listener />)
      act(() => source().emit('position', { seq: 4, within: Number(within()), latest: 4 }))
      change(5)
      view.switchOff()
      view.switchOn()
      await pass(1)
      act(() => source().emit('position', { seq: 4, within: Number(within()), latest: 5 }))
      change(5)
      change(6)
      expect(got).toEqual([
        [5, undefined],
        [5, true],
        [6, undefined],
      ])
    })

    it('fetches again when the position has no within, as from an older server', async () => {
      await start()
      expect(within()).toBe('12')
      position()
      await pass(1)
      expect(load).toHaveBeenCalledTimes(2)
    })

    it('works the value out anew for each failed attempt, then leaves it out for a server that refuses it', async () => {
      await start()
      const sent = [within()]
      for (const age of [20_000, 40_000, 60_000]) {
        pageAge(age)
        act(() => source().onerror?.())
        await pass(5000)
        sent.push(within())
      }
      // The wait before an attempt is part of the age. No value: the fourth attempt.
      expect(sources).toHaveLength(4)
      expect(sent[0]).toBe('12')
      expect(Number(sent[1])).toBeGreaterThanOrEqual(30)
      expect(Number(sent[2])).toBeGreaterThanOrEqual(50)
      expect(sent[3]).toBeNull()
      expect(source().url).toBe('/api/v1/changes?live=1')
      server = 'new'
      position()
      await pass(1)
      expect(screen.getByText('ships new')).toBeInTheDocument()
    })

    it.each([
      [290_000, '300'],
      [290_001, null],
    ])('leaves it out above 300 s (page of %i ms)', async (age, sent) => {
      pageAge(age)
      await start()
      expect(within()).toBe(sent)
    })

    it('counts from the page at a later start', async () => {
      const view = await start()
      covered()
      view.switchOff()
      pageAge(100_000)
      view.switchOn()
      await pass(1)
      expect(sources).toHaveLength(2)
      expect(within()).toBe('110')
      covered()
      await pass(1000)
      expect(load).toHaveBeenCalledTimes(1)
    })

    it('counts from older data that was restored into the cache', async () => {
      await start((qc) => qc.setQueryData(['saved'], 'x', { updatedAt: Date.now() - 60_000 }))
      expect(within()).toBe('70')
    })

    it.each([
      ['nothing', 4000, 1],
      ['what was fetched', 22_000, 2],
    ])('fetches %s again when the stream reaches the server late (page of %i ms)', async (_, age, loads) => {
      await start()
      expect(within()).toBe('12')
      pageAge(age)
      server = 'new'
      covered()
      await pass(1000)
      expect(load).toHaveBeenCalledTimes(loads)
      expect(loadSession).toHaveBeenCalledTimes(1)
    })

    it('fetches again when older data was restored after the stream was opened', async () => {
      const { qc } = await start()
      qc.setQueryData(['saved'], 'x', { updatedAt: Date.now() - 200_000 })
      server = 'new'
      covered()
      await pass(1000)
      expect(screen.getByText('ships new')).toBeInTheDocument()
      expect(qc.getQueryState(['saved'])?.isInvalidated).toBe(true)
    })

    it('leaves it out when data is dated in the future, whose age is not known', async () => {
      await start((qc) => qc.setQueryData(['saved'], 'x', { updatedAt: Date.now() + 60_000 }))
      expect(within()).toBeNull()
    })

    it('counts the sleep of a machine, which the monotonic clock may not', async () => {
      vi.setSystemTime(performance.timeOrigin + 200_000)
      await start()
      expect(within()).toBe('210')
    })
  })

  /** A stream with a position, and then a query whose first fetch of 1 s is running. */
  async function loading() {
    const view = await start()
    position()
    await pass(500)
    delay = 1000
    view.showLater()
    await pass(100)
    server = 'new'
    return view
  }

  it.each([
    ['a change', () => change(5)],
    ['a gap', () => act(() => source().emit('gap'))],
  ])('is fetched again when %s arrives during its first fetch', async (_, emit) => {
    await loading()
    emit()
    // Past the batch, and then past both fetches.
    await pass(200)
    await pass(3000)
    expect(screen.getByText('later new')).toBeInTheDocument()
    expect(loadLater).toHaveBeenCalledTimes(2)
  })

  it('is fetched again once however many changes arrive during the first fetch', async () => {
    await loading()
    for (let seq = 5; seq < 10; seq++) {
      change(seq)
      await pass(130)
    }
    await pass(5000)
    expect(loadLater).toHaveBeenCalledTimes(2)
  })

  it('is fetched again for applyChanges of your own', async () => {
    const { qc } = await loading()
    act(() => applyChanges(qc, [{ seq: 5, type: 'ship', id: '1', action: 'updated' }], affected))
    await pass(3000)
    expect(screen.getByText('later new')).toBeInTheDocument()
    expect(loadLater).toHaveBeenCalledTimes(2)
  })

  it('marks a running fetch of a query that is not on screen as stale, without fetching for nobody', async () => {
    const { qc, showLater } = await start()
    position()
    await pass(500)
    delay = 1000
    qc.setQueryData(['later'], 'old')
    void qc.prefetchQuery({ queryKey: ['later'], queryFn: () => loadLater() })
    await pass(100)
    server = 'new'
    change(5)
    await pass(3000)
    expect(qc.getQueryState(['later'])?.isInvalidated).toBe(true)
    expect(loadLater).toHaveBeenCalledTimes(1)
    showLater()
    await pass(3000)
    expect(screen.getByText('later new')).toBeInTheDocument()
  })

  it('is fetched again while any caller still wants it', async () => {
    const view = await loading()
    act(() => applyChanges(view.qc, [{ seq: 5, type: 'ship', id: '1', action: 'updated' }], affected))
    change(6)
    await pass(200)
    // The provider asked last and is switched off; your own call still stands.
    view.switchOff(true)
    await pass(3000)
    expect(screen.getByText('later new')).toBeInTheDocument()
    expect(loadLater).toHaveBeenCalledTimes(2)
  })

  it.each(['switchOff', 'removeProvider'] as const)('is not fetched again after the provider is gone (%s)', async (gone) => {
    delay = 1000
    const view = await start()
    position()
    view[gone]()
    await pass(3000)
    expect(load).toHaveBeenCalledTimes(1)
    expect(view.qc.getQueryState(['ships'])?.isInvalidated).toBe(false)
  })
})
