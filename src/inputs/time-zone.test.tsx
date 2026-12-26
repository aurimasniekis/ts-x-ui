import * as React from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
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

describe('DateTimeInput in the zone of the browser', () => {
  it.each([
    ['no provider', (ui: React.ReactNode) => ui],
    ['the same zone', (ui: React.ReactNode) => <TimeZoneProvider timeZone="America/New_York">{ui}</TimeZoneProvider>],
    ['an unknown zone', (ui: React.ReactNode) => <TimeZoneProvider timeZone="Mars/Olympus">{ui}</TimeZoneProvider>],
  ])('is only an input, as before: %s', (_, wrap) => {
    const seen = vi.fn()
    const { container } = render(wrap(<Kept start="2026-07-01T12:00:00Z" min="2026-07-01T10:00:00Z" className="max-w-64" seen={seen} />))
    expect(container.children).toHaveLength(1)
    expect(container.firstElementChild).toBe(at())
    expect(at()).toHaveClass('max-w-64')
    expect(at()).not.toHaveAttribute('aria-describedby')
    expect(at()).toHaveValue('2026-07-01T08:00')
    expect(at()).toHaveAttribute('min', '2026-07-01T06:00')
    type('2026-07-01T09:30')
    expect(seen).toHaveBeenCalledWith(new Date(2026, 6, 1, 9, 30).toISOString())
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
    for (const zone of [VILNIUS, undefined]) for (const bad of ['', 'soon', '2026-13-01T10:30']) expect(fromZoneInput(bad, zone)).toBeUndefined()
    for (const bad of ['2026-02-30T10:30', '275760-09-13T10:30']) expect(fromZoneInput(bad, VILNIUS)).toBeUndefined()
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
