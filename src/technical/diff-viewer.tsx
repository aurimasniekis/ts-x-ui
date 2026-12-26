import * as React from 'react'
import { lineDiff } from '../core/line-diff.js'
import { CopyButton } from '../components/code-block.js'
import { DiffView, type DiffHunk } from '../components/diff-view.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

export type DiffViewerPart = 'root' | 'header' | 'title' | 'stats' | 'body'

export interface DiffViewerProps extends Customizable<DiffViewerPart> {
  /** Two texts, or two values that are compared as JSON with sorted keys. */
  before?: unknown
  after?: unknown
  /** A diff made elsewhere, such as by the server, instead of the two. */
  hunks?: DiffHunk[]
  title?: React.ReactNode
  /** Accessible name (default "Changes"). */
  label?: string
  /** Unchanged lines around a change (default 3). */
  context?: number
  maxHeight?: string
  className?: string
}

const sorted = (_: string, v: unknown) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)
const asText = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : JSON.stringify(v, sorted, 2))
// Comparing takes time and memory for every pair of lines.
const MOST_PAIRS = 16_000_000
const count = (s: string) => s.split('\n').length

/** DiffViewer compares two texts or values line by line. */
export function DiffViewer(given: DiffViewerProps) {
  const [custom, p] = splitParts(useComponentProps('DiffViewer', given))
  const part = useParts<DiffViewerPart, object>('DiffViewer', custom)
  const [before, after] = [asText(p.before), asText(p.after)]
  const hunks = React.useMemo(() => p.hunks ?? (count(before) * count(after) > MOST_PAIRS ? undefined : lineDiff(before, after, p.context)), [p.hunks, before, after, p.context])
  const n = (mark: string) => hunks?.reduce((sum, h) => sum + h.lines.filter((l) => l.startsWith(mark)).length, 0) ?? 0
  const [added, removed] = [n('+'), n('-')]
  return part(
    'root',
    'div',
    { className: 'min-w-0 overflow-hidden rounded-md border border-default bg-code' },
    part(
      'header',
      'div',
      { className: 'flex min-h-9 items-center gap-3 border-b border-subtle bg-surface px-3 py-1' },
      part('title', 'span', { className: 'min-w-0 flex-1 truncate text-meta text-secondary' }, p.title ?? 'Changes'),
      part(
        'stats',
        'span',
        { className: 'flex gap-2 font-mono text-micro' },
        <span className="text-diff-add-mark">
          <span aria-hidden="true">+{added}</span>
          <span className="sr-only">{added} added,</span>
        </span>,
        <span className="text-diff-del-mark">
          <span aria-hidden="true">−{removed}</span>
          <span className="sr-only">{removed} removed</span>
        </span>,
      ),
      p.after !== undefined ? <CopyButton iconOnly text={after} label="Copy the new text" /> : null,
    ),
    part('body', 'div', { className: 'overflow-y-auto', style: { maxHeight: p.maxHeight } }, hunks ? <DiffView hunks={hunks} label={p.label} /> : <p className="px-3 py-2 text-[13px] text-muted">These texts are too long to compare here.</p>),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    DiffViewer: ComponentTheme<DiffViewerProps, DiffViewerPart>
  }
}
