import * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { Dialog, DialogContent } from '../components/dialog.js'
import { Field } from '../components/field.js'
import { Input, NumberInput } from '../components/input.js'
import { holdIncomplete } from '../core/incomplete.js'
import { CredentialForm, restCredentials, type CredentialProvider } from '../credentials/index.js'
import { SchemaForm, useAppForm } from '../forms/index.js'
import { AccessProvider } from '../permissions/index.js'
import { SectionForm, SettingsTextField, useSettings } from '../settings/index.js'
import { CleanupDialog } from '../storage/cleanup.js'
import { WebhookDialog } from '../webhooks/index.js'
import { DateInput, DateRangeInput, DateTimeInput, type DateRange } from './index.js'

const field = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label, { selector: 'input' })

/** jsdom never calls an input partly filled, so the test does. */
function partly(el: HTMLInputElement, bad: boolean) {
  Object.defineProperty(el, 'validity', { configurable: true, get: () => ({ badInput: bad }) })
}
/** Backspace on one part: the value goes and the browser says so with an event. */
function halfEmpty(el: HTMLInputElement) {
  partly(el, true)
  fireEvent.input(el, { target: { value: '' } })
}

interface Values {
  at: string | undefined
  day: string | undefined
  clock: string | undefined
  size: number | undefined
  every: number | undefined
}
const stored: Values = { at: '2030-01-15T05:30:00.000Z', day: '2030-01-15', clock: '05:30', size: 3, every: 60 }

function Bound({ send, start = stored }: { send: (v: Values) => void; start?: Values }) {
  const form = useAppForm({ defaultValues: start, onSubmit: ({ value }) => send(value) })
  return (
    <form.AppForm>
      <form.FormRoot>
        <form.AppField name="at">{(f) => <f.DateTimeField label="At" timeZone="UTC" />}</form.AppField>
        <form.AppField name="day">{(f) => <f.DateField label="Day" />}</form.AppField>
        <form.AppField name="clock">{(f) => <f.TimeField label="Clock" />}</form.AppField>
        <form.AppField name="size">{(f) => <f.NumberField label="Size" />}</form.AppField>
        <form.AppField name="every">{(f) => <f.DurationField label="Every" />}</form.AppField>
        <form.SubmitButton />
      </form.FormRoot>
    </form.AppForm>
  )
}

const save = () => screen.getByRole('button', { name: 'Save' })

describe('a partly filled field in FormRoot', () => {
  it.each([
    ['At', 'Complete the date and time, or clear it', '2030-02-01T10:00', 'at', '2030-02-01T10:00:00.000Z'],
    ['Day', 'Complete the date, or clear it', '2030-02-01', 'day', '2030-02-01'],
    ['Clock', 'Complete the time, or clear it', '10:00', 'clock', '10:00'],
  ] as const)('keeps %s from being sent until it is complete', async (label, message, typed, name, sent) => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Bound send={send} />)
    halfEmpty(field(label))
    expect(screen.queryByText(message)).not.toBeInTheDocument()
    await user.click(save())
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(field(label)).toHaveAttribute('aria-invalid', 'true')
    expect(field(label)).toHaveAccessibleDescription(message)
    await waitFor(() => expect(field(label)).toHaveFocus())

    partly(field(label), false)
    fireEvent.input(field(label), { target: { value: typed } })
    expect(screen.queryByText(message)).not.toBeInTheDocument()
    expect(field(label)).not.toHaveAttribute('aria-invalid')
    await user.click(save())
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...stored, [name]: sent })
  })

  it('is refused on Enter, also when a new time is half typed', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Bound send={send} start={{ ...stored, at: undefined }} />)
    // Nothing is told while typing: no event comes, only the browser knows.
    partly(field('At'), true)
    field('At').focus()
    await user.keyboard('{Enter}')
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Complete the date and time, or clear it')
  })

  it('lets an emptied field go without a value, and forgets the message', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Bound send={send} />)
    halfEmpty(field('At'))
    await user.click(save())
    // Emptying the rest changes no value, so only the key tells.
    partly(field('At'), false)
    fireEvent.keyUp(field('At'), { key: 'Backspace' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.click(save())
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...stored, at: undefined })
  })

  it('gives the focus to the first of several', async () => {
    const user = userEvent.setup()
    render(<Bound send={vi.fn()} />)
    halfEmpty(field('Clock'))
    halfEmpty(field('Day'))
    await user.click(save())
    expect(screen.getAllByRole('alert')).toHaveLength(2)
    await waitFor(() => expect(field('Day')).toHaveFocus())
  })

  it('keeps a sign alone and an unreadable duration as they were typed', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    render(<Bound send={send} />)
    await user.clear(field('Size'))
    await user.type(field('Size'), '-')
    await user.clear(field('Every'))
    await user.type(field('Every'), '5x')
    await user.click(save())
    expect(send).not.toHaveBeenCalled()
    expect(field('Size')).toHaveValue('-')
    expect(field('Size')).toHaveAccessibleDescription('Complete the number, or clear it')
    expect(field('Every')).toHaveValue('5x')
    expect(field('Every')).toHaveAccessibleDescription('Write a duration such as 30s, 5m or 2h')
    await user.clear(field('Size'))
    await user.clear(field('Every'))
    await user.click(save())
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...stored, size: undefined, every: undefined })
  })

  it('reaches the fields of a SchemaForm', async () => {
    const user = userEvent.setup()
    const send = vi.fn()
    function Demo() {
      const form = useAppForm({ defaultValues: {}, onSubmit: send })
      const [value, setValue] = React.useState<unknown>({ starts: '2030-01-15' })
      return (
        <form.AppForm>
          <form.FormRoot>
            <SchemaForm schema={{ type: 'object', properties: { starts: { type: 'string', format: 'date', title: 'Starts' } } }} value={value} onChange={setValue} />
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Demo />)
    halfEmpty(field('Starts'))
    await user.click(save())
    expect(send).not.toHaveBeenCalled()
    expect(field('Starts')).toHaveAccessibleDescription('Complete the date, or clear it')
  })
})

describe('other forms', () => {
  function setup(ui: React.ReactNode, get: unknown = {}) {
    const calls: string[] = []
    const client = createClient({
      fetch: async (input, init) => {
        const method = init?.method ?? 'GET'
        calls.push(`${method} ${String(input).replace('/api/v1', '')}`)
        return new Response(JSON.stringify(method === 'GET' ? get : {}), { headers: { 'Content-Type': 'application/json', ETag: '"1"' } })
      },
    })
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiProvider client={client}>
          <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>{ui}</AccessProvider>
        </ApiProvider>
      </QueryClientProvider>,
    )
    return { client, user: userEvent.setup(), written: () => calls.filter((c) => !c.startsWith('GET')) }
  }

  it('SectionForm saves nothing', async () => {
    function Demo() {
      const settings = useSettings<{ day: string }>('demo')
      return (
        <SectionForm settings={settings} noun="The settings">
          <SettingsTextField name="day" label="Day" type="date" />
        </SectionForm>
      )
    }
    const t = setup(<Demo />, { day: '2030-01-15' })
    halfEmpty(await waitFor(() => field('Day')))
    await t.user.click(save())
    expect(t.written()).toEqual([])
    expect(field('Day')).toHaveAccessibleDescription('Complete the date, or clear it')
    await waitFor(() => expect(field('Day')).toHaveFocus())
  })

  it('the webhook dialog saves nothing', async () => {
    const close = vi.fn()
    const webhook = { id: 'a', name: 'Alpha', url: 'https://example.com/a', enabled: true, event_types: [], secret_hint: 'abcd', timeout_seconds: 10, max_attempts: 8, last_status: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
    const t = setup(<WebhookDialog webhook={{ data: webhook, etag: '"1"' }} onClose={close} onCreated={() => {}} />)
    await t.user.clear(field('Timeout'))
    await t.user.type(field('Timeout'), '-')
    await t.user.click(save())
    expect(screen.getByRole('alert')).toHaveTextContent('Complete the number, or clear it')
    expect(t.written()).toEqual([])
    expect(close).not.toHaveBeenCalled()
  })

  it('the credential form saves nothing', async () => {
    const provider: CredentialProvider = { id: 'api', label: 'API', fields: [{ name: 'port', label: 'Port', type: 'number' }] }
    function Demo() {
      return <CredentialForm source={React.useMemo(() => restCredentials(createClient({ fetch: async () => new Response('{}') }), '/credentials'), [])} provider={provider} onSaved={saved} onCancel={() => {}} />
    }
    const saved = vi.fn()
    const t = setup(<Demo />)
    await t.user.type(field(/^Name/), 'box')
    await t.user.type(field('Port'), '-')
    await t.user.click(screen.getByRole('button', { name: /Save|Add|Create/ }))
    expect(field('Port')).toHaveAccessibleDescription('Complete the number, or clear it')
    expect(saved).not.toHaveBeenCalled()
    expect(t.written()).toEqual([])
  })

  it('the cleanup dialog asks nothing on Enter', async () => {
    function Demo() {
      return <CleanupDialog category={{ id: 'logs', label: 'Logs', description: '', count: 1, bytes: 1, cleanable: true }} defaultDays={30} onClose={() => {}} />
    }
    const t = setup(<Demo />)
    await t.user.clear(field('Remove what is older than'))
    await t.user.type(field('Remove what is older than'), '-{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent('Complete the number, or clear it')
    expect(t.written()).toEqual([])
  })
})

describe('outside a form of the library', () => {
  it('says it below the input when it is left, once for both days of a range', async () => {
    const user = userEvent.setup()
    render(<DateRangeInput aria-label="Period" value={{ from: '2030-01-01', to: '2030-01-31' }} onValueChange={() => {}} />)
    field('From').focus()
    partly(field('From'), true)
    partly(field('To'), true)
    await user.tab()
    await user.tab()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(field('From')).toHaveAccessibleDescription('Complete the date, or clear it')
    expect(field('To')).toHaveAttribute('aria-invalid', 'true')
  })

  it('says it on leaving a form that nothing can send', async () => {
    const user = userEvent.setup()
    render(
      <form>
        <DateInput aria-label="Day" value={undefined} onValueChange={() => {}} />
        <button type="submit" disabled>
          Save
        </button>
      </form>,
    )
    field('Day').focus()
    partly(field('Day'), true)
    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent('Complete the date, or clear it')
  })

  it('holdIncomplete keeps a form of the application back and keeps the input', async () => {
    const send = vi.fn()
    const user = userEvent.setup()
    render(
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!holdIncomplete(e.currentTarget)) send()
        }}
      >
        <DateTimeInput aria-label="At" value={undefined} onValueChange={() => {}} />
        <Input aria-label="Count" type="number" />
        <NumberInput aria-label="Size" value={1} onValueChange={() => {}} />
        <Field label="Own">{(p) => <input {...p} type="date" />}</Field>
        <button>Save</button>
      </form>,
    )
    const at = field('At')
    partly(at, true)
    await user.click(save())
    expect(send).not.toHaveBeenCalled()
    expect(field('At')).toBe(at)
    expect(at).toHaveAccessibleDescription('Complete the date and time, or clear it')
    await waitFor(() => expect(at).toHaveFocus())

    partly(at, false)
    act(() => void at.blur())
    partly(field('Own'), true)
    const report = vi.spyOn(field('Own'), 'reportValidity')
    await user.click(save())
    expect(send).not.toHaveBeenCalled()
    await waitFor(() => expect(report).toHaveBeenCalled())

    partly(field('Own'), false)
    await user.click(save())
    expect(send).toHaveBeenCalledOnce()
  })

  it('does not hold what nobody can finish', () => {
    render(
      <form aria-label="Form">
        <input aria-label="Off" type="date" disabled />
        <input aria-label="Kept" type="date" readOnly />
      </form>,
    )
    partly(field('Off'), true)
    partly(field('Kept'), true)
    expect(holdIncomplete(screen.getByRole('form'))).toBe(false)
  })
})

describe('what a message must not move', () => {
  it.each([
    ['with a button that does not send', <button key="b" type="button">Other</button>],
    ['with a button of another form', <button key="b" type="submit" form="none">Other</button>],
  ])('waits until a press is over, %s', async (_, button) => {
    const user = userEvent.setup()
    render(
      <>
        <DateInput aria-label="Day" value={undefined} onValueChange={() => {}} />
        {button}
      </>,
    )
    field('Day').focus()
    partly(field('Day'), true)
    const other = screen.getByRole('button', { name: 'Other' })
    await user.pointer({ keys: '[MouseLeft>]', target: other })
    await act(() => new Promise((done) => setTimeout(done, 5)))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await user.pointer({ keys: '[/MouseLeft]', target: other })
    expect(await screen.findByRole('alert')).toHaveTextContent('Complete the date, or clear it')
  })

  it('leaves it to the send where a button outside the form sends it', async () => {
    const user = userEvent.setup()
    render(
      <>
        <form id="away">
          <DateInput aria-label="Day" value={undefined} onValueChange={() => {}} />
        </form>
        <button type="submit" form="away">
          Save
        </button>
      </>,
    )
    field('Day').focus()
    partly(field('Day'), true)
    await user.tab()
    await act(() => new Promise((done) => setTimeout(done, 5)))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('a field with several controls', () => {
  it('marks and focuses the unfinished one, also the second time', async () => {
    const user = userEvent.setup()
    render(
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          holdIncomplete(e.currentTarget)
        }}
      >
        <Field label="Period">{(p) => <DateRangeInput {...p} value={{ from: '2030-01-01', to: '2030-01-31' }} onValueChange={() => {}} />}</Field>
        <button>Save</button>
      </form>,
    )
    partly(field('To'), true)
    for (let i = 0; i < 2; i++) {
      await user.click(save())
      await waitFor(() => expect(field('To')).toHaveFocus())
      expect(field(/Period|From/)).not.toHaveAttribute('aria-invalid')
      expect(field('To')).toHaveAttribute('aria-invalid', 'true')
    }
  })
})

describe('a dialog inside a field', () => {
  it('says it in the dialog', async () => {
    const user = userEvent.setup()
    render(
      <Field label="Around">
        <div>
          <Dialog open>
            <DialogContent title="Pick">
              <DateInput aria-label="Day" value={undefined} onValueChange={() => {}} />
            </DialogContent>
          </Dialog>
        </div>
      </Field>,
    )
    field('Day').focus()
    partly(field('Day'), true)
    await user.keyboard('{Enter}')
    expect(screen.getByRole('dialog')).toContainElement(screen.getByRole('alert'))
    expect(field('Day')).toHaveAccessibleDescription('Complete the date, or clear it')
  })
})

describe('the value while a field is partly filled', () => {
  function Range({ seen }: { seen: (v: DateRange) => void }) {
    const [value, setValue] = React.useState<DateRange>({ from: '2030-01-01', to: '2030-01-31' })
    const [shown, setShown] = React.useState(true)
    const change = (v: DateRange) => {
      seen(v)
      setValue(v)
    }
    return (
      <>
        {shown && <DateRangeInput value={value} onValueChange={change} />}
        <button type="button" onClick={() => setShown((s) => !s)}>
          Toggle
        </button>
        <button type="button" onClick={() => setValue({ from: '2031-05-05', to: undefined })}>
          Outside
        </button>
      </>
    )
  }

  it('stays the last whole one, also when the field goes away', async () => {
    const user = userEvent.setup()
    const seen = vi.fn()
    render(<Range seen={seen} />)
    halfEmpty(field('From'))
    expect(seen).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Toggle' }))
    await user.click(screen.getByRole('button', { name: 'Toggle' }))
    expect(field('From')).toHaveValue('2030-01-01')
  })

  it('goes when the last part is taken away, which only a key tells', () => {
    const seen = vi.fn()
    render(<Range seen={seen} />)
    halfEmpty(field('From'))
    partly(field('From'), false)
    fireEvent.keyUp(field('From'), { key: 'Backspace' })
    expect(seen).toHaveBeenCalledExactlyOnceWith({ from: undefined, to: '2030-01-31' })
  })

  it.each([
    ['Enter', { key: 'Enter' }],
    ['a shortcut', { key: 'Control', ctrlKey: true }],
  ])('is gone at %s, before the last Backspace is released', (_, key) => {
    const seen = vi.fn()
    render(<Range seen={seen} />)
    halfEmpty(field('From'))
    partly(field('From'), false)
    fireEvent.keyDown(field('From'), key)
    expect(seen).toHaveBeenCalledExactlyOnceWith({ from: undefined, to: '2030-01-31' })
  })

  it('is not written back by a render before the key is released', async () => {
    const seen = vi.fn()
    const { rerender } = render(<DateInput aria-label="Day" value="2030-01-15" onValueChange={seen} />)
    halfEmpty(field('Day'))
    partly(field('Day'), false)
    rerender(<DateInput aria-label="Day" value="2030-01-15" onValueChange={seen} />)
    expect(field('Day')).toHaveValue('')
    fireEvent.keyUp(field('Day'), { key: 'Backspace' })
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
  })

  it('is noticed at the send when no event told, which holds that one send', async () => {
    const send = vi.fn()
    render(<Bound send={send} />)
    halfEmpty(field('At'))
    partly(field('At'), false)
    const form = field('At').form!
    await act(async () => form.requestSubmit())
    expect(send).not.toHaveBeenCalled()
    await act(async () => form.requestSubmit())
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...stored, at: undefined })
  })

  it('gives way to another one from outside', async () => {
    const user = userEvent.setup()
    render(<Range seen={() => {}} />)
    halfEmpty(field('From'))
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(field('From')).toHaveValue('2031-05-05')
  })

  it('keeps a number while only a sign is typed', () => {
    const seen = vi.fn()
    render(<NumberInput aria-label="Size" value={5} onValueChange={seen} />)
    fireEvent.change(field('Size'), { target: { value: '-' } })
    expect(seen).not.toHaveBeenCalled()
    expect(field('Size')).toHaveValue('-')
    fireEvent.change(field('Size'), { target: { value: '' } })
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
  })

  it('is shown again by Discard', async () => {
    const user = userEvent.setup()
    function Discarded() {
      const form = useAppForm({ defaultValues: { name: 'a', day: '2030-01-15' } })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="name">{(f) => <f.TextField label="Name" />}</form.AppField>
            <form.AppField name="day">{(f) => <f.DateField label="Day" />}</form.AppField>
            <form.ResetButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    render(<Discarded />)
    await user.type(screen.getByLabelText('Name'), 'b')
    halfEmpty(field('Day'))
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    expect(field('Day')).toHaveValue('2030-01-15')
  })
})
