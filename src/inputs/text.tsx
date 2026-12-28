import * as React from 'react'
import { ExternalLink as LinkIcon } from 'lucide-react'
import { cn } from '../core/cn.js'
import { Button } from '../components/button.js'
import { Input, PasswordInput, type InputProps } from '../components/input.js'
import { Timestamp } from '../components/time.js'
import { useTimeZone } from '../components/time-zone.js'
import { zoneFormat } from '../core/time-zone.js'
import { describeCron, nextRuns, parseCron } from './cron.js'

export interface TextInputProps extends Omit<InputProps, 'value' | 'onChange' | 'type'> {
  value: string
  onValueChange: (v: string) => void
}

/** isURL accepts absolute addresses with one of the schemes. */
export function isURL(text: string, schemes: readonly string[] = ['http', 'https']): boolean {
  try {
    const u = new URL(text)
    return schemes.includes(u.protocol.slice(0, -1)) && !!u.host
  } catch {
    return false
  }
}

/** URLInput is an address, with a link to try it once it is complete. */
export function URLInput({ value, onValueChange, schemes = ['http', 'https'], ...props }: TextInputProps & { schemes?: readonly string[] }) {
  const ok = isURL(value, schemes)
  return (
    <Input
      placeholder="https://example.com"
      {...props}
      type="url"
      inputMode="url"
      spellCheck={false}
      autoCapitalize="none"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      trailing={
        ok && value.startsWith('http') ? (
          <Button asChild variant="ghost" size="icon-sm">
            <a href={value} target="_blank" rel="noopener noreferrer" aria-label="Open in a new tab">
              <LinkIcon aria-hidden="true" />
            </a>
          </Button>
        ) : undefined
      }
    />
  )
}

/** regexError is why a pattern cannot be read, or undefined. The server's dialect may differ: Go has no look-around. */
export function regexError(pattern: string, flags = ''): string | undefined {
  try {
    new RegExp(pattern, flags)
    return undefined
  } catch (e) {
    return (e as Error).message.replace(/^Invalid regular expression: /, '')
  }
}

/** RegexInput is a regular expression. With `samples` it shows which of them match. */
export function RegexInput({ value, onValueChange, flags = '', samples = [], className, ...props }: TextInputProps & { flags?: string; samples?: readonly string[] }) {
  const id = React.useId()
  const error = value ? regexError(value, flags) : undefined
  const re = value && !error ? new RegExp(value, flags.replace(/[gy]/g, '')) : undefined
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Input {...props} spellCheck={false} autoCapitalize="none" className="font-mono" value={value} onChange={(e) => onValueChange(e.target.value)} aria-invalid={error ? true : props['aria-invalid']} aria-describedby={[props['aria-describedby'], error && id].filter(Boolean).join(' ') || undefined} />
      {error && (
        <p id={id} className="text-meta font-normal text-danger-fg">
          {error}
        </p>
      )}
      {re && samples.length > 0 && (
        <ul aria-label="Samples" className="flex flex-col gap-0.5 font-mono text-[12px]">
          {samples.map((s) => (
            <li key={s} className={re.test(s) ? 'text-success-fg' : 'text-muted'}>
              <span aria-hidden="true">{re.test(s) ? '✓' : '·'} </span>
              {s}
              <span className="sr-only">{re.test(s) ? ' matches' : ' does not match'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** CronInput is a cron expression, explained in words with its next runs. */
export function CronInput({ value, onValueChange, timeZone, runs = 3, className, ...props }: TextInputProps & { timeZone?: string; /** How many next runs are shown; 0 for none. */ runs?: number }) {
  const id = React.useId()
  // An unknown name would make nextRuns throw; this is then the browser's zone.
  const zone = useTimeZone(timeZone)
  const read = React.useMemo(() => {
    if (!value.trim()) return {}
    try {
      const cron = parseCron(value)
      return { text: describeCron(cron), next: runs ? nextRuns(cron, { count: runs, timeZone: zone }) : [] }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [value, runs, zone])
  const fmt = zoneFormat(zone, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const next = read.next?.map((d, i) => (
    <React.Fragment key={d.getTime()}>
      {i > 0 && ' · '}
      <Timestamp value={d} timeZone={timeZone}>
        {fmt.format(d)}
      </Timestamp>
    </React.Fragment>
  ))
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Input placeholder="0 3 * * *" {...props} spellCheck={false} autoComplete="off" className="font-mono" value={value} onChange={(e) => onValueChange(e.target.value)} aria-invalid={read.error ? true : props['aria-invalid']} aria-describedby={[props['aria-describedby'], id].filter(Boolean).join(' ')} />
      <div id={id} className="text-meta font-normal text-muted">
        {read.error ? (
          <span className="text-danger-fg">{read.error}</span>
        ) : (
          read.text && (
            <>
              <span className="text-secondary">{read.text}</span>
              {next!.length > 0 ? <span> · next {next}</span> : runs > 0 && <span className="text-warning-fg"> · never runs</span>}
            </>
          )
        )}
      </div>
    </div>
  )
}

const HEX = /^#[0-9a-f]{6}$/i
/** ColorInput is a colour as #rrggbb: a swatch that opens the browser's picker, the text and optional presets. */
export function ColorInput({ value, onValueChange, presets = [], disabled, className, ...props }: TextInputProps & { presets?: readonly string[] }) {
  const bad = value !== '' && !HEX.test(value)
  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <input type="color" aria-label="Pick a colour" disabled={disabled} value={HEX.test(value) ? value : '#000000'} onChange={(e) => onValueChange(e.target.value)} className="size-(--control-md) shrink-0 cursor-pointer rounded-md border border-field-line bg-field p-1 disabled:opacity-50 pointer-coarse:size-11" />
      <Input placeholder="#6366f1" {...props} disabled={disabled} spellCheck={false} maxLength={7} className="w-28 font-mono" value={value} onChange={(e) => onValueChange(e.target.value)} aria-invalid={bad || props['aria-invalid']} />
      {presets.map((c) => (
        <button key={c} type="button" disabled={disabled} aria-label={`Use ${c}`} aria-pressed={c.toLowerCase() === value.toLowerCase()} onClick={() => onValueChange(c)} className="size-5 rounded-full border border-default aria-pressed:ring-2 aria-pressed:ring-focus aria-pressed:ring-offset-2 aria-pressed:ring-offset-canvas" style={{ backgroundColor: c }} />
      ))}
    </div>
  )
}

/** What a form does with a secret the server holds. The stored value itself is never sent here. */
export type SecretValue = { action: 'keep' } | { action: 'replace'; value: string } | { action: 'clear' }
export const keepSecret: SecretValue = { action: 'keep' }

/**
 * secretFields turns the choice into the fields of the request: nothing keeps
 * the secret, `<name>` replaces it, `clear_<name>: true` removes it. Replacing
 * with an empty text keeps it, so an untouched field never erases a secret.
 */
export function secretFields<N extends string>(name: N, v: SecretValue): { [K in N]?: string } & { [K in `clear_${N}`]?: true } {
  if (v.action === 'clear') return { [`clear_${name}`]: true } as never
  return (v.action === 'replace' && v.value !== '' ? { [name]: v.value } : {}) as never
}

/** hasSecret reads `has_<name>` of a resource. */
export const hasSecret = (resource: object | undefined, name: string): boolean => (resource as Record<string, unknown> | undefined)?.[`has_${name}`] === true

export interface SecretInputProps extends Omit<InputProps, 'value' | 'onChange' | 'type' | 'trailing'> {
  value: SecretValue
  onValueChange: (v: SecretValue) => void
  /** The server holds one already. */
  stored: boolean
  /** Whether it may be removed (default true). */
  clearable?: boolean
  storedLabel?: string
}

/** SecretInput sets a secret without ever showing the stored one: it is kept until someone replaces or removes it. */
export function SecretInput({ value, onValueChange, stored, clearable = true, storedLabel = 'Stored. It is not shown again.', disabled, className, ...props }: SecretInputProps) {
  const input = React.useRef<HTMLInputElement>(null)
  const editing = !stored || value.action === 'replace'
  // An error here is said at the first button, which may not have aria-invalid.
  const wrong = props['aria-invalid'] ? { 'data-tsxui-wrong': '', 'aria-describedby': props['aria-describedby'] } : undefined
  if (!editing)
    return (
      // The id is not on the button: the field's label would become its name.
      <div id={props.id} className={cn('flex min-h-(--control-md) flex-wrap items-center gap-2 text-[13px]', className)}>
        <span className={cn('min-w-0 flex-1', value.action === 'clear' ? 'text-warning-fg' : 'text-muted')}>{value.action === 'clear' ? 'Will be removed when you save.' : storedLabel}</span>
        {value.action === 'clear' ? (
          <Button {...wrong} size="sm" disabled={disabled} onClick={() => onValueChange(keepSecret)}>
            Keep it
          </Button>
        ) : (
          <>
            <Button
              {...wrong}
              size="sm"
              disabled={disabled}
              onClick={() => {
                onValueChange({ action: 'replace', value: '' })
                requestAnimationFrame(() => input.current?.focus())
              }}
            >
              Replace
            </Button>
            {clearable && (
              <Button size="sm" variant="danger" disabled={disabled} onClick={() => onValueChange({ action: 'clear' })}>
                Remove
              </Button>
            )}
          </>
        )}
      </div>
    )
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <PasswordInput
        {...props}
        ref={input}
        disabled={disabled}
        autoComplete="new-password"
        value={value.action === 'replace' ? value.value : ''}
        onChange={(e) => onValueChange(!stored && e.target.value === '' ? keepSecret : { action: 'replace', value: e.target.value })}
      />
      {stored && (
        <Button size="sm" disabled={disabled} onClick={() => onValueChange(keepSecret)}>
          Keep stored
        </Button>
      )}
    </div>
  )
}
