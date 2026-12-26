import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '../core/cn.js'
import { CopyButton } from '../components/code-block.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

export type JSONViewerPart = 'root' | 'toolbar' | 'tree' | 'row' | 'key' | 'value'
export type JSONPath = readonly (string | number)[]

export interface JSONViewerProps extends Customizable<JSONViewerPart> {
  /** Any value, or JSON text with `parse`. */
  value: unknown
  parse?: boolean
  /** Accessible name. */
  label?: string
  /** How many levels are open at first (default 2). */
  defaultDepth?: number
  /** Children shown of one object or list before a "Show more" (default 100). */
  pageSize?: number
  maxHeight?: string
  copyable?: boolean
  /** Draws a value in its own way, such as an id as a link; undefined leaves it. */
  renderValue?: (value: unknown, path: JSONPath) => React.ReactNode
  className?: string
}

interface Row {
  id: string
  path: JSONPath
  level: number
  name?: string | number
  value: unknown
  /** Number of children; undefined for a plain value. */
  size?: number
  more?: number
  parent?: string
}

const isBranch = (v: unknown): v is object => typeof v === 'object' && v !== null && !(v instanceof Date)
const idOf = (path: JSONPath) => JSON.stringify(path)
/** pathText writes a path as in JavaScript: items[0].name */
export const pathText = (path: JSONPath): string => path.map((p, i) => (typeof p === 'number' ? `[${p}]` : /^[\w$]+$/.test(p) ? `${i ? '.' : ''}${p}` : `[${JSON.stringify(p)}]`)).join('')

function read(value: unknown, parse: boolean | undefined): { value: unknown; text: string } {
  if (parse && typeof value === 'string') {
    try {
      return { value: JSON.parse(value) as unknown, text: value }
    } catch {
      return { value, text: value }
    }
  }
  let text: string
  try {
    text = JSON.stringify(value, null, 2) ?? String(value)
  } catch {
    text = String(value) // a cycle, or a bigint
  }
  return { value, text }
}

function Leaf({ value }: { value: unknown }) {
  if (typeof value === 'string') return <span className="break-words whitespace-pre-wrap text-syntax-string">{JSON.stringify(value)}</span>
  if (typeof value === 'number' || typeof value === 'bigint') return <span className="text-syntax-number">{String(value)}</span>
  return <span className="text-syntax-keyword">{String(value instanceof Date ? value.toISOString() : value)}</span>
}

/** JSONViewer shows data as a tree: arrows move through it, left and right close and open. */
export function JSONViewer(given: JSONViewerProps) {
  const [custom, p] = splitParts(useComponentProps('JSONViewer', given))
  const part = useParts<JSONViewerPart, object>('JSONViewer', custom)
  const { defaultDepth = 2, pageSize = 100, label = 'JSON', copyable = true } = p
  const { value, text } = React.useMemo(() => read(p.value, p.parse), [p.value, p.parse])
  // Only what differs from the default is kept, so that new data opens like the first.
  const [toggled, setToggled] = React.useState<Readonly<Record<string, boolean>>>({})
  const [limits, setLimits] = React.useState<Readonly<Record<string, number>>>({})
  const [active, setActive] = React.useState('[]')
  const tree = React.useRef<HTMLDivElement>(null)

  const isOpen = (r: Row) => toggled[r.id] ?? r.level <= defaultDepth
  const rows: Row[] = []
  const walk = (v: unknown, path: JSONPath, level: number, parent: string | undefined, seen: readonly object[]) => {
    const id = idOf(path)
    // Something that contains itself is not opened again.
    const branch = isBranch(v) && !seen.includes(v)
    const entries = branch ? (Array.isArray(v) ? v.map((x, i): [number, unknown] => [i, x]) : Object.entries(v)) : undefined
    const row: Row = { id, path, level, name: path.at(-1), value: isBranch(v) && !branch ? '[Circular]' : v, size: entries?.length, parent }
    rows.push(row)
    if (!entries?.length || !isOpen(row)) return
    const limit = limits[id] ?? pageSize
    for (const [k, x] of entries.slice(0, limit)) walk(x, [...path, k], level + 1, id, [...seen, v as object])
    if (entries.length > limit) rows.push({ id: `${id}+`, path, level: level + 1, value: undefined, more: entries.length - limit, parent: id })
  }
  walk(value, [], 1, undefined, [])

  const current = rows.some((r) => r.id === active) ? active : '[]'
  const focus = (id: string | undefined) => {
    if (id === undefined) return
    setActive(id)
    ;[...(tree.current?.querySelectorAll<HTMLElement>('[role=treeitem]') ?? [])].find((e) => e.dataset.id === id)?.focus()
  }
  const act = (r: Row) => {
    if (r.more) setLimits((l) => ({ ...l, [r.parent!]: (l[r.parent!] ?? pageSize) + pageSize }))
    else if (r.size) setToggled((t) => ({ ...t, [r.id]: !isOpen(r) }))
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget && (e.target as HTMLElement).getAttribute('role') !== 'treeitem') return
    const i = rows.findIndex((r) => r.id === current)
    const r = rows[i]!
    const open = !!r.size && isOpen(r)
    if (e.key === 'ArrowDown') focus(rows[i + 1]?.id)
    else if (e.key === 'ArrowUp') focus(rows[i - 1]?.id)
    else if (e.key === 'Home') focus(rows[0]!.id)
    else if (e.key === 'End') focus(rows.at(-1)!.id)
    else if (e.key === 'ArrowRight') {
      if (open) focus(rows[i + 1]?.id)
      else act(r)
    } else if (e.key === 'ArrowLeft') {
      if (open) act(r)
      else focus(r.parent)
    } else if (e.key === 'Enter' || e.key === ' ') act(r)
    else return
    e.preventDefault()
  }

  return part(
    'root',
    'div',
    { className: 'relative min-w-0 rounded-md border border-default bg-code' },
    copyable ? part('toolbar', 'div', { className: 'absolute top-1 right-1 z-[1]' }, <CopyButton iconOnly text={text} label="Copy JSON" />) : null,
    part(
      'tree',
      'div',
      { ref: tree, role: 'tree', 'aria-label': label, onKeyDown, className: 'overflow-auto py-2 pr-9 pl-1 font-mono text-[12.5px] leading-5', style: { maxHeight: p.maxHeight } },
      ...rows.map((r) => {
        const open = r.size ? isOpen(r) : undefined
        const list = Array.isArray(r.value)
        const own = r.more ? undefined : p.renderValue?.(r.value, r.path)
        return part(
          'row',
          'div',
          {
            key: r.id,
            role: 'treeitem',
            'data-id': r.id,
            'aria-level': r.level,
            'aria-expanded': open,
            'aria-selected': r.id === current,
            tabIndex: r.id === current ? 0 : -1,
            title: r.path.length && !r.more ? pathText(r.path) : undefined,
            onFocus: () => setActive(r.id),
            onClick: () => !window.getSelection()?.toString() && act(r),
            className: cn('flex rounded-xs pr-1 outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-inset', (r.size || r.more) && 'cursor-pointer'),
            style: { paddingLeft: (r.level - 1) * 16 },
          },
          <span className="flex w-5 shrink-0 items-center justify-center text-muted select-none" aria-hidden="true">
            {r.size ? <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} /> : null}
          </span>,
          <span className="min-w-0">
            {r.name !== undefined && !r.more && (
              <>
                {part('key', 'span', { className: typeof r.name === 'number' ? 'text-muted' : 'text-syntax-property' }, String(r.name))}
                <span className="text-muted">: </span>
              </>
            )}
            {r.more ? (
              <span className="text-accent-fg">Show more ({r.more} left)</span>
            ) : own !== undefined ? (
              own
            ) : r.size !== undefined ? (
              <span className="text-muted">{r.size === 0 ? (list ? '[]' : '{}') : `${list ? '[' : '{'} ${r.size} ${list ? (r.size === 1 ? 'item' : 'items') : r.size === 1 ? 'key' : 'keys'} ${list ? ']' : '}'}`}</span>
            ) : (
              part('value', 'span', {}, <Leaf value={r.value} />)
            )}
          </span>,
        )
      }),
    ),
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    JSONViewer: ComponentTheme<JSONViewerProps, JSONViewerPart>
  }
}
