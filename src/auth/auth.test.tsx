import * as React from 'react'
import { QueryClientProvider, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient, useAppMutation, useClient } from '../api/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { FeatureGate, PermissionGate } from '../permissions/index.js'
import { AuthGuard, AuthProvider, goxAuth, LoginPage, safeNext, signInHref, useAuth, type AuthAdapter, type Me } from './index.js'

const visitor: Me = { authenticated: false, limited: false, user: null, roles: [], permissions: [], two_factor_enabled: false, has_password: false, csrf_token: 'c0', providers: [{ id: 'corp', label: 'Corp' }] }
const ada: Me = { ...visitor, authenticated: true, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: [{ object: 'users', action: 'manage' }], has_password: true, csrf_token: 'c1' }

interface Call {
  method: string
  path: string
  body: unknown
  csrf: string | null
}
type Answer = [status: number, body?: unknown]

/** A server of functions by "METHOD /path"; it records the calls. */
function setup(ui: React.ReactNode, routes: Record<string, (body: never) => Answer>, o: { adapter?: (own: AuthAdapter) => AuthAdapter } = {}) {
  const calls: Call[] = []
  const all: typeof routes = { 'GET /auth/me': () => [200, visitor], 'GET /features': () => [200, { name: 'Starter', version: '1', features: { jobs: true, mcp: false } }], 'GET /setup': () => [200, { required: false }], ...routes }
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const method = init?.method ?? 'GET'
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined
      calls.push({ method, path, body, csrf: new Headers(init?.headers).get('X-CSRF-Token') })
      const [status, answer] = all[`${method} ${path}`]?.(body as never) ?? [404, { code: 'not_found', title: `No ${method} ${path}` }]
      return new Response(answer === undefined ? null : JSON.stringify(answer), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' } })
    },
  })
  const navigate = vi.fn()
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ApiProvider client={client}>
        <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
          <AuthProvider adapter={o.adapter?.(goxAuth(client))}>{ui}</AuthProvider>
        </NavigationProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { calls, navigate, user: userEvent.setup(), sent: (key: string) => calls.filter((c) => `${c.method} ${c.path}` === key) }
}
const problem = (status: number, code: string, detail: string): Answer => [status, { type: 'about:blank', title: code, status, code, detail }]

describe('signing in', () => {
  it.each(['__proto__', 'constructor'])('shows the sign-in page with the general text for ?sso_error=%s', async (code) => {
    window.history.replaceState(null, '', `/sign-in?sso_error=${code}`)
    try {
      setup(<LoginPage />, {})
      expect(await screen.findByText('Single sign-on failed. Try again.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    } finally {
      window.history.replaceState(null, '', '/')
    }
  })

  it('asks for the second factor, takes a recovery code and continues', async () => {
    const { user, navigate, sent } = setup(<LoginPage next="/reports?x=1" />, {
      'POST /auth/login': (b: { password: string }) => (b.password === 'right' ? [200, { ...ada, limited: true, permissions: [], csrf_token: 'c-half' }] : problem(401, 'invalid_credentials', 'Username or password is wrong')),
      'POST /auth/login/2fa': (b: { code?: string }) => (b.code ? problem(401, 'invalid_code', 'That code is wrong') : [200, ada]),
    })
    expect(await screen.findByRole('link', { name: 'Continue with Corp' })).toHaveAttribute('href', `/api/v1/auth/sso/corp/start?next=${encodeURIComponent('/reports?x=1')}`)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getAllByText('This is required')).toHaveLength(2)
    expect(sent('POST /auth/login')).toHaveLength(0)

    await user.type(screen.getByLabelText('Username'), 'ada')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Username or password is wrong')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Password'))
    await user.type(screen.getByLabelText('Password'), 'right{Enter}')

    await user.type(await screen.findByLabelText('Authentication code'), '123 456{Enter}')
    expect(await screen.findByText('That code is wrong')).toBeInTheDocument()
    expect(sent('POST /auth/login/2fa')[0]).toMatchObject({ body: { code: '123456' }, csrf: 'c-half' })
    expect(navigate).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Use a recovery code' }))
    expect(screen.queryByText('That code is wrong')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Recovery code'), 'abcd-efgh{Enter}')
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/reports?x=1', expect.anything()))
    expect(sent('POST /auth/login/2fa')[1]?.body).toEqual({ recovery_code: 'abcd-efgh' })
  })

  it('gives extra fields to the adapter', async () => {
    const signIn = vi.fn(async () => ada)
    const { user } = setup(<LoginPage fields={<input name="tenant" aria-label="Tenant" />} extraProviders={[{ id: 'x', label: 'a passkey', onSelect: () => {} }]} />, {}, { adapter: (own) => ({ ...own, signIn }) })
    await user.type(await screen.findByLabelText('Username'), 'ada')
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.type(screen.getByLabelText('Tenant'), 'acme')
    expect(screen.getByRole('button', { name: 'Continue with a passkey' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(signIn).toHaveBeenCalledWith({ username: 'ada', password: 'pw', tenant: 'acme' }))
  })
})

describe('AuthGuard', () => {
  it('sends visitors to the sign-in page and back', async () => {
    window.history.replaceState(null, '', '/things?a=1')
    const { navigate } = setup(<AuthGuard>secret</AuthGuard>, {})
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/sign-in?next=%2Fthings%3Fa%3D1', { replace: true }))
    expect(screen.queryByText('secret')).not.toBeInTheDocument()
    window.history.replaceState(null, '', '/')
  })

  it('holds a half-finished session back', async () => {
    const { navigate } = setup(<AuthGuard>secret</AuthGuard>, { 'GET /auth/me': () => [200, { ...ada, limited: true }] })
    await waitFor(() => expect(navigate).toHaveBeenCalled())
    expect(screen.queryByText('secret')).not.toBeInTheDocument()
  })

  it('checks permissions and server features', async () => {
    setup(
      <AuthGuard>
        <PermissionGate permission="users:manage">may manage</PermissionGate>
        <PermissionGate permission="jobs:run">may run</PermissionGate>
        <FeatureGate name="jobs">has jobs</FeatureGate>
        <FeatureGate name="mcp">has mcp</FeatureGate>
        <AuthGuard permission="jobs:run" forbidden="not yours">
          hidden
        </AuthGuard>
      </AuthGuard>,
      { 'GET /auth/me': () => [200, ada] },
    )
    expect(await screen.findByText(/may manage/)).toHaveTextContent('has jobs')
    expect(document.body).toHaveTextContent('not yours')
    for (const t of ['may run', 'has mcp', 'hidden']) expect(document.body).not.toHaveTextContent(t)
  })
})

describe('features that failed and load again', () => {
  const has = { name: 'Starter', version: '1', features: {} }
  /** A page with typed text, shown although the features query failed, which is then asked again. */
  async function askedAgain() {
    let answer!: () => void
    const info = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(400, 'broken', 'No features'))
      .mockImplementation(() => new Promise((resolve) => (answer = () => resolve(has))))
    let qc!: QueryClient
    function Draft() {
      qc = useQueryClient()
      return <input aria-label="Draft" />
    }
    const s = setup(
      <AuthGuard>
        <Draft />
      </AuthGuard>,
      { 'GET /auth/me': () => [200, ada] },
      { adapter: (own) => ({ ...own, info }) },
    )
    await s.user.type(await screen.findByLabelText('Draft'), 'half written')
    act(() => void qc.invalidateQueries({ queryKey: ['features'] }))
    await waitFor(() => expect(info).toHaveBeenCalledTimes(2))
    return { qc, info, answer: () => act(async () => answer()) }
  }

  it('leaves the page and what was typed', async () => {
    const { answer } = await askedAgain()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
    await answer()
    expect(screen.getByLabelText('Draft')).toHaveValue('half written')
  })

  it('takes the page away when another user signs in', async () => {
    const { qc, info, answer } = await askedAgain()
    act(() => void qc.setQueryData(['session'], { ...ada, user: { id: 'u2', username: 'bob', name: 'Bob' } }))
    await waitFor(() => expect(screen.queryByLabelText('Draft')).not.toBeInTheDocument())
    await waitFor(() => expect(info).toHaveBeenCalledTimes(3))
    await answer()
    expect(await screen.findByLabelText('Draft')).toHaveValue('')
  })
})

describe('a recent sign-in', () => {
  function Danger() {
    const client = useClient()
    const m = useAppMutation({ mutationFn: (name: string) => client.request<{ ok: boolean }>('/danger', { method: 'POST', body: { name } }), silentErrors: true })
    const { status } = useAuth()
    return (
      <>
        <button disabled={status !== 'signed-in'} onClick={() => m.mutate('x')}>
          Do it
        </button>
        <p>{m.isSuccess ? 'done' : m.isError ? 'refused' : m.isPending ? 'waiting' : 'idle'}</p>
      </>
    )
  }
  const routes = () => {
    let fresh = false
    return {
      'GET /auth/me': (): Answer => [200, ada],
      'POST /danger': (): Answer => (fresh ? [200, { ok: true }] : problem(403, 'reauth_required', 'Sign in again')),
      'POST /auth/reauth': (b: { password: string }): Answer => {
        if (b.password !== 'right') return problem(401, 'invalid_credentials', 'The password is wrong')
        fresh = true
        return [200, { ...ada, csrf_token: 'c2' }]
      },
    }
  }

  it('asks for the password and repeats the change with the new token', async () => {
    const { user, sent } = setup(<Danger />, routes())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Do it' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Do it' }))
    const dialog = await screen.findByRole('dialog', { name: 'Confirm it is you' })
    await user.type(within(dialog).getByLabelText('Password'), 'wrong')
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }))
    expect(await within(dialog).findByText('The password is wrong')).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByLabelText('Password')).toHaveFocus())
    await user.clear(within(dialog).getByLabelText('Password'))
    await user.type(within(dialog).getByLabelText('Password'), 'right{Enter}')
    expect(await screen.findByText('done')).toBeInTheDocument()
    expect(sent('POST /danger')).toMatchObject([
      { body: { name: 'x' }, csrf: 'c1' },
      { body: { name: 'x' }, csrf: 'c2' },
    ])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('fails the change when it is cancelled', async () => {
    const { user, sent } = setup(<Danger />, routes())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Do it' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Do it' }))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(await screen.findByText('refused')).toBeInTheDocument()
    expect(sent('POST /danger')).toHaveLength(1)
  })

  it('asks to sign in again when the session ended, in place', async () => {
    let over = false
    const { user, navigate } = setup(<AuthGuard><Danger /></AuthGuard>, {
      ...routes(),
      'GET /auth/me': () => [200, over ? visitor : ada],
      'POST /danger': () => {
        over = true
        return problem(401, 'unauthenticated', 'Sign in')
      },
      'POST /auth/login': () => {
        over = false
        return [200, ada]
      },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Do it' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Do it' }))
    const dialog = await screen.findByRole('dialog', { name: 'Your session has ended' })
    await user.type(within(dialog).getByLabelText('Username'), 'ada')
    await user.type(within(dialog).getByLabelText('Password'), 'pw{Enter}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(navigate).not.toHaveBeenCalled()
  })
})

it('continues only to local addresses', () => {
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/%0a//x\n', '/sign-in?next=/a', '/api/v1/users', '/setup', 'javascript:alert(1)', '', undefined]) expect(safeNext(bad)).toBe('/')
  expect(safeNext('/a/b?c=1#d')).toBe('/a/b?c=1#d')
  expect(signInHref('/a?b=1')).toBe('/sign-in?next=%2Fa%3Fb%3D1')
  expect(signInHref('/')).toBe('/sign-in')
})
