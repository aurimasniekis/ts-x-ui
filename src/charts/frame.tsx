import * as React from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import { cn } from '../core/cn.js'
import { IconButton } from '../components/button.js'
import { ErrorState, Skeleton } from '../components/feedback.js'
import type { Customizable, PartRenderer } from '../theme/parts.js'
import { cssColor, type ChartColor } from './colors.js'

export type ChartPart = 'root' | 'header' | 'title' | 'legend' | 'plot' | 'tooltip' | 'table' | 'note'

/** What every chart with a frame takes. */
export interface ChartFrameProps extends Customizable<ChartPart> {
  /** Heading of the chart, and its accessible name. */
  title?: React.ReactNode
  /** Accessible name: what the chart shows, in words. Required without a title. */
  label?: string
  description?: React.ReactNode
  /** Beside the title, such as a menu for the period. */
  actions?: React.ReactNode
  /** Below the chart. */
  note?: React.ReactNode
  /** In px. */
  height?: number
  /** No data yet: a placeholder of the chart's height. */
  loading?: boolean
  /** Other data is on its way: the old stays, dimmed. */
  busy?: boolean
  error?: unknown
  onRetry?: () => void
  /** Shown when there is no data. */
  empty?: React.ReactNode
  /** Offers the numbers as a table (default true). Some light colours need it for their contrast. */
  tableView?: boolean
  className?: string
  style?: React.CSSProperties
}

export interface ChartTable {
  head: React.ReactNode[]
  rows: React.ReactNode[][]
}

/** ChartFrame is what surrounds a plot: title, legend, states and the table view. For charts of your own as well. */
export function ChartFrame({
  part,
  frame: f,
  legend,
  isEmpty,
  table,
  children,
}: {
  part: PartRenderer<ChartPart>
  frame: Omit<ChartFrameProps, keyof Customizable<ChartPart>>
  legend?: React.ReactNode
  isEmpty: boolean
  /** Only called while the table is shown. */
  table?: () => ChartTable
  children: React.ReactNode
}) {
  const id = React.useId()
  const [asTable, setAsTable] = React.useState(false)
  const height = f.height ?? 180
  const ready = !f.loading && !isEmpty
  const offered = !!table && f.tableView !== false && ready
  let body: React.ReactNode
  if (f.error && !ready) body = <ErrorState title="The chart could not be loaded" error={f.error} onRetry={f.onRetry} className="py-6" />
  else if (f.loading) body = <Skeleton className="rounded-md" style={{ height }} />
  else if (isEmpty) body = f.empty && typeof f.empty !== 'string' ? f.empty : <div className="flex items-center justify-center rounded-md border border-dashed border-default text-[13px] text-muted" style={{ height }}>{f.empty ?? 'No data for this period'}</div>
  else if (asTable && offered) body = <NumbersTable part={part} table={table()} maxHeight={Math.max(height, 160)} label={f.label} labelledBy={f.title ? id : undefined} />
  else body = children

  return part(
    'root',
    'figure',
    { 'aria-labelledby': f.title ? id : undefined, 'aria-label': f.title ? undefined : f.label, 'aria-busy': f.loading || f.busy || undefined, className: 'min-w-0' },
    f.title || f.actions || legend || offered
      ? part(
          'header',
          'div',
          { className: 'mb-2 flex flex-wrap items-center gap-x-4 gap-y-1' },
          f.title ? (
            <div className="min-w-0">
              {part('title', 'figcaption', { id, className: 'text-[13px] font-medium text-primary' }, f.title)}
              {f.description && <p className="text-meta font-normal text-muted">{f.description}</p>}
            </div>
          ) : null,
          <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
            {ready && !asTable && legend}
            {f.actions}
            {offered && <IconButton size="icon-sm" label={asTable ? 'Show as chart' : 'Show as table'} icon={asTable ? <ChartColumn /> : <Table2 />} onClick={() => setAsTable(!asTable)} />}
          </div>,
        )
      : null,
    <div className={cn('transition-opacity', f.busy && 'opacity-60')}>{body}</div>,
    f.note ? part('note', 'div', { className: 'mt-2 text-meta font-normal text-muted' }, f.note) : null,
  )
}

function NumbersTable({ part, table, maxHeight, label, labelledBy }: { part: PartRenderer<ChartPart>; table: ChartTable; maxHeight: number; label: string | undefined; labelledBy: string | undefined }) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region has to be reachable by keyboard
    <div role="region" aria-label="Numbers of the chart" tabIndex={0} className="overflow-auto rounded-md border border-subtle" style={{ maxHeight }}>
      {part(
        'table',
        'table',
        { 'aria-label': label, 'aria-labelledby': labelledBy, className: 'w-full border-separate border-spacing-0 text-[13px]' },
        <thead className="sticky top-0">
          <tr>
            {table.head.map((h, i) => (
              <th key={i} scope="col" className={cn('border-b border-subtle bg-table-header px-3 py-1.5 text-micro whitespace-nowrap text-table-header-text', i ? 'text-right' : 'text-left')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>,
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="border-b border-subtle px-3 py-1 text-left font-normal whitespace-nowrap text-secondary">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="border-b border-subtle px-3 py-1 text-right text-primary tabular">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>,
      )}
    </div>
  )
}

export interface ChartLegendItem {
  label: string
  color: ChartColor
  /** After the label, such as "from Open-Meteo". */
  note?: string
  dashed?: boolean
  hidden?: boolean
  /** The key looks like the mark: a line, or a filled square. */
  mark?: 'line' | 'fill'
}

export function ChartKey({ color, mark = 'fill', dashed }: Pick<ChartLegendItem, 'color' | 'mark' | 'dashed'>) {
  const c = cssColor(color)
  if (mark === 'line') return <span aria-hidden="true" className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: dashed ? `repeating-linear-gradient(90deg, ${c} 0 4px, transparent 4px 7px)` : c }} />
  return <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: c }} />
}

/** ChartLegend names the series; with onToggle each is a button that shows or hides its series. */
export function ChartLegend({ items, onToggle, className, ...props }: { items: readonly ChartLegendItem[]; onToggle?: (index: number) => void } & Omit<React.ComponentProps<'ul'>, 'onToggle'>) {
  return (
    <ul aria-label="Legend" className={cn('flex min-w-0 flex-wrap items-center gap-x-1.5 text-meta font-normal text-secondary', className)} {...props}>
      {items.map((it, i) => {
        const body = (
          <>
            <ChartKey {...it} />
            <span className={cn('max-w-64 truncate', it.hidden && 'line-through opacity-60')}>{it.label}</span>
            {it.note && <span className="text-muted">{it.note}</span>}
          </>
        )
        const box = 'inline-flex h-6 min-w-0 items-center gap-1.5 rounded-xs px-1'
        return (
          <li key={i} className="min-w-0">
            {onToggle ? (
              <button type="button" aria-pressed={!it.hidden} onClick={() => onToggle(i)} className={cn(box, 'hover:bg-surface-hover hover:text-primary')}>
                {body}
              </button>
            ) : (
              <span className={box}>{body}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export interface ChartReading {
  label: string
  color: ChartColor
  text: string
  note?: string
  mark?: 'line' | 'fill'
  dashed?: boolean
}

/** ChartTooltip lists what is under the cursor. `x` is in px from the left of the positioned parent, `width` its width. */
export function ChartTooltip({ part, x, y, above, width, title, rows, footer, children }: { part: PartRenderer<ChartPart>; x: number; /** From the top, as CSS (default: the top). */ y?: string; /** Ends at `y` instead of starting there. */ above?: boolean; width: number; title?: React.ReactNode; rows?: readonly ChartReading[]; footer?: React.ReactNode; children?: React.ReactNode }) {
  const flip = x > width / 2
  return part(
    'tooltip',
    'div',
    {
      'aria-hidden': true,
      className: 'pointer-events-none absolute top-1 z-10 max-w-[min(20rem,80%)] min-w-32 rounded-md bg-elevated px-2.5 py-2 text-meta text-secondary shadow-float' + (above ? ' -translate-y-full' : ''),
      style: { top: y, ...(flip ? { right: Math.max(0, width - x + 12) } : { left: x + 12 }) },
    },
    children ?? (
      <>
        {title && <p className="mb-1 wrap-anywhere text-primary">{title}</p>}
        <ul className="flex flex-col gap-0.5">
          {rows?.map((r, i) => (
            <li key={i} className="flex items-center gap-2 font-normal">
              <ChartKey color={r.color} mark={r.mark} dashed={r.dashed} />
              <span className="font-semibold text-primary tabular">{r.text}</span>
              <span className="min-w-0 flex-1 truncate">
                {r.label}
                {r.note && <span className="text-muted"> · {r.note}</span>}
              </span>
            </li>
          ))}
        </ul>
        {footer}
      </>
    ),
  )
}

/** stepIndex is where an arrow key, Home or End moves a cursor; undefined for any other key. -1 is nowhere yet. */
export function stepIndex(key: string, now: number, count: number): number | undefined {
  if (count === 0) return undefined
  if (key === 'ArrowRight') return Math.min(count - 1, now + 1)
  if (key === 'ArrowLeft') return now < 0 ? count - 1 : Math.max(0, now - 1)
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return undefined
}

/** The class of an element that takes the arrow keys. */
export const plotFocusClass = 'relative rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-accent/25'
