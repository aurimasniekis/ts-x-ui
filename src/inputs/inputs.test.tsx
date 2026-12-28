import * as React from 'react'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiProvider } from '../api/context.js'
import { createClient } from '../api/client.js'
import { accepts, Combobox, ColorInput, CronInput, DateRangeInput, DateTimeInput, describeCron, DurationInput, durationText, FileDropzone, KeyValueEditor, MultiSelect, nextRuns, parseCron, parseDuration, RegexInput, RetentionPolicyInput, SecretInput, secretFields, TagsInput, TimezoneSelect, useFileUpload, useUploads, type ComboboxOption, type KeyValue, type SecretValue } from './index.js'

const options: ComboboxOption[] = [
  { value: 'a', label: 'Apple', group: 'Fruit' },
  { value: 'b', label: 'Banana', group: 'Fruit', disabled: true },
  { value: 'c', label: 'Carrot', group: 'Vegetables', keywords: ['orange'] },
  { value: 'd', label: 'Date', group: 'Fruit' },
]

describe('Combobox', () => {
  it('filters, skips disabled options and picks with the keyboard', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    render(<Combobox aria-label="Food" options={options} defaultValue={null} onValueChange={change} />)
    const input = screen.getByRole('combobox', { name: 'Food' })
    await user.click(input)
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Apple', 'Banana', 'Date', 'Carrot'])
    await user.keyboard('{ArrowDown}{ArrowDown}')
    // Banana is disabled, so the second step lands on Date.
    expect(document.getElementById(input.getAttribute('aria-activedescendant')!)).toHaveTextContent('Date')
    await user.keyboard('{Enter}')
    expect(change).toHaveBeenLastCalledWith('d', options[3])
    expect(input).toHaveValue('Date')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    await user.type(input, 'orange')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('Date')
  })

  it('does not submit the form with Enter while the list is open', async () => {
    const user = userEvent.setup()
    const submit = vi.fn((e: React.FormEvent) => e.preventDefault())
    render(
      <form onSubmit={submit}>
        <Combobox aria-label="Food" options={options} />
        <button>Go</button>
      </form>,
    )
    await user.type(screen.getByRole('combobox'), 'app{Enter}')
    expect(submit).not.toHaveBeenCalled()
    expect(screen.getByRole('combobox')).toHaveValue('Apple')
  })

  it('loads from the server and drops answers to an older text', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async (q: string, signal: AbortSignal) => {
      if (q === 'x') await new Promise((r) => setTimeout(r, 60))
      return signal.aborted ? [] : [{ value: q || 'none', label: `Result ${q}` }]
    })
    render(<Combobox aria-label="Find" load={load} debounceMs={5} />)
    await user.type(screen.getByRole('combobox'), 'x')
    await waitFor(() => expect(load).toHaveBeenCalledWith('x', expect.anything()))
    await user.type(screen.getByRole('combobox'), 'y')
    await screen.findByRole('option', { name: 'Result xy' })
    await act(() => new Promise((r) => setTimeout(r, 80)))
    expect(screen.queryByRole('option', { name: 'Result x' })).toBeNull()
  })

  it('says when loading failed, creates and clears', async () => {
    const user = userEvent.setup()
    const create = vi.fn()
    const { rerender } = render(<Combobox aria-label="Find" load={() => Promise.reject(new Error('no'))} debounceMs={0} />)
    await user.click(screen.getByRole('combobox'))
    await screen.findByText('The options could not be loaded.')
    await user.keyboard('{Escape}')
    rerender(<Combobox aria-label="Find" options={options} onCreate={create} clearable defaultValue={null} />)
    await user.type(screen.getByRole('combobox'), 'Fig')
    await user.click(screen.getByRole('option', { name: /Create/ }))
    expect(create).toHaveBeenCalledWith('Fig')
    await user.click(screen.getByRole('combobox'))
    await user.click(screen.getByRole('option', { name: 'Apple' }))
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByRole('combobox')).toHaveValue('')
  })

  it.each([
    ['Combobox', <Combobox key="c" aria-label="Food" options={options} renderFooter={() => <button>Manage</button>} />],
    ['MultiSelect', <MultiSelect key="m" aria-label="Food" options={options} value={[]} onValueChange={() => {}} renderFooter={() => <button>Manage</button>} />],
  ])('gives the focus to the field when Escape closes a %s from its footer', async (_, field) => {
    const user = userEvent.setup()
    render(field)
    const input = screen.getByRole('combobox')
    await user.click(input)
    act(() => screen.getByRole('button', { name: 'Manage' }).focus())
    await user.keyboard('{Escape}')
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveFocus()
  })

  it.each(['Combobox', 'MultiSelect'])('gives the focus to the field when a button of its footer closes a %s', async (kind) => {
    const user = userEvent.setup()
    let elsewhere = false
    const footer = ({ close }: { close: () => void }) => (
      <button
        onClick={() => {
          if (elsewhere) screen.getByLabelText('Other').focus()
          close()
        }}
      >
        Manage
      </button>
    )
    render(
      <>
        {kind === 'Combobox' ? <Combobox aria-label="Food" options={options} renderFooter={footer} /> : <MultiSelect aria-label="Food" options={options} value={[]} onValueChange={() => {}} renderFooter={footer} />}
        <input aria-label="Other" />
      </>,
    )
    const input = screen.getByRole('combobox')
    await user.click(input)
    await user.click(screen.getByRole('button', { name: 'Manage' }))
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(input).toHaveFocus()
    // Focus that the application has moved stays.
    elsewhere = true
    await user.click(input)
    await user.click(screen.getByRole('button', { name: 'Manage' }))
    expect(input).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByLabelText('Other')).toHaveFocus()
  })

  it('can be customized: renderers, class names, slots', async () => {
    const user = userEvent.setup()
    render(<Combobox aria-label="Provider" options={options} value="a" renderOption={(o, s) => <b data-testid={`opt-${o.value}`}>{s.selected ? 'chosen' : 'free'}</b>} renderValue={(o) => <i>{o.label}!</i>} renderFooter={({ close }) => <button onClick={close}>Manage</button>} classNames={{ option: 'my-option', root: ({ open }) => (open ? 'is-open' : 'is-closed') }} slotProps={{ list: { 'data-testid': 'list' } }} />)
    expect(screen.getByText('Apple!')).toBeInTheDocument()
    await user.click(screen.getByRole('combobox'))
    expect(screen.getByTestId('opt-a')).toHaveTextContent('chosen')
    expect(screen.getByRole('option', { name: 'Carrot' })).toHaveClass('my-option')
    expect(screen.getByTestId('list')).toHaveAttribute('role', 'listbox')
    expect(document.querySelector('.is-open')).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Manage' }))
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})

it('MultiSelect toggles options, stays open and removes with Backspace', async () => {
  const user = userEvent.setup()
  function Demo() {
    const [v, setV] = React.useState<string[]>(['a'])
    return <MultiSelect aria-label="Foods" options={options} value={v} onValueChange={setV} />
  }
  render(<Demo />)
  await user.click(screen.getByRole('combobox'))
  await user.click(screen.getByRole('option', { name: 'Carrot' }))
  expect(screen.getByRole('listbox')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Remove Carrot' })).toBeInTheDocument()
  expect(screen.getByRole('combobox')).toHaveFocus()
  await user.keyboard('{Backspace}')
  expect(screen.queryByRole('button', { name: 'Remove Carrot' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Remove Apple' }))
  expect(screen.queryByRole('button', { name: 'Remove Apple' })).toBeNull()
})

it('TagsInput adds with Enter, comma, paste and on blur, without duplicates', async () => {
  const user = userEvent.setup()
  const seen = vi.fn()
  function Demo() {
    const [v, setV] = React.useState<string[]>([])
    seen(v)
    return <TagsInput aria-label="Tags" value={v} onValueChange={setV} />
  }
  render(<Demo />)
  const input = screen.getByLabelText('Tags')
  await user.type(input, 'one{Enter}two,one,')
  await user.click(input)
  await user.paste('three, four')
  await user.type(input, 'five')
  await user.tab()
  expect(seen).toHaveBeenLastCalledWith(['one', 'two', 'three', 'four', 'five'])
})

it('KeyValueEditor edits rows and reports duplicates', async () => {
  const user = userEvent.setup()
  function Demo() {
    const [v, setV] = React.useState<KeyValue[]>([{ key: 'a', value: '1' }])
    return <KeyValueEditor aria-label="Env" value={v} onValueChange={setV} />
  }
  render(<Demo />)
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await user.type(screen.getByLabelText('Name 2'), 'a')
  expect(screen.getByRole('alert')).toHaveTextContent('Used twice: a')
  await user.click(screen.getAllByRole('button', { name: 'Remove a' })[0]!)
  expect(screen.queryByRole('alert')).toBeNull()
})

describe('durations', () => {
  it.each([['30s', 30], ['5m', 300], ['1h 30m', 5400], ['1.5h', 5400], ['90', 90], ['2d', 172_800], ['5x', undefined], ['', undefined]])('reads %s', (t, n) => expect(parseDuration(t)).toBe(n))
  it('writes what it reads', () => {
    for (const n of [0, 1, 59, 60, 3661, 90_061]) expect(parseDuration(durationText(n))).toBe(n)
    expect(durationText(5400)).toBe('1h 30m')
  })
  it('reports seconds and limits', async () => {
    const user = userEvent.setup()
    const change = vi.fn()
    function Demo() {
      const [v, setV] = React.useState<number>()
      return <DurationInput aria-label="Wait" value={v} onValueChange={(s, error) => (change(s, error), setV(s))} max={3600} />
    }
    render(<Demo />)
    const input = screen.getByLabelText('Wait')
    await user.type(input, '5m')
    expect(change).toHaveBeenLastCalledWith(300, undefined)
    await user.clear(input)
    await user.type(input, '2h')
    expect(change).toHaveBeenLastCalledWith(undefined, 'At most 1h')
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('cron', () => {
  it('explains expressions', () => {
    expect(describeCron('*/15 * * * *')).toBe('Every 15 minutes')
    expect(describeCron('0 3 * * *')).toBe('At 03:00')
    expect(describeCron('30 9 * * 1-5')).toBe('At 09:30, on Monday to Friday')
    expect(describeCron('0 0 1 jan *')).toBe('At 00:00, on day 1 of the month, in January')
    expect(describeCron('@weekly')).toBe('At 00:00, on Sunday')
    expect(describeCron('0 */2 * * *')).toBe('On the hour, every 2 hours')
  })
  it.each(['60 * * * *', '* * *', '5-1 * * * *', '*/0 * * * *', '@never', 'a * * * *'])('refuses %s', (e) => expect(() => parseCron(e)).toThrow())
  const runs = (e: string, from: string, timeZone = 'UTC', count = 2) => nextRuns(e, { from: new Date(from), timeZone, count }).map((d) => d.toISOString())
  it('finds the next runs, in a time zone and over a clock change', () => {
    expect(runs('0 3 * * *', '2026-01-01T03:00:00Z')).toEqual(['2026-01-02T03:00:00.000Z', '2026-01-03T03:00:00.000Z'])
    expect(runs('0 0 29 2 *', '2026-01-01T00:00:00Z', 'UTC', 1)).toEqual(['2028-02-29T00:00:00.000Z'])
    // Day of month or day of week: either is enough.
    expect(runs('0 0 13 * 5', '2026-02-01T00:00:00Z')).toEqual(['2026-02-06T00:00:00.000Z', '2026-02-13T00:00:00.000Z'])
    // Vilnius skips 03:00 to 04:00 on 29 March 2026.
    expect(runs('30 3 * * *', '2026-03-28T00:00:00Z', 'Europe/Vilnius')).toEqual(['2026-03-28T01:30:00.000Z', '2026-03-30T00:30:00.000Z'])
    expect(runs('0 0 31 2 *', '2026-01-01T00:00:00Z')).toEqual([])
  })
  it('shows them', () => {
    const { rerender } = render(<CronInput aria-label="When" value="0 3 * * *" onValueChange={() => {}} timeZone="UTC" />)
    expect(screen.getByText('At 03:00')).toBeInTheDocument()
    rerender(<CronInput aria-label="When" value="nope" onValueChange={() => {}} />)
    expect(screen.getByLabelText('When')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('SecretInput', () => {
  it('keeps, replaces and clears, and never erases by accident', async () => {
    const user = userEvent.setup()
    let last: SecretValue = { action: 'keep' }
    function Demo() {
      const [v, setV] = React.useState<SecretValue>({ action: 'keep' })
      last = v
      return <SecretInput aria-label="Token" stored value={v} onValueChange={setV} />
    }
    render(<Demo />)
    expect(screen.queryByLabelText('Token')).toBeNull()
    expect(secretFields('token', last)).toEqual({})
    await user.click(screen.getByRole('button', { name: 'Replace' }))
    // Replacing with nothing is not removing.
    expect(secretFields('token', last)).toEqual({})
    await user.type(screen.getByLabelText('Token'), 's3')
    expect(secretFields('token', last)).toEqual({ token: 's3' })
    await user.click(screen.getByRole('button', { name: 'Keep stored' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(secretFields('token', last)).toEqual({ clear_token: true })
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(last).toEqual({ action: 'keep' })
  })
  it('is a password field when nothing is stored', async () => {
    const change = vi.fn()
    render(<SecretInput aria-label="Token" stored={false} value={{ action: 'keep' }} onValueChange={change} />)
    fireEvent.change(screen.getByLabelText('Token'), { target: { value: 'x' } })
    expect(change).toHaveBeenCalledWith({ action: 'replace', value: 'x' })
    expect(screen.getByLabelText('Token')).toHaveAttribute('type', 'password')
  })
})

it('dates and instants', () => {
  const range = vi.fn()
  render(<DateRangeInput value={{ from: '2026-02-01', to: '2026-01-01' }} onValueChange={range} />)
  expect(screen.getByLabelText('From')).toHaveAttribute('aria-invalid', 'true')
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-01' } })
  expect(range).toHaveBeenCalledWith({ from: '2026-02-01', to: '2026-03-01' })
  const at = vi.fn()
  render(<DateTimeInput aria-label="At" value={undefined} onValueChange={at} />)
  fireEvent.change(screen.getByLabelText('At'), { target: { value: '2026-05-01T10:30' } })
  expect(at).toHaveBeenCalledWith(new Date(2026, 4, 1, 10, 30).toISOString())
})

it('RetentionPolicyInput switches between forever and days', async () => {
  const user = userEvent.setup()
  const seen = vi.fn()
  function Demo() {
    const [v, setV] = React.useState<number | null | undefined>(null)
    seen(v)
    return <RetentionPolicyInput value={v} onValueChange={setV} suggestedDays={30} />
  }
  render(<Demo />)
  await user.click(screen.getByRole('radio', { name: 'Delete after' }))
  expect(screen.getByLabelText('Days to keep')).toHaveValue('30')
  await user.click(screen.getByRole('radio', { name: 'Keep forever' }))
  expect(seen).toHaveBeenLastCalledWith(null)
})

it('RegexInput, ColorInput and TimezoneSelect check what is typed', async () => {
  const user = userEvent.setup()
  render(<RegexInput aria-label="Pattern" value="^a" onValueChange={() => {}} samples={['ab', 'ba']} />)
  expect(within(screen.getByRole('list', { name: 'Samples' })).getAllByRole('listitem')[0]).toHaveTextContent('ab matches')
  render(<RegexInput aria-label="Broken" value="(" onValueChange={() => {}} />)
  expect(screen.getByLabelText('Broken')).toHaveAttribute('aria-invalid', 'true')
  render(<ColorInput aria-label="Colour" value="#12" onValueChange={() => {}} />)
  expect(screen.getByLabelText('Colour')).toHaveAttribute('aria-invalid', 'true')
  const zone = vi.fn()
  render(<TimezoneSelect aria-label="Zone" value={null} onValueChange={zone} />)
  await user.type(screen.getByRole('combobox', { name: 'Zone' }), 'vilnius{Enter}')
  expect(zone).toHaveBeenCalledWith('Europe/Vilnius', expect.anything())
})

describe('uploads', () => {
  it('checks accept lists', () => {
    expect(accepts({ name: 'a.ZIP', type: '' }, '.zip,image/*')).toBe(true)
    expect(accepts({ name: 'a.png', type: 'image/png' }, '.zip,image/*')).toBe(true)
    expect(accepts({ name: 'a.txt', type: 'text/plain' }, '.zip,image/*')).toBe(false)
  })
  it('sends with progress, reports refusals and retries', async () => {
    const user = userEvent.setup()
    const client = createClient()
    let attempts = 0
    let finish: () => void = () => {}
    client.upload = vi.fn(async (_path, body, o) => {
      attempts++
      expect((body as FormData).get('file')).toBeInstanceOf(File)
      if (attempts === 1) throw new Error('x')
      o?.onProgress?.(0.5)
      await new Promise<void>((r) => (finish = r))
      return { id: 'r1' } as never
    })
    const done = vi.fn()
    function Demo() {
      const uploads = useFileUpload<{ id: string }>({ path: '/imports', field: 'file', accept: '.zip', multiple: true, onDone: done })
      return <FileDropzone title="Imports" accept=".zip" multiple onFiles={uploads.add} uploads={uploads} />
    }
    render(
      <ApiProvider client={client}>
        <Demo />
      </ApiProvider>,
    )
    fireEvent.drop(screen.getByRole('group', { name: 'Imports' }), { dataTransfer: { files: [new File(['a'], 'a.zip'), new File(['b'], 'b.txt')] } })
    expect(await screen.findByText('This kind of file is not accepted.')).toBeInTheDocument()
    await screen.findByText('Something went wrong. Try again.')
    // Trying a refused file again does not send it.
    await user.click(screen.getByRole('button', { name: 'Try b.txt again' }))
    expect(attempts).toBe(1)
    await user.click(screen.getByRole('button', { name: 'Try a.zip again' }))
    expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
    await act(async () => finish())
    expect(await screen.findByText('Done')).toBeInTheDocument()
    expect(done).toHaveBeenCalledWith({ id: 'r1' }, expect.objectContaining({ name: 'a.zip' }))
  })
  it('sends nothing more once the list has left the page', async () => {
    const sent: string[] = []
    const finish: (() => void)[] = []
    const { result, unmount } = renderHook(() => useUploads({ upload: (file) => (sent.push(file.name), new Promise<void>((r) => finish.push(r))), multiple: true, concurrency: 1 }))
    act(() => result.current.add([new File(['a'], 'a.txt'), new File(['b'], 'b.txt')]))
    unmount()
    await act(async () => finish[0]!())
    expect(sent).toEqual(['a.txt'])
  })
  it('keeps sending in strict mode', async () => {
    const sent: string[] = []
    const { result } = renderHook(() => useUploads({ upload: async (file) => void sent.push(file.name), multiple: true, concurrency: 1 }), { wrapper: React.StrictMode })
    await act(async () => result.current.add([new File(['a'], 'a.txt'), new File(['b'], 'b.txt')]))
    expect(sent).toEqual(['a.txt', 'b.txt'])
  })
})
