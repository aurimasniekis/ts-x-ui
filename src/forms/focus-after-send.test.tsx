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
import { serverSubmit, submitTo, useAppForm, useBoundField } from './index.js'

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

describe('after the move', () => {
  it.each([
    ['of a validator', {}, 'First is needed'],
    ['of the server', { send: async () => Promise.reject(refused('body.first')) }, 'body.first is wrong'],
  ] as const)('keeps the message %s when the field is left, until the value changes', async (_, props: Props, message) => {
    const user = userEvent.setup()
    render(<Demo {...props} />)
    await user.click(save())
    await frame()
    await user.tab()
    expect(field('First')).toHaveAccessibleDescription(message)
    await user.type(field('First'), 'x')
    expect(field('First')).not.toHaveAttribute('aria-invalid')
    // Back to the refused value: what was said of it is gone for good.
    await user.type(field('First'), '{Backspace}')
    await user.tab()
    expect(field('First')).not.toHaveAccessibleDescription(message)
  })

  it('keeps it on nested and repeated fields of a component of the application, and what was said of the whole form', async () => {
    const user = userEvent.setup()
    function Code() {
      const { value, error, set, blur } = useBoundField<string>()
      return (
        <>
          <input aria-label="Code" aria-invalid={error ? true : undefined} value={value} onChange={(e) => set(e.target.value)} onBlur={blur} />
          <p>{error}</p>
        </>
      )
    }
    function Rows() {
      const form = useAppForm({
        defaultValues: { rows: [{ code: '' }] },
        ...serverSubmit(async () => Promise.reject(refused('body.rows.code', 'body.other')), ['rows[0].code']),
        validators: { onSubmitAsync: async () => ({ form: 'Not as a whole', fields: { 'rows[0].code': 'Taken' } }) },
      })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.FormErrors />
            <form.AppField name="rows[0].code">{() => <Code />}</form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Rows />)
    await user.click(save())
    await frame()
    expect(field('Code')).toHaveFocus()
    await user.tab()
    expect(screen.getByText('Taken')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Not as a whole')
  })

  it('keeps blur and change validators working', async () => {
    const user = userEvent.setup()
    function Checked() {
      const form = useAppForm({ defaultValues: { first: '' } })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField
              name="first"
              validators={{ onSubmit: ({ value }) => (value ? undefined : 'Needed'), onBlur: ({ value }) => (value === 'no' ? 'Not that' : undefined), onChange: ({ value }) => (value === 'x' ? 'Not x' : undefined) }}
            >
              {(f) => <f.TextField label="First" />}
            </form.AppField>
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Checked />)
    await user.type(field('First'), 'x')
    expect(field('First')).toHaveAccessibleDescription('Not x')
    await user.clear(field('First'))
    await user.type(field('First'), 'no')
    await user.tab()
    expect(field('First')).toHaveAccessibleDescription('Not that')
  })
})

describe('a move that needs more than one try', () => {
  it('goes to the field when the button that had the focus is replaced in a dialog', async () => {
    const user = userEvent.setup()
    const sent = later()
    function Replaced() {
      const form = useAppForm({ defaultValues: { first: '' }, ...serverSubmit(() => sent.promise, ['first']) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="first">{(f) => <f.TextField label="First" />}</form.AppField>
            <form.Subscribe selector={(s) => s.isSubmitting}>{(busy) => (busy ? <span>Sending</span> : <button type="submit">Save</button>)}</form.Subscribe>
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(
      <Dialog open>
        <DialogContent title="New">
          <Replaced />
        </DialogContent>
      </Dialog>,
    )
    await user.click(save())
    await waitFor(() => expect(screen.getByRole('dialog')).toHaveFocus())
    await sent.refuse(refused('body.first'))
    await frame()
    expect(field('First')).toHaveFocus()
  })

  it('waits for a message that is drawn some frames later', async () => {
    const user = userEvent.setup()
    function Late() {
      const [wrong, setWrong] = React.useState(false)
      const form = useAppForm({ defaultValues: { first: '' }, validators: { onSubmit: () => 'No' }, canSubmitWhenInvalid: true, onSubmitInvalid: () => void setTimeout(() => setWrong(true), 50) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <input aria-label="First" aria-invalid={wrong || undefined} />
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Late />)
    await user.click(save())
    await waitFor(() => expect(field('First')).toHaveFocus())
  })

  it.each([
    ['pressed twice', (user: ReturnType<typeof userEvent.setup>) => user.dblClick(save())],
    ['sent with Enter twice', (user: ReturnType<typeof userEvent.setup>) => user.type(field('Elsewhere'), '{Enter}{Enter}')],
  ] as const)('moves it for a form %s', async (_, send) => {
    const user = userEvent.setup()
    const sent = later()
    render(<Demo send={() => sent.promise} />)
    await send(user)
    await sent.refuse(refused('body.first'))
    await frame()
    expect(field('First')).toHaveFocus()
  })
})

describe('a send after a refusal', () => {
  interface Times {
    start: string
    end: string
  }
  const fields = ['start', 'end']
  const ways = {
    serverSubmit: (send: (v: Times) => Promise<unknown>) => serverSubmit(send, fields),
    // Without canSubmitWhenInvalid, as an application may have it.
    submitTo: (send: (v: Times) => Promise<unknown>) => ({ validators: { onSubmitAsync: ({ value }: { value: Times }) => submitTo(() => send(value), fields) } }),
  }
  function Range({ way, send, own }: { way: keyof typeof ways; send: (v: Times) => Promise<unknown>; own?: boolean }) {
    const form = useAppForm({ defaultValues: { start: '5', end: '3' }, ...ways[way](send) })
    return (
      <form.AppForm>
        <form.FormRoot>
          <form.FormErrors />
          <form.AppField name="start">{(f) => <f.TextField label="Start" />}</form.AppField>
          <form.AppField name="end">{(f) => <f.TextField label="End" />}</form.AppField>
          {own ? (
            <button
              type="button"
              onClick={() => {
                // As docs/forms.md says for a send of your own.
                form.setErrorMap({ onSubmit: { fields: {} } })
                void form.handleSubmit()
              }}
            >
              Save
            </button>
          ) : (
            <form.SubmitButton />
          )}
        </form.FormRoot>
      </form.AppForm>
    )
  }

  describe.each(['serverSubmit', 'submitTo'] as const)('with %s', (way) => {
    it('asks once for each press when another field was what had to be corrected', async () => {
      const user = userEvent.setup()
      const send = vi.fn(async (v: Times) => {
        if (!(v.start < v.end)) throw refused('body.end')
      })
      render(<Range way={way} send={send} />)
      await user.click(save())
      await frame()
      await user.click(save())
      await frame()
      expect(send).toHaveBeenCalledTimes(2)
      expect(field('End')).toHaveFocus()
      await user.clear(field('Start'))
      await user.type(field('Start'), '1')
      await user.click(save())
      await frame()
      expect(send).toHaveBeenCalledTimes(3)
      expect(field('End')).not.toHaveAttribute('aria-invalid')
    })

    it('asks again about a value that has not changed, which may be free by now', async () => {
      const user = userEvent.setup()
      const send = vi.fn(async () => {}).mockRejectedValueOnce(refused('body.end'))
      render(<Range way={way} send={send} />)
      await user.click(save())
      await frame()
      expect(field('End')).toHaveAccessibleDescription(/is wrong/)
      await user.click(save())
      await frame()
      expect(send).toHaveBeenCalledTimes(2)
      expect(field('End')).not.toHaveAttribute('aria-invalid')
    })

    it('asks again after a refusal of the form as a whole', async () => {
      const user = userEvent.setup()
      const send = vi.fn(async () => {}).mockRejectedValueOnce(new ApiError(409, 'conflict', 'Not now'))
      render(<Range way={way} send={send} />)
      await user.click(save())
      await frame()
      expect(screen.getByRole('alert')).toBeInTheDocument()
      await user.click(save())
      await frame()
      expect(send).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('can be sent again by a send of your own', async () => {
      const user = userEvent.setup()
      const send = vi.fn(async () => {}).mockRejectedValueOnce(refused('body.end'))
      render(<Range way={way} send={send} own />)
      await user.click(save())
      await frame()
      await user.click(save())
      await frame()
      expect(send).toHaveBeenCalledTimes(2)
      expect(field('End')).not.toHaveAttribute('aria-invalid')
    })
  })

  it('keeps the messages while the answer is awaited, and when a field stops the send', async () => {
    const user = userEvent.setup()
    const second = later()
    const send = vi.fn(() => second.promise).mockRejectedValueOnce(refused('body.end'))
    function Both() {
      const form = useAppForm({ defaultValues: { start: '1', end: '3' }, ...serverSubmit(send, ['start', 'end']) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="start" validators={{ onSubmit: ({ value }) => (value ? undefined : 'Needed') }}>
              {(f) => <f.TextField label="Start" />}
            </form.AppField>
            <form.AppField name="end">{(f) => <f.TextField label="End" />}</form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Both />)
    await user.click(save())
    await frame()
    await user.clear(field('Start'))
    await user.click(save())
    await frame()
    expect(send).toHaveBeenCalledTimes(1)
    expect(field('End')).toHaveAccessibleDescription(/is wrong/)
    await user.type(field('Start'), '1')
    await user.click(save())
    await frame()
    expect(send).toHaveBeenCalledTimes(2)
    expect(field('End')).toHaveAccessibleDescription(/is wrong/)
    await second.answer()
    expect(field('End')).not.toHaveAttribute('aria-invalid')
  })

  /** A form with what a test says of it; `own` are the validators of the field Start. */
  function Own({ options, own, rows }: { options: object; own?: object; rows?: boolean }) {
    const form = useAppForm({ defaultValues: { start: '5', end: '3', rows: ['a', 'b'].map((n) => ({ n })) }, ...options })
    return (
      <form.AppForm>
        <form.FormRoot>
          <form.FormErrors />
          <form.AppField name="start" validators={own}>{(f) => <f.TextField label="Start" />}</form.AppField>
          <form.AppField name="end">{(f) => <f.TextField label="End" />}</form.AppField>
          {rows && (
            <form.AppField name="rows" mode="array">
              {(r) => (
                <>
                  {r.state.value.map((_, i) => (
                    <form.AppField key={i} name={`rows[${i}].n`}>
                      {(f) => <f.TextField label={`Row ${i}`} />}
                    </form.AppField>
                  ))}
                  <button type="button" onClick={() => r.removeValue(1)}>
                    Drop
                  </button>
                </>
              )}
            </form.AppField>
          )}
          <form.SubmitButton />
        </form.FormRoot>
      </form.AppForm>
    )
  }
  const press = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(save())
    await frame()
  }
  const retype = async (user: ReturnType<typeof userEvent.setup>, name: string, value: string) => {
    await user.clear(field(name))
    await user.type(field(name), value)
  }
  const order = ({ value }: { value: Times }) => (value.start < value.end ? undefined : { fields: { end: 'End is before start' } })

  it.each([false, true])('is sent once another field satisfies a validator of the whole form, canSubmitWhenInvalid %s', async (canSubmitWhenInvalid) => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<Own options={{ canSubmitWhenInvalid, validators: { onSubmit: order }, onSubmit }} />)
    await press(user)
    expect(field('End')).toHaveAccessibleDescription('End is before start')
    await retype(user, 'Start', '1')
    await press(user)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(field('End')).not.toHaveAttribute('aria-invalid')
  })

  it('asks a validator of the whole form again about what it said of the form', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    let open = false
    render(<Own options={{ validators: { onSubmit: () => (open ? undefined : 'Not now') }, onSubmit }} />)
    await press(user)
    expect(screen.getByRole('alert')).toHaveTextContent('Not now')
    open = true
    await press(user)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['at a field', { fields: { end: 'Taken' } }],
    ['of the whole form', 'Taken'],
  ])('is sent again after the application set a message %s', async (_, message) => {
    const user = userEvent.setup()
    let calls = 0
    const onSubmit = ({ formApi }: { formApi: { setErrorMap: (map: object) => void } }) => {
      if (++calls === 1) formApi.setErrorMap({ onSubmit: message })
    }
    render(<Own options={{ onSubmit }} />)
    await press(user)
    expect(document.body).toHaveTextContent('Taken')
    await press(user)
    expect(calls).toBe(2)
    expect(document.body).not.toHaveTextContent('Taken')
  })

  it('keeps a message of the application when a field stops the next send', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(({ formApi }: { formApi: { setErrorMap: (map: object) => void } }) => formApi.setErrorMap({ onSubmit: 'Not now' }))
    render(<Own options={{ onSubmit }} own={{ onSubmit: ({ value }: { value: string }) => (value ? undefined : 'Needed') }} />)
    await press(user)
    await user.clear(field('Start'))
    // The change takes the message away, so it is put there once more.
    await user.type(field('Start'), '1')
    await press(user)
    await user.clear(field('Start'))
    await press(user)
    expect(onSubmit).toHaveBeenCalledTimes(2)
    expect(field('Start')).toHaveAccessibleDescription('Needed')
  })

  const late = (ms: number) => () => new Promise<undefined>((done) => setTimeout(done, ms))
  const settled = () => act(() => new Promise<void>((done) => setTimeout(done, 250)))

  it.each(['onBlurAsync', 'onChangeAsync'])('takes one more press while %s of the form runs', async (cause) => {
    const user = userEvent.setup()
    const send = vi.fn(async (v: Times) => {
      if (!(v.start < v.end)) throw refused('body.end')
    })
    const server = serverSubmit(send, ['start', 'end'])
    render(<Own options={{ ...server, validators: { ...server.validators, [cause]: late(100) } }} />)
    const pressAndWait = async () => {
      await user.click(save())
      await settled()
    }
    await pressAndWait()
    await retype(user, 'Start', '1')
    await pressAndWait()
    expect(send).toHaveBeenCalledTimes(1)
    await pressAndWait()
    expect(send).toHaveBeenCalledTimes(2)
    expect(field('End')).not.toHaveAttribute('aria-invalid')
  })

  it('keeps a message of a change check at the first press, while a check of another field runs', async () => {
    const user = userEvent.setup()
    render(<Own options={{ validators: { onChange: order } }} own={{ onChangeAsync: late(100) }} />)
    await retype(user, 'End', '2')
    await user.type(field('Start'), '1')
    await user.click(save())
    await settled()
    expect(field('End')).toHaveAccessibleDescription('End is before start')
  })

  it.each(['onChange', 'onBlur'])('keeps the message at a field at the first press, when %s of the form says one of the form too', async (cause) => {
    const user = userEvent.setup()
    render(<Own options={{ validators: { [cause]: () => ({ form: 'Look below', fields: { end: 'Too early' } }) } }} />)
    await retype(user, 'End', '2')
    await user.tab()
    await press(user)
    expect(field('End')).toHaveAccessibleDescription('Too early')
  })

  it('does not bring back a message of a change check after a correction during the send', async () => {
    const user = userEvent.setup()
    const check = later<string | undefined>()
    render(<Own options={{ validators: { onChange: order } }} own={{ onSubmitAsync: () => check.promise }} />)
    await retype(user, 'End', '2')
    await user.click(save())
    await retype(user, 'Start', '1')
    await check.answer('Start is taken')
    await frame()
    expect(field('End')).not.toHaveAttribute('aria-invalid')
  })

  /** A send that is refused, then one during which the check of Start is answered by hand. */
  async function held(wrong: string) {
    const user = userEvent.setup()
    const check = later<string | undefined>()
    let wait = false
    const send = vi.fn(async () => {}).mockRejectedValueOnce(refused(wrong))
    render(<Own rows options={serverSubmit(send, ['start', 'end', 'rows[1].n'])} own={{ onSubmitAsync: () => (wait ? check.promise : undefined) }} />)
    await press(user)
    wait = true
    await user.click(save())
    return { user, check, send, pass: () => (wait = false) }
  }

  it('takes a row that goes away while a field is checked', async () => {
    const { user, check, send, pass } = await held('body.rows[1].n')
    await user.click(screen.getByRole('button', { name: 'Drop' }))
    await check.answer('Start is taken')
    await frame()
    pass()
    await press(user)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('does not put a message back on a value that changed meanwhile', async () => {
    const { user, check } = await held('body.end')
    await user.type(field('End'), '9')
    await check.answer('Start is taken')
    await frame()
    expect(field('Start')).toHaveAccessibleDescription('Start is taken')
    expect(field('End')).not.toHaveAttribute('aria-invalid')
  })

  it('leaves the message above the form where it is while the server is asked again', async () => {
    const user = userEvent.setup()
    const second = later()
    const send = vi.fn(() => second.promise).mockRejectedValueOnce(new ApiError(409, 'conflict', 'Not now'))
    render(<Own options={serverSubmit(send, [])} />)
    await press(user)
    const alert = screen.getByRole('alert')
    await press(user)
    expect(send).toHaveBeenCalledTimes(2)
    expect(alert).toBeInTheDocument()
    await second.refuse(new ApiError(409, 'conflict', 'Still not'))
    await frame()
    expect(screen.getByRole('alert')).toBe(alert)
    expect(alert).toHaveTextContent('Still not')
  })

  it('is still stopped by a validator of the field itself', async () => {
    const user = userEvent.setup()
    const send = vi.fn(async () => {})
    function Own() {
      const form = useAppForm({ defaultValues: { first: '' }, ...serverSubmit(send, ['first']) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="first" validators={{ onSubmit: ({ value }) => (value ? undefined : 'Needed') }}>
              {(f) => <f.TextField label="First" />}
            </form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Own />)
    await user.click(save())
    await frame()
    await user.click(save())
    await frame()
    expect(send).not.toHaveBeenCalled()
    expect(field('First')).toHaveAccessibleDescription('Needed')
  })
})

/** The library's own forms do the same, FormRoot or not. */
describe("a send that a form of the library refuses", () => {
  const me = { authenticated: true, limited: false, user: { id: 'u', username: 'ada', name: 'Ada' }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }
  const asked: string[] = []
  function show(ui: React.ReactNode, routes: Record<string, [number, unknown]> = {}) {
    asked.length = 0
    const all: Record<string, [number, unknown]> = { 'GET /auth/me': [200, me], 'GET /setup': [200, { required: true }], 'GET /access': [200, { roles: [], permissions: [] }], 'GET /webhooks/event-types': [200, []], 'GET /features': [200, { name: 'S', version: '1', features: {} }], ...routes }
    const client = createClient({
      fetch: async (input, init) => {
        const route = `${init?.method ?? 'GET'} ${String(input).replace('/api/v1', '')}`
        asked.push(route)
        const [status, body] = all[route] ?? [404, { code: 'not_found', title: 'None' }]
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

  it.each([
    ['TokenForm', () => <TokenForm onIssued={vi.fn()} onClose={vi.fn()} />, 'POST /auth/tokens', 'Create token', async () => {}],
    ['UserForm', () => <UserForm onClose={vi.fn()} />, 'POST /users', 'Create user', async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('radio', { name: 'Reader' }))],
    ['WebhookDialog', () => <WebhookDialog onClose={vi.fn()} onCreated={vi.fn()} />, 'POST /webhooks', 'Create webhook', async (user: ReturnType<typeof userEvent.setup>) => user.type(field('Address *'), 'https://example.com/hook')],
  ] as const)('%s asks the server at each press', async (_, form, route, button, fill) => {
    const user = show(form(), { [route]: no(route === 'POST /users' ? 'display_name' : 'name'), 'GET /access': [200, { roles: [{ id: 'reader', label: 'Reader', permissions: [] }], permissions: [] }] })
    await user.type(await screen.findByLabelText(route === 'POST /users' ? 'Name' : 'Name *'), 'taken')
    if (route === 'POST /users') await user.type(field('Username *'), 'ada')
    await fill(user)
    for (const times of [1, 2]) {
      await press(user, button)
      await waitFor(() => expect(asked.filter((a) => a === route)).toHaveLength(times))
      await focused(route === 'POST /users' ? 'Name' : 'Name *')
    }
  })

  const access: [number, unknown] = [200, { roles: [], permissions: [{ id: 'user:read', label: 'Read users' }] }]

  it('TokenForm without a permission chosen', async () => {
    const user = show(<TokenForm onIssued={vi.fn()} onClose={vi.fn()} />, { 'GET /access': access, 'GET /auth/me': [200, { ...me, permissions: [{ object: '*', action: '*' }] }] })
    await user.type(await screen.findByLabelText('Name *'), 'ci')
    await user.click(screen.getByRole('radio', { name: 'Only selected' }))
    await screen.findByRole('checkbox', { name: /Read users/ })
    await press(user, 'Create token')
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /Read users/ })).toHaveFocus())
    expect(screen.getByRole('checkbox', { name: /Read users/ })).toHaveAccessibleDescription(expect.stringContaining('Select at least one permission'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('TokenForm with no permission to choose announces that one is missing', async () => {
    const user = show(<TokenForm onIssued={vi.fn()} onClose={vi.fn()} />)
    await user.type(await screen.findByLabelText('Name *'), 'ci')
    await user.click(screen.getByRole('radio', { name: 'Only selected' }))
    await press(user, 'Create token')
    expect(await screen.findByRole('alert')).toHaveTextContent('Select at least one permission')
  })

  it.each([
    ['an event', [{ name: 'user.created', description: '' }], 'user.created'],
    ['the pattern, with no events to tick', [], 'Pattern'],
  ])('WebhookDialog whose events the server refused: %s', async (_, items, name) => {
    const user = show(<WebhookDialog onClose={vi.fn()} onCreated={vi.fn()} />, { 'GET /event-types': [200, { items }], 'POST /webhooks': no('event_types') })
    await user.type(await screen.findByLabelText('Name *'), 'Chat')
    await user.type(field('Address *'), 'https://example.com/hook')
    await screen.findByLabelText(name)
    await press(user, 'Create webhook')
    await waitFor(() => expect(screen.getByLabelText(name)).toHaveFocus())
    expect(screen.getByLabelText(name)).toHaveAccessibleDescription(expect.stringContaining('refused'))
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
