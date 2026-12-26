import * as React from 'react'
import { Avatar } from '../components/avatar.js'
import { Badge, type BadgeProps } from '../components/badge.js'
import { Chip, tintFor } from '../components/chip.js'
import { CopyButton } from '../components/code-block.js'
import { RelativeTime } from '../components/time.js'
import { Tooltip } from '../components/tooltip.js'
import { cn } from '../core/cn.js'
import { formatBytes, formatCount, formatDate, formatDateTime, formatDuration } from '../core/format.js'
import { NavLink } from '../navigation/adapter.js'

const NONE = <span className="text-faint">–</span>
const has = (v: unknown) => v !== undefined && v !== null && v !== ''
type Get<T, V> = (row: T) => V | null | undefined

/**
 * cells makes the `cell` of a column from a function that picks its value:
 *
 *   { id: 'created', header: 'Created', cell: cells.relative((r) => r.created_at) }
 *
 * Missing values are a dash.
 */
export const cells = {
  text: <T,>(get: Get<T, string | number>, o: { className?: string } = {}) => (row: T) => {
    const v = get(row)
    return has(v) ? <span className={cn('block truncate', o.className)}>{v}</span> : NONE
  },
  /** The name of a row: stronger, and a link or button when given one. */
  link: <T,>(get: Get<T, React.ReactNode>, target: { to: (row: T) => string } | { onClick: (row: T) => void }) => (row: T) => {
    const classes = 'max-w-full truncate rounded-xs text-left font-medium text-primary hover:underline'
    if ('to' in target)
      return (
        <NavLink to={target.to(row)} className={cn(classes, 'inline-block align-bottom')}>
          {get(row)}
        </NavLink>
      )
    return (
      <button type="button" onClick={() => target.onClick(row)} className={classes}>
        {get(row)}
      </button>
    )
  },
  status: <T,>(get: Get<T, string>, map: Record<string, { label?: string; tone?: BadgeProps['tone'] }> = {}) => (row: T) => {
    const v = get(row)
    if (!has(v)) return NONE
    const known = map[v as string]
    return (
      <Badge tone={known?.tone ?? 'neutral'} dot>
        {known?.label ?? v}
      </Badge>
    )
  },
  boolean: <T,>(get: Get<T, boolean>, labels: { yes?: string; no?: string } = {}) => (row: T) => {
    const v = get(row)
    return !has(v) ? NONE : v ? <Badge tone="success">{labels.yes ?? 'Yes'}</Badge> : <Badge>{labels.no ?? 'No'}</Badge>
  },
  number: <T,>(get: Get<T, number>, format: (n: number) => string = formatCount) => (row: T) => {
    const v = get(row)
    return has(v) ? <span className="tabular">{format(v as number)}</span> : NONE
  },
  bytes: <T,>(get: Get<T, number>) => (row: T) => <span className="tabular">{formatBytes(get(row))}</span>,
  /** Milliseconds. */
  duration: <T,>(get: Get<T, number>) => (row: T) => <span className="tabular">{formatDuration(get(row))}</span>,
  date: <T,>(get: Get<T, string>) => (row: T) => <span className="whitespace-nowrap tabular">{formatDate(get(row))}</span>,
  dateTime: <T,>(get: Get<T, string>) => (row: T) => <span className="whitespace-nowrap tabular">{formatDateTime(get(row))}</span>,
  relative: <T,>(get: Get<T, string>) => (row: T) => <RelativeTime value={get(row)} className="whitespace-nowrap" />,
  code: <T,>(get: Get<T, string>) => (row: T) => {
    const v = get(row)
    return has(v) ? <span className="block truncate font-mono text-[12.5px]">{v}</span> : NONE
  },
  /** An id: shortened, whole in a tooltip, with a button that copies it. */
  id: <T,>(get: Get<T, string>, o: { length?: number; label?: string } = {}) => (row: T) => {
    const v = get(row)
    if (!v) return NONE
    const { length = 8, label = 'Copy ID' } = o
    const short = v.length > length + 1 ? `…${v.slice(-length)}` : v
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <Tooltip content={v}>
          <span className="font-mono text-[12.5px]">{short}</span>
        </Tooltip>
        <CopyButton iconOnly text={v} label={label} />
      </span>
    )
  },
  tags: <T,>(get: Get<T, readonly string[]>, o: { max?: number } = {}) => (row: T) => {
    const all = get(row) ?? []
    if (all.length === 0) return NONE
    const { max = 3 } = o
    const rest = all.slice(max)
    return (
      <span className="flex flex-wrap items-center gap-1">
        {all.slice(0, max).map((x) => (
          <Chip key={x} tone={tintFor(x)}>
            {x}
          </Chip>
        ))}
        {rest.length > 0 && (
          <Tooltip content={rest.join(', ')}>
            <span className="text-meta text-muted">
              +{rest.length}
              <span className="sr-only"> more: {rest.join(', ')}</span>
            </span>
          </Tooltip>
        )}
      </span>
    )
  },
  user: <T,>(get: Get<T, { name: string; detail?: string; src?: string }>) => (row: T) => {
    const u = get(row)
    if (!u) return NONE
    return (
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar name={u.name} src={u.src} size={u.detail ? 'md' : 'sm'} />
        <span className="min-w-0">
          <span className="block truncate text-primary">{u.name}</span>
          {u.detail && <span className="block truncate text-micro font-normal text-muted">{u.detail}</span>}
        </span>
      </span>
    )
  },
}
