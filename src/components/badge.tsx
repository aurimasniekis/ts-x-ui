import * as React from 'react'
import { cva } from 'class-variance-authority'
import { cn } from '../core/cn.js'
import { useComponentProps, useThemeClasses } from '../theme/parts.js'

/** Tones carry a meaning; components that show a status share them. */
export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'mcp'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- open for declaration merging
export interface BadgeTones extends Record<Tone, true> {}

export const badgeVariants = cva('inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap [&_svg]:size-3', {
  variants: {
    tone: {
      neutral: 'bg-surface-hover text-secondary',
      accent: 'bg-accent-soft text-accent-fg',
      warning: 'bg-warning-soft text-warning-fg',
      success: 'bg-success-soft text-success-fg',
      danger: 'bg-danger-soft text-danger-fg',
      info: 'bg-info-soft text-info-fg',
      mcp: 'bg-mcp-soft text-mcp-fg',
    },
    shape: {
      label: 'h-5 rounded-xs px-1.5 text-micro',
      count: 'h-[18px] min-w-[18px] justify-center rounded-full px-1.5 font-mono text-micro tabular',
    },
  },
  defaultVariants: { tone: 'neutral', shape: 'label' },
})

export interface BadgeProps extends React.ComponentProps<'span'> {
  tone?: keyof BadgeTones
  /** `label` for words, `count` for a number. */
  shape?: 'label' | 'count'
  /** A dot in the tone's colour before the text. */
  dot?: boolean
}

/** Badge marks a status ("Enabled", "This session") or a count. For metadata and filters use Chip. */
export function Badge(props: BadgeProps) {
  const { className, tone = 'neutral', shape = 'label', dot, children, ...rest } = useComponentProps('Badge', props)
  const themed = useThemeClasses('Badge', { tone, shape })
  return (
    <span className={cn(badgeVariants({ tone, shape }), themed, className)} {...rest}>
      {dot && <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Badge: ComponentTheme<BadgeProps, 'root'>
  }
}
