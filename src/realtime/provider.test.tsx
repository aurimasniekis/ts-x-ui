import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { RealtimeProvider } from './index.js'
import type { EventSourceLike } from './watch.js'

class FakeSource implements EventSourceLike {
  onerror: (() => void) | null = null
  closed = false
  private listeners = new Map<string, (e: MessageEvent<string>) => void>()
  constructor(readonly url: string) {}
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

/** What /auth/me answers: a status and a body, or nothing when the server is down. */
type Session = [number, unknown] | 'down'
const signedIn: Session = [200, { authenticated: true, limited: false }]

describe('RealtimeProvider and the session', () => {
  let session: Session
  let asked: number
  let sources: FakeSource[]
  let load: () => Promise<string>

  beforeEach(() => {
    vi.useFakeTimers()
    session = signedIn
    asked = 0
    sources = []
    load = vi.fn(() => Promise.resolve('ships'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function Ships() {
    useQuery({ queryKey: ['ships'], queryFn: () => load() })
    return null
  }

  async function start() {
    const client = createClient({
      fetch: async () => {
        asked++
        if (session === 'down') throw new TypeError('Failed to fetch')
        return new Response(JSON.stringify(session[1]), { status: session[0] })
      },
    })
    const create = (url: string) => {
      const source = new FakeSource(url)
      sources.push(source)
      return source
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ApiProvider client={client}>
          <RealtimeProvider affected={{ ship: [['ships']] }} createEventSource={create}>
            <Ships />
          </RealtimeProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await pass(0)
    act(() => sources[0]!.emit('position', { seq: 4 }))
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const close = (how: string) => act(() => (how === 'end' ? sources.at(-1)!.emit('end') : sources.at(-1)!.onerror?.()))

  it.each(['end', 'error'])('survives a session renewed in another tab and loads what was missed (%s)', async (how) => {
    await start()
    // The server has closed the stream, the new cookie is still on its way.
    session = [200, { authenticated: false }]
    close(how)
    await pass(300)
    session = signedIn
    await pass(2000)
    expect(sources).toHaveLength(2)
    expect(sources[1]!.url).toBe('/api/v1/changes?after=4')
    expect(load).toHaveBeenCalledTimes(1)
    act(() => sources[1]!.emit('change', { seq: 5, type: 'ship', id: 's1', action: 'updated' }))
    await pass(200)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it.each<[string, Session]>([
    ['signed out', [200, { authenticated: false }]],
    ['disabled', [401, { code: 'unauthenticated' }]],
  ])('stops after three questions when the user is %s', async (_, answer) => {
    await start()
    session = answer
    close('end')
    await pass(600_000)
    expect(asked).toBe(3)
    expect(sources).toHaveLength(1)
  })

  it('reconnects once the server is back, also after it said "not signed in" first', async () => {
    await start()
    session = [401, { code: 'unauthenticated' }]
    close('error')
    await pass(0)
    session = 'down'
    await pass(3000)
    expect(sources).toHaveLength(2)
    expect(sources[1]!.url).toBe('/api/v1/changes?after=4')
  })
})
