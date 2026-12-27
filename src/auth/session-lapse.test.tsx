import * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient, errorMessage, useAppMutation, useClient } from '../api/index.js'
import { ConfirmDialog } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { useAppForm, serverSubmit } from '../forms/index.js'
import { FileDropzone, useFileUpload } from '../inputs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { toast } from '../notifications/index.js'
import { SectionForm, SettingsTextField, useSettings } from '../settings/index.js'
import { AuthGuard, AuthProvider, SessionExpiredDialog, type AuthProviderProps } from './index.js'

const REFUSED = 'sign in or send an API token'
type Answer = [status: number, body?: unknown]

/** A server with one session, which can be ended. */
function server() {
  const s = {
    user: 'ada' as string | undefined,
    /** Who the next sign-in is. */
    next: 'ada',
    /** Answers to changes of a signed-in user, first one first. */
    answers: [] as Answer[],
    changes: [] as string[],
    end: () => void (s.user = undefined),
    answer(method: string, path: string): Answer {
      const me = () => ({ authenticated: !!s.user, limited: false, user: s.user ? { id: s.user, username: s.user, name: s.user } : null, roles: [], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: s.user ? `t-${s.user}` : 'visitor', providers: [] })
      if (path === '/auth/me') return [200, me()]
      if (path === '/features') return [200, { name: 'App', version: '1', features: {} }]
      if (path === '/auth/login') {
        s.user = s.next
        return [200, me()]
      }
      if (path === '/auth/logout') {
        s.end()
        return [204]
      }
      if (method !== 'GET') s.changes.push(`${method} ${path}`)
      if (path === '/settings/general') return s.user && method === 'GET' ? [200, { title: 'Old' }] : [401, { code: 'unauthenticated', detail: REFUSED }]
      if (!s.user) return [401, { code: 'unauthenticated', detail: REFUSED }]
      return s.answers.shift() ?? [200, {}]
    },
  }
  return s
}

function setup(ui: React.ReactNode, o: Pick<AuthProviderProps, 'expiredDialog'> & { beside?: React.ReactNode; unguarded?: boolean } = {}) {
  const s = server()
  const client = createClient({
    fetch: async (input, init) => {
      const [status, body] = s.answer(init?.method ?? 'GET', String(input).replace('/api/v1', ''))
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
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ApiProvider client={client}>
        <NavigationProvider adapter={{ ...browserNavigation, navigate: vi.fn() }}>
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
    user,
    toasts: () => toasts.mock.calls.map((c) => c[0]),
    dialog: () => screen.findByRole('dialog', { name: 'Your session has ended' }),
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
    expect(t.toasts()).toEqual([])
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
    expect(t.toasts()).toEqual(['You may not add notes'])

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
    expect(t.toasts()).toEqual([])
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
    expect(t.toasts()).toEqual([])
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
  it('asks to sign in again, and then only says that it was not uploaded', async () => {
    const t = setup(<Upload />)
    const input = await screen.findByLabelText('Choose a file…', { selector: 'input' })
    t.s.end()
    await t.user.upload(input, new File(['x'], 'note.txt'))
    await t.dialog()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    await t.signIn()
    expect(await screen.findByText('Not uploaded. Try again.')).toBeInTheDocument()
    expect(screen.queryByText(REFUSED)).not.toBeInTheDocument()
    expect(t.s.changes).toEqual(['POST /files'])
  })
})
