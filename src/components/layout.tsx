import * as React from 'react'
import { Slot } from 'radix-ui'
import { cn } from '../core/cn.js'

/** Gaps: steps of 4 px, or a name of the theme's spacing. */
export type Gap = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 'inline' | 'field' | 'form' | 'section'
const gapValue = (g: Gap) => (typeof g === 'number' ? `${g * 4}px` : `var(--space-${g})`)

export interface StackProps extends React.ComponentProps<'div'> {
  gap?: Gap
  align?: React.CSSProperties['alignItems']
  justify?: React.CSSProperties['justifyContent']
  wrap?: boolean
  asChild?: boolean
}

function flex(direction: string) {
  return function Flex({ gap = 'inline', align, justify, wrap, asChild, className, style, ...props }: StackProps) {
    const Comp = asChild ? Slot.Root : 'div'
    return <Comp className={cn('flex', direction, wrap && 'flex-wrap', className)} style={{ gap: gapValue(gap), alignItems: align, justifyContent: justify, ...style }} {...props} />
  }
}

/** VStack puts children below each other. */
export const VStack = flex('flex-col')
/** HStack puts children beside each other. */
export const HStack = flex('flex-row')

export interface GridProps extends React.ComponentProps<'div'> {
  gap?: Gap
  /** A number of equal columns, or the least width of one: as many as fit are shown. */
  columns?: number | string
}

export function Grid({ gap = 'form', columns = '16rem', className, style, ...props }: GridProps) {
  const template = typeof columns === 'number' ? `repeat(${columns}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(min(100%, ${columns}), 1fr))`
  return <div className={cn('grid', className)} style={{ gap: gapValue(gap), gridTemplateColumns: template, ...style }} {...props} />
}

/** Container is the centred content column. */
export function Container({ wide, className, ...props }: React.ComponentProps<'div'> & { wide?: boolean }) {
  return <div className={cn('mx-auto w-full px-4 sm:px-6 lg:px-(--space-page-x)', wide ? 'max-w-(--page-width-wide)' : 'max-w-(--page-width)', className)} {...props} />
}

export function Divider({ orientation = 'horizontal', className, ...props }: React.ComponentProps<'div'> & { orientation?: 'horizontal' | 'vertical' }) {
  return <div role="separator" aria-orientation={orientation} className={cn('shrink-0 bg-default', orientation === 'horizontal' ? 'h-px w-full' : 'w-px self-stretch', className)} {...props} />
}

export function Center({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex items-center justify-center', className)} {...props} />
}
