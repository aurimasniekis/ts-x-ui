import * as React from 'react'
import { cn } from '../core/cn.js'
import { Button } from '../components/button.js'
import { RadioGroup } from '../components/choice.js'
import { Input, NumberInput, type InputProps } from '../components/input.js'
import { Combobox, type ComboboxOption, type ComboboxProps } from './combobox.js'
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
export function DurationInput({ value, onValueChange, min, max, onBlur, ...props }: DurationInputProps) {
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
  return (
    <Input
      placeholder="5m"
      {...props}
      value={text}
      spellCheck={false}
      autoComplete="off"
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

type NativeProps = Omit<InputProps, 'value' | 'onChange' | 'type'>
export interface DateInputProps extends NativeProps {
  /** YYYY-MM-DD */
  value: string | undefined
  onValueChange: (v: string | undefined) => void
}

/** DateInput is a day, as YYYY-MM-DD, with the browser's own calendar. */
export function DateInput({ value, onValueChange, ...props }: DateInputProps) {
  return <Input {...props} type="date" value={value ?? ''} onChange={(e) => onValueChange(e.target.value || undefined)} />
}

/** TimeInput is a time of day, as HH:MM. */
export function TimeInput({ value, onValueChange, ...props }: DateInputProps) {
  return <Input {...props} type="time" value={value ?? ''} onChange={(e) => onValueChange(e.target.value || undefined)} />
}

/** toLocalInput writes an instant for <input type="datetime-local"> in the browser's zone. */
export function toLocalInput(iso: string | undefined): string {
  const d = iso ? new Date(iso) : undefined
  if (!d || Number.isNaN(d.getTime())) return ''
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getFullYear(), 4)}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

export interface DateTimeInputProps extends Omit<DateInputProps, 'min' | 'max'> {
  /** Instants, like the value. */
  min?: string
  max?: string
}

/** DateTimeInput is an instant, kept as an ISO string in UTC and shown in the browser's time zone. */
export function DateTimeInput({ value, onValueChange, min, max, ...props }: DateTimeInputProps) {
  return (
    <Input
      {...props}
      type="datetime-local"
      min={toLocalInput(min) || undefined}
      max={toLocalInput(max) || undefined}
      value={toLocalInput(value)}
      onChange={(e) => {
        const d = new Date(e.target.value)
        onValueChange(e.target.value && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined)
      }}
    />
  )
}

export interface DateRange {
  from?: string
  to?: string
}
export interface DateRangePreset {
  label: string
  range: () => DateRange
}
const day = (offset: number) => toLocalInput(new Date(Date.now() + offset * 86_400_000).toISOString()).slice(0, 10)
/** lastDays is a preset of the last n days, today included. */
export const lastDays = (n: number, label = n === 1 ? 'Today' : `Last ${n} days`): DateRangePreset => ({ label, range: () => ({ from: day(1 - n), to: day(0) }) })

export interface DateRangeInputProps extends ControlProps {
  value: DateRange
  onValueChange: (v: DateRange) => void
  presets?: readonly DateRangePreset[]
  fromLabel?: string
  toLabel?: string
  className?: string
}

/** DateRangeInput is two days, either of which may be open. Each limits the other. */
export function DateRangeInput({ value, onValueChange, presets = [], fromLabel = 'From', toLabel = 'To', className, id, disabled, ...aria }: DateRangeInputProps) {
  const set = (patch: DateRange) => onValueChange({ ...value, ...patch })
  const wrong = !!value.from && !!value.to && value.from > value.to
  return (
    <div role="group" {...aria} aria-invalid={undefined} className={cn('flex flex-wrap items-center gap-2', className)}>
      <DateInput id={id} aria-label={fromLabel} disabled={disabled} className="w-auto" max={value.to} aria-invalid={wrong || aria['aria-invalid']} value={value.from} onValueChange={(from) => set({ from })} />
      <span aria-hidden="true" className="text-muted">
        –
      </span>
      <DateInput aria-label={toLabel} disabled={disabled} className="w-auto" min={value.from} aria-invalid={wrong || aria['aria-invalid']} value={value.to} onValueChange={(to) => set({ to })} />
      {presets.map((p) => (
        <Button key={p.label} size="sm" variant="ghost" disabled={disabled} onClick={() => onValueChange(p.range())}>
          {p.label}
        </Button>
      ))}
    </div>
  )
}

/** zoneOffset is "UTC+02:00" for a time zone at a moment. */
export function zoneOffset(zone: string, at = new Date()): string {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'
  return name === 'GMT' ? 'UTC+00:00' : name.replace('GMT', 'UTC')
}

let zones: ComboboxOption[] | undefined
/** timeZones lists the zones the browser knows, by region, with their offset today. */
export function timeZones(): ComboboxOption[] {
  zones ??= ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')].map((z) => {
    const [region, ...rest] = z.split('/')
    const offset = zoneOffset(z)
    return { value: z, label: z, description: offset, group: rest.length ? region : undefined, keywords: [offset, z.replace(/[_/]/g, ' ')] }
  })
  return zones
}

/** TimezoneSelect finds an IANA time zone by name or offset. */
export function TimezoneSelect(props: Omit<ComboboxProps, 'options' | 'load'>) {
  return <Combobox placeholder="Search time zones…" {...props} options={React.useMemo(timeZones, [])} />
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
  return (
    <div className={cn('flex flex-wrap items-center gap-x-6 gap-y-2', className)}>
      <RadioGroup
        id={id}
        {...aria}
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
