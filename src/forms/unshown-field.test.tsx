// A field that was set and never shown has less meta than TanStack's types say.

import * as React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useAppForm } from './index.js'

/** Until the frame in which the focus is moved has passed. */
const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 20))))

interface Answer {
  form?: string
  fields: Record<string, string>
}

interface Values {
  name: string
  extra: string
  steps: { name: string }[]
}

type Api = ReturnType<typeof setup>['api']

/** `extra` is shown on demand and the rows of `steps` never are. */
function setup({ answers = [], check, rows }: { answers?: (Answer | undefined)[]; check?: () => Answer | undefined; rows?: boolean } = {}) {
  const request = vi.fn(async () => answers.shift() as never)
  const sent = vi.fn()
  let form!: ReturnType<typeof useDemo>
  function useDemo() {
    return useAppForm({
      defaultValues: { name: '', extra: '', steps: [] } as Values,
      canSubmitWhenInvalid: true,
      validators: (check ? { onSubmit: () => check() } : { onSubmitAsync: request }) as never,
      onSubmit: sent,
    })
  }
  function Demo() {
    form = useDemo()
    const [open, setOpen] = React.useState(false)
    return (
      <form.AppForm>
        <form.FormRoot aria-label="Demo">
          <form.FormErrors />
          <form.AppField name="name" validators={{ onSubmit: ({ value }) => (value === 'bad' ? 'bad name' : undefined) }}>
            {(f) => <f.TextField label="Name" />}
          </form.AppField>
          {rows && <form.Field name="steps" mode="array">{() => null}</form.Field>}
          <button type="button" onClick={() => setOpen(!open)}>
            More
          </button>
          {open && (
            <form.AppField name="extra" validators={{ onSubmit: ({ value }) => (value === 'bad' ? 'bad extra' : undefined) }}>
              {(f) => <f.TextField label="Extra" />}
            </form.AppField>
          )}
          <form.SubmitButton />
        </form.FormRoot>
      </form.AppForm>
    )
  }
  const user = userEvent.setup()
  render(<Demo />)
  const send = async () => {
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await frame()
  }
  return { user, request, sent, send, api: form }
}

const field = (name: string) => screen.getByLabelText(name)
const set = (api: Api, name: 'name' | 'extra' | `steps[${number}].name`, value: string) => act(() => api.setFieldValue(name, value))
const refused: Answer = { form: 'Not saved', fields: { name: 'name is taken' } }

/** A refused send and then an accepted one, each with what a reader gets of it. */
async function refusedThenAccepted({ user, request, sent, send }: ReturnType<typeof setup>) {
  await send()
  expect(request).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Not saved')).toBeInTheDocument()
  expect(field('Name')).toHaveAccessibleDescription('name is taken')
  expect(field('Name')).toHaveFocus()
  expect(sent).not.toHaveBeenCalled()

  await user.type(field('Name'), 'x')
  await send()
  expect(request).toHaveBeenCalledTimes(2)
  expect(sent).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Not saved')).not.toBeInTheDocument()
  expect(screen.queryByText('name is taken')).not.toBeInTheDocument()
}

// Vitest fails the run on an unhandled rejection, which is how the fault showed.
describe('a send with a field that was set and is not shown', () => {
  it('is refused and then accepted, the field never shown', async () => {
    const form = setup({ answers: [refused] })
    set(form.api, 'extra', 'x')
    await refusedThenAccepted(form)
  })

  it('is refused and then accepted, the field shown, hidden again and set', async () => {
    const form = setup({ answers: [refused] })
    await form.user.click(screen.getByRole('button', { name: 'More' }))
    await form.user.type(field('Extra'), 'a')
    await form.user.click(screen.getByRole('button', { name: 'More' }))
    set(form.api, 'extra', 'x')
    await refusedThenAccepted(form)
  })

  it('is refused and then accepted with rows of an array that were never shown', async () => {
    const form = setup({ answers: [refused], rows: true })
    act(() => form.api.pushFieldValue('steps', { name: '' }))
    act(() => form.api.pushFieldValue('steps', { name: '' }))
    set(form.api, 'steps[1].name', 'x')
    await refusedThenAccepted(form)
  })

  // The order matters: the field that stops is shown after the other was set.
  it('keeps what the server said of another field when a field’s own validator stops the next send', async () => {
    const { api, user, request, send } = setup({ answers: [{ fields: { name: 'name is taken' } }], rows: true })
    act(() => api.pushFieldValue('steps', { name: '' }))
    set(api, 'steps[0].name', 'x')
    await user.click(screen.getByRole('button', { name: 'More' }))
    await send()
    await user.type(field('Extra'), 'bad')
    await send()
    expect(request).toHaveBeenCalledTimes(1)
    expect(field('Extra')).toHaveAccessibleDescription('bad extra')
    expect(field('Name')).toHaveAccessibleDescription('name is taken')
  })

  it.each([
    ['set', true],
    ['neither set nor', false],
  ])('takes a form validator that names a field %s shown', async (_, isSet) => {
    let wrong = true
    const { api, sent, send, user } = setup({ check: () => (wrong ? { fields: { name: 'name is wrong', extra: 'extra is wrong' } } : undefined) })
    if (isSet) set(api, 'extra', 'x')
    await send()
    await send()
    expect(field('Name')).toHaveAccessibleDescription('name is wrong')
    expect(field('Name')).toHaveFocus()
    expect(sent).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'More' }))
    expect(field('Extra')).toHaveAccessibleDescription('extra is wrong')

    wrong = false
    await send()
    expect(sent).toHaveBeenCalledTimes(1)
  })

  it('takes meta that an application wrote without any message', async () => {
    const form = setup({ answers: [refused] })
    act(() => form.api.setFieldMeta('name', (m) => ({ ...m, errorMap: undefined as never, errorSourceMap: undefined as never })))
    act(() => form.api.setFieldMeta('extra', (m) => ({ ...m, isTouched: true })))
    await form.user.click(field('Name'))
    await form.user.tab()
    await refusedThenAccepted(form)
  })
})
