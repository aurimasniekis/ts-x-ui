import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { RealtimeProvider } from './index.js'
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
    useQuery({ queryKey: ['later'], queryFn: () => loadLater() })
    return null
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
    const tree = (later: boolean) => (
      <QueryClientProvider client={qc}>
        <ApiProvider client={client}>
          <RealtimeProvider createEventSource={create}>
            <Ships />
            <Session />
            {later && <Later />}
          </RealtimeProvider>
        </ApiProvider>
      </QueryClientProvider>
    )
    const view = render(tree(false))
    await pass(1)
    return { qc, showLater: () => view.rerender(tree(true)) }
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
})
