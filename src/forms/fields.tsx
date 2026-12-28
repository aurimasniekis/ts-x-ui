import * as React from 'react'
import { useStore } from '@tanstack/react-form'
import { Checkbox, CheckboxGroup, RadioGroup, Slider, Switch, type CheckboxGroupProps, type RadioGroupProps, type SliderProps } from '../components/choice.js'
import { Field, type FieldControlProps, type FieldProps } from '../components/field.js'
import { Input, NativeSelect, NumberInput, PasswordInput, Textarea, type InputProps, type NativeSelectProps, type NumberInputProps, type TextareaProps } from '../components/input.js'
import { Select, type SelectProps } from '../components/select.js'
import { Combobox, MultiSelect, type ComboboxProps, type MultiSelectProps } from '../inputs/combobox.js'
import { KeyValueEditor, TagsInput, type KeyValue, type KeyValueEditorProps, type TagsInputProps } from '../inputs/lists.js'
import { ColorInput, CronInput, SecretInput, URLInput, type SecretInputProps, type SecretValue, type TextInputProps } from '../inputs/text.js'
import { DateInput, DateTimeInput, DurationInput, RetentionPolicyInput, TimeInput, TimezoneSelect, type DateInputProps, type DateTimeInputProps, type DurationInputProps, type RetentionPolicyInputProps } from '../inputs/time.js'
import { leaveField } from '../core/leave-field.js'
import { useFieldContext } from './context.js'
import { firstError } from './submit.js'

/** What every bound field takes besides the props of its control. */
export type BoundFieldProps = Pick<FieldProps, 'label' | 'hint' | 'aside' | 'required' | 'orientation' | 'classNames' | 'styles' | 'slots' | 'slotProps'> & {
  /** Of the field around the control; `controlClassName` is the control's own. */
  className?: string
  controlClassName?: string
}

/** The props of a control without those the form supplies. */
type Free<P> = Omit<P, 'value' | 'onValueChange' | 'onChange' | 'id' | 'aria-invalid' | 'aria-describedby' | 'required' | keyof BoundFieldProps>

/** useBoundField gives the value, its setter and the first error of the field around. The base of every component here, and of yours. */
export function useBoundField<T>() {
  const field = useFieldContext<T>()
  const value = useStore(field.store, (s) => s.value)
  const error = useStore(field.store, (s) => firstError(s.meta.errors))
  return { field, value, error, set: (v: T) => field.handleChange(v), blur: () => leaveField(field) }
}

/** splitField separates what belongs to the Field from what belongs to the control. */
function splitField<P extends BoundFieldProps>(props: P) {
  const { label, hint, aside, required, orientation, classNames, styles, slots, slotProps, className, controlClassName, ...control } = props
  return { shell: { label, hint, aside, required, orientation, classNames, styles, slots, slotProps, className }, control: { ...control, className: controlClassName } }
}

/**
 * bindField makes a field component from a control that takes `value` and
 * `onValueChange`. Register the result with createFormHook to use it as
 * `<f.RegionField>`. The third argument is the label as text, for controls
 * that a <label> cannot name, such as groups.
 */
export function bindField<T, P extends object>(render: (control: FieldControlProps & { value: T; onValueChange: (v: T) => void; onBlur: () => void }, props: Free<P> & { className?: string }, label: string | undefined) => React.ReactNode) {
  return function BoundField(props: BoundFieldProps & Free<P>) {
    const { value, error, set, blur } = useBoundField<T>()
    const { shell, control } = splitField(props)
    return (
      <Field {...shell} error={error}>
        {(p) => render({ ...p, value, onValueChange: set, onBlur: blur }, control as never, typeof props.label === 'string' ? props.label : undefined)}
      </Field>
    )
  }
}

export const TextField = bindField<string | undefined, InputProps>(({ onValueChange, value, ...c }, p) => <Input {...p} {...c} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />)
export const PasswordField = bindField<string | undefined, Omit<InputProps, 'type' | 'trailing'>>(({ onValueChange, value, ...c }, p) => <PasswordInput {...p} {...c} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />)
export const TextareaField = bindField<string | undefined, TextareaProps>(({ onValueChange, value, ...c }, p) => <Textarea {...p} {...c} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />)
export const URLField = bindField<string, TextInputProps & { schemes?: readonly string[] }>((c, p) => <URLInput {...p} {...c} value={c.value ?? ''} />)
export const CronField = bindField<string, TextInputProps & { timeZone?: string; runs?: number }>((c, p) => <CronInput {...p} {...c} value={c.value ?? ''} />)
export const ColorField = bindField<string, TextInputProps & { presets?: readonly string[] }>((c, p) => <ColorInput {...p} {...c} value={c.value ?? ''} />)
export const NumberField = bindField<number | undefined, NumberInputProps>((c, p) => <NumberInput {...p} {...c} />)
export const DurationField = bindField<number | undefined, DurationInputProps>(({ onValueChange, ...c }, p) => <DurationInput {...p} {...c} onValueChange={(v) => onValueChange(v)} />)
export const DateField = bindField<string | undefined, DateInputProps>((c, p) => <DateInput {...p} {...c} />)
export const TimeField = bindField<string | undefined, DateInputProps>((c, p) => <TimeInput {...p} {...c} />)
export const DateTimeField = bindField<string | undefined, DateTimeInputProps>((c, p) => <DateTimeInput {...p} {...c} />)
export const NativeSelectField = bindField<string | undefined, NativeSelectProps>(({ onValueChange, value, ...c }, p) => <NativeSelect {...p} {...c} value={value ?? ''} onChange={(e) => onValueChange(e.target.value)} />)
export const SelectField = bindField<string | undefined, SelectProps>(({ onBlur: _, ...c }, p) => <Select {...p} {...c} />)
export const ComboboxField = bindField<string | null | undefined, ComboboxProps>((c, p) => <Combobox {...p} {...c} value={c.value ?? null} />)
export const MultiSelectField = bindField<string[], MultiSelectProps>((c, p) => <MultiSelect {...p} {...c} value={c.value ?? []} />)
export const TimezoneField = bindField<string | null | undefined, Omit<ComboboxProps, 'options' | 'load'>>((c, p) => <TimezoneSelect {...p} {...c} value={c.value ?? null} />)
export const TagsField = bindField<string[], TagsInputProps>((c, p) => <TagsInput {...p} {...c} value={c.value ?? []} />)
export const KeyValueField = bindField<KeyValue[], KeyValueEditorProps>(({ onBlur: _, required: _r, ...c }, p, label) => <KeyValueEditor aria-label={label} {...p} {...c} value={c.value ?? []} />)
export const SecretField = bindField<SecretValue, SecretInputProps>((c, p) => <SecretInput {...(p as { stored: boolean })} {...c} />)
export const RetentionField = bindField<number | null | undefined, RetentionPolicyInputProps>(({ onBlur: _, ...c }, p, label) => <RetentionPolicyInput aria-label={label} {...p} {...c} />)
export const RadioField = bindField<string | undefined, RadioGroupProps<string>>(({ onBlur: _, ...c }, p, label) => <RadioGroup {...p} {...c} label={label} />)
export const CheckboxGroupField = bindField<string[], CheckboxGroupProps<string>>((c, p, label) => <CheckboxGroup {...p} value={c.value ?? []} onValueChange={c.onValueChange} label={label} />)
export const SliderField = bindField<number, SliderProps>(({ onBlur, value, onValueChange, id }, p, label) => <Slider {...p} label={label ?? 'Value'} id={id} value={value} onValueChange={onValueChange} onBlur={onBlur} />)

type ToggleProps = Omit<BoundFieldProps, 'aside' | 'orientation' | 'classNames' | 'styles' | 'slots' | 'slotProps'> & { disabled?: boolean }

function useToggle({ hint }: Pick<ToggleProps, 'hint'>) {
  const id = React.useId()
  const { value, error, set, blur } = useBoundField<boolean>()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return {
    id,
    error,
    control: { id, checked: value === true, onCheckedChange: (on: boolean | 'indeterminate') => set(on === true), onBlur: blur, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy },
    note: error ? (
      <p id={`${id}-err`} className="mt-0.5 text-meta font-normal text-danger-fg">
        {error}
      </p>
    ) : hint ? (
      <p id={`${id}-hint`} className="mt-0.5 text-meta font-normal text-muted">
        {hint}
      </p>
    ) : null,
  }
}

/** CheckboxField is a box before its text. */
export function CheckboxField({ label, required, disabled, className, controlClassName, ...rest }: ToggleProps) {
  const { id, control, note } = useToggle(rest)
  return (
    <div className={`flex items-start gap-2.5 ${className ?? ''}`}>
      <Checkbox {...control} required={required} disabled={disabled} className={controlClassName} />
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[13px] leading-4 text-primary">
          {label}
        </label>
        {note}
      </div>
    </div>
  )
}

/** SwitchField is a setting that is on or off, its text on the left. */
export function SwitchField({ label, disabled, className, controlClassName, required: _, ...rest }: ToggleProps) {
  const { id, control, note } = useToggle(rest)
  return (
    <div className={`flex items-start justify-between gap-4 ${className ?? ''}`}>
      <div className="min-w-0">
        <label htmlFor={id} className="text-[13px] font-medium text-primary">
          {label}
        </label>
        {note}
      </div>
      <Switch {...control} disabled={disabled} className={controlClassName ?? 'mt-0.5'} />
    </div>
  )
}
