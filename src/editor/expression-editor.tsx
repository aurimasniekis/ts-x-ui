import { closeBrackets, closeBracketsKeymap, completionStatus } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { bracketMatching } from '@codemirror/language'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, placeholder as cmPlaceholder } from '@codemirror/view'
import * as React from 'react'
import { cn } from '../core/cn.js'
import { cspNonce } from '../core/csp.js'
import { theme } from './code-editor.js'
import { coloured } from './coloured.js'
import { completion, type Completions } from './completion.js'

export interface ExpressionEditorProps {
  value: string
  onChange?: (text: string) => void
  onBlur?: () => void
  /** Enter, when no completion is open. */
  onSubmit?: () => void
  /** Accessible name; use `id` and `aria-*` from Field as well when there is a visible label. */
  label: string
  id?: string
  'aria-invalid'?: boolean
  'aria-describedby'?: string
  /** Offered while typing and with Ctrl+Space. Keep it stable. */
  completions?: Completions
  /** Offset of the mistake in the text, underlined to the end of its word. */
  errorAt?: number
  placeholder?: string
  readOnly?: boolean
  className?: string
}

/** ExpressionEditor is one line of code that looks like an Input: a filter, a condition, a query. */
export function ExpressionEditor({ value, onChange, onBlur, onSubmit, label, id, completions, errorAt, placeholder = '', readOnly = false, className, ...aria }: ExpressionEditorProps) {
  const host = React.useRef<HTMLDivElement>(null)
  const view = React.useRef<EditorView>(null)
  const callbacks = React.useRef({ onChange, onBlur, onSubmit })
  React.useEffect(() => {
    callbacks.current = { onChange, onBlur, onSubmit }
  })
  const [invalid, describedBy] = [aria['aria-invalid'], aria['aria-describedby']]
  const settings = React.useMemo<Extension>(
    () => [
      EditorState.readOnly.of(readOnly),
      cmPlaceholder(placeholder),
      completions ? completion(completions) : [],
      EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0', spellcheck: 'false', ...(id && { id }), ...(invalid && { 'aria-invalid': 'true' }), ...(describedBy && { 'aria-describedby': describedBy }), ...(readOnly && { 'aria-readonly': 'true' }) }),
      errorAt === undefined
        ? []
        : EditorView.decorations.compute(['doc'], (s) => {
            const text = s.doc.toString()
            if (!text || errorAt > text.length) return Decoration.none
            const from = Math.min(errorAt, text.length - 1)
            const word = /^[\w$.-]+/.exec(text.slice(from))?.[0].length ?? 1
            return Decoration.set(Decoration.mark({ class: 'cm-expression-error' }).range(from, from + word))
          }),
    ],
    [readOnly, placeholder, completions, label, id, invalid, describedBy, errorAt],
  )
  const initial = React.useRef({ value, settings })
  const compartment = React.useRef(new Compartment())

  React.useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial.current.value.replace(/\n/g, ' '),
        extensions: [
          cspNonce ? EditorView.cspNonce.of(cspNonce) : [],
          history(),
          bracketMatching(),
          closeBrackets(),
          theme,
          // An input's own height and padding.
          EditorView.theme({ '.cm-content': { padding: '5px 0' }, '.cm-line': { padding: '0 10px' }, '&.cm-focused .cm-activeLine': { backgroundColor: 'transparent' }, '.cm-scroller': { scrollbarWidth: 'none' } }),
          coloured('ts'),
          compartment.current.of(initial.current.settings),
          // One line: what is pasted with breaks is joined.
          EditorState.transactionFilter.of((tr) => (tr.newDoc.lines > 1 ? [tr, { changes: { from: 0, to: tr.newDoc.length, insert: tr.newDoc.toString().replace(/\s*\n\s*/g, ' ') }, sequential: true }] : tr)),
          keymap.of([
            {
              key: 'Enter',
              run: (view) => {
                // The list takes Enter first, except in its first moment, when it was meant for neither.
                if (completionStatus(view.state) !== 'active') callbacks.current.onSubmit?.()
                return true
              },
            },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) callbacks.current.onChange?.(u.state.doc.toString())
            if (u.focusChanged && !u.view.hasFocus) callbacks.current.onBlur?.()
          }),
        ],
      }),
    })
    view.current = v
    return () => v.destroy()
  }, [])

  React.useEffect(() => {
    view.current?.dispatch({ effects: compartment.current.reconfigure(settings) })
  }, [settings])

  React.useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  return (
    <div
      ref={host}
      className={cn(
        'min-h-(--control-md) w-full min-w-0 rounded-md border border-field-line bg-field transition-[border-color,box-shadow] motion-reduce:**:transition-none',
        !readOnly && 'focus-within:border-field-line-focus focus-within:ring-[3px] focus-within:ring-field-line-focus/25 hover:border-field-line-hover',
        invalid && 'border-field-line-invalid/70',
        className,
      )}
    />
  )
}
