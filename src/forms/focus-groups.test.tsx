import * as React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { QueryClientProvider } from '@tanstack/react-query'
import { AuthProvider, LoginPage } from '../auth/index.js'
import { CheckboxGroup, Slider } from '../components/choice.js'
import { Field } from '../components/field.js'
import { DateRangeInput, KeyValueEditor, RetentionPolicyInput, SecretInput, type KeyValue } from '../inputs/index.js'
import { serverSubmit, useAppForm } from './index.js'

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
}

function Demo({ wrong, values }: { wrong: keyof Values; values?: Partial<Values> }) {
  const form = useAppForm({
    defaultValues: { tags: [], env: [], level: 3, keep: 30, secret: { action: 'keep' }, ...values } as Values,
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
    ['password', false, 'Password'],
    ['code', true, 'Authentication code'],
  ])('gives the lost focus to the %s', async (_, limited, label) => {
    const me = { authenticated: limited, limited, user: limited ? { id: 'u', username: 'ada' } : null, roles: [], permissions: [], providers: [], csrf_token: 'x' }
    const fetch = vi.fn((url: RequestInfo | URL) => (String(url).endsWith('/auth/me') ? json(200, me) : String(url).endsWith('/setup') ? json(200, { required: false }) : json(401, { error: { code: 'invalid_credentials', message: 'Not right' } })))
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
})
