import * as React from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { cn } from '../core/cn.js'
import { NavLink } from './adapter.js'

export interface Crumb {
  label: React.ReactNode
  /** The last one has no link: it is the page itself. */
  to?: string
}

export function Breadcrumbs({ items, className }: { items: readonly Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-[13px] text-muted">
        {items.map((c, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-faint" strokeWidth={1.75} aria-hidden="true" />}
            {c.to ? (
              <NavLink to={c.to} exact className="truncate rounded-xs text-muted hover:text-primary">
                {c.label}
              </NavLink>
            ) : (
              <span aria-current="page" className="truncate text-secondary">
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export interface Step {
  id: string
  label: string
  description?: string
}

/** Stepper shows where one is in a few fixed steps. Steps that are done can be links back through onSelect. */
export function Stepper({ steps, current, onSelect, className }: { steps: readonly Step[]; current: string; onSelect?: (id: string) => void; className?: string }) {
  const at = steps.findIndex((s) => s.id === current)
  return (
    <ol className={cn('flex flex-wrap gap-x-6 gap-y-3', className)}>
      {steps.map((s, i) => {
        const done = i < at
        const body = (
          <>
            <span aria-hidden="true" className={cn('flex size-6 shrink-0 items-center justify-center rounded-full border text-micro', done ? 'border-accent-solid bg-accent-solid text-on-accent' : i === at ? 'border-accent text-accent-fg' : 'border-default text-muted')}>
              {done ? <Check className="size-3.5" strokeWidth={2.5} /> : i + 1}
            </span>
            <span className="min-w-0 text-left">
              <span className={cn('block text-[13px] font-medium', i === at ? 'text-primary' : 'text-secondary')}>
                {s.label}
                {done && <span className="sr-only"> (done)</span>}
              </span>
              {s.description && <span className="block text-meta font-normal text-muted">{s.description}</span>}
            </span>
          </>
        )
        return (
          <li key={s.id} aria-current={i === at ? 'step' : undefined}>
            {done && onSelect ? (
              <button type="button" onClick={() => onSelect(s.id)} className="flex items-center gap-2.5 rounded-md hover:opacity-80">
                {body}
              </button>
            ) : (
              <div className="flex items-center gap-2.5">{body}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}
