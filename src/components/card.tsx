import * as React from 'react'
import { cn } from '../core/cn.js'
import { splitParts, useComponentProps, useParts, useThemeClasses, type Customizable } from '../theme/parts.js'

export type CardPart = 'root' | 'header' | 'heading' | 'icon' | 'title' | 'description' | 'actions' | 'content' | 'footer'

export interface CardVariants {
  /** Surface with a hairline. */
  surface: true
  /** Raised, for something that floats above others. */
  elevated: true
  /** No surface, only the line. */
  outline: true
  /** Neither. */
  plain: true
}

export interface CardProps extends Omit<React.ComponentProps<'div'>, 'title'>, Customizable<CardPart> {
  variant?: keyof CardVariants
  /** With a title, icon, description, actions or footer the card lays itself out; without, it is a plain surface. */
  title?: React.ReactNode
  description?: React.ReactNode
  icon?: React.ReactNode
  actions?: React.ReactNode
  footer?: React.ReactNode
  /** Heading level of the title (default 3). */
  level?: 2 | 3 | 4 | 5 | 6
}

const variants: Partial<Record<keyof CardVariants, string>> = {
  surface: 'border-card-line bg-card',
  elevated: 'border-default bg-elevated shadow-card',
  outline: 'border-default bg-transparent',
  plain: 'border-transparent bg-transparent',
}

const parts = {
  header: 'flex items-start justify-between gap-3 px-(--space-card) pt-(--space-card)',
  heading: 'flex min-w-0 items-start gap-3',
  icon: 'mt-0.5 shrink-0 text-muted [&_svg]:size-4',
  title: 'text-item text-primary',
  description: 'mt-0.5 text-[13px] leading-5 text-muted',
  actions: 'flex shrink-0 items-center gap-(--space-inline)',
  content: 'min-w-0 p-(--space-card)',
  footer: 'flex items-center justify-end gap-(--space-inline) border-t border-subtle px-(--space-card) py-3',
}

function CardRoot(given: CardProps) {
  const props = useComponentProps('Card', given)
  const [custom, { variant = 'surface', title, description, icon, actions, footer, level = 3, children, ...rest }] = splitParts(props)
  const part = useParts<CardPart, object>('Card', custom, {}, { variant })
  const root = { ...rest, className: cn('rounded-lg border', variants[variant]) }
  if (!title && !description && !icon && !actions && !footer) return part('root', 'div', root, children)
  const heading = title || description || icon
  return part(
    'root',
    'div',
    root,
    heading || actions
      ? part(
          'header',
          'div',
          { className: parts.header },
          part(
            'heading',
            'div',
            { className: parts.heading },
            icon ? part('icon', 'span', { className: parts.icon, 'aria-hidden': true }, icon) : null,
            <div key="text" className="min-w-0">
              {title ? part('title', `h${level}`, { className: parts.title }, title) : null}
              {description ? part('description', 'p', { className: parts.description }, description) : null}
            </div>,
          ),
          actions ? part('actions', 'div', { className: parts.actions }, actions) : null,
        )
      : null,
    children !== undefined && children !== null ? part('content', 'div', { className: parts.content }, children) : null,
    footer ? part('footer', 'div', { className: parts.footer }, footer) : null,
  )
}

type PartOf<E extends React.ElementType> = React.ComponentProps<E>
const usePart = (part: CardPart) => {
  // Compound parts take the theme's classes of the part they stand for.
  const probe = useParts<CardPart, object>('Card', {})
  return (element: React.ElementType, base: string, { className, ...props }: { className?: string }) => probe(part, element, { ...props, className: cn(base, className) })
}

/** The same parts one by one, for a layout of your own. */
export const CardHeader = (p: PartOf<'div'>) => usePart('header')('div', parts.header, p)
export const CardTitle = (p: PartOf<'h3'>) => usePart('title')('h3', parts.title, p)
export const CardDescription = (p: PartOf<'p'>) => usePart('description')('p', parts.description, p)
export const CardActions = (p: PartOf<'div'>) => usePart('actions')('div', parts.actions, p)
export const CardContent = (p: PartOf<'div'>) => usePart('content')('div', parts.content, p)
export const CardFooter = (p: PartOf<'div'>) => usePart('footer')('div', parts.footer, p)

/** Card is a surface for one thing. Use the props, or compose Card.Header, Card.Content and the others. */
export const Card = Object.assign(CardRoot, { Header: CardHeader, Title: CardTitle, Description: CardDescription, Actions: CardActions, Content: CardContent, Footer: CardFooter })

export interface MetricProps extends Omit<React.ComponentProps<'div'>, 'title'> {
  label: React.ReactNode
  /** The number, already formatted. undefined shows a placeholder. */
  value: React.ReactNode
  unit?: React.ReactNode
  /** A line below, such as the period or a comparison. */
  hint?: React.ReactNode
  /** Change against before; the arrow and its meaning are said in words too. */
  trend?: { direction: 'up' | 'down' | 'flat'; label: string; good?: boolean }
  icon?: React.ReactNode
  /** Something small on the right, such as a Sparkline. */
  chart?: React.ReactNode
}

/** MetricCard is one number and what it means. */
export function MetricCard({ label, value, unit, hint, trend, icon, chart, className, ...props }: MetricProps) {
  const themed = useThemeClasses('MetricCard')
  const tone = !trend || trend.direction === 'flat' || trend.good === undefined ? 'text-muted' : trend.good ? 'text-success-fg' : 'text-danger-fg'
  return (
    <div className={cn('flex min-w-0 flex-col gap-1 rounded-lg border border-card-line bg-card p-(--space-card)', themed, className)} {...props}>
      <div className="flex items-center gap-2 text-meta text-muted [&_svg]:size-3.5">
        {icon && <span aria-hidden="true">{icon}</span>}
        <span className="min-w-0 truncate">{label}</span>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 truncate text-[22px] leading-7 font-semibold tracking-[-0.02em] text-primary">
          {value ?? <span className="text-faint">–</span>}
          {unit && <span className="ml-1 text-[13px] font-normal tracking-normal text-muted">{unit}</span>}
        </div>
        {chart}
      </div>
      {(hint || trend) && (
        <div className="flex min-w-0 items-center gap-2 text-meta font-normal text-muted">
          {trend && (
            <span className={cn('shrink-0 font-medium', tone)}>
              <span aria-hidden="true">{{ up: '↑', down: '↓', flat: '→' }[trend.direction]} </span>
              {trend.label}
            </span>
          )}
          {hint && <span className="min-w-0 truncate">{hint}</span>}
        </div>
      )}
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Card: ComponentTheme<CardProps, CardPart>
    MetricCard: ComponentTheme<MetricProps, 'root'>
  }
}
