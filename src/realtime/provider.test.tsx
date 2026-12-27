import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient } from '../api/index.js'
import { AuthGuard, AuthProvider, goxAuth, useSession, type Me } from '../auth/index.js'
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
    // Long enough for the first question, which comes after the wait of up to 1 s.
    await pass(1200)
    expect(sources).toHaveLength(1)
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

  it('reconnects on a server that has no sessions', async () => {
    await start()
    session = [404, { code: 'not_found' }]
    close('error')
    await pass(1200)
    expect(sources).toHaveLength(2)
  })

  it('reconnects once the server is back, also after it said "not signed in" first', async () => {
    await start()
    session = [401, { code: 'unauthenticated' }]
    close('error')
    await pass(1200)
    session = 'down'
    await pass(3000)
    // No answer: it does not reconnect before it knows who is signed in.
    expect(sources).toHaveLength(1)
    session = signedIn
    await pass(60_000)
    expect(sources).toHaveLength(2)
    expect(sources[1]!.url).toBe('/api/v1/changes?after=4')
  })
})

const me = (id: string, csrf = 'c1'): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: csrf, providers: [] })
const visitor: Me = { ...me('nobody', 'c0'), authenticated: false, user: null }

describe('RealtimeProvider inside AuthProvider', () => {
  /** What /auth/me answers. */
  let session: Session
  let asked: number
  let sources: FakeSource[]
  let loads: number
  let login: string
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

  /** Shows data and does not follow the session, so only the cache can change it. */
  const Still = React.memo(function Still() {
    const notes = useQuery({ queryKey: ['notes'], queryFn: () => Promise.resolve(`notes for ${(session[1] as Me).user?.id}`) })
    return <p data-testid="still">{notes.data}</p>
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
        <Still />
      </>
    )
  }

  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  async function start(checkSession?: () => Promise<boolean>, ownMe?: () => Promise<Me>) {
    const client = createClient({
      fetch: async (input) => {
        if (String(input).endsWith('/auth/login')) session = [200, me(login, 'c2')]
        else if (!String(input).endsWith('/auth/me')) return new Response('{"name":"App","version":"1","features":{}}')
        else asked++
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
      <QueryClientProvider client={qc}>
        <ApiProvider client={client}>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            <AuthProvider adapter={ownMe ? { ...goxAuth(client), info: undefined, me: ownMe } : undefined}>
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
    await pass(1200) // the first question, after the wait of up to 1 s, finds nobody
    session = [200, me('boss', 'c2')]
    await pass(10_000)
    expect(sources).toHaveLength(2)
    expect(asked).toBe(2)
    expect(loads).toBe(1)
    expect(screen.getByText('ships for boss, load 1')).toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    expect(navigate).not.toHaveBeenCalled()
  })

  it.each([0, 1200])('takes over another user who is signed in (%i ms later)', async (later) => {
    await start()
    session = later ? [200, visitor] : [200, me('viewer')]
    end()
    await pass(later)
    session = [200, me('viewer')]
    await pass(10_000)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    // Loaded once or twice: the guard's new page may abort the first request and ask again.
    expect(screen.getByText(/^ships for viewer, load [23]$/)).toBeInTheDocument()
    expect(sources).toHaveLength(2)
    expect(sources[1]!.closed).toBe(false)
    // The answer that found them is the one that takes them over.
    expect(asked).toBe(later ? 2 : 1)
  })

  const dialog = () => screen.queryByRole('dialog', { name: 'Your session has ended' })
  async function signInAs(id: string) {
    login = id
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: id } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await pass(200)
  }
  const comeBack = async () => {
    act(() => void window.dispatchEvent(new Event('focus')))
    await pass(200)
  }

  it.each<[string, [number, unknown]]>([
    ['signed out', [200, visitor]],
    ['refused', [401, { code: 'unauthenticated' }]],
  ])('keeps the page and asks to sign in over it when the session is %s', async (_, answer) => {
    await start()
    session = answer
    end()
    await pass(600_000)
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByLabelText('Draft', { selector: 'input' })).toHaveValue('half written')
    expect(screen.getByText('ships for boss, load 1')).toBeInTheDocument()
    expect(navigate).not.toHaveBeenCalled()
    expect(asked).toBe(3)
    expect(sources).toHaveLength(1)
  })

  it('goes on where it was after the same user signs in in the dialog', async () => {
    await start()
    session = [200, visitor]
    end()
    await pass(10_000)
    await signInAs('boss')
    expect(dialog()).not.toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    expect(sources).toHaveLength(2)
    expect(sources[1]!.url).toBe('/api/v1/changes?after=4')
    expect(sources[1]!.closed).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
  })

  it('drops the data of the first user when another one signs in in the dialog, also where nothing renders again', async () => {
    await start(undefined, () => Promise.resolve(session[1] as Me))
    session = [200, visitor]
    end()
    await pass(10_000)
    await signInAs('viewer')
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(screen.getByTestId('still')).toHaveTextContent('notes for viewer')
    expect(screen.queryByText(/for boss/)).not.toBeInTheDocument()
    expect(sources).toHaveLength(2)
  })

  it.each(['boss', 'viewer'])('notices on return that %s signed in in another tab', async (id) => {
    await start()
    session = [200, visitor]
    end()
    await pass(10_000)
    await comeBack()
    expect(dialog()).toBeInTheDocument()
    asked = 0
    session = [200, me(id, 'c2')]
    await comeBack()
    expect(asked).toBe(1)
    expect(dialog()).not.toBeInTheDocument()
    expect(screen.getByText(`user ${id}`)).toBeInTheDocument()
    expect(screen.getByTestId('still')).toHaveTextContent(`notes for ${id}`)
    expect(sources).toHaveLength(2)
    if (id === 'viewer') expect(screen.queryByText(/for boss/)).not.toBeInTheDocument()
  })

  it('asks a server with an own adapter through the adapter, once per question', async () => {
    const own = vi.fn(() => Promise.resolve(session[1] as Me))
    await start(undefined, own)
    own.mockClear()
    session = [200, me('viewer')]
    end()
    await pass(10_000)
    expect(own).toHaveBeenCalledTimes(1)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
  })

  it('asks to sign in when a check of the application says the session is over', async () => {
    const check = vi.fn(() => Promise.resolve(false))
    await start(check)
    session = [200, visitor]
    end()
    await pass(600_000)
    expect(check).toHaveBeenCalledTimes(3)
    expect(asked).toBe(1)
    expect(dialog()).toBeInTheDocument()
    expect(screen.getByLabelText('Draft', { selector: 'input' })).toHaveValue('half written')
  })

  const error = () => act(() => sources.at(-1)!.onerror?.())

  it('asks who is signed in before it reconnects after a short time offline', async () => {
    await start()
    session = 'down'
    error()
    await pass(100)
    session = [200, me('viewer')]
    act(() => void window.dispatchEvent(new Event('online')))
    await pass(200)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(screen.queryByText(/for boss/)).not.toBeInTheDocument()
    expect(sources).toHaveLength(2)
  })

  it('asks again before it reconnects when the question failed during a server restart', async () => {
    await start()
    session = 'down'
    error()
    await pass(1000)
    expect(asked).toBe(1)
    expect(sources).toHaveLength(1)
    session = [200, me('viewer')]
    await pass(60_000)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(screen.queryByText(/for boss/)).not.toBeInTheDocument()
    expect(sources).toHaveLength(2)
  })

  it('keeps the page when a check of the application says no but the user is still signed in', async () => {
    await start(() => Promise.resolve(false))
    end()
    await pass(600_000)
    expect(asked).toBe(1)
    expect(loads).toBe(1)
    expect(dialog()).not.toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
  })
})
