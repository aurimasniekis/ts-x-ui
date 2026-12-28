import * as React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, LoginPage } from '../auth/index.js'
import { CheckboxGroup, RadioGroup, Slider } from '../components/choice.js'
import { Field } from '../components/field.js'
import { DateRangeInput, KeyValueEditor, RetentionPolicyInput, SecretInput, type KeyValue } from '../inputs/index.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { UserForm } from '../users/index.js'
import { LoginForm, useLoginForm } from '../auth/index.js'
import { SchemaForm, serverSubmit, useAppForm, type Schema } from './index.js'

/** Until the frames in which the focus is moved have passed. */
const frames = () => act(() => new Promise<void>((done) => setTimeout(done, 300)))

const refused = (field: string) => new ApiError(422, 'validation_failed', 'Not valid', { fields: [{ field, message: `${field} is wrong` }] })

const options = [
  { value: 'mail', label: 'Mail', disabled: true },
  { value: 'push', label: 'Push' },
]

interface Values {
  tags: string[]
  env: KeyValue[]
  level: number
  keep: number | null | undefined
  secret: { action: 'keep' }
  plan: string | undefined
}

function Demo({ wrong, values }: { wrong: keyof Values; values?: Partial<Values> }) {
  const form = useAppForm({
    defaultValues: { tags: [], env: [], level: 3, keep: 30, secret: { action: 'keep' }, plan: undefined, ...values } as Values,
    ...serverSubmit(() => Promise.reject(refused(wrong)), [wrong]),
  })
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.AppField name="tags">{(f) => <f.CheckboxGroupField label="Tell by" options={options} />}</form.AppField>
        <form.AppField name="env">{(f) => <f.KeyValueField label="Environment" />}</form.AppField>
        <form.AppField name="level">{(f) => <f.SliderField label="Level" />}</form.AppField>
        <form.AppField name="keep">{(f) => <f.RetentionField label="Retention" />}</form.AppField>
        <form.AppField name="secret">{(f) => <f.SecretField label="Key" stored />}</form.AppField>
        <form.AppField name="plan">{(f) => <f.RadioField label="Plan" options={options} />}</form.AppField>
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

async function send(ui: React.ReactElement) {
  const user = userEvent.setup()
  render(ui)
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await frames()
}

describe('a field of several parts that a send refused', () => {
  it('takes the focus at the first box that can be ticked', async () => {
    await send(<Demo wrong="tags" />)
    const box = screen.getByRole('checkbox', { name: 'Push' })
    expect(box).toHaveFocus()
    expect(box).toHaveAttribute('aria-invalid', 'true')
    expect(box).toHaveAccessibleDescription('tags is wrong')
    expect(screen.getByRole('group', { name: 'Tell by' })).not.toHaveAttribute('aria-describedby')
  })

  it('takes it at the first key', async () => {
    await send(<Demo wrong="env" values={{ env: [{ key: 'A', value: '1' }, { key: 'B', value: '2' }] }} />)
    expect(screen.getByLabelText('Name 1')).toHaveFocus()
    expect(screen.getByLabelText('Name 1')).toHaveAccessibleDescription('env is wrong')
    expect(screen.getByLabelText('Name 2')).not.toHaveAttribute('aria-invalid')
  })

  it('takes it at the button that adds the first key', async () => {
    await send(<Demo wrong="env" />)
    // The label of the field names it, since it has the field's id.
    const add = screen.getByRole('button', { name: 'Environment' })
    expect(add).toHaveFocus()
    expect(add).toHaveAccessibleDescription('env is wrong')
    expect(add).not.toHaveAttribute('aria-invalid')
  })

  it('takes it at the thumb of a slider', async () => {
    await send(<Demo wrong="level" />)
    const thumb = screen.getByRole('slider', { name: 'Level' })
    expect(thumb).toHaveFocus()
    expect(thumb).toHaveAttribute('aria-invalid', 'true')
    expect(thumb).toHaveAccessibleDescription('level is wrong')
  })

  it('takes it at the number of days', async () => {
    await send(<Demo wrong="keep" />)
    const days = screen.getByLabelText('Days to keep')
    expect(days).toHaveFocus()
    expect(days).toHaveAccessibleDescription(expect.stringContaining('keep is wrong'))
  })

  it.each([
    ['plan', {}, 'Plan', 'Push'],
    ['keep', { keep: null }, 'Retention', 'Keep forever'],
  ] as const)('takes it at a radio button, which says the message: %s', async (wrong, values, group, name) => {
    await send(<Demo wrong={wrong} values={values} />)
    const radio = screen.getByRole('radio', { name })
    expect(radio).toHaveFocus()
    expect(radio).toHaveAccessibleDescription(`${wrong} is wrong`)
    expect(screen.getByRole('radiogroup', { name: group })).not.toHaveAttribute('aria-describedby')
  })

  it('takes it at the button of a stored secret', async () => {
    await send(<Demo wrong="secret" />)
    const replace = screen.getByRole('button', { name: 'Replace' })
    expect(replace).toHaveFocus()
    expect(replace).toHaveAccessibleDescription('secret is wrong')
  })
})

it('says the message of a DateRangeInput at both days, not at the group', () => {
  render(<Field label="Period" error="Too long">{(p) => <DateRangeInput {...p} value={{}} onValueChange={() => {}} />}</Field>)
  for (const day of ['From', 'To']) expect(screen.getByLabelText(day)).toHaveAccessibleDescription('Too long')
  expect(screen.getByRole('group')).not.toHaveAttribute('aria-describedby')
})

it('keeps the hint of a field at the group while nothing is wrong', () => {
  render(<Field label="Period" hint="At most a year">{(p) => <DateRangeInput {...p} value={{}} onValueChange={() => {}} />}</Field>)
  expect(screen.getByRole('group')).toHaveAccessibleDescription('At most a year')
  expect(screen.getByLabelText('From')).not.toHaveAttribute('aria-describedby')
})

it('keeps the hint of a radio group at the group while nothing is wrong', () => {
  render(<Field label="Plan" hint="Choose one">{(p) => <RadioGroup {...p} options={options} value="push" onValueChange={() => {}} />}</Field>)
  expect(screen.getByRole('radiogroup')).toHaveAccessibleDescription('Choose one')
  expect(screen.getByRole('radio', { name: 'Push' })).not.toHaveAttribute('aria-describedby')
})

it.each([
  ['has no options', [], false],
  ['has every option disabled', options.map((o) => ({ ...o, disabled: true })), false],
  ['is disabled', options, true],
])('keeps the message at a radio group that %s', (_, choices, disabled) => {
  render(<Field label="Plan" error="Choose one">{(p) => <RadioGroup {...p} options={choices} disabled={disabled} value={undefined} onValueChange={() => {}} />}</Field>)
  expect(screen.getByRole('radiogroup')).toHaveAccessibleDescription('Choose one')
})

it('says at the empty role group of a new user that a role is missing', async () => {
  const fetch = vi.fn((url: RequestInfo | URL) => {
    const me = { authenticated: true, limited: false, user: { id: 'u', username: 'root' }, roles: [], permissions: [], providers: [], csrf_token: 'x' }
    const body = String(url).endsWith('/access') ? { roles: [], permissions: [] } : String(url).endsWith('/auth/me') ? me : {}
    return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }))
  })
  const user = userEvent.setup()
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ApiProvider client={createClient({ fetch })}>
        <AuthProvider>
          <UserForm onClose={() => {}} />
        </AuthProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  await user.type(await screen.findByLabelText(/^Username/), 'ada')
  await user.type(screen.getByLabelText(/^Password/), 'a long enough password')
  await user.click(screen.getByRole('button', { name: 'Create user' }))
  await frames()
  const group = screen.getByRole('radiogroup', { name: 'Role' })
  expect(group).toHaveFocus()
  expect(group).toHaveAccessibleDescription('Choose a role')
})

/** A form of an application: every send is refused. */
function Refused({ children }: { children: React.ReactNode }) {
  const watch = useWatchSend()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        watch(e.currentTarget)(true)
      }}
    >
      {children}
      <button type="submit">Save</button>
    </form>
  )
}

it('passes over a data-tsxui-wrong that is false', async () => {
  await send(
    <Refused>
      <button type="button" data-tsxui-wrong={false}>
        Right
      </button>
      <input aria-label="Wrong" aria-invalid="true" />
    </Refused>,
  )
  expect(screen.getByLabelText('Wrong')).toHaveFocus()
})

const schema: Schema = {
  type: 'object',
  properties: {
    tell: { type: 'array', title: 'Tell by', items: { type: 'string', enum: ['mail', 'push'] } },
    steps: { type: 'array', title: 'Steps', maxItems: 1, items: { type: 'object', title: 'step', properties: { run: { type: 'string' } } } },
  },
}
const schemaForm = (value: object, errors: Record<string, string>, disabled?: boolean) => <SchemaForm schema={schema} value={value} errors={errors} disabled={disabled} onChange={() => {}} />

describe('a SchemaForm that a send refused', () => {
  it('takes the focus at the first of its choices', async () => {
    await send(<Refused>{schemaForm({}, { tell: 'Choose one' })}</Refused>)
    const box = screen.getByRole('checkbox', { name: 'mail' })
    expect(box).toHaveFocus()
    expect(box).toHaveAccessibleDescription('Choose one')
  })

  it('takes it at the button that adds to a list, without an alert', async () => {
    await send(<Refused>{schemaForm({}, { steps: 'Add one' })}</Refused>)
    const add = screen.getByRole('button', { name: 'Add step' })
    expect(add).toHaveFocus()
    expect(add).toHaveAccessibleDescription('Add one')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([
    ['full', false],
    ['disabled', true],
  ])('announces the message of a list that is %s', (_, disabled) => {
    render(schemaForm({ steps: [{}] }, { steps: 'Too many' }, disabled))
    expect(screen.getByRole('alert')).toHaveTextContent('Too many')
  })

  it('announces the message of a list inside an object that is read only', () => {
    const locked: Schema = { type: 'object', properties: { job: { type: 'object', title: 'Job', readOnly: true, properties: { steps: schema.properties!.steps! } } } }
    render(<SchemaForm schema={locked} value={{ job: { steps: [] } }} errors={{ 'job.steps': 'Add one' }} onChange={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Add one')
  })
})

it('leaves a group of the library without marks when nothing is wrong', () => {
  render(
    <>
      <CheckboxGroup label="Tell by" options={options} value={[]} onValueChange={() => {}} />
      <KeyValueEditor value={[]} onValueChange={() => {}} />
      <Slider label="Level" value={1} onValueChange={() => {}} />
      <RetentionPolicyInput value={30} onValueChange={() => {}} />
      <SecretInput stored value={{ action: 'keep' }} onValueChange={() => {}} />
    </>,
  )
  expect(document.querySelector('[aria-invalid="true"], [data-tsxui-wrong]')).toBeNull()
})

describe('a sign-in that is refused', () => {
  const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))

  it.each([
    ['password', false, 'Password', 401],
    ['code', true, 'Authentication code', 401],
    ['password', false, 'Password', 500],
  ])('gives the lost focus to the %s', async (_, limited, label, status) => {
    const me = { authenticated: limited, limited, user: limited ? { id: 'u', username: 'ada' } : null, roles: [], permissions: [], providers: [], csrf_token: 'x' }
    const fetch = vi.fn((url: RequestInfo | URL) => (String(url).endsWith('/auth/me') ? json(200, me) : String(url).endsWith('/setup') ? json(200, { required: false }) : json(status, { error: { code: 'invalid_credentials', message: 'Not right' } })))
    const client = createClient({ fetch })
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiProvider client={client}>
          <AuthProvider>
            <LoginPage onDone={() => {}} />
          </AuthProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    const input = await screen.findByLabelText(label)
    if (!limited) await user.type(screen.getByLabelText('Username'), 'ada')
    await user.type(input, '123456')
    const button = screen.getByRole('button', { name: limited ? 'Continue' : 'Sign in' })
    await user.click(button)
    // As a browser does to the button that is disabled while it is busy; jsdom keeps it there.
    button.blur()
    await frames()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(input).toHaveFocus()
    expect(input).not.toHaveAttribute('aria-describedby', expect.stringContaining('alert'))
  })

  it('focuses nothing while the form cannot be sent again', async () => {
    const me = { authenticated: false, limited: false, user: null, roles: [], permissions: [], providers: [], csrf_token: 'x' }
    const fetch = vi.fn((url: RequestInfo | URL) => (String(url).endsWith('/auth/me') ? json(200, me) : json(429, { error: { code: 'rate_limited', message: 'Wait' } })))
    // As an application that holds its button for a time after a refusal.
    function Blocking() {
      const form = useLoginForm()
      const box = React.useRef<HTMLDivElement>(null)
      React.useLayoutEffect(() => {
        if (form.error) box.current!.querySelector<HTMLButtonElement>('[type=submit]')!.disabled = true
      })
      return (
        <div ref={box}>
          <LoginForm form={form} />
        </div>
      )
    }
    const user = userEvent.setup()
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiProvider client={createClient({ fetch })}>
          <AuthProvider>
            <Blocking />
          </AuthProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    await user.type(await screen.findByLabelText('Username'), 'ada')
    await user.type(screen.getByLabelText('Password'), '123456')
    const button = screen.getByRole('button', { name: 'Sign in' })
    await user.click(button)
    button.blur()
    await frames()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(document.body).toHaveFocus()
  })
})
