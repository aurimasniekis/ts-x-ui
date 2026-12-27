import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { AuthGuard, AuthProvider, useSession, type Me } from '../auth/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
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

const me = (id: string, csrf = 'c1'): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: csrf, providers: [] })
const visitor: Me = { ...me('nobody', 'c0'), authenticated: false, user: null }

describe('RealtimeProvider inside AuthProvider', () => {
  /** What /auth/me answers. */
  let session: [number, unknown]
  let asked: number
  let sources: FakeSource[]
  let loads: number
  let qc: QueryClient
  const navigate = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    session = [200, me('boss')]
    asked = 0
    sources = []
    loads = 0
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    navigate.mockReset()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function Page() {
    const user = useSession()?.user?.name
    // What the server sends depends on who asks.
    const ships = useQuery({ queryKey: ['ships'], queryFn: () => Promise.resolve(`ships for ${(session[1] as Me).user?.id}, load ${++loads}`) })
    return (
      <>
        <p>user {user}</p>
        <p>{ships.data}</p>
        <input aria-label="Draft" />
      </>
    )
  }

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  async function start(checkSession?: () => Promise<boolean>) {
    const client = createClient({
      fetch: async (input) => {
        if (!String(input).endsWith('/auth/me')) return new Response('{"name":"App","version":"1","features":{}}')
        asked++
        return new Response(JSON.stringify(session[1]), { status: session[0] })
      },
    })
    const create = (url: string) => {
      const source = new FakeSource(url)
      sources.push(source)
      return source
    }
    render(
      <QueryClientProvider client={qc}>
        <ApiProvider client={client}>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            <AuthProvider>
              <RealtimeProvider createEventSource={create} checkSession={checkSession}>
                <AuthGuard>
                  <Page />
                </AuthGuard>
              </RealtimeProvider>
            </AuthProvider>
          </NavigationProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await pass(100)
    act(() => sources[0]!.emit('position', { seq: 4 }))
    fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'half written' } })
    asked = 0
  }
  const end = () => act(() => sources.at(-1)!.emit('end'))

  it('leaves the page alone when the same user got a new session', async () => {
    await start()
    session = [200, visitor]
    end()
    await pass(300)
    session = [200, me('boss', 'c2')]
    await pass(10_000)
    expect(sources).toHaveLength(2)
    expect(asked).toBe(2)
    expect(loads).toBe(1)
    expect(screen.getByText('ships for boss, load 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each([0, 900])('takes over another user who is signed in (%i ms later)', async (later) => {
    await start()
    session = later ? [200, visitor] : [200, me('viewer')]
    end()
    await pass(later)
    session = [200, me('viewer')]
    await pass(10_000)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(screen.getByText('ships for viewer, load 2')).toBeInTheDocument()
    expect(sources).toHaveLength(2)
    expect(sources[1]!.closed).toBe(false)
    expect(asked).toBe(later ? 3 : 2)
  })

  it('goes to the sign-in after a sign-out, and forgets what was loaded', async () => {
    window.history.replaceState(null, '', '/ships')
    await start()
    session = [200, visitor]
    end()
    await pass(600_000)
    expect(navigate).toHaveBeenCalledWith('/sign-in?next=%2Fships', { replace: true })
    expect(screen.queryByText(/ships for/)).not.toBeInTheDocument()
    expect(qc.getQueryData(['ships'])).toBeUndefined()
    expect(loads).toBe(1)
    expect(asked).toBe(4)
    expect(sources).toHaveLength(1)
    window.history.replaceState(null, '', '/')
  })

  it('asks to sign in again when the server refuses the session', async () => {
    await start()
    session = [401, { code: 'unauthenticated' }]
    end()
    await pass(600_000)
    expect(screen.getByRole('dialog', { name: 'Your session has ended' })).toBeInTheDocument()
    expect(asked).toBe(4)
    expect(sources).toHaveLength(1)
  })

  it('follows the session when a check of the application says it is over', async () => {
    const check = vi.fn(() => Promise.resolve(false))
    await start(check)
    session = [200, visitor]
    end()
    await pass(600_000)
    expect(check).toHaveBeenCalledTimes(3)
    expect(asked).toBe(1)
    expect(navigate).toHaveBeenCalled()
  })

  it('keeps the page when a check of the application says no but the user is still signed in', async () => {
    await start(() => Promise.resolve(false))
    end()
    await pass(600_000)
    expect(asked).toBe(1)
    expect(loads).toBe(1)
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    expect(navigate).not.toHaveBeenCalled()
  })
})
