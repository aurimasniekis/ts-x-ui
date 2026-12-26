import * as React from 'react'
import { Slot } from 'radix-ui'
import { cva } from 'class-variance-authority'
import { cn } from '../core/cn.js'
import { useComponentProps, useThemeClasses } from '../theme/parts.js'
import { Spinner } from './spinner.js'
import { Tooltip } from './tooltip.js'

/** The looks of a Button. Add your own by augmenting this interface and giving the theme classes for it. */
export interface ButtonVariants {
  primary: true
  secondary: true
  ghost: true
  danger: true
  link: true
}
export interface ButtonSizes {
  sm: true
  md: true
  lg: true
  icon: true
  'icon-sm': true
}

export const buttonVariants = cva(
  [
    'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md border font-medium whitespace-nowrap select-none',
    'transition-[background-color,border-color,color,opacity]',
    'disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary: 'border-transparent bg-accent-solid text-on-accent hover:bg-accent-solid-hover',
        secondary: 'border-default bg-elevated text-primary hover:border-strong hover:bg-elevated-hover',
        ghost: 'border-transparent bg-transparent text-secondary hover:bg-surface-hover hover:text-primary data-[state=open]:bg-surface-hover data-[state=open]:text-primary',
        danger: 'border-danger/30 bg-danger-soft text-danger-fg hover:border-danger/50 hover:bg-danger/20',
        link: 'border-transparent bg-transparent text-accent-fg underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-(--control-sm) gap-1.5 px-2.5 text-meta [&_svg]:size-3.5',
        md: 'h-(--control-md) px-(--control-px) text-[13px] leading-5 pointer-coarse:h-10 [&_svg]:size-4',
        lg: 'h-(--control-lg) px-4 text-sm pointer-coarse:h-11 [&_svg]:size-4',
        icon: 'size-(--control-md) p-0 pointer-coarse:size-10 [&_svg]:size-4',
        'icon-sm': 'size-(--control-sm) p-0 pointer-coarse:size-9 [&_svg]:size-3.5',
      },
      block: { true: 'w-full' },
    },
    compoundVariants: [{ variant: 'link', className: 'h-auto px-0 pointer-coarse:h-auto' }],
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

export interface ButtonProps extends React.ComponentProps<'button'> {
  variant?: keyof ButtonVariants
  size?: keyof ButtonSizes
  /** Full width. */
  block?: boolean
  /** Renders the only child (a link, for example) with the look of a button. */
  asChild?: boolean
  /** Shows a spinner and refuses clicks. The width does not change. */
  loading?: boolean
}

/** Button: primary (one per view), secondary, ghost, danger or link. */
export function Button(props: ButtonProps) {
  const { className, variant = 'secondary', size = 'md', block, asChild, type, loading, disabled, children, ...rest } = useComponentProps('Button', props)
  const themed = useThemeClasses('Button', { variant, size, block })
  const classes = cn(buttonVariants({ variant, size, block }), themed, className)
  if (asChild)
    return (
      <Slot.Root className={classes} {...rest}>
        {children}
      </Slot.Root>
    )
  return (
    <button type={type ?? 'button'} disabled={disabled || loading} aria-busy={loading || undefined} className={classes} {...rest}>
      {loading ? (
        <>
          <span className="invisible inline-flex items-center gap-[inherit]">{children}</span>
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner className="text-current" size={14} />
          </span>
        </>
      ) : (
        children
      )}
    </button>
  )
}

export interface IconButtonProps extends Omit<ButtonProps, 'aria-label' | 'children' | 'size' | 'asChild'> {
  /** Accessible name; also shown as the tooltip. Required. */
  label: string
  icon: React.ReactNode
  /** Shown in the tooltip, such as "mod+k". */
  shortcut?: string
  size?: 'icon' | 'icon-sm'
  /** false leaves the tooltip out. */
  tooltip?: boolean
  tooltipSide?: 'top' | 'bottom' | 'left' | 'right'
}

/** IconButton is an icon-only button whose label is its accessible name and tooltip. */
export function IconButton(props: IconButtonProps) {
  const { label, icon, shortcut, variant = 'ghost', size = 'icon', tooltip = true, tooltipSide, ...rest } = useComponentProps('IconButton', props)
  const button = (
    <Button variant={variant} size={size} aria-label={label} {...rest}>
      {icon}
    </Button>
  )
  if (!tooltip) return button
  return (
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
      {button}
    </Tooltip>
  )
}

/** ButtonGroup joins buttons into one control. Give it a label. */
export function ButtonGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return <div role="group" className={cn('inline-flex [&>*]:rounded-none [&>*:first-child]:rounded-l-md [&>*:last-child]:rounded-r-md [&>*:not(:first-child)]:-ml-px [&>*:focus-visible]:z-10 [&>*:hover]:z-10', className)} {...props} />
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Button: ComponentTheme<ButtonProps, 'root'>
    IconButton: ComponentTheme<IconButtonProps, 'root'>
  }
}
