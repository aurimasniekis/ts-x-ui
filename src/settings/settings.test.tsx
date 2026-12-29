import * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { AuditDetail, AuditPage, AuditRenderersProvider, createAuditRenderers, type AuditEvent } from '../audit/index.js'
import { AuthProvider, PasswordForm } from '../auth/index.js'
import { CredentialList, credentialBody, restCredentials, type CredentialProvider } from '../credentials/index.js'
import { JobsPage } from '../jobs/index.js'
import { Toaster } from '../notifications/index.js'
import { claudeCodeCommand, McpPage, mcpRemoteConfig } from '../mcp/index.js'
import { AccessProvider, type Access } from '../permissions/index.js'
import { PulsePage } from '../pulse/index.js'
import { RetentionPage, StoragePage, useCleanup, type StorageCategory } from '../storage/index.js'
import { TerraLinkPage } from '../terralink/index.js'
import { TokensPage } from '../tokens/index.js'
import { RolesPage, UsersPage } from '../users/index.js'
import { matchesPattern, WebhooksPage } from '../webhooks/index.js'
import { createSettingsRegistry, SectionForm, SettingsNumberField, SettingsPage, SettingsSecretField, SettingsSection, SettingsTextField, useSectionForm, useSettings, type UseBlocker } from './index.js'

interface Call {
  method: string
  path: string
  body: Record<string, unknown> | undefined
  ifMatch: string | null
}
type Answer = [status: number, body?: unknown, etag?: string]

const everything: Access = { grants: [{ object: '*', action: '*' }], features: Object.fromEntries(['users', 'api_tokens', 'audit', 'storage', 'jobs', 'mcp', 'pulse', 'webhooks', 'terralink'].map((f) => [f, true])) }
const access = {
  roles: [
    { id: 'viewer', label: 'Viewer', description: 'Reads', permissions: ['settings:read'] },
    { id: 'admin', label: 'Administrator', description: 'Everything', permissions: ['*:*'] },
  ],
  permissions: [
    { id: 'settings:read', label: 'See settings' },
    { id: 'users:manage', label: 'Manage users' },
  ],
}

function setup(ui: React.ReactNode, routes: Record<string, (body: Record<string, unknown>) => Answer>, who: Access = everything) {
  const calls: Call[] = []
  const all: typeof routes = { 'GET /access': () => [200, access], ...routes }
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const method = init?.method ?? 'GET'
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined
      calls.push({ method, path, body, ifMatch: new Headers(init?.headers).get('If-Match') })
      const route = all[`${method} ${path}`] ?? all[`${method} ${path.split('?')[0]}`]
      const [status, answer, etag] = route?.(body ?? {}) ?? [404, { code: 'not_found', title: `No ${method} ${path}` }]
      return new Response(answer === undefined ? null : JSON.stringify(answer), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json', ...(etag && { ETag: etag }) } })
    },
  })
  const qc = createQueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <AccessProvider value={who}>{ui}</AccessProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { calls, qc, client, user: userEvent.setup(), sent: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path) }
}

describe('a refusal of what no field of a library form shows', () => {
  const refused = (...fields: string[]): Answer => [422, { code: 'validation_failed', title: 'Not valid', status: 422, errors: fields.map((field) => ({ field, message: `${field.replace('body.', '')} is wrong` })) }]
  const me = { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }

  /** `port` and `limit` are in the settings; the first has a field on demand, the second a control of the application's own. */
  function Fields() {
    const [open, setOpen] = React.useState(false)
    const { errors } = useSectionForm()
    return (
      <>
        <SettingsTextField name="host" label="Host" />
        <button type="button" onClick={() => setOpen(!open)}>
          More
        </button>
        {open && <SettingsNumberField name="port" label="Port" />}
        <p>{errors.limit}</p>
      </>
    )
  }
  function Demo() {
    return (
      <SectionForm settings={useSettings<{ host: string; port: number; limit: number }>('mail')} noun="The mail settings">
        <Fields />
      </SectionForm>
    )
  }

  it('is said above a SectionForm, unless something shows it', async () => {
    const { user } = setup(<Demo />, { 'GET /settings/mail': () => [200, { host: 'a', port: 25, limit: 1 }, '"1"'], 'PUT /settings/mail': () => refused('port', 'limit') })
    await user.type(await screen.findByLabelText('Host'), 'b')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/^port: port is wrong$/)
    expect(screen.getAllByText('limit is wrong')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'More' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Port')).toHaveAccessibleDescription('port is wrong')
    await user.click(screen.getByRole('button', { name: 'More' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('port: port is wrong')
  })

  it('is said above the user dialog', async () => {
    const { user } = setup(<AuthProvider><UsersPage /></AuthProvider>, {
      'GET /auth/me': () => [200, me],
      'GET /users': () => [200, { items: [{ id: 'u2', username: 'bob', display_name: 'Bob', roles: ['viewer'], has_password: true, created_at: '2026-01-01T00:00:00Z' }] }],
      'GET /users/u2': () => [200, { id: 'u2', username: 'bob', display_name: 'Bob', roles: ['viewer'], has_password: true }, '"3"'],
      'PUT /users/u2': () => refused('body.roles'),
    })
    await user.click(await screen.findByRole('button', { name: 'Bob' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('roles: roles is wrong')
  })

  it('is said above PasswordForm', async () => {
    const { user } = setup(<AuthProvider><PasswordForm /></AuthProvider>, { 'GET /auth/me': () => [200, me], 'PUT /auth/password': () => refused('body.username'), 'POST /auth/password': () => refused('body.username') })
    await user.type(await screen.findByLabelText('Current password'), 'old')
    await user.type(screen.getByLabelText('New password'), 'long enough here')
    await user.type(screen.getByLabelText('Repeat the new password'), 'long enough here')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('username: username is wrong')
  })
})

describe('createSettingsRegistry', () => {
  const base = createSettingsRegistry({
    groups: [
      { id: 'you', label: 'You' },
      { id: 'system', label: 'System' },
    ],
    pages: [
      { id: 'account', to: '/settings/account', label: 'Account', group: 'you' },
      { id: 'storage', to: '/settings/storage', label: 'Storage', group: 'system', permission: 'storage:read', feature: 'storage' },
      { id: 'jobs', to: '/settings/jobs', label: 'Jobs', group: 'system', permission: 'jobs:read' },
    ],
  })
  const ids = (r: typeof base) => r.pages.map((p) => p.id)

  it('adds, removes, replaces, reorders and groups without changing the original', () => {
    const page = { id: 'printers', to: '/settings/printers', label: 'Printers', group: 'system' }
    expect(ids(base.add(page, { before: 'jobs' }))).toEqual(['account', 'storage', 'printers', 'jobs'])
    expect(ids(base.add(page, { after: 'jobs' }).remove('storage', 'account'))).toEqual(['jobs', 'printers'])
    expect(ids(base.reorder(['jobs', 'account']))).toEqual(['jobs', 'account', 'storage'])
    expect(base.replace('storage', { label: 'Disk' }).get('storage')).toMatchObject({ label: 'Disk', permission: 'storage:read' })
    expect(ids(base.add({ ...page, id: 'storage' }))).toEqual(['account', 'storage', 'jobs'])
    expect(base.group('team', 'Team', { before: 'system' }).groups.map((g) => g.id)).toEqual(['you', 'team', 'system'])
    expect(base.reorderGroups(['system']).groups.map((g) => g.id)).toEqual(['system', 'you'])
    expect(ids(base)).toEqual(['account', 'storage', 'jobs'])
    expect(base.find('/settings/jobs/nightly')?.id).toBe('jobs')
  })

  it('shows only what somebody may open', () => {
    const shown = (a: Access) => base.visible(a).map((g) => [g.group.id, ...g.pages.map((p) => p.id)])
    expect(shown({ grants: [], features: {} })).toEqual([['you', 'account']])
    expect(shown({ grants: [{ object: 'storage', action: 'read' }], features: { storage: false } })).toEqual([['you', 'account']])
    expect(shown(everything)).toEqual([
      ['you', 'account'],
      ['system', 'storage', 'jobs'],
    ])
  })
})

describe('SectionForm', () => {
  interface Mail {
    host: string
    port: number
    password?: string
    has_password?: boolean
  }
  const Demo = ({ useBlocker, managed }: { useBlocker?: UseBlocker; managed?: Record<string, string> }) => (
    <SettingsPage title="Mail">
      <SectionForm settings={useSettings<Mail>('mail')} noun="The mail settings" secrets={['password']} useBlocker={useBlocker} managed={managed}>
        <SettingsSection title="Server">
          <SettingsTextField name="host" label="Host" />
          <SettingsNumberField name="port" label="Port" />
          <SettingsSecretField name="password" label="Password" />
        </SettingsSection>
      </SectionForm>
    </SettingsPage>
  )
  const stored = { host: 'a', port: 25, has_password: true }
  const saveButton = () => screen.getByRole('button', { name: 'Save' })

  it('keeps a stored secret unless it is replaced or removed', async () => {
    let n = 1
    const { user, sent } = setup(<Demo />, { 'GET /settings/mail': () => [200, stored, '"1"'], 'PUT /settings/mail': (b) => [200, { host: b.host, port: b.port, has_password: !b.clear_password }, `"${++n}"`] })
    const host = await screen.findByLabelText('Host')
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    const puts = () => sent('PUT', '/settings/mail')

    await user.type(host, 'b')
    await user.click(saveButton())
    await waitFor(() => expect(puts()).toHaveLength(1))
    expect(puts()[0]).toMatchObject({ body: { host: 'ab', port: 25 }, ifMatch: '"1"' })
    expect(Object.keys(puts()[0]!.body!).sort()).toEqual(['host', 'port'])

    // Opened for a new value, but left empty.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument())
    await user.click(screen.getByText('Replace'))
    await user.click(saveButton())
    await waitFor(() => expect(puts()).toHaveLength(2))
    expect(puts()[1]!.body).not.toHaveProperty('password')
    expect(puts()[1]!.body).not.toHaveProperty('clear_password')
    expect(puts()[1]!.ifMatch).toBe('"2"')

    await user.click(await screen.findByText('Replace'))
    await user.type(screen.getByLabelText('Password'), 'new')
    await user.click(saveButton())
    await waitFor(() => expect(puts()).toHaveLength(3))
    expect(puts()[2]!.body).toMatchObject({ password: 'new' })

    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await user.click(saveButton())
    await waitFor(() => expect(puts()).toHaveLength(4))
    expect(puts()[3]!.body).toMatchObject({ clear_password: true })
    expect(puts()[3]!.body).not.toHaveProperty('password')
  })

  it('does not overwrite what somebody else saved', async () => {
    let theirs = false
    const { user, sent } = setup(<Demo />, {
      'GET /settings/mail': () => (theirs ? [200, { ...stored, host: 'theirs' }, '"2"'] : [200, stored, '"1"']),
      'PUT /settings/mail': () => {
        theirs = true
        return [412, { code: 'precondition_failed', title: 'Changed', status: 412 }]
      },
    })
    await user.type(await screen.findByLabelText('Host'), 'b')
    await user.click(saveButton())
    expect(await screen.findByText(/Someone else changed the mail settings/)).toBeInTheDocument()
    expect(screen.getByLabelText('Host')).toHaveValue('ab')
    expect(sent('PUT', '/settings/mail')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Reload' }))
    await waitFor(() => expect(screen.getByLabelText('Host')).toHaveValue('theirs'))
    expect(screen.queryByText(/Someone else/)).not.toBeInTheDocument()
  })

  it('warns when a newer version arrives while something is changed', async () => {
    let host = 'a'
    const { user, qc } = setup(<Demo />, { 'GET /settings/mail': () => [200, { ...stored, host }, `"${host}"`] })
    await user.type(await screen.findByLabelText('Host'), 'b')
    host = 'theirs'
    await act(() => qc.invalidateQueries({ queryKey: ['settings', 'mail'] }))
    expect(await screen.findByText(/Someone else saved a newer version/)).toBeInTheDocument()
    expect(screen.getByLabelText('Host')).toHaveValue('ab')
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(screen.getByLabelText('Host')).toHaveValue('theirs')
  })

  it('shows problems at their fields, locks managed ones and asks before leaving', async () => {
    const proceed = vi.fn()
    const blocker: UseBlocker = (dirty) => ({ blocked: dirty, proceed, reset: () => {} })
    const { user } = setup(<Demo managed={{ port: 'Set by APP_PORT' }} useBlocker={(d) => (d && document.title === 'leaving' ? blocker(d) : undefined)} />, {
      'GET /settings/mail': () => [200, stored, '"1"'],
      'PUT /settings/mail': () => [422, { code: 'validation_failed', title: 'Not valid', status: 422, errors: [{ field: 'body.host', message: 'is unknown' }] }],
    })
    const host = await screen.findByLabelText('Host')
    expect(screen.getByLabelText('Port')).toHaveAttribute('readonly')
    expect(screen.getByText(/Set by APP_PORT/)).toBeInTheDocument()
    await user.type(host, 'b')
    await user.click(saveButton())
    expect(await screen.findByText('is unknown')).toBeInTheDocument()
    expect(host).toHaveAttribute('aria-invalid', 'true')
    document.title = 'leaving'
    await user.type(host, 'c')
    await user.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(proceed).toHaveBeenCalled()
    document.title = ''
  })

  it('leaves the focus with a reader who went on while the server checked', async () => {
    const { user, sent } = setup(<Demo />, { 'GET /settings/mail': () => [200, stored, '"1"'], 'PUT /settings/mail': () => [422, { code: 'validation_failed', title: 'Not valid', errors: [{ field: 'body.host', message: 'refused' }] }] })
    const host = await screen.findByLabelText('Host')
    await user.type(host, 'b')
    // Sent, and on to the next field before the answer.
    await user.click(saveButton())
    const port = screen.getByLabelText('Port')
    await user.click(port)
    await waitFor(() => expect(host).toHaveAttribute('aria-invalid', 'true'))
    await act(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 20))))
    expect(sent('PUT', '/settings/mail')).toHaveLength(1)
    expect(port).toHaveFocus()
  })

  it('is read-only without the permission', async () => {
    setup(<Demo />, { 'GET /settings/mail': () => [200, stored, '"1"'] }, { grants: [{ object: 'settings', action: 'read' }], features: {} })
    expect(await screen.findByLabelText('Host')).toHaveAttribute('readonly')
    expect(screen.getByText(/but not change them/)).toBeInTheDocument()
  })
})

const storage = {
  database: { size_bytes: 1000, wal_bytes: 0 },
  disk: { total_bytes: 10_000, free_bytes: 5_000 },
  categories: [{ id: 'audit', label: 'Audit log', description: 'Who did what', count: 40, bytes: 2048, cleanable: true }],
  checked_at: '2026-01-01T00:00:00Z',
}

describe('storage', () => {
  it('shows what a cleanup would remove before it can be confirmed', async () => {
    const { user, sent } = setup(<StoragePage />, { 'GET /storage': () => [200, storage], 'POST /storage/audit/cleanup': (b) => [200, { count: b.older_than_days === 90 ? 12 : 0, bytes: 512, dry_run: b.dry_run }] })
    await user.click(await screen.findByRole('button', { name: 'Clean up Audit log' }))
    const dialog = await screen.findByRole('dialog')
    const cleanups = () => sent('POST', '/storage/audit/cleanup').map((c) => c.body)
    expect(within(dialog).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Check what would go' }))
    expect(await within(dialog).findByText(/12 entries/)).toBeInTheDocument()
    expect(cleanups()).toEqual([{ older_than_days: 90, dry_run: true }])

    // Another age needs another count.
    const days = within(dialog).getByLabelText('Remove what is older than')
    await user.clear(days)
    await user.type(days, '365')
    expect(within(dialog).queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Check what would go' }))
    expect(await within(dialog).findByText('Nothing is that old.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: /^Remove/ })).toBeDisabled()

    await user.clear(days)
    await user.type(days, '90')
    await user.click(within(dialog).getByRole('button', { name: 'Check what would go' }))
    await user.click(await within(dialog).findByRole('button', { name: 'Remove 12' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(cleanups().filter((b) => b?.dry_run === false)).toEqual([{ older_than_days: 90, dry_run: false }])
  })

  it('counts again after a cleanup failed, which may have removed something', async () => {
    const { user, sent } = setup(<StoragePage />, {
      'GET /storage': () => [200, storage],
      'POST /storage/audit/cleanup': (b) => (b.dry_run ? [200, { count: 12, bytes: 512, dry_run: true }] : [500, { code: 'internal', title: 'Stopped halfway' }]),
    })
    await user.click(await screen.findByRole('button', { name: 'Clean up Audit log' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Check what would go' }))
    const remove = await within(dialog).findByRole('button', { name: 'Remove 12' })
    expect(sent('GET', '/storage')).toHaveLength(1)
    await user.click(remove)
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument()
    await waitFor(() => expect(sent('GET', '/storage')).toHaveLength(2))
  })

  it('asks for a new count after a cleanup failed, and keeps the error until then', async () => {
    let checks = 0
    const { user } = setup(<StoragePage />, {
      'GET /storage': () => [200, storage],
      'POST /storage/audit/cleanup': (b) => (b.dry_run ? [200, { count: checks++ ? 5 : 12, bytes: 512, dry_run: true }] : [500, { code: 'internal', title: 'Stopped halfway' }]),
    })
    await user.click(await screen.findByRole('button', { name: 'Clean up Audit log' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Check what would go' }))
    await user.click(await within(dialog).findByRole('button', { name: 'Remove 12' }))
    const check = await within(dialog).findByRole('button', { name: 'Check what would go' })
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Stopped halfway')
    expect(within(dialog).queryByText(/will be removed/)).toBeNull()
    await user.click(check)
    expect(await within(dialog).findByRole('button', { name: 'Remove 5' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('lets an application replace the cleanup, add actions and wrap a section', async () => {
    const Own = ({ category, onClose }: { category: StorageCategory; onClose: () => void }) => {
      const { run } = useCleanup(category)
      return (
        <div role="dialog" aria-label="Mine">
          <button onClick={() => run.mutate(7, { onSuccess: onClose })}>Really</button>
        </div>
      )
    }
    const { user, sent } = setup(
      <StoragePage
        title="Disk"
        renderCleanup={(o) => <Own {...o} />}
        categoryActions={(c, own) => (
          <>
            <button>Export {c.label}</button>
            {own}
          </>
        )}
        sections={{ usage: (own) => <>{own}<p>Forecast</p></> }}
      />,
      { 'GET /storage': () => [200, storage], 'POST /storage/audit/cleanup': () => [200, { count: 1, bytes: 1, dry_run: false }] },
    )
    expect(await screen.findByRole('button', { name: 'Export Audit log' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Disk')
    expect(screen.getByText('Forecast')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clean up Audit log' }))
    await user.click(screen.getByRole('button', { name: 'Really' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mine' })).not.toBeInTheDocument())
    expect(sent('POST', '/storage/audit/cleanup')[0]?.body).toEqual({ older_than_days: 7, dry_run: false })
  })

  it('shows retention only for modules that are on', async () => {
    setup(<RetentionPage />, { 'GET /settings/retention': () => [200, { audit_days: 0, mcp_days: 30, deliveries_days: 30 }, '"1"'] }, { ...everything, features: { audit: true, mcp: false, webhooks: true } })
    expect(await screen.findByText('Audit log')).toBeInTheDocument()
    expect(screen.getByText('Webhook deliveries')).toBeInTheDocument()
    expect(screen.queryByText('MCP activity')).not.toBeInTheDocument()
  })
})

const event: AuditEvent = { seq: 7, time: '2026-01-01T00:00:00Z', action: 'user.update', outcome: 'success', actor: { id: 'u1', name: 'Ada' }, target: { kind: 'user', id: 'u2', name: 'Bob' }, details: { role: 'editor' } }

describe('audit', () => {
  it('finds the most exact renderer and fills the rest from wider ones', () => {
    const r = createAuditRenderers({ '*': { label: 'Anything' }, 'user.*': { label: 'A user', icon: 'i' as never }, 'user.update': { label: 'Changed' }, 'target:user': { target: () => 'T' } })
    expect(r.find(event)).toMatchObject({ label: 'Changed', icon: 'i' })
    expect(r.find(event).target?.(event)).toBe('T')
    expect(r.find({ action: 'user.delete' }).label).toBe('A user')
    expect(r.find({ action: 'user.token.revoke' }).label).toBe('A user')
    expect(r.remove('user.*').find({ action: 'user.delete' }).label).toBe('Anything')
  })

  it('draws events with the renderers of the providers around it', () => {
    setup(
      <AuditRenderersProvider renderers={{ 'user.update': { details: () => <p>outer details</p>, target: () => 'outer target' } }}>
        <AuditRenderersProvider renderers={{ 'user.update': { details: (e) => <p>Role: {String(e.details?.role)}</p> } }}>
          <AuditDetail event={event} />
        </AuditRenderersProvider>
      </AuditRenderersProvider>,
      {},
    )
    expect(screen.getByText('Role: editor')).toBeInTheDocument()
    expect(screen.getByText('outer target')).toBeInTheDocument()
    expect(screen.queryByText('outer details')).not.toBeInTheDocument()
  })

  it('filters, opens an event, narrows to its target and verifies', async () => {
    const onFiltersChange = vi.fn()
    const { user, calls } = setup(<AuditPage onFiltersChange={onFiltersChange} />, { 'GET /audit-events': () => [200, { items: [event] }], 'POST /audit-events/verify': () => [200, { ok: false, events: 9, broken_at: 4, problem: 'hash differs' }] })
    await user.click(await screen.findByRole('button', { name: 'user.update' }))
    await user.click(await screen.findByRole('button', { name: 'Same target' }))
    expect(onFiltersChange).toHaveBeenLastCalledWith({ target_kind: 'user', target_id: 'u2' })
    await waitFor(() => expect(calls.at(-1)?.path).toContain('target_id=u2'))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Outcome' }), 'denied')
    await waitFor(() => expect(calls.at(-1)?.path).toContain('outcome=denied'))
    await user.click(screen.getByRole('button', { name: 'Verify' }))
    expect(await screen.findByText(/Event 4 does not fit/)).toBeInTheDocument()
  })
})

describe('credentials', () => {
  const provider: CredentialProvider = {
    id: 'mail',
    label: 'Mail service',
    fields: [
      { name: 'host', label: 'Host', required: true },
      { name: 'key', label: 'Key', type: 'secret', required: true },
    ],
  }
  const stored = { id: 'c1', name: 'Main', provider: 'mail', host: 'h', has_key: true, status: 'ok' }
  const Demo = () => {
    const [client] = React.useState(() => createClient({ fetch: (...a) => holder.fetch(...a) }))
    return <CredentialList source={React.useMemo(() => restCredentials(client, '/credentials', ['test', 'rotate', 'delete']), [client])} providers={[provider]} />
  }
  const holder = { fetch: (() => Promise.reject(new Error('unset'))) as typeof fetch }

  it('leaves an untouched secret out of a change and requires it for a new one', async () => {
    const bodies: unknown[] = []
    holder.fetch = async (input, init) => {
      if (init?.body) bodies.push(JSON.parse(String(init.body)))
      const list = String(input).endsWith('/credentials') && init?.method === 'GET'
      return Response.json(list ? { items: [stored] } : String(input).endsWith('/rotate') ? { secret: 'fresh-one' } : stored, { headers: { ETag: '"5"' } })
    }
    const { user } = setup(<Demo />, {})
    await user.click(await screen.findByRole('button', { name: 'Actions for Main' }))
    expect(screen.queryByRole('menuitem', { name: 'Disable' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Change' }))
    await user.type(await screen.findByLabelText(/^Host/), '2')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(bodies).toEqual([{ name: 'Main', provider: 'mail', host: 'h2' }]))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: 'New credential' }))
    await user.type(await screen.findByLabelText(/^Name/), 'Other')
    await user.type(screen.getByLabelText(/^Host/), 'x')
    await user.click(screen.getByRole('button', { name: 'Add credential' }))
    expect(await screen.findByText('This is required')).toBeInTheDocument()
    expect(bodies).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'Actions for Main' }))
    await user.click(screen.getByRole('menuitem', { name: 'New secret' }))
    await user.click(await screen.findByRole('button', { name: 'Replace secret' }))
    expect(await screen.findByText('fresh-one')).toBeInTheDocument()
  })

  it('sends only what changes a secret', () => {
    const send = (key: unknown) => credentialBody(provider, 'n', { host: 'h', key })
    expect(send({ action: 'keep' })).not.toHaveProperty('key')
    expect(send({ action: 'replace', value: '' })).not.toHaveProperty('key')
    expect(send({ action: 'replace', value: 'v' })).toMatchObject({ key: 'v' })
    expect(send({ action: 'clear' })).toMatchObject({ clear_key: true })
  })
})

describe('the other pages', () => {
  const bob = { id: 'u2', username: 'bob', display_name: 'Bob', roles: ['viewer'], disabled: false, has_password: true, two_factor_enabled: true, created_at: '2026-01-01T00:00:00Z' }

  it('changes a user based on the version that was loaded', async () => {
    const { user, sent } = setup(<AuthProvider features={{ audit: true }}><UsersPage /></AuthProvider>, { 'GET /features': () => [200, { name: 'S', version: '1', features: {} }], 'GET /auth/me': () => [200, { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }], 'GET /users': () => [200, { items: [bob] }], 'GET /users/u2': () => [200, bob, '"3"'], 'PUT /users/u2': (b) => [200, { ...bob, ...b }, '"4"'] })
    await user.click(await screen.findByRole('button', { name: 'Bob' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(await within(dialog).findByRole('radio', { name: /Administrator/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(sent('PUT', '/users/u2')).toMatchObject([{ body: { username: 'bob', display_name: 'Bob', roles: ['admin'], disabled: false }, ifMatch: '"3"' }]))
    expect(sent('PUT', '/users/u2')[0]?.body).not.toHaveProperty('password')
  })

  it.each([
    ['nobody says otherwise', {}, undefined, false],
    ['the server says it revokes them', { keeps_api_tokens: false }, undefined, true],
    ['the application says it revokes them', {}, { keeps_api_tokens: false }, true],
    ['the application says they are kept', { keeps_api_tokens: false }, { keeps_api_tokens: true }, false],
  ])('says what happens to API tokens when access ends, when %s', async (_, server, features, revoked) => {
    const { user } = setup(<AuthProvider features={features}><UsersPage /></AuthProvider>, { 'GET /features': () => [200, { name: 'S', version: '1', features: server }], 'GET /auth/me': () => [200, { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }], 'GET /users': () => [200, { items: [bob] }], 'GET /users/u2': () => [200, bob, '"3"'] })
    const open = async (action: string) => {
      await user.click(await screen.findByRole('button', { name: 'Actions for Bob' }))
      await user.click(await screen.findByRole('menuitem', { name: action }))
    }
    // The answer of GET /features has to be there before a text can be told apart.
    await screen.findByRole('button', { name: 'Bob' })

    await open('Disable')
    const disable = await screen.findByRole('alertdialog')
    await waitFor(() => expect(disable).toHaveAccessibleDescription(revoked ? 'They are signed out and their API tokens are revoked for good. Enabling the account again does not bring the tokens back.' : 'They are signed out and their API tokens stop working until you enable the account again.'))
    await user.click(within(disable).getByRole('button', { name: 'Cancel' }))

    await open('Turn off two-factor')
    const twoFactor = await screen.findByRole('alertdialog')
    const about = 'For somebody who lost their device and recovery codes. Make sure it is really them who asks: the password alone signs in afterwards.'
    expect(twoFactor).toHaveAccessibleDescription(revoked ? `${about} Their API tokens are revoked for good.` : about)
    await user.click(within(twoFactor).getByRole('button', { name: 'Cancel' }))

    await open('Change')
    const change = await screen.findByRole('dialog')
    expect(within(change).getByLabelText('New password')).toHaveAccessibleDescription(`Leave empty to keep the current one. A new password signs the user out everywhere${revoked ? ' and revokes their API tokens for good' : ''}.`)
    const may = within(change).getByRole('switch', { name: 'May sign in' })
    if (revoked) expect(may).toHaveAccessibleDescription('Turning this off revokes their API tokens for good.')
    else expect(may).not.toHaveAccessibleDescription()
  })

  const told = 'They are signed out and their API tokens stop working until you enable the account again.'
  const revokedTold = 'They are signed out and their API tokens are revoked for good. Enabling the account again does not bring the tokens back.'
  const gone = 'Their sessions and API tokens go with the account. The audit log keeps what they did.'
  const goneStops = 'Their sessions and API tokens go with the account, and the webhooks they added are turned off. The audit log keeps what they did.'
  it.each([
    ['nobody says so', {}, undefined, told, undefined, gone],
    ['the server says it does not', { stops_webhooks: false }, undefined, told, undefined, gone],
    ['the server says so', { stops_webhooks: true }, undefined, `${told} The webhooks they added are turned off, and enabling the account does not turn them on again.`, 'Turning this off also turns off the webhooks they added. Enabling the account does not turn them on again.', goneStops],
    ['the application says so', {}, { stops_webhooks: true }, `${told} The webhooks they added are turned off, and enabling the account does not turn them on again.`, 'Turning this off also turns off the webhooks they added. Enabling the account does not turn them on again.', goneStops],
    ['the application says it does not', { stops_webhooks: true }, { stops_webhooks: false }, told, undefined, gone],
    ['API tokens are revoked too', { stops_webhooks: true, keeps_api_tokens: false }, undefined, 'They are signed out, their API tokens are revoked for good and the webhooks they added are turned off. Enabling the account again brings back neither.', 'Turning this off revokes their API tokens for good and turns off the webhooks they added. Enabling the account brings back neither.', goneStops],
    ['only API tokens are revoked', { keeps_api_tokens: false }, undefined, revokedTold, 'Turning this off revokes their API tokens for good.', gone],
  ])('says what happens to webhooks when access ends, when %s', async (_, server, features, disabled, maySignIn, deleted) => {
    const { user } = setup(<AuthProvider features={features}><UsersPage /></AuthProvider>, { 'GET /features': () => [200, { name: 'S', version: '1', features: server }], 'GET /auth/me': () => [200, { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }], 'GET /users': () => [200, { items: [bob] }], 'GET /users/u2': () => [200, bob, '"3"'] })
    const open = async (action: string) => {
      await user.click(await screen.findByRole('button', { name: 'Actions for Bob' }))
      await user.click(await screen.findByRole('menuitem', { name: action }))
    }
    await screen.findByRole('button', { name: 'Bob' })

    await open('Disable')
    const disable = await screen.findByRole('alertdialog')
    await waitFor(() => expect(disable).toHaveAccessibleDescription(disabled))
    await user.click(within(disable).getByRole('button', { name: 'Cancel' }))

    await open('Delete')
    const remove = await screen.findByRole('alertdialog')
    expect(remove).toHaveAccessibleDescription(deleted)
    await user.click(within(remove).getByRole('button', { name: 'Cancel' }))

    await open('Change')
    const may = within(await screen.findByRole('dialog')).getByRole('switch', { name: 'May sign in' })
    if (maySignIn) expect(may).toHaveAccessibleDescription(maySignIn)
    else expect(may).not.toHaveAccessibleDescription()
  })

  it('says nothing beside "May sign in" of an account that is already disabled', async () => {
    const off = { ...bob, disabled: true }
    const { user } = setup(<AuthProvider><UsersPage /></AuthProvider>, { 'GET /features': () => [200, { name: 'S', version: '1', features: { keeps_api_tokens: false, stops_webhooks: true } }], 'GET /auth/me': () => [200, { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }], 'GET /users': () => [200, { items: [off] }], 'GET /users/u2': () => [200, off, '"3"'] })
    await user.click(await screen.findByRole('button', { name: 'Actions for Bob' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Change' }))
    const change = await screen.findByRole('dialog')
    // The password hint names the revocation only once GET /features has answered.
    await waitFor(() => expect(within(change).getByLabelText('New password')).toHaveAccessibleDescription(/revokes their API tokens for good/))
    expect(within(change).getByRole('switch', { name: 'May sign in' })).not.toHaveAccessibleDescription()
  })

  it('asks for the webhook list again once the account is disabled', async () => {
    const { user, qc, sent } = setup(<AuthProvider><UsersPage /></AuthProvider>, { 'GET /features': () => [200, { name: 'S', version: '1', features: { keeps_api_tokens: false, stops_webhooks: true } }], 'GET /auth/me': () => [200, { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: ['admin'], permissions: everything.grants, two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }], 'GET /users': () => [200, { items: [bob] }], 'GET /users/u2': () => [200, bob, '"3"'], 'PUT /users/u2': () => [200, { ...bob, disabled: true }, '"4"'] })
    qc.setQueryData(['webhooks'], [])
    await user.click(await screen.findByRole('button', { name: 'Actions for Bob' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Disable' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Disable' }))
    await waitFor(() => expect(sent('PUT', '/users/u2')).toHaveLength(1))
    await waitFor(() => expect(qc.getQueryState(['webhooks'])?.isInvalidated).toBe(true))
  })

  it('resolves wildcards in the permissions of roles', async () => {
    setup(<RolesPage />, {})
    const row = (await screen.findByRole('rowheader', { name: /Manage users/ })).closest('tr')!
    expect(within(row).getAllByRole('img').map((i) => i.getAttribute('aria-label'))).toEqual(['No', 'Yes'])
  })

  it('shows a new token once', async () => {
    const token = { id: 't1', name: 'ci', hint: 'wxyz', permissions: [], created_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', last_used_at: null }
    const { user, sent } = setup(<TokensPage />, { 'GET /auth/tokens': () => [200, [token]], 'POST /auth/tokens': () => [201, { ...token, token: 'full-token' }] })
    await user.click(screen.getByRole('button', { name: 'New token' }))
    await user.type(await screen.findByLabelText(/^Name/), 'ci')
    await user.click(screen.getByRole('radio', { name: 'Only selected' }))
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    expect(await screen.findByText('Select at least one permission')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /See settings/ }))
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    expect(await screen.findByText('full-token')).toBeInTheDocument()
    expect(sent('POST', '/auth/tokens')[0]?.body).toEqual({ name: 'ci', expires_in: 90 * 86_400, permissions: [{ object: 'settings', action: 'read' }] })
    await user.click(screen.getByRole('button', { name: 'I have copied it' }))
    await waitFor(() => expect(screen.queryByText('full-token')).not.toBeInTheDocument())
  })

  it('starts a job', async () => {
    const job = { name: 'cleanup', description: 'Removes old data', interval_seconds: 3600, running: false, last_duration_ms: 5, last_error: '', runs: 1, failures: 0 }
    const { user, sent } = setup(<JobsPage />, { 'GET /jobs': () => [200, { items: [job] }], 'POST /jobs/cleanup/run': () => [202, { ...job, running: true }] })
    await user.click(await screen.findByRole('button', { name: /actions.*cleanup|cleanup.*actions/i }))
    await user.click(await screen.findByRole('menuitem', { name: 'Run now' }))
    await waitFor(() => expect(sent('POST', '/jobs/cleanup/run')).toHaveLength(1))
  })

  it('limits MCP tools and never puts a token into arguments', async () => {
    const { user, sent } = setup(<McpPage name="starter" />, {
      'GET /mcp-tools': () => [200, { items: [{ name: 'delete_user', title: 'Delete a user', description: '', class: 'destructive', enabled: true }] }],
      'GET /mcp-activity': () => [200, { items: [] }],
      'GET /settings/mcp': () => [200, { read_only: false, disabled_tools: [] }, '"1"'],
      'PUT /settings/mcp': (b) => [200, b, '"2"'],
    })
    await user.click(await screen.findByRole('checkbox', { name: /delete_user/ }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(sent('PUT', '/settings/mcp')[0]?.body).toEqual({ read_only: false, disabled_tools: ['delete_user'] }))
    const c = { name: 'my-app', endpoint: 'https://x/mcp', token: 'tok' }
    expect(claudeCodeCommand(c)).toBe('claude mcp add --transport http my-app https://x/mcp --header "Authorization: Bearer tok"')
    const server = (JSON.parse(mcpRemoteConfig(c)) as { mcpServers: Record<string, { args: string[]; env: Record<string, string> }> }).mcpServers['my-app']!
    expect(server.args.join(' ')).not.toContain('tok ')
    expect(server.args.at(-1)).toBe('Authorization: Bearer ${MY_APP_TOKEN}')
    expect(server.env).toEqual({ MY_APP_TOKEN: 'tok' })
  })

  it('checks the Pulse settings and keeps the credentials', async () => {
    const { user, sent } = setup(<PulsePage />, {
      'GET /pulse/status': () => [200, { state: 'error', error: 'no route', pending: 3, published: 1, dead: 0 }],
      'GET /settings/pulse': () => [200, { enabled: true, url: 'tls://p:4222', prefix: 'evt.a', ca: '', has_credentials: true }, '"1"'],
      'PUT /settings/pulse': (b) => [200, { ...b, has_credentials: true }, '"2"'],
    })
    expect(await screen.findByText('no route')).toBeInTheDocument()
    const url = await screen.findByLabelText('Address')
    await user.clear(url)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Enter the address of Pulse')).toBeInTheDocument()
    await user.type(url, 'tls://q:4222')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(sent('PUT', '/settings/pulse')[0]?.body).toEqual({ enabled: true, url: 'tls://q:4222', prefix: 'evt.a', ca: '' }))
  })

  it('creates a webhook, shows its secret once and sends a delivery again', async () => {
    const hook = { id: 'w1', name: 'Chat', url: 'https://x.example/hook', enabled: true, event_types: ['user.*'], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
    const dead = { id: 'd1', webhook_id: 'w0', event_id: 'e', event_type: 'user.created', status: 'dead', attempts: 8, response_status: 500, duration_ms: 3, last_error: 'HTTP 500', created_at: '2026-01-01T00:00:00Z' }
    const { user, sent } = setup(<WebhooksPage header="Starter" />, {
      'GET /webhooks': () => [200, { items: [] }],
      'POST /webhooks': () => [201, { ...hook, secret: 'whsec_once' }],
      'GET /webhook-deliveries': () => [200, { items: [dead] }],
      'POST /webhook-deliveries/d1/retry': () => [200, { ...dead, status: 'pending' }],
      'GET /event-types': () => [200, { items: [{ name: 'user.created', description: '' }, { name: 'user.deleted', description: '' }] }],
      'GET /settings/webhooks': () => [200, { allow_http: false, allowed_networks: [] }, '"1"'],
    })
    await user.click((await screen.findAllByRole('button', { name: 'New webhook' }))[0]!)
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText(/^Name/), 'Chat')
    await user.type(within(dialog).getByLabelText(/^Address/), 'https://x.example/hook')
    await within(dialog).findByLabelText('user.created')
    await user.type(within(dialog).getByLabelText('Pattern'), 'user.*{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Create webhook' }))
    expect(await screen.findByText('whsec_once')).toBeInTheDocument()
    expect(sent('POST', '/webhooks')[0]?.body).toMatchObject({ name: 'Chat', event_types: ['user.*'], enabled: true })
    await user.click(screen.getByRole('button', { name: 'I have copied it' }))
    await waitFor(() => expect(screen.queryByText('whsec_once')).not.toBeInTheDocument())
    await user.click(await screen.findByRole('button', { name: /actions.*user\.created|user\.created.*actions/i }))
    await user.click(await screen.findByRole('menuitem', { name: 'Send again' }))
    await waitFor(() => expect(sent('POST', '/webhook-deliveries/d1/retry')).toHaveLength(1))
  })

  it.each([
    ['delivered', { status: 'succeeded', response_status: 200, last_error: '' }, 'Chat answered with HTTP 200.'],
    ['still waiting', { status: 'pending', response_status: 0, last_error: '' }, 'Not delivered yet. It is still waiting to be sent.'],
    ['given up', { status: 'dead', response_status: 500, last_error: 'HTTP 500' }, 'The test to Chat failed: HTTP 500'],
  ])('announces a test of a webhook that is %s', async (_, delivery, message) => {
    const hook = { id: 'w1', name: 'Chat', url: 'https://x.example/hook', enabled: true, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
    const { user } = setup(
      <>
        <WebhooksPage header="Starter" />
        <Toaster />
      </>, {
      'GET /webhooks': () => [200, { items: [hook] }],
      'POST /webhooks/w1/test': () => [200, delivery],
      'GET /webhook-deliveries': () => [200, { items: [] }],
      'GET /event-types': () => [200, { items: [] }],
      'GET /settings/webhooks': () => [200, { allow_http: false, allowed_networks: [] }, '"1"'],
    })
    await user.click(await screen.findByRole('button', { name: /actions.*chat|chat.*actions/i }))
    await user.click(await screen.findByRole('menuitem', { name: /send test/i }))
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  const listed = { id: 'w1', name: 'Chat', url: 'https://x.example/hook', enabled: false, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
  const by = { id: 'u2', name: 'Bob' }
  const disabledBy = 'Off: the account that added it was disabled'
  it.each([
    ['the server sends nothing of it', {}, undefined, undefined],
    ['somebody added it', { created_by: by, enabled: true }, 'Added by Bob', undefined],
    ['its name is empty', { created_by: { id: 'u3', name: '' } }, 'Added by an unknown account', undefined],
    ['nobody knows who added it', { created_by: null }, 'Added by an unknown account', undefined],
    ['the account was disabled', { created_by: by, disabled_reason: 'account_disabled' }, 'Added by Bob', disabledBy],
    ['the account was deleted', { disabled_reason: 'account_deleted' }, undefined, 'Off: the account that added it was deleted'],
    ['it was turned on again', { disabled_reason: 'account_disabled', enabled: true }, undefined, undefined],
    ['the reason is another', { disabled_reason: 'too_many_failures' }, undefined, undefined],
    ['the reason is the name of a property', { disabled_reason: 'constructor' }, undefined, undefined],
  ])('says who added a webhook and why it is off, when %s', async (_, more, added, reason) => {
    setup(<WebhooksPage header="Starter" />, {
      'GET /webhooks': () => [200, { items: [{ ...listed, ...more }] }],
      'GET /webhook-deliveries': () => [200, { items: [] }],
      'GET /event-types': () => [200, { items: [] }],
      'GET /settings/webhooks': () => [200, { allow_http: false, allowed_networks: [] }, '"1"'],
    })
    const cell = await screen.findByRole('rowheader', { name: /Chat/ })
    const lines = within(cell).queryAllByText(/^(Added by|Off:)/).map((e) => e.textContent)
    expect(lines).toEqual([added, reason].filter(Boolean))
  })

  it('matches event patterns as the server does', () => {
    expect(matchesPattern('user.*', 'user.created')).toBe(true)
    expect(matchesPattern('*', 'user.created')).toBe(true)
    expect(matchesPattern('user.create?', 'user.created')).toBe(true)
    expect(matchesPattern('user', 'user.created')).toBe(false)
    expect(matchesPattern('[', 'x')).toBe(false)
  })

  it('opens a Terraform resource to its schema', async () => {
    const user = userEvent.setup()
    const attributes = [
      { name: 'id', type: 'string', description: 'Its ID.' },
      { name: 'enabled', type: 'bool', optional: true, default: 'true' },
      { name: 'name', type: 'string', required: true, min_length: 1, max_length: 100, replaces: true },
      { name: 'secrets_wo', type: 'map(string)', optional: true, sensitive: true, write_only: true },
    ]
    setup(<TerraLinkPage />, { 'GET /terralink': () => [200, { id: 'x', name: 'X', version: '1', endpoint: 'https://x.example', data_sources: null, resources: [{ name: 'tl_x_hook', summary: 'A hook.', description: 'Uses `hooks`.', attributes, example: 'resource "tl_x_hook" "a" {}', import_id: "the hook's ID" }, { name: 'tl_x_old', summary: 'Without a schema.' }] }] })
    const row = await screen.findByRole('button', { name: /tl_x_hook/ })
    expect(screen.queryByRole('button', { name: /tl_x_old/ })).toBeNull()
    expect(row.getAttribute('aria-expanded')).toBe('false')
    await user.click(row)
    expect(within(screen.getByRole('region', { name: 'Required attributes' })).getByText('1 to 100 characters')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Optional attributes' })).getByText('Not stored in state')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'Read-only attributes' })).getByText('Its ID.')).toBeTruthy()
    expect(screen.getByText('hooks').tagName).toBe('CODE')
    expect(screen.getByText(/Import, by the hook/)).toBeTruthy()
    await user.click(row)
    expect(screen.queryByText('Its ID.')).toBeNull()
  })
  it('describes Terraform without a token in the file', async () => {
    setup(<TerraLinkPage />, { 'GET /terralink': () => [200, { id: 'starter', name: 'Starter', version: '1', endpoint: 'https://app.example', resources: [{ name: 'tl_starter_user', summary: 'A user' }], data_sources: [] }] })
    expect(await screen.findByText('tl_starter_user')).toBeInTheDocument()
    expect(document.body).toHaveTextContent('Bearer ${var.api_token}')
    expect(screen.queryByText('Data sources')).not.toBeInTheDocument()
  })
})

describe('a list whose load failed, on a page of the library', () => {
  const event = (seq: number) => ({ seq, time: '2026-01-02T03:04:05Z', action: 'auth.login', outcome: 'success' })
  const failed: [number, unknown] = [500, { code: 'internal', title: 'Broken' }]

  it('says what is true above shown rows, and shows that the retry runs', async () => {
    let broken = false
    const { user, qc, sent } = setup(<AuditPage />, {
      'GET /audit-events': () => (broken ? failed : [200, { items: [event(1)] }]),
    })
    await screen.findByRole('rowheader')
    broken = true
    await act(() => qc.refetchQueries())
    expect(await screen.findByText('The audit log could not be reloaded')).toBeInTheDocument()
    const before = sent('GET', '/audit-events?limit=50').length
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('It failed again.', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(sent('GET', '/audit-events?limit=50').length).toBeGreaterThan(before)
  }, 20_000)

  it('says at "Load more" that the next page failed', async () => {
    let broken = true
    const { user } = setup(<AuditPage />, {
      'GET /audit-events?limit=50': () => [200, { items: [event(2)], next_cursor: 'next' }],
      'GET /audit-events?cursor=next&limit=50': () => (broken ? failed : [200, { items: [event(1)] }]),
    })
    await user.click(await screen.findByRole('button', { name: 'Load more' }))
    expect(await screen.findByText('More could not be loaded.', {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.queryByText('These rows may be out of date.')).toBeNull()
    broken = false
    await user.click(screen.getByRole('button', { name: 'Load more' }))
    await waitFor(() => expect(screen.getAllByRole('rowheader')).toHaveLength(2))
    expect(screen.queryByText('More could not be loaded.')).toBeNull()
  }, 20_000)
})
