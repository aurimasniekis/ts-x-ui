import * as React from 'react'
import { QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { claimLapse } from '../api/session-lapse.js'
import { ApiError, ApiProvider, createClient, createQueryClient, errorMessage, useAppMutation, useClient } from '../api/index.js'
import { ConfirmDialog } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { useAppForm, serverSubmit, submitTo } from '../forms/index.js'
import { FileDropzone, useFileUpload } from '../inputs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { toast, Toaster } from '../notifications/index.js'
import { SectionForm, SettingsTextField, useSettings } from '../settings/index.js'
import { DataTable } from '../tables/index.js'
import { AuthGuard, AuthProvider, LoginForm, PasswordStep, SessionExpiredDialog, TwoFactorForm, useAuth, useLoginForm, type AuthProviderProps } from './index.js'

const REFUSED = 'sign in or send an API token'
const NOT_DONE = 'You are signed in again. Your last action may not have been carried out. Check, then try it again.'
type Answer = [status: number, body?: unknown]

/** A server with one session, which can be ended. */
function server() {
  const s = {
    user: 'ada' as string | undefined,
    /** Who the next sign-in is. */
    next: 'ada',
    /** Whether a sign-in also wants a second factor, and whether it is still missing. */
    twoFactor: false,
    limited: false,
    /** A session that names no user, which `Me` allows. */
    nameless: false,
    /** Refusals of the password, first one first. */
    logins: [] as Answer[],
    /** Refusals of the second factor, first one first. */
    codes: [] as Answer[],
    proofs: [] as string[],
    /** Answers to changes of a signed-in user, first one first. */
    answers: [] as Answer[],
    changes: [] as string[],
    /** Holds the answer to this request back; it was decided when the request arrived. */
    slow: undefined as { to: string; until: Promise<void> } | undefined,
    end: () => void (s.user = undefined),
    answer(method: string, path: string, body?: string): Answer {
      const me = () => ({ authenticated: !!s.user, limited: s.limited, user: s.user && !s.nameless ? { id: s.user, username: s.user, name: s.user } : null, roles: [], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: s.user ? `t-${s.user}` : 'visitor', providers: [] })
      if (path === '/auth/me') return [200, me()]
      if (path === '/features') return [200, { name: 'App', version: '1', features: {} }]
      if (path === '/auth/login') {
        const refusal = s.logins.shift()
        if (refusal) return refusal
        s.user = s.next
        s.limited = s.twoFactor
        return [200, me()]
      }
      if (path === '/auth/login/2fa') {
        const refusal = s.codes.shift()
        if (refusal) {
          // The half session is gone.
          if ((refusal[1] as { code: string }).code === 'unauthenticated') s.end()
          return refusal
        }
        s.proofs.push(body ?? '')
        s.limited = false
        return [200, me()]
      }
      if (path === '/auth/logout') {
        s.end()
        return [204]
      }
      if (method !== 'GET') s.changes.push(`${method} ${path}`)
      if (path === '/settings/general') return s.user && method === 'GET' ? [200, { title: 'Old' }] : [401, { code: 'unauthenticated', detail: REFUSED }]
      if (!s.user) return [401, { code: 'unauthenticated', detail: REFUSED }]
      if (s.limited) return [401, { code: 'mfa_required', detail: 'the second factor is pending' }]
      return s.answers.shift() ?? [200, {}]
    },
  }
  return s
}

function setup(ui: React.ReactNode, o: Pick<AuthProviderProps, 'expiredDialog'> & { beside?: React.ReactNode; unguarded?: boolean } = {}) {
  const s = server()
  const client = createClient({
    fetch: async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const [status, body] = s.answer(init?.method ?? 'GET', path, init?.body as string | undefined)
      if (s.slow?.to === `${init?.method ?? 'GET'} ${path}`) await s.slow.until
      return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ETag: '"1"' } })
    },
  })
  vi.stubGlobal(
    'XMLHttpRequest',
    class {
      upload = {}
      status = 0
      responseText = ''
      private to = ['', '']
      onload?: () => void
      open(method: string, url: string) {
        this.to = [method, url.replace('/api/v1', '')]
      }
      setRequestHeader() {}
      getResponseHeader = () => null
      getAllResponseHeaders = () => ''
      abort() {}
      send() {
        const [status, body] = s.answer(this.to[0]!, this.to[1]!)
        this.status = status
        this.responseText = JSON.stringify(body ?? {})
        setTimeout(() => this.onload?.(), 0)
      }
    },
  )
  const toasts = vi.spyOn(toast, 'error')
  const navigate = vi.fn()
  const qc = createQueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <NavigationProvider adapter={{ ...browserNavigation, navigate }}>
          <AuthProvider {...('expiredDialog' in o ? { expiredDialog: o.expiredDialog } : {})}>
            {o.unguarded ? ui : <AuthGuard>{ui}</AuthGuard>}
            {o.beside}
          </AuthProvider>
        </NavigationProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  const user = userEvent.setup()
  return {
    s,
    qc,
    navigate,
    user,
    toasts: () => toasts.mock.calls.map((c) => c[0]),
    dialog: () => screen.findByRole('dialog', { name: 'Your session has ended' }),
    /** The password step alone, for an account with a second factor. */
    async password(as = 'ada') {
      s.next = as
      s.twoFactor = true
      const dialog = await screen.findByRole('dialog', { name: 'Your session has ended' })
      await user.type(within(dialog).getByLabelText('Username'), as)
      await user.type(within(dialog).getByLabelText('Password'), 'pw{Enter}')
    },
    async signIn(as = 'ada') {
      s.next = as
      const dialog = await screen.findByRole('dialog', { name: 'Your session has ended' })
      await user.type(within(dialog).getByLabelText('Username'), as)
      await user.type(within(dialog).getByLabelText('Password'), 'pw')
      await user.click(within(dialog).getByRole('button', { name: 'Sign in' }))
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your session has ended' })).not.toBeInTheDocument())
    },
  }
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const saved = vi.fn()
/** A form that is sent with serverSubmit; what fails there is said by a toast too. */
function NoteForm() {
  const client = useClient()
  const save = useAppMutation({ mutationFn: (v: { title: string }) => client.request('/notes', { method: 'POST', body: v }) })
  const form = useAppForm({ defaultValues: { title: '' }, ...serverSubmit((v: { title: string }) => save.mutateAsync(v), ['title']), onSubmit: saved })
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.FormErrors />
        <form.AppField name="title">{(f) => <f.TextField label="Title" />}</form.AppField>
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

async function send(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Title'), 'Groceries')
  await user.click(screen.getByRole('button', { name: 'Save' }))
}

describe('a form sent after the session ended', () => {
  afterEach(() => saved.mockClear())

  it('shows no error beside the dialog, none after signing in again, and keeps what was typed', async () => {
    const t = setup(<NoteForm />)
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(t.toasts()).toEqual([])

    await t.signIn()
    const button = screen.getByRole('button', { name: 'Save' })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-busy', 'true'))
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(t.toasts()).toEqual([NOT_DONE])
    expect(screen.getByLabelText('Title')).toHaveValue('Groceries')
    // Nothing is sent again by itself, and the form does not count as accepted.
    expect(t.s.changes).toEqual(['POST /notes'])
    expect(saved).not.toHaveBeenCalled()

    await t.user.click(button)
    await waitFor(() => expect(saved).toHaveBeenCalledOnce())
  })

  it('opens the dialog for a form that sends without a mutation', async () => {
    function Direct() {
      const client = useClient()
      const form = useAppForm({ defaultValues: { title: '' }, ...serverSubmit((v: { title: string }) => client.request('/notes', { method: 'POST', body: v }), ['title']) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.FormErrors />
            <form.AppField name="title">{(f) => <f.TextField label="Title" />}</form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    const t = setup(<Direct />)
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.signIn()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('Groceries')
  })

  it('shows another error that comes after, and hides the next lapse again', async () => {
    const t = setup(<NoteForm />)
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.signIn()

    t.s.answers.push([403, { code: 'forbidden', detail: 'You may not add notes' }])
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('You may not add notes')
    expect(t.toasts()).toEqual([NOT_DONE, 'You may not add notes'])

    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    await t.signIn()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says why it failed when the person leaves the dialog without signing in', async () => {
    const t = setup(<p>A guarded page</p>, { beside: <NoteForm /> })
    await screen.findByText('A guarded page')
    t.s.end()
    await send(t.user)
    await t.user.click(within(await t.dialog()).getByRole('button', { name: 'Sign out instead' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
    expect(t.toasts()).toContain(REFUSED)
  })

  it.each([
    ['no dialog', { expiredDialog: null }],
    ['a dialog of the application’s own', { expiredDialog: <p>Signed out</p> }],
    ['no page to hold', { unguarded: true }],
  ])('says why it failed with %s', async (_, options) => {
    const t = setup(<NoteForm />, options)
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await waitFor(() => expect(t.toasts()).toContain(REFUSED))
    // Without a dialog the page may give way to the sign-in page.
    if (!screen.queryByLabelText('Title')) return
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
  })

  it('treats the library’s dialog with words of its own as the library’s', async () => {
    const t = setup(<NoteForm />, { expiredDialog: <SessionExpiredDialog description="Once more, please." /> })
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.signIn()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(t.toasts()).toEqual([NOT_DONE])
  })

  it('leaves no error for another person who signs in', async () => {
    const t = setup(<NoteForm />, { beside: <p>Beside</p> })
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.signIn('bob')
    // As before: the page of the one before is gone, with what was typed.
    expect(await screen.findByLabelText('Title')).toHaveValue('')
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(t.toasts()).toEqual([])
    expect(t.s.changes).toEqual(['POST /notes'])
  })
})

/** A change with the error beside it, as an application writes it. */
function Rename() {
  const client = useClient()
  const rename = useAppMutation({ mutationFn: () => client.request('/notes/1', { method: 'PUT' }), silentErrors: true })
  return (
    <>
      {rename.error && <Notice tone="danger">{errorMessage(rename.error)}</Notice>}
      <p>{rename.isError ? 'failed' : 'not failed'}</p>
      <button type="button" onClick={() => rename.mutate()}>
        Rename
      </button>
    </>
  )
}

describe('a mutation with an inline notice', () => {
  it('has no error while the dialog is open, and none after', async () => {
    const t = setup(<Rename />)
    const button = await screen.findByRole('button', { name: 'Rename' })
    t.s.end()
    await t.user.click(button)
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    await t.signIn()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(screen.getByText('not failed')).toBeInTheDocument()

    t.s.answers.push([409, { code: 'conflict', detail: 'That name is taken' }])
    await t.user.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken')
    expect(screen.getByText('failed')).toBeInTheDocument()
  })

  it('keeps the error where nobody asks to sign in', async () => {
    const t = setup(<Rename />, { expiredDialog: null, unguarded: true })
    await screen.findByRole('button', { name: 'Rename' })
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Rename' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
  })
})

function Remove() {
  const client = useClient()
  const [open, setOpen] = React.useState(true)
  const remove = useAppMutation({ mutationFn: () => client.request('/notes/1', { method: 'DELETE' }) })
  return <ConfirmDialog open={open} onOpenChange={setOpen} title="Delete the note?" onConfirm={() => remove.mutateAsync()} />
}

describe('a dialog', () => {
  it('stays for another try, without an error', async () => {
    const t = setup(<Remove />)
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete the note?' })
    t.s.end()
    await t.user.click(within(confirm).getByRole('button', { name: 'Confirm' }))
    await t.signIn()
    expect(t.toasts()).toEqual([NOT_DONE])
    expect(t.s.changes).toEqual(['DELETE /notes/1'])
    await t.user.click(within(screen.getByRole('alertdialog', { name: 'Delete the note?' })).getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})

function Settings() {
  return (
    <SectionForm settings={useSettings<{ title: string }>('general')} noun="Settings">
      <SettingsTextField name="title" label="Title" />
    </SectionForm>
  )
}

describe('a settings section', () => {
  it('keeps the draft and says nothing of the lapse', async () => {
    const t = setup(<Settings />)
    const title = await screen.findByLabelText('Title')
    await t.user.clear(title)
    await t.user.type(title, 'New')
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    await t.signIn()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('New')
  })
})

function Upload() {
  const uploads = useFileUpload({ path: '/files' })
  return <FileDropzone onFiles={uploads.add} uploads={uploads} />
}

describe('an upload', () => {
  it('asks to sign in again, and then only says that it may not have been uploaded', async () => {
    const t = setup(<Upload />)
    const input = await screen.findByLabelText('Choose a file…', { selector: 'input' })
    t.s.end()
    await t.user.upload(input, new File(['x'], 'note.txt'))
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    await t.signIn()
    expect(await screen.findByText('May not have been uploaded. Check, then try again.')).toBeInTheDocument()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    // The file says so itself.
    expect(t.toasts()).toEqual([])
    expect(t.s.changes).toEqual(['POST /files'])
  })
})

/** Several changes, sent at once. */
function Several() {
  const client = useClient()
  const one = useAppMutation({ mutationFn: () => client.request('/notes/1', { method: 'PUT' }) })
  const two = useAppMutation({ mutationFn: () => client.request('/notes/2', { method: 'PUT' }) })
  return (
    <button type="button" onClick={() => (one.mutate(), two.mutate())}>
      Both
    </button>
  )
}

async function refusedTogether(t: ReturnType<typeof setup>) {
  const button = await screen.findByRole('button', { name: 'Both' })
  t.s.end()
  await t.user.click(button)
  await t.dialog()
  expect(t.toasts()).toEqual([])
}

describe('after signing in again, that nothing was done', () => {
  it('is said once for several requests', async () => {
    const t = setup(<Several />)
    await refusedTogether(t)
    await t.signIn()
    await waitFor(() => expect(t.toasts()).toEqual([NOT_DONE]))
    expect(t.s.changes).toHaveLength(2)
  })

  it('is said in the words of the application', async () => {
    const t = setup(<Several />, { expiredDialog: <SessionExpiredDialog notDone="Nothing was saved." /> })
    await refusedTogether(t)
    await t.signIn()
    await waitFor(() => expect(t.toasts()).toEqual(['Nothing was saved.']))
  })

  it('is not said when the application gives no words', async () => {
    const t = setup(<Several />, { expiredDialog: <SessionExpiredDialog notDone="" /> })
    await refusedTogether(t)
    await t.signIn()
    await screen.findByRole('button', { name: 'Both' })
    expect(t.toasts()).toEqual([])
  })

  it('is read out again after a second lapse', async () => {
    const t = setup(<Several />, { beside: <Toaster /> })
    await refusedTogether(t)
    await t.signIn()
    const first = await screen.findByText(NOT_DONE)
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Both' }))
    await t.signIn()
    // A live region reads what is added to it, and nothing of a toast that stays.
    await waitFor(() => expect(screen.getAllByText(NOT_DONE).some((e) => e !== first)).toBe(true))
  })

  it('is said once the second factor is given', async () => {
    const t = setup(<Several />)
    await refusedTogether(t)
    await t.password()
    await screen.findByLabelText('Authentication code')
    expect(t.toasts()).toEqual([])
    await t.user.keyboard('123456{Enter}')
    await waitFor(() => expect(t.toasts()).toEqual([NOT_DONE]))
  })

  it('is said after a sign-in in another tab', async () => {
    const t = setup(<Several />)
    await refusedTogether(t)
    t.s.user = 'ada'
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(t.toasts()).toEqual([NOT_DONE]))
  })

  it.each(['in the dialog', 'in another tab'])('is not said to another person who signs in %s', async (where) => {
    const t = setup(<Several />, { beside: <p>Beside</p> })
    await refusedTogether(t)
    if (where === 'in the dialog') await t.signIn('bob')
    else {
      t.s.user = 'bob'
      window.dispatchEvent(new Event('focus'))
    }
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await screen.findByRole('button', { name: 'Both' })
    expect(t.toasts()).toEqual([])
  })
})

/** A form that draws the errors itself and sends without a mutation. */
function Plain({ send }: { send?: (run: () => Promise<unknown>) => Promise<unknown> }) {
  const client = useClient()
  const run = () => client.request('/notes', { method: 'POST' })
  const form = useAppForm({ defaultValues: { title: '' }, validators: { onSubmitAsync: () => submitTo(() => (send ? send(run) : run()), []) } })
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.FormErrors />
        <form.AppField name="title">{(f) => <f.TextField label="Title" />}</form.AppField>
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

describe('a request refused although the session holds', () => {
  const refuse: Answer = [401, { code: 'unauthenticated', detail: REFUSED }]

  it.each([
    ['a form with a mutation', <NoteForm key="m" />],
    ['a form without one', <Plain key="p" />],
  ])('shows its error in %s, and no dialog', async (_, ui) => {
    const t = setup(ui)
    await screen.findByLabelText('Title')
    t.s.answers.push(refuse)
    await send(t.user)
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows it beside a button, and no dialog', async () => {
    const t = setup(<Rename />)
    const button = await screen.findByRole('button', { name: 'Rename' })
    t.s.answers.push(refuse)
    await t.user.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows it for an upload, and no dialog', async () => {
    const t = setup(<Upload />)
    const input = await screen.findByLabelText('Choose a file…', { selector: 'input' })
    t.s.answers.push(refuse)
    await t.user.upload(input, new File(['x'], 'note.txt'))
    expect(await screen.findByRole('alert')).toHaveTextContent(REFUSED)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('an error that is passed on late', () => {
  it('does not open the dialog a second time', async () => {
    let pass = () => {}
    const gate = new Promise<void>((resolve) => (pass = resolve))
    function Late() {
      const save = useAppMutation({ mutationFn: (run: () => Promise<unknown>) => run(), silentErrors: true })
      return <Plain send={(run) => save.mutateAsync(run).catch(async (e: unknown) => (await gate, Promise.reject(e as Error)))} />
    }
    const t = setup(<Late />)
    await screen.findByLabelText('Title')
    t.s.end()
    await send(t.user)
    await t.signIn()
    pass()
    await screen.findByRole('button', { name: 'Save' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

/** A table that reloads when asked. */
function Notes() {
  const client = useClient()
  const queries = useQueryClient()
  const q = useQuery({ queryKey: ['notes'], queryFn: async () => (await client.request('/notes'), [{ id: 'a' }]), retry: false })
  return (
    <>
      <button type="button" onClick={() => void queries.invalidateQueries({ queryKey: ['notes'] })}>
        Reload
      </button>
      <DataTable label="Notes" columns={[{ id: 'id', header: 'Id', cell: (r: { id: string }) => r.id }]} rows={q.data} rowId={(r) => r.id} error={q.error} onRetry={() => q.refetch()} />
    </>
  )
}

describe('a reload that was refused because the session ended', () => {
  it('shows no notice behind the sign-in dialog, and no toast after it', async () => {
    const t = setup(<Notes />)
    await screen.findByRole('cell', { name: 'a' })
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Reload' }))
    await t.dialog()
    await act(async () => {})
    expect(screen.queryByText('These rows may be out of date.')).toBeNull()
    await t.signIn()
    expect(t.toasts()).toEqual([])
  })

  it('shows the notice when the dialog goes away without a sign-in', async () => {
    const t = setup(<Notes />, { expiredDialog: null })
    await screen.findByRole('cell', { name: 'a' })
    t.s.answers.push([401, { code: 'unauthenticated', detail: REFUSED }])
    await t.user.click(screen.getByRole('button', { name: 'Reload' }))
    expect(await screen.findByText('These rows may be out of date.')).toBeInTheDocument()
  })
})

describe('signing in again with a second factor', () => {
  const dialogName = { name: 'Your session has ended' }

  /** A form that is half filled when the session ends. */
  async function ended(ui: React.ReactNode = <NoteForm />) {
    const t = setup(ui)
    await t.user.type(await screen.findByLabelText('Title'), 'Groceries')
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await t.dialog()
    return t
  }
  const title = () => screen.getByLabelText('Title')
  const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

  it('asks for the code in the dialog and keeps the page', async () => {
    const t = await ended()
    await t.password()
    const code = await screen.findByLabelText('Authentication code')
    expect(code).toHaveAttribute('autocomplete', 'one-time-code')
    expect(code).toHaveFocus()
    expect(screen.getByRole('dialog', dialogName)).toContainElement(code)
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()

    await t.user.keyboard('123 456{Enter}')
    await gone()
    expect(t.s.proofs).toEqual(['{"code":"123456"}'])
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()
    expect(t.toasts()).toEqual([NOT_DONE])
  })

  it('takes a recovery code', async () => {
    const t = await ended()
    await t.password()
    await t.user.click(await screen.findByRole('button', { name: 'Use a recovery code' }))
    expect(screen.getByLabelText('Recovery code')).toHaveFocus()
    await t.user.keyboard('abcd-efgh{Enter}')
    await gone()
    expect(t.s.proofs).toEqual(['{"recovery_code":"abcd-efgh"}'])
    expect(title()).toHaveValue('Groceries')
  })

  it.each([
    ['a wrong code', 422, 'invalid_code', 'that code did not work'],
    ['too many tries', 429, 'rate_limited', 'too many attempts, wait and try again'],
  ])('stays for another try after %s', async (_, status, code, detail) => {
    const t = await ended()
    await t.password()
    await screen.findByLabelText('Authentication code')
    t.s.codes.push([status, { code, detail }])
    await t.user.keyboard('000000{Enter}')
    expect(await screen.findByText(detail)).toBeInTheDocument()
    expect(title()).toHaveValue('Groceries')
    await t.user.clear(screen.getByLabelText('Authentication code'))
    await t.user.type(screen.getByLabelText('Authentication code'), '123456{Enter}')
    await gone()
    expect(title()).toHaveValue('Groceries')
  })

  it('goes back to the password when the half sign-in expired', async () => {
    const t = await ended()
    await t.password()
    await screen.findByLabelText('Authentication code')
    t.s.codes.push([401, { code: 'unauthenticated', detail: 'sign in required' }])
    await t.user.keyboard('123456{Enter}')
    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByText('sign in required')).toBeInTheDocument()
    expect(title()).toHaveValue('Groceries')
    await t.password()
    await t.user.type(await screen.findByLabelText('Authentication code'), '123456{Enter}')
    await gone()
    expect(title()).toHaveValue('Groceries')
  })

  it('keeps the page when the person starts over', async () => {
    const t = await ended()
    await t.password()
    await t.user.click(await screen.findByRole('button', { name: 'Start over' }))
    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    await waitFor(() => expect(t.qc.getQueryData<{ authenticated: boolean }>(['session'])?.authenticated).toBe(false))
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()
  })

  it('does not keep the page for another account', async () => {
    const t = await ended()
    await t.password('bob')
    await waitFor(() => expect(screen.queryByLabelText('Title')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(t.navigate).toHaveBeenCalledWith('/sign-in', { replace: true }))
  })

  it('leaves for the sign-in page when the person signs out instead', async () => {
    const t = await ended()
    await t.password()
    await screen.findByLabelText('Authentication code')
    await t.user.click(screen.getByRole('button', { name: 'Sign out instead' }))
    await waitFor(() => expect(screen.queryByLabelText('Title')).not.toBeInTheDocument())
    expect(t.navigate).toHaveBeenCalledWith('/sign-in')
  })

  it('asks for the code on return when the password was given in another tab', async () => {
    const t = await ended()
    Object.assign(t.s, { user: 'ada', limited: true, twoFactor: true })
    window.dispatchEvent(new Event('focus'))
    const code = await screen.findByLabelText('Authentication code')
    expect(title()).toHaveValue('Groceries')
    await t.user.type(code, '123456{Enter}')
    await gone()
    expect(title()).toHaveValue('Groceries')
  })

  it('asks for the code when a refetch finds only the password given', async () => {
    const t = setup(<NoteForm />)
    await t.user.type(await screen.findByLabelText('Title'), 'Groceries')
    Object.assign(t.s, { limited: true, twoFactor: true })
    await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    const code = await screen.findByLabelText('Authentication code')
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()
    await t.user.type(code, '123456{Enter}')
    await gone()
    expect(title()).toHaveValue('Groceries')
  })

  it.each(['this tab', 'another tab'])('closes the dialog when the code is given in %s', async (where) => {
    const t = await ended()
    await t.password()
    await screen.findByLabelText('Authentication code')
    if (where === 'this tab') await t.user.keyboard('123456{Enter}')
    else {
      t.s.limited = false
      await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    }
    await gone()
  })

  it('does not ask a second question for a change that is sent meanwhile', async () => {
    let send = () => {}
    function Automatic() {
      const client = useClient()
      const save = useAppMutation({ mutationFn: () => client.request('/notes', { method: 'PUT' }) })
      send = () => save.mutate()
      return <NoteForm />
    }
    const t = await ended(<Automatic />)
    await t.password()
    await screen.findByLabelText('Authentication code')
    await act(async () => send())
    await waitFor(() => expect(t.s.changes).toContain('PUT /notes'))
    // The refusal is answered after the request is seen; give it time to be said.
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).not.toBeInTheDocument()
    expect(t.toasts()).toEqual([])
  })

  /** A dialog of the application's own, with what it shows while the session has ended. */
  function OwnDialog({ children }: { children: React.ReactNode }) {
    return useAuth().expired ? (
      <div role="dialog" aria-label="Your session has ended">
        {children}
      </div>
    ) : null
  }

  /** A password step by hand, which knows nothing of a second one. */
  function PasswordOnly({ onSecond }: { onSecond?: () => void }) {
    const { adapter, store } = useAuth()
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const now = await adapter.signIn(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>)
          store(now)
          if (now.limited) onSecond?.()
        }}
      >
        <input name="username" aria-label="Username" />
        <input name="password" aria-label="Password" type="password" />
        <button type="submit">Sign in</button>
      </form>
    )
  }

  function WithLoginForm({ onStep }: { onStep?: () => void }) {
    const form = useLoginForm({ fresh: true })
    React.useEffect(() => {
      if (form.step !== 'password') onStep?.()
    }, [form.step, onStep])
    return <LoginForm form={form} />
  }

  /** The hook and its password step, with nothing for the code. */
  function PasswordStepOnly() {
    return <PasswordStep form={useLoginForm({ fresh: true })} />
  }

  /** A form by hand that takes only the other ways to sign in from the hook. */
  function HookForProviders() {
    const { providers } = useLoginForm({ fresh: true })
    return (
      <>
        <PasswordOnly />
        {providers.map((p) => (
          <a key={p.id} href={p.href}>
            {p.label}
          </a>
        ))}
      </>
    )
  }

  /** Every step, drawn without LoginForm. */
  function OwnSteps() {
    const form = useLoginForm({ fresh: true })
    return form.step === 'password' ? <PasswordStep form={form} /> : <TwoFactorForm form={form} />
  }

  /** The code step comes late, as a part that is loaded on demand does. */
  function FormAfterPassword() {
    const [second, setSecond] = React.useState(false)
    return second ? <WithLoginForm /> : <PasswordOnly onSecond={() => setTimeout(() => setSecond(true), 20)} />
  }

  /** LoginForm is there for the password, and a code input of its own takes its place. */
  function FormForPasswordOnly() {
    const [code, setCode] = React.useState(false)
    const next = React.useCallback(() => setCode(true), [])
    return code ? <input aria-label="My code" /> : <WithLoginForm onStep={next} />
  }

  async function endedWith(dialog: React.ReactNode, beside?: React.ReactNode) {
    const t = setup(<NoteForm />, { expiredDialog: <OwnDialog>{dialog}</OwnDialog>, beside })
    await t.user.type(await screen.findByLabelText('Title'), 'Groceries')
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await t.dialog()
    return t
  }
  async function left(t: Awaited<ReturnType<typeof endedWith>>) {
    await waitFor(() => expect(t.navigate).toHaveBeenCalledWith('/sign-in', { replace: true }))
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }

  it('keeps the page for a dialog of its own with LoginForm', async () => {
    const t = await endedWith(<WithLoginForm />)
    await t.password()
    await t.user.type(await screen.findByLabelText('Authentication code'), '123456{Enter}')
    await gone()
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()
  })

  it.each([
    ['without LoginForm', <PasswordOnly key="d" />, undefined],
    ['without LoginForm, although one is elsewhere on the page', <PasswordOnly key="d" />, <WithLoginForm key="b" />],
    ['with useLoginForm and only its password step', <PasswordStepOnly key="d" />, undefined],
    ['with useLoginForm only for the other ways to sign in', <HookForProviders key="d" />, undefined],
    ['that draws the steps itself', <OwnSteps key="d" />, undefined],
    ['with a LoginForm that comes only after the password', <FormAfterPassword key="d" />, undefined],
    ['with a LoginForm that goes away at the code', <FormForPasswordOnly key="d" />, undefined],
  ])('leaves for the sign-in page from a dialog %s', async (_, dialog, beside) => {
    const t = await endedWith(dialog, beside)
    await t.password()
    await left(t)
  })

  it('leaves a dialog without LoginForm open when the password was given in another tab', async () => {
    const t = await endedWith(<PasswordOnly />)
    Object.assign(t.s, { user: 'ada', limited: true, twoFactor: true })
    const me = vi.spyOn(t.s, 'answer')
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(me).toHaveBeenCalled())
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(screen.getByRole('dialog', dialogName)).toBeInTheDocument()
    expect(title()).toHaveValue('Groceries')
    expect(t.navigate).not.toHaveBeenCalled()
  })
})

describe('around the session dialog', () => {
  const sleep = () => act(() => new Promise((r) => setTimeout(r, 50)))
  const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

  /** A list on screen, and how often it was asked for. */
  function List() {
    const client = useClient()
    useQuery({ queryKey: ['list'], queryFn: () => client.request('/list') })
    return <NoteForm />
  }
  async function ended(ui: React.ReactNode = <List />, o?: Parameters<typeof setup>[1]) {
    const t = setup(ui, o)
    const asked = vi.spyOn(t.s, 'answer')
    const lists = () => asked.mock.calls.filter((c) => c[1] === '/list').length
    await t.user.type(await screen.findByLabelText('Title'), 'Groceries')
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Save' }))
    await t.dialog()
    return { ...t, lists }
  }

  it('asks nothing for a change that was sent at the code and answered after it', async () => {
    let send = () => {}
    function Automatic() {
      const client = useClient()
      const save = useAppMutation({ mutationFn: () => client.request('/notes', { method: 'PUT' }) })
      send = () => save.mutate()
      return <NoteForm />
    }
    const t = await ended(<Automatic />)
    await t.password()
    await screen.findByLabelText('Authentication code')
    let answer = () => {}
    t.s.slow = { to: 'PUT /notes', until: new Promise<void>((r) => (answer = r)) }
    await act(async () => send())
    await waitFor(() => expect(t.s.changes).toContain('PUT /notes'))
    await t.user.keyboard('123456{Enter}')
    await gone()
    await act(async () => answer())
    await waitFor(() => expect(t.toasts()).toContain('the second factor is pending'))
    expect(screen.queryByRole('dialog', { name: 'Confirm it is you' })).not.toBeInTheDocument()
  })

  it.each(['with the password', 'with a code', 'in another tab', 'after a refetch found nobody'])('asks for a list once after signing in %s', async (how) => {
    const t = how === 'after a refetch found nobody' ? await (async () => {
      const t = await ended()
      await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
      return t
    })() : await ended()
    await sleep()
    const before = t.lists()
    if (how === 'with a code') {
      await t.password()
      await t.user.type(await screen.findByLabelText('Authentication code'), '123456{Enter}')
    } else if (how === 'in another tab') {
      t.s.user = 'ada'
      window.dispatchEvent(new Event('focus'))
    } else await t.signIn()
    await gone()
    await sleep()
    expect(t.lists() - before).toBe(1)
  })

  /** A dialog of the application's own that puts in a form of its own for every step. */
  function NewFormPerStep() {
    const [at, setAt] = React.useState('password')
    const Part = () => {
      const form = useLoginForm()
      React.useEffect(() => setAt(form.step), [form.step])
      return <LoginForm form={form} />
    }
    const Stable = React.useRef(Part).current
    return useAuth().expired ? (
      <div role="dialog" aria-label="Your session has ended">
        <Stable key={at} />
      </div>
    ) : null
  }

  it('starts a new useLoginForm at the code when only that is owed', async () => {
    const t = await ended(<List />, { expiredDialog: <NewFormPerStep /> })
    t.s.next = 'ada'
    t.s.twoFactor = true
    // By the element: the dialog's form is replaced as it goes.
    await t.user.type(screen.getByLabelText('Username'), 'ada')
    await t.user.type(screen.getByLabelText('Password'), 'pw{Enter}')
    await sleep()
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    await t.user.type(screen.getByLabelText('Authentication code'), '123456{Enter}')
    await gone()
  })

  it.each(['with the password', 'with a code'])('gives the focus back to the button that was busy, after signing in %s', async (how) => {
    const t = await ended()
    if (how === 'with a code') {
      await t.password()
      await t.user.type(await screen.findByLabelText('Authentication code'), '123456{Enter}')
    } else await t.signIn()
    await gone()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus())
  })

  it('goes on to the code in a dialog of its own without fresh, after the password in another tab', async () => {
    function NotFresh() {
      return <LoginForm form={useLoginForm()} />
    }
    function Own() {
      return useAuth().expired ? (
        <div role="dialog" aria-label="Your session has ended">
          <NotFresh />
        </div>
      ) : null
    }
    const t = await ended(<List />, { expiredDialog: <Own /> })
    Object.assign(t.s, { user: 'ada', limited: true, twoFactor: true })
    window.dispatchEvent(new Event('focus'))
    expect(await screen.findByLabelText('Authentication code')).toBeInTheDocument()
  })

  it('keeps the focus in the dialog on a click beside it', async () => {
    const t = await ended()
    const user = screen.getByLabelText('Username')
    expect(user).toHaveFocus()
    await t.user.click(document.querySelector<HTMLElement>('[data-part=overlay]')!)
    expect(user).toHaveFocus()
  })

  /** A dialog of the application's own, with a form that sends a change once signed in. */
  function ownDialog(send: () => void) {
    function Form() {
      return <LoginForm form={useLoginForm({ onDone: send })} />
    }
    return function Own() {
      return useAuth().expired ? (
        <div role="dialog" aria-label="Your session has ended">
          <Form />
        </div>
      ) : null
    }
  }

  /** A page that saves by itself, and how to make it. */
  function saver() {
    const handle = { send: () => {} }
    function Saver() {
      const client = useClient()
      const save = useAppMutation({ mutationFn: () => client.request('/notes', { method: 'PUT' }) })
      handle.send = () => save.mutate()
      return null
    }
    return { handle, Saver }
  }

  it.each([
    ['a password, after a refetch found nobody', 'reauth_required', false],
    ['a code, after the second factor', 'mfa_required', true],
  ])('asks for %s when a change sent in onDone needs it', async (_, code, twoFactor) => {
    const { handle, Saver } = saver()
    const Own = ownDialog(() => handle.send())
    // No list beside it: the server's answer is for the change.
    const t = await ended(
      <>
        <NoteForm />
        <Saver />
      </>,
      { expiredDialog: <Own /> },
    )
    await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    t.s.answers.push([401, { code, detail: 'sign in again for this' }])
    if (twoFactor) {
      await t.password()
      await t.user.type(await screen.findByLabelText('Authentication code'), '123456{Enter}')
    } else {
      t.s.next = 'ada'
      await t.user.type(screen.getByLabelText('Username'), 'ada')
      await t.user.type(screen.getByLabelText('Password'), 'pw{Enter}')
    }
    expect(await screen.findByRole('dialog', { name: 'Confirm it is you' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Your session has ended' })).not.toBeInTheDocument()
  })

  it('reads a refused list again when the session names no user', async () => {
    const t = setup(<List />)
    t.s.nameless = true
    const asked = vi.spyOn(t.s, 'answer')
    const lists = () => asked.mock.calls.filter((c) => c[1] === '/list').length
    await screen.findByLabelText('Title')
    t.s.end()
    await act(() => t.qc.refetchQueries({ queryKey: ['session'] }))
    await t.dialog()
    await act(() => t.qc.refetchQueries({ queryKey: ['list'] }))
    const before = lists()
    await t.signIn()
    await sleep()
    expect(lists() - before).toBe(1)
  })

  it('gives the focus back to the field, not to a button that left it there', async () => {
    const { handle, Saver } = saver()
    const t = setup(
      <>
        <textarea aria-label="Notes" />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => handle.send()}>
          Bold
        </button>
        <Saver />
      </>,
    )
    const notes = await screen.findByLabelText('Notes')
    await t.user.click(notes)
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Bold' }))
    await t.signIn()
    await waitFor(() => expect(notes).toHaveFocus())
  })

  it('gives the focus back to the field, not to a button that was only touched', async () => {
    const { handle, Saver } = saver()
    const t = setup(
      <>
        <textarea aria-label="Notes" />
        <button type="button">Archive</button>
        <Saver />
      </>,
    )
    const notes = await screen.findByLabelText('Notes')
    await t.user.click(notes)
    // A finger that scrolls, started on the button: no press and no focus.
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Archive' }))
    t.s.end()
    await act(async () => handle.send())
    await t.signIn()
    await waitFor(() => expect(notes).toHaveFocus())
  })

  it('gives the focus to the next row when the row of the button is gone', async () => {
    const { handle, Saver } = saver()
    let remove = () => {}
    function Rows() {
      const [rows, setRows] = React.useState(['first', 'second'])
      remove = () => setRows(['second'])
      return (
        <ul>
          {rows.map((row) => (
            <li key={row}>
              {row}
              <button
                type="button"
                onClick={(e) => {
                  // As when a button is busy, or in Safari, which does not focus a pressed one.
                  e.currentTarget.blur()
                  handle.send()
                }}
              >
                Delete {row}
              </button>
            </li>
          ))}
        </ul>
      )
    }
    const t = setup(
      <>
        <Rows />
        <Saver />
      </>,
    )
    await screen.findByRole('list')
    t.s.end()
    await t.user.click(screen.getByRole('button', { name: 'Delete first' }))
    await t.dialog()
    act(() => remove())
    await t.signIn()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete second' })).toHaveFocus())
  })

  it.each(['after a wrong password here', 'after "Start over"'])('goes on to the code without the old error, %s and the password in another tab', async (how) => {
    function Form() {
      return <LoginForm form={useLoginForm()} />
    }
    function Own() {
      return useAuth().expired ? (
        <div role="dialog" aria-label="Your session has ended">
          <Form />
        </div>
      ) : null
    }
    const t = await ended(<List />, { expiredDialog: <Own /> })
    const elsewhere = () => {
      Object.assign(t.s, { user: 'ada', limited: true, twoFactor: true })
      window.dispatchEvent(new Event('focus'))
    }
    if (how === 'after "Start over"') {
      await t.password()
      await t.user.click(await screen.findByRole('button', { name: 'Start over' }))
      expect(await screen.findByLabelText('Password')).toBeInTheDocument()
      await sleep()
    } else {
      t.s.logins.push([401, { code: 'invalid_credentials', detail: 'wrong password' }])
      await t.user.type(screen.getByLabelText('Username'), 'ada')
      await t.user.type(screen.getByLabelText('Password'), 'no{Enter}')
      expect(await screen.findByText('wrong password')).toBeInTheDocument()
    }
    elsewhere()
    expect(await screen.findByLabelText('Authentication code')).toBeInTheDocument()
    // In the dialog: the page shows its own refusals beside one of your own.
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
  })

  it('takes a refusal for a second factor only while the sign-in is not complete', async () => {
    const t = await ended()
    await t.password()
    await screen.findByLabelText('Authentication code')
    const refusal = () => new ApiError(401, 'mfa_required', 'the second factor is pending')
    // Inside act nothing is drawn in between, as for a change that onDone sends.
    act(() => {
      expect(claimLapse(refusal())).toBeDefined()
      t.qc.setQueryData<{ limited: boolean }>(['session'], (me) => ({ ...me!, limited: false }))
      expect(claimLapse(refusal())).toBeUndefined()
    })
  })

  /** A dialog of the application's own, which also shows what the form keeps about the fields. */
  function OwnForm({ error }: { error?: string }) {
    const form = useLoginForm({ error })
    return (
      <>
        <LoginForm form={form} />
        <output aria-label="Field errors">{Object.keys(form.fields).join()}</output>
      </>
    )
  }
  function Lapsed({ children }: { children: React.ReactNode }) {
    return useAuth().expired ? (
      <div role="dialog" aria-label="Your session has ended">
        {children}
      </div>
    ) : null
  }
  const passwordElsewhere = (t: Awaited<ReturnType<typeof ended>>) => {
    Object.assign(t.s, { user: 'ada', limited: true, twoFactor: true })
    window.dispatchEvent(new Event('focus'))
    return screen.findByLabelText('Authentication code')
  }

  it('keeps the error a form started with when the password is given in another tab', async () => {
    const t = await ended(<List />, {
      expiredDialog: (
        <Lapsed>
          <OwnForm error="single sign-on failed" />
        </Lapsed>
      ),
    })
    await passwordElsewhere(t)
    expect(within(screen.getByRole('dialog')).getByText('single sign-on failed')).toBeInTheDocument()
  })

  it('forgets the field errors of the password step when the password is given in another tab', async () => {
    const t = await ended(<List />, {
      expiredDialog: (
        <Lapsed>
          <OwnForm />
        </Lapsed>
      ),
    })
    const fields = () => screen.getByRole('status', { name: 'Field errors' })
    await t.user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(fields()).toHaveTextContent('username,password')
    await passwordElsewhere(t)
    expect(fields()).toBeEmptyDOMElement()
  })
})
