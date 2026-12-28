import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { applyChanges, RealtimeProvider, type Affected } from './index.js'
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
  })
  afterEach(() => {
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

  async function start() {
    load.mockClear()
    loadSession.mockClear()
    loadLater.mockClear()
    states.length = 0
    const qc = new QueryClient()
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
