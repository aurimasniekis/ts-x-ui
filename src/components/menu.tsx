import * as React from 'react'
import { ContextMenu as C, DropdownMenu as M } from 'radix-ui'
import { Check, ChevronRight } from 'lucide-react'
import { cn } from '../core/cn.js'
import { rememberContextOrigin } from '../core/return-focus.js'
import { usePortalContainer } from '../theme/context.js'
import { Apart } from './incomplete-field.js'
import { useThemeClasses } from '../theme/parts.js'
import { KbdCombo } from './kbd.js'

const surface = 'z-[70] min-w-(--menu-min-width) overflow-y-auto rounded-lg bg-popover p-1 text-primary shadow-float outline-none data-[state=closed]:animate-pop-out data-[state=open]:animate-pop-in'
const itemClass = cn(
  'relative flex min-h-(--menu-item-height) cursor-default items-center gap-2.5 rounded-sm px-2.5 text-[13px] text-secondary outline-none select-none',
  'data-[disabled]:opacity-45 data-[highlighted]:bg-elevated-hover data-[highlighted]:text-primary pointer-coarse:min-h-11',
  '[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted data-[highlighted]:[&_svg]:text-secondary',
)
const destructiveClass = 'text-danger-fg data-[highlighted]:text-danger-fg [&_svg]:text-danger-fg data-[highlighted]:[&_svg]:text-danger-fg'

export interface MenuItemExtras {
  destructive?: boolean
  /** Shown on the right, such as "mod+d". It does not register the shortcut. */
  shortcut?: string
}

export const DropdownMenuTrigger = M.Trigger
export const DropdownMenuGroup = M.Group
export const DropdownMenuRadioGroup = M.RadioGroup
export const DropdownMenuSub = M.Sub

export function DropdownMenuContent({ className, sideOffset = 6, align = 'start', ...props }: React.ComponentProps<typeof M.Content>) {
  const container = usePortalContainer()
  const themed = useThemeClasses('Menu')
  return (
    <Apart>
      <M.Portal container={container}>
        <M.Content sideOffset={sideOffset} align={align} collisionPadding={8} className={cn(surface, 'max-h-(--radix-dropdown-menu-content-available-height) origin-(--radix-dropdown-menu-content-transform-origin)', themed, className)} {...props} />
      </M.Portal>
    </Apart>
  )
}

export function DropdownMenuItem({ className, destructive, shortcut, asChild, children, ...props }: React.ComponentProps<typeof M.Item> & MenuItemExtras) {
  const classes = cn(itemClass, destructive && destructiveClass, className)
  if (asChild)
    return (
      <M.Item asChild className={classes} {...props}>
        {children}
      </M.Item>
    )
  return (
    <M.Item className={classes} {...props}>
      {children}
      {shortcut && <KbdCombo combo={shortcut} className="ml-auto pl-4" />}
    </M.Item>
  )
}

const mark = (
  <M.ItemIndicator className="absolute right-2.5">
    <Check className="size-3.5 text-accent-fg" aria-hidden="true" />
  </M.ItemIndicator>
)

export function DropdownMenuRadioItem({ className, children, ...props }: React.ComponentProps<typeof M.RadioItem>) {
  return (
    <M.RadioItem className={cn(itemClass, 'pr-8', className)} {...props}>
      {children}
      {mark}
    </M.RadioItem>
  )
}

export function DropdownMenuCheckboxItem({ className, children, ...props }: React.ComponentProps<typeof M.CheckboxItem>) {
  return (
    <M.CheckboxItem className={cn(itemClass, 'pr-8', className)} {...props}>
      {children}
      {mark}
    </M.CheckboxItem>
  )
}

export function DropdownMenuSubTrigger({ className, children, ...props }: React.ComponentProps<typeof M.SubTrigger>) {
  return (
    <M.SubTrigger className={cn(itemClass, 'data-[state=open]:bg-elevated-hover', className)} {...props}>
      {children}
      <ChevronRight className="ml-auto" aria-hidden="true" />
    </M.SubTrigger>
  )
}

export function DropdownMenuSubContent({ className, ...props }: React.ComponentProps<typeof M.SubContent>) {
  const container = usePortalContainer()
  return (
    <Apart>
      <M.Portal container={container}>
        <M.SubContent sideOffset={4} collisionPadding={8} className={cn(surface, className)} {...props} />
      </M.Portal>
    </Apart>
  )
}

export function DropdownMenuSeparator({ className }: { className?: string }) {
  return <M.Separator className={cn('-mx-1 my-1 h-px bg-default', className)} />
}

export function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof M.Label>) {
  return <M.Label className={cn('px-2.5 pt-1.5 pb-1 text-micro text-muted', className)} {...props} />
}

/** DropdownMenu lists actions behind a button. */
export const DropdownMenu = Object.assign((props: React.ComponentProps<typeof M.Root>) => <M.Root {...props} />, {
  Trigger: DropdownMenuTrigger,
  Content: DropdownMenuContent,
  Item: DropdownMenuItem,
  CheckboxItem: DropdownMenuCheckboxItem,
  RadioGroup: DropdownMenuRadioGroup,
  RadioItem: DropdownMenuRadioItem,
  Group: DropdownMenuGroup,
  Label: DropdownMenuLabel,
  Separator: DropdownMenuSeparator,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent,
})

export function ContextMenuContent({ className, ...props }: React.ComponentProps<typeof C.Content>) {
  const container = usePortalContainer()
  return (
    <Apart>
      <C.Portal container={container}>
        <C.Content collisionPadding={8} className={cn(surface, className)} {...props} />
      </C.Portal>
    </Apart>
  )
}

export function ContextMenuItem({ className, destructive, shortcut, children, ...props }: React.ComponentProps<typeof C.Item> & MenuItemExtras) {
  return (
    <C.Item className={cn(itemClass, destructive && destructiveClass, className)} {...props}>
      {children}
      {shortcut && <KbdCombo combo={shortcut} className="ml-auto pl-4" />}
    </C.Item>
  )
}

function ContextMenuRoot({ onOpenChange, ...props }: React.ComponentProps<typeof C.Root>) {
  return (
    <C.Root
      {...props}
      onOpenChange={(open) => {
        if (open) rememberContextOrigin()
        onOpenChange?.(open)
      }}
    />
  )
}

/** ContextMenu opens on a right click or a long press. Offer the same actions elsewhere too. */
export const ContextMenu = Object.assign(ContextMenuRoot, {
  Trigger: C.Trigger,
  Content: ContextMenuContent,
  Item: ContextMenuItem,
  Separator: ({ className }: { className?: string }) => <C.Separator className={cn('-mx-1 my-1 h-px bg-default', className)} />,
})

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Menu: ComponentTheme<React.ComponentProps<'div'>, 'root'>
  }
}
