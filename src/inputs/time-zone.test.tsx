import * as React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WeekView, type CalendarSlot } from '../calendar/index.js'
import { SchemaForm, useAppForm } from '../forms/index.js'
import { Field, TimeZoneProvider } from '../index.js'
import { DateRangeInput, DateTimeInput, fromZoneInput, lastDays, toLocalInput, toZoneInput, type DateTimeInputProps } from './index.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

const VILNIUS = 'Europe/Vilnius'
const vilnius = (ui: React.ReactNode) => <TimeZoneProvider timeZone={VILNIUS}>{ui}</TimeZoneProvider>

/** An input that keeps its value, and what it reported. */
function Kept({ start, seen, ...props }: Partial<DateTimeInputProps> & { start?: string; seen?: (v: string | undefined) => void }) {
  const [value, setValue] = React.useState(start)
  return (
    <DateTimeInput
      aria-label="At"
      {...props}
      value={value}
      onValueChange={(v) => {
        seen?.(v)
        setValue(v)
      }}
    />
  )
}
const at = () => screen.getByLabelText<HTMLInputElement>('At')
const type = (value: string) => fireEvent.change(at(), { target: { value } })

// Summer time starts in Vilnius on 29 March 2026 at 01:00 UTC, and ends on 25 October at the same time.
const cases = [
  ['before midnight, the evening before', '2026-03-28T21:30:00.000Z', '2026-03-28T23:30'],
  ['after midnight, before summer time', '2026-03-28T22:30:00.000Z', '2026-03-29T00:30'],
  ['the last hour of winter time', '2026-03-29T00:30:00.000Z', '2026-03-29T02:30'],
  ['the first hour of summer time', '2026-03-29T01:30:00.000Z', '2026-03-29T04:30'],
  ['before midnight in summer time', '2026-03-29T20:30:00.000Z', '2026-03-29T23:30'],
  ['after midnight in summer time', '2026-03-29T21:30:00.000Z', '2026-03-30T00:30'],
  ['before midnight, the evening before the end', '2026-10-24T20:30:00.000Z', '2026-10-24T23:30'],
  ['after midnight, before the end', '2026-10-24T21:30:00.000Z', '2026-10-25T00:30'],
  ['the first of two equal times', '2026-10-25T00:30:00.000Z', '2026-10-25T03:30'],
  ['after both', '2026-10-25T02:30:00.000Z', '2026-10-25T04:30'],
  ['before midnight, back in winter time', '2026-10-25T21:30:00.000Z', '2026-10-25T23:30'],
  ['after midnight, back in winter time', '2026-10-25T22:30:00.000Z', '2026-10-26T00:30'],
] as const

describe('DateTimeInput in a zone that is not the browser’s', () => {
  it.each(cases)('shows and stores %s', (_, instant, text) => {
    const seen = vi.fn()
    const { unmount } = render(vilnius(<Kept start={instant} />))
    expect(at()).toHaveValue(text)
    unmount()
    render(vilnius(<Kept seen={seen} />))
    type(text)
    expect(seen).toHaveBeenCalledExactlyOnceWith(instant)
    expect(at()).toHaveValue(text)
  })

  it.each(cases)('limits with min and max: %s', (_, instant, text) => {
    render(vilnius(<Kept start={instant} min={instant} max={instant} />))
    expect(at()).toHaveAttribute('min', text)
    expect(at()).toHaveAttribute('max', text)
    expect(at()).toBeValid()
  })

  it('moves a skipped time forward, and shows that', () => {
    const seen = vi.fn()
    render(vilnius(<Kept seen={seen} />))
    type('2026-03-29T03:30')
    expect(seen).toHaveBeenLastCalledWith('2026-03-29T01:30:00.000Z')
    expect(at()).toHaveValue('2026-03-29T04:30')
  })

  it('keeps a skipped time as it was typed until the field is left, but reports the moved one', () => {
    const seen = vi.fn()
    const blur = vi.fn()
    render(vilnius(<Kept start="2026-03-29T08:00:00Z" seen={seen} onBlur={blur} />))
    act(() => at().focus())
    type('2026-03-29T03:30')
    expect(seen).toHaveBeenLastCalledWith('2026-03-29T01:30:00.000Z')
    expect(at()).toHaveValue('2026-03-29T03:30')
    act(() => at().blur())
    expect(at()).toHaveValue('2026-03-29T04:30')
    expect(blur).toHaveBeenCalledOnce()
    expect(seen).toHaveBeenCalledOnce()
  })

  it.each([
    ['itself', (disabled: boolean) => <Kept start="2026-03-29T08:00:00Z" disabled={disabled} />],
    [
      'with a fieldset around it',
      (disabled: boolean) => (
        <fieldset disabled={disabled}>
          <Kept start="2026-03-29T08:00:00Z" />
        </fieldset>
      ),
    ],
  ])('shows the moved time when it is disabled %s while it has the focus', (_, field) => {
    const input = (disabled: boolean) => vilnius(field(disabled))
    const { rerender } = render(input(false))
    act(() => at().focus())
    type('2026-03-29T03:30')
    expect(at()).toHaveValue('2026-03-29T03:30')
    // As a form that saves by itself does: no blur is heard.
    rerender(input(true))
    expect(at()).toHaveValue('2026-03-29T04:30')
    rerender(input(false))
    expect(at()).toHaveValue('2026-03-29T04:30')
  })

  it('saves with Enter what it shows then', async () => {
    const save = vi.fn()
    function Form() {
      const form = useAppForm({ defaultValues: { at: undefined as string | undefined }, onSubmit: ({ value: v }) => save(v) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="at">{(f) => <f.DateTimeField label="At" />}</form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    const user = userEvent.setup()
    render(vilnius(<Form />))
    await user.click(at())
    type('2026-03-29T03:30')
    expect(at()).toHaveValue('2026-03-29T03:30')
    await user.keyboard('{Enter}')
    expect(save).toHaveBeenCalledExactlyOnceWith({ at: '2026-03-29T01:30:00.000Z' })
    expect(at()).toHaveValue('2026-03-29T04:30')
    expect(at()).toHaveFocus()
  })

  it('shows a value from outside at once, also while somebody types', () => {
    const input = (value: string | undefined) => vilnius(<DateTimeInput aria-label="At" value={value} onValueChange={() => {}} />)
    const { rerender } = render(input('2026-03-29T08:00:00Z'))
    act(() => at().focus())
    // This parent does not take what is typed.
    type('2026-03-29T03:30')
    expect(at()).toHaveValue('2026-03-29T11:00')
    rerender(input('2026-07-01T08:00:00Z'))
    expect(at()).toHaveValue('2026-07-01T11:00')
    rerender(input(undefined))
    expect(at()).toHaveValue('')
  })

  it('does not show what was typed again when the value comes back', () => {
    const typed = '2026-03-29T01:30:00.000Z'
    let set: (v: string | undefined) => void = () => {}
    function Outside() {
      const [value, setValue] = React.useState<string | undefined>('2026-03-29T08:00:00Z')
      set = setValue
      return <DateTimeInput aria-label="At" value={value} onValueChange={setValue} />
    }
    render(vilnius(<Outside />))
    act(() => at().focus())
    type('2026-03-29T03:30')
    // The same instant in other words, as a server may write it, is no other value.
    act(() => set('2026-03-29T04:30:00+03:00'))
    expect(at()).toHaveValue('2026-03-29T03:30')
    act(() => set('2026-07-01T08:00:00Z'))
    expect(at()).toHaveValue('2026-07-01T11:00')
    act(() => set(typed))
    expect(at()).toHaveValue('2026-03-29T04:30')
  })

  it('puts the className around the field and the zone', () => {
    const { container } = render(vilnius(<Kept className="max-w-64" />))
    expect(container.firstElementChild).toHaveClass('max-w-64')
    expect(container.firstElementChild).toContainElement(screen.getByText(VILNIUS))
    expect(at()).not.toHaveClass('max-w-64')
  })

  it('empties', () => {
    const seen = vi.fn()
    render(vilnius(<Kept start="2026-03-29T00:30:00Z" seen={seen} />))
    type('')
    expect(seen).toHaveBeenCalledExactlyOnceWith(undefined)
  })

  it.each(['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', '2026-10-25T01:30:42.123+00:00'])('saves %s as it was when nobody changed it', async (value) => {
    const save = vi.fn()
    function Form() {
      const form = useAppForm({ defaultValues: { at: value as string | undefined }, onSubmit: ({ value: v }) => save(v) })
      return (
        <form.AppForm>
          <form.FormRoot>
            <form.AppField name="at">{(f) => <f.DateTimeField label="At" />}</form.AppField>
            <form.SubmitButton />
          </form.FormRoot>
        </form.AppForm>
      )
    }
    const user = userEvent.setup()
    render(vilnius(<Form />))
    expect(at()).toHaveValue('2026-10-25T03:30')
    await user.click(at())
    await user.tab()
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledExactlyOnceWith({ at: value })
  })

  it('names the zone below the field, and tells two equal times apart', () => {
    const { rerender } = render(vilnius(<DateTimeInput aria-label="At" value="2026-10-25T00:30:00Z" onValueChange={() => {}} />))
    expect(at()).toHaveAccessibleDescription(/^(EEST|GMT\+3) \(Europe\/Vilnius\)$/)
    rerender(vilnius(<DateTimeInput aria-label="At" value="2026-10-25T01:30:00Z" onValueChange={() => {}} />))
    expect(at()).toHaveAccessibleDescription(/^(EET|GMT\+2) \(Europe\/Vilnius\)$/)
    // Without a date it is not known which of the two holds.
    rerender(vilnius(<DateTimeInput aria-label="At" value={undefined} onValueChange={() => {}} />))
    expect(at()).toHaveAccessibleDescription('Europe/Vilnius')
    expect(screen.getByText('Europe/Vilnius')).toBeVisible()
  })

  it('keeps the hint and the error of its field in the description', () => {
    render(vilnius(<Field label="At" hint="When it runs out">{(f) => <DateTimeInput {...f} value={undefined} onValueChange={() => {}} />}</Field>))
    expect(at()).toHaveAccessibleDescription('When it runs out Europe/Vilnius')
  })

  it('takes its own zone before the one around it, in both directions', () => {
    const seen = vi.fn()
    render(vilnius(<Kept start="2026-07-01T12:00:00Z" min="2026-07-01T10:00:00Z" timeZone="Asia/Tokyo" seen={seen} />))
    expect(at()).toHaveValue('2026-07-01T21:00')
    expect(at()).toHaveAttribute('min', '2026-07-01T19:00')
    type('2026-07-02T00:15')
    expect(seen).toHaveBeenCalledWith('2026-07-01T15:15:00.000Z')
  })

  it('is in the zone in a SchemaForm', () => {
    const change = vi.fn()
    render(vilnius(<SchemaForm schema={{ type: 'object', properties: { at: { type: 'string', format: 'date-time', title: 'At' } } }} value={{ at: '2026-07-01T12:00:00Z' }} onChange={change} />))
    expect(at()).toHaveValue('2026-07-01T15:00')
    type('2026-07-01T16:00')
    expect(change).toHaveBeenLastCalledWith({ at: '2026-07-01T13:00:00.000Z' })
  })
})

describe('DateTimeInput when the zone arrives late', () => {
  const page = (timeZone: string, props: React.ComponentProps<typeof Kept>) => (
    <TimeZoneProvider timeZone={timeZone}>
      <Kept {...props} />
    </TimeZoneProvider>
  )

  it('keeps the element and its focus, and shows a loaded value in the zone', () => {
    const seen = vi.fn()
    const props = { start: '2026-07-01T12:00:42Z', seen }
    const { rerender } = render(page('', props))
    const before = at()
    act(() => before.focus())
    rerender(page(VILNIUS, props))
    expect(at()).toBe(before)
    expect(before).toHaveFocus()
    expect(before).toHaveValue('2026-07-01T15:00')
    expect(before).toHaveAccessibleDescription(/\(Europe\/Vilnius\)$/)
    act(() => before.blur())
    expect(seen).not.toHaveBeenCalled()
  })

  it('leaves a typed time, its value and its limits in the zone of the browser, and names that', () => {
    const seen = vi.fn()
    const props = { min: '2026-07-01T10:00:00Z', seen }
    const { rerender } = render(page('', props))
    act(() => at().focus())
    type('2026-07-01T21:45')
    act(() => at().blur())
    rerender(page(VILNIUS, props))
    expect(at()).toHaveValue('2026-07-01T21:45')
    expect(at()).toHaveAttribute('min', '2026-07-01T06:00')
    expect(at()).toHaveAccessibleDescription(/\(America\/New_York\)$/)
    expect(seen).toHaveBeenCalledExactlyOnceWith('2026-07-02T01:45:00.000Z')
    type('2026-07-01T21:50')
    expect(seen).toHaveBeenLastCalledWith('2026-07-02T01:50:00.000Z')
    // Emptied and left, there is no time to keep.
    act(() => at().focus())
    type('')
    act(() => at().blur())
    expect(at()).toHaveAccessibleDescription(VILNIUS)
    type('2026-07-01T21:45')
    expect(seen).toHaveBeenLastCalledWith('2026-07-01T18:45:00.000Z')
  })

  it('follows another zone when the first one was named, but not under the hands of somebody', () => {
    const { rerender } = render(page(VILNIUS, {}))
    act(() => at().focus())
    type('2026-07-01T12:00')
    rerender(page('Asia/Tokyo', {}))
    expect(at()).toHaveValue('2026-07-01T12:00')
    expect(at()).toHaveAccessibleDescription(/\(Europe\/Vilnius\)$/)
    act(() => at().blur())
    expect(at()).toHaveValue('2026-07-01T18:00')
    expect(at()).toHaveAccessibleDescription(/\(Asia\/Tokyo\)$/)
  })

  it('follows its own timeZone, such as one picked beside it', () => {
    const { rerender } = render(<Kept />)
    type('2026-07-01T21:45')
    rerender(<Kept timeZone={VILNIUS} />)
    expect(at()).toHaveValue('2026-07-02T04:45')
    expect(at()).toHaveAccessibleDescription(/\(Europe\/Vilnius\)$/)
  })
})

describe('DateTimeInput in the zone of the browser', () => {
  it.each([
    ['no provider', (ui: React.ReactNode) => ui],
    ['the same zone', (ui: React.ReactNode) => <TimeZoneProvider timeZone="America/New_York">{ui}</TimeZoneProvider>],
    ['an unknown zone', (ui: React.ReactNode) => <TimeZoneProvider timeZone="Mars/Olympus">{ui}</TimeZoneProvider>],
  ])('is only an input for the eye: %s', (_, wrap) => {
    const seen = vi.fn()
    const { container } = render(wrap(<Kept start="2026-07-01T12:00:00Z" min="2026-07-01T10:00:00Z" className="max-w-64" seen={seen} />))
    expect(container.children).toHaveLength(1)
    // The element around it has no box.
    expect(container.firstElementChild).toHaveAttribute('class', 'contents')
    expect([...container.firstElementChild!.children]).toEqual([at()])
    expect(at()).toHaveClass('max-w-64')
    expect(at()).not.toHaveAttribute('aria-describedby')
    expect(at()).toHaveValue('2026-07-01T08:00')
    expect(at()).toHaveAttribute('min', '2026-07-01T06:00')
    type('2026-07-01T09:30')
    expect(seen).toHaveBeenCalledWith(new Date(2026, 6, 1, 9, 30).toISOString())
  })
})

describe('DateTimeInput with a step', () => {
  const field = (step: number | string | undefined, value: string) => {
    const { unmount } = render(vilnius(<DateTimeInput aria-label="At" step={step} value={value} min={value} max={value} onValueChange={() => {}} />))
    const seen = [at().value, at().min, at().max]
    unmount()
    return seen
  }

  it.each([
    [1, '2026-07-01T07:30:15.250Z', '10:30:15'],
    ['1', '2026-07-01T07:30:15Z', '10:30:15'],
    [15, '2026-07-01T07:30:45Z', '10:30:45'],
    [90, '2026-07-01T07:30:30Z', '10:30:30'],
    ['any', '2026-07-01T07:30:15.500Z', '10:30:15.5'],
    [0.001, '2026-07-01T07:30:00.050Z', '10:30:00.05'],
    // Zeros are left out, as the browser does.
    [1, '2026-07-01T07:30:00Z', '10:30'],
    // No step, whole minutes and nonsense show none.
    [undefined, '2026-07-01T07:30:15Z', '10:30'],
    [900, '2026-07-01T07:30:15Z', '10:30'],
    [-1, '2026-07-01T07:30:15Z', '10:30'],
  ])('%s shows %s as %s, in the value and the limits', (step, value, time) => {
    const text = `2026-07-01T${time}`
    expect(field(step, value)).toEqual([text, text, text])
  })

  it('shows them in the zone of the browser too', () => {
    render(<DateTimeInput aria-label="At" step={1} value="2026-07-01T12:00:15Z" onValueChange={() => {}} />)
    expect(at()).toHaveValue('2026-07-01T08:00:15')
  })

  it('keeps typed seconds in the field after it is left, also in a skipped time', () => {
    const seen = vi.fn()
    render(vilnius(<Kept step={1} seen={seen} />))
    act(() => at().focus())
    type('2026-03-29T03:30:15')
    act(() => at().blur())
    expect(seen).toHaveBeenLastCalledWith('2026-03-29T01:30:15.000Z')
    expect(at()).toHaveValue('2026-03-29T04:30:15')
  })
})

describe('the text of the input', () => {
  /** Every quarter of an hour for three days. */
  const quarters = (from: string) => Array.from({ length: 3 * 96 }, (_, i) => new Date(Date.parse(from) + i * 900_000).toISOString())

  it.each([
    [VILNIUS, '2026-03-28T00:00:00Z', 0],
    [VILNIUS, '2026-10-24T00:00:00Z', 4],
    ['America/St_Johns', '2026-03-07T00:00:00Z', 0],
    ['America/St_Johns', '2026-10-31T00:00:00Z', 4],
    ['Australia/Lord_Howe', '2026-04-04T00:00:00Z', 2],
    ['Asia/Kathmandu', '2026-03-28T00:00:00Z', 0],
  ])('comes back as the same instant in %s from %s', (zone, from, repeated) => {
    const wrong = quarters(from).filter((t) => fromZoneInput(toZoneInput(t, zone), zone) !== t)
    // Only the second of two equal times cannot: it comes back as the first.
    expect(wrong).toHaveLength(repeated)
    for (const t of wrong) expect(toZoneInput(fromZoneInput(toZoneInput(t, zone), zone), zone)).toBe(toZoneInput(t, zone))
  })

  it('is what the browser makes of its own zone, for every time of a year', () => {
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 1_800_000) {
      const text = new Date(t).toISOString().slice(0, 16)
      const iso = new Date(text).toISOString()
      if (fromZoneInput(text, 'America/New_York') !== iso || toZoneInput(iso, 'America/New_York') !== toLocalInput(iso)) expect.fail(text)
    }
  })

  it.each(['0002-05-01T10:30', '0020-05-01T10:30', '0202-05-01T10:30', '12026-05-01T10:30'])('keeps %s, which is there while a year is typed', (text) => {
    expect(toZoneInput(fromZoneInput(text, VILNIUS), VILNIUS)).toBe(text)
  })

  it('keeps seconds, and leaves out what is no time', () => {
    expect(fromZoneInput('2026-07-01T10:30:15', VILNIUS)).toBe('2026-07-01T07:30:15.000Z')
    for (const zone of [VILNIUS, undefined]) for (const bad of ['', 'soon', '2026-13-01T10:30', '2026-02-30T10:30', '2026-07-01T24:00', '2026-07-01T25:30', '2026-07-01T10:75', '2026-07-01T10:30:60']) expect(fromZoneInput(bad, zone)).toBeUndefined()
    expect(fromZoneInput('275760-09-13T10:30', VILNIUS)).toBeUndefined()
    expect([toZoneInput(undefined, VILNIUS), toZoneInput('soon', VILNIUS)]).toEqual(['', ''])
  })

  it('leaves toLocalInput in the zone of the browser, also as a callback', () => {
    expect(['2026-07-01T12:00:00Z', undefined].map(toLocalInput)).toEqual(['2026-07-01T08:00', ''])
  })
})

describe('the presets of DateRangeInput', () => {
  afterEach(() => vi.useRealTimers())

  it('take today from the zone around it, or from their own', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-03-29T22:30:00Z'), toFake: ['Date'] }) // Monday the 30th in Vilnius
    const range = vi.fn()
    const input = (timeZone?: string) => <DateRangeInput value={{}} onValueChange={range} presets={[lastDays(7)]} timeZone={timeZone} />
    const press = () => fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }))
    const { rerender } = render(vilnius(input()))
    press()
    expect(range).toHaveBeenLastCalledWith({ from: '2026-03-24', to: '2026-03-30' })
    rerender(vilnius(input('UTC')))
    press()
    expect(range).toHaveBeenLastCalledWith({ from: '2026-03-23', to: '2026-03-29' })
    rerender(input())
    press()
    expect(range).toHaveBeenLastCalledWith({ from: '2026-03-23', to: '2026-03-29' })
  })

  it.each([
    // Shortly after midnight on the day after 23 hours, and shortly before it after 25: steps of 24 hours miss a day.
    ['2026-03-29T21:30:00Z', VILNIUS, '2026-03-29', '2026-03-30'],
    ['2026-10-25T21:30:00Z', VILNIUS, '2026-10-24', '2026-10-25'],
    ['2026-03-09T04:30:00Z', undefined, '2026-03-08', '2026-03-09'],
    ['2026-11-02T04:30:00Z', undefined, '2026-10-31', '2026-11-01'],
  ])('count days and not hours at %s in %s', (now, zone, from, to) => {
    vi.useFakeTimers({ now: Date.parse(now), toFake: ['Date'] })
    expect(lastDays(2).range(zone)).toEqual({ from, to })
  })
})

describe('from a free time in the calendar into the input and back', () => {
  const HOUR = 52 // pixels
  function New({ day, seen }: { day: string; seen: (s: CalendarSlot) => void }) {
    const [slot, setSlot] = React.useState<CalendarSlot>()
    return (
      <>
        <WeekView
          days={[day]}
          events={[]}
          onSelectSlot={(s) => {
            seen(s)
            setSlot(s)
          }}
        />
        {slot && <Kept start={slot.start.toISOString()} seen={(v) => seen({ ...slot, start: new Date(v!) })} />}
      </>
    )
  }

  it.each([
    ['an ordinary time', '2026-07-01', 9.5, '2026-07-01T06:30:00.000Z', '2026-07-01T07:00:00.000Z', '2026-07-01T09:30'],
    ['the skipped hour', '2026-03-29', 3.5, '2026-03-29T01:30:00.000Z', '2026-03-29T02:00:00.000Z', '2026-03-29T04:30'],
    ['before the skipped hour', '2026-03-29', 2.5, '2026-03-29T00:30:00.000Z', '2026-03-29T01:00:00.000Z', '2026-03-29T02:30'],
    ['the repeated hour', '2026-10-25', 3.5, '2026-10-25T00:30:00.000Z', '2026-10-25T01:00:00.000Z', '2026-10-25T03:30'],
    ['the end of a day', '2026-10-25', 23.5, '2026-10-25T21:30:00.000Z', '2026-10-25T22:00:00.000Z', '2026-10-25T23:30'],
  ])('%s', (_, day, hour, start, end, text) => {
    const seen = vi.fn()
    render(vilnius(<New day={day} seen={seen} />))
    const free = within(screen.getByRole('region', { name: 'Hours' })).getByRole('group').querySelector('button')!
    fireEvent.click(free, { clientY: hour * HOUR + 1 })
    expect(seen).toHaveBeenLastCalledWith({ day, start: new Date(start), end: new Date(end) })
    expect(at()).toHaveValue(text)
    // Typed again after something else, it is the same instant.
    type('2026-01-01T12:00')
    type(text)
    expect(seen).toHaveBeenLastCalledWith({ day, start: new Date(start), end: new Date(end) })
  })
})
