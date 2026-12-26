import * as React from 'react'
import { cn } from '../core/cn.js'
import { Button } from '../components/button.js'
import { Skeleton } from '../components/feedback.js'
import { Segmented } from '../components/tabs.js'
import { CodeEditor, type CodeEditorProps } from './code-editor.js'

export interface JSONEditorProps extends Omit<CodeEditorProps, 'value' | 'onChange' | 'language'> {
  /** The parsed value; undefined is an empty editor. */
  value: unknown
  /** Called with every readable text. While it is unreadable the last value stays, and `error` says why. */
  onValueChange: (value: unknown, error?: string) => void
  /** Shows a button that indents the text. */
  formatLabel?: string | false
}

const write = (v: unknown) => (v === undefined ? '' : JSON.stringify(v, null, 2))

/** JSONEditor edits a value as JSON. */
export function JSONEditor({ value, onValueChange, formatLabel = 'Format', className, ...props }: JSONEditorProps) {
  const [text, setText] = React.useState(() => write(value))
  const [error, setError] = React.useState<string>()
  // The value this editor reported last; another one came from outside.
  const [reported, setReported] = React.useState(value)
  if (value !== reported && JSON.stringify(value) !== JSON.stringify(reported)) {
    setReported(value)
    setText(write(value))
    setError(undefined)
  }
  const change = (t: string) => {
    setText(t)
    let v: unknown
    try {
      v = t.trim() ? JSON.parse(t) : undefined
    } catch (e) {
      const message = (e as Error).message
      setError(message)
      onValueChange(reported, message)
      return
    }
    setError(undefined)
    setReported(v)
    onValueChange(v)
  }
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <CodeEditor {...props} language="json" value={text} onChange={change} aria-invalid={error ? true : props['aria-invalid']} />
      <div className="flex min-h-7 items-center justify-between gap-3">
        <p role="status" className="text-meta font-normal text-danger-fg">
          {error && 'Not valid JSON yet; the last valid value is used.'}
        </p>
        {formatLabel && !props.readOnly && (
          <Button size="sm" variant="ghost" disabled={!!error || !text.trim()} onClick={() => setText(write(JSON.parse(text)))}>
            {formatLabel}
          </Button>
        )}
      </div>
    </div>
  )
}

const Markdown = React.lazy(() => import('../markdown/markdown.js').then((m) => ({ default: m.Markdown })))

export interface MarkdownEditorProps extends Omit<CodeEditorProps, 'language' | 'onChange'> {
  onChange: (text: string) => void
  writeLabel?: string
  previewLabel?: string
}

/** MarkdownEditor writes Markdown and previews it. The renderer is loaded with the first preview. */
export function MarkdownEditor({ value, writeLabel = 'Write', previewLabel = 'Preview', className, ...props }: MarkdownEditorProps) {
  const [mode, setMode] = React.useState<'write' | 'preview'>('write')
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Segmented
        size="sm"
        className="self-start"
        label={`${props.label}: view`}
        value={mode}
        onValueChange={setMode}
        options={[
          { value: 'write', label: writeLabel },
          { value: 'preview', label: previewLabel },
        ]}
      />
      {/* Hidden, not removed, so that undo and the cursor survive a look at the preview. */}
      <div hidden={mode !== 'write'}>
        <CodeEditor {...props} value={value} language="markdown" />
      </div>
      {mode === 'preview' && (
        <div className="min-h-24 rounded-md border border-subtle bg-surface p-3">
          {value.trim() ? (
            <React.Suspense fallback={<Skeleton className="h-16" />}>
              <Markdown source={value} />
            </React.Suspense>
          ) : (
            <p className="text-[13px] text-muted">Nothing to preview.</p>
          )}
        </div>
      )}
    </div>
  )
}
