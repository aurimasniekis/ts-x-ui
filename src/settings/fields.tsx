import * as React from 'react'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { SwitchRow } from '../components/choice.js'
import { Field, type FieldControlProps, type FieldProps } from '../components/field.js'
import { Input, NativeSelect, NumberInput, Textarea, type InputProps } from '../components/input.js'
import { cn } from '../core/cn.js'
import { hasSecret, keepSecret, SecretInput, type SecretValue } from '../inputs/index.js'
import { useSectionForm } from './section-form.js'
import { ShowsContext } from './shows.js'

/** SettingsControl is what a field's control gets: its value, and the props that tie it to label and error. */
export interface SettingsControl<V> {
  value: V
  set: (value: V) => void
  /** Spread these on the control. */
  props: FieldControlProps
  /** The user may not change it, or it is managed elsewhere. */
  locked: boolean
}

export interface SettingsFieldProps<V> extends Omit<FieldProps, 'children' | 'error'> {
  /** The name in the draft; the server's errors for it appear here. */
  name: string
  children: (control: SettingsControl<V>) => React.ReactNode
}

/** Keeps the form from saying above what this field says itself. */
function useShows(name: string) {
  const shows = React.useContext(ShowsContext)
  React.useLayoutEffect(() => shows(name), [shows, name])
}

/** SettingsField puts any control into a SectionForm. The fields below are made with it. */
export function SettingsField<V>({ name, aside, hint, children, ...props }: SettingsFieldProps<V>) {
  const { draft, set, errors, readOnly, managedBy } = useSectionForm()
  const managed = managedBy(name)
  useShows(name)
  return (
    <Field {...props} error={errors[name]} aside={managed ? <Badge tone="info">Managed</Badge> : aside} hint={managed ?? hint}>
      {(p) => children({ value: draft[name] as V, set: (v) => set(name, v), props: p, locked: readOnly || managed !== undefined })}
    </Field>
  )
}

type Common = Omit<SettingsFieldProps<never>, 'children'>

/** SettingsTextField is a line of text. */
export function SettingsTextField({ placeholder, mono, type, trailing, inputMode, maxLength, ...field }: Common & { mono?: boolean } & Pick<InputProps, 'placeholder' | 'type' | 'trailing' | 'inputMode' | 'maxLength'>) {
  return (
    <SettingsField<string | undefined> {...field}>
      {({ value, set, props, locked }) => <Input {...props} {...{ type, trailing, inputMode, maxLength, placeholder }} autoComplete="off" spellCheck={mono ? false : undefined} className={cn(mono && 'font-mono')} value={value ?? ''} readOnly={locked} onChange={(e) => set(e.target.value)} />}
    </SettingsField>
  )
}

/** SettingsNumberField is a number. With `empty`, that number is shown as an empty field, such as 0 for "no limit". */
export function SettingsNumberField({ unit, integer = true, placeholder, empty, ...field }: Common & { unit?: React.ReactNode; integer?: boolean; placeholder?: string; empty?: number }) {
  return (
    <SettingsField<number | undefined> {...field}>
      {({ value, set, props, locked }) => <NumberInput {...props} unit={unit} integer={integer} placeholder={placeholder} className="tabular" value={value === empty ? undefined : value} readOnly={locked} onValueChange={(v) => set(v ?? empty)} />}
    </SettingsField>
  )
}

/** SettingsTextArea is free text. */
export function SettingsTextArea({ placeholder, mono, minRows, ...field }: Common & { placeholder?: string; mono?: boolean; minRows?: number }) {
  return (
    <SettingsField<string | undefined> {...field}>
      {({ value, set, props, locked }) => <Textarea {...props} mono={mono} minRows={minRows} spellCheck={mono ? false : undefined} placeholder={placeholder} value={value ?? ''} readOnly={locked} onChange={(e) => set(e.target.value)} />}
    </SettingsField>
  )
}

/** toLines splits a list typed one per line; commas and spaces separate too. */
export const toLines = (text: string): string[] => text.split(/[\s,]+/).filter(Boolean)

function Lines({ control: { value, set, props, locked }, placeholder, minRows }: { control: SettingsControl<string[] | null | undefined>; placeholder?: string; minRows?: number }) {
  const [text, setText] = React.useState(() => (value ?? []).join('\n'))
  // Follow a value that was changed from outside, but leave what is being typed alone.
  if (toLines(text).join('\n') !== (value ?? []).join('\n')) setText((value ?? []).join('\n'))
  return (
    <Textarea
      {...props}
      mono
      minRows={minRows}
      spellCheck={false}
      autoCapitalize="none"
      placeholder={placeholder}
      value={text}
      readOnly={locked}
      onChange={(e) => {
        setText(e.target.value)
        set(toLines(e.target.value))
      }}
    />
  )
}

/** SettingsLinesField is a list of words, one per line. Its value is an array. */
export function SettingsLinesField({ placeholder, minRows = 2, ...field }: Common & { placeholder?: string; minRows?: number }) {
  return <SettingsField<string[] | null | undefined> {...field}>{(control) => <Lines control={control} placeholder={placeholder} minRows={minRows} />}</SettingsField>
}

/** SettingsSelectField chooses one of a few options. */
export function SettingsSelectField({ options, ...field }: Common & { options: readonly { value: string; label: string; disabled?: boolean }[] }) {
  return (
    <SettingsField<string | undefined> {...field}>
      {({ value, set, props, locked }) => (
        <NativeSelect {...props} disabled={locked} value={value ?? ''} onChange={(e) => set(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </NativeSelect>
      )}
    </SettingsField>
  )
}

/** SettingsSwitchField is a setting that is on or off. */
export function SettingsSwitchField({ name, label, hint }: { name: string; label: React.ReactNode; hint?: React.ReactNode }) {
  const { draft, set, errors, readOnly, managedBy } = useSectionForm()
  const managed = managedBy(name)
  useShows(name)
  return <SwitchRow label={label} description={errors[name] ? <span className="text-danger-fg">{errors[name]}</span> : (managed ?? hint)} checked={draft[name] === true} disabled={readOnly || managed !== undefined} aria-invalid={errors[name] ? true : undefined} onCheckedChange={(v) => set(name, v)} />
}

/**
 * SettingsSecretField sets a secret without showing the stored one. Name it in
 * the form's `secrets`. `multiline` is for keys and certificates.
 */
export function SettingsSecretField({ placeholder, multiline, clearable, ...field }: Common & { placeholder?: string; multiline?: boolean; clearable?: boolean }) {
  const { stored } = useSectionForm()
  const has = hasSecret(stored, field.name)
  return (
    <SettingsField<SecretValue | undefined> {...field}>
      {({ value = keepSecret, set, props, locked }) =>
        multiline && (!has || value.action === 'replace') ? (
          <div className="flex flex-col items-start gap-2">
            <Textarea
              {...props}
              mono
              minRows={3}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="none"
              placeholder={placeholder}
              readOnly={locked}
              value={value.action === 'replace' ? value.value : ''}
              onChange={(e) => set(!has && e.target.value === '' ? keepSecret : { action: 'replace', value: e.target.value })}
            />
            {has && (
              <Button size="sm" disabled={locked} onClick={() => set(keepSecret)}>
                Keep stored
              </Button>
            )}
          </div>
        ) : (
          <SecretInput {...props} placeholder={placeholder} stored={has} clearable={clearable} disabled={locked} value={value} onValueChange={set} />
        )
      }
    </SettingsField>
  )
}

/** SettingsFields puts fields side by side from small screens on. */
export function SettingsFields({ columns = 2, className, ...props }: React.ComponentProps<'div'> & { columns?: 1 | 2 | 3 }) {
  return <div className={cn('grid grid-cols-1 gap-(--space-form)', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-3', className)} {...props} />
}
