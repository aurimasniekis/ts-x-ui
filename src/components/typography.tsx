import * as React from 'react'
import { Slot } from 'radix-ui'
import { cn } from '../core/cn.js'

export interface TextProps extends Omit<React.ComponentProps<'p'>, 'color'> {
  as?: 'p' | 'span' | 'div' | 'label' | 'strong' | 'em'
  /** A role of the type scale. */
  size?: 'large-title' | 'title' | 'section' | 'item' | 'body' | 'meta' | 'micro'
  tone?: 'primary' | 'secondary' | 'muted' | 'accent' | 'success' | 'warning' | 'danger'
  mono?: boolean
  /** One line, cut with an ellipsis; a number cuts after so many lines. */
  truncate?: boolean | number
  asChild?: boolean
}

const sizes = { 'large-title': 'text-large-title', title: 'text-title', section: 'text-section', item: 'text-item', body: 'text-body', meta: 'text-meta', micro: 'text-micro' }
const tones = { primary: 'text-primary', secondary: 'text-secondary', muted: 'text-muted', accent: 'text-accent-fg', success: 'text-success-fg', warning: 'text-warning-fg', danger: 'text-danger-fg' }

/** Text is a run or paragraph in a role of the type scale. */
export function Text({ as: As = 'p', size = 'body', tone = 'primary', mono, truncate, asChild, className, style, ...props }: TextProps) {
  const Comp = (asChild ? Slot.Root : As) as React.ElementType
  const clamp = typeof truncate === 'number' ? { display: '-webkit-box', WebkitLineClamp: truncate, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' } : undefined
  return <Comp className={cn(sizes[size], tones[tone], mono && 'font-mono', truncate === true && 'min-w-0 truncate', className)} style={{ ...clamp, ...style }} {...props} />
}

export interface HeadingProps extends React.ComponentProps<'h2'> {
  level?: 1 | 2 | 3 | 4 | 5 | 6
  /** The look, when it differs from the level. */
  size?: 'large-title' | 'title' | 'section' | 'item'
}

export function Heading({ level = 2, size, className, ...props }: HeadingProps) {
  const H = `h${level}` as 'h2'
  return <H className={cn(sizes[size ?? (level === 1 ? 'title' : level === 2 ? 'item' : 'section')], 'text-primary', className)} {...props} />
}

/** Code is a short run of code inside text. For a block use CodeBlock. */
export function Code({ className, ...props }: React.ComponentProps<'code'>) {
  return <code className={cn('rounded-xs bg-surface-hover px-1 py-px font-mono text-[0.92em] text-primary', className)} {...props} />
}

/** ExternalLink opens another site in a new tab. */
export function ExternalLink({ className, children, ...props }: React.ComponentProps<'a'>) {
  return (
    <a target="_blank" rel="noopener noreferrer" className={cn('rounded-xs text-accent-fg underline decoration-accent/40 underline-offset-2 hover:decoration-accent', className)} {...props}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** VisuallyHidden is for screen readers only. */
export function VisuallyHidden({ className, ...props }: React.ComponentProps<'span'>) {
  return <span className={cn('sr-only', className)} {...props} />
}
