import * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { AuthProvider, BootstrapPage, LoginPage, PasswordForm, TOTPEnrollment } from '../auth/index.js'
import { ConfirmDialog, Dialog, DialogContent } from '../components/dialog.js'
import { CredentialForm, restCredentials } from '../credentials/index.js'
import { AccessProvider } from '../permissions/index.js'
import { TokenForm } from '../tokens/index.js'
import { UserForm } from '../users/index.js'
import { WebhookDialog } from '../webhooks/index.js'
import { serverSubmit, useAppForm } from './index.js'

/** Until the frame in which the focus is moved has passed. */
const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 20))))

/** A promise that is answered by hand. */
function later<T = void>() {
  let answer!: (value: T) => void
  let refuse!: (e: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    answer = yes
    refuse = no
  })
  return { promise, answer: (v: T) => act(async () => answer(v)), refuse: (e: unknown) => act(async () => refuse(e)) }
}

const refused = (...fields: string[]) => new ApiError(422, 'validation_failed', 'Not valid', { fields: fields.map((field) => ({ field, message: `${field} is wrong` })) })

interface Props {
  check?: () => Promise<unknown>
  send?: () => Promise<unknown>
  whole?: string
}

/** The validators are listed against the order of the fields. */
function Demo({ check, send, whole }: Props) {
  const form = useAppForm({
    defaultValues: { first: '', second: '' },
    ...(send ? serverSubmit(send, ['first', 'second']) : { canSubmitWhenInvalid: true }),
    ...(check && { validators: { onSubmitAsync: async () => (await check()) as undefined } }),
    ...(whole && { validators: { onSubmit: () => whole } }),
  })
  const needed = (name: string) => (send || check || whole ? undefined : { onSubmit: ({ value }: { value: string }) => (value ? undefined : `${name} is needed`) })
  return (
    <form.AppForm>
      <form.FormRoot aria-label="Demo">
        <form.FormErrors />
        <form.AppField name="first" validators={needed('First')}>
          {(f) => <f.TextField label="First" />}
        </form.AppField>
        <form.AppField name="second" validators={needed('Second')}>
          {(f) => <f.TextField label="Second" />}
        </form.AppField>
        <input aria-label="Elsewhere" />
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

const save = () => screen.getByRole('button', { name: 'Save' })
const field = (name: string) => screen.getByLabelText(name)

describe('a send that FormRoot refuses', () => {
  it('moves the focus to the first wrong field of the page', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    await user.click(save())
    await frame()
    expect(field('First')).toHaveFocus()
    await user.type(field('First'), 'x')
    await user.click(save())
    await frame()
    expect(field('Second')).toHaveFocus()
  })

  it('does so from Enter in a field', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    await user.type(field('Second'), '{Enter}')
    await frame()
    expect(field('First')).toHaveFocus()
  })

  it('waits for a slow validator', async () => {
    const user = userEvent.setup()
    const check = later<unknown>()
    render(<Demo check={() => check.promise} />)
    await user.click(save())
    await frame()
    expect(field('First')).not.toHaveFocus()
    await check.answer({ fields: { second: 'Taken' } })
    await frame()
    expect(field('Second')).toHaveFocus()
    expect(field('Second')).toHaveAccessibleDescription('Taken')
  })

  it('moves to the field the server refuses', async () => {
    const user = userEvent.setup()
    render(<Demo send={async () => Promise.reject(refused('body.second'))} />)
    await user.click(save())
    await frame()
    expect(field('Second')).toHaveFocus()
  })

  it.each([
    ['types elsewhere', (user: ReturnType<typeof userEvent.setup>) => user.type(field('Elsewhere'), 'x'), () => field('Elsewhere')],
    ['presses elsewhere', (user: ReturnType<typeof userEvent.setup>) => user.click(document.body), () => document.body],
    ['moves the focus without a key, as a screen reader does', async () => act(() => field('Elsewhere').focus()), () => field('Elsewhere')],
    ['goes on in the same field', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('more'), () => field('Elsewhere')],
  ] as const)('leaves a reader who %s during a slow check', async (how, moveOn, where) => {
    const user = userEvent.setup()
    const sent = later()
    render(<Demo send={() => sent.promise} />)
    if (how === 'goes on in the same field') await user.type(field('Elsewhere'), '{Enter}')
    else await user.click(save())
    await moveOn(user)
    await sent.refuse(refused('body.first'))
    await frame()
    expect(field('First')).toHaveAttribute('aria-invalid', 'true')
    expect(where()).toHaveFocus()
  })

  it('takes a key pressed alone as nothing', async () => {
    const user = userEvent.setup()
    const sent = later()
    render(<Demo send={() => sent.promise} />)
    await user.click(save())
    await user.keyboard('{Control}{Shift}')
    await sent.refuse(refused('body.first'))
    await frame()
    expect(field('First')).toHaveFocus()
  })

  it('leaves the focus where it is when no field is wrong, and says why', async () => {
    const user = userEvent.setup()
    render(<Demo whole="The two do not match" />)
    await user.type(field('Elsewhere'), '{Enter}')
    await frame()
    expect(screen.getByRole('alert')).toHaveTextContent('The two do not match')
    expect(field('Elsewhere')).toHaveFocus()
  })

  it('does not move it after a send that is accepted', async () => {
    const user = userEvent.setup()
    render(<Demo send={async () => {}} />)
    await user.type(field('Elsewhere'), '{Enter}')
    await frame()
    expect(field('Elsewhere')).toHaveFocus()
  })

  it('never moves it for a check while typing', async () => {
    const user = userEvent.setup()
    function Typing() {
      const form = useAppForm({ defaultValues: { first: '', second: 'ab' } })
      const short = { onChange: ({ value }: { value: string }) => (value.length > 1 ? undefined : 'Too short') }
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="first" validators={short}>
              {(f) => <f.TextField label="First" />}
            </form.AppField>
            <form.AppField name="second" validators={short}>
              {(f) => <f.TextField label="Second" />}
            </form.AppField>
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Typing />)
    await user.type(field('First'), 'x')
    await user.type(field('Second'), '{Backspace}')
    await frame()
    expect(field('First')).toHaveAttribute('aria-invalid', 'true')
    expect(field('Second')).toHaveFocus()
  })

  it('works in a dialog', async () => {
    const user = userEvent.setup()
    render(
      <Dialog open>
        <DialogContent title="New">
          <Demo />
        </DialogContent>
      </Dialog>,
    )
    await user.click(save())
    await frame()
    expect(field('First')).toHaveFocus()
  })

  it('moves it after a dialog that the send opened to confirm', async () => {
    const user = userEvent.setup()
    function Confirmed() {
      const [ask, setAsk] = React.useState<ReturnType<typeof later>>()
      return (
        <>
          <Demo
            send={async () => {
              const sure = later<unknown>()
              setAsk(sure)
              await sure.promise
              throw refused('body.second')
            }}
          />
          <ConfirmDialog open={!!ask} onOpenChange={() => setAsk(undefined)} title="Sure?" confirmLabel="Yes" onConfirm={() => void ask?.answer(undefined)} />
        </>
      )
    }
    render(<Confirmed />)
    await user.click(save())
    await user.click(await screen.findByRole('button', { name: 'Yes' }))
    await frame()
    expect(field('Second')).toHaveFocus()
  })
})

/** The library's own forms do the same, FormRoot or not. */
describe("a send that a form of the library refuses", () => {
  const me = { authenticated: true, limited: false, user: { id: 'u', username: 'ada', name: 'Ada' }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }
  function show(ui: React.ReactNode, routes: Record<string, [number, unknown]> = {}) {
    const all: Record<string, [number, unknown]> = { 'GET /auth/me': [200, me], 'GET /setup': [200, { required: true }], 'GET /access': [200, { roles: [], permissions: [] }], 'GET /webhooks/event-types': [200, []], 'GET /features': [200, { name: 'S', version: '1', features: {} }], ...routes }
    const client = createClient({
      fetch: async (input, init) => {
        const [status, body] = all[`${init?.method ?? 'GET'} ${String(input).replace('/api/v1', '')}`] ?? [404, { code: 'not_found', title: 'None' }]
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': status < 400 ? 'application/json' : 'application/problem+json' } })
      },
    })
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiProvider client={client}>
          <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
            <AuthProvider>{ui}</AuthProvider>
          </AccessProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    return userEvent.setup()
  }
  const no = (field: string): [number, unknown] => [422, { code: 'validation_failed', title: 'Not valid', errors: [{ field: `body.${field}`, message: 'refused' }] }]
  const press = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await screen.findByRole('button', { name }))
  }
  // The server answers when it answers, so the focus is waited for.
  const focused = (name: string) => waitFor(() => expect(field(name)).toHaveFocus())

  it('TokenForm', async () => {
    const user = show(<TokenForm onIssued={vi.fn()} onClose={vi.fn()} />)
    await press(user, 'Create token')
    await focused('Name *')
  })

  it('UserForm', async () => {
    const user = show(<UserForm onClose={vi.fn()} />)
    await press(user, 'Create user')
    await focused('Username *')
  })

  it('WebhookDialog', async () => {
    const user = show(<WebhookDialog onClose={vi.fn()} onCreated={vi.fn()} />)
    await press(user, 'Create webhook')
    await focused('Name *')
  })

  it('CredentialForm, before and after the server', async () => {
    const provider = { id: 'p', label: 'P', fields: [{ name: 'host', label: 'Host', type: 'text' as const }] }
    const source = { ...restCredentials(createClient(), '/credentials'), create: async () => Promise.reject(refused('body.host')) }
    const user = show(<CredentialForm source={source} provider={provider} onSaved={vi.fn()} onCancel={vi.fn()} />)
    await press(user, 'Add credential')
    await focused('Name *')
    await user.type(field('Name *'), 'x')
    await press(user, 'Add credential')
    await focused('Host')
  })

  it('PasswordForm, before and after the server', async () => {
    const user = show(<PasswordForm />, { 'PUT /auth/password': no('new_password'), 'POST /auth/password': no('new_password') })
    await press(user, 'Change password')
    await focused('Current password')
    await user.type(field('Current password'), 'old')
    await user.type(field('New password'), 'long enough here')
    await user.type(field('Repeat the new password'), 'long enough here')
    await press(user, 'Change password')
    await focused('New password')
  })

  it('LoginPage', async () => {
    const user = show(<LoginPage />, { 'GET /auth/me': [200, { ...me, authenticated: false, user: null }], 'GET /setup': [200, { required: false }] })
    await user.click(await screen.findByLabelText('Password'))
    await user.type(field('Username'), 'ada')
    await press(user, 'Sign in')
    await focused('Password')
  })

  it('BootstrapPage', async () => {
    const user = show(<BootstrapPage token="t" />)
    await press(user, 'Create administrator')
    await focused('Username *')
  })

  it('TOTPEnrollment', async () => {
    const user = show(<TOTPEnrollment enrollment={{ secret: 'ABCDEFGH', otpauth_uri: 'otpauth://totp/x' }} onEnabled={vi.fn()} onCancel={vi.fn()} />)
    await user.type(await screen.findByLabelText('Code from the app'), '123456')
    await press(user, 'Turn on')
    await focused('Code from the app')
  })
})
