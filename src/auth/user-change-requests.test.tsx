import { onlineManager, QueryClientProvider, useMutation, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient, useAppMutation, useClient, type Client } from '../api/index.js'
import { useUploads } from '../inputs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { ConfirmProvider, Toaster, useConfirm } from '../notifications/index.js'
import { AuthGuard, AuthProvider, goxAuth, useAuth, useSession, type AuthProviderProps, type Me } from './index.js'

const session = (id: string, token = `t-${id}`): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: token, providers: [] })
const visitor: Me = { ...session('nobody'), authenticated: false, user: null }
const CHANGED = 'Somebody else is signed in now, so the change may not have been made.'

afterEach(() => onlineManager.setOnline(true))

/** A server with one session cookie, which refuses a change that does not have its token. */
function server() {
  const s = {
    session: session('ada'),
    /** A change needs a recent sign-in. */
    stale: false,
    down: false,
    /** The changes it made, and for whom. */
    made: [] as string[],
    asked: 0,
    beforeReauth: undefined as (() => void) | undefined,
    afterReauth: undefined as (() => void) | undefined,
    client: undefined as unknown as Client,
  }
  s.client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const method = init?.method ?? 'GET'
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' } })
      const refuse = (status: number, code: string) => json(status, { code, status })
      if (path === '/auth/me') {
        s.asked++
        return s.down ? refuse(429, 'rate_limited') : json(200, s.session)
      }
      if (path === '/features') return json(200, { name: 'App', version: '1', features: {} })
      if (method === 'GET') return json(200, {})
      if (path === '/auth/reauth') s.beforeReauth?.()
      if ((init?.headers as Record<string, string>)['X-CSRF-Token'] !== s.session.csrf_token) return refuse(403, 'csrf_failed')
      if (!s.session.authenticated) return refuse(401, 'unauthenticated')
      if (path === '/auth/reauth') {
        s.stale = false
        const answer = json(200, s.session)
        s.afterReauth?.()
        return answer
      }
      if (s.stale) return refuse(403, 'reauth_required')
      s.made.push(`${path} for ${s.session.user?.id}`)
      return json(200, {})
    },
  })
  return s
}

function setup(ui: React.ReactNode, o: { expiredDialog?: AuthProviderProps['expiredDialog'] } = {}) {
  const s = server()
  const qc: QueryClient = createQueryClient()
  const navigate = vi.fn()
  const failed: string[] = []
  render(
    <QueryClientProvider client={qc}>
      <ApiProvider client={s.client}>
        <ConfirmProvider>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            <AuthProvider adapter={goxAuth(s.client)} {...('expiredDialog' in o ? { expiredDialog: o.expiredDialog } : {})}>
              <FailedContext.Provider value={(code) => failed.push(code)}>{ui}</FailedContext.Provider>
            </AuthProvider>
          </NavigationProvider>
          <Toaster />
        </ConfirmProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { s, qc, navigate, failed, events: userEvent.setup() }
}

const FailedContext = React.createContext<(code: string) => void>(() => {})

function Page({ silent = true }: { silent?: boolean }) {
  const name = useSession()?.user?.name
  const client = useClient()
  const failed = React.useContext(FailedContext)
  const confirm = useConfirm()
  const save = useAppMutation({
    mutationFn: () => client.request('/notes', { method: 'POST' }),
    silentErrors: silent,
    onError: (e) => failed(e instanceof ApiError ? e.code : e.message),
  })
  const { signOut } = useAuth()
  return (
    <>
      <p>user {name}</p>
      <input aria-label="Draft" />
      <button onClick={() => save.mutate()}>Save</button>
      <button onClick={() => void confirm({ title: 'Delete it?' })}>Ask</button>
      <button onClick={() => void signOut()}>Leave</button>
    </>
  )
}
const page = (
  <AuthGuard>
    <Page />
  </AuthGuard>
)

async function start(o?: Parameters<typeof setup>[1]) {
  const t = setup(page, o)
  await screen.findByText('user ada')
  await t.events.type(screen.getByLabelText('Draft'), 'half written')
  return t
}
const save = (t: Awaited<ReturnType<typeof start>>) => t.events.click(screen.getByRole('button', { name: 'Save' }))

describe('a change when the token is refused', () => {
  it('is repeated once for the same user with a renewed token', async () => {
    const t = await start()
    t.s.session = session('ada', 'renewed')
    await save(t)
    await waitFor(() => expect(t.s.made).toEqual(['/notes for ada']))
    expect(t.failed).toEqual([])
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
  })

  it('is not made for another user, who gets a page of their own', async () => {
    const t = await start()
    t.s.session = session('bob')
    await save(t)
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(t.s.made).toEqual([])
    expect(t.failed).toEqual(['user_changed'])
    expect(screen.getByLabelText('Draft')).toHaveValue('')
    expect(await screen.findByText(CHANGED)).toBeInTheDocument()
  })

  it('stays refused while the new session cannot be taken over', async () => {
    const t = await start()
    t.s.session = session('bob')
    const me = vi.spyOn(t.qc, 'invalidateQueries').mockResolvedValue()
    await save(t)
    await save(t)
    await waitFor(() => expect(t.failed).toEqual(['user_changed', 'user_changed']))
    expect(t.s.made).toEqual([])
    me.mockRestore()
  })

  it('does not sign the other user out', async () => {
    const t = await start()
    t.s.session = session('bob')
    await t.events.click(screen.getByRole('button', { name: 'Leave' }))
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(t.s.made).toEqual([])
    expect(t.navigate).not.toHaveBeenCalled()
  })
})

describe('a change that waited while offline', () => {
  async function paused() {
    const t = await start()
    act(() => onlineManager.setOnline(false))
    await save(t)
    return t
  }

  it('is made for the same user', async () => {
    const t = await paused()
    t.s.session = session('ada', 'renewed')
    await act(async () => onlineManager.setOnline(true))
    await waitFor(() => expect(t.s.made).toEqual(['/notes for ada']))
  })

  it('is not made for another user', async () => {
    const t = await paused()
    t.s.session = session('bob')
    await act(async () => onlineManager.setOnline(true))
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(t.s.made).toEqual([])
  })

  it('is not made when the other user was already taken over', async () => {
    const t = await paused()
    t.s.session = session('bob')
    // Something of the application's own asked who is there, whatever TanStack thinks of the network.
    await act(async () => void t.qc.setQueryData(['session'], await goxAuth(t.s.client).me()))
    await act(async () => onlineManager.setOnline(true))
    await waitFor(() => expect(t.qc.getMutationCache().getAll().map((m) => m.state.status)).toEqual(['error']))
    expect(t.s.made).toEqual([])
  })
})

describe('a password question answered just as the user changes', () => {
  async function asked() {
    const t = await start()
    t.s.stale = true
    await save(t)
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    return { t, answer: () => t.events.type(within(dialog).getByLabelText('Password'), 'secret{Enter}') }
  }

  it('repeats the change for the same user', async () => {
    const { t, answer } = await asked()
    await answer()
    await waitFor(() => expect(t.s.made).toEqual(['/notes for ada']))
  })

  it.each(['beforeReauth', 'afterReauth'] as const)('makes nothing for the other user (%s)', async (when) => {
    const { t, answer } = await asked()
    t.s[when] = () => (t.s.session = session('bob'))
    await answer()
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(t.s.made).toEqual([])
    await waitFor(() => expect(t.failed).toEqual(['user_changed']))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findAllByText(CHANGED)).toHaveLength(1)
  })
})

describe('a change of useMutation that is tried again', () => {
  function Retrying() {
    const name = useSession()?.user?.name
    const client = useClient()
    const save = useMutation({ mutationFn: () => client.request('/notes', { method: 'POST' }), retry: 2, retryDelay: 20 })
    return (
      <>
        <p>user {name}</p>
        <button onClick={() => save.mutate()}>Save</button>
      </>
    )
  }
  async function start() {
    // Outside AuthGuard, so that the hook stays and renders again with the new user.
    const t = setup(<Retrying />)
    await screen.findByText('user ada')
    return t
  }
  const ended = (t: Awaited<ReturnType<typeof start>>) => waitFor(() => expect(t.qc.getMutationCache().getAll().map((m) => m.state.status)).toEqual(['error']))

  it('is not made for another user', async () => {
    const t = await start()
    t.s.session = session('bob')
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('user bob')
    await ended(t)
    expect(t.s.made).toEqual([])
  })

  it('is not made for another user after waiting while offline', async () => {
    const t = await start()
    act(() => onlineManager.setOnline(false))
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    t.s.session = session('bob')
    await act(async () => void t.qc.setQueryData(['session'], await goxAuth(t.s.client).me()))
    await screen.findByText('user bob')
    await act(async () => onlineManager.setOnline(true))
    await ended(t)
    expect(t.s.made).toEqual([])
  })
})

it('says that nobody was signed out when another user is there', async () => {
  const t = await start()
  t.s.session = session('bob')
  await t.events.click(screen.getByRole('button', { name: 'Leave' }))
  expect(await screen.findByText('Somebody else is signed in now, so you may not have been signed out.')).toBeInTheDocument()
})

it('asks once who is signed in for several refused changes', async () => {
  const t = await start()
  const ask = vi.spyOn(t.qc, 'invalidateQueries')
  t.s.session = session('bob')
  await act(async () => {
    await Promise.allSettled([1, 2, 3].map(() => t.s.client.request('/notes', { method: 'POST' })))
  })
  await screen.findByText('user bob')
  expect(ask.mock.calls.filter(([, o]) => o?.cancelRefetch !== false)).toHaveLength(1)
})

describe('files of a list that is not under AuthGuard', () => {
  const sent: string[] = []
  function Files() {
    const name = useSession()?.user?.name
    const uploads = useUploads({ upload: async (file) => void sent.push(file.name), multiple: true, manual: true })
    return (
      <>
        <p>user {name}</p>
        <button onClick={() => uploads.add([new File(['x'], 'a.txt')])}>Add</button>
        <button onClick={uploads.start}>Send</button>
        {uploads.items.map((i) => (
          <p key={i.id}>
            {i.file.name} {i.status}
          </p>
        ))}
      </>
    )
  }
  afterEach(() => void sent.splice(0))

  it.each(['ada', 'bob'])('are sent for who added them (%s is signed in)', async (now) => {
    const t = setup(<Files />)
    await screen.findByText('user ada')
    await t.events.click(screen.getByRole('button', { name: 'Add' }))
    t.s.session = session(now, 'new')
    await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    await screen.findByText(`user ${now}`)
    await t.events.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByText(now === 'ada' ? 'a.txt done' : 'a.txt failed')).toBeInTheDocument()
    expect(sent).toEqual(now === 'ada' ? ['a.txt'] : [])
  })
})

it('says it once when the change itself reports errors too', async () => {
  const t = setup(
    <AuthGuard>
      <Page silent={false} />
    </AuthGuard>,
  )
  await screen.findByText('user ada')
  t.s.session = session('bob')
  await t.events.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByText('user bob')
  // Also once the toasts of the user before are gone.
  await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
  expect(screen.getAllByText(CHANGED)).toHaveLength(1)
})

describe('a page that the browser restores', () => {
  const show = (persisted: boolean) => act(() => void window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })))

  it('asks who is signed in', async () => {
    const t = await start()
    t.s.session = session('bob')
    show(true)
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(screen.getByLabelText('Draft')).toHaveValue('')
  })

  it('does not ask after an ordinary load', async () => {
    const t = await start()
    const before = t.s.asked
    show(false)
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(t.s.asked).toBe(before)
  })
})

it('takes the question of useConfirm off the sign-in page after signing out of an ended session', async () => {
  const t = await start()
  await t.events.click(screen.getByRole('button', { name: 'Ask' }))
  await screen.findByRole('alertdialog')
  t.s.session = visitor
  await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
  const over = await screen.findByRole('dialog', { name: 'Your session has ended' })
  await t.events.click(within(over).getByRole('button', { name: 'Sign out instead' }))
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
})

it('shows no dialog for expiredDialog={false}, as for null', async () => {
  const t = await start({ expiredDialog: false })
  t.s.session = visitor
  await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
  await waitFor(() => expect(t.navigate).toHaveBeenCalledWith(expect.stringContaining('/sign-in'), { replace: true }))
})

it('asks again at the next refused request when the question who is signed in failed', async () => {
  const t = await start({ expiredDialog: null })
  t.s.session = { ...visitor, csrf_token: 't-ada' }
  t.s.down = true
  await save(t)
  await waitFor(() => expect(t.qc.getQueryState(['session'])?.status).toBe('error'))
  expect(t.navigate).not.toHaveBeenCalled()
  t.s.down = false
  await save(t)
  await waitFor(() => expect(t.navigate).toHaveBeenCalledWith(expect.stringContaining('/sign-in'), { replace: true }))
})
