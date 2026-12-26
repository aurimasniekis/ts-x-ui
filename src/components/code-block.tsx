import { Check, Copy } from 'lucide-react'
import * as React from 'react'
import { Button, IconButton } from './button.js'
import { announce } from '../core/announce.js'
import { cn } from '../core/cn.js'
import { highlightCode, type CodeLanguage, type CodeTokenKind } from '../core/highlight.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

/** copyText writes to the clipboard and tells the user, politely, when that is not allowed. */
export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text)
    announce(done, 'success')
    return true
  } catch {
    announce('Copy was blocked by the browser. Select the text and copy it by hand.', 'error')
    return false
  }
}

/** CopyButton copies `text`; its label flips to "Copied" for a moment. */
export function CopyButton({ text, label = 'Copy', done = 'Copied', iconOnly, className }: { text: string; label?: string; done?: string; /** Only the icon; the label is its name and tooltip. */ iconOnly?: boolean; className?: string }) {
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1600)
    return () => clearTimeout(t)
  }, [copied])
  const icon = copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />
  if (iconOnly) return <IconButton label={label} icon={icon} size="icon-sm" className={className} onClick={async () => setCopied(await copyText(text, done))} />
  return (
    <Button
      size="sm"
      className={cn('pointer-coarse:h-10', className)}
      onClick={async () => setCopied(await copyText(text, done))}
    >
      {icon}
      {/* The visible words are the name, so it changes with them. */}
      <span>{copied ? done : label}</span>
    </Button>
  )
}

const tokenClass: Record<CodeTokenKind, string> = {
  keyword: 'text-syntax-keyword',
  string: 'text-syntax-string',
  number: 'text-syntax-number',
  property: 'text-syntax-property',
  comment: 'text-syntax-comment',
  link: 'text-syntax-link',
}

/** HighlightedCode colours code, without a frame: put it into a `pre` or `code`. The colours are the theme's `syntax…` colours. */
export function HighlightedCode({ code, language }: { code: string; language?: CodeLanguage }) {
  const tokens = React.useMemo(() => highlightCode(code, language), [code, language])
  return tokens.map((t, i) =>
    t.kind ? (
      <span key={i} className={tokenClass[t.kind]}>
        {t.text}
      </span>
    ) : (
      t.text
    ),
  )
}

export type CodeBlockPart = 'root' | 'header' | 'caption' | 'actions' | 'content' | 'code'

export interface CodeBlockProps extends Customizable<CodeBlockPart> {
  caption: React.ReactNode
  code: string
  /** Colours the code. Without it the code is plain. */
  language?: CodeLanguage
  copyLabel?: string
  /** Beside the copy button. */
  actions?: React.ReactNode
  className?: string
}

/** CodeBlock is a captioned, copyable code sample. Long lines scroll inside the block, never the page. */
export function CodeBlock(given: CodeBlockProps) {
  const [custom, { caption, code, language, copyLabel = 'Copy', actions }] = splitParts(useComponentProps('CodeBlock', given))
  const part = useParts<CodeBlockPart, object>('CodeBlock', custom)
  return part(
    'root',
    'figure',
    { className: 'min-w-0 overflow-hidden rounded-md border border-default bg-code' },
    part(
      'header',
      'figcaption',
      { key: 'header', className: 'flex items-center justify-between gap-3 border-b border-subtle bg-surface px-3 py-1.5' },
      part('caption', 'span', { className: 'min-w-0 text-meta text-muted' }, caption),
      part('actions', 'div', { className: 'flex shrink-0 items-center gap-2' }, actions, <CopyButton key="copy" text={code} label={copyLabel} done="Copied" />),
    ),
    // tabIndex: a scrollable region must be reachable by keyboard.
    part(
      'content',
      'pre',
      { key: 'content', tabIndex: 0, className: 'overflow-x-auto p-3 font-mono text-[12.5px] leading-5 text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25 focus-visible:ring-inset' },
      part('code', 'code', {}, <HighlightedCode code={code} language={language} />),
    ),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    CodeBlock: ComponentTheme<CodeBlockProps, CodeBlockPart>
  }
}
