import * as React from 'react'
import { Tooltip as T } from 'radix-ui'
import { cn } from '../core/cn.js'
import { usePortalContainer } from '../theme/context.js'
import { useThemeClasses } from '../theme/parts.js'

/** The box of a tooltip, for `Tooltip` and for a component that opens one itself. */
export function TooltipBox({ className, ...props }: React.ComponentProps<typeof T.Content>) {
  const themed = useThemeClasses('Tooltip')
  const container = usePortalContainer()
  return (
    <T.Portal container={container}>
      <T.Content
        sideOffset={6}
        collisionPadding={8}
        {...props}
        className={cn(
          'z-[80] flex max-w-[min(20rem,calc(100vw-1rem))] items-center gap-2 rounded-md bg-tooltip px-2 py-1 text-meta text-tooltip-text shadow-float data-[state=closed]:animate-fade-out data-[state=delayed-open]:animate-fade-in pointer-coarse:hidden',
          themed,
          className,
        )}
      />
    </T.Portal>
  )
}
