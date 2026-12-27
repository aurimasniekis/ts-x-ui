import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient, useAppMutation, useClient } from '../api/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { AuthGuard, AuthProvider, goxAuth, useSession } from './index.js'

/** One browser: a server with sessions, and the cookie that all its tabs share. */
function browser() {
  let count = 0
  const sessions = new Map<string, string>() // cookie to user
  const waiting: { path: string; go: () => void }[] = []
  const b = {
    cookie: '',
    /** Requests to these paths carry the cookie of now, and reach the server when they are let through. */
    slow: new Set<string>(),
    /** The changes the server made: path, and for whom. */
    made: [] as string[],
    /** Every request that reached it. */
    seen: [] as string[],
    /** A change below this path is made, and refused all the same. */
    halfway: '',
    /** The keys of the changes it made. A repeated one is answered and not made again. */
    keys: new Set<string>(),
    /** Holds the answer to a new password back, and with it the new cookie. */
    slowAnswer: false,
    signIn(user: string) {
      sessions.delete(b.cookie)
      b.cookie = `s${++count}`
      sessions.set(b.cookie, user)
    },
    end: () => sessions.clear(),
    async arrive(path: string) {
      await waitFor(() => expect(waiting.some((w) => w.path === path)).toBe(true))
      const i = waiting.findIndex((w) => w.path === path)
      await act(async () => {
        waiting.splice(i, 1)[0]!.go()
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    },
    async send(method: string, path: string, token?: string, key?: string): Promise<[number, unknown]> {
      const cookie = b.cookie
      if (b.slow.has(path)) await new Promise<void>((go) => waiting.push({ path, go }))
      b.seen.push(`${method} ${path}`)
      const user = sessions.get(cookie)
      const me = () => ({ authenticated: !!user, limited: false, user: user ? { id: user, username: user, name: user } : null, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: user ? `t-${b.cookie}` : '', providers: [] })
      if (path === '/auth/me') return [200, { ...me(), csrf_token: user ? `t-${cookie}` : '' }]
      if (path === '/features') return [200, { name: 'App', version: '1', features: {} }]
      if (user && method !== 'GET' && token !== `t-${cookie}`) return [403, { code: 'csrf_failed' }]
      if (path === '/auth/login') {
        b.signIn('ada')
        return [200, { ...me(), authenticated: true, user: { id: 'ada', username: 'ada', name: 'ada' }, csrf_token: `t-${b.cookie}` }]
      }
      if (key && b.keys.has(key)) return [200, {}]
      if (b.halfway === path) {
        b.halfway = ''
        b.made.push(`${path} for ada`)
        if (key) b.keys.add(key)
        return [401, { code: 'unauthenticated' }]
      }
      if (!user) return [401, { code: 'unauthenticated' }]
      if (path === '/auth/password') {
        const before = b.cookie
        b.signIn(user)
        if (b.slowAnswer) {
          const next = b.cookie
          b.cookie = before
          await new Promise<void>((go) => waiting.push({ path: 'answer', go }))
          b.cookie = next
        }
        return [200, me()]
      }
      if (method !== 'GET') b.made.push(`${path} for ${user}`)
      return [200, { of: user }]
    },
  }
  b.signIn('ada')
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {}
      status = 0
      responseText = ''
      private to = ['', '']
      private token = ''
      private key?: string
      onload?: () => void
      open(method: string, url: string) {
        this.to = [method, url.replace('/api/v1', '')]
      }
      setRequestHeader(name: string, value: string) {
        if (name === 'X-CSRF-Token') this.token = value
        if (name === 'Idempotency-Key') this.key = value
      }
      onabort?: () => void
      abort() {
        this.onabort?.()
      }
      getAllResponseHeaders = () => ''
      send() {
        void b.send(this.to[0]!, this.to[1]!, this.token, this.key).then(([status, body]) => {
          this.status = status
          this.responseText = JSON.stringify(body)
          this.onload?.()
        })
      }
    },
  )
  return b
}
type Browser = ReturnType<typeof browser>

/** What the mutations of the page say about being sent twice. */
const key = { headers: { 'Idempotency-Key': 'k1' } }

function Page({ keyed = false }: { keyed?: boolean }) {
  const client = useClient()
  const name = useSession()?.user?.name
  const notes = useQuery({ queryKey: ['notes'], queryFn: () => client.request<{ of: string }>('/notes'), enabled: false })
  const save = useAppMutation({ mutationFn: () => client.request('/save', { method: 'POST', ...(keyed && { idempotencyKey: 'k1' }) }), silentErrors: true })
  const upload = useAppMutation({ mutationFn: () => client.upload('/files', new Blob(['x']), keyed ? key : {}), silentErrors: true })
  return (
    <>
      <p>user {name}</p>
      <button onClick={() => void notes.refetch()}>Read</button>
      <button onClick={() => save.mutate()}>Save</button>
      <button onClick={() => upload.mutate()}>Upload</button>
      <p>notes {notes.data?.of ?? notes.status}</p>
      <p>save {save.error?.message ?? save.status}</p>
      <p>upload {upload.error?.message ?? upload.status}</p>
    </>
  )
}

/** A tab of that browser. */
async function tab(b: Browser, o: { keyed?: boolean } = {}) {
  const client = createClient({
    fetch: async (input, init) => {
      const headers = new Headers(init?.headers)
      const [status, body] = await b.send(init?.method ?? 'GET', String(input).replace('/api/v1', ''), headers.get('X-CSRF-Token') ?? undefined, headers.get('Idempotency-Key') ?? undefined)
      return new Response(JSON.stringify(body), { status })
    },
  })
  const qc = createQueryClient()
  const auth = goxAuth(client)
  const navigate = vi.fn()
  const view = render(
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
          <AuthProvider adapter={auth}>
            <AuthGuard>
              <Page {...o} />
            </AuthGuard>
          </AuthProvider>
        </NavigationProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const page = within(view.container)
  await page.findByText('user ada')
  const events = userEvent.setup()
  return {
    client,
    qc,
    page,
    navigate,
    click: (name: string) => events.click(page.getByRole('button', { name, hidden: true })),
    changePassword: () => act(() => auth.changePassword({ new_password: 'x' })),
  }
}
const dialog = () => screen.queryByRole('dialog', { name: 'Your session has ended' })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe.each(['this tab', 'another tab'])('a request sent before %s renewed the session, and refused after it', (where) => {
  const setup = async (o?: { keyed?: boolean }) => {
    const b = browser()
    const t = await tab(b, o)
    // The other one is only a client: its page would show the same.
    const renew = where === 'this tab' ? t.changePassword : async () => b.signIn('ada')
    return { b, t, renew }
  }

  it('reads once more', async () => {
    const { b, t, renew } = await setup()
    b.slow.add('/notes')
    await t.click('Read')
    await renew()
    b.slow.clear()
    await b.arrive('/notes')
    expect(await t.page.findByText('notes ada')).toBeInTheDocument()
    expect(b.seen.filter((x) => x === 'GET /notes')).toHaveLength(2)
    expect(dialog()).not.toBeInTheDocument()
  })

  it.each([
    ['Save', '/save'],
    ['Upload', '/files'],
  ])('makes a change with an idempotency key once (%s)', async (button, path) => {
    const { b, t, renew } = await setup({ keyed: true })
    b.slow.add(path)
    await t.click(button)
    await renew()
    b.slow.clear()
    await b.arrive(path)
    expect(await t.page.findByText(`${button.toLowerCase()} success`)).toBeInTheDocument()
    expect(b.made).toEqual([`${path} for ada`])
    expect(dialog()).not.toBeInTheDocument()
  })

  it.each([
    ['Save', '/save'],
    ['Upload', '/files'],
  ])('does not send a change again that may have been made (%s)', async (button, path) => {
    const { b, t, renew } = await setup()
    b.slow.add(path)
    b.halfway = path // as when a password is stored and the session can't be renewed
    await t.click(button)
    await renew()
    b.slow.clear()
    await b.arrive(path)
    expect(await t.page.findByText(/Your session was renewed while this was on its way/)).toBeInTheDocument()
    expect(b.made).toEqual([`${path} for ada`])
    expect(dialog()).not.toBeInTheDocument()
  })

  it('stays signed in when it was the question who is signed in', async () => {
    const { b, t, renew } = await setup()
    b.slow.add('/auth/me')
    void t.qc.refetchQueries({ queryKey: ['session'] })
    await waitFor(() => expect(t.qc.isFetching({ queryKey: ['session'] })).toBe(1))
    // PasswordForm takes the answer over and drops the question; an application may not.
    await renew()
    b.slow.clear()
    await b.arrive('/auth/me')
    await waitFor(() => expect(t.qc.isFetching({ queryKey: ['session'] })).toBe(0))
    expect(t.qc.getQueryData(['session'])).toMatchObject({ authenticated: true, csrf_token: `t-${b.cookie}` })
    expect(dialog()).not.toBeInTheDocument()
    expect(t.navigate).not.toHaveBeenCalled()
  })

  it('is not made for another user who is signed in by then', async () => {
    const { b, t } = await setup({ keyed: true })
    b.slow.add('/save')
    await t.click('Save')
    if (where === 'this tab') await act(() => t.client.request('/auth/password', { method: 'POST' }))
    b.signIn('bob')
    b.slow.clear()
    await b.arrive('/save')
    expect(await t.page.findByText('user bob')).toBeInTheDocument()
    expect(b.made).toEqual([])
    expect(dialog()).not.toBeInTheDocument()
  })
})

it('survives two renewals in a row, the second while it is sent again', async () => {
  const b = browser()
  const t = await tab(b, { keyed: true })
  b.slow.add('/save')
  await t.click('Save')
  await t.changePassword()
  await b.arrive('/save') // refused, and sent again
  await t.changePassword()
  b.slow.clear()
  await b.arrive('/save')
  expect(await t.page.findByText('save success')).toBeInTheDocument()
  expect(b.made).toEqual(['/save for ada'])
  expect(dialog()).not.toBeInTheDocument()
})

it('waits for a renewal that is still running', async () => {
  const b = browser()
  const t = await tab(b)
  b.slow.add('/notes')
  b.slowAnswer = true
  await t.click('Read')
  const renewed = t.client.request('/auth/password', { method: 'POST' })
  b.slow.clear()
  await waitFor(() => expect(b.seen).toContain('POST /auth/password'))
  await b.arrive('/notes') // refused, before this tab knows of the new session
  expect(b.seen.filter((x) => x === 'GET /notes')).toHaveLength(1)
  expect(dialog()).not.toBeInTheDocument()
  await b.arrive('answer')
  await renewed
  expect(await t.page.findByText('notes ada')).toBeInTheDocument()
  expect(dialog()).not.toBeInTheDocument()
})

describe('a session that really ended', () => {
  it.each(['Read', 'Save', 'Upload'])('asks to sign in again, once (%s)', async (button) => {
    const b = browser()
    const t = await tab(b, { keyed: true })
    b.end()
    b.seen = []
    await t.click(button)
    await waitFor(() => expect(dialog()).toBeInTheDocument())
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    expect(b.seen).toHaveLength(2) // the request, and who is signed in
    expect(b.made).toEqual([])
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('also when it ended after a renewal', async () => {
    const b = browser()
    const t = await tab(b, { keyed: true })
    b.slow.add('/save')
    await t.click('Save')
    await t.changePassword()
    b.end()
    b.slow.clear()
    await b.arrive('/save')
    await waitFor(() => expect(dialog()).toBeInTheDocument())
    expect(b.made).toEqual([])
  })

  it('also when the question who is signed in finds it', async () => {
    const b = browser()
    const t = await tab(b)
    b.end()
    b.seen = []
    await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    await waitFor(() => expect(dialog()).toBeInTheDocument())
    expect(b.seen).toEqual(['GET /auth/me', 'GET /auth/me'])
  })
})

it('makes a change with an idempotency key once, also when it was made before it was refused', async () => {
  const b = browser()
  const t = await tab(b, { keyed: true })
  b.slow.add('/save')
  b.halfway = '/save'
  await t.click('Save')
  await t.changePassword()
  b.slow.clear()
  await b.arrive('/save')
  expect(await t.page.findByText('save success')).toBeInTheDocument()
  expect(b.seen.filter((x) => x === 'POST /save')).toHaveLength(2)
  expect(b.made).toEqual(['/save for ada'])
})

it('says that nobody was signed out when a sign-out is refused after a renewal', async () => {
  const b = browser()
  const t = await tab(b)
  b.slow.add('/auth/logout')
  const leave = t.client.request('/auth/logout', { method: 'POST' })
  const refused = expect(leave).rejects.toMatchObject({ code: 'session_renewed', status: 409 })
  b.signIn('ada')
  b.slow.clear()
  await b.arrive('/auth/logout')
  await refused
})

it('asks once for several requests that are refused together', async () => {
  const b = browser()
  const t = await tab(b)
  b.signIn('ada')
  const old = b.cookie
  b.signIn('ada')
  const fresh = b.cookie
  b.cookie = old
  b.slow.add('/a').add('/b').add('/auth/me')
  const all = Promise.all(['/a', '/b'].map((p) => t.client.request(p)))
  await new Promise((resolve) => setTimeout(resolve))
  b.cookie = fresh
  b.slow.delete('/a')
  b.slow.delete('/b')
  b.seen = []
  await b.arrive('/a')
  await b.arrive('/b')
  await b.arrive('/auth/me')
  expect(await all).toEqual([{ of: 'ada' }, { of: 'ada' }])
  expect(b.seen.filter((x) => x === 'GET /auth/me')).toHaveLength(1)
})

it('does not send a cancelled request again', async () => {
  const b = browser()
  const t = await tab(b, { keyed: true })
  const stop = new AbortController()
  b.slow.add('/files')
  const upload = t.client.upload('/files', new Blob(['x']), { signal: stop.signal })
  upload.catch(() => {})
  await t.changePassword()
  b.slow.clear()
  stop.abort()
  await b.arrive('/files')
  await expect(upload).rejects.toMatchObject({ name: 'AbortError' })
  expect(b.made).toEqual([])
})
