import * as React from 'react'
import { ChevronLeft } from 'lucide-react'
import { cn } from '../core/cn.js'
import { NavLink } from '../navigation/adapter.js'
import { useDocumentTitle } from '../navigation/app-info.js'
import { sectionId } from './registry.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'

/** What SettingsLayout tells the pages inside it. */
export const SettingsContext = React.createContext<{ basePath: string; title: string } | undefined>(undefined)

export type SettingsPagePart = 'root' | 'back' | 'header' | 'title' | 'description' | 'actions' | 'content'

export interface SettingsPageProps extends Customizable<SettingsPagePart> {
  title: React.ReactNode
  description?: React.ReactNode
  /** Buttons beside the title. */
  actions?: React.ReactNode
  /** Between the header and the content. */
  before?: React.ReactNode
  after?: React.ReactNode
  /** Where the link back goes on phones; false leaves it out. SettingsLayout sets it. */
  back?: { to: string; label: string } | false
  className?: string
  children?: React.ReactNode
}

/** SettingsPage is one settings screen: a title, and sections below each other. On phones it links back to the list of settings. */
export function SettingsPage(given: SettingsPageProps) {
  const [custom, { title, description, actions, before, after, back, children }] = splitParts(useComponentProps('SettingsPage', given))
  const part = useParts<SettingsPagePart, object>('SettingsPage', custom)
  const layout = React.useContext(SettingsContext)
  useDocumentTitle(typeof title === 'string' ? title : undefined)
  const link = back === false ? undefined : (back ?? (layout && { to: layout.basePath, label: layout.title }))
  return part(
    'root',
    'div',
    { className: 'min-w-0' },
    link ? part('back', NavLink, { to: link.to, exact: true, className: '-ml-1 mb-2 inline-flex min-h-11 items-center gap-1 text-[13px] text-muted hover:text-primary md:hidden' }, <ChevronLeft key="i" className="size-4" aria-hidden="true" />, link.label) : null,
    part(
      'header',
      'header',
      { className: 'mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3' },
      <div key="text" className="min-w-0">
        {part('title', 'h1', { className: 'text-title text-primary' }, title)}
        {description ? part('description', 'p', { className: 'mt-1 max-w-prose text-[13px] leading-5 text-muted' }, description) : null}
      </div>,
      actions ? part('actions', 'div', { className: 'flex shrink-0 flex-wrap items-center gap-(--space-inline)' }, actions) : null,
    ),
    part('content', 'div', { className: 'flex flex-col gap-(--space-section)' }, before, children, after),
  )
}

/** A section of a built-in page: replaced by an element, wrapped by a function of the built-in one, or left out with null. */
export type SectionOverride = React.ReactNode | ((own: React.ReactNode) => React.ReactNode)

/** PageProps are what every built-in page takes. */
export interface PageProps<Section extends string = never> extends Partial<SettingsPageProps> {
  /**
   * Changes single sections by name:
   *
   *   <StoragePage sections={{ categories: <MyCleanup />, usage: (own) => <>{own}<Forecast /></> }} />
   */
  sections?: Partial<Record<Section, SectionOverride>>
}

/** SectionedPage is how built-in pages are made: named sections, which the caller's `page` props may replace. `children` of the caller replace all of them. */
export function SectionedPage<Section extends string>({ page, sections, ...defaults }: Omit<SettingsPageProps, 'children'> & { page: PageProps<Section>; sections: Record<Section, React.ReactNode> }) {
  const { sections: overrides, children, ...props } = page
  const set = Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined))
  return (
    <SettingsPage {...defaults} {...set}>
      {children ??
        (Object.keys(sections) as Section[]).map((k) => {
          const o = overrides?.[k]
          return <React.Fragment key={k}>{o === undefined ? sections[k] : typeof o === 'function' ? o(sections[k]) : o}</React.Fragment>
        })}
    </SettingsPage>
  )
}

/**
 * holdInView scrolls to a section that the address names. The router looks for
 * it too, but often before its data arrived; and sections above it that load
 * later push it away. So it is held until the user does something, or 3 s.
 */
function holdInView(id: string) {
  const show = () => document.getElementById(id)?.scrollIntoView()
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
  const grown = new ResizeObserver(show)
  const stop = () => {
    clearTimeout(timer)
    grown.disconnect()
    events.forEach((e) => window.removeEventListener(e, stop, true))
  }
  const timer = setTimeout(stop, 3000)
  events.forEach((e) => window.addEventListener(e, stop, { capture: true, passive: true }))
  grown.observe(document.body)
  show()
  return stop
}

export type SettingsSectionPart = 'root' | 'header' | 'title' | 'description' | 'actions' | 'content'

export interface SettingsSectionProps extends Customizable<SettingsSectionPart> {
  title?: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  /** Without the card around the content, for lists and tables that bring their own. */
  bare?: boolean
  /** Its address behind the `#` (default: made from a title that is text). */
  id?: string
  className?: string
  children?: React.ReactNode
}

/** SettingsSection is a titled group; its content sits in a card unless `bare`. */
export function SettingsSection(given: SettingsSectionProps) {
  const [custom, { title, description, actions, bare, id: ownId, children }] = splitParts(useComponentProps('SettingsSection', given))
  const part = useParts<SettingsSectionPart, object>('SettingsSection', custom, {}, { bare })
  const heading = React.useId()
  const id = ownId ?? (typeof title === 'string' ? sectionId(title) || undefined : undefined)
  React.useEffect(() => {
    if (id && window.location.hash.slice(1) === encodeURIComponent(id)) return holdInView(id)
  }, [id])
  return part(
    'root',
    'section',
    { id, 'aria-labelledby': title ? heading : undefined, className: 'min-w-0 scroll-mt-[calc(var(--shell-top,0px)+1.5rem)]' },
    title || actions
      ? part(
          'header',
          'div',
          { className: 'mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2' },
          <div key="text" className="min-w-0">
            {title ? part('title', 'h2', { id: heading, className: 'text-section text-primary' }, title) : null}
            {description ? part('description', 'p', { className: 'mt-0.5 max-w-prose text-[13px] leading-5 text-muted' }, description) : null}
          </div>,
          actions ? part('actions', 'div', { className: 'flex shrink-0 flex-wrap items-center gap-(--space-inline)' }, actions) : null,
        )
      : null,
    part('content', 'div', { className: bare ? undefined : 'rounded-lg border border-card-line bg-card p-(--space-card)' }, children),
  )
}

export interface SettingsListProps extends Omit<React.ComponentProps<'ul'>, 'aria-label'> {
  label: string
}

/** SettingsList is a bordered list of SettingsRow, such as sessions; rows stack on phones. */
export function SettingsList({ label, className, ...props }: SettingsListProps) {
  return <ul aria-label={label} className={cn('divide-y divide-subtle overflow-hidden rounded-lg border border-card-line bg-card', className)} {...props} />
}

export type SettingsRowPart = 'root' | 'icon' | 'title' | 'description' | 'actions'

export interface SettingsRowProps extends Customizable<SettingsRowPart> {
  icon?: React.ReactNode
  title?: React.ReactNode
  /** Facts below the title; an array is separated by dots, and its falsy items are left out. */
  description?: React.ReactNode | readonly React.ReactNode[]
  actions?: React.ReactNode
  className?: string
  children?: React.ReactNode
}

/** SettingsRow is a row of a SettingsList: what it is on the left, what can be done on the right. */
export function SettingsRow(given: SettingsRowProps) {
  const [custom, { icon, title, description, actions, children }] = splitParts(useComponentProps('SettingsRow', given))
  const part = useParts<SettingsRowPart, object>('SettingsRow', custom)
  return part(
    'root',
    'li',
    { className: 'flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4' },
    title || description
      ? (
          <div key="text" className="flex min-w-0 flex-1 items-start gap-3">
            {icon ? part('icon', 'span', { 'aria-hidden': true, className: 'mt-0.5 shrink-0 text-muted [&_svg]:size-4' }, icon) : null}
            <div className="min-w-0 flex-1">
              {title ? part('title', 'div', { className: 'flex flex-wrap items-center gap-2 text-[13px] font-medium text-primary' }, title) : null}
              {description ? part('description', 'div', { className: 'mt-0.5 text-meta font-normal text-muted' }, Array.isArray(description) ? <Facts items={description} /> : (description as React.ReactNode)) : null}
            </div>
          </div>
        )
      : null,
    children,
    actions ? part('actions', 'div', { className: 'flex shrink-0 flex-wrap items-center gap-(--space-inline)' }, actions) : null,
  )
}

/** Facts is a line of short facts separated by dots. */
export function Facts({ items, className }: { items: readonly React.ReactNode[]; className?: string }) {
  const parts = items.filter(Boolean)
  return (
    <span className={cn('flex flex-wrap items-center gap-x-1.5', className)}>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span aria-hidden="true">·</span>}
          <span className="min-w-0 break-words">{p}</span>
        </React.Fragment>
      ))}
    </span>
  )
}

export type SettingsDangerZoneProps = Omit<SettingsSectionProps, 'bare'>

/** SettingsDangerZone holds actions that cannot be undone. Put SettingsDangerAction or your own content inside. */
export function SettingsDangerZone({ title = 'Danger zone', children, ...props }: SettingsDangerZoneProps) {
  return (
    <SettingsSection title={title} bare {...props}>
      <div className="divide-y divide-danger/20 rounded-lg border border-danger/30 bg-card">{children}</div>
    </SettingsSection>
  )
}

/** SettingsDangerAction is one action of the danger zone: what it does, and its button. */
export function SettingsDangerAction({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 p-(--space-card) sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-primary">{title}</p>
        {description && <p className="mt-0.5 text-meta font-normal text-muted">{description}</p>}
      </div>
      <div className="flex shrink-0 gap-(--space-inline)">{children}</div>
    </div>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    SettingsPage: ComponentTheme<SettingsPageProps, SettingsPagePart>
    SettingsSection: ComponentTheme<SettingsSectionProps, SettingsSectionPart>
    SettingsRow: ComponentTheme<SettingsRowProps, SettingsRowPart>
  }
}
