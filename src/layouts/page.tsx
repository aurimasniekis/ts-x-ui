import * as React from 'react'
import { ChevronLeft, Search } from 'lucide-react'
import { IconButton } from '../components/button.js'
import { renderIcon, type IconLike } from '../components/feedback.js'
import { Container } from '../components/layout.js'
import { cn } from '../core/cn.js'
import { useIsMobile } from '../core/platform.js'
import { NavLink } from '../navigation/adapter.js'
import { useDocumentTitle } from '../navigation/app-info.js'
import { Breadcrumbs, type Crumb } from '../navigation/breadcrumbs.js'
import { openPalette } from '../navigation/palette.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { SidebarContext } from './shell-context.js'

export type PageHeaderPart = 'root' | 'breadcrumbs' | 'icon' | 'title' | 'eyebrow' | 'description' | 'actions' | 'tabs'

export interface PageHeaderProps extends Customizable<PageHeaderPart> {
  /** Also the title of the document. */
  title: string
  /** Shown instead of the plain title. */
  heading?: React.ReactNode
  icon?: IconLike
  /** One line under the title. */
  description?: React.ReactNode
  /** A small line above the description, such as a status. */
  eyebrow?: React.ReactNode
  /** The right side: filters and the primary action. */
  actions?: React.ReactNode
  breadcrumbs?: readonly Crumb[]
  /** A back link on phones, from a detail to its list. */
  back?: { to: string; label: string }
  /** Below everything, such as a row of tabs. */
  tabs?: React.ReactNode
  /** The button for the command palette on phones (default true inside an AppShell). */
  search?: boolean
  className?: string
  style?: React.CSSProperties
}

/**
 * PageHeader is the title of a page with its description and actions. On
 * phones the title is large and turns into a compact bar when it scrolls away.
 */
export function PageHeader(given: PageHeaderProps) {
  const [custom, { title, heading, icon, description, eyebrow, actions, breadcrumbs, back, tabs, search }] = splitParts(useComponentProps('PageHeader', given))
  const part = useParts<PageHeaderPart, object>('PageHeader', custom)
  const titleRef = React.useRef<HTMLHeadingElement>(null)
  const mobile = useIsMobile()
  const inShell = !!React.useContext(SidebarContext)
  useDocumentTitle(title)
  return part(
    'root',
    'header',
    { className: 'pt-4 pb-4 md:pt-(--space-page-top) md:pb-6' },
    mobile ? <CompactTitle key="compact" title={title} target={titleRef} /> : null,
    back ? (
      <NavLink key="back" to={back.to} className="mb-1 -ml-1.5 inline-flex h-9 items-center gap-0.5 rounded-md pr-2 text-[15px] text-accent-fg md:hidden">
        <ChevronLeft className="size-5" strokeWidth={2} aria-hidden="true" />
        {back.label}
      </NavLink>
    ) : null,
    breadcrumbs?.length ? part('breadcrumbs', Breadcrumbs, { items: breadcrumbs, className: cn('mb-2', back && 'max-md:hidden') }) : null,
    <div key="row" className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-center gap-3">
        {icon && part('icon', 'span', { className: 'hidden size-8 shrink-0 items-center justify-center rounded-md border border-subtle bg-surface text-accent-fg md:flex' }, renderIcon(icon, { className: 'size-4' }))}
        <div className="min-w-0">{part('title', 'h1', { ref: titleRef, className: 'truncate text-large-title text-primary md:text-title' }, heading ?? title)}</div>
      </div>
      {(actions || (mobile && !back && (search ?? inShell))) &&
        part('actions', 'div', { className: 'flex shrink-0 flex-wrap items-center gap-2' }, actions, mobile && !back && (search ?? inShell) ? <IconButton key="search" label="Search" icon={<Search />} onClick={openPalette} tooltip={false} /> : null)}
    </div>,
    eyebrow || description ? (
      <div key="text" className={cn('mt-1 md:mt-1.5', icon && 'md:pl-11')}>
        {eyebrow ? part('eyebrow', 'div', { className: 'mb-1 text-[13px] font-medium text-secondary' }, eyebrow) : null}
        {description ? part('description', 'div', { className: 'max-w-prose text-[13px] leading-5 text-muted' }, description) : null}
      </div>
    ) : null,
    tabs ? part('tabs', 'div', { className: 'mt-4' }, tabs) : null,
  )
}

/** The phone's collapsed title. It repeats the h1, so assistive technology does not see it. */
function CompactTitle({ title, target }: { title: string; target: React.RefObject<HTMLElement | null> }) {
  const [shown, setShown] = React.useState(false)
  const bar = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const el = target.current
    // A bar of the shell already keeps the top of the page.
    if (!el || typeof IntersectionObserver === 'undefined' || document.querySelector('[data-shell]:has(>[data-part=header])')) return
    const top = bar.current?.offsetHeight ?? 44
    const io = new IntersectionObserver(([e]) => setShown(!!e && !e.isIntersecting && e.boundingClientRect.top < top), { rootMargin: `-${top}px 0px 0px 0px` })
    io.observe(el)
    return () => io.disconnect()
  }, [target])
  return (
    <div ref={bar} aria-hidden="true" className={cn('fixed inset-x-0 top-0 z-30 border-b border-subtle bg-canvas/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150', shown ? 'opacity-100' : 'pointer-events-none opacity-0')}>
      <div className="flex h-(--compact-header-height) items-center justify-center px-14">
        <span className="truncate text-[15px] font-semibold text-primary">{title}</span>
      </div>
    </div>
  )
}

export interface PageProps extends React.ComponentProps<'div'> {
  /** For tables, editors and dashboards; otherwise the reading width. */
  wide?: boolean
}

function PageRoot(props: PageProps) {
  return <Container {...props} />
}

export interface PageSectionProps extends Omit<React.ComponentProps<'section'>, 'title'> {
  title?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
}

/** A titled part of a page. */
export function PageSection({ title, description, actions, className, children, ...props }: PageSectionProps) {
  const id = React.useId()
  return (
    <section aria-labelledby={title ? id : undefined} className={cn('mb-(--space-section) min-w-0', className)} {...props}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title && (
              <h2 id={id} className="text-item text-primary">
                {title}
              </h2>
            )}
            {description && <p className="mt-0.5 text-[13px] leading-5 text-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Page is the content column of a route. */
export const Page = Object.assign(PageRoot, { Header: PageHeader, Section: PageSection })

export interface ListLayoutProps {
  header: React.ReactNode
  /** One row above the list: search first, then filters. */
  toolbar?: React.ReactNode
  /** Filters beside the list from the desktop width on. */
  filters?: React.ReactNode
  children: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

/** A page around one list or table. */
export function ListLayout({ header, toolbar, filters, children, footer, className }: ListLayoutProps) {
  return (
    <Page wide className={className}>
      {header}
      <div className={cn(filters && 'gap-8 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]')}>
        {filters && <aside aria-label="Filters" className="mb-4 lg:sticky lg:top-[calc(var(--shell-top,0px)+1.5rem)] lg:self-start">{filters}</aside>}
        <div className="flex min-w-0 flex-col gap-3">
          {toolbar && <div className="flex flex-wrap items-center gap-2">{toolbar}</div>}
          {children}
          {footer}
        </div>
      </div>
    </Page>
  )
}

/** One thing: its content, with facts and related things in a column on the right that moves below on narrow screens. */
export function DetailLayout({ header, children, aside, wide = true, className }: { header: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode; wide?: boolean; className?: string }) {
  return (
    <Page wide={wide} className={className}>
      {header}
      <div className={cn('grid gap-(--space-section)', aside && 'xl:grid-cols-[minmax(0,1fr)_20rem]')}>
        <div className="min-w-0">{children}</div>
        {aside && <aside className="flex min-w-0 flex-col gap-(--space-form)">{aside}</aside>}
      </div>
    </Page>
  )
}

/** Metrics on top, then a grid of cards. Children choose their width with col-span classes. */
export function DashboardLayout({ header, metrics, children, className }: { header: React.ReactNode; metrics?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Page wide className={className}>
      {header}
      {metrics && <div className="mb-(--space-form) grid gap-(--space-form) [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">{metrics}</div>}
      <div className="grid gap-(--space-form) lg:grid-cols-2">{children}</div>
    </Page>
  )
}

/** A document that fills the screen: bar on top, the editor below, optionally with an inspector. */
export function EditorLayout({ toolbar, children, inspector, className }: { toolbar: React.ReactNode; children: React.ReactNode; inspector?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex h-[calc(100dvh-var(--shell-top,0px))] flex-col max-md:h-[calc(100dvh-var(--shell-top,0px)-var(--tabbar-height))]', className)}>
      <div className="flex min-h-(--topbar-height) shrink-0 flex-wrap items-center gap-2 border-b border-subtle px-4 py-2">{toolbar}</div>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto">{children}</div>
        {inspector && <aside className="w-80 shrink-0 overflow-y-auto border-l border-subtle bg-surface p-(--space-card) max-lg:hidden">{inspector}</aside>}
      </div>
    </div>
  )
}

/** The page around a sign-in form: centred, optionally with something beside it. */
export function AuthLayout({ children, logo, title, description, footer, side, background, className }: { children: React.ReactNode; logo?: React.ReactNode; title?: React.ReactNode; description?: React.ReactNode; footer?: React.ReactNode; /** Fills the left half from the desktop width on. */ side?: React.ReactNode; background?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('relative isolate grid min-h-dvh bg-canvas text-primary', side && 'lg:grid-cols-2', className)}>
      {background && (
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-hidden">
          {background}
        </div>
      )}
      {side && <div className="relative overflow-hidden border-r border-subtle bg-sidebar max-lg:hidden">{side}</div>}
      <main className="flex min-w-0 flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-(--dialog-width-sm)">
          {logo && <div className="mb-6 flex justify-center">{logo}</div>}
          {title && <h1 className="text-center text-title text-primary">{title}</h1>}
          {description && <p className="mt-1.5 text-center text-[13px] leading-5 text-muted">{description}</p>}
          <div className={cn((title || description) && 'mt-6')}>{children}</div>
          {footer && <div className="mt-6 text-center text-meta font-normal text-muted">{footer}</div>}
        </div>
      </main>
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    PageHeader: ComponentTheme<PageHeaderProps, PageHeaderPart>
  }
}
