import * as React from 'react'
import { Checkbox as C, RadioGroup as R, Slider as L, Switch as S } from 'radix-ui'
import { Check, Minus } from 'lucide-react'
import { cn } from '../core/cn.js'
import { useThemeClasses } from '../theme/parts.js'

/** 44 px to touch without changing the visible size. */
const touch = 'pointer-coarse:before:absolute pointer-coarse:before:-inset-3.5 pointer-coarse:before:content-[""]'

export type CheckboxProps = React.ComponentProps<typeof C.Root>

export function Checkbox({ className, ...props }: CheckboxProps) {
  const themed = useThemeClasses('Checkbox')
  return (
    <C.Root
      className={cn(
        'peer relative flex size-4 shrink-0 items-center justify-center rounded-xs border border-strong bg-field text-on-accent transition-colors hover:border-accent/70',
        'aria-[invalid=true]:border-field-line-invalid data-[state=checked]:border-accent-solid data-[state=checked]:bg-accent-solid data-[state=indeterminate]:border-accent-solid data-[state=indeterminate]:bg-accent-solid',
        'disabled:cursor-not-allowed disabled:opacity-45',
        touch,
        themed,
        className,
      )}
      {...props}
    >
      <C.Indicator className="group flex items-center justify-center">
        <Check className="size-3 group-data-[state=indeterminate]:hidden" strokeWidth={2.5} aria-hidden="true" />
        <Minus className="hidden size-3 group-data-[state=indeterminate]:block" strokeWidth={2.5} aria-hidden="true" />
      </C.Indicator>
    </C.Root>
  )
}

export type SwitchProps = React.ComponentProps<typeof S.Root>

export function Switch({ className, ...props }: SwitchProps) {
  const themed = useThemeClasses('Switch')
  return (
    <S.Root
      className={cn(
        'group relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border border-strong bg-elevated transition-colors',
        'data-[state=checked]:border-accent-solid data-[state=checked]:bg-accent-solid disabled:cursor-not-allowed disabled:opacity-45',
        touch,
        themed,
        className,
      )}
      {...props}
    >
      <S.Thumb className="block size-3 translate-x-[2px] rounded-full bg-secondary shadow-sm transition-transform data-[state=checked]:translate-x-[16px] data-[state=checked]:bg-on-accent" />
    </S.Root>
  )
}

/** SwitchRow is a setting that is on or off: name and explanation on the left, the switch on the right. */
export function SwitchRow({ label, description, className, ...props }: SwitchProps & { label: React.ReactNode; description?: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-[13px] font-medium text-primary">
          {label}
        </label>
        {description && (
          <p id={`${id}-d`} className="mt-0.5 text-meta font-normal text-muted">
            {description}
          </p>
        )}
      </div>
      <Switch id={id} aria-describedby={description ? `${id}-d` : undefined} className="mt-0.5" {...props} />
    </div>
  )
}

export interface ChoiceOption<V extends string = string> {
  value: V
  label: React.ReactNode
  description?: React.ReactNode
  icon?: React.ReactNode
  disabled?: boolean
}

interface GroupProps<V extends string> {
  options: readonly ChoiceOption<V>[]
  /** Accessible name; leave it out inside a Field that has one. */
  label?: string
  disabled?: boolean
  className?: string
  /** Options as cards with a border, for choices that need explaining. */
  cards?: boolean
  columns?: number
}

const cardClass = 'flex cursor-pointer items-start gap-3 rounded-md border border-default bg-surface p-3 transition-colors hover:border-strong has-[[data-state=checked]]:border-accent has-[[data-state=checked]]:bg-accent-soft has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60'
const plainClass = 'flex cursor-pointer items-start gap-2.5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60'

function ChoiceText({ option: o }: { option: ChoiceOption }) {
  return (
    <span className="min-w-0 flex-1 wrap-anywhere">
      <span className="flex items-center gap-2 text-[13px] leading-4 font-medium text-primary [&_svg]:size-4 [&_svg]:text-muted">
        {o.icon}
        {o.label}
      </span>
      {o.description && <span className="mt-1 block text-meta font-normal text-muted">{o.description}</span>}
    </span>
  )
}

export interface RadioGroupProps<V extends string> extends GroupProps<V> {
  value: V | undefined
  onValueChange: (v: V) => void
  id?: string
  required?: boolean
  /** With aria-invalid it is said at each radio button, not at the group. */
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

export function RadioGroup<V extends string>({ options, value, onValueChange, label, cards, columns, className, 'aria-describedby': describedBy, ...props }: RadioGroupProps<V>) {
  const id = React.useId()
  // With nothing to choose the group itself takes the focus, and keeps the message.
  const invalid = !!props['aria-invalid'] && !props.disabled && options.some((o) => !o.disabled)
  return (
    <R.Root {...props} aria-describedby={invalid ? undefined : describedBy} aria-label={label} value={value ?? null} onValueChange={(v) => onValueChange(v as V)} className={cn('grid grid-cols-1 gap-2.5', className)} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {options.map((o) => (
        <label key={o.value} htmlFor={`${id}-${o.value}`} className={cards ? cardClass : plainClass}>
          <R.Item id={`${id}-${o.value}`} value={o.value} disabled={o.disabled} aria-describedby={invalid ? describedBy : undefined} className={cn('relative flex size-4 shrink-0 items-center justify-center rounded-full border border-strong bg-field data-[state=checked]:border-accent-solid data-[state=checked]:bg-accent-solid', touch)}>
            <R.Indicator className="size-1.5 rounded-full bg-on-accent" />
          </R.Item>
          <ChoiceText option={o} />
        </label>
      ))}
    </R.Root>
  )
}

export interface CheckboxGroupProps<V extends string> extends GroupProps<V> {
  value: readonly V[]
  onValueChange: (v: V[]) => void
  id?: string
  /** The message of an error. Then it is said at each box, not only at the group. */
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** CheckboxGroup chooses any number of options; the value keeps the order of the options. */
export function CheckboxGroup<V extends string>({ options, value, onValueChange, label, disabled, cards, columns, className, id: groupId, 'aria-describedby': describedBy, 'aria-invalid': invalid }: CheckboxGroupProps<V>) {
  const id = React.useId()
  // ARIA 1.2 has no aria-invalid for a group: each box says it, with the message.
  return (
    <div role="group" id={groupId} aria-label={label} aria-describedby={invalid ? undefined : describedBy} className={cn('grid grid-cols-1 gap-2.5', className)} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {options.map((o) => (
        <label key={o.value} htmlFor={`${id}-${o.value}`} className={cards ? cardClass : plainClass}>
          <Checkbox
            id={`${id}-${o.value}`}
            checked={value.includes(o.value)}
            disabled={disabled || o.disabled}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? describedBy : undefined}
            onCheckedChange={(on) => onValueChange(options.map((x) => x.value).filter((v) => (v === o.value ? on === true : value.includes(v))))}
          />
          <ChoiceText option={o} />
        </label>
      ))}
    </div>
  )
}

export interface SliderProps extends Omit<React.ComponentProps<typeof L.Root>, 'value' | 'onValueChange' | 'defaultValue'> {
  value: number
  onValueChange: (v: number) => void
  /** Accessible name. */
  label: string
  /** The value in words for screen readers. */
  format?: (v: number) => string
}

export function Slider({ value, onValueChange, label, format, className, 'aria-invalid': invalid, 'aria-describedby': describedBy, ...props }: SliderProps) {
  return (
    <L.Root value={[value]} onValueChange={([v]) => v !== undefined && onValueChange(v)} className={cn('relative flex h-5 w-full touch-none items-center select-none data-[disabled]:opacity-45', className)} {...props}>
      <L.Track className="relative h-1 grow rounded-full bg-strong">
        <L.Range className="absolute h-full rounded-full bg-accent" />
      </L.Track>
      <L.Thumb aria-label={label} aria-valuetext={format?.(value)} aria-invalid={invalid} aria-describedby={describedBy} className={cn('relative block size-4 rounded-full border border-default bg-primary shadow-sm aria-[invalid=true]:border-field-line-invalid', touch)} />
    </L.Root>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Checkbox: ComponentTheme<CheckboxProps, 'root'>
    Switch: ComponentTheme<SwitchProps, 'root'>
  }
}
