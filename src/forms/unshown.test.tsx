// A refusal of a field that is not on the page is said above the form.

import * as React from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/index.js'
import { serverSubmit, useAppForm } from './index.js'

/** Until the frame in which the focus is moved has passed. */
const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 20))))

const refused = (...fields: string[]) => new ApiError(422, 'validation_failed', 'Not valid', { fields: fields.map((field) => ({ field, message: `${field} is wrong` })) })

interface Values {
  name: string
  extra: string
  steps: { name: string }[]
}

interface Props {
  send?: () => Promise<unknown>
  check?: { on: 'onChange' | 'onSubmit'; say: () => unknown }
  strict?: boolean
}

const listed = ['name', 'extra', 'steps[0].name']

/** `extra` and the row of `steps` are shown on demand; `Folded` hides `extra` but keeps it in the page. */
function setup({ send = async () => {}, check, strict }: Props = {}) {
  const request = vi.fn(send)
  const sent = vi.fn()
  let api!: { reset: () => void }
  function Demo() {
    const form = useAppForm({
      defaultValues: { name: '', extra: '', steps: [{ name: '' }] } as Values,
      ...serverSubmit(request, listed),
      ...(check && { validators: { [check.on]: () => check.say() } }),
      onSubmit: sent,
    })
    api = form
    const [open, setOpen] = React.useState<string>()
    const toggle = (part: string) => () => setOpen(open === part ? undefined : part)
    return (
      <form.AppForm>
        <form.FormRoot aria-label="Demo">
          <form.FormErrors />
          <form.AppField name="name">{(f) => <f.TextField label="Name" />}</form.AppField>
          <button type="button" onClick={toggle('More')}>
            More
          </button>
          <button type="button" onClick={toggle('Rows')}>
            Rows
          </button>
          <button type="button" onClick={toggle('Folded')}>
            Folded
          </button>
          {(open === 'More' || open === 'Folded') && (
            <div hidden={open === 'Folded'}>
              <form.AppField name="extra">{(f) => <f.TextField label="Extra" />}</form.AppField>
            </div>
          )}
          {open === 'Rows' && <form.AppField name="steps[0].name">{(f) => <f.TextField label="Step" />}</form.AppField>}
          <form.SubmitButton />
        </form.FormRoot>
      </form.AppForm>
    )
  }
  const user = userEvent.setup()
  render(<Demo />, { reactStrictMode: strict ?? false })
  const press = async (name: string) => {
    await user.click(screen.getByRole('button', { name }))
    await frame()
  }
  return { user, request, sent, press, save: () => press('Save'), api }
}

const above = () => screen.queryByRole('alert')
const field = (name: string) => screen.getByLabelText(name)

describe('a refusal of a field that is not shown', () => {
  it('is said above the form, once, and the request has gone out', async () => {
    const { request, sent, save } = setup({ send: async () => Promise.reject(refused('extra')) })
    await save()
    expect(request).toHaveBeenCalledTimes(1)
    expect(above()).toHaveTextContent(/^extra: extra is wrong$/)
    expect(screen.getAllByText(/extra is wrong/)).toHaveLength(1)
    expect(sent).not.toHaveBeenCalled()
  })

  it('stands after what else is said above the form', async () => {
    const { save } = setup({ send: async () => Promise.reject(refused('extra', 'other', 'name')) })
    await save()
    expect(above()).toHaveTextContent(/^other: other is wrong; extra: extra is wrong$/)
    expect(field('Name')).toHaveAccessibleDescription('name is wrong')
    expect(field('Name')).toHaveFocus()
  })

  it('stays in place over the next send, so it is not read again', async () => {
    let answer!: () => void
    let slow = false
    const { save } = setup({
      send: async () => {
        if (slow) await new Promise<void>((done) => (answer = done))
        throw refused('extra')
      },
    })
    await save()
    const notice = above()!
    const changes: MutationRecord[] = []
    const watcher = new MutationObserver((records) => changes.push(...records))
    watcher.observe(notice.parentElement!, { childList: true, subtree: true, characterData: true })
    slow = true
    await save()
    expect(above()).toBe(notice)
    await act(async () => answer())
    await frame()
    expect(above()).toBe(notice)
    expect(changes.filter((c) => notice === c.target || notice.contains(c.target) || [...c.removedNodes].includes(notice))).toEqual([])
    watcher.disconnect()
  })

  it('goes to the field once that is shown, and is forgotten with it, as any message is', async () => {
    const { save, press } = setup({ send: async () => Promise.reject(refused('extra')) })
    await save()
    await press('More')
    expect(field('Extra')).toHaveAccessibleDescription('extra is wrong')
    expect(above()).not.toBeInTheDocument()
    await press('More')
    expect(above()).not.toBeInTheDocument()
    await save()
    expect(above()).toHaveTextContent('extra: extra is wrong')
  })

  it('is left to a field that is in a closed part of the page', async () => {
    const { save, press } = setup({ send: async () => Promise.reject(refused('extra')) })
    await press('Folded')
    await save()
    expect(field('Extra')).toHaveAccessibleDescription('extra is wrong')
    expect(above()).not.toBeInTheDocument()
  })

  it('of an array row, until the row is shown', async () => {
    const { save, press } = setup({ send: async () => Promise.reject(refused('steps[0].name')) })
    await save()
    expect(above()).toHaveTextContent('steps[0].name: steps[0].name is wrong')
    await press('Rows')
    expect(field('Step')).toHaveAccessibleDescription('steps[0].name is wrong')
    expect(above()).not.toBeInTheDocument()
  })

  it('goes away with the next answer', async () => {
    let wrong = true
    const { save, sent } = setup({ send: async () => (wrong ? Promise.reject(refused('extra')) : undefined) })
    await save()
    wrong = false
    await save()
    expect(sent).toHaveBeenCalledTimes(1)
    expect(above()).not.toBeInTheDocument()
  })

  it('goes away with a reset', async () => {
    const { save, api } = setup({ send: async () => Promise.reject(refused('extra')) })
    await save()
    act(() => api.reset())
    expect(above()).not.toBeInTheDocument()
  })

  it('of a form validator is said as well, and no request goes out', async () => {
    const { save, request } = setup({ check: { on: 'onSubmit', say: () => ({ fields: { extra: 'Choose one' } }) } })
    await save()
    expect(request).not.toHaveBeenCalled()
    expect(above()).toHaveTextContent('extra: Choose one')
  })

  it('of a validator on change waits for a send', async () => {
    const { save, user } = setup({ check: { on: 'onChange', say: () => ({ fields: { extra: 'Choose one' } }) } })
    await user.type(field('Name'), 'a')
    expect(above()).not.toBeInTheDocument()
    await save()
    expect(above()).toHaveTextContent('extra: Choose one')
  })
})
