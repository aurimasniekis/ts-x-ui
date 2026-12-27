import * as React from 'react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

export interface KVItem {
  label: React.ReactNode
  value: React.ReactNode
  /** Monospace, for IDs, digests and versions. */
  mono?: boolean
  key?: string
}

export interface KVListProps extends Omit<React.ComponentProps<'dl'>, 'children'>, Customizable<'root' | 'label' | 'value'> {
  /** Falsy items are left out, so conditions can stay inline. */
  items: (KVItem | false | '' | 0 | null | undefined)[]
  labelWidth?: string
}

/** KVList shows facts as label and value (a description list). */
export function KVList(given: KVListProps) {
  const [custom, { items, labelWidth = '9rem', ...rest }] = splitParts(useComponentProps('KVList', given))
  const part = useParts<'root' | 'label' | 'value', object>('KVList', custom)
  return part(
    'root',
    'dl',
    { ...rest, className: 'grid gap-x-4 gap-y-2 text-[13px] leading-5', style: { gridTemplateColumns: `minmax(0, ${labelWidth}) minmax(0, 1fr)` } },
    ...items.map((i, n) =>
      i ? (
        <React.Fragment key={i.key ?? n}>
          {part('label', 'dt', { className: 'break-words text-muted' }, i.label)}
          {part('value', 'dd', { className: cn('min-w-0 break-words text-primary', i.mono && 'font-mono text-[12.5px]') }, i.value ?? '–')}
        </React.Fragment>
      ) : null,
    ),
  )
}

export interface TimelineItem {
  id: string
  title: React.ReactNode
  /** When, usually a RelativeTime. */
  time?: React.ReactNode
  description?: React.ReactNode
  icon?: React.ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
}

const dot = { neutral: 'border-strong text-muted', accent: 'border-accent/50 text-accent-fg', success: 'border-success/50 text-success-fg', warning: 'border-warning/50 text-warning-fg', danger: 'border-danger/50 text-danger-fg' }

/** Timeline lists events along a line, in the order given. */
export function Timeline({ items, className, renderItem, ...props }: Omit<React.ComponentProps<'ol'>, 'children'> & { items: TimelineItem[]; renderItem?: (item: TimelineItem) => React.ReactNode }) {
  return (
    <ol className={cn('flex flex-col', className)} {...props}>
      {items.map((i) => (
        <li key={i.id} className="group relative flex gap-3 pb-5 last:pb-0">
          <span aria-hidden="true" className="absolute top-6 bottom-0 left-[11px] w-px bg-default group-last:hidden" />
          <span aria-hidden="true" className={cn('z-10 flex size-6 shrink-0 items-center justify-center rounded-full border bg-surface [&_svg]:size-3', dot[i.tone ?? 'neutral'])}>
            {i.icon ?? <span className="size-1.5 rounded-full bg-current" />}
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            {renderItem ? (
              renderItem(i)
            ) : (
              <>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-[13px] font-medium text-primary">{i.title}</span>
                  {i.time && <span className="text-meta font-normal text-muted">{i.time}</span>}
                </div>
                {i.description && <div className="mt-0.5 text-[13px] leading-5 text-secondary">{i.description}</div>}
              </>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    KVList: ComponentTheme<KVListProps, 'root' | 'label' | 'value'>
  }
}
