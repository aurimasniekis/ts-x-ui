import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient, useAppMutation, useClient, useSender, type Client } from '../api/index.js'
import { useUploads } from '../inputs/index.js'
import { useRunJob } from '../jobs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { toast, Toaster } from '../notifications/index.js'
import { TokenDialog, TokenList } from '../tokens/index.js'
import { useCleanup } from '../storage/index.js'
import { SectionForm, SettingsTextField, useSettings } from '../settings/index.js'
import { useUserActions } from '../users/index.js'
import { useWebhookActions, WebhookList } from '../webhooks/index.js'
import { AuthGuard, AuthProvider, goxAuth, PasswordForm, useAuth, type Me } from './index.js'

const session = (id: string, token = `t-${id}`): Me => ({ authenticated: true, limited: false, user: { id, username: id, name: id }, roles: [], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: token, providers: [] })
const visitor: Me = { ...session('nobody'), authenticated: false, user: null }
const hook = { id: 'w1', name: 'Build hook', url: 'https://example.com/hook', enabled: true, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }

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
    waiting: [] as (() => void)[],
    client: undefined as unknown as Client,
  }
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json', ETag: '"2"' } })
  s.client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '').split('?')[0]!
      const method = init?.method ?? 'GET'
      if (path === '/auth/me') return json(200, s.session)
      if (path === '/features') return json(200, { name: 'App', version: '1', features: {} })
      if (method === 'GET') {
        if (path === s.holdRead) {
          await new Promise<void>((r) => s.waiting.push(r))
          return json(200, hook)
        }
        if (path === '/auth/tokens') return json(200, [{ id: 't1', name: 'deploy', hint: 'abcd', permissions: [], created_at: '2026-01-01T00:00:00Z', expires_at: null, last_used_at: null }])
        if (path === '/access') return json(200, { roles: [], permissions: [] })
        if (path === '/webhooks') return json(200, { items: [hook] })
        if (path === '/settings/general') return json(200, { title: `title of ${s.session.user?.id}` })
        if (path.startsWith('/users/')) return json(200, { id: 'u2', username: 'grace', roles: [] })
        if (path === '/export') {
          await new Promise<void>((r) => s.waiting.push(r))
          return json(200, {})
        }
        return json(200, {})
      }
      s.sent.push(`${method} ${path}`)
      const { status, code } = s
      await new Promise<void>((r) => s.waiting.push(r))
      if (status >= 400) return json(status, { code, status, detail: 'The server said no.' })
      return json(200, { id: 'w1', name: 'Build hook', username: 'grace', disabled: true, secret: 'whsec_new', status: 'succeeded', title: 'saved by ada', token: 'tok_new', hint: 'abcd', expires_at: null })
    },
  })
  return s
}

function setup(ui: React.ReactNode, o: { guard?: boolean; auth?: boolean } = {}) {
  const s = server()
  const qc: QueryClient = createQueryClient()
  const navigate = vi.fn()
  const tree = (children: React.ReactNode) => {
    const inner = o.auth === false ? children : (
      <AuthProvider adapter={goxAuth(s.client)}>{o.guard === false ? <SignedIn>{children}</SignedIn> : <AuthGuard>{children}</AuthGuard>}</AuthProvider>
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

/** A change of an application's own, with everything a late answer could do. */
function Own({ done, failed, rejected }: { done: () => void; failed: () => void; rejected: (e: unknown) => void }) {
  const client = useClient()
  const save = useAppMutation({
    mutationFn: () => client.request('/own', { method: 'POST' }),
    success: 'Saved the plan of Ada.',
    onSuccess: done,
    onError: failed,
  })
  return (
    <>
      <p>{save.isError ? 'failed' : save.isSuccess ? 'succeeded' : 'ready'}</p>
      <button onClick={() => void save.mutateAsync().then(done, rejected)}>Save</button>
      <button onClick={() => save.mutate(undefined, { onSuccess: done, onError: failed, onSettled: failed })}>Send</button>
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
    expect(t.rejected).toHaveBeenCalledWith(expect.objectContaining({ code: 'sender_gone' }))
    expect(screen.getByText('ready')).toBeInTheDocument()
  })

  it.each([200, 500])('runs nothing that was given to mutate() either (HTTP %i)', async (status) => {
    const done = vi.fn()
    const failed = vi.fn()
    const t = setup(<Own done={done} failed={failed} rejected={() => {}} />, { guard: false })
    await screen.findByText('ready')
    t.s.status = status
    await t.events.click(screen.getByRole('button', { name: 'Send' }))
    await t.asked()
    await t.become(bob)
    await t.answer()
    expect(done).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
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

function General() {
  const settings = useSettings<{ title: string }>('general')
  return (
    <SectionForm settings={settings} noun="The settings">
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
  expect(JSON.stringify(t.qc.getQueryData(['settings', 'general']))).not.toContain('saved by ada')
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

  it('is always true without AuthProvider', async () => {
    const to: { current?: () => () => boolean } = {}
    setup(<Sends to={to} />, { auth: false })
    await screen.findByText('ready')
    expect(to.current!()()).toBe(true)
  })
})
