import * as React from 'react'
import { Accordion as A, Collapsible as C, Tabs as T, ToggleGroup as G } from 'radix-ui'
import { ChevronDown } from 'lucide-react'
import { cn } from '../core/cn.js'
import { useThemeClasses } from '../theme/parts.js'
import { Tooltip } from './tooltip.js'

/** The look of a tab, for links that act as tabs too. */
export const tabClass = cn(
  'relative -mb-px inline-flex h-9 items-center gap-2 border-b-2 border-transparent text-[13px] font-medium whitespace-nowrap text-muted transition-colors',
  'hover:text-primary data-[state=active]:border-accent data-[state=active]:text-primary data-[status=active]:border-accent data-[status=active]:text-primary [&_svg]:size-4',
)
export const tabListClass = 'no-scrollbar flex gap-4 overflow-x-auto border-b border-subtle'

export function TabsList({ className, ...props }: React.ComponentProps<typeof T.List>) {
  return <T.List className={cn(tabListClass, className)} {...props} />
}
export function TabsTrigger({ className, ...props }: React.ComponentProps<typeof T.Trigger>) {
  return <T.Trigger className={cn(tabClass, className)} {...props} />
}
export function TabsContent({ className, ...props }: React.ComponentProps<typeof T.Content>) {
  return <T.Content className={cn('pt-4 outline-none', className)} {...props} />
}

/** Tabs switch between views of the same thing. */
export const Tabs = Object.assign((props: React.ComponentProps<typeof T.Root>) => <T.Root {...props} />, { List: TabsList, Trigger: TabsTrigger, Content: TabsContent })

export interface SegmentedOption<V extends string> {
  value: V
  label: string
  icon?: React.ReactNode
  /** Shows only the icon; the label becomes the accessible name and tooltip. */
  iconOnly?: boolean
  disabled?: boolean
}

export interface SegmentedProps<V extends string> {
  value: V
  onValueChange: (v: V) => void
  options: readonly SegmentedOption<V>[]
  /** Accessible name of the group. */
  label: string
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
}

/** Segmented is a single choice in a row: layouts, periods, small filters. */
export function Segmented<V extends string>({ value, onValueChange, options, label, disabled, size = 'md', className }: SegmentedProps<V>) {
  const themed = useThemeClasses('Segmented', { size })
  return (
    <G.Root type="single" value={value} onValueChange={(v) => v && onValueChange(v as V)} aria-label={label} disabled={disabled} className={cn('inline-flex items-center gap-0.5 rounded-md border border-subtle bg-surface p-0.5', disabled && 'opacity-60', themed, className)}>
      {options.map((o) => {
        const item = (
          <G.Item
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            aria-label={o.iconOnly ? o.label : undefined}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-sm font-medium text-muted transition-colors',
              size === 'sm' ? 'h-6 px-2 text-micro' : 'h-7 px-2.5 text-meta',
              o.iconOnly && (size === 'sm' ? 'w-6 px-0' : 'w-7 px-0'),
              'hover:text-primary disabled:pointer-events-none data-[state=on]:bg-elevated data-[state=on]:text-primary data-[state=on]:shadow-[0_0_0_1px_var(--border-default)] [&_svg]:size-3.5 [&_svg]:shrink-0',
            )}
          >
            {o.icon}
            {!o.iconOnly && o.label}
          </G.Item>
        )
        return o.iconOnly ? (
          <Tooltip key={o.value} content={o.label}>
            {item}
          </Tooltip>
        ) : (
          item
        )
      })}
    </G.Root>
  )
}

/** Collapsible hides details behind a line of text. */
export function Collapsible({ title, children, defaultOpen, open, onOpenChange, className }: { title: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void; className?: string }) {
  return (
    <C.Root defaultOpen={defaultOpen} open={open} onOpenChange={onOpenChange} className={className}>
      <C.Trigger className="group flex min-h-8 w-full items-center gap-2 rounded-md text-left text-[13px] font-medium text-secondary hover:text-primary">
        <ChevronDown className="size-4 shrink-0 -rotate-90 text-muted transition-transform group-data-[state=open]:rotate-0" strokeWidth={1.75} aria-hidden="true" />
        <span className="min-w-0 flex-1">{title}</span>
      </C.Trigger>
      <C.Content className="pt-2 pl-6">{children}</C.Content>
    </C.Root>
  )
}

export interface AccordionItem {
  id: string
  title: React.ReactNode
  content: React.ReactNode
}

/** Accordion is a list of sections of which one, or several with `multiple`, are open. */
export function Accordion({ items, multiple, defaultOpen, className }: { items: AccordionItem[]; multiple?: boolean; defaultOpen?: string[]; className?: string }) {
  const body = items.map((i) => (
    <A.Item key={i.id} value={i.id} className="border-b border-subtle last:border-b-0">
      <A.Header>
        <A.Trigger className="group flex min-h-11 w-full items-center justify-between gap-3 px-(--space-card) text-left text-[13px] font-medium text-primary hover:bg-surface-hover">
          {i.title}
          <ChevronDown className="size-4 shrink-0 text-muted transition-transform group-data-[state=open]:rotate-180" strokeWidth={1.75} aria-hidden="true" />
        </A.Trigger>
      </A.Header>
      <A.Content className="px-(--space-card) pb-(--space-card) text-[13px] leading-5 text-secondary">{i.content}</A.Content>
    </A.Item>
  ))
  const classes = cn('overflow-hidden rounded-lg border border-card-line bg-card', className)
  if (multiple)
    return (
      <A.Root type="multiple" defaultValue={defaultOpen} className={classes}>
        {body}
      </A.Root>
    )
  return (
    <A.Root type="single" collapsible defaultValue={defaultOpen?.[0]} className={classes}>
      {body}
    </A.Root>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Segmented: ComponentTheme<SegmentedProps<string>, 'root'>
  }
}
