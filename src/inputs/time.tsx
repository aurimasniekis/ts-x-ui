import * as React from 'react'
import { X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { timeFormatIn } from '../core/format.js'
import { browserZone, foreignZone, validZone, zoneText } from '../core/time-zone.js'
import { currentZone, oldZones } from '../core/zone-names.js'
import { addDays, instantOf, zoned } from '../core/zoned.js'
import { ASK, partly } from '../core/incomplete.js'
import { Button, IconButton } from '../components/button.js'
import { RadioGroup } from '../components/choice.js'
import { ProblemContext, useProblems, useRestore } from '../components/incomplete-field.js'
import { Input, NumberInput, type InputProps } from '../components/input.js'
import { useTimeZone } from '../components/time-zone.js'
import { Combobox, matchesQuery, type ComboboxOption, type ComboboxProps } from './combobox.js'
import type { ControlProps } from './lists.js'

const UNITS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400, w: 604_800 }

/** parseDuration reads "30s", "5m", "1h 30m", "1.5h" or a plain number of seconds; undefined when it cannot. */
export function parseDuration(text: string): number | undefined {
  const t = text.trim().toLowerCase()
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t)
  if (!/^(\d+(\.\d+)?\s*[smhdw]\s*)+$/.test(t)) return undefined
  let sum = 0
  for (const [, n, u] of t.matchAll(/(\d+(?:\.\d+)?)\s*([smhdw])/g)) sum += Number(n) * UNITS[u!]!
  return Math.round(sum * 1000) / 1000
}

/** durationText writes seconds the way DurationInput reads them: 5400 is "1h 30m". */
export function durationText(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds)) return ''
  if (seconds === 0) return '0s'
  const out: string[] = []
  let rest = seconds
  for (const u of ['d', 'h', 'm', 's']) {
    const n = u === 's' ? Math.round(rest * 1000) / 1000 : Math.floor(rest / UNITS[u]!)
    if (n > 0) out.push(`${n}${u}`)
    rest -= n * UNITS[u]!
  }
  return out.join(' ')
}

export interface DurationInputProps extends Omit<InputProps, 'value' | 'onChange' | 'type' | 'min' | 'max'> {
  /** Seconds. */
  value: number | undefined
  /** undefined for an empty or unreadable text; `error` says which. */
  onValueChange: (seconds: number | undefined, error?: string) => void
  min?: number
  max?: number
}

/** DurationInput takes "30s", "5m" or "2h 30m" and keeps seconds. */
export function DurationInput({ value, onValueChange, min, max, onBlur, ref, ...props }: DurationInputProps) {
  const [text, setText] = React.useState(() => durationText(value))
  const [reported, setReported] = React.useState(value)
  if (value !== reported) {
    setReported(value)
    setText(durationText(value))
  }
  const read = (t: string): { value?: number; error?: string } => {
    if (!t.trim()) return {}
    const s = parseDuration(t)
    if (s === undefined) return { error: 'Write a duration such as 30s, 5m or 2h' }
    if (min !== undefined && s < min) return { error: `At least ${durationText(min)}` }
    if (max !== undefined && s > max) return { error: `At most ${durationText(max)}` }
    return { value: s }
  }
  const now = read(text)
  const restore = useRestore(ref, () => {
    setReported(value)
    setText(durationText(value))
  })
  return (
    <Input
      placeholder="5m"
      {...props}
      ref={restore.ref}
      value={text}
      spellCheck={false}
      autoComplete="off"
      // Sent without a value it would take away what was stored. A stored value outside min or max can be sent as it is.
      data-incomplete={value === undefined ? now.error : undefined}
      title={now.error}
      aria-invalid={now.error ? true : props['aria-invalid']}
      onChange={(e) => {
        setText(e.target.value)
        const r = read(e.target.value)
        setReported(r.value)
        onValueChange(r.value, r.error)
      }}
      onBlur={(e) => {
        if (now.value !== undefined) setText(durationText(now.value))
        onBlur?.(e)
      }}
    />
  )
}

const never = () => () => {}

/**
 * useFieldText writes the text of a date or time field itself. React keeps the
 * default value of a controlled input equal to its value, and "Reset" in the
 * picker of iOS sets a field back to its default value: nothing would change and
 * no event would come. So the input is uncontrolled and its default value stays
 * empty, except in server-rendered HTML, which has no other way to show it.
 */
function useFieldText(text: string, ref: React.Ref<HTMLInputElement> | undefined, broken: React.RefObject<boolean>) {
  const write = React.useRef((_anyway?: boolean) => {})
  const restore = useRestore(ref, () => write.current(true))
  const { inner } = restore
  // The value the field was last written for.
  const shown = React.useRef<string>(undefined)
  const server = React.useSyncExternalStore(never, () => false, () => true)
  // After a change the field is written again, in case the value stays as it was.
  const [, setChanges] = React.useState(0)
  React.useLayoutEffect(() => {
    write.current = (anyway) => {
      const el = inner.current
      if (!el) return
      const half = partly(el)
      // What is partly typed stays until another value arrives. So does a field just emptied, whose value is not taken away yet.
      if ((half || (broken.current && !el.value)) && !anyway && shown.current === text) return
      shown.current = text
      broken.current = false
      // WebKit keeps the parts of a field that is given an empty text while its value is empty.
      if (half && !text) el.value = el.type === 'time' ? '00:00' : el.type === 'date' ? '2000-01-01' : '2000-01-01T00:00'
      // Only when it differs: a browser forgets a half-typed date when its field is written.
      if (el.value !== text) el.value = text
    }
    write.current()
  })
  React.useEffect(() => {
    // A reset of the form empties the field without a word to the application, whose value stays. It happens after the event.
    const root = inner.current?.getRootNode()
    const reset = (e: Event) => {
      if (e.target === inner.current?.form) setTimeout(() => write.current(true))
    }
    root?.addEventListener('reset', reset, true)
    return () => root?.removeEventListener('reset', reset, true)
  }, [inner])
  return {
    inner,
    ref: restore.ref,
    defaultValue: server && text ? text : undefined,
    changed: () => setChanges((n) => n + 1),
  }
}

interface PickerProps extends Omit<InputProps, 'value' | 'defaultValue'> {
  text: string
  /** Whether there is a value that can be cleared. */
  filled: boolean
  clearable: boolean | undefined
  clearLabel: string
  onClear: () => void
}

/** The input of the date and time fields, with its clear button. */
function PickerInput({ text, filled, clearable, clearLabel, onClear, ref, onChange, onInput, onKeyDown, onKeyUp, onBlur, className, trailing, ...props }: PickerProps) {
  // A part was taken away, and the value is still the whole one from before.
  const broken = React.useRef(false)
  const field = useFieldText(text, ref, broken)
  // Taking the last part away changes no value of the input, so no event of a change comes: the next one tells.
  const emptied = (el: HTMLInputElement) => {
    if (!broken.current || el.value || el.validity.badInput) return false
    broken.current = false
    if (filled) onClear()
    return filled
  }
  // Asked before a send, for a field emptied with no event at all, as by "Clear" in a picker. That send
  // is held: the form that sends may still have the old value.
  const ask = React.useRef((_e: Event) => {})
  React.useLayoutEffect(() => {
    ask.current = (e) => {
      if (emptied(e.target as HTMLInputElement)) e.preventDefault()
    }
  })
  React.useEffect(() => {
    const el = field.inner.current
    const run = (e: Event) => ask.current(e)
    el?.addEventListener(ASK, run)
    return () => el?.removeEventListener(ASK, run)
  }, [field.inner])
  // How the next click on the button began, for that click only.
  const press = React.useRef<'key' | 'mouse' | 'finger'>(undefined)
  const forget = () => {
    press.current = undefined
  }
  return (
    <Input
      {...props}
      ref={field.ref}
      defaultValue={field.defaultValue}
      onChange={(e) => {
        // Partly filled is no new value: the last whole one stays, also if the field goes away.
        broken.current = partly(e.target)
        if (broken.current) return
        field.changed()
        onChange?.(e)
      }}
      // Also before what may send or write the field: Enter or a shortcut can come while the last Backspace is down.
      onInput={(e) => {
        emptied(e.currentTarget)
        onInput?.(e)
      }}
      onKeyDown={(e) => {
        emptied(e.currentTarget)
        onKeyDown?.(e)
      }}
      onKeyUp={(e) => {
        emptied(e.currentTarget)
        onKeyUp?.(e)
      }}
      onBlur={(e) => {
        emptied(e.currentTarget)
        onBlur?.(e)
      }}
      // Room for the button beside the calendar button of the browser. It is there without a value too, or the field would change while it is used.
      className={clearable ? cn('pointer-coarse:[&_input]:pr-11', className) : className}
      trailing={
        clearable ? (
          <>
            {trailing}
            {filled && !props.required && !props.disabled && !props.readOnly && (
              <IconButton
                size="icon-sm"
                tooltip={false}
                // 36 px to see and 44 px to touch, inside a field that is 44 px high.
                className="pointer-coarse:relative pointer-coarse:before:absolute pointer-coarse:before:-inset-[5px] pointer-coarse:before:content-['']"
                label={clearLabel}
                icon={<X />}
                // The mouse does not take the focus out of the field.
                onMouseDown={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  press.current = e.pointerType === 'mouse' ? 'mouse' : 'finger'
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') press.current = 'key'
                }}
                onPointerCancel={forget}
                onBlur={forget}
                onClick={() => {
                  onClear()
                  // A focus during a tap opens the picker of a phone, and one that opens on an empty field fills in today or now.
                  // VoiceOver on iOS clicks with no sign of either, so there a device with a finger counts as tapped.
                  if (press.current === 'key' || press.current === 'mouse' || (!press.current && !window.matchMedia('(pointer: coarse)').matches)) field.inner.current?.focus()
                  forget()
                }}
              />
            )}
          </>
        ) : (
          trailing
        )
      }
    />
  )
}

type NativeProps = Omit<InputProps, 'value' | 'defaultValue' | 'onChange' | 'type'>
export interface DateInputProps extends NativeProps {
  /** YYYY-MM-DD */
  value: string | undefined
  onValueChange: (v: string | undefined) => void
  /** A button that empties the field, unless it is required, disabled or read-only. */
  clearable?: boolean
  /** The name of that button for screen readers. */
  clearLabel?: string
}

/** DateInput is a day, as YYYY-MM-DD, with the browser's own calendar. */
export function DateInput({ value, onValueChange, clearable, clearLabel = 'Clear date', ...props }: DateInputProps) {
  return <PickerInput {...props} type="date" text={value ?? ''} filled={!!value} clearable={clearable} clearLabel={clearLabel} onClear={() => onValueChange(undefined)} onChange={(e) => onValueChange(e.target.value || undefined)} />
}

/**
 * TimeInput is a time of day, as HH:MM. A value with seconds is valid without a
 * `step`; the field then keeps showing seconds until it is emptied.
 */
export function TimeInput({ value, onValueChange, clearable, clearLabel = 'Clear time', step, ...props }: DateInputProps) {
  // With no default value the browser counts steps from zero, so the step of a minute calls seconds wrong.
  const seconds = Number(/^\d\d:\d\d:(\d\d(\.\d+)?)$/.exec(value ?? '')?.[1] ?? 0)
  const needed = seconds % 1 ? 0.001 : seconds ? 1 : undefined
  // It stays, or the part for the seconds would go away while the time is changed.
  const [fine, setFine] = React.useState(needed)
  if (needed && (!fine || needed < fine)) setFine(needed)
  // An emptied field forgets it, or a time typed without seconds would not be reported.
  if (!value && fine) setFine(undefined)
  return (
    <PickerInput
      {...props}
      step={step ?? fine}
      type="time"
      text={value ?? ''}
      filled={!!value}
      clearable={clearable}
      clearLabel={clearLabel}
      onClear={() => onValueChange(undefined)}
      onChange={(e) => onValueChange(e.target.value || undefined)}
    />
  )
}

const inputText = (y: number, m: number, d: number, h: number, min: number) => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(y, 4)}-${p(m)}-${p(d)}T${p(h)}:${p(min)}`
}

/**
 * fieldText is toZoneInput for a field with a step: seconds, and below them,
 * when the step asks for them. Zeros are left out as the browser does, or
 * writing the field again would make it forget the digits typed so far.
 */
function fieldText(iso: string | undefined, timeZone: string | undefined, step: InputProps['step']): string {
  const text = toZoneInput(iso, timeZone)
  const seconds = step === 'any' ? Number.NaN : Number(step ?? 60)
  // As the browser reads it: a step that is no positive number is the minute.
  if (!text || !(step === 'any' || (seconds > 0 && seconds % 60 !== 0))) return text
  const at = new Date(iso!)
  const zone = timeFormatIn(timeZone).timeZone
  const s = zone ? zoned(at.getTime(), zone).s : at.getSeconds()
  // Offsets are whole seconds, so these are the same in every zone.
  const ms = Number.isInteger(seconds) ? 0 : at.getUTCMilliseconds()
  if (!s && !ms) return text
  const two = String(s).padStart(2, '0')
  return ms ? `${text}:${two}.${String(ms).padStart(3, '0').replace(/0+$/, '')}` : `${text}:${two}`
}

/** toLocalInput writes an instant for <input type="datetime-local"> in the browser's zone. For another one there is toZoneInput. */
export function toLocalInput(iso: string | undefined): string {
  const d = iso ? new Date(iso) : undefined
  if (!d || Number.isNaN(d.getTime())) return ''
  return inputText(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes())
}

/** toZoneInput writes an instant for <input type="datetime-local"> in a time zone. Without one, or with an unknown name, it is the browser's. */
export function toZoneInput(iso: string | undefined, timeZone: string | undefined): string {
  const zone = timeFormatIn(timeZone).timeZone
  const ms = iso ? Date.parse(iso) : NaN
  if (!zone || Number.isNaN(ms)) return toLocalInput(iso)
  const p = zoned(ms, zone)
  return inputText(p.y, p.m, p.d, p.h, p.min)
}

/**
 * fromZoneInput is the way back: the instant, as an ISO string in UTC, that the
 * text of such an input names in the same zone. A time skipped by summer time
 * moves forward; a repeated one is the first. Undefined for no or a broken text,
 * and for a time that no clock shows, such as 25:30.
 */
export function fromZoneInput(text: string, timeZone: string | undefined): string | undefined {
  const zone = timeFormatIn(timeZone).timeZone
  const [, day, h, min, s = 0] = /^(\d{4,6}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d(?:\.\d+)?))?$/.exec(text) ?? []
  // A day that no month has comes back as another one. Date ends in the year 275760.
  if (!day || Number.parseInt(day) >= 275_760 || addDays(day, 0) !== day) return undefined
  const ms = zone ? instantOf(day, Number(h) * 60 + Number(min), zone) + Math.round(Number(s) * 1000) : new Date(text).getTime()
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString()
}

export interface DateTimeInputProps extends Omit<DateInputProps, 'min' | 'max'> {
  /** Instants, like the value. */
  min?: string
  max?: string
  /** IANA name of the zone that is shown and typed; wins over the zone around. */
  timeZone?: string
}

/** What somebody typed into a DateTimeInput. */
interface Typed {
  /** As it was typed, while they are in the field. */
  text?: string
  /** What was reported for it. */
  value: string | undefined
  /** The zone it was read in. */
  zone: string | undefined
}

const sameInstant = (a: string | undefined, b: string | undefined) => Object.is(Date.parse(a ?? ''), Date.parse(b ?? ''))

/**
 * DateTimeInput is an instant, kept as an ISO string in UTC. It is shown and
 * typed in the zone of the TimeZoneProvider, else in the browser's. Another
 * zone than the browser's is named below the field, because the field itself
 * cannot say it.
 *
 * Every change is reported at once, a time that summer time skips as the one it
 * moves to. The field shows the moved time when it is left or Enter is pressed:
 * half of a time can be in the skipped hour, and a browser forgets the digits
 * typed so far when the field is written. It shows seconds when `step` asks for
 * them; stored ones are kept either way.
 */
export function DateTimeInput({ value, onValueChange, min, max, timeZone, className, onBlur, onKeyDown, clearable, clearLabel = 'Clear date and time', ...props }: DateTimeInputProps) {
  const id = React.useId()
  const around = useTimeZone(timeZone)
  const [last, setLast] = React.useState<Typed>()
  // Another value than the one reported comes from outside, and wins.
  const typed = last && sameInstant(value, last.value) ? last : undefined
  if (last && !typed) setLast(undefined)
  // A time typed while no zone was set was meant in the browser's. When a zone arrives, it stays that time, and the browser's zone is named.
  const zone = typed && (typed.text !== undefined || (timeZone == null && typed.zone === undefined)) ? typed.zone : around
  const foreign = foreignZone(zone) ?? (foreignZone(around) && browserZone())
  const ms = Date.parse(value ?? '')
  const settle = () => {
    // Writing a partly filled field would lose what was typed.
    const input = box.current?.querySelector('input')
    if (input && partly(input)) return
    if (typed) setLast(value ? { ...typed, text: undefined } : undefined)
  }
  // A field that is disabled while it has the focus is left too, but React hears no blur of it.
  // The element is asked, because a fieldset around it can disable it as well.
  const box = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    if (typed?.text !== undefined && box.current?.querySelector('input:disabled')) settle()
  })
  // The elements stay the same when a zone arrives, or the field would lose the focus and a half-typed time.
  return (
    <div ref={box} className={foreign ? cn('flex flex-col gap-1.5', className) : 'contents'}>
      <PickerInput
        {...props}
        className={foreign ? undefined : className}
        type="datetime-local"
        min={fieldText(min, zone, props.step) || undefined}
        max={fieldText(max, zone, props.step) || undefined}
        text={typed?.text ?? fieldText(value, zone, props.step)}
        filled={!!value}
        clearable={clearable}
        clearLabel={clearLabel}
        onClear={() => {
          setLast(undefined)
          onValueChange(undefined)
        }}
        onChange={(e) => {
          const next = fromZoneInput(e.target.value, zone)
          // A change without the focus, such as from an extension, is not followed by leaving the field. On the button of the calendar :focus does not match.
          const inside = (e.target.getRootNode() as Document | ShadowRoot).activeElement === e.target
          setLast({ text: inside ? e.target.value : undefined, value: next, zone })
          onValueChange(next)
        }}
        onBlur={(e) => {
          settle()
          onBlur?.(e)
        }}
        onKeyDown={(e) => {
          // Enter saves, and so may a shortcut: what is stored has to be on the screen.
          if (e.key === 'Enter' || e.ctrlKey || e.metaKey) settle()
          onKeyDown?.(e)
        }}
        aria-describedby={[props['aria-describedby'], foreign && id].filter(Boolean).join(' ') || undefined}
      />
      {foreign && (
        <span id={id} className="text-meta font-normal text-muted">
          {/* Summer or winter time is known only with a date. */}
          {Number.isNaN(ms) ? currentZone(foreign) : zoneText(ms, foreign)}
        </span>
      )}
    </div>
  )
}

export interface DateRange {
  from?: string
  to?: string
}
export interface DateRangePreset {
  label: string
  /** Called with the zone the times around are shown in, which decides what day is today; undefined is the browser's. */
  range: (timeZone?: string) => DateRange
}
/** lastDays is a preset of the last n days, today included. */
export const lastDays = (n: number, label = n === 1 ? 'Today' : `Last ${n} days`): DateRangePreset => ({
  label,
  range: (timeZone) => {
    const today = toZoneInput(new Date().toISOString(), timeZone).slice(0, 10)
    return { from: addDays(today, 1 - n), to: today }
  },
})

export interface DateRangeInputProps extends ControlProps {
  value: DateRange
  onValueChange: (v: DateRange) => void
  presets?: readonly DateRangePreset[]
  /** IANA name of the zone in which the presets find today; wins over the zone around. The days themselves have no zone. */
  timeZone?: string
  fromLabel?: string
  toLabel?: string
  /** A button in each day that empties it. */
  clearable?: boolean
  /** The names of those buttons for screen readers. */
  clearFromLabel?: string
  clearToLabel?: string
  className?: string
}

/** DateRangeInput is two days, either of which may be open. Each limits the other. */
export function DateRangeInput({ value, onValueChange, presets = [], timeZone, fromLabel = 'From', toLabel = 'To', clearable, clearFromLabel = 'Clear from date', clearToLabel = 'Clear to date', className, id, disabled, ...aria }: DateRangeInputProps) {
  const zone = useTimeZone(timeZone)
  const set = (patch: DateRange) => onValueChange({ ...value, ...patch })
  const wrong = !!value.from && !!value.to && value.from > value.to
  // Inside a Field it shows what is unfinished about a day; else the range does, below both.
  const around = React.useContext(ProblemContext)
  const errorId = React.useId()
  const { problem, problems } = useProblems(errorId)
  // A required range keeps both its days.
  const emptying = clearable && !aria.required
  // With the clear button a day needs more room.
  const day = emptying ? 'w-auto min-w-40' : 'w-auto min-w-29'
  // An empty date without the browser's look can have no width of its own, so it gets one: that of a filled one.
  // ARIA 1.2 has no aria-invalid for a group: the days say it, with the message.
  const invalid = !!aria['aria-invalid']
  const describedBy = invalid ? aria['aria-describedby'] : undefined
  return (
    <div role="group" {...aria} aria-invalid={undefined} aria-describedby={invalid ? undefined : aria['aria-describedby']} className={cn('flex flex-wrap items-center gap-2', className)}>
      <ProblemContext value={around ?? problems}>
        <DateInput id={id} aria-label={fromLabel} disabled={disabled} className={day} clearable={emptying} clearLabel={clearFromLabel} max={value.to} aria-invalid={wrong || aria['aria-invalid']} aria-describedby={describedBy} value={value.from} onValueChange={(from) => set({ from })} />
        <span aria-hidden="true" className="text-muted">
          –
        </span>
        <DateInput aria-label={toLabel} disabled={disabled} className={day} clearable={emptying} clearLabel={clearToLabel} min={value.from} aria-invalid={wrong || aria['aria-invalid']} aria-describedby={describedBy} value={value.to} onValueChange={(to) => set({ to })} />
      </ProblemContext>
      {presets.map((p) => (
        <Button key={p.label} size="sm" variant="ghost" disabled={disabled} onClick={() => onValueChange(p.range(zone))}>
          {p.label}
        </Button>
      ))}
      {problem && (
        <p id={errorId} role="alert" className="basis-full text-meta font-normal text-danger-fg">
          {problem}
        </p>
      )}
    </div>
  )
}

/** zoneOffset is "UTC+02:00" for a time zone at a moment. */
export function zoneOffset(zone: string, at = new Date()): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  return name === 'GMT' ? 'UTC+00:00' : name.replace('GMT', 'UTC')
}

let zones: ComboboxOption[] | undefined
function listZones(): ComboboxOption[] {
  // By the current name: the same list in every browser, and once if one has both names.
  const listed = new Map(Intl.supportedValuesOf('timeZone').map((z) => [currentZone(z), z]))
  listed.delete('UTC')
  return ['UTC', ...[...listed.keys()].sort()].map((name) => {
    const known = listed.get(name) ?? name
    const [region, ...rest] = name.split('/')
    const offset = zoneOffset(known)
    const old = oldZones(name)
    return {
      // An old browser may not know the new name yet. Only a renamed zone is
      // asked about: asking makes a date format, which is slow in WebKit.
      value: name === known || validZone(name) ? name : known,
      label: name,
      description: offset,
      group: rest.length ? region : undefined,
      keywords: [offset, ...[name, ...old].map((z) => z.replace(/[_/]/g, ' ')), ...old],
    }
  })
}

/**
 * timeZones lists the zones the browser knows, by region, with their offset
 * today and under their current names. Give it the value or values you have: a
 * zone stored under an old name keeps that as its value, so it shows as chosen.
 */
export function timeZones(value?: string | readonly string[] | null): ComboboxOption[] {
  zones ??= listZones()
  if (!value?.length) return zones
  const kept = new Map((typeof value === 'string' ? [value] : value).map((v) => [currentZone(v), v]))
  return zones.map((o) => {
    const v = kept.get(o.label)
    return v === undefined || v === o.value ? o : { ...o, value: v }
  })
}

// Zone names have no accents, but the cities are often typed with them.
const matchesZone = (o: ComboboxOption, query: string) => matchesQuery(o, query.normalize('NFD').replace(/\p{M}/gu, ''))

/**
 * TimezoneSelect finds an IANA time zone by its current or old name, or its
 * offset. It gives the current name of what is chosen, and leaves the value it
 * has as it is until another zone is chosen.
 */
export function TimezoneSelect(props: Omit<ComboboxProps, 'options' | 'load'>) {
  const value = props.value === undefined ? props.defaultValue : props.value
  return <Combobox placeholder="Search time zones…" filter={matchesZone} {...props} options={React.useMemo(() => timeZones(value), [value])} />
}

export interface RetentionPolicyInputProps extends ControlProps {
  /** Days, or null to keep forever. undefined while no number is given. */
  value: number | null | undefined
  onValueChange: (days: number | null | undefined) => void
  /** Used when switching from "forever" to a limit (default 90). */
  suggestedDays?: number
  foreverLabel?: string
  limitLabel?: string
  className?: string
}

/** RetentionPolicyInput chooses between keeping forever and keeping for a number of days. */
export function RetentionPolicyInput({ value, onValueChange, suggestedDays = 90, foreverLabel = 'Keep forever', limitLabel = 'Delete after', className, id, disabled, ...aria }: RetentionPolicyInputProps) {
  const last = React.useRef(value ?? suggestedDays)
  // With a number of days shown, that is what an error is about and where it is said.
  const invalid = !!aria['aria-invalid']
  const days = value !== null
  return (
    <div className={cn('flex flex-wrap items-center gap-x-6 gap-y-2', className)}>
      <RadioGroup
        id={id}
        {...aria}
        aria-invalid={days ? undefined : aria['aria-invalid']}
        aria-describedby={days && invalid ? undefined : aria['aria-describedby']}
        label={aria['aria-label'] ?? 'Retention'}
        disabled={disabled}
        columns={2}
        className="w-auto gap-x-6"
        value={value === null ? 'forever' : 'days'}
        onValueChange={(v) => onValueChange(v === 'forever' ? null : last.current)}
        options={[
          { value: 'forever', label: foreverLabel },
          { value: 'days', label: limitLabel },
        ]}
      />
      {value !== null && (
        <NumberInput
          integer
          unit="days"
          className="w-32"
          aria-label="Days to keep"
          aria-invalid={value === undefined || value < 1 || aria['aria-invalid']}
          aria-describedby={invalid ? aria['aria-describedby'] : undefined}
          disabled={disabled}
          value={value}
          onValueChange={(n) => {
            if (n) last.current = n
            onValueChange(n)
          }}
        />
      )}
    </div>
  )
}
