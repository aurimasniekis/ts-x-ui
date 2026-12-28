import * as React from 'react'
import { CircleCheck, CircleExclamationPoint, Info, TriangleExclamationPoint } from 'lucide-react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, useThemeClasses, type Customizable } from '../theme/parts.js'
import { RetryButton } from './retry-button.js'

/** Skeleton is a shimmering placeholder block; size it with classes. */
export function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-shimmer rounded-sm bg-[linear-gradient(90deg,var(--bg-surface)_0%,var(--bg-surface-hover)_50%,var(--bg-surface)_100%)] bg-[length:200%_100%]', className)}
      {...props}
    />
  )
}

/** An icon given as a component (LucideIcon) or as an element. */
export type IconLike = React.ElementType | React.ReactElement
export function renderIcon(icon: IconLike | undefined, props: { className?: string; strokeWidth?: number }): React.ReactNode {
  if (!icon) return null
  if (React.isValidElement(icon)) return icon
  return React.createElement(icon as React.ElementType, { 'aria-hidden': true, strokeWidth: 1.75, ...props })
}

export type StatePart = 'root' | 'icon' | 'title' | 'description' | 'actions'

export interface EmptyStateProps extends Omit<React.ComponentProps<'div'>, 'title'>, Customizable<StatePart> {
  icon?: IconLike
  /** One sentence. */
  title: React.ReactNode
  description?: React.ReactNode
  /** One action. */
  action?: React.ReactNode
  /** Accent wash behind the icon. */
  tone?: 'neutral' | 'accent'
}

const stateRoot = 'mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center'
const stateIcon = 'mb-4 flex size-11 items-center justify-center rounded-xl border'
const stateText = 'mt-1.5 text-[13px] leading-5 text-muted'

/** EmptyState: one muted icon, one sentence, one action. */
export function EmptyState(given: EmptyStateProps) {
  const [custom, { icon, title, description, action, tone = 'neutral', children, ...rest }] = splitParts(useComponentProps('EmptyState', given))
  const part = useParts<StatePart, object>('EmptyState', custom, {}, { tone })
  return part(
    'root',
    'div',
    { ...rest, className: stateRoot },
    icon ? part('icon', 'div', { className: cn(stateIcon, tone === 'accent' ? 'border-accent/20 bg-accent-soft text-accent-fg' : 'border-subtle bg-surface text-muted') }, renderIcon(icon, { className: 'size-5' })) : null,
    part('title', 'p', { className: 'text-item text-primary' }, title),
    description ? part('description', 'div', { className: stateText }, description) : null,
    action ? part('actions', 'div', { className: 'mt-5 flex flex-wrap justify-center gap-2' }, action) : null,
    children,
  )
}

/** What an error may tell a person. ApiError has all of it. */
interface Explained {
  message?: string
  requestId?: string
  /** Set when the message was written for people. */
  expected?: boolean
}

export interface ErrorStateProps extends Omit<React.ComponentProps<'div'>, 'title'>, Customizable<StatePart> {
  title?: React.ReactNode
  /** Messages of ApiError are shown; other errors are only called unexpected, since their text is for developers. */
  error?: unknown
  /** Return the promise of the load to show that it runs. */
  onRetry?: () => unknown
  retryLabel?: string
}

/** ErrorState explains a failed load and offers a retry; the request ID helps match server logs. */
export function ErrorState(given: ErrorStateProps) {
  const [custom, { title = 'Something went wrong', error, onRetry, retryLabel = 'Try again', children, ...rest }] = splitParts(useComponentProps('ErrorState', given))
  const part = useParts<StatePart, object>('ErrorState', custom)
  const e = (error ?? {}) as Explained
  const message = e.expected ? e.message : error ? 'An unexpected error occurred.' : undefined
  return part(
    'root',
    'div',
    { ...rest, role: undefined, className: stateRoot },
    part('icon', 'div', { className: cn(stateIcon, 'border-danger/20 bg-danger-soft text-danger-fg') }, <TriangleExclamationPoint key="i" className="size-5" strokeWidth={1.75} aria-hidden="true" />),
    // The alert is the text alone: the button's changes would say all of it again.
    <div key="text" role={rest.role ?? 'alert'} className="flex flex-col items-center">
      {part('title', 'p', { className: 'text-item text-primary' }, title)}
      {message ? part('description', 'p', { className: stateText }, message) : null}
      {e.requestId ? <p className="mt-2 font-mono text-micro text-muted">request {e.requestId}</p> : null}
      {children}
    </div>,
    onRetry
      ? part(
          'actions',
          'div',
          { className: 'mt-5 flex flex-col items-center gap-2' },
          <RetryButton key="retry" onRetry={onRetry} label={retryLabel} />,
        )
      : null,
  )
}

const noticeTones = {
  danger: 'border-danger/25 bg-danger-soft text-danger-fg',
  warning: 'border-warning/25 bg-warning-soft text-warning-fg',
  success: 'border-success/25 bg-success-soft text-success-fg',
  info: 'border-info/25 bg-info-soft text-info-fg',
  neutral: 'border-subtle bg-surface-hover text-secondary',
}
const noticeIcons = { danger: CircleExclamationPoint, warning: TriangleExclamationPoint, success: CircleCheck, info: Info, neutral: Info }

export interface NoticeProps extends Omit<React.ComponentProps<'div'>, 'title'> {
  tone?: keyof typeof noticeTones
  title?: React.ReactNode
  /** true shows the tone's icon; an element shows that. */
  icon?: boolean | React.ReactNode
  /** Buttons or links, on the right or below. */
  actions?: React.ReactNode
}

/** Notice is a message inside a page or form. `danger` ones are announced. */
export function Notice(given: NoticeProps) {
  const { tone = 'neutral', title, icon, actions, className, children, ...props } = useComponentProps('Notice', given)
  const themed = useThemeClasses('Notice', { tone })
  const Icon = noticeIcons[tone]
  const rich = title || icon || actions
  return (
    <div role={tone === 'danger' ? 'alert' : undefined} className={cn('rounded-md border px-3 py-2 text-[13px] leading-5 break-words', noticeTones[tone], rich && 'flex flex-wrap items-start gap-x-2.5 gap-y-2', themed, className)} {...props}>
      {rich ? (
        <>
          {icon && (icon === true ? <Icon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" /> : icon)}
          <div className="min-w-0 flex-1">
            {title && <p className="font-medium">{title}</p>}
            {children}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </>
      ) : (
        children
      )}
    </div>
  )
}

export interface ProgressProps extends React.ComponentProps<'div'> {
  /** 0 to `max`; undefined is an unknown amount. */
  value?: number
  max?: number
  /** Accessible name. */
  label: string
  tone?: 'accent' | 'success' | 'warning' | 'danger'
}
const bars = { accent: 'bg-accent', success: 'bg-success', warning: 'bg-warning', danger: 'bg-danger' }

/** Progress is a bar for work that is going on, or for how much of something is used. */
export function Progress({ value, max = 100, label, tone = 'accent', className, ...props }: ProgressProps) {
  const share = value === undefined || max <= 0 ? undefined : Math.min(1, Math.max(0, value / max))
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className={cn('h-1.5 w-full overflow-hidden rounded-full bg-elevated', className)} {...props}>
      <div className={cn('h-full rounded-full transition-[width]', bars[tone], share === undefined && 'w-1/3 animate-pulse')} style={share === undefined ? undefined : { width: `${share * 100}%` }} />
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    EmptyState: ComponentTheme<EmptyStateProps, StatePart>
    ErrorState: ComponentTheme<ErrorStateProps, StatePart>
    Notice: ComponentTheme<NoticeProps, 'root'>
  }
}
