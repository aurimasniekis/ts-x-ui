import * as React from 'react'
import { HoverCard as H, Popover as P } from 'radix-ui'
import { cn } from '../core/cn.js'
import { usePortalContainer } from '../theme/context.js'
import { Apart } from './incomplete-field.js'
import { useThemeClasses } from '../theme/parts.js'

export const PopoverTrigger = P.Trigger
export const PopoverAnchor = P.Anchor
export const PopoverClose = P.Close

const surface = 'z-[70] w-(--popover-width) max-w-[calc(100vw-16px)] rounded-lg bg-popover p-3 text-body text-primary shadow-float outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in'

export type PopoverContentProps = React.ComponentProps<typeof P.Content>

export function PopoverContent({ className, align = 'start', sideOffset = 6, ...props }: PopoverContentProps) {
  const container = usePortalContainer()
  const themed = useThemeClasses('Popover')
  return (
    <Apart>
      <P.Portal container={container}>
        <P.Content align={align} sideOffset={sideOffset} collisionPadding={8} className={cn(surface, 'origin-(--radix-popover-content-transform-origin)', themed, className)} {...props} />
      </P.Portal>
    </Apart>
  )
}

/** Popover holds something small to use next to its trigger. */
export const Popover = Object.assign((props: React.ComponentProps<typeof P.Root>) => <P.Root {...props} />, { Trigger: PopoverTrigger, Anchor: PopoverAnchor, Content: PopoverContent, Close: PopoverClose })

export const HoverCardTrigger = H.Trigger
export function HoverCardContent({ className, align = 'start', sideOffset = 6, ...props }: React.ComponentProps<typeof H.Content>) {
  const container = usePortalContainer()
  return (
    <Apart>
      <H.Portal container={container}>
        <H.Content align={align} sideOffset={sideOffset} collisionPadding={8} className={cn(surface, className)} {...props} />
      </H.Portal>
    </Apart>
  )
}

/** HoverCard previews what a link leads to. Everything in it must be reachable without it. */
export const HoverCard = Object.assign((props: React.ComponentProps<typeof H.Root>) => <H.Root {...props} />, { Trigger: HoverCardTrigger, Content: HoverCardContent })

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Popover: ComponentTheme<PopoverContentProps, 'root'>
  }
}
