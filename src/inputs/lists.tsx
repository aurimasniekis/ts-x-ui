import * as React from 'react'
import { Plus, X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { Button, IconButton } from '../components/button.js'
import { Input, inputClass } from '../components/input.js'

export interface ControlProps {
  id?: string
  disabled?: boolean
  required?: boolean
  'aria-label'?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
}

export interface TagsInputProps extends ControlProps {
  value: readonly string[]
  onValueChange: (v: string[]) => void
  placeholder?: string
  /** Returns the tag to add, or undefined to refuse it (default: trimmed). */
  normalize?: (text: string) => string | undefined
  /** Characters that end a tag besides Enter (default: comma). */
  separators?: string
  max?: number
  onBlur?: () => void
  className?: string
}

/** TagsInput keeps a list of short texts. Enter or a comma adds, Backspace removes the last, pasting splits. */
export function TagsInput({ value, onValueChange, placeholder = 'Add…', normalize = (t) => t.trim() || undefined, separators = ',', max = Infinity, onBlur, className, disabled, required, ...aria }: TagsInputProps) {
  const [text, setText] = React.useState('')
  const input = React.useRef<HTMLInputElement>(null)
  const split = new RegExp(`[\\n${separators.replace(/[\\\]^-]/g, '\\$&')}]`)
  const add = (raw: string) => {
    const next = [...value]
    for (const part of raw.split(split)) {
      const t = normalize(part)
      if (t && !next.includes(t) && next.length < max) next.push(t)
    }
    if (next.length !== value.length) onValueChange(next)
    setText('')
  }
  return (
    <div
      className={cn(inputClass, 'flex h-auto min-h-(--control-md) flex-wrap items-center gap-1 px-1 py-[3px] focus-within:border-field-line-focus focus-within:ring-[3px] focus-within:ring-field-line-focus/25 pointer-coarse:min-h-11', aria['aria-invalid'] && 'border-field-line-invalid/70', disabled && 'opacity-50', className)}
    >
      {value.map((t) => (
        <span key={t} className="inline-flex h-[22px] max-w-full items-center gap-1 rounded-sm border border-subtle bg-elevated pl-1.5 text-meta text-secondary">
          <span className="min-w-0 truncate">{t}</span>
          <button type="button" disabled={disabled} aria-label={`Remove ${t}`} className="relative inline-flex size-4 items-center justify-center rounded-xs text-muted hover:text-primary pointer-coarse:before:absolute pointer-coarse:before:-inset-3 pointer-coarse:before:content-['']" onClick={() => (onValueChange(value.filter((x) => x !== t)), input.current?.focus())}>
            <X className="size-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        {...aria}
        ref={input}
        aria-required={required}
        disabled={disabled}
        value={text}
        placeholder={value.length ? undefined : placeholder}
        autoComplete="off"
        onChange={(e) => (split.test(e.target.value) ? add(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter' && text.trim()) {
            e.preventDefault()
            add(text)
          } else if (e.key === 'Backspace' && !text && value.length) onValueChange(value.slice(0, -1))
        }}
        onBlur={() => {
          // What was typed is not lost when the field is left.
          if (text.trim()) add(text)
          onBlur?.()
        }}
        className="h-6 min-w-20 flex-1 bg-transparent px-1.5 text-[14px] text-primary outline-none"
      />
    </div>
  )
}

export interface KeyValue {
  key: string
  value: string
}
/** toRecord drops rows without a key; the last of two equal keys wins. */
export const toRecord = (rows: readonly KeyValue[]): Record<string, string> => Object.fromEntries(rows.filter((r) => r.key.trim()).map((r) => [r.key.trim(), r.value]))
export const fromRecord = (r: Record<string, string> | null | undefined): KeyValue[] => Object.entries(r ?? {}).map(([key, value]) => ({ key, value }))
/** duplicateKeys are the keys that appear more than once. */
export const duplicateKeys = (rows: readonly KeyValue[]): string[] => [...new Set(rows.map((r) => r.key.trim()).filter((k, i, all) => k && all.indexOf(k) !== i))]

export interface KeyValueEditorProps extends ControlProps {
  /** Rows, not an object, so that a key can be typed; see toRecord and fromRecord. */
  value: readonly KeyValue[]
  onValueChange: (v: KeyValue[]) => void
  keyPlaceholder?: string
  valuePlaceholder?: string
  addLabel?: string
  mono?: boolean
  /** Replaces the value field of a row. */
  renderValue?: (row: KeyValue, set: (value: string) => void, props: { 'aria-label': string; disabled?: boolean }) => React.ReactNode
  className?: string
}

/** KeyValueEditor edits labels, headers or environment variables. */
export function KeyValueEditor({ value, onValueChange, keyPlaceholder = 'Name', valuePlaceholder = 'Value', addLabel = 'Add', mono, renderValue, disabled, className, id, ...aria }: KeyValueEditorProps) {
  const dup = duplicateKeys(value)
  const root = React.useRef<HTMLDivElement>(null)
  const set = (i: number, patch: Partial<KeyValue>) => onValueChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const cls = mono ? 'font-mono text-[13px]' : undefined
  // ARIA 1.2 has no aria-invalid for a group. An error from outside is said at the keys
  // used twice, else at the first key; without rows at the button that adds one.
  const invalid = !!aria['aria-invalid']
  const describedBy = aria['aria-describedby']
  const wrong = (i: number) => (dup.length ? dup.includes(value[i]!.key.trim()) : invalid && i === 0)
  return (
    <div ref={root} role="group" aria-label={aria['aria-label'] ?? 'Entries'} aria-describedby={invalid ? undefined : describedBy} className={cn('flex flex-col gap-2', className)}>
      {value.map((r, i) => {
        const name = r.key || `row ${i + 1}`
        const valueProps = { 'aria-label': `${valuePlaceholder} of ${name}`, disabled }
        return (
          <div key={i} className="flex items-start gap-2">
            <Input id={i === 0 ? id : undefined} aria-label={`${keyPlaceholder} ${i + 1}`} aria-invalid={wrong(i) || undefined} aria-describedby={invalid && wrong(i) ? describedBy : undefined} placeholder={keyPlaceholder} value={r.key} disabled={disabled} spellCheck={false} className={cn('flex-1', cls)} onChange={(e) => set(i, { key: e.target.value })} />
            {renderValue ? <div className="min-w-0 flex-[2]">{renderValue(r, (v) => set(i, { value: v }), valueProps)}</div> : <Input {...valueProps} placeholder={valuePlaceholder} value={r.value} spellCheck={false} className={cn('flex-[2]', cls)} onChange={(e) => set(i, { value: e.target.value })} />}
            <IconButton label={`Remove ${name}`} icon={<X />} disabled={disabled} tooltip={false} onClick={() => onValueChange(value.filter((_, j) => j !== i))} />
          </div>
        )
      })}
      {dup.length > 0 && (
        <p role="alert" className="text-meta font-normal text-danger-fg">
          Used twice: {dup.join(', ')}
        </p>
      )}
      <Button
        id={value.length ? undefined : id}
        // A button may not have aria-invalid.
        data-tsxui-wrong={invalid && !value.length ? '' : undefined}
        aria-describedby={invalid && !value.length ? describedBy : undefined}
        size="sm"
        className="self-start"
        disabled={disabled}
        onClick={() => {
          onValueChange([...value, { key: '', value: '' }])
          requestAnimationFrame(() => root.current?.querySelectorAll<HTMLInputElement>(`input[aria-label^="${keyPlaceholder} "]`)[value.length]?.focus())
        }}
      >
        <Plus aria-hidden="true" /> {addLabel}
      </Button>
    </div>
  )
}
