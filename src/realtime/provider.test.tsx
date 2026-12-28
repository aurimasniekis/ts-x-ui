import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient } from '../api/index.js'
import { AuthGuard, AuthProvider, goxAuth, useSession, type Me } from '../auth/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { RealtimeProvider, type Affected } from './index.js'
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

/** What /auth/me answers: a status and a body, nothing when the server is down, or never. */
type Session = [number, unknown] | 'down' | 'hang'
const signedIn: Session = [200, { authenticated: true, limited: false }]

/** A request with no answer: it only ends when it is aborted. */
const hang = (signal: AbortSignal | null | undefined) => new Promise<never>((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))

describe('RealtimeProvider and the session', () => {
  let session: Session
  let asked: number
  let sources: FakeSource[]
  let load: () => Promise<string>
  let signals: AbortSignal[]

  beforeEach(() => {
    signals = []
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

  async function start(checkSession?: (signal: AbortSignal) => Promise<boolean>, affected: Affected = { ship: [['ships']] }) {
    const client = createClient({
      fetch: async (_, init) => {
        asked++
        if (init?.signal) signals.push(init.signal)
        if (session === 'down') throw new TypeError('Failed to fetch')
        if (session === 'hang') return hang(init?.signal)
        const [status, body] = session
        // A string is sent as it is: a page, not JSON.
        // A 204 has no body.
        return new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body), { status })
      },
    })
    const create = (url: string) => {
      const source = new FakeSource(url)
      sources.push(source)
      return source
    }
    const qc = new QueryClient()
    const tree = (enabled: boolean, key = 'first') => (
      <QueryClientProvider client={qc}>
        <ApiProvider client={client}>
          <RealtimeProvider key={key} enabled={enabled} affected={affected} createEventSource={create} checkSession={checkSession}>
            <Ships />
          </RealtimeProvider>
        </ApiProvider>
      </QueryClientProvider>
    )
    const view = render(tree(true))
    await pass(0)
    // The first position fetches again. The tests count from before that fetch.
    vi.mocked(load).mockClear()
    act(() => sources[0]!.emit('position', { seq: 4 }))
    await pass(0)
    return { rerender: (enabled: boolean, key?: string) => view.rerender(tree(enabled, key)) }
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const close = (how: string) => act(() => (how === 'end' ? sources.at(-1)!.emit('end') : sources.at(-1)!.onerror?.()))

  const change = (type: string) => act(() => sources[0]!.emit('change', { seq: 5, type, id: 'x', action: 'updated' }))

  it.each(['__proto__', 'constructor'])('has no rule for a kind called %s, and applies the rest of its batch', async (type) => {
    await start()
    change(type)
    change('ship')
    await pass(200)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('goes on with later changes after a batch that threw', async () => {
    await start(undefined, {
      ship: [['ships']],
      crate: () => {
        throw new Error('no crates')
      },
    })
    change('crate')
    await expect(pass(200)).rejects.toThrow('no crates')
    change('ship')
    await pass(200)
    expect(load).toHaveBeenCalledTimes(2)
  })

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

  it.each<[string, Session]>([
    ['404', [404, { code: 'not_found' }]],
    ['403', [403, { code: 'forbidden' }]],
    ['405', [405, 'Method Not Allowed']],
    ['a page', [200, '<!doctype html><title>App</title>']],
    ['other JSON', [200, {}]],
    ['nothing', [204, '']],
  ])('reconnects on a server that has no sessions and answers %s', async (_, answer) => {
    await start()
    session = answer
    close('error')
    await pass(1200)
    expect(sources).toHaveLength(2)
  })

  it.each<[string, Session]>([
    ['is unreachable', 'down'],
    ['is too busy', [429, { code: 'rate_limited' }]],
    ['fails', [500, { code: 'internal' }]],
    ['is behind a proxy that fails', [502, '<h1>Bad gateway</h1>']],
  ])('does not reconnect while the server %s', async (_, answer) => {
    await start()
    session = answer
    close('error')
    await pass(20_000)
    expect(asked).toBeGreaterThan(1)
    expect(sources).toHaveLength(1)
    session = signedIn
    await pass(60_000)
    expect(sources).toHaveLength(2)
  })

  it('gives up a question that gets no answer, and asks again', async () => {
    await start()
    session = 'hang'
    close('error')
    await pass(15_000)
    expect(asked).toBe(1)
    session = signedIn
    await pass(5_000)
    expect(signals[0]!.aborted).toBe(true)
    expect(sources).toHaveLength(2)
  })

  it('does not wait for a hanging question when the browser is back online', async () => {
    await start()
    session = 'hang'
    close('error')
    await pass(1200)
    session = signedIn
    act(() => void window.dispatchEvent(new Event('online')))
    await pass(0)
    expect(signals[0]!.aborted).toBe(true)
    expect(sources).toHaveLength(2)
  })

  it('gives up a check of the application that hangs, and tells it so', async () => {
    const given: AbortSignal[] = []
    const check = vi.fn((signal: AbortSignal) => {
      given.push(signal)
      // Ignores the signal.
      return given.length === 1 ? new Promise<boolean>(() => {}) : Promise.resolve(true)
    })
    await start(check)
    close('error')
    await pass(20_000)
    expect(given[0]!.aborted).toBe(true)
    expect(check).toHaveBeenCalledTimes(2)
    expect(sources).toHaveLength(2)
  })

  it('does not ask on the first start', async () => {
    await start()
    expect(asked).toBe(0)
  })

  it.each(['enabled again', 'mounted anew'])('asks before it connects when the provider is %s', async (how) => {
    const { rerender } = await start()
    session = 'down'
    if (how === 'enabled again') {
      rerender(false)
      rerender(true)
    } else rerender(true, 'second')
    await pass(1200)
    expect(asked).toBeGreaterThan(0)
    expect(sources).toHaveLength(1)
    session = signedIn
    await pass(10_000)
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
  let hanging: AbortSignal[]
  let login: string
  let qc: QueryClient
  const navigate = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    session = [200, me('boss')]
    asked = 0
    sources = []
    loads = 0
    hanging = []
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
      fetch: async (input, init) => {
        if (String(input).endsWith('/auth/login')) session = [200, me(login, 'c2')]
        else if (!String(input).endsWith('/auth/me')) return new Response('{"name":"App","version":"1","features":{}}')
        else asked++
        if (session === 'down') throw new TypeError('Failed to fetch')
        if (session === 'hang') {
          if (init?.signal) hanging.push(init.signal)
          return hang(init?.signal)
        }
        return new Response(JSON.stringify(session[1]), { status: session[0] })
      },
    })
    const create = (url: string) => {
      const source = new FakeSource(url)
      sources.push(source)
      return source
    }
    const tree = (key: string) => (
      <QueryClientProvider client={qc}>
        <ApiProvider client={client}>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            <AuthProvider adapter={ownMe ? { ...goxAuth(client), info: undefined, me: ownMe } : undefined}>
              <RealtimeProvider key={key} createEventSource={create} checkSession={checkSession}>
                <AuthGuard>
                  <Page />
                </AuthGuard>
              </RealtimeProvider>
            </AuthProvider>
          </NavigationProvider>
        </ApiProvider>
      </QueryClientProvider>
    )
    const view = render(tree('first'))
    await pass(100)
    // The first position fetches again. The tests count from before that fetch.
    loads = 0
    act(() => sources[0]!.emit('position', { seq: 4 }))
    await pass(100)
    fireEvent.change(screen.getByLabelText('Draft'), { target: { value: 'half written' } })
    asked = 0
    return () => view.rerender(tree('second'))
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

  it.each<[string, () => Me]>([
    ['nobody', () => visitor],
    [
      'a refusal',
      () => {
        throw new ApiError(401, 'unauthenticated', 'sign in required')
      },
    ],
  ])('does not ask again over a sign-in for %s that was asked before it', async (_, no) => {
    // The third question after the end of the stream is answered late.
    let questions: number | undefined
    let arrive: (() => void) | undefined
    await start(undefined, () => {
      const [, body] = session as [number, Me]
      const answer = () => (body.authenticated ? body : no())
      if (questions === undefined || ++questions !== 3) return Promise.resolve().then(answer)
      return new Promise((resolve, reject) => {
        arrive = () => {
          try {
            resolve(no())
          } catch (e) {
            reject(e)
          }
        }
      })
    })
    questions = 0
    session = [200, visitor]
    end()
    await pass(10_000)
    expect(arrive).toBeDefined()
    // Something else found out meanwhile, and the person signs in.
    await act(() => qc.refetchQueries({ queryKey: ['session'] }))
    await pass(100)
    questions = undefined
    await signInAs('boss')
    expect(dialog()).not.toBeInTheDocument()
    await act(async () => arrive!())
    await pass(2000)
    expect(dialog()).not.toBeInTheDocument()
    expect(sources).toHaveLength(2)
    expect(sources[1]!.closed).toBe(false)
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

  it('aborts its own request when the question gets no answer', async () => {
    await start()
    session = 'hang'
    error()
    await pass(1200)
    session = [200, me('viewer')]
    act(() => void window.dispatchEvent(new Event('online')))
    await pass(200)
    expect(hanging).toHaveLength(1)
    expect(hanging[0]!.aborted).toBe(true)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(sources).toHaveLength(2)
  })

  it('takes over another user when a newly mounted provider asks first', async () => {
    const again = await start()
    session = [200, me('viewer')]
    again()
    await pass(1000)
    expect(screen.getByText('user viewer')).toBeInTheDocument()
    expect(sources).toHaveLength(2)
  })

  it('ignores a late answer of an adapter that does not heed the signal', async () => {
    let late: ((me: Me) => void) | undefined
    let hold = false
    await start(undefined, () => {
      if (!hold) return Promise.resolve(session[1] as Me)
      hold = false
      return new Promise<Me>((resolve) => (late = resolve))
    })
    hold = true
    error()
    await pass(1200)
    act(() => void window.dispatchEvent(new Event('online')))
    await pass(200)
    expect(sources).toHaveLength(2)
    await act(async () => late!(me('viewer')))
    await pass(10_000)
    expect(screen.getByText('user boss')).toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    expect(sources).toHaveLength(2)
  })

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
