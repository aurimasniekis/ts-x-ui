import * as React from 'react'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { Button, IconButton } from '../components/button.js'
import { CheckboxGroup, Switch } from '../components/choice.js'
import { Skeleton } from '../components/feedback.js'
import { Field, type FieldControlProps } from '../components/field.js'
import { Input, NativeSelect, NumberInput, PasswordInput, Textarea } from '../components/input.js'
import { DateInput, DateTimeInput, DurationInput, TimeInput } from '../inputs/time.js'
import { ColorInput, CronInput, URLInput } from '../inputs/text.js'
import { TagsInput } from '../inputs/lists.js'
import { TimezoneSelect } from '../inputs/time.js'
import { initialValue, joinPath, kindOf, resolveSchema, schemaLabel, type Schema, type SchemaErrors, type SchemaHints } from './schema.js'

const JSONEditor = React.lazy(() => import('../editor/index.js').then((m) => ({ default: m.JSONEditor })))
const MarkdownEditor = React.lazy(() => import('../editor/index.js').then((m) => ({ default: m.MarkdownEditor })))

/** What a widget gets: the value, its schema, and the attributes that tie it to its label and error. */
export interface SchemaWidgetProps {
  schema: Schema
  name: string
  path: string
  label: string
  value: unknown
  /** undefined removes the property. */
  onChange: (v: unknown) => void
  required: boolean
  disabled: boolean
  field: FieldControlProps
}
export type SchemaWidget = React.ComponentType<SchemaWidgetProps>
export type SchemaWidgets = Record<string, SchemaWidget>

/** What a field renderer gets: everything of a widget, the error, and the default look to wrap or replace. */
export interface SchemaFieldProps extends Omit<SchemaWidgetProps, 'field'> {
  error?: string
  children: React.ReactNode
}
export type SchemaFieldRenderer = (props: SchemaFieldProps) => React.ReactNode

interface Env {
  root: Schema
  errors: SchemaErrors
  disabled: boolean
  widgets: SchemaWidgets
  fields: Record<string, SchemaFieldRenderer>
  hints: Record<string, SchemaHints>
}
const Context = React.createContext<Env | undefined>(undefined)
const WidgetsContext = React.createContext<SchemaWidgets>({})

/** SchemaWidgetsProvider adds widgets for every SchemaForm inside. */
export function SchemaWidgetsProvider({ widgets, children }: { widgets: SchemaWidgets; children: React.ReactNode }) {
  const outer = React.useContext(WidgetsContext)
  return <WidgetsContext.Provider value={React.useMemo(() => ({ ...outer, ...widgets }), [outer, widgets])}>{children}</WidgetsContext.Provider>
}

/** What the object holds under this name itself. The names come from a server, and a plain object also has __proto__ and constructor. */
const own = <T,>(map: Record<string, T> | undefined, key: string): T | undefined => (map && Object.hasOwn(map, key) ? map[key] : undefined)
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const placeholder = (s: Schema) => s['x-placeholder'] ?? (s.examples?.[0] !== undefined && typeof s.examples[0] !== 'object' ? String(s.examples[0]) : undefined)
const orNothing = (v: string) => v || undefined

const TextWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => (
  <Input {...field} type={s.format === 'email' ? 'email' : 'text'} placeholder={placeholder(s)} disabled={disabled} maxLength={s.maxLength} value={text(value)} onChange={(e) => onChange(e.target.value)} />
)
const TextareaWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => <Textarea {...field} placeholder={placeholder(s)} disabled={disabled} maxLength={s.maxLength} value={text(value)} onChange={(e) => onChange(e.target.value)} />
const SecretWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => <PasswordInput {...field} autoComplete="new-password" placeholder={placeholder(s)} disabled={disabled} value={text(value)} onChange={(e) => onChange(orNothing(e.target.value))} />
const NumberWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => (
  <NumberInput {...field} integer={kindOf(s) === 'integer'} unit={s['x-unit']} placeholder={placeholder(s)} disabled={disabled} className="max-w-48" value={typeof value === 'number' ? value : undefined} onValueChange={onChange} />
)
const SwitchWidget: SchemaWidget = ({ value, onChange, disabled, field }) => <Switch {...field} className="self-start" checked={value === true} disabled={disabled} onCheckedChange={onChange} />
const EnumWidget: SchemaWidget = ({ schema: s, value, onChange, required, disabled, field }) => (
  <NativeSelect {...field} disabled={disabled} value={value === undefined ? '' : JSON.stringify(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : JSON.parse(e.target.value))}>
    {(!required || value === undefined) && <option value="">{required ? 'Choose…' : '—'}</option>}
    {(s.enum ?? []).map((o) => (
      <option key={JSON.stringify(o)} value={JSON.stringify(o)}>
        {own(s['x-labels'], String(o)) ?? String(o)}
      </option>
    ))}
  </NativeSelect>
)
const ChoicesWidget: SchemaWidget = ({ schema: s, label, value, onChange, disabled, field: { required: _, ...field } }) => {
  const options = s.items?.enum ?? []
  const chosen = Array.isArray(value) ? value.map((v) => JSON.stringify(v)) : []
  return <CheckboxGroup {...field} label={label} disabled={disabled} className="flex flex-wrap gap-x-4 gap-y-2" value={chosen} onValueChange={(v) => onChange(v.map((x) => JSON.parse(x) as unknown))} options={options.map((o) => ({ value: JSON.stringify(o), label: own(s['x-labels'], String(o)) ?? own(s.items?.['x-labels'], String(o)) ?? String(o) }))} />
}

/** An array of strings or numbers, one per line. */
const LinesWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => {
  const numeric = ['number', 'integer'].includes(String(s.items?.type))
  const [lines, setLines] = React.useState(() => (Array.isArray(value) ? value.join('\n') : ''))
  return (
    <Textarea
      {...field}
      disabled={disabled}
      mono
      minRows={2}
      value={lines}
      onChange={(e) => {
        setLines(e.target.value)
        const list = e.target.value.split('\n').map((l) => l.trim()).filter(Boolean)
        onChange(numeric ? list.map(Number) : list)
      }}
    />
  )
}
const TagsWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => <TagsInput {...field} max={s.maxItems} disabled={disabled} value={Array.isArray(value) ? value.map(String) : []} onValueChange={onChange} />
const JSONWidget: SchemaWidget = ({ label, value, onChange, disabled, field: { required: _, ...field } }) => (
  <React.Suspense fallback={<Skeleton className="h-24 rounded-md" />}>
    <JSONEditor {...field} label={label} readOnly={disabled} value={value} onValueChange={onChange} formatLabel={false} />
  </React.Suspense>
)
const MarkdownWidget: SchemaWidget = ({ label, value, onChange, disabled, field: { required: _, ...field } }) => (
  <React.Suspense fallback={<Skeleton className="h-24 rounded-md" />}>
    <MarkdownEditor {...field} label={label} readOnly={disabled} value={text(value)} onChange={onChange} />
  </React.Suspense>
)
const DurationWidget: SchemaWidget = ({ schema: s, value, onChange, disabled, field }) => <DurationInput {...field} min={s.minimum} max={s.maximum} disabled={disabled} className="max-w-48" value={typeof value === 'number' ? value : undefined} onValueChange={(v) => onChange(v)} />

/** The widgets SchemaForm has, by the name `x-widget`, a format or a kind asks for. Override any of them. */
export const schemaWidgets: SchemaWidgets = {
  string: TextWidget,
  text: TextareaWidget,
  secret: SecretWidget,
  number: NumberWidget,
  integer: NumberWidget,
  boolean: SwitchWidget,
  enum: EnumWidget,
  choices: ChoicesWidget,
  list: LinesWidget,
  tags: TagsWidget,
  json: JSONWidget,
  markdown: MarkdownWidget,
  /** A number of seconds. */
  duration: DurationWidget,
  date: ({ value, onChange, disabled, field }) => <DateInput {...field} disabled={disabled} className="max-w-48" value={orNothing(text(value))} onValueChange={onChange} />,
  time: ({ value, onChange, disabled, field }) => <TimeInput {...field} disabled={disabled} className="max-w-48" value={orNothing(text(value))} onValueChange={onChange} />,
  'date-time': ({ value, onChange, disabled, field }) => <DateTimeInput {...field} disabled={disabled} className="max-w-64" value={orNothing(text(value))} onValueChange={onChange} />,
  uri: ({ schema: s, value, onChange, disabled, field }) => <URLInput {...field} disabled={disabled} placeholder={placeholder(s)} value={text(value)} onValueChange={onChange} />,
  color: ({ value, onChange, disabled, field }) => <ColorInput {...field} disabled={disabled} value={text(value)} onValueChange={onChange} />,
  cron: ({ value, onChange, disabled, field }) => <CronInput {...field} disabled={disabled} value={text(value)} onValueChange={onChange} />,
  timezone: ({ value, onChange, disabled, field }) => <TimezoneSelect {...field} disabled={disabled} clearable value={orNothing(text(value)) ?? null} onValueChange={(v) => onChange(v ?? undefined)} />,
}
schemaWidgets.url = schemaWidgets.uri!

export interface SchemaFormProps {
  schema: Schema
  value: unknown
  onChange: (value: unknown) => void
  /** Messages by path, from checkValue, a validator or the server (see fieldPath). */
  errors?: SchemaErrors
  disabled?: boolean
  /** More widgets, or replacements, for `x-widget`, formats and kinds. */
  widgets?: SchemaWidgets
  /** Renderers by path; `*` stands for any index of a list, as in "steps.*.name". */
  fields?: Record<string, SchemaFieldRenderer>
  /** Hints by path, laid over the schema. "" is the form itself. */
  hints?: Record<string, SchemaHints>
  className?: string
}

/**
 * SchemaForm edits a value with fields made from its JSON Schema: nested
 * objects as groups, arrays of objects as lists, conditional fields as they
 * apply. What it cannot show as fields is edited as JSON in place.
 */
export function SchemaForm({ schema, value, onChange, errors = {}, disabled = false, widgets, fields = {}, hints = {}, className }: SchemaFormProps) {
  const shared = React.useContext(WidgetsContext)
  const env: Env = { root: schema, errors, disabled, fields, hints, widgets: { ...schemaWidgets, ...shared, ...widgets } }
  return (
    <Context.Provider value={env}>
      <ObjectFields schema={{ ...schema, ...hints[''] }} value={value} onChange={onChange} path="" className={className} />
    </Context.Provider>
  )
}

const byPath = <T,>(map: Record<string, T>, path: string): T | undefined => own(map, path) ?? own(map, path.replace(/(^|\.)\d+(?=\.|$)/g, '$1*'))

function ObjectFields({ schema, value, onChange, path, className }: { schema: Schema; value: unknown; onChange: (v: unknown) => void; path: string; className?: string }) {
  const env = React.useContext(Context)!
  const s = resolveSchema(schema, value, env.root)
  const obj = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>
  const required = new Set(s.required ?? [])
  const names = Object.keys(s.properties ?? {})
  const order = s['x-order'] ?? []
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length + names.indexOf(k))
  const columns = s['x-columns'] ?? 1
  // Several fields may change in one event; each builds on the last.
  const latest = React.useRef(obj)
  React.useLayoutEffect(() => {
    latest.current = obj
  })
  return (
    <div className={cn(columns > 1 ? 'grid grid-cols-1 gap-(--space-form) md:grid-cols-(--schema-columns)' : 'flex flex-col gap-(--space-form)', className)} style={columns > 1 ? ({ '--schema-columns': `repeat(${columns}, minmax(0, 1fr))` } as React.CSSProperties) : undefined}>
      {names
        .sort((a, b) => rank(a) - rank(b))
        .map((key) => {
          const at = joinPath(path, key)
          // A missing property is undefined, also one called constructor.
          const item = own(obj, key)
          const p = { ...resolveSchema(s.properties![key]!, item, env.root), ...byPath(env.hints, at) }
          if (p['x-hidden'] || (p.const !== undefined && p.type === undefined)) return null
          const span = Math.min(p['x-span'] ?? 1, columns)
          return (
            <div key={key} className={cn('min-w-0', span > 1 && 'md:col-(--schema-span)')} style={span > 1 ? ({ '--schema-span': `span ${span}` } as React.CSSProperties) : undefined}>
              <Property
                name={key}
                schema={p}
                required={required.has(key)}
                value={item}
                path={at}
                onChange={(v) => {
                  const next = { ...latest.current }
                  if (v === undefined) delete next[key]
                  else next[key] = v
                  latest.current = next
                  onChange(next)
                }}
              />
            </div>
          )
        })}
    </div>
  )
}

const star = (
  <span aria-hidden="true" className="text-danger-fg">
    {' *'}
  </span>
)

function Property({ name, schema: s, required, value, onChange, path }: { name: string; schema: Schema; required: boolean; value: unknown; onChange: (v: unknown) => void; path: string }) {
  const env = React.useContext(Context)!
  const label = schemaLabel(name, s)
  const error = own(env.errors, path)
  const disabled = env.disabled || !!s.readOnly
  const render = byPath(env.fields, path)
  // A name that is there but holds nothing, as `{ date: undefined }`, is passed over.
  const wanted = [s['x-widget'], s.format, kindOf(s)].find((n) => n && own(env.widgets, n))
  const Widget = wanted ? env.widgets[wanted]! : undefined
  const kind = kindOf(s)
  const shared = { name, schema: s, required, value, onChange, path, label, disabled }
  const hint = s.description

  let body: React.ReactNode
  if (kind === 'object' && !Widget)
    body = (
      <fieldset disabled={disabled || undefined} className="flex min-w-0 flex-col gap-3 rounded-md border border-subtle p-3">
        <legend className="px-1 text-[13px] font-medium text-primary">
          {label}
          {required && star}
        </legend>
        {hint && <p className="-mt-1 text-meta font-normal text-muted">{hint}</p>}
        {/* The fieldset disables the controls; the fields have to know it too. */}
        <Context.Provider value={{ ...env, disabled }}>
          <ObjectFields schema={s} value={value} onChange={onChange} path={path} />
        </Context.Provider>
        {error && <p className="text-meta font-normal text-danger-fg">{error}</p>}
      </fieldset>
    )
  else if (kind === 'objects' && !Widget) body = <ObjectList {...shared} hint={hint} error={error} />
  else if (Widget)
    body = (
      <Field label={label} hint={hint ?? (wanted === 'list' ? 'One per line' : undefined)} error={error} required={required}>
        {(field) => <Widget {...shared} field={field} />}
      </Field>
    )
  if (render) return <>{render({ ...shared, error, children: body })}</>
  return <>{body}</>
}

function ObjectList({ label, required, schema: s, value, onChange, path, disabled, hint, error }: Omit<SchemaWidgetProps, 'field'> & { hint?: string; error?: string }) {
  const { root } = React.useContext(Context)!
  const rows = Array.isArray(value) ? (value as unknown[]) : []
  const item = resolveSchema(s.items!, undefined, root)
  const noun = item.title ?? 'entry'
  const errorId = React.useId()
  const full = s.maxItems !== undefined && rows.length >= s.maxItems
  const swap = (i: number, j: number) => {
    const next = [...rows]
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }
  // Rows have no identity of their own; a key per row keeps what widgets hold with its row.
  const keys = React.useRef<number[]>([])
  const counter = React.useRef(0)
  while (keys.current.length < rows.length) keys.current.push(counter.current++)
  keys.current.length = rows.length
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-(--space-field) text-meta text-secondary">
        {label}
        {required && star}
      </legend>
      {hint && <p className="-mt-2 text-meta font-normal text-muted">{hint}</p>}
      {rows.map((row, i) => (
        <div key={keys.current[i]} role="group" aria-label={`${noun} ${i + 1}`} className="rounded-md border border-subtle p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-micro text-muted">
              {noun} {i + 1}
            </span>
            {!disabled && (
              <span className="flex">
                <IconButton size="icon-sm" tooltip={false} label={`Move ${noun} ${i + 1} up`} icon={<ArrowUp />} disabled={i === 0} onClick={() => (([keys.current[i], keys.current[i - 1]] = [keys.current[i - 1]!, keys.current[i]!]), swap(i, i - 1))} />
                <IconButton size="icon-sm" tooltip={false} label={`Move ${noun} ${i + 1} down`} icon={<ArrowDown />} disabled={i === rows.length - 1} onClick={() => (([keys.current[i], keys.current[i + 1]] = [keys.current[i + 1]!, keys.current[i]!]), swap(i, i + 1))} />
                <IconButton size="icon-sm" tooltip={false} label={`Remove ${noun} ${i + 1}`} icon={<X />} onClick={() => (keys.current.splice(i, 1), onChange(rows.filter((_, j) => j !== i)))} />
              </span>
            )}
          </div>
          <ObjectFields schema={s.items!} value={row} path={joinPath(path, i)} onChange={(v) => onChange(rows.map((r, j) => (j === i ? v : r)))} />
        </div>
      ))}
      {error && (
        // Without a button to take the focus, the message has to announce itself.
        <p id={errorId} role={disabled || full ? 'alert' : undefined} className="text-meta font-normal text-danger-fg">
          {error}
        </p>
      )}
      {!disabled && (
        <Button size="sm" data-tsxui-wrong={error ? '' : undefined} aria-describedby={error ? errorId : undefined} className="self-start" disabled={full} onClick={() => onChange([...rows, initialValue(s.items!, root) ?? {}])}>
          <Plus aria-hidden="true" /> Add {noun}
        </Button>
      )}
    </fieldset>
  )
}
