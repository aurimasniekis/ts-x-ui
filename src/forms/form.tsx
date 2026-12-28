import * as React from 'react'
import { createFormHook, useStore } from '@tanstack/react-form'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { Button, IconButton, type ButtonProps } from '../components/button.js'
import { Notice } from '../components/feedback.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { holdIncomplete, restoreIncomplete } from '../core/incomplete.js'
import { askAgain } from '../core/refusal.js'
import { fieldContext, formContext, useFormContext } from './context.js'
import * as fields from './fields.js'
import { firstError, submitTo, type SubmitErrors } from './submit.js'

/**
 * FormRoot is the <form>: it submits through TanStack Form and leaves the checks
 * to it. A send that is refused moves the focus to the first wrong field, unless
 * the reader has moved on. Inside <form.AppForm>.
 */
export function FormRoot({ className, onSubmit, children, ...props }: React.ComponentProps<'form'>) {
  const form = useFormContext()
  const watch = useWatchSend()
  return (
    <form
      noValidate
      className={cn('flex flex-col gap-(--space-form)', className)}
      onSubmit={(e) => {
        // Before anything else: a partly filled field has no value, which would be sent as none.
        if (holdIncomplete(e.currentTarget)) {
          e.preventDefault()
          e.stopPropagation()
          return
        }
        onSubmit?.(e)
        if (e.defaultPrevented) return
        e.preventDefault()
        // A dialog's form inside another form must not submit both.
        e.stopPropagation()
        const answer = watch(e.currentTarget)
        void askAgain(form).finally(() => answer(!form.state.isValid))
      }}
      {...props}
    >
      {children}
    </form>
  )
}

/** FormErrors shows what belongs to no single field, announced. */
export function FormErrors({ className }: { className?: string }) {
  const form = useFormContext()
  const error = useStore(form.store, (s) => firstError(s.errors as readonly unknown[]))
  if (!error) return null
  return (
    <Notice tone="danger" className={className}>
      {error}
    </Notice>
  )
}

/** SubmitButton submits, and is busy while that goes on. */
export function SubmitButton({ children = 'Save', requireChanges, disabled, ...props }: ButtonProps & { /** Off until something changed. */ requireChanges?: boolean }) {
  const form = useFormContext()
  const [busy, unchanged] = useStore(form.store, (s) => `${s.isSubmitting}|${s.isDefaultValue}`).split('|').map((x) => x === 'true')
  return (
    <Button type="submit" variant="primary" loading={busy} disabled={disabled || (requireChanges && unchanged)} {...props}>
      {children}
    </Button>
  )
}

/** ResetButton puts the saved values back. */
export function ResetButton({ children = 'Discard', disabled, ...props }: ButtonProps) {
  const form = useFormContext()
  const idle = useStore(form.store, (s) => s.isDefaultValue || s.isSubmitting)
  return (
    <Button
      disabled={disabled || idle}
      {...props}
      onClick={(e) => {
        form.reset()
        if (e.currentTarget.form) restoreIncomplete(e.currentTarget.form)
      }}
    >
      {children}
    </Button>
  )
}

/** FormSection groups fields under a heading. */
export function FormSection({ title, description, children, columns, className }: { title?: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; /** Fields beside each other from the md width on. */ columns?: 1 | 2 | 3; className?: string }) {
  const id = React.useId()
  return (
    <section aria-labelledby={title ? id : undefined} className={cn('flex flex-col gap-(--space-form)', className)}>
      {(title || description) && (
        <div>
          {title && (
            <h3 id={id} className="text-section text-primary">
              {title}
            </h3>
          )}
          {description && <p className="mt-0.5 text-[13px] leading-5 text-muted">{description}</p>}
        </div>
      )}
      <div className={cn('grid grid-cols-1 gap-(--space-form)', columns === 2 && 'md:grid-cols-2', columns === 3 && 'md:grid-cols-3')}>{children}</div>
    </section>
  )
}

/** FormActions holds the buttons: on the right, a stack on phones; `sticky` keeps them in view below a long form. */
export function FormActions({ sticky, className, ...props }: React.ComponentProps<'div'> & { sticky?: boolean }) {
  return <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end [&>*]:max-sm:w-full', sticky && 'sticky bottom-0 z-10 -mx-1 border-t border-subtle bg-canvas/95 px-1 py-3 backdrop-blur', className)} {...props} />
}

export interface FieldArrayApi<T> {
  state: { value: T[] }
  pushValue: (v: T) => void
  removeValue: (i: number) => unknown
  moveValue: (from: number, to: number) => void
}

export interface FieldArrayProps<T> {
  /** The field of a `<form.Field name="steps" mode="array">`. */
  field: { state: { value: T[] }; pushValue: never; removeValue: never; moveValue: never } | FieldArrayApi<T>
  /** What a new row starts with. */
  newItem: () => T
  /** One row in words, such as "step". */
  noun?: string
  children: (index: number) => React.ReactNode
  min?: number
  max?: number
  sortable?: boolean
  disabled?: boolean
  empty?: React.ReactNode
  className?: string
}

/**
 * FieldArray draws the rows of an array field with buttons to add, remove and move them.
 *
 *   <form.AppField name="steps" mode="array">
 *     {(f) => <FieldArray field={f} noun="step" newItem={() => ({ name: '' })}>
 *       {(i) => <form.AppField name={`steps[${i}].name`}>{(s) => <s.TextField label="Name" />}</form.AppField>}
 *     </FieldArray>}
 *   </form.AppField>
 */
export function FieldArray<T>({ field, newItem, noun = 'entry', children, min = 0, max = Infinity, sortable, disabled, empty, className }: FieldArrayProps<T>) {
  const f = field as FieldArrayApi<T>
  const rows = f.state.value ?? []
  return (
    <div className={cn('flex flex-col gap-3', className)}>
      {rows.length === 0 && empty}
      {rows.map((_, i) => (
        <div key={i} role="group" aria-label={`${noun} ${i + 1}`} className="flex items-start gap-2 rounded-md border border-subtle p-3">
          <div className="flex min-w-0 flex-1 flex-col gap-(--space-form)">{children(i)}</div>
          {!disabled && (
            <div className="flex shrink-0">
              {sortable && (
                <>
                  <IconButton size="icon-sm" tooltip={false} label={`Move ${noun} ${i + 1} up`} icon={<ArrowUp />} disabled={i === 0} onClick={() => f.moveValue(i, i - 1)} />
                  <IconButton size="icon-sm" tooltip={false} label={`Move ${noun} ${i + 1} down`} icon={<ArrowDown />} disabled={i === rows.length - 1} onClick={() => f.moveValue(i, i + 1)} />
                </>
              )}
              <IconButton size="icon-sm" tooltip={false} label={`Remove ${noun} ${i + 1}`} icon={<X />} disabled={rows.length <= min} onClick={() => void f.removeValue(i)} />
            </div>
          )}
        </div>
      ))}
      {!disabled && (
        <Button size="sm" className="self-start" disabled={rows.length >= max} onClick={() => f.pushValue(newItem())}>
          <Plus aria-hidden="true" /> Add {noun}
        </Button>
      )}
    </div>
  )
}

const { TextField, PasswordField, TextareaField, URLField, CronField, ColorField, NumberField, DurationField, DateField, TimeField, DateTimeField, NativeSelectField, SelectField, ComboboxField, MultiSelectField, TimezoneField, TagsField, KeyValueField, SecretField, RetentionField, RadioField, CheckboxGroupField, SliderField, CheckboxField, SwitchField } = fields

/** The field components of useAppForm. Spread them into a createFormHook of your own to add more. */
export const fieldComponents = { TextField, PasswordField, TextareaField, URLField, CronField, ColorField, NumberField, DurationField, DateField, TimeField, DateTimeField, NativeSelectField, SelectField, ComboboxField, MultiSelectField, TimezoneField, TagsField, KeyValueField, SecretField, RetentionField, RadioField, CheckboxGroupField, SliderField, CheckboxField, SwitchField }
export const formComponents = { FormRoot, FormErrors, SubmitButton, ResetButton }

/**
 * useAppForm is TanStack's useForm with the fields above bound to it; the
 * form it returns is TanStack's own. withForm and withFieldGroup split large
 * forms, as TanStack describes.
 */
export const { useAppForm, withForm, withFieldGroup } = createFormHook({ fieldContext, formContext, fieldComponents, formComponents })

/**
 * serverSubmit are the options that send a form and show what the server
 * refuses next to the right fields:
 *
 *   const form = useAppForm({
 *     defaultValues,
 *     ...serverSubmit((v: Values) => save.mutateAsync(v), ['name', 'url']),
 *     onSubmit: close, // runs once the server accepted
 *   })
 */
export function serverSubmit<V>(send: (value: V) => Promise<unknown>, fieldNames: readonly string[]) {
  return {
    // A field the server refused must not lock the button.
    canSubmitWhenInvalid: true,
    validators: { onSubmitAsync: ({ value }: { value: V }): Promise<SubmitErrors | undefined> => submitTo(() => send(value), fieldNames) },
  }
}

/** Something that stops navigation while `when` holds. With TanStack Router: (when) => useBlocker({ shouldBlockFn: () => when && !window.confirm(…) }). */
export type UseNavigationBlocker = (when: boolean) => void
const noBlocker: UseNavigationBlocker = () => {}

/** useUnsavedChanges asks before the page is closed while there are changes. `useBlocker` is a hook for navigation inside the application; pass the same one on every render. */
export function useUnsavedChanges(changed: boolean, useBlocker: UseNavigationBlocker = noBlocker): void {
  useBlocker(changed)
  React.useEffect(() => {
    if (!changed) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [changed])
}
