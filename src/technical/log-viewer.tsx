import * as React from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDownToLine, WrapText } from 'lucide-react'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { Button, IconButton } from '../components/button.js'
import { CopyButton } from '../components/code-block.js'
import { ErrorState, Skeleton } from '../components/feedback.js'
import { NativeSelect, SearchInput } from '../components/input.js'
import { useControlled } from '../hooks/index.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { Timestamp } from '../components/time.js'
import { useTimeFormat } from '../components/time-zone.js'

export type LogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
const LEVELS: readonly LogLevel[] = ['trace', 'debug', 'info', 'warn', 'error', 'fatal']
/** logLevel reads the names in use, such as WARNING, ERR or panic. */
export function logLevel(v: string | undefined): LogLevel | undefined {
  const s = v?.toLowerCase() ?? ''
  if (/^(fatal|panic|crit|critical|emerg|alert)/.test(s)) return 'fatal'
  if (/^(err|error)/.test(s)) return 'error'
  if (/^warn/.test(s)) return 'warn'
  return LEVELS.find((l) => s.startsWith(l)) ?? (s === 'dbg' ? 'debug' : s === 'inf' || s === 'notice' ? 'info' : undefined)
}

export interface LogLine {
  /** Default: the line's place. Give one when old lines are dropped. */
  id?: string | number
  time?: string | number | Date
  level?: string
  text: string
  /** Where the line comes from, such as stderr or a service. */
  source?: string
}

export type LogViewerPart = 'root' | 'toolbar' | 'lines' | 'line' | 'time' | 'level' | 'source' | 'text'

export interface LogViewerProps extends Customizable<LogViewerPart> {
  label: string
  lines: readonly (LogLine | string)[] | undefined
  /** CSS height of the lines (default 24rem). */
  height?: string
  /** Stays at the end while lines arrive. Scrolling up stops it, scrolling to the end starts it. */
  follow?: boolean
  defaultFollow?: boolean
  onFollowChange?: (follow: boolean) => void
  search?: string
  defaultSearch?: string
  onSearchChange?: (search: string) => void
  /** Offers a choice of the least level (default: when lines have one). */
  levels?: boolean
  defaultWrap?: boolean
  /** Shows the time of the lines (default: when they have one). */
  times?: boolean
  formatTime?: (t: string | number | Date) => string
  renderText?: (line: LogLine) => React.ReactNode
  empty?: React.ReactNode
  error?: unknown
  onRetry?: () => void
  /** More buttons in the toolbar. false leaves the toolbar out. */
  toolbar?: React.ReactNode
  className?: string
}

// eslint-disable-next-line no-control-regex -- escape sequences start with one
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]/g
/** stripAnsi removes the colours and cursor movements of terminals. */
export const stripAnsi = (s: string): string => (s.includes('\u001b') ? s.replace(ANSI, '') : s)

const levelClass: Record<LogLevel, string> = { trace: 'text-muted', debug: 'text-muted', info: 'text-info-fg', warn: 'text-warning-fg', error: 'text-danger-fg', fatal: 'font-semibold text-danger-fg' }

function Marked({ text, search }: { text: string; search: string }) {
  if (!search) return text
  const parts: React.ReactNode[] = []
  const [low, wanted] = [text.toLowerCase(), search.toLowerCase()]
  let at = 0
  for (let i = low.indexOf(wanted); i >= 0; i = low.indexOf(wanted, at)) {
    parts.push(
      text.slice(at, i),
      <mark key={i} className="rounded-[2px] bg-warning/35 text-primary">
        {text.slice(i, i + wanted.length)}
      </mark>,
    )
    at = i + wanted.length
  }
  return [...parts, text.slice(at)]
}

/** LogViewer shows many lines of output; only those in view are rendered. */
export function LogViewer(given: LogViewerProps) {
  const [custom, p] = splitParts(useComponentProps('LogViewer', given))
  const part = useParts<LogViewerPart, object>('LogViewer', custom)
  const { label, height = '24rem', formatTime: own } = p
  const { formatExact } = useTimeFormat()
  const [follow, setFollow] = useControlled({ value: p.follow, defaultValue: p.defaultFollow ?? true, onChange: p.onFollowChange })
  const [search, setSearch] = useControlled({ value: p.search, defaultValue: p.defaultSearch ?? '', onChange: p.onSearchChange })
  const [wrap, setWrap] = React.useState(p.defaultWrap ?? true)
  const [least, setLeast] = React.useState<LogLevel | ''>('')
  const scroll = React.useRef<HTMLDivElement>(null)

  const all = React.useMemo(() => (p.lines ?? []).map((l, i) => { const o = typeof l === 'string' ? { text: l } : l; return { ...o, id: o.id ?? i, text: stripAnsi(o.text), severity: logLevel(o.level) } }), [p.lines])
  const wanted = search.trim().toLowerCase()
  const lines = React.useMemo(() => all.filter((l) => (!wanted || l.text.toLowerCase().includes(wanted) || l.source?.toLowerCase().includes(wanted)) && (!least || LEVELS.indexOf(l.severity ?? 'info') >= LEVELS.indexOf(least))), [all, wanted, least])
  const hasLevels = p.levels ?? all.some((l) => l.severity)
  const hasTimes = p.times ?? all.some((l) => l.time !== undefined)

  const virtual = useVirtualizer({ count: lines.length, getScrollElement: () => scroll.current, estimateSize: () => 20, getItemKey: (i) => lines[i]!.id, overscan: 20 })
  React.useLayoutEffect(() => virtual.measure(), [wrap, virtual])
  const last = lines.at(-1)?.id
  React.useLayoutEffect(() => {
    if (follow && lines.length) virtual.scrollToIndex(lines.length - 1, { align: 'end' })
  }, [follow, last, lines.length, wrap, virtual])

  // Only a person's scrolling changes follow; growing lines scroll too.
  const byHand = React.useRef(false)
  const onScroll = () => {
    const el = scroll.current
    if (!el || !byHand.current) return
    const end = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    if (end !== follow) setFollow(end)
  }
  const hand = () => {
    byHand.current = true
  }
  // Copied text is read elsewhere, without the tooltips: each time names a zone that is not the browser's.
  const formatTime = own ?? formatExact
  const text = () => lines.map((l) => [l.time !== undefined ? formatTime(l.time) : '', l.level?.toUpperCase() ?? '', l.source ?? '', l.text].filter(Boolean).join(' ')).join('\n')

  let body: React.ReactNode
  if (p.error && !lines.length) body = <ErrorState title="The log could not be loaded" error={p.error} onRetry={p.onRetry} className="py-8" />
  else if (p.lines === undefined)
    body = (
      <div aria-busy="true" className="flex flex-col gap-2 p-3">
        {[70, 45, 85, 60].map((w) => (
          <Skeleton key={w} className="h-3" style={{ width: `${w}%` }} />
        ))}
      </div>
    )
  else if (!lines.length)
    body = (
      <div className="flex flex-col items-center gap-2 p-8 text-center text-[13px] text-muted">
        {all.length ? 'No line matches.' : (p.empty ?? 'No output yet.')}
        {all.length > 0 && (
          <Button size="sm" onClick={() => { setSearch(''); setLeast('') }}>
            Show all lines
          </Button>
        )}
      </div>
    )

  return part(
    'root',
    'div',
    { className: 'flex min-w-0 flex-col overflow-hidden rounded-md border border-default bg-code' },
    p.toolbar === false
      ? null
      : part(
          'toolbar',
          'div',
          { className: 'flex flex-wrap items-center gap-1.5 border-b border-subtle bg-surface p-1.5' },
          <SearchInput inputSize="sm" value={search} onValueChange={setSearch} placeholder="Search lines…" aria-label={`Search ${label}`} className="w-52 max-sm:flex-1" />,
          hasLevels ? (
            <NativeSelect inputSize="sm" aria-label="Least level" className="w-32" value={least} onChange={(e) => setLeast(e.target.value as LogLevel | '')}>
              <option value="">All levels</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                  {l === 'fatal' ? '' : ' and up'}
                </option>
              ))}
            </NativeSelect>
          ) : null,
          <span role="status" className="ml-auto px-1 text-meta font-normal text-muted tabular">
            {lines.length === all.length ? `${formatCount(all.length)} ${all.length === 1 ? 'line' : 'lines'}` : `${formatCount(lines.length)} of ${formatCount(all.length)}`}
          </span>,
          p.toolbar,
          <IconButton size="icon-sm" label="Wrap long lines" aria-pressed={wrap} icon={<WrapText />} onClick={() => setWrap(!wrap)} className="aria-pressed:text-accent-fg" />,
          <IconButton size="icon-sm" label="Follow the end" aria-pressed={follow} icon={<ArrowDownToLine />} onClick={() => setFollow(!follow)} className="aria-pressed:text-accent-fg" />,
          <CopyLines text={text} />,
        ),
    body ??
      part(
        'lines',
        'div',
        {
          ref: scroll,
          role: 'log',
          'aria-label': label,
          // Reading every line aloud would be noise.
          'aria-live': 'off',
          tabIndex: 0,
          onScroll,
          onWheel: hand,
          onTouchMove: hand,
          onPointerDown: hand,
          onKeyDown: hand,
          style: { height },
          className: 'overflow-auto py-1 font-mono text-[12.5px] leading-5 outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25 focus-visible:ring-inset',
        },
        <div className={cn('relative motion-reduce:transition-none', wrap ? 'w-full' : 'w-max min-w-full')} style={{ height: virtual.getTotalSize() }}>
          {virtual.getVirtualItems().map((v) => {
            const l = lines[v.index]!
            return part(
              'line',
              'div',
              {
                key: v.key,
                ref: virtual.measureElement,
                'data-index': v.index,
                'data-level': l.severity,
                className: cn('flex gap-3 px-3 hover:bg-surface-hover data-[level=error]:bg-danger-soft data-[level=fatal]:bg-danger-soft motion-reduce:transition-none', wrap ? 'absolute inset-x-0' : 'absolute min-w-full'),
                style: { top: v.start },
              },
              hasTimes ? part('time', 'span', { className: 'shrink-0 text-muted tabular' }, l.time === undefined ? '' : own ? own(l.time) : <Timestamp value={l.time} />) : null,
              hasLevels ? part('level', 'span', { className: cn('w-10 shrink-0 uppercase', l.severity && levelClass[l.severity]) }, l.severity ?? '') : null,
              l.source ? part('source', 'span', { className: 'shrink-0 text-muted' }, l.source) : null,
              part('text', 'span', { className: cn('text-primary', wrap ? 'min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap' : 'whitespace-pre') }, p.renderText ? p.renderText(l) : <Marked text={l.text || ' '} search={search.trim()} />),
            )
          })}
        </div>,
      ),
  )
}

/** The text is only put together when it is wanted. */
function CopyLines({ text }: { text: () => string }) {
  const [ready, setReady] = React.useState('')
  const prepare = () => setReady(text())
  return (
    <span onPointerEnter={prepare} onFocus={prepare}>
      <CopyButton iconOnly label="Copy lines" text={ready} />
    </span>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    LogViewer: ComponentTheme<LogViewerProps, LogViewerPart>
  }
}
