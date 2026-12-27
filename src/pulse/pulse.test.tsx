import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { AuthGuard, AuthProvider } from '../auth/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { toast, Toaster } from '../notifications/index.js'
import { AccessProvider } from '../permissions/index.js'
import { PulseConnection, type PulseStatus } from './index.js'

const REASON = 'no stream takes this subject'
const refused = { id: 'ev/1', subject: 'evt.app.note.created', error: REASON, since: '2026-01-06T09:00:00Z' }
const connected: PulseStatus = { state: 'connected', pending: 3, published: 10, dead: 0, last_error: REASON }
const blocked: PulseStatus = { ...connected, refused }
const after: PulseStatus = { state: 'connected', pending: 0, published: 12, dead: 1 }

/** A server with one refused event, and a session that can be ended. */
function server(status: PulseStatus) {
  const s = {
    status,
    signedIn: true,
    /** What a give up answers, when not with the new status. */
    refusal: undefined as [number, string] | undefined,
    given: [] as string[],
    /** When set, the next load of the status is answered once this settles. */
    held: undefined as Promise<void> | undefined,
    hold() {
      let release = () => {}
      s.held = new Promise<void>((r) => (release = r))
      return release
    },
    answer(method: string, path: string): [number, unknown] {
      const me = { authenticated: s.signedIn, limited: false, user: s.signedIn ? { id: 'ada', username: 'ada', name: 'Ada' } : null, roles: [], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: s.signedIn ? 't-ada' : 'visitor', providers: [] }
      if (path === '/auth/me') return [200, me]
      if (path === '/features') return [200, { name: 'App', version: '1', features: {} }]
      if (path === '/auth/login') {
        s.signedIn = true
        return [200, { ...me, authenticated: true, user: { id: 'ada', username: 'ada', name: 'Ada' }, csrf_token: 't-ada' }]
      }
      if (method === 'GET' || path === '/pulse/test') return [200, s.status]
      s.given.push(path)
      if (!s.signedIn) return [401, { code: 'unauthenticated', detail: 'sign in' }]
      if (s.refusal) {
        s.status = after
        return [s.refusal[0], { code: s.refusal[1], detail: 'it is not the one that waits' }]
      }
      s.status = after
      return [200, after]
    },
  }
  return s
}

function setup(status: PulseStatus, o: { manage?: boolean; auth?: boolean } = {}) {
  const s = server(status)
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const [code, body] = s.answer(init?.method ?? 'GET', path)
      if (path === '/pulse/status' && s.held) {
        const held = s.held
        s.held = undefined
        await held
      }
      return new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } })
    },
  })
  const access = { grants: o.manage === false ? [] : [{ object: '*', action: '*' }], features: {} }
  const queries = createQueryClient()
  render(
    <QueryClientProvider client={queries}>
      <ApiProvider client={client}>
        {o.auth ? (
          <NavigationProvider adapter={{ ...browserNavigation, navigate: vi.fn() }}>
            <AuthProvider>
              <AuthGuard>
                <PulseConnection />
              </AuthGuard>
            </AuthProvider>
          </NavigationProvider>
        ) : (
          <AccessProvider value={access}>
            <PulseConnection />
          </AccessProvider>
        )}
        <Toaster />
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { s, queries, user: userEvent.setup() }
}

const button = () => screen.findByRole('button', { name: 'Give up this event' })
async function confirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await button())
  const dialog = await screen.findByRole('alertdialog', { name: 'Give up this event?' })
  await user.click(within(dialog).getByRole('button', { name: 'Give up event' }))
}
const closed = () => waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())

describe('an event that Pulse refuses', () => {
  afterEach(() => {
    toast.dismiss()
    vi.restoreAllMocks()
  })

  it('is not mentioned by a server without it', async () => {
    setup(connected)
    expect(await screen.findByText('Last failed publish')).toBeInTheDocument()
    expect(screen.queryByText(/Pulse refuses/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Give up this event' })).not.toBeInTheDocument()
  })

  it('is shown with what waits behind it, and its reason once', async () => {
    setup({ ...blocked, error: REASON })
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent(refused.subject)
    expect(screen.getByText(/First refused/)).toHaveTextContent('2 events wait behind it.')
    expect(screen.getAllByText(REASON)).toHaveLength(1)
    expect(screen.queryByText('Last failed publish')).not.toBeInTheDocument()
  })

  it('does not repeat its reason as the last failed publish', async () => {
    setup(blocked)
    await screen.findByRole('alert')
    expect(screen.getAllByText(REASON)).toHaveLength(1)
    expect(screen.queryByText('Last failed publish')).not.toBeInTheDocument()
  })

  it('is not announced again when more events wait', async () => {
    const t = setup(blocked)
    const notice = await screen.findByRole('alert')
    const said = notice.textContent
    expect(said).not.toMatch(/First refused|behind it\./)
    expect(within(notice).queryByRole('button')).not.toBeInTheDocument()
    t.s.status = { ...blocked, pending: 20 }
    await t.user.click(screen.getByRole('button', { name: 'Test connection' }))
    expect(await screen.findByText(/19 events wait behind it/)).toBeInTheDocument()
    expect(notice.textContent).toBe(said)
  })

  it('keeps other errors, each once', async () => {
    setup({ ...blocked, error: 'the connection is slow', last_error: 'the connection is slow', pending: 1 })
    expect(await screen.findByText('the connection is slow')).toBeInTheDocument()
    expect(screen.getByText(REASON)).toBeInTheDocument()
    expect(screen.getByText(/No other event waits behind it/)).toBeInTheDocument()
  })

  it('has no button for who may not manage settings', async () => {
    setup(blocked, { manage: false })
    expect(await screen.findByText(refused.subject)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Give up this event' })).not.toBeInTheDocument()
  })

  it('is given up after a question', async () => {
    const t = setup(blocked)
    await t.user.click(await button())
    const dialog = await screen.findByRole('alertdialog', { name: 'Give up this event?' })
    expect(dialog).toHaveTextContent(`${refused.subject} is not sent to Pulse and is counted under “Given up”. Pulse then gets the events behind it, in order.`)
    await t.user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await closed()
    expect(t.s.given).toEqual([])

    await confirm(t.user)
    expect(await screen.findByText('The event was given up.')).toBeInTheDocument()
    await closed()
    expect(t.s.given).toEqual(['/pulse/events/ev%2F1/give-up'])
    expect(screen.queryByText(/Pulse refuses/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Test connection' })).toHaveFocus())
  })

  it('promises nothing about other events when none waits', async () => {
    const t = setup({ ...blocked, pending: 1 })
    await t.user.click(await button())
    const dialog = await screen.findByRole('alertdialog', { name: 'Give up this event?' })
    expect(dialog).toHaveTextContent('is counted under “Given up”.')
    expect(dialog).not.toHaveTextContent('Pulse then gets')
  })

  it('does not come back from a status load that started before', async () => {
    const t = setup(blocked)
    await button()
    // Read by the server before the event is given up, answered after.
    const release = t.s.hold()
    void t.queries.refetchQueries({ queryKey: ['pulse'] })
    await confirm(t.user)
    await closed()
    await act(async () => release())
    expect(screen.queryByText(/Pulse refuses/)).not.toBeInTheDocument()
  })

  it.each([
    [404, 'not_found'],
    [409, 'conflict'],
  ])('that no longer waits (%i) is said to, and the status is loaded again', async (status, code) => {
    const t = setup(blocked)
    t.s.refusal = [status, code]
    await confirm(t.user)
    expect(await screen.findByText(/no longer waits to be given up/)).toBeInTheDocument()
    await closed()
    await waitFor(() => expect(screen.queryByText(/Pulse refuses/)).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: 'Test connection' })).toHaveFocus())
  })

  it.each(['user_changed', 'session_renewed'])('is not said to be gone when the client refuses over the session (%s)', async (code) => {
    const t = setup(blocked)
    t.s.refusal = [409, code]
    await confirm(t.user)
    await waitFor(() => expect(t.s.given).toHaveLength(1))
    // The question stays, as after any other failure.
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Give up event' })).toBeEnabled())
    expect(screen.queryByText(/no longer waits to be given up/)).not.toBeInTheDocument()
  })

  it('stays to be tried again when giving up fails', async () => {
    const t = setup(blocked)
    t.s.refusal = [500, 'internal']
    await confirm(t.user)
    expect(await screen.findByText('it is not the one that waits')).toBeInTheDocument()
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })

  it('waits for a new sign-in when the session has ended', async () => {
    const errors = vi.spyOn(toast, 'error')
    const t = setup(blocked, { auth: true })
    await button()
    t.s.signedIn = false
    await confirm(t.user)
    const dialog = await screen.findByRole('dialog', { name: 'Your session has ended' })
    expect(errors).not.toHaveBeenCalled()

    await t.user.type(within(dialog).getByLabelText('Username'), 'ada')
    await t.user.type(within(dialog).getByLabelText('Password'), 'pw')
    await t.user.click(within(dialog).getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your session has ended' })).not.toBeInTheDocument())
    // Nothing is sent again by itself: the question is still there.
    expect(t.s.given).toHaveLength(1)
    const question = screen.getByRole('alertdialog', { name: 'Give up this event?' })
    await t.user.click(within(question).getByRole('button', { name: 'Give up event' }))
    await closed()
    expect(t.s.given).toHaveLength(2)
  })
})

describe('a state that Pulse does not name', () => {
  it.each(['__proto__', 'constructor'])('shows the code itself, not what the names inherit: %s', async (state) => {
    setup({ ...connected, state } as unknown as PulseStatus)
    expect(await screen.findByText(state)).toBeInTheDocument()
  })
})
