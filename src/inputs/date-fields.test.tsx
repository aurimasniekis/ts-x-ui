import * as React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { hydrateRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DateInput, DateRangeInput, DateTimeInput, TimeInput, type DateRange } from './index.js'

const at = (name = 'At') => screen.getByLabelText<HTMLInputElement>(name, { selector: 'input' })
/** As somebody does it in the field or its picker. */
const set = (value: string, name?: string) => fireEvent.input(at(name), { target: { value } })

interface Props {
  value: string | undefined
  onValueChange: (v: string | undefined) => void
  clearable?: boolean
  required?: boolean
  disabled?: boolean
  readOnly?: boolean
  'aria-label': string
}
const fields: { name: string; Field: React.ComponentType<Props>; first: string; second: string; text: [string, string]; clear: string }[] = [
  { name: 'DateInput', Field: DateInput, first: '2026-07-01', second: '2026-08-02', text: ['2026-07-01', '2026-08-02'], clear: 'Clear date' },
  { name: 'TimeInput', Field: TimeInput, first: '09:30', second: '17:45', text: ['09:30', '17:45'], clear: 'Clear time' },
  { name: 'DateTimeInput', Field: (p) => <DateTimeInput timeZone="Europe/Vilnius" {...p} />, first: '2026-07-01T06:30:00.000Z', second: '2026-08-02T06:30:00.000Z', text: ['2026-07-01T09:30', '2026-08-02T09:30'], clear: 'Clear date and time' },
]

describe.each(fields)('$name', ({ Field, first, second, text, clear }) => {
  function Kept({ start, seen, ...props }: Partial<Props> & { start?: string; seen?: (v: string | undefined) => void }) {
    const [value, setValue] = React.useState(start)
    return (
      <>
        <Field
          aria-label="At"
          {...props}
          value={value}
          onValueChange={(v) => {
            seen?.(v)
            setValue(v)
          }}
        />
        <button type="button" onClick={() => setValue(second)}>
          Outside
        </button>
      </>
    )
  }

  it('keeps the default value empty, after typing, a value from outside and a re-render', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<Kept start={first} />)
    const empty = (shown: string) => {
      expect(at()).toHaveValue(shown)
      expect(at().defaultValue).toBe('')
      expect(at()).not.toHaveAttribute('value')
    }
    empty(text[0])
    set(text[1])
    empty(text[1])
    set(text[0])
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    empty(text[1])
    rerender(<Kept required />)
    empty(text[1])
  })

  it('reports undefined when it is set back to its default value, as "Reset" on an iPhone does', () => {
    const seen = vi.fn()
    render(<Kept start={first} seen={seen} />)
    set(at().defaultValue)
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(at()).toHaveValue('')
  })

  it('ends empty when the picker fills an empty field as it opens and is then reset', () => {
    const seen = vi.fn()
    render(<Kept seen={seen} />)
    at().focus()
    set(text[1])
    set(at().defaultValue)
    expect(seen).toHaveBeenLastCalledWith(undefined)
    expect(seen).toHaveBeenCalledTimes(2)
    expect(at()).toHaveValue('')
  })

  it('goes back to a value that the application keeps', () => {
    const seen = vi.fn()
    render(<Field aria-label="At" value={first} onValueChange={seen} />)
    set('')
    expect(seen).toHaveBeenCalledWith(undefined)
    expect(at()).toHaveValue(text[0])
  })

  it('keeps showing its value when the form around it is reset', async () => {
    const seen = vi.fn()
    render(
      <form aria-label="Form">
        <Kept start={first} seen={seen} />
      </form>,
    )
    act(() => screen.getByRole<HTMLFormElement>('form').reset())
    await vi.waitFor(() => expect(at()).toHaveValue(text[0]))
    expect(seen).not.toHaveBeenCalled()
  })

  it('is empty when the application empties its value on a reset of the form', async () => {
    const user = userEvent.setup()
    function Form() {
      const [value, setValue] = React.useState<string | undefined>(first)
      return (
        <form onReset={() => setValue(undefined)}>
          <Field aria-label="At" value={value} onValueChange={setValue} />
          <button type="reset">Start over</button>
        </form>
      )
    }
    render(<Form />)
    await user.click(screen.getByRole('button', { name: 'Start over' }))
    await act(() => new Promise((r) => setTimeout(r, 5)))
    expect(at()).toHaveValue('')
  })

  it('shows its value in HTML from the server, and empties the default value on the client', async () => {
    const seen = vi.fn()
    const page = <Kept start={first} seen={seen} />
    const root = document.body.appendChild(document.createElement('div'))
    root.innerHTML = renderToString(page)
    expect(at()).toHaveAttribute('value', text[0])
    const server = at()
    const error = vi.spyOn(console, 'error')
    const hydrated = await act(async () => hydrateRoot(root, page))
    expect(at()).toBe(server)
    expect(at()).toHaveValue(text[0])
    expect(at()).not.toHaveAttribute('value')
    expect(error).not.toHaveBeenCalled()
    set('')
    expect(seen).toHaveBeenCalledWith(undefined)
    act(() => hydrated.unmount())
    root.remove()
    error.mockRestore()
  })

  it.each(['mouse', 'keyboard'])('is emptied by its clear button, with the %s', async (by) => {
    const user = userEvent.setup()
    const seen = vi.fn()
    const blur = vi.fn()
    render(<Kept start={first} seen={seen} clearable />)
    at().addEventListener('blur', blur)
    const field = at()
    field.focus()
    if (by === 'mouse') await user.click(screen.getByRole('button', { name: clear }))
    else {
      // jsdom has no parts inside a date field, so one step of Tab is enough.
      await user.tab()
      expect(screen.getByRole('button', { name: clear })).toHaveFocus()
      await user.keyboard('{Enter}')
    }
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(at()).toBe(field)
    expect(field).toHaveValue('')
    expect(field).toHaveFocus()
    if (by === 'mouse') expect(blur).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: clear })).not.toBeInTheDocument()
    // The field stays the same element when there is a value again.
    set(text[1])
    expect(at()).toBe(field)
    expect(screen.getByRole('button', { name: clear })).toBeInTheDocument()
  })

  it('keeps the focus out of the field after a tap', async () => {
    const user = userEvent.setup()
    const seen = vi.fn()
    render(<Kept start={first} seen={seen} clearable />)
    const focus = vi.fn()
    at().addEventListener('focus', focus)
    await user.pointer({ keys: '[TouchA]', target: screen.getByRole('button', { name: clear }) })
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(at()).toHaveValue('')
    expect(focus).not.toHaveBeenCalled()
  })

  it('has the focus after the keyboard, also when a finger touched the button before', async () => {
    const user = userEvent.setup()
    render(<Kept start={first} clearable />)
    const button = screen.getByRole('button', { name: clear })
    // A touch that became a scroll: no click follows.
    fireEvent.pointerDown(button, { pointerType: 'touch' })
    act(() => button.focus())
    await user.keyboard(' ')
    expect(at()).toHaveFocus()
  })

  const onTouchScreen = (coarse: boolean) => vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: coarse && q === '(pointer: coarse)' }) as MediaQueryList)
  // The application keeps the value, so the button stays for the next click.
  const clicked = () => {
    render(<Field aria-label="At" clearable value={first} onValueChange={() => {}} />)
    const button = screen.getByRole('button', { name: clear })
    return {
      button,
      /** Whether the click brought the focus into the field. */
      focuses: (detail = 1) => {
        act(() => at().blur())
        fireEvent.click(button, { detail })
        return document.activeElement === at()
      },
    }
  }

  it.each([
    [true, false],
    [false, true],
  ])('takes a click that nothing came before, with a coarse pointer %s, for one that may focus: %s', (coarse, focused) => {
    const media = onTouchScreen(coarse)
    const { focuses } = clicked()
    expect(focuses(0)).toBe(focused)
    expect(focuses(1)).toBe(focused)
    media.mockRestore()
  })

  it('goes by what came before each click, and only that one', () => {
    const media = onTouchScreen(true)
    const { button, focuses } = clicked()
    const press = (pointerType: string) => fireEvent.pointerDown(button, { pointerType })
    // VoiceOver on iOS: touch events, then a click that has no detail in some versions.
    press('touch')
    expect(focuses(0)).toBe(false)
    press('mouse')
    expect(focuses()).toBe(true)
    expect(focuses()).toBe(false)
    press('touch')
    expect(focuses()).toBe(false)
    fireEvent.keyDown(button, { key: 'Enter' })
    expect(focuses(0)).toBe(true)
    expect(focuses(0)).toBe(false)
    // A touch that became a scroll, then the keyboard.
    press('touch')
    fireEvent.pointerCancel(button)
    fireEvent.keyDown(button, { key: ' ' })
    expect(focuses(0)).toBe(true)
    // A press that no click followed.
    press('mouse')
    fireEvent.pointerCancel(button)
    expect(focuses()).toBe(false)
    // Leaving the button with Tab is no click.
    fireEvent.keyDown(button, { key: 'Tab' })
    expect(focuses(0)).toBe(false)
    fireEvent.keyDown(button, { key: 'Enter', ctrlKey: true })
    fireEvent.blur(button)
    expect(focuses(0)).toBe(false)
    media.mockRestore()
  })

  it('has no clear button unless asked, or when it cannot be emptied', () => {
    const none = () => {}
    const { rerender } = render(<Field aria-label="At" value={first} onValueChange={none} />)
    const button = () => screen.queryByRole('button', { name: clear })
    expect(button()).not.toBeInTheDocument()
    for (const not of [{ required: true }, { disabled: true }, { readOnly: true }]) {
      rerender(<Field aria-label="At" clearable value={first} onValueChange={none} {...not} />)
      expect(button()).not.toBeInTheDocument()
    }
    rerender(<Field aria-label="At" clearable value={undefined} onValueChange={none} />)
    expect(button()).not.toBeInTheDocument()
    rerender(<Field aria-label="At" clearable value={first} onValueChange={none} />)
    expect(button()).toBeInTheDocument()
  })
})

it('clears each day of a DateRangeInput by itself', async () => {
  const user = userEvent.setup()
  const seen = vi.fn()
  function Range() {
    const [value, setValue] = React.useState<DateRange>({ from: '2026-07-01', to: '2026-07-31' })
    return (
      <DateRangeInput
        clearable
        value={value}
        onValueChange={(v) => {
          seen(v)
          setValue(v)
        }}
      />
    )
  }
  render(<Range />)
  await user.click(screen.getByRole('button', { name: 'Clear from date' }))
  expect(seen).toHaveBeenLastCalledWith({ from: undefined, to: '2026-07-31' })
  expect([at('From').value, at('To').value]).toEqual(['', '2026-07-31'])
  expect(at('From')).toHaveFocus()
  expect(at('From').defaultValue + at('To').defaultValue).toBe('')
  await user.click(screen.getByRole('button', { name: 'Clear to date' }))
  expect(seen).toHaveBeenLastCalledWith({ from: undefined, to: undefined })
})

it('has no clear buttons in a required DateRangeInput', () => {
  render(<DateRangeInput clearable required value={{ from: '2026-07-01', to: '2026-07-31' }} onValueChange={() => {}} />)
  expect(screen.queryByRole('button', { name: /^Clear/ })).not.toBeInTheDocument()
})

it.each([
  ['09:30', null],
  ['09:30:00', null],
  ['09:30:15', '1'],
  ['09:30:15.500', '0.001'],
])('gives a TimeInput at %s the step that keeps it valid', (value, step) => {
  const { rerender } = render(<TimeInput aria-label="At" value={value} onValueChange={() => {}} />)
  expect(at().getAttribute('step')).toBe(step)
  expect(at().validity.valid).toBe(true)
  // It stays while the time changes.
  rerender(<TimeInput aria-label="At" value="10:00" onValueChange={() => {}} />)
  expect(at().getAttribute('step')).toBe(step)
  rerender(<TimeInput aria-label="At" value="10:00" step={900} onValueChange={() => {}} />)
  expect(at()).toHaveAttribute('step', '900')
})

describe('the seconds of a TimeInput', () => {
  function Time({ seen, keeps }: { seen: (v: string | undefined) => void; keeps?: boolean }) {
    const [value, setValue] = React.useState<string | undefined>('09:30:15')
    return (
      <>
        <TimeInput
          aria-label="At"
          clearable
          value={value}
          onValueChange={(v) => {
            seen(v)
            if (!keeps) setValue(v)
          }}
        />
        <button type="button" onClick={() => setValue(undefined)}>
          Outside
        </button>
      </>
    )
  }
  /** As a browser says it of a field with only some parts filled; jsdom cannot. */
  const half = (badInput: boolean) => Object.defineProperty(at(), 'validity', { configurable: true, value: { badInput } })

  it.each(['Clear time', 'Outside'])('are forgotten when it is emptied by "%s"', async (name) => {
    const user = userEvent.setup()
    const seen = vi.fn()
    render(<Time seen={seen} />)
    await user.click(screen.getByRole('button', { name }))
    expect(at()).not.toHaveAttribute('step')
    set('07:45')
    expect(seen).toHaveBeenLastCalledWith('07:45')
    expect(at()).not.toHaveAttribute('step')
  })

  it('stay while a time is typed, and are forgotten when all of it is deleted', async () => {
    const user = userEvent.setup()
    render(<Time seen={() => {}} />)
    half(true)
    set('')
    expect(at()).toHaveAttribute('step', '1')
    set('10:00:00')
    expect(at()).toHaveAttribute('step', '1')
    set('')
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(at()).toHaveAttribute('step', '1')
    set('10:00:00')
    // As "Reset" in a picker does it, or a key that empties every part.
    half(false)
    set('')
    expect(at()).not.toHaveAttribute('step')
  })

  it('stay when the application keeps the value, until it empties it', async () => {
    const user = userEvent.setup()
    render(<Time seen={() => {}} keeps />)
    half(true)
    set('')
    expect(at()).toHaveValue('09:30:15')
    expect(at()).toHaveAttribute('step', '1')
    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(at()).not.toHaveAttribute('step')
  })
})
