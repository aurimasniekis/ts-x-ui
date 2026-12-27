import { QueryClientProvider, useQuery, type QueryClient } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient, useAppMutation, useClient } from '../api/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { announce, toast, Toaster, ConfirmProvider, useConfirm, type ConfirmOptions } from '../notifications/index.js'
import { createReauth } from './reauth.js'
import { AuthGuard, AuthProvider, goxAuth, LoginPage, useAuth, useSession, type AuthAdapter, type AuthProviderProps, type Me } from './index.js'

const user = (id: string): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: `t-${id}`, providers: [] })
const visitor: Me = { ...user('nobody'), authenticated: false, user: null }

/** A server that knows who is signed in. */
function setup(ui: React.ReactNode, o: { info?: boolean; expiredDialog?: AuthProviderProps['expiredDialog'] } = {}) {
  const server = { session: user('ada') as Me, fresh: false, over: false, sent: [] as string[], slow: undefined as Promise<void> | undefined, asked: 0 }
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' } })
      if (path === '/auth/me') {
        // The answer is the one of the moment it was asked, however long it takes.
        const session = server.session
        server.asked++
        await server.slow
        return json(200, session)
      }
      if (path === '/features') return json(200, { name: 'App', version: '1', features: {} })
      if (path === '/auth/login') {
        server.session = user((JSON.parse(String(init?.body)) as { username: string }).username)
        return json(200, server.session)
      }
      if (path === '/notes') return json(200, `notes of ${server.session.user?.id}`)
      if (path === '/danger') {
        if (server.over) return json(401, { code: 'unauthenticated', status: 401 })
        server.sent.push(server.session.user?.id ?? 'nobody')
        return server.fresh ? json(200, {}) : json(403, { code: 'reauth_required', status: 403 })
      }
      return json(404, {})
    },
  })
  // As a server with an adapter of its own, which may not say what it has.
  const adapter: AuthAdapter = { ...goxAuth(client), ...(o.info === false ? { info: undefined } : {}) }
  const qc: QueryClient = createQueryClient()
  const navigate = vi.fn()
  // In the order of createApplication: what asks and announces stands outside AuthProvider.
  render(
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <ConfirmProvider>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            <AuthProvider adapter={adapter} {...('expiredDialog' in o ? { expiredDialog: o.expiredDialog } : {})}>
              {ui}
            </AuthProvider>
          </NavigationProvider>
          <Toaster />
        </ConfirmProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const keys = () => JSON.stringify(qc.getQueryCache().getAll().map((q) => q.state.data))
  return {
    server,
    qc,
    navigate,
    keys,
    events: userEvent.setup(),
    /** Who the server says is there now, found by a refetch of the application's own. */
    refetch: async (session: Me) => {
      server.session = session
      await act(() => qc.refetchQueries({ queryKey: ['session'] }))
    },
  }
}

function Page() {
  const name = useSession()?.user?.name
  const client = useClient()
  // What the server sends depends on who asks.
  const notes = useQuery({ queryKey: ['notes'], queryFn: () => client.request<string>('/notes') })
  const danger = useAppMutation({ mutationFn: () => client.request('/danger', { method: 'POST' }), silentErrors: true })
  return (
    <>
      <p>user {name}</p>
      <p>{notes.data}</p>
      <input aria-label="Draft" />
      <button onClick={() => danger.mutate()}>Do it</button>
    </>
  )
}
const page = (
  <AuthGuard>
    <Page />
  </AuthGuard>
)
const draft = () => screen.getByLabelText('Draft', { selector: 'input' })
const dialog = () => screen.queryByRole('dialog', { name: 'Your session has ended' })

async function start(o?: { info?: boolean }) {
  const s = setup(page, o)
  await screen.findByText('notes of ada')
  await s.events.type(draft(), 'half written')
  return s
}

describe('when a refetch of the session finds somebody else', () => {
  it.each([true, false])('drops what the first user loaded and typed (server says what it has: %s)', async (info) => {
    const s = await start({ info })
    await s.refetch(user('bob'))
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(draft()).toHaveValue('')
    expect(s.keys()).not.toContain('notes of ada')
  })

  it('leaves everything to the same user with a new session', async () => {
    const s = await start({ info: false })
    await s.refetch({ ...user('ada'), csrf_token: 'renewed' })
    expect(draft()).toHaveValue('half written')
    expect(s.keys()).toContain('notes of ada')
    expect(dialog()).not.toBeInTheDocument()
  })

  it('keeps the page when it finds nobody, also a second time', async () => {
    const s = await start()
    await s.refetch(visitor)
    expect(await screen.findByRole('dialog', { name: 'Your session has ended' })).toHaveTextContent('Sign in again as ada')
    await s.refetch(visitor)
    expect(draft()).toHaveValue('half written')
    expect(screen.getByText('notes of ada')).toBeInTheDocument()
    expect(s.navigate).not.toHaveBeenCalled()

    await s.refetch(user('ada'))
    await waitFor(() => expect(dialog()).not.toBeInTheDocument())
    expect(draft()).toHaveValue('half written')
  })

  it.each([true, false])('drops it when another user signs in after nobody (server says what it has: %s)', async (info) => {
    const s = await start({ info })
    await s.refetch(visitor)
    const over = await screen.findByRole('dialog', { name: 'Your session has ended' })
    await s.events.type(within(over).getByLabelText('Username'), 'bob')
    await s.events.type(within(over).getByLabelText('Password'), 'secret{Enter}')
    expect(await screen.findByText('user bob')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect(draft()).toHaveValue('')
    expect(s.keys()).not.toContain('notes of ada')
  })

  it('cancels the question of the first user, and does not repeat the change as the second', async () => {
    const s = await start()
    await s.events.click(screen.getByRole('button', { name: 'Do it' }))
    await screen.findByRole('dialog', { name: 'Confirm it is you' })
    s.server.fresh = true
    await s.refetch(user('bob'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(s.server.sent).toEqual(['ada'])
  })
})

it('shows the sign-in form on a sign-in page reached after the session ended', async () => {
  function App() {
    const [at, setAt] = React.useState<'page' | 'login'>('page')
    return (
      <>
        <button onClick={() => setAt('login')}>Navigate</button>
        {at === 'page' ? page : <LoginPage />}
      </>
    )
  }
  const s = setup(<App />)
  await screen.findByText('notes of ada')
  await s.refetch(visitor)
  await screen.findByRole('dialog', { name: 'Your session has ended' })
  // As the back button of the browser would: the dialog covers the page's own links.
  act(() => void fireEvent.click(screen.getByText('Navigate', { selector: 'button' })))
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(dialog()).not.toBeInTheDocument()
  expect(s.navigate).not.toHaveBeenCalled()
})

it('does not ask for a change that was refused only after the user changed', async () => {
  const reauth = createReauth(() => 'password')
  let refuse!: (e: Error) => void
  const change = reauth.guard(() => new Promise((_, reject) => (refuse = reject)))
  reauth.cancel()
  refuse(new Error('reauth_required'))
  await expect(change).rejects.toThrow('reauth_required')
  expect(reauth.store.state).toBeNull()
})

describe('what the first user was asked or told', () => {
  /** A page that asks before it does something. */
  function Asking({ options, then }: { options?: Partial<ConfirmOptions>; then: (ok: boolean) => void }) {
    const confirm = useConfirm()
    const name = useSession()?.user?.name
    return (
      <>
        <p>user {name}</p>
        <button onClick={() => void confirm({ title: `Delete the notes of ${name}?`, confirmLabel: 'Delete', ...options }).then(then)}>Ask</button>
      </>
    )
  }
  const ask = async (props: React.ComponentProps<typeof Asking>) => {
    const s = setup(
      <AuthGuard>
        <Asking {...props} />
      </AuthGuard>,
    )
    await s.events.click(await screen.findByRole('button', { name: 'Ask' }))
    await screen.findByRole('alertdialog')
    return s
  }

  it('answers the question with no and takes the toasts away', async () => {
    const then = vi.fn()
    const s = await ask({ then })
    act(() => void toast('Note archived', { action: { label: 'Undo', onClick: () => {} } }))
    expect(await screen.findByText('Note archived')).toBeInTheDocument()
    await s.refetch(user('bob'))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(then).toHaveBeenCalledExactlyOnceWith(false)
    await waitFor(() => expect(screen.queryByText('Note archived')).not.toBeInTheDocument())
  })

  it('leaves both to the same user', async () => {
    const then = vi.fn()
    const s = await ask({ then })
    act(() => void announce('Note archived'))
    await s.refetch({ ...user('ada'), csrf_token: 'renewed' })
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(await screen.findByText('Note archived')).toBeInTheDocument()
    expect(then).not.toHaveBeenCalled()
  })

  it('does not let an action that ends late answer the next question', async () => {
    let finish!: () => void
    const then = vi.fn()
    const s = await ask({ then, options: { action: () => new Promise<void>((resolve) => (finish = resolve)) } })
    await s.events.click(screen.getByRole('button', { name: 'Delete' }))
    await s.refetch(user('bob'))
    await screen.findByText('user bob')
    await s.events.click(screen.getByRole('button', { name: 'Ask' }))
    await screen.findByRole('alertdialog', { name: 'Delete the notes of bob?' })
    await act(async () => finish())
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(then).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('answers with no when the session ends and no page is held', async () => {
    const then = vi.fn()
    const s = setup(
      <AuthGuard>
        <Asking then={then} />
      </AuthGuard>,
      { expiredDialog: null },
    )
    await s.events.click(await screen.findByRole('button', { name: 'Ask' }))
    await s.refetch(visitor)
    await waitFor(() => expect(then).toHaveBeenCalledExactlyOnceWith(false))
  })
})

describe('when there is nothing to hold', () => {
  it('goes to the sign-in page after a refetch, without a dialog for an ended session', async () => {
    const s = setup(page, { expiredDialog: null })
    await screen.findByText('notes of ada')
    await s.refetch(visitor)
    await waitFor(() => expect(s.navigate).toHaveBeenCalledWith(expect.stringContaining('/sign-in'), { replace: true }))
    expect(screen.queryByText('notes of ada')).not.toBeInTheDocument()
  })

  it('goes there after a refused request too', async () => {
    const s = setup(page, { expiredDialog: null })
    await screen.findByText('notes of ada')
    s.server.over = true
    s.server.session = visitor
    await s.events.click(screen.getByRole('button', { name: 'Do it' }))
    await waitFor(() => expect(s.navigate).toHaveBeenCalledWith(expect.stringContaining('/sign-in'), { replace: true }))
  })

  function Public() {
    const { status } = useAuth()
    const client = useClient()
    const danger = useAppMutation({ mutationFn: () => client.request('/danger', { method: 'POST' }), silentErrors: true })
    return (
      <>
        <p>{status}</p>
        <button onClick={() => danger.mutate()}>Do it</button>
      </>
    )
  }

  it.each(['refetch', 'request'])('shows a public page as signed out, without a dialog (%s)', async (how) => {
    const s = setup(<Public />)
    await screen.findByText('signed-in')
    if (how === 'refetch') await s.refetch(visitor)
    else {
      s.server.over = true
      s.server.session = visitor
      await s.events.click(screen.getByRole('button', { name: 'Do it' }))
    }
    expect(await screen.findByText('signed-out')).toBeInTheDocument()
    expect(dialog()).not.toBeInTheDocument()
    expect(s.navigate).not.toHaveBeenCalled()
  })

  it('closes the password question when the session ended and the page is left', async () => {
    function App() {
      const [at, setAt] = React.useState<'page' | 'login'>('page')
      const s = useAuth()
      return (
        <>
          <button onClick={() => setAt('login')}>Navigate</button>
          {at === 'page' ? page : <LoginPage />}
          <p>{s.status}</p>
        </>
      )
    }
    const s = setup(<App />)
    await screen.findByText('notes of ada')
    await s.events.click(screen.getByRole('button', { name: 'Do it' }))
    await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await s.refetch(visitor)
    act(() => void fireEvent.click(screen.getByText('Navigate', { selector: 'button' })))
    await screen.findByRole('button', { name: 'Sign in' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

it('ignores an answer of nobody that arrives after a new sign-in', async () => {
  const s = setup(page)
  await screen.findByText('notes of ada')
  await s.refetch(visitor)
  const over = await screen.findByRole('dialog', { name: 'Your session has ended' })
  let arrive!: () => void
  s.server.slow = new Promise<void>((resolve) => (arrive = resolve))
  const asked = s.server.asked
  act(() => void s.qc.refetchQueries({ queryKey: ['session'] }))
  await waitFor(() => expect(s.server.asked).toBe(asked + 1))
  s.server.slow = undefined
  await s.events.type(within(over).getByLabelText('Username'), 'bob')
  await s.events.type(within(over).getByLabelText('Password'), 'secret{Enter}')
  expect(await screen.findByText('user bob')).toBeInTheDocument()
  await act(async () => {
    arrive()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
  expect(screen.getByText('user bob')).toBeInTheDocument()
  expect(dialog()).not.toBeInTheDocument()
})
