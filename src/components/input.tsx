import * as React from 'react'
import { ChevronDown, Eye, EyeOff, Search, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { composeRefs } from '../core/compose.js'
import { useComponentProps, useThemeClasses } from '../theme/parts.js'
import { IconButton } from './button.js'
import { useIncomplete, useRestore } from './incomplete-field.js'

/** The look every field shares. */
export const inputClass = cn(
  'w-full min-w-0 rounded-md border border-field-line bg-field px-(--control-px) text-[14px] text-primary',
  'transition-[border-color,box-shadow]',
  'hover:border-field-line-hover focus-visible:border-field-line-focus focus-visible:ring-[3px] focus-visible:ring-field-line-focus/25 focus-visible:outline-none',
  'disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-field-line-invalid/70 aria-[invalid=true]:focus-visible:ring-field-line-invalid/25',
  '[&:is(input,textarea):read-only]:bg-field-readonly',
  // Dates and times without the browser's own look: with it, iOS makes a field of full width wider than
  // that, by its padding and border, and centres the value. The parts inside, such as the calendar button, stay.
  '[&:is([type=date],[type=time],[type=datetime-local],[type=month],[type=week])]:appearance-none [&::-webkit-date-and-time-value]:text-start',
)
export const inputSizes = { sm: 'h-(--control-sm) text-[13px] pointer-coarse:h-11', md: 'h-(--control-md) pointer-coarse:h-11', lg: 'h-(--control-lg) pointer-coarse:h-11' }
export type InputSize = keyof typeof inputSizes

export interface InputProps extends Omit<React.ComponentProps<'input'>, 'size' | 'prefix'> {
  inputSize?: InputSize
  /** An icon or text inside the field, before the value. */
  leading?: React.ReactNode
  /** A unit, a button or an icon inside the field, after the value. */
  trailing?: React.ReactNode
}

export function Input(given: InputProps) {
  const { className, inputSize = 'md', leading, trailing, ...props } = useComponentProps('Input', given)
  const themed = useThemeClasses('Input', { size: inputSize })
  const incomplete = useIncomplete(props)
  // The message follows the control in a fragment, so the control stays the same element when it appears.
  return (
    <>
      {!leading && !trailing ? (
        <input className={cn(inputClass, inputSizes[inputSize], themed, className)} {...props} {...incomplete.props} />
      ) : (
        <span className={cn('relative flex w-full items-center', className)}>
          {leading && <span className="pointer-events-none absolute left-2.5 flex items-center text-[13px] text-muted [&_svg]:size-4">{leading}</span>}
          <input className={cn(inputClass, inputSizes[inputSize], leading && 'pl-8.5', trailing && 'pr-10', themed)} {...props} {...incomplete.props} />
          {trailing && <span className="absolute right-1.5 flex items-center gap-1 text-[13px] text-muted">{trailing}</span>}
        </span>
      )}
      {incomplete.message}
    </>
  )
}

// An icon button inside a field: 36 px to see on touch and 44 px to touch, in a field that is 44 px high.
const touchInField = "pointer-coarse:relative pointer-coarse:before:absolute pointer-coarse:before:-inset-[5px] pointer-coarse:before:content-['']"
// The text ends before that area, so a tap at its end places the cursor.
const textBeforeButton = 'pointer-coarse:[&_input]:pr-12'

/** PasswordInput can show what was typed. */
export function PasswordInput({ showLabel = 'Show password', hideLabel = 'Hide password', ...props }: Omit<InputProps, 'type' | 'trailing'> & { showLabel?: string; hideLabel?: string }) {
  const [shown, setShown] = React.useState(false)
  return <Input {...props} className={cn(textBeforeButton, props.className)} type={shown ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" trailing={<IconButton size="icon-sm" tooltip={false} className={touchInField} label={shown ? hideLabel : showLabel} aria-pressed={shown} icon={shown ? <EyeOff /> : <Eye />} onClick={() => setShown((s) => !s)} disabled={props.disabled} />} />
}

/** SearchInput has a magnifier and a button that empties it. */
export function SearchInput({ value, onValueChange, clearLabel = 'Clear search', ref, className, ...props }: Omit<InputProps, 'type' | 'value' | 'onChange'> & { value: string; onValueChange: (v: string) => void; clearLabel?: string }) {
  const inner = React.useRef<HTMLInputElement>(null)
  return (
    <Input
      {...props}
      ref={composeRefs(inner, ref)}
      type="search"
      role="searchbox"
      // The browser's own cross would stand beside the button, and WebKit still takes a tap on it.
      className={cn('[&_input::-webkit-search-cancel-button]:hidden', value && textBeforeButton, className)}
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      leading={<Search strokeWidth={1.75} aria-hidden="true" />}
      trailing={
        value ? (
          <IconButton
            size="icon-sm"
            tooltip={false}
            className={touchInField}
            label={clearLabel}
            icon={<X />}
            onClick={() => {
              onValueChange('')
              inner.current?.focus()
            }}
          />
        ) : undefined
      }
    />
  )
}

export interface NumberInputProps extends Omit<InputProps, 'type' | 'value' | 'onChange'> {
  /** undefined is an empty field. */
  value: number | undefined
  onValueChange: (v: number | undefined) => void
  integer?: boolean
  /** Written after the number, such as "days". */
  unit?: React.ReactNode
}

/** NumberInput keeps a number, not text: an empty field is undefined. */
export function NumberInput({ value, onValueChange, integer, unit, step, ref, ...props }: NumberInputProps) {
  const written = value === undefined ? '' : String(value)
  const [text, setText] = React.useState(written)
  const [seen, setSeen] = React.useState(value)
  const changed = !Object.is(value, seen)
  if (changed) setSeen(value)
  // A sign or a point alone is no number yet: the value stays the last one.
  const unfinished = text !== '' && !Number.isFinite(Number(text))
  // Follow a value that was changed from outside, but leave "1." alone while typing.
  if (unfinished ? changed : value !== undefined ? Number(text) !== value || text === '' : text !== '') setText(written)
  const restore = useRestore(ref, () => setText(written))
  return (
    <Input
      {...props}
      ref={restore.ref}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      data-step={step}
      data-incomplete={unfinished ? 'Complete the number, or clear it' : undefined}
      value={text}
      trailing={unit ? <span className="pr-1.5">{unit}</span> : props.trailing}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        if (!(integer ? /^-?\d*$/ : /^-?\d*\.?\d*$/).test(t)) return
        setText(t)
        const n = Number(t)
        if (t === '') onValueChange(undefined)
        else if (Number.isFinite(n)) onValueChange(n)
      }}
    />
  )
}

export interface TextareaProps extends React.ComponentProps<'textarea'> {
  /** Grows with the content between minRows and maxRows (default on). */
  autosize?: boolean
  minRows?: number
  maxRows?: number
  mono?: boolean
}

/** Textarea grows with its content; beyond maxRows it scrolls. */
export function Textarea({ className, autosize = true, minRows = 3, maxRows = 16, mono, ref, onChange, ...props }: TextareaProps) {
  const inner = React.useRef<HTMLTextAreaElement | null>(null)
  const themed = useThemeClasses('Textarea')
  const setRef = React.useMemo(() => composeRefs(inner, ref), [ref])
  const resize = React.useCallback(() => {
    const el = inner.current
    if (!el || !autosize) return
    const cs = window.getComputedStyle(el)
    const line = parseFloat(cs.lineHeight) || 22
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
    el.style.height = 'auto'
    const h = Math.min(Math.max(el.scrollHeight, line * minRows + pad), line * maxRows + pad)
    el.style.height = `${h}px`
    el.style.overflowY = el.scrollHeight > h ? 'auto' : 'hidden'
  }, [autosize, minRows, maxRows])
  React.useLayoutEffect(resize, [resize, props.value])
  return (
    <textarea
      ref={setRef}
      rows={minRows}
      onChange={(e) => {
        onChange?.(e)
        resize()
      }}
      className={cn(inputClass, 'resize-none py-2 leading-[22px]', mono && 'font-mono text-[13px]', themed, className)}
      {...props}
    />
  )
}

export interface NativeSelectProps extends Omit<React.ComponentProps<'select'>, 'size'> {
  inputSize?: InputSize
}

/** NativeSelect is the browser's own select: the best choice on phones and for short lists of plain text. */
export function NativeSelect({ className, children, inputSize = 'md', ...props }: NativeSelectProps) {
  const themed = useThemeClasses('Input', { size: inputSize })
  return (
    <div className={cn('relative', className)}>
      <select className={cn(inputClass, inputSizes[inputSize], 'appearance-none pr-8', themed)} {...props}>
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted" strokeWidth={1.75} />
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Input: ComponentTheme<InputProps, 'root'>
    Textarea: ComponentTheme<TextareaProps, 'root'>
  }
}
