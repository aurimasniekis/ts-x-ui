import * as React from 'react'
import { keepPreviousData, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient, useClient, type Versioned } from '../api/index.js'
import { AuthProvider } from '../auth/index.js'
import { Toaster } from '../notifications/index.js'
import { CredentialDialog, CredentialForm, CredentialList, restCredentials, type Credential, type CredentialProvider, type CredentialSource } from '../credentials/index.js'
import { AccessProvider, type Access } from '../permissions/index.js'
import { CleanupDialog, type StorageCategory } from '../storage/index.js'
import { UserDialog, UserForm, UsersPage, type User } from '../users/index.js'
import { WebhookDialog, WebhooksPage, type Webhook } from '../webhooks/index.js'
import { SectionForm, SettingsTextField, settingsQuery, useSettings } from './index.js'

/** What is open belongs to the record it was opened for: its values, its id and its version. */

type Answer = [status: number, body?: unknown, etag?: string]
type Route = (body: Record<string, unknown>) => Answer | Promise<Answer>

const everything: Access = { grants: [{ object: '*', action: '*' }], features: { users: true, webhooks: true } }
const me = { authenticated: true, limited: false, user: { id: 'me', username: 'root', name: 'Root' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }
const access = { roles: [{ id: 'admin', label: 'Administrator', description: 'Everything', permissions: ['*:*'] }], permissions: [] }

/** An answer that waits until it is let go. */
function held(answer: Answer) {
  let release = () => {}
  const wait = new Promise<Answer>((resolve) => {
    release = () => resolve(answer)
  })
  const letGo = () =>
    act(async () => {
      release()
      // What the answer leads to, a message too, is on the screen after this.
      await new Promise((done) => setTimeout(done, 50))
    })
  return { route: () => wait, release: letGo }
}

function setup(ui: React.ReactNode, routes: Record<string, Route>) {
  const calls: { method: string; path: string; body: Record<string, unknown> | undefined; ifMatch: string | null }[] = []
  const all: typeof routes = { 'GET /access': () => [200, access], 'GET /auth/me': () => [200, me], 'GET /features': () => [200, { name: 'S', version: '1', features: {} }], ...routes }
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const method = init?.method ?? 'GET'
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
      calls.push({ method, path, body, ifMatch: new Headers(init?.headers).get('If-Match') })
      const route = all[`${method} ${path}`] ?? all[`${method} ${path.split('?')[0]}`]
      const [status, answer, etag] = (await route?.(body ?? {})) ?? [404, { code: 'not_found', title: `No ${method} ${path}` }]
      return new Response(answer === undefined ? null : JSON.stringify(answer), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json', ...(etag && { ETag: etag }) } })
    },
  })
  const qc = createQueryClient()
  const wrap = (node: React.ReactNode) => (
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <AccessProvider value={everything}>
          {node}
          <Toaster />
        </AccessProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
  const view = render(wrap(ui))
  return {
    qc,
    client,
    user: userEvent.setup(),
    show: (node: React.ReactNode) => view.rerender(wrap(node)),
    writes: () => calls.filter((c) => c.method !== 'GET').map((c) => ({ to: `${c.method} ${c.path}`, ifMatch: c.ifMatch, body: c.body })),
  }
}

type Setup = ReturnType<typeof setup>

async function change(t: Setup, name: string) {
  await t.user.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
  await t.user.click(await screen.findByRole('menuitem', { name: 'Change' }))
}

async function retype(t: Setup, label: string, value: string) {
  const input = within(screen.getByRole('dialog')).getByLabelText(new RegExp(`^${label}`), { selector: 'input' })
  await t.user.clear(input)
  await t.user.type(input, value)
  return input
}

// ---- Lists ---------------------------------------------------------------------

const account = (id: string, name: string): User => ({ id, username: name.toLowerCase(), display_name: name, roles: ['admin'], disabled: false, has_password: true, two_factor_enabled: false, created_at: '2026-01-01T00:00:00Z' })
const webhook = (id: string, name: string): Webhook => ({ id, name, url: `https://example.com/${id}`, enabled: true, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' })
const credential = (id: string, name: string): Credential => ({ id, name, provider: 'api', host: `${id}.example.com` })
const provider: CredentialProvider = { id: 'api', label: 'API', fields: [{ name: 'host', label: 'Host', type: 'text' }] }

function Credentials({ client }: { client: ReturnType<typeof createClient> }) {
  return <CredentialList source={React.useMemo(() => restCredentials(client, '/credentials'), [client])} providers={[provider]} />
}

const lists = [
  {
    noun: 'user',
    one: account('a', 'Alice'),
    two: account('b', 'Bruno'),
    path: '/users',
    add: 'New user',
    field: 'Name',
    create: 'Create user',
    title: (r: { username?: string }) => `Change ${r.username}`,
    page: (
      <AuthProvider features={{}}>
        <UsersPage />
      </AuthProvider>
    ),
  },
  { noun: 'webhook', one: webhook('a', 'Alpha'), two: webhook('b', 'Bravo'), path: '/webhooks', add: 'New webhook', field: 'Name', create: 'Create webhook', title: (r: { name?: string }) => `Change ${r.name}`, page: <WebhooksPage /> },
  { noun: 'credential', one: credential('a', 'Alpha'), two: credential('b', 'Bravo'), path: '/credentials', add: 'New credential', field: 'Name', create: 'Add credential', title: (r: { name?: string }) => `Change ${r.name}`, page: undefined },
]

describe.each(lists)('the $noun list', ({ noun, one, two, path, add, field, create, title, page }) => {
  const nameOf = (r: object) => (r as { display_name?: string; name?: string }).display_name ?? (r as { name: string }).name
  const open = (first: Route) => {
    const routes: Record<string, Route> = {
      [`GET ${path}`]: () => [200, { items: [one, two] }],
      [`GET ${path}/a`]: first,
      [`GET ${path}/b`]: () => [200, two, '"b1"'],
      [`PUT ${path}/b`]: (body) => [200, { ...two, ...body }, '"b2"'],
      [`POST ${path}`]: (body) => [201, { ...two, ...body, id: 'c' }],
      'GET /webhook-deliveries': () => [200, { items: [] }],
      'GET /settings/webhooks': () => [200, { allow_http: false, allowed_networks: [] }, '"1"'],
    }
    if (noun !== 'credential') return setup(page, routes)
    const t = setup(null, routes)
    t.show(<Credentials client={t.client} />)
    return t
  }
  const addButton = async () => (await screen.findAllByRole('button', { name: add }))[0]!

  it('keeps a new form when an earlier load is answered late', async () => {
    const slow = held([200, one, '"a1"'])
    const t = open(slow.route)
    await change(t, nameOf(one))
    expect(await screen.findByText('Loading')).toBeInTheDocument()
    await t.user.click(await addButton())
    expect(screen.queryByText('Loading')).not.toBeInTheDocument()
    if (noun === 'user') {
      await retype(t, 'Username', 'carol')
      await t.user.click(screen.getByRole('radio', { name: /Administrator/ }))
    }
    if (noun === 'webhook') await retype(t, 'Address', 'https://example.com/c')
    const typed = await retype(t, field, 'Carol')
    await slow.release()
    expect(screen.getByRole('dialog', { name: add })).toBeInTheDocument()
    expect(typed).toHaveValue('Carol')
    await t.user.click(screen.getByRole('button', { name: create }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: `POST ${path}`, ifMatch: null }]))
  })

  it('opens what was asked for last, and saves that', async () => {
    const slow = held([200, one, '"a1"'])
    const t = open(slow.route)
    await change(t, nameOf(one))
    await change(t, nameOf(two))
    await screen.findByRole('dialog', { name: title(two as never) })
    const typed = await retype(t, field, 'Changed')
    await slow.release()
    expect(screen.getByRole('dialog', { name: title(two as never) })).toBeInTheDocument()
    expect(typed).toHaveValue('Changed')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: `PUT ${path}/b`, ifMatch: '"b1"' }]))
  })

  it('says nothing about a load that is no longer wanted', async () => {
    const slow = held([500, { code: 'broken', title: `It broke ${noun} unwanted`, status: 500 }])
    const t = open(slow.route)
    await change(t, nameOf(one))
    await t.user.click(await addButton())
    await slow.release()
    await t.user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText(new RegExp(`It broke ${noun} unwanted`))).not.toBeInTheDocument()
    expect(screen.queryByText('Loading')).not.toBeInTheDocument()
  })

  it('drops a load for another row action', async () => {
    const slow = held([200, one, '"a1"'])
    const t = open(slow.route)
    await change(t, nameOf(one))
    await t.user.click(await screen.findByRole('button', { name: `Actions for ${nameOf(two)}` }))
    await t.user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
    await slow.release()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('drops a load when the page is left, with its error', async () => {
    const slow = held([500, { code: 'broken', title: `It broke ${noun} left`, status: 500 }])
    const t = open(slow.route)
    await change(t, nameOf(one))
    t.show(null)
    await slow.release()
    expect(screen.queryByText(new RegExp(`It broke ${noun} left`))).not.toBeInTheDocument()
  })

  it('says why a load that is still wanted failed', async () => {
    const t = open(() => [500, { code: 'broken', title: `It broke ${noun} wanted`, status: 500 }])
    await change(t, nameOf(one))
    expect((await screen.findAllByText(new RegExp(`It broke ${noun} wanted`))).length).toBeGreaterThan(0)
  })
})

describe('the webhook list with a drawer', () => {
  it('drops a load when a webhook is opened', async () => {
    const slow = held([200, webhook('a', 'Alpha'), '"a1"'])
    const t = setup(<WebhooksPage />, {
      'GET /webhooks': () => [200, { items: [webhook('a', 'Alpha'), webhook('b', 'Bravo')] }],
      'GET /webhooks/a': slow.route,
      'GET /webhook-deliveries': () => [200, { items: [] }],
    })
    await change(t, 'Alpha')
    await t.user.click(screen.getByRole('button', { name: 'Bravo' }))
    await screen.findByRole('dialog', { name: 'Bravo' })
    await slow.release()
    expect(screen.queryByRole('dialog', { name: 'Change Alpha' })).not.toBeInTheDocument()
  })
})

describe('the list of another source', () => {
  const other = (id: string, name: string) => credential(id, name)
  const open = (extra: Record<string, Route> = {}) => {
    const t = setup(null, {
      'GET /credentials': () => [200, { items: [credential('a', 'Alpha')] }],
      'GET /others': () => [200, { items: [other('a', 'Omega')] }],
      ...extra,
    })
    const list = (path: string) => <CredentialList source={restCredentials(t.client, path)} providers={[provider]} />
    t.show(list('/credentials'))
    return { ...t, toOther: () => t.show(list('/others')) }
  }

  it('drops the form for a new credential', async () => {
    const t = open()
    await t.user.click((await screen.findAllByRole('button', { name: 'New credential' }))[0]!)
    await retype(t, 'Name', 'Carol')
    t.toOther()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await screen.findByText('Omega')
    expect(t.writes()).toEqual([])
  })

  it('drops a load that still runs', async () => {
    const slow = held([200, credential('a', 'Alpha'), '"a1"'])
    const t = open({ 'GET /credentials/a': slow.route })
    await change(t, 'Alpha')
    t.toOther()
    await slow.release()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('drops the question to delete', async () => {
    const t = open()
    await t.user.click(await screen.findByRole('button', { name: 'Actions for Alpha' }))
    await t.user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
    t.toOther()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await screen.findByText('Omega')
    expect(t.writes()).toEqual([])
  })

  it('shows two new secrets one after the other', async () => {
    const first = held([200, { secret: 's3cret_first' }])
    const second = held([200, { secret: 's3cret_second' }])
    const t = open({ 'POST /credentials/a/rotate': first.route, 'POST /others/a/rotate': second.route })
    const replace = async (name: string) => {
      await t.user.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
      await t.user.click(await screen.findByRole('menuitem', { name: 'New secret' }))
      await t.user.click(await screen.findByRole('button', { name: 'Replace secret' }))
    }
    await replace('Alpha')
    t.toOther()
    await replace('Omega')
    await first.release()
    await second.release()
    expect(screen.getByText('s3cret_first')).toBeInTheDocument()
    expect(screen.queryByText('s3cret_second')).not.toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(await screen.findByText('s3cret_second')).toBeInTheDocument()
    // The next one starts afresh: it has not been copied yet.
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.queryByText('s3cret_first')).not.toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(screen.queryByText('s3cret_second')).not.toBeInTheDocument()
  })

  it('still shows a new secret, which is shown only once', async () => {
    const slow = held([200, { secret: 's3cret_once' }])
    const t = open({ 'POST /credentials/a/rotate': slow.route })
    await t.user.click(await screen.findByRole('button', { name: 'Actions for Alpha' }))
    await t.user.click(await screen.findByRole('menuitem', { name: 'New secret' }))
    await t.user.click(await screen.findByRole('button', { name: 'Replace secret' }))
    t.toOther()
    await slow.release()
    expect(await screen.findByText('s3cret_once')).toBeInTheDocument()
  })
})

describe('a load that somebody else signs in during', () => {
  it('is dropped', async () => {
    const slow = held([200, webhook('a', 'Alpha'), '"a1"'])
    let who = me
    const t = setup(
      <AuthProvider features={{}}>
        <WebhooksPage />
      </AuthProvider>,
      {
        'GET /auth/me': () => [200, who],
        'GET /webhooks': () => [200, { items: [webhook('a', 'Alpha')] }],
        'GET /webhooks/a': slow.route,
        'GET /webhook-deliveries': () => [200, { items: [] }],
      },
    )
    await change(t, 'Alpha')
    who = { ...me, user: { id: 'other', username: 'other', name: 'Other' } }
    await act(() => t.qc.invalidateQueries({ queryKey: ['session'] }))
    await slow.release()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('a form that is gone before its save is answered', () => {
  const saved = [200, {}, '"a2"'] as Answer
  it.each([
    ['UserForm', '/users', (done: () => void) => (
      <AuthProvider features={{}}>
        <UserForm user={{ data: alice, etag: '"a1"' }} onClose={done} />
      </AuthProvider>
    )],
    ['WebhookDialog', '/webhooks', (done: () => void) => <WebhookDialog webhook={{ data: webhook('a', 'Alpha'), etag: '"a1"' }} onClose={done} onCreated={() => {}} />],
    ['CredentialForm', '/credentials', (done: () => void) => <WithSource>{(source) => <CredentialForm source={source} provider={provider} credential={{ data: credential('a', 'Alpha'), etag: '"a1"' }} onSaved={done} onCancel={() => {}} />}</WithSource>],
  ] as const)('%s says nothing more', async (_, path, form) => {
    const slow = held(saved)
    const done = vi.fn()
    const t = setup(null, { [`PUT ${path}/a`]: slow.route })
    shared = t.client
    t.show(form(done))
    await t.user.click(await screen.findByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toHaveLength(1))
    t.show(null)
    await slow.release()
    expect(done).not.toHaveBeenCalled()
  })
})

describe('a dialog that was closed before its save was answered', () => {
  it('does not close the dialog that is open by then', async () => {
    const slow = held([200, webhook('a', 'Alpha'), '"a2"'])
    const t = setup(<WebhooksPage />, {
      'GET /webhooks': () => [200, { items: [webhook('a', 'Alpha'), webhook('b', 'Bravo')] }],
      'GET /webhooks/a': () => [200, webhook('a', 'Alpha'), '"a1"'],
      'GET /webhooks/b': () => [200, webhook('b', 'Bravo'), '"b1"'],
      'PUT /webhooks/a': slow.route,
      'GET /webhook-deliveries': () => [200, { items: [] }],
    })
    await change(t, 'Alpha')
    await t.user.click(await screen.findByRole('button', { name: 'Save' }))
    await t.user.click(screen.getByRole('button', { name: 'Cancel' }))
    await change(t, 'Bravo')
    await screen.findByRole('dialog', { name: 'Change Bravo' })
    await slow.release()
    expect(screen.getByRole('dialog', { name: 'Change Bravo' })).toBeInTheDocument()
  })

  it('still shows the secret of a new webhook, and keeps the open form', async () => {
    const slow = held([201, { ...webhook('c', 'Chat'), secret: 'whsec_once' }])
    const t = setup(<WebhooksPage />, {
      'GET /webhooks': () => [200, { items: [webhook('b', 'Bravo')] }],
      'GET /webhooks/b': () => [200, webhook('b', 'Bravo'), '"b1"'],
      'POST /webhooks': slow.route,
      'GET /webhook-deliveries': () => [200, { items: [] }],
    })
    await t.user.click((await screen.findAllByRole('button', { name: 'New webhook' }))[0]!)
    await retype(t, 'Name', 'Chat')
    await retype(t, 'Address', 'https://example.com/c')
    await t.user.click(screen.getByRole('button', { name: 'Create webhook' }))
    await t.user.click(screen.getByRole('button', { name: 'Cancel' }))
    await change(t, 'Bravo')
    await screen.findByRole('dialog', { name: 'Change Bravo' })
    const typed = await retype(t, 'Name', 'Changed')
    await slow.release()
    expect(await screen.findByText('whsec_once')).toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(screen.getByRole('dialog', { name: 'Change Bravo' })).toBeInTheDocument()
    expect(typed).toBeInTheDocument()
    expect(typed).toHaveValue('Changed')
  })
})

describe('two new webhooks whose answers arrive late', () => {
  it('show their secrets one after the other', async () => {
    const chat = held([201, { ...webhook('c', 'Chat'), secret: 'whsec_first' }])
    const mail = held([201, { ...webhook('d', 'Mail'), secret: 'whsec_second' }])
    let posts = 0
    const t = setup(<WebhooksPage />, {
      'GET /webhooks': () => [200, { items: [webhook('b', 'Bravo')] }],
      'POST /webhooks': () => (posts++ === 0 ? chat.route() : mail.route()),
      'GET /webhook-deliveries': () => [200, { items: [] }],
    })
    const create = async (name: string) => {
      await t.user.click((await screen.findAllByRole('button', { name: 'New webhook' }))[0]!)
      await retype(t, 'Name', name)
      await retype(t, 'Address', 'https://example.com/new')
      await t.user.click(screen.getByRole('button', { name: 'Create webhook' }))
      await t.user.click(screen.getByRole('button', { name: 'Cancel' }))
    }
    await create('Chat')
    await create('Mail')
    await chat.release()
    await mail.release()
    expect(screen.getByText('whsec_first')).toBeInTheDocument()
    expect(screen.queryByText('whsec_second')).not.toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(await screen.findByText('whsec_second')).toBeInTheDocument()
    expect(screen.queryByText('whsec_first')).not.toBeInTheDocument()
    await t.user.click(screen.getByRole('button', { name: 'I have copied it' }))
    expect(screen.queryByText('whsec_second')).not.toBeInTheDocument()
  })
})

// ---- Exported dialogs and forms ------------------------------------------------

const alice = account('a', 'Alice')
const bruno = account('b', 'Bruno')
const forms = [
  { name: 'UserDialog', path: '/users', field: 'Name', one: alice, newer: { ...alice, display_name: 'Theirs' }, two: bruno, shown: 'display_name' as const, form: (r: Versioned<User>) => <AuthProvider features={{}}><UserDialog user={r} onClose={() => {}} /></AuthProvider> },
  {
    name: 'UserForm',
    path: '/users',
    field: 'Name',
    one: alice,
    newer: { ...alice, display_name: 'Theirs' },
    two: bruno,
    shown: 'display_name' as const,
    form: (r: Versioned<User>) => (
      <AuthProvider features={{}}>
        <div role="dialog">
          <UserForm user={r} onClose={() => {}} />
        </div>
      </AuthProvider>
    ),
  },
  { name: 'WebhookDialog', path: '/webhooks', field: 'Name', one: webhook('a', 'Alpha'), newer: webhook('a', 'Theirs'), two: webhook('b', 'Bravo'), shown: 'name' as const, form: (r: Versioned<Webhook>) => <WebhookDialog webhook={r} onClose={() => {}} onCreated={() => {}} /> },
  { name: 'CredentialDialog', path: '/credentials', field: 'Name', one: credential('a', 'Alpha'), newer: credential('a', 'Theirs'), two: credential('b', 'Bravo'), shown: 'name' as const, form: (r: Versioned<Credential>) => <WithSource>{(source) => <CredentialDialog source={source} providers={[provider]} credential={r} onClose={() => {}} />}</WithSource> },
  {
    name: 'CredentialForm',
    path: '/credentials',
    field: 'Name',
    one: credential('a', 'Alpha'),
    newer: credential('a', 'Theirs'),
    two: credential('b', 'Bravo'),
    shown: 'name' as const,
    form: (r: Versioned<Credential>) => (
      <div role="dialog">
        <WithSource>{(source) => <CredentialForm source={source} provider={provider} credential={r} onSaved={() => {}} onCancel={() => {}} />}</WithSource>
      </div>
    ),
  },
]

let shared: ReturnType<typeof createClient>
function WithSource({ children }: { children: (source: ReturnType<typeof restCredentials>) => React.ReactNode }) {
  return children(React.useMemo(() => restCredentials(shared, '/credentials'), []))
}

describe.each(forms)('$name', ({ path, field, one, newer, two, shown, form }) => {
  const render = (version: string, record: object) => (form as (r: unknown) => React.ReactNode)({ data: record, etag: version })
  const start = () => {
    const t = setup(null, {
      [`PUT ${path}/a`]: (body) => [200, { ...one, ...body }, '"a3"'],
      [`PUT ${path}/b`]: (body) => [200, { ...two, ...body }, '"b2"'],
    })
    shared = t.client
    t.show(render('"a1"', one))
    return t
  }
  const valueOf = (r: object) => (r as Record<string, string>)[shown]!
  const input = () => within(screen.getByRole('dialog')).getByLabelText(new RegExp(`^${field}`), { selector: 'input' })

  it('keeps its version while it is open', async () => {
    const t = start()
    await screen.findByRole('dialog')
    t.show(render('"a2"', newer))
    expect(input()).toHaveValue(valueOf(one))
    await retype(t, field, 'Mine')
    t.show(render('"a2"', { ...newer }))
    expect(input()).toHaveValue('Mine')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: `PUT ${path}/a`, ifMatch: '"a1"' }]))
    expect(t.writes()[0]!.body).toMatchObject({ [shown]: 'Mine' })
  })

  it('starts again for another record', async () => {
    const t = start()
    await screen.findByRole('dialog')
    await retype(t, field, 'Mine')
    t.show(render('"b1"', two))
    expect(input()).toHaveValue(valueOf(two))
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: `PUT ${path}/b`, ifMatch: '"b1"', body: { [shown]: valueOf(two) } }]))
  })
})

describe.each([
  ['CredentialDialog', (source: CredentialSource, data: Credential, etag: string) => <CredentialDialog source={source} providers={[provider]} credential={{ data, etag }} onClose={() => {}} />],
  [
    'CredentialForm',
    (source: CredentialSource, data: Credential, etag: string) => (
      <div role="dialog">
        <CredentialForm source={source} provider={provider} credential={{ data, etag }} onSaved={() => {}} onCancel={() => {}} />
      </div>
    ),
  ],
] as const)('%s of another source', (_, form) => {
  it('starts again, also for a credential with the same id', async () => {
    const t = setup(null, { 'PUT /others/a': () => [200, {}, '"o2"'] })
    t.show(form(restCredentials(t.client, '/credentials'), credential('a', 'Alpha'), '"a1"'))
    await retype(t, 'Name', 'Mine')
    t.show(form(restCredentials(t.client, '/others'), credential('a', 'Omega'), '"o1"'))
    expect(within(screen.getByRole('dialog')).getByLabelText(/^Name/)).toHaveValue('Omega')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: 'PUT /others/a', ifMatch: '"o1"', body: { name: 'Omega' } }]))
  })
})

describe('a CredentialForm of another provider', () => {
  it('starts again with its fields', async () => {
    const mail: CredentialProvider = { id: 'mail', label: 'Mail', fields: [{ name: 'server', label: 'Server', initial: 'mail.example.com' }] }
    const t = setup(null, { 'POST /credentials': () => [201, {}] })
    const source = restCredentials(t.client, '/credentials')
    const form = (p: CredentialProvider) => <CredentialForm source={source} provider={p} onSaved={() => {}} onCancel={() => {}} />
    t.show(form(provider))
    await t.user.type(screen.getByLabelText(/^Name/), 'Mine')
    t.show(form(mail))
    expect(screen.getByLabelText(/^Name/)).toHaveValue('')
    expect(screen.getByLabelText('Server')).toHaveValue('mail.example.com')
    await t.user.type(screen.getByLabelText(/^Name/), 'Post')
    await t.user.click(screen.getByRole('button', { name: 'Add credential' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: 'POST /credentials', body: { name: 'Post', provider: 'mail', server: 'mail.example.com' } }]))
  })
})

describe('a form that stays after it saved', () => {
  it.each([forms[1]!, forms[4]!])('$name takes the version that arrives then', async ({ path, field, one, newer, form }) => {
    const t = setup(null, { [`PUT ${path}/a`]: (body) => [200, { ...one, ...body }, '"a2"'] })
    shared = t.client
    const render = (version: string, record: object) => (form as (r: unknown) => React.ReactNode)({ data: record, etag: version })
    t.show(render('"a1"', one))
    await screen.findByRole('dialog')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toHaveLength(1))
    await act(async () => {})
    t.show(render('"a2"', newer))
    expect(within(screen.getByRole('dialog')).getByLabelText(new RegExp(`^${field}`), { selector: 'input' })).toHaveValue('Theirs')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()[1]).toMatchObject({ ifMatch: '"a2"' }))
  })

  describe.each([forms[1]!, forms[4]!])('$name with something typed since the save was sent', ({ path, field, one, newer, form }) => {
    it.each(['before', 'after'])('keeps the text and its version, typed %s the answer', async (when) => {
      const slow = held([200, { ...one }, '"a2"'])
      let saves = 0
      const t = setup(null, { [`PUT ${path}/a`]: () => (saves++ === 0 ? slow.route() : [412, { code: 'precondition_failed', title: 'Changed', status: 412 }]) })
      shared = t.client
      const render = (version: string, record: object) => (form as (r: unknown) => React.ReactNode)({ data: record, etag: version })
      t.show(render('"a1"', one))
      await screen.findByRole('dialog')
      await t.user.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(t.writes()).toHaveLength(1))
      if (when === 'after') await slow.release()
      const typed = await retype(t, field, 'More')
      if (when === 'before') await slow.release()
      t.show(render('"a2"', newer))
      expect(typed).toBeInTheDocument()
      expect(typed).toHaveValue('More')
      await t.user.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(t.writes()[1]).toMatchObject({ ifMatch: '"a1"' }))
      expect(await screen.findByText(/Someone else changed this/)).toBeInTheDocument()
    })
  })
})

describe('a UserForm with a field of the application', () => {
  it('keeps what was typed there since the save was sent', async () => {
    const t = setup(null, { 'PUT /users/a': () => [200, alice, '"a2"'] })
    const form = (etag: string) => (
      <AuthProvider features={{}}>
        <UserForm user={{ data: alice, etag }} onClose={() => {}}>
          <input aria-label="Team" />
        </UserForm>
      </AuthProvider>
    )
    t.show(form('"a1"'))
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toHaveLength(1))
    await act(async () => {})
    await t.user.type(screen.getByLabelText('Team'), 'Blue')
    t.show(form('"a2"'))
    expect(screen.getByLabelText('Team')).toHaveValue('Blue')
  })
})

describe('SectionForm', () => {
  const Demo = ({ section }: { section: string }) => (
    <SectionForm settings={useSettings<{ host: string }>(section)} noun="The settings">
      <SettingsTextField name="host" label="Host" />
    </SectionForm>
  )
  const routes: Record<string, Route> = {
    'GET /settings/one': () => [200, { host: 'one' }, '"1"'],
    'GET /settings/two': () => [200, { host: 'two' }, '"2"'],
    'PUT /settings/two': (body) => [200, body, '"3"'],
  }

  it('waits while the query only has placeholder data', async () => {
    const slow = held([200, { host: 'two' }, '"1"'])
    const t = setup(null, { ...routes, 'GET /settings/two': slow.route })
    function Kept({ section }: { section: string }) {
      const settings = useSettings<{ host: string }>(section)
      const client = useClient()
      const options = settingsQuery<{ host: string }>(client, section)
      const query = useQuery({ ...options, placeholderData: keepPreviousData })
      return (
        <SectionForm settings={{ ...settings, query }} noun="The settings">
          <SettingsTextField name="host" label="Host" />
        </SectionForm>
      )
    }
    t.show(<Kept section="one" />)
    expect(await screen.findByLabelText('Host')).toHaveValue('one')
    t.show(<Kept section="two" />)
    expect(screen.queryByLabelText('Host')).not.toBeInTheDocument()
    await slow.release()
    expect(await screen.findByLabelText('Host')).toHaveValue('two')
  })

  it('starts again for another resource', async () => {
    const t = setup(null, routes)
    t.qc.setQueryData(['settings', 'two'], { data: { host: 'two' }, etag: '"2"' })
    t.show(<Demo section="one" />)
    await t.user.type(await screen.findByLabelText('Host'), 'x')
    t.show(<Demo section="two" />)
    expect(screen.getByLabelText('Host')).toHaveValue('two')
    await t.user.type(screen.getByLabelText('Host'), 'y')
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(t.writes()).toMatchObject([{ to: 'PUT /settings/two', ifMatch: '"2"', body: { host: 'twoy' } }]))
  })
})

describe('CleanupDialog', () => {
  it('counts again for another category', async () => {
    const category = (id: string, label: string): StorageCategory => ({ id, label, description: '', count: 5, bytes: 10, cleanable: true })
    const t = setup(<CleanupDialog category={category('a', 'Logs')} onClose={() => {}} />, { 'POST /storage/a/cleanup': () => [200, { count: 3, bytes: 6, dry_run: true }] })
    await t.user.click(await screen.findByRole('button', { name: 'Check what would go' }))
    await screen.findByRole('button', { name: 'Remove 3' })
    t.show(<CleanupDialog category={category('b', 'Events')} onClose={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Remove 3' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check what would go' })).toBeInTheDocument()
  })
})
