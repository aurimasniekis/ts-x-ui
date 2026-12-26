import { ArrowDown, Ban, ChevronRight, CircleAlert, CircleCheck, CircleX, LoaderCircle, OctagonX, Wrench, type LucideIcon } from 'lucide-react'
import * as React from 'react'
import { Button } from '../components/button.js'
import { HighlightedCode } from '../components/code-block.js'
import { DiffView, type DiffHunk } from '../components/diff-view.js'
import { cn } from '../core/cn.js'
import { formatDuration, formatTime } from '../core/format.js'
import type { CodeLanguage } from '../core/highlight.js'
import { Markdown } from '../markdown/markdown.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

export type FeedActionStatus = 'running' | 'ok' | 'error' | 'denied' | 'interrupted'

/** A part of what an action took or gave. */
export type FeedSection = { label: string; text: string; language?: CodeLanguage } | { label: string; hunks: DiffHunk[] } | { label: string; content: React.ReactNode }

interface Entry {
  id: string | number
  time?: string | number | Date
}

/** One entry of a feed. Keep unchanged entries the same objects, so that only new ones are drawn. */
export type FeedEntry =
  /** Something said, in Markdown. */
  | (Entry & { kind: 'message'; text: string; author?: React.ReactNode })
  /** Longer text behind its title, such as reasoning or a prompt. */
  | (Entry & { kind: 'detail'; title: React.ReactNode; text: string; icon?: LucideIcon; open?: boolean })
  /** Something done, such as a tool call or a step of a job, with what went in and came out. */
  | (Entry & { kind: 'action'; name: string; title?: React.ReactNode; icon?: LucideIcon; status?: FeedActionStatus; durationMs?: number; sections?: readonly FeedSection[]; open?: boolean })
  /** One line, such as a log line or a change of state. */
  | (Entry & { kind: 'line'; text: React.ReactNode; icon?: LucideIcon; tone?: 'warning' | 'danger' })
  /** An outcome that must not be missed. */
  | (Entry & { kind: 'notice'; tone: 'success' | 'warning' | 'danger'; title: React.ReactNode; text?: React.ReactNode })
  | (Entry & { kind: 'custom'; content: React.ReactNode })

export type ActivityFeedPart = 'root' | 'list' | 'entry' | 'latest'

export interface ActivityFeedProps extends Customizable<ActivityFeedPart> {
  entries: readonly FeedEntry[]
  /** Accessible name (default "Activity"). */
  label?: string
  /** More may come: the end stays in view until the reader scrolls away. */
  live?: boolean
  empty?: React.ReactNode
  /** Scroll inside the feed; without it the page scrolls. */
  maxHeight?: string
  className?: string
}

/** ActivityFeed shows what happened, in order and as it happens: messages, actions with their input and output, log lines and outcomes. */
export function ActivityFeed(given: ActivityFeedProps) {
  const [custom, { entries, label = 'Activity', live = false, empty, maxHeight }] = splitParts(useComponentProps('ActivityFeed', given))
  const part = useParts<ActivityFeedPart, object>('ActivityFeed', custom)
  const box = React.useRef<HTMLDivElement>(null)
  const end = React.useRef<HTMLDivElement>(null)
  const [atEnd, setAtEnd] = React.useState(true)
  const inside = maxHeight !== undefined

  React.useEffect(() => {
    if (!end.current || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setAtEnd(!!e?.isIntersecting), { root: inside ? box.current : null, rootMargin: '0px 0px 120px 0px' })
    io.observe(end.current)
    return () => io.disconnect()
  }, [inside])

  const toEnd = React.useCallback(
    (behavior?: ScrollBehavior) => {
      // scrollIntoView would also move the page around the box.
      if (inside) box.current?.scrollTo?.({ top: box.current.scrollHeight, behavior })
      else end.current?.scrollIntoView({ block: 'end', behavior })
    },
    [inside],
  )
  React.useEffect(() => {
    if (live && atEnd && entries.length > 0) toEnd()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when entries change
  }, [entries, live])

  return part(
    'root',
    'div',
    { ref: box, ...(inside && { tabIndex: 0, role: 'region', 'aria-label': label }), style: { maxHeight }, className: cn('relative', inside && 'overflow-y-auto overscroll-contain rounded-md -outline-offset-2') },
    entries.length === 0 ? (
      <div key="empty" className="flex items-center gap-2 py-8 text-[13px] text-muted">
        {empty ??
          (live ? (
            <>
              <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" /> Waiting for something to happen…
            </>
          ) : (
            'Nothing happened.'
          ))}
      </div>
    ) : (
      part('list', 'ol', { key: 'list', 'aria-label': label, className: 'flex flex-col gap-1.5' }, ...entries.map((e) => part('entry', 'li', { key: e.id, className: 'min-w-0' }, <FeedItem entry={e} live={live} />)))
    ),
    <div key="end" ref={end} className="h-px" />,
    live && !atEnd ? (
      <div key="latest" className="pointer-events-none sticky bottom-[calc(var(--tabbar-height,0px)+env(safe-area-inset-bottom)+12px)] flex justify-center">
        {part('latest', Button, { size: 'sm', className: 'pointer-events-auto shadow-md', onClick: () => toEnd('smooth') }, <ArrowDown key="i" aria-hidden="true" />, 'Latest')}
      </div>
    ) : null,
  )
}

const notices = {
  success: ['border-success/25 bg-success-soft', 'text-success-fg', CircleCheck],
  warning: ['border-warning/25 bg-warning-soft', 'text-warning-fg', CircleAlert],
  danger: ['border-danger/25 bg-danger-soft', 'text-danger-fg', OctagonX],
} as const

/** FeedItem is one entry, for a list of your own. */
export const FeedItem = React.memo(function FeedItem({ entry: e, live = false }: { entry: FeedEntry; live?: boolean }) {
  switch (e.kind) {
    case 'message':
      return (
        <div className="px-1 py-1">
          {(e.author || e.time) && (
            <p className="mb-1 flex items-baseline gap-2 text-[13px] font-medium text-primary">
              {e.author} <Time value={e.time} />
            </p>
          )}
          <Markdown source={e.text} />
        </div>
      )
    case 'detail':
      return (
        <Disclosure icon={e.icon} title={<span className="text-secondary">{e.title}</span>} meta={<Time value={e.time} />} open={e.open}>
          <Markdown source={e.text} />
        </Disclosure>
      )
    case 'action':
      return (
        <Disclosure
          icon={e.icon ?? Wrench}
          open={e.open}
          title={
            <>
              <span className="font-medium">{e.name}</span> <span className="text-secondary">{e.title}</span>
            </>
          }
          meta={e.durationMs === undefined ? undefined : formatDuration(e.durationMs)}
          status={<Status value={e.status === 'running' && !live ? undefined : e.status} />}
        >
          {e.sections?.map((s) => <Section key={s.label} section={s} />)}
        </Disclosure>
      )
    case 'line': {
      const Icon = e.icon ?? (e.tone === 'danger' ? CircleX : e.tone === 'warning' ? CircleAlert : ChevronRight)
      return (
        <p className={cn('flex items-start gap-2 px-1 text-[13px] text-secondary', e.tone === 'danger' && 'text-danger-fg', e.tone === 'warning' && 'text-warning-fg')}>
          <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
          <span className="min-w-0 flex-1 break-words">{e.text}</span>
          <Time value={e.time} />
        </p>
      )
    }
    case 'notice': {
      const [box, tone, Icon] = notices[e.tone]
      return (
        <div className={cn('rounded-md border px-3 py-2 text-[13px]', box)}>
          <p className="flex items-center gap-2 font-medium text-primary">
            <Icon aria-hidden="true" className={cn('size-4 shrink-0', tone)} />
            <span className="min-w-0 flex-1">{e.title}</span>
          </p>
          {e.text && <div className="mt-1 pl-6 text-secondary">{e.text}</div>}
        </div>
      )
    }
    case 'custom':
      return e.content
  }
})

const Time = ({ value }: { value: Entry['time'] }) =>
  value === undefined ? null : (
    <time dateTime={new Date(value).toISOString()} className="tabular shrink-0 text-meta font-normal text-muted">
      {formatTime(value)}
    </time>
  )

const statuses = {
  running: [LoaderCircle, 'Running', 'text-accent-fg motion-safe:animate-spin'],
  ok: [CircleCheck, 'Done', 'text-success-fg'],
  error: [CircleX, 'Failed', 'text-danger-fg'],
  denied: [Ban, 'Not allowed', 'text-warning-fg'],
  interrupted: [OctagonX, 'Interrupted', 'text-muted'],
} as const

function Status({ value }: { value?: FeedActionStatus }) {
  if (!value) return null
  const [Icon, label, className] = statuses[value]
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex shrink-0">
      <Icon aria-hidden="true" className={cn('size-4', className)} />
    </span>
  )
}

function Disclosure({ icon: Icon, title, meta, status, open, children }: { icon?: LucideIcon; title: React.ReactNode; meta?: React.ReactNode; status?: React.ReactNode; open?: boolean; children?: React.ReactNode }) {
  const [shown, setShown] = React.useState(!!open)
  return (
    <details open={open} onToggle={(e) => e.currentTarget.open && setShown(true)} className="group rounded-md border border-subtle bg-surface">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] text-primary select-none hover:bg-surface-hover pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-3.5 shrink-0 text-muted transition-transform group-open:rotate-90" />
        {Icon && <Icon aria-hidden="true" className="size-4 shrink-0 text-secondary" strokeWidth={1.75} />}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {meta && <span className="tabular shrink-0 text-meta text-muted">{meta}</span>}
        {status}
      </summary>
      {/* Long feeds have a lot of output that nobody opens. */}
      {shown && <div className="flex flex-col gap-2 border-t border-subtle px-3 py-2">{children}</div>}
    </details>
  )
}

function Section({ section: s }: { section: FeedSection }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-meta font-medium text-muted">{s.label}</p>
      {'hunks' in s ? (
        <DiffView hunks={s.hunks} label={s.label} />
      ) : 'content' in s ? (
        s.content
      ) : (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region has to be reachable by keyboard
        <pre tabIndex={0} role="region" aria-label={s.label} className="max-h-80 overflow-auto rounded-sm bg-code px-2.5 py-2 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25">
          {s.text ? <HighlightedCode code={s.text} language={s.language} /> : '(nothing)'}
        </pre>
      )}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    ActivityFeed: ComponentTheme<ActivityFeedProps, ActivityFeedPart>
  }
}
