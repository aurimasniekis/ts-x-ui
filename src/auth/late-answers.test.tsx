import { QueryClientProvider, useQueryClient, type DefaultOptions, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient, useAppMutation, useClient, useSender, type Client } from '../api/index.js'
import { useUploads } from '../inputs/index.js'
import { useRunJob } from '../jobs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { announce, toast, Toaster } from '../notifications/index.js'
import { TokenDialog, TokenList } from '../tokens/index.js'
import { useCleanup } from '../storage/index.js'
import { PulseConnection } from '../pulse/index.js'
import { SectionForm, SettingsTextField, useSettings } from '../settings/index.js'
import { useUserActions } from '../users/index.js'
import { useWebhookActions, WebhookList } from '../webhooks/index.js'
import { AuthGuard, AuthProvider, goxAuth, PasswordForm, useAuth, type Me } from './index.js'

const session = (id: string, token = `t-${id}`): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: token, providers: [] })
const visitor: Me = { ...session('nobody'), authenticated: false, user: null }
const hook = { id: 'w1', name: 'Build hook', url: 'https://example.com/hook', enabled: true, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }

const pulse = { state: 'connected', pending: 1, published: 0, dead: 0, refused: { id: 'e1', subject: 'order.made', error: 'No.', since: '2026-01-01T00:00:00Z' } }

/** A server whose changes are answered when the test says so. */
function server() {
  const s = {
    session: session('ada'),
    /** What the next changes are answered with. */
    status: 200,
    code: 'broken',
    sent: [] as string[],
    /** A read that is answered when the test says so, like a change. */
    holdRead: '',
    /** A server that answers /auth/me with 401 when nobody is there. */
    unauthorized: false,
    /** Whether /auth/me is answered only when the test says so. */
    slowMe: false,
    meWaiting: [] as (() => void)[],
    waiting: [] as (() => void)[],
    /** The settings as they are stored, once somebody saved them, with their version. */
    title: undefined as string | undefined,
    version: 1,
    /** What happens there right after a change was made. */
    afterwards: undefined as (() => void) | undefined,
    client: undefined as unknown as Client,
  }
  const json = (status: number, body: unknown, version = s.version) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json', ETag: `"${version}"` } })
  s.client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '').split('?')[0]!
      const method = init?.method ?? 'GET'
      if (path === '/auth/me') {
        // Answered as it is when asked, and let go later when the test says so.
        const answer = s.unauthorized ? json(401, { code: 'unauthenticated', status: 401, detail: 'Sign in.' }) : json(200, s.session)
        if (s.slowMe) await new Promise<void>((r) => s.meWaiting.push(r))
        return answer
      }
      if (path === '/features') return json(200, { name: 'App', version: '1', features: {} })
      if (method === 'GET') {
        if (path === s.holdRead) {
          await new Promise<void>((r) => s.waiting.push(r))
          init?.signal?.throwIfAborted()
          return json(200, path === '/pulse/status' ? pulse : hook)
        }
        if (path === '/auth/tokens') return json(200, [{ id: 't1', name: 'deploy', hint: 'abcd', permissions: [], created_at: '2026-01-01T00:00:00Z', expires_at: null, last_used_at: null }])
        if (path === '/access') return json(200, { roles: [], permissions: [] })
        if (path === '/webhooks') return json(200, { items: [hook] })
        if (path === '/settings/general') return json(200, { title: s.title ?? `title of ${s.session.user?.id}` })
        if (path === '/pulse/status') return json(200, pulse)
        if (path.startsWith('/users/')) return json(200, { id: 'u2', username: 'grace', roles: [] })
        if (path === '/export') {
          await new Promise<void>((r) => s.waiting.push(r))
          return json(200, {})
        }
        return json(200, {})
      }
      s.sent.push(`${method} ${path}`)
      const { status, code } = s
      const saves = path === '/settings/general'
      if (saves && new Headers(init?.headers).get('If-Match') !== `"${s.version}"`) return json(412, { code: 'conflict', status: 412, detail: 'Another version.' })
      await new Promise<void>((r) => s.waiting.push(r))
      if (saves && status < 400) {
        s.version++
        s.title = (JSON.parse(init?.body as string) as { title: string }).title
      }
      const { version, title } = s
      s.afterwards?.()
      if (status >= 400) return json(status, { code, status, detail: 'The server said no.' })
      return json(200, { id: 'w1', name: 'Build hook', username: 'grace', disabled: true, secret: 'whsec_new', status: 'succeeded', title, token: 'tok_new', hint: 'abcd', expires_at: null, ...(path.startsWith('/pulse/') && { ...pulse, refused: undefined }) }, version)
    },
  })
  return s
}

function setup(ui: React.ReactNode, o: { guard?: boolean; auth?: boolean; changes?: DefaultOptions['mutations']; dialog?: React.ReactNode } = {}) {
  const s = server()
  const qc: QueryClient = createQueryClient({ defaultOptions: { mutations: o.changes } })
  const navigate = vi.fn()
  const adapter = goxAuth(s.client)
  const tree = (children: React.ReactNode) => {
    const inner = o.auth === false ? children : (
      <AuthProvider adapter={adapter} expiredDialog={o.dialog}>{o.guard === false ? <SignedIn>{children}</SignedIn> : <AuthGuard>{children}</AuthGuard>}</AuthProvider>
    )
    return (
      <QueryClientProvider client={qc}>
        <ApiProvider client={s.client}>
          <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
            {inner}
            <Toaster />
          </NavigationProvider>
        </ApiProvider>
      </QueryClientProvider>
    )
  }
  const view = render(tree(ui))
  return {
    s,
    qc,
    navigate,
    unmount: () => view.unmount(),
    events: userEvent.setup(),
    show: (next: React.ReactNode) => view.rerender(tree(next)),
    /** Somebody else, or nobody, is in the tab by now. */
    become: async (next: Me) => {
      s.session = next
      await act(() => qc.refetchQueries({ queryKey: ['session'] }))
    },
    /**
     * The same while a change below /auth/ is on its way: the client holds its
     * own question back until that is answered, so the session is stored as a
     * sign-in form would store it.
     */
    arrive: async (next: Me) => {
      s.session = next
      await act(async () => void qc.setQueriesData({ queryKey: ['session'] }, next))
    },
    /** Waits until the server was asked, however many times. */
    asked: (n = 1) => waitFor(() => expect(s.waiting).toHaveLength(n)),
    answer: async () => {
      await act(async () => {
        s.waiting.splice(0).forEach((r) => r())
        await new Promise((r) => setTimeout(r, 30))
      })
    },
  }
}

/** A page without an AuthGuard. */
function SignedIn({ children }: { children: React.ReactNode }) {
  return useAuth().me ? <>{children}</> : null
}

// Sonner's toasts stay in its store between tests.
const seen = () => toast.getHistory().length
const notices = (from: number) => toast.getHistory().slice(from).map((t) => String('title' in t ? t.title : ''))

type Hooks = {
  users: ReturnType<typeof useUserActions>
  webhooks: ReturnType<typeof useWebhookActions>
  job: ReturnType<typeof useRunJob>
  cleanup: ReturnType<typeof useCleanup>
}

const grace = { id: 'u2', username: 'grace', display_name: 'Grace', roles: [], disabled: false, has_password: true, two_factor_enabled: true, created_at: '' }
const actions: [string, (h: Hooks) => void, success: boolean, failure: boolean][] = [
  ['disabling a user', (h) => h.users.setDisabled.mutate({ id: 'u2', disabled: true }), true, true],
  ['turning off two-factor of a user', (h) => h.users.resetTwoFactor.mutate(grace), true, true],
  ['deleting a user', (h) => h.users.remove.mutate(grace), true, true],
  ['testing a webhook', (h) => h.webhooks.test.mutate(hook), true, true],
  ['deleting a webhook', (h) => h.webhooks.remove.mutate(hook), true, true],
  ['sending a delivery again', (h) => h.webhooks.retry.mutate({ id: 'd1' } as never), true, true],
  ['running a job', (h) => h.job.mutate('backup'), true, true],
  // Its dialog shows the error itself.
  ['cleaning up storage', (h) => h.cleanup.run.mutate(30), true, false],
]

function Actions({ to }: { to: { current?: Hooks } }) {
  const all: Hooks = { users: useUserActions(), webhooks: useWebhookActions(), job: useRunJob(), cleanup: useCleanup({ id: 'logs', label: 'Logs' }) }
  React.useEffect(() => {
    to.current = all
  })
  return <p>ready</p>
}

describe.each([
  ['somebody else', session('bob')],
  ['nobody', visitor],
])('an answer that comes when %s is signed in', (_, next) => {
  describe.each(actions)('after %s', (_, run, success, failure) => {
    it.each([
      [200, success],
      [500, failure],
    ])('says nothing (HTTP %i)', async (status, speaks) => {
      // First that it does speak to who asked.
      for (const late of [false, true]) {
        if (late && !speaks) continue
        const to: { current?: Hooks } = {}
        const t = setup(<Actions to={to} />)
        await screen.findByText('ready')
        const from = seen()
        t.s.status = status
        act(() => run(to.current!))
        await t.asked()
        if (late) await t.become(next)
        await t.answer()
        if (!late) expect(notices(from).length).toBe(speaks ? 1 : 0)
        else expect(notices(from)).toEqual([])
        t.unmount()
      }
    })
  })
})

const bob = session('bob')

type OwnProps = { done: () => void; failed: () => void; rejected: (e: unknown) => void; settled?: (...a: unknown[]) => void; invalidate?: string[][] }

/** A change of an application's own, with everything a late answer could do. */
function Own({ done, failed, rejected, settled = () => {}, invalidate }: OwnProps) {
  const client = useClient()
  const save = useAppMutation({
    mutationFn: () => client.request('/own', { method: 'POST' }),
    success: 'Saved the plan of Ada.',
    invalidate,
    onSuccess: done,
    onError: failed,
  })
  return (
    <>
      <p>{save.isError ? 'failed' : save.isSuccess ? 'succeeded' : 'ready'}</p>
      <button onClick={() => void save.mutateAsync().then(done, rejected)}>Save</button>
      <button onClick={() => save.mutate(undefined, { onSuccess: done, onError: failed, onSettled: (data, error) => settled(data, error) })}>Send</button>
      <button onClick={() => void save.mutateAsync(undefined, { onSuccess: done, onError: failed, onSettled: (data, error) => settled(data, error) }).catch(rejected)}>Send and wait</button>
    </>
  )
}

describe('a change of useAppMutation', () => {
  const start = async (o?: Parameters<typeof setup>[1], status = 200) => {
    const done = vi.fn()
    const failed = vi.fn()
    const rejected = vi.fn()
    const t = setup(<Own done={done} failed={failed} rejected={rejected} />, o)
    await screen.findByText('ready')
    const from = seen()
    t.s.status = status
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    await t.asked()
    return { ...t, done, failed, rejected, from }
  }

  it.each([200, 500])('runs no callback and holds no result for somebody else (HTTP %i)', async (status) => {
    const t = await start({ guard: false }, status)
    await t.become(bob)
    await t.answer()
    expect(notices(t.from)).toEqual([])
    expect(t.done).not.toHaveBeenCalled()
    expect(t.failed).not.toHaveBeenCalled()
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone', status: 0 }))
    expect(screen.getByText('ready')).toBeInTheDocument()
  })

  it.each([
    ['Send', 200],
    ['Send', 500],
    ['Send and wait', 200],
    ['Send and wait', 500],
  ])('tells what was given with the change only that it is over (%s, HTTP %i)', async (name, status) => {
    const done = vi.fn()
    const failed = vi.fn()
    const settled = vi.fn()
    const t = setup(<Own done={done} failed={failed} settled={settled} rejected={() => {}} />, { guard: false })
    await screen.findByText('ready')
    t.s.status = status
    await t.events.click(screen.getByRole('button', { name }))
    await t.asked()
    await t.become(bob)
    await t.answer()
    expect(done).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
    expect(settled.mock.calls).toEqual([[undefined, null]])
  })

  it.each([
    ['the same user', 200, 'Saved the plan of Ada.'],
    ['the same user', 500, 'The server said no.'],
  ])('answers %s after the session was renewed (HTTP %i)', async (_, status, text) => {
    const t = await start(undefined, status)
    await t.become(session('ada', 'renewed'))
    await t.answer()
    expect(notices(t.from)).toEqual([text])
  })

  it('answers the same user who was away meanwhile', async () => {
    const t = await start({ guard: false })
    await t.become(bob)
    await t.become(session('ada', 'again'))
    await t.answer()
    expect(notices(t.from)).toEqual(['Saved the plan of Ada.'])
  })

  it('answers who has left the page', async () => {
    const t = await start()
    t.show(<p>another page</p>)
    await t.answer()
    expect(notices(t.from)).toEqual(['Saved the plan of Ada.'])
  })

  it('announces only to who sent it, also on a page with a guard', async () => {
    const t = await start()
    await t.become(bob)
    await t.answer()
    expect(notices(t.from)).toEqual([])
  })

  it('answers an application without accounts', async () => {
    const t = await start({ auth: false })
    await t.answer()
    expect(notices(t.from)).toEqual(['Saved the plan of Ada.'])
    expect(t.done).toHaveBeenCalled()
  })
})

it('shows the new secret of a webhook only to who asked for it', async () => {
  for (const late of [false, true]) {
    const t = setup(<WebhookList />, { guard: false })
    await t.events.click(await screen.findByRole('button', { name: /Actions|More/ }))
    await t.events.click(await screen.findByRole('menuitem', { name: 'New signing secret' }))
    await t.events.click(await screen.findByRole('button', { name: 'Replace secret' }))
    await t.asked()
    if (late) await t.become(bob)
    await t.answer()
    expect(screen.queryByText('whsec_new') !== null).toBe(!late)
    t.unmount()
  }
})

describe.each([
  ['somebody else', bob],
  ['nobody', visitor],
])('the pages of the library when %s is signed in', (_, next) => {
  /** Runs it twice: for who asked, then late. */
  const both = async (ui: React.ReactNode, send: (t: ReturnType<typeof setup>) => Promise<void>, check: (late: boolean, said: string[]) => void, how: 'become' | 'arrive' = 'arrive') => {
    for (const late of [false, true]) {
      const t = setup(ui, { guard: false })
      await screen.findByText('start', { selector: 'p' })
      const from = seen()
      await send(t)
      await t.asked()
      if (late) await t[how](next)
      await t.answer()
      check(late, notices(from))
      t.unmount()
    }
  }
  const page = (ui: React.ReactNode) => (
    <>
      <p>start</p>
      {ui}
    </>
  )

  it('shows no new API token', () =>
    both(
      page(<TokenDialog onClose={() => {}} />),
      async (t) => {
        await t.events.type(await screen.findByRole('textbox', { name: /Name/ }), 'ci')
        await t.events.click(screen.getByRole('button', { name: 'Create token' }))
      },
      (late) => expect(screen.queryByText('Copy your token now') !== null).toBe(!late),
    ))

  it('does not say that a token was revoked', () =>
    both(
      page(<TokenList />),
      async (t) => {
        await t.events.click(await screen.findByRole('button', { name: 'Revoke deploy' }))
        await t.events.click(await screen.findByRole('button', { name: 'Revoke token' }))
      },
      (late, said) => expect(said).toEqual(late ? [] : ['deploy was revoked.']),
    ))

  it('does not say that a password was changed', () =>
    both(
      page(<PasswordForm />),
      async (t) => {
        await t.events.type(await screen.findByLabelText('Current password'), 'old password 1')
        await t.events.type(screen.getByLabelText('New password'), 'new password 123')
        await t.events.type(screen.getByLabelText('Repeat the new password'), 'new password 123')
        await t.events.click(screen.getByRole('button', { name: 'Change password' }))
      },
      (late, said) => expect(said).toHaveLength(late ? 0 : 1),
    ))

  it('does not open a record that "Change" loaded', () =>
    both(
      page(<WebhookList />),
      async (t) => {
        t.s.holdRead = '/webhooks/w1'
        await t.events.click(await screen.findByRole('button', { name: /Actions|More/ }))
        await t.events.click(await screen.findByRole('menuitem', { name: 'Change' }))
      },
      (late) => expect(screen.queryByRole('dialog', { name: 'Change Build hook' }) !== null).toBe(!late),
      'become',
    ))
})

function SignOut() {
  const { signOut } = useAuth()
  return <button onClick={() => void signOut()}>Leave</button>
}

it('says that a sign-out failed only to who signed out', async () => {
  for (const late of [false, true]) {
    const t = setup(<SignOut />, { guard: false })
    await screen.findByRole('button', { name: 'Leave' })
    const from = seen()
    t.s.status = 500
    await t.events.click(screen.getByRole('button', { name: 'Leave' }))
    await t.asked()
    if (late) await t.arrive(bob)
    await t.answer()
    expect(notices(from)).toHaveLength(late ? 0 : 1)
    t.unmount()
  }
})

it('asks nobody for the password when a refusal comes late', async () => {
  const t = setup(<Own done={() => {}} failed={() => {}} rejected={() => {}} />)
  await screen.findByText('ready')
  t.s.status = 403
  t.s.code = 'reauth_required'
  await t.events.click(screen.getByRole('button', { name: 'Save' }))
  await t.asked()
  await t.become(visitor)
  await t.answer()
  expect(screen.getByText('Your session has ended')).toBeInTheDocument()
  expect(screen.queryByText('Confirm it is you')).not.toBeInTheDocument()
})

function General({ invalidate }: { invalidate?: string[][] }) {
  const settings = useSettings<{ title: string }>('general')
  return (
    <SectionForm settings={settings} invalidate={invalidate} noun="The settings">
      <SettingsTextField name="title" label="Title" />
    </SectionForm>
  )
}

it('takes the answer of a save of settings only for who saved', async () => {
  const t = setup(<General />)
  const field = await screen.findByDisplayValue('title of ada')
  await t.events.type(field, '!')
  const from = seen()
  await t.events.click(screen.getByRole('button', { name: 'Save' }))
  await t.asked()
  await t.become(bob)
  await screen.findByDisplayValue('title of bob')
  await t.answer()
  expect(notices(from)).toEqual([])
  expect(screen.getByDisplayValue('title of bob')).toBeInTheDocument()
  expect(JSON.stringify(t.qc.getQueryData(['settings', 'general']))).not.toContain('title of ada!')
})

it('calls onDone of an upload only for who added the file', async () => {
  for (const late of [false, true]) {
    const onDone = vi.fn()
    let finish: () => void
    function Uploads() {
      const uploads = useUploads({ upload: () => new Promise<void>((r) => (finish = r)), onDone })
      return <button onClick={() => uploads.add([new File(['x'], 'a.txt')])}>Add</button>
    }
    const t = setup(<Uploads />, { guard: false })
    await t.events.click(await screen.findByRole('button', { name: 'Add' }))
    if (late) await t.become(bob)
    await act(async () => finish())
    expect(onDone).toHaveBeenCalledTimes(late ? 0 : 1)
    t.unmount()
  }
})

it('saves a download only for who asked for it', async () => {
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  for (const late of [false, true]) {
    click.mockClear()
    const t = setup(<p>page</p>)
    await screen.findByText('page')
    const download = t.s.client.download('/export')
    await t.asked()
    if (late) await t.become(bob)
    await t.answer()
    await download
    expect(click).toHaveBeenCalledTimes(late ? 0 : 1)
    t.unmount()
  }
  click.mockRestore()
})

/** Everything of Own as a spy, and the page once it is there. */
async function own(o: Parameters<typeof setup>[1] = {}, more: Partial<OwnProps> = {}) {
  const spies = { done: vi.fn(), failed: vi.fn(), rejected: vi.fn(), settled: vi.fn() }
  const t = setup(<Own {...spies} {...more} />, o)
  await screen.findByText('ready')
  const from = seen()
  return { ...t, ...spies, said: () => notices(from), press: async (name = 'Save') => (await t.events.click(screen.getByRole('button', { name })), await t.asked()) }
}
const ENDED = 'Your session has ended'
const again = session('ada', 'again')
const wait = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)))

describe('an answer that comes while the session dialog is open', () => {
  it.each([
    [200, 'Saved the plan of Ada.'],
    [500, 'The server said no.'],
  ])('waits, and is told to the same person after signing in again (HTTP %i)', async (status, text) => {
    const t = await own()
    t.s.status = status
    await t.press('Send')
    await t.become(visitor)
    expect(await screen.findByText(ENDED)).toBeInTheDocument()
    await t.answer()
    expect(t.said()).toEqual([])
    expect(t.settled).not.toHaveBeenCalled()
    await t.become(again)
    await wait()
    expect(t.said()).toEqual([text])
    expect(status === 200 ? t.done : t.failed).toHaveBeenCalled()
    expect(t.settled).toHaveBeenCalledTimes(1)
    expect(t.s.sent).toHaveLength(1)
  })

  it('waits for the second factor too', async () => {
    const t = await own()
    await t.press()
    await t.become(visitor)
    await t.answer()
    await t.become({ ...again, limited: true, two_factor_enabled: true })
    await wait()
    expect(t.said()).toEqual([])
    await t.become(again)
    await waitFor(() => expect(t.said()).toEqual(['Saved the plan of Ada.']))
  })

  it('is told after signing in in another tab, as with single sign-on', async () => {
    const t = await own()
    await t.press()
    await t.become(visitor)
    await t.answer()
    t.s.session = again
    act(() => void window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(t.said()).toEqual(['Saved the plan of Ada.']))
    expect(screen.queryByText(ENDED)).not.toBeInTheDocument()
  })

  it('waits also when another request found out that the session ended', async () => {
    const t = await own()
    await t.press()
    await act(() => t.qc.fetchQuery({ queryKey: ['other'], retry: false, queryFn: () => Promise.reject(new ApiError(401, 'unauthenticated', 'Sign in.')) }).catch(() => {}))
    expect(await screen.findByText(ENDED)).toBeInTheDocument()
    await t.answer()
    expect(t.said()).toEqual([])
    t.s.session = again
    act(() => void window.dispatchEvent(new Event('focus')))
    await waitFor(() => expect(t.said()).toEqual(['Saved the plan of Ada.']))
  })

  it.each([200, 500])('is not told to somebody else who signs in (HTTP %i)', async (status) => {
    const t = await own()
    t.s.status = status
    await t.press()
    await t.become(visitor)
    await t.answer()
    expect(t.rejected).not.toHaveBeenCalled()
    await t.become(bob)
    await wait()
    expect(t.said()).toEqual([])
    expect(t.done).not.toHaveBeenCalled()
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
  })

  it('ends with "Sign out instead"', async () => {
    const t = await own()
    await t.press()
    await t.become(visitor)
    await t.answer()
    t.s.status = 200
    await t.events.click(await screen.findByRole('button', { name: 'Sign out instead' }))
    await t.asked()
    await t.answer()
    expect(t.said()).toEqual([])
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
  })

  it("ends when the guard's page is left", async () => {
    const rejected = vi.fn()
    const page = <Own done={() => {}} failed={() => {}} rejected={rejected} />
    const t = setup(<AuthGuard>{page}</AuthGuard>, { guard: false })
    const from = seen()
    await t.events.click(await screen.findByRole('button', { name: 'Save' }))
    await t.asked()
    await t.become(visitor)
    await t.answer()
    expect(rejected).not.toHaveBeenCalled()
    t.show(<p>a public page</p>)
    await waitFor(() => expect(rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' })))
    expect(notices(from)).toEqual([])
  })

  it('ends when the application is taken away', async () => {
    const t = await own()
    await t.press()
    await t.become(visitor)
    await t.answer()
    t.unmount()
    await waitFor(() => expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' })))
  })

  it('leaves a refusal over the session to the dialog', async () => {
    const t = await own()
    t.s.status = 401
    t.s.code = 'unauthenticated'
    await t.press()
    await t.become(visitor)
    await t.answer()
    expect(t.said()).toEqual([])
    await t.become(again)
    await wait()
    expect(t.said()).toEqual([expect.stringContaining('Your last action may not have been carried out')])
  })

  it('shows such a refusal as it comes over a dialog of the application', async () => {
    const t = await own({ dialog: <p>my dialog</p> })
    t.s.status = 401
    t.s.code = 'unauthenticated'
    await t.press()
    await t.become(visitor)
    await t.answer()
    expect(t.said()).toEqual(['The server said no.'])
  })

  it('shows the new secret of a webhook afterwards', async () => {
    const t = setup(<WebhookList />)
    await t.events.click(await screen.findByRole('button', { name: /Actions|More/ }))
    await t.events.click(await screen.findByRole('menuitem', { name: 'New signing secret' }))
    await t.events.click(await screen.findByRole('button', { name: 'Replace secret' }))
    await t.asked()
    await t.become(visitor)
    await t.answer()
    expect(screen.queryByText('whsec_new')).not.toBeInTheDocument()
    await t.become(again)
    expect(await screen.findByText('whsec_new')).toBeInTheDocument()
  })

  it('shows a new API token afterwards', async () => {
    const t = setup(<TokenDialog onClose={() => {}} />)
    await t.events.type(await screen.findByRole('textbox', { name: /Name/ }), 'ci')
    await t.events.click(screen.getByRole('button', { name: 'Create token' }))
    await t.asked()
    // The change is below /auth/, so the session is stored and not asked for.
    await t.arrive(visitor)
    await t.answer()
    expect(screen.queryByText('Copy your token now')).not.toBeInTheDocument()
    await t.become(again)
    expect(await screen.findByText('Copy your token now')).toBeInTheDocument()
  })

  it('opens what "Change" loaded afterwards', async () => {
    const t = setup(<WebhookList />)
    t.s.holdRead = '/webhooks/w1'
    await t.events.click(await screen.findByRole('button', { name: /Actions|More/ }))
    await t.events.click(await screen.findByRole('menuitem', { name: 'Change' }))
    await t.asked()
    await t.become(visitor)
    await t.answer()
    expect(screen.queryByRole('dialog', { name: 'Change Build hook' })).not.toBeInTheDocument()
    await t.become(again)
    expect(await screen.findByRole('dialog', { name: 'Change Build hook' })).toBeInTheDocument()
    expect(document.querySelector('.animate-spin')).toBeNull()
  })

  it('takes over saved settings, so that they can be saved again', async () => {
    const t = setup(<General />)
    const from = seen()
    await t.events.type(await screen.findByDisplayValue('title of ada'), '!')
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    await t.asked()
    await t.become(visitor)
    await t.answer()
    await t.become(again)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
    await t.events.type(screen.getByDisplayValue('title of ada!'), '?')
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    await t.asked()
    await t.answer()
    expect(notices(from)).toEqual(['The settings were saved.', 'The settings were saved.'])
    expect(screen.queryByText(/Someone else/)).not.toBeInTheDocument()
  })

  it.each([
    ['the same person', again, 1],
    ['somebody else', bob, 0],
  ])('calls onDone of an upload for %s', async (_, next, times) => {
    const onDone = vi.fn()
    let finish: () => void
    function Uploads() {
      const uploads = useUploads({ upload: () => new Promise<void>((r) => (finish = r)), onDone })
      return <button onClick={() => uploads.add([new File(['x'], 'a.txt')])}>Add</button>
    }
    const t = setup(<Uploads />)
    await t.events.click(await screen.findByRole('button', { name: 'Add' }))
    await t.become(visitor)
    await act(async () => finish())
    expect(onDone).not.toHaveBeenCalled()
    await t.become(next)
    await wait()
    expect(onDone).toHaveBeenCalledTimes(times)
  })

  it.each([
    ['the same person', again, 1],
    ['somebody else', bob, 0],
  ])('saves a download for %s', async (_, next, times) => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    const t = setup(<p>page</p>)
    await screen.findByText('page')
    const download = t.s.client.download('/export')
    await t.asked()
    await t.become(visitor)
    await t.answer()
    expect(click).not.toHaveBeenCalled()
    await t.become(next)
    await download
    expect(click).toHaveBeenCalledTimes(times)
    click.mockRestore()
  })

  it('says over the dialog that signing out failed', async () => {
    const t = await own()
    await t.become(visitor)
    t.s.status = 500
    await t.events.click(await screen.findByRole('button', { name: 'Sign out instead' }))
    await t.asked()
    await t.answer()
    expect(t.said()).toEqual([expect.stringContaining('The server could not be told')])
  })
})

/** A sign-in of the application's own, made with useAppMutation. */
function OwnSignIn({ done, failed, always }: { done: () => void; failed: () => void; always?: boolean }) {
  const auth = useAuth()
  const client = useClient()
  const signIn = useAppMutation({
    mutationFn: async () => {
      await client.request('/auth/login', { method: 'POST', body: {} })
      return auth.adapter.me()
    },
    success: 'Welcome back.',
    onSuccess: (me) => {
      auth.store(me)
      done()
    },
    onError: failed,
  })
  if (!auth.expired && !always) return null
  return (
    <div role="dialog" aria-label="Own">
      <button disabled={signIn.isPending} onClick={() => signIn.mutate()}>
        Own sign in
      </button>
    </div>
  )
}

describe("a sign-in of the application's own", () => {
  async function ended(status = 200) {
    const spies = { done: vi.fn(), failed: vi.fn() }
    const t = await own({ dialog: <OwnSignIn {...spies} /> })
    await t.become(visitor)
    const button = await screen.findByRole('button', { name: 'Own sign in' })
    t.s.status = status
    const press = async () => {
      await t.events.click(button)
      await t.asked()
    }
    return { ...t, signIn: spies, button, press }
  }

  it.each([
    ['the same person', again],
    ['another account', bob],
  ])('in a dialog of its own finishes for %s', async (_, next) => {
    const t = await ended()
    await t.press()
    t.s.session = next
    await t.answer()
    expect(t.said()).toEqual(['Welcome back.'])
    expect(t.signIn.done).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Own' })).not.toBeInTheDocument())
  })

  it('in a dialog of its own says that the password was wrong', async () => {
    const t = await ended(401)
    t.s.code = 'invalid_credentials'
    await t.press()
    await t.answer()
    expect(t.said()).toEqual(['The server said no.'])
    expect(t.signIn.failed).toHaveBeenCalledTimes(1)
    expect(t.button).toBeEnabled()
  })

  it('in a dialog of its own goes on to a second factor', async () => {
    const t = await ended()
    await t.press()
    t.s.session = { ...again, limited: true, two_factor_enabled: true }
    await t.answer()
    expect(t.said()).toEqual(['Welcome back.'])
    expect(t.signIn.done).toHaveBeenCalledTimes(1)
    // The sign-in page asks for the code.
    await waitFor(() => expect(t.navigate).toHaveBeenCalled())
  })

  it.each([200, 401])('on a page of its own is told the answer where /auth/me gives 401 (HTTP %i)', async (status) => {
    const done = vi.fn()
    const failed = vi.fn()
    const t = setup(<OwnSignIn done={done} failed={failed} always />, { guard: false })
    await screen.findByRole('button', { name: 'Own sign in' })
    t.s.unauthorized = true
    await act(() => t.qc.fetchQuery({ queryKey: ['other'], retry: false, queryFn: () => Promise.reject(new ApiError(401, 'unauthenticated', 'Sign in.')) }).catch(() => {}))
    // The session is asked for, with its retries.
    await waitFor(() => expect(t.qc.getQueryState(['session'])?.status).toBe('error'), { timeout: 10_000 })
    t.s.status = status
    t.s.code = 'invalid_credentials'
    await t.events.click(screen.getByRole('button', { name: 'Own sign in' }))
    await t.asked()
    if (status === 200) {
      t.s.unauthorized = false
      t.s.session = again
    }
    await t.answer()
    await waitFor(() => expect(status === 200 ? done : failed).toHaveBeenCalledTimes(1))
  }, 20_000)

  /**
   * A request is refused with 401 while /auth/me is still on its way. That /auth/me is
   * answered as it was asked: nobody, so the page asks for the session and waits.
   */
  async function refusedWhileSlow(t: ReturnType<typeof setup>) {
    t.s.slowMe = true
    t.s.unauthorized = true
    await act(() => t.qc.fetchQuery({ queryKey: ['other'], retry: false, queryFn: () => Promise.reject(new ApiError(401, 'unauthenticated', 'Sign in.')) }).catch(() => {}))
    await waitFor(() => expect(t.s.meWaiting).toHaveLength(1))
    // Later asks, such as the sign-in's own, are answered at once.
    t.s.slowMe = false
  }
  /** Lets the held /auth/me go, now that the answer it was asked for is out of date. */
  const letMeGo = (t: ReturnType<typeof setup>) => act(async () => {
    t.s.meWaiting.splice(0).forEach((r) => r())
    await new Promise((r) => setTimeout(r, 30))
  })

  it('is told of a wrong password while /auth/me is late and finds nobody', async () => {
    const done = vi.fn()
    const failed = vi.fn()
    const t = setup(<OwnSignIn done={done} failed={failed} always />, { guard: false })
    await screen.findByRole('button', { name: 'Own sign in' })
    const from = seen()
    await refusedWhileSlow(t)
    t.s.status = 401
    t.s.code = 'invalid_credentials'
    await t.events.click(screen.getByRole('button', { name: 'Own sign in' }))
    await t.asked()
    await t.answer()
    await letMeGo(t)
    await waitFor(() => expect(failed).toHaveBeenCalledTimes(1))
    expect(done).not.toHaveBeenCalled()
    expect(notices(from)).toEqual(['The server said no.'])
  })

  it("finishes another account's sign-in while /auth/me is late and finds nobody", async () => {
    const done = vi.fn()
    const failed = vi.fn()
    const t = setup(<OwnSignIn done={done} failed={failed} always />, { guard: false })
    await screen.findByRole('button', { name: 'Own sign in' })
    const from = seen()
    await refusedWhileSlow(t)
    // The server signs the other account in when it takes the password, and answers at once.
    t.s.afterwards = () => {
      t.s.unauthorized = false
      t.s.session = bob
    }
    await t.events.click(screen.getByRole('button', { name: 'Own sign in' }))
    await t.asked()
    await t.answer()
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1))
    expect(failed).not.toHaveBeenCalled()
    expect(notices(from)).toEqual(['Welcome back.'])
    // The /auth/me asked before the sign-in comes last: the other account stays signed in.
    await letMeGo(t)
    expect(t.qc.getQueryData<Me>(['session'])?.user?.id).toBe('bob')
  })
})

describe('a change that the page sends behind the open session dialog', () => {
  async function behind(status: number) {
    const spies = { done: vi.fn(), failed: vi.fn(), rejected: vi.fn() }
    const save: { current?: () => void } = {}
    function Autosave() {
      const client = useClient()
      const change = useAppMutation({ mutationFn: () => client.request('/plans', { method: 'POST' }), success: 'Saved the plan of Ada.', onSuccess: spies.done, onError: spies.failed })
      React.useEffect(() => {
        save.current = () => void change.mutateAsync().catch(spies.rejected)
      })
      return <p>ready</p>
    }
    const t = setup(<Autosave />)
    await screen.findByText('ready')
    await t.become(visitor)
    expect(await screen.findByText(ENDED)).toBeInTheDocument()
    t.s.status = status
    const from = seen()
    act(() => save.current!())
    await t.asked()
    return { ...t, ...spies, said: () => notices(from) }
  }

  it.each([200, 500])('says nothing to somebody else who has signed in by then (HTTP %i)', async (status) => {
    const t = await behind(status)
    await t.arrive(bob)
    await t.answer()
    expect(t.said()).toEqual([])
    expect(t.done).not.toHaveBeenCalled()
    expect(t.failed).not.toHaveBeenCalled()
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
  })

  it('is answered as it comes while nobody else is there', async () => {
    const t = await behind(500)
    await t.answer()
    expect(t.said()).toEqual(['The server said no.'])
    expect(t.failed).toHaveBeenCalledTimes(1)
  })
})

describe('without a page to hold', () => {
  it.each([
    ['the same person', again, ['Saved the plan of Ada.']],
    ['nobody', visitor, []],
  ])('asks who is there after a refusal, and answers only the sender (%s)', async (_, next, said) => {
    const t = await own({ guard: false })
    await t.press()
    t.s.session = next
    await act(() => t.qc.fetchQuery({ queryKey: ['other'], retry: false, queryFn: () => Promise.reject(new ApiError(401, 'unauthenticated', 'Sign in.')) }).catch(() => {}))
    await t.answer()
    await waitFor(() => expect(said.length ? t.done : t.rejected).toHaveBeenCalled())
    expect(t.said()).toEqual(said)
  })

  it('answers a change that was sent while nobody was signed in', async () => {
    function Visitor({ done }: { done: () => void }) {
      const client = useClient()
      const { me } = useAuth()
      const ask = useAppMutation({ mutationFn: () => client.request('/ask', { method: 'POST' }), success: 'Your question was sent.', onSuccess: done })
      return me ? <button onClick={() => ask.mutate()}>Ask</button> : null
    }
    const done = vi.fn()
    const v = setup(<Visitor done={done} />, { guard: false })
    await screen.findByRole('button', { name: 'Ask' })
    await v.become(visitor)
    const from = seen()
    await v.events.click(screen.getByRole('button', { name: 'Ask' }))
    await v.asked()
    await v.become(bob)
    await v.answer()
    expect(notices(from)).toEqual(['Your question was sent.'])
    expect(done).toHaveBeenCalled()
  })

  it('leaves "Change" free again', async () => {
    const t = setup(<WebhookList />, { guard: false })
    t.s.holdRead = '/webhooks/w1'
    await t.events.click(await screen.findByRole('button', { name: /Actions|More/ }))
    await t.events.click(await screen.findByRole('menuitem', { name: 'Change' }))
    await t.asked()
    const busy = () => document.querySelectorAll('.animate-spin').length
    expect(busy()).toBeGreaterThan(0)
    await t.arrive(visitor)
    await t.answer()
    expect(busy()).toBe(0)
  })
})

describe('with defaults for every change', () => {
  const changes = { retry: 1, retryDelay: 1 }

  it.each([
    ['somebody else', bob],
    ['nobody', visitor],
  ])('a late success is not sent again (%s)', async (_, next) => {
    const t = await own({ guard: false, changes })
    await t.press()
    await t.become(next)
    await t.answer()
    await wait(50)
    expect(t.s.sent).toHaveLength(1)
    expect(t.said()).toEqual([])
    expect(t.failed).not.toHaveBeenCalled()
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
  })

  it('a success is sent once when the same person signs in again', async () => {
    const t = await own({ changes })
    await t.press()
    await t.become(visitor)
    await t.answer()
    await wait(50)
    await t.become(again)
    await wait(50)
    expect(t.s.sent).toHaveLength(1)
    expect(t.said()).toEqual(['Saved the plan of Ada.'])
  })

  it('a late answer does not reach the error boundary', async () => {
    const t = await own({ guard: false, changes: { throwOnError: true } })
    await t.press()
    await t.become(bob)
    await t.answer()
    expect(screen.getByText('ready')).toBeInTheDocument()
  })

  it('a failure is still tried again', async () => {
    const t = await own({ changes })
    t.s.status = 500
    await t.press()
    t.s.status = 200
    await t.answer()
    await t.asked()
    await t.answer()
    expect(t.s.sent).toHaveLength(2)
    expect(t.said()).toEqual(['Saved the plan of Ada.'])
  })
})

describe('what a change loads again', () => {
  it('is loaded after a late success too', async () => {
    const t = await own({ guard: false }, { invalidate: [['plan']] })
    t.qc.setQueryData(['plan'], 'old')
    await t.press()
    await t.become(visitor)
    t.qc.setQueryData(['plan'], 'old')
    await t.answer()
    expect(t.qc.getQueryState(['plan'])?.isInvalidated).toBe(true)
  })

  it('may find somebody else, who is told nothing', async () => {
    const t = await own({ guard: false }, { invalidate: [['session']] })
    await t.press()
    t.s.session = bob
    await t.answer()
    expect(t.said()).toEqual([])
    expect(t.done).not.toHaveBeenCalled()
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
  })

  it('is up to a change that switches the session itself, which loads it in onSuccess', async () => {
    function ActAs() {
      const client = useClient()
      const qc = useQueryClient()
      const act = useAppMutation({
        mutationFn: () => client.request('/act', { method: 'POST' }),
        onSuccess: async () => {
          await qc.invalidateQueries({ queryKey: ['session'] })
          announce('You act as Bob now.', 'success')
        },
      })
      return <button onClick={() => act.mutate()}>Act as Bob</button>
    }
    const t = setup(<ActAs />)
    await t.events.click(await screen.findByRole('button', { name: 'Act as Bob' }))
    await t.asked()
    const from = seen()
    t.s.session = bob
    await t.answer()
    await waitFor(() => expect(notices(from)).toEqual(['You act as Bob now.']))
  })

  it('is not replaced by the older answer to a save of settings', async () => {
    const t = setup(<General invalidate={[['settings']]} />)
    await t.events.type(await screen.findByDisplayValue('title of ada'), '!')
    await t.events.click(screen.getByRole('button', { name: 'Save' }))
    await t.asked()
    // Somebody else saves after that.
    t.s.afterwards = () => Object.assign(t.s, { title: 'newer', version: 3 })
    await t.answer()
    expect(t.qc.getQueryData(['settings', 'general'])).toMatchObject({ data: { title: 'newer' }, etag: '"3"' })
  })

  it('is not stopped for somebody else by an event of Pulse that was given up', async () => {
    const t = setup(<PulseConnection />, { guard: false })
    await t.events.click(await screen.findByRole('button', { name: 'Give up this event' }))
    await t.events.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /Give up/ }))
    await t.asked()
    t.s.holdRead = '/pulse/status'
    await t.become(bob)
    await t.asked(2)
    const cancel = vi.spyOn(t.qc, 'cancelQueries')
    await t.answer()
    expect(cancel).not.toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['pulse'] }))
  })
})

describe('useSender', () => {
  function Sends({ to }: { to: { current?: () => () => boolean } }) {
    const sender = useSender()
    React.useEffect(() => {
      to.current = sender
    })
    return <p>ready</p>
  }

  it('says whether who sent is still there', async () => {
    const to: { current?: () => () => boolean } = {}
    const t = setup(<Sends to={to} />, { guard: false })
    await screen.findByText('ready')
    const still = to.current!()
    expect(still()).toBe(true)
    await t.become(session('ada', 'renewed'))
    expect(still()).toBe(true)
    await t.become(visitor)
    expect(still()).toBe(false)
    await t.become(bob)
    expect(still()).toBe(false)
  })

  it('is always true for what was sent while nobody was signed in', async () => {
    const to: { current?: () => () => boolean } = {}
    const t = setup(<Sends to={to} />, { guard: false })
    await screen.findByText('ready')
    await t.become(visitor)
    await wait()
    const still = to.current!()
    await t.become(bob)
    expect(still()).toBe(true)
  })

  it('is always true without AuthProvider', async () => {
    const to: { current?: () => () => boolean } = {}
    setup(<Sends to={to} />, { auth: false })
    await screen.findByText('ready')
    expect(to.current!()()).toBe(true)
  })
})
