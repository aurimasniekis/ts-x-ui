import * as React from 'react'
import { ChevronRight, Lock } from 'lucide-react'
import { EmptyState, renderIcon } from '../components/feedback.js'
import { useIsMobile } from '../core/platform.js'
import { NavLink, useNavigation } from '../navigation/adapter.js'
import { meets, usePermissions } from '../permissions/index.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { SettingsContext } from './page.js'
import type { SettingsRegistry } from './registry.js'

export type SettingsNavPart = 'root' | 'group' | 'groupLabel' | 'link'

export interface SettingsNavProps extends Customizable<SettingsNavPart> {
  registry: SettingsRegistry
  /** Accessible name of the navigation. */
  label?: string
  className?: string
}

/** SettingsNav lists the pages the user may open, in groups. */
export function SettingsNav(given: SettingsNavProps) {
  const [custom, { registry, label = 'Settings' }] = splitParts(useComponentProps('SettingsNav', given))
  const part = useParts<SettingsNavPart, object>('SettingsNav', custom)
  const { access } = usePermissions()
  return part(
    'root',
    'nav',
    { 'aria-label': label, className: 'flex flex-col gap-5' },
    ...registry.visible(access).map(({ group, pages }) => (
      <React.Fragment key={group.id}>
        {part(
          'group',
          'div',
          { className: 'flex flex-col gap-px' },
          part('groupLabel', 'p', { className: 'px-2.5 pb-1 text-micro text-muted' }, group.label),
          ...pages.map((p) => (
            <React.Fragment key={p.id}>
              {part(
                'link',
                NavLink,
                { to: p.to, className: 'group flex h-(--control-md) items-center gap-2.5 rounded-md px-2.5 text-[14px] font-medium text-secondary transition-colors hover:bg-surface-hover hover:text-primary data-[status=active]:bg-surface-hover data-[status=active]:text-primary' },
                renderIcon(p.icon, { className: 'size-4 shrink-0 text-muted group-data-[status=active]:text-accent-fg' }),
                <span key="l" className="truncate">
                  {p.label}
                </span>,
              )}
            </React.Fragment>
          )),
        )}
      </React.Fragment>
    )),
  )
}

/** SettingsIndex is the list of settings on phones. `account` goes on top, usually a card with the UserMenu. */
export function SettingsIndex({ registry, title = 'Settings', account }: { registry: SettingsRegistry; title?: React.ReactNode; account?: React.ReactNode }) {
  const { access } = usePermissions()
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-large-title text-primary">{title}</h1>
      {account}
      {registry.visible(access).map(({ group, pages }) => (
        <section key={group.id} aria-label={group.label}>
          <h2 className="mb-2 px-1 text-micro text-muted">{group.label}</h2>
          <ul className="divide-y divide-subtle overflow-hidden rounded-lg border border-card-line bg-card">
            {pages.map((p) => (
              <li key={p.id}>
                <NavLink to={p.to} className="flex min-h-14 items-center gap-3 px-4 py-2.5 -outline-offset-2 hover:bg-surface-hover">
                  {renderIcon(p.icon, { className: 'size-5 shrink-0 text-muted' })}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] text-primary">{p.label}</span>
                    {p.description && <span className="block truncate text-meta font-normal text-muted">{p.description}</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                </NavLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export type SettingsLayoutPart = 'root' | 'aside' | 'content'

export interface SettingsLayoutProps extends Customizable<SettingsLayoutPart> {
  registry: SettingsRegistry
  /** Address of the settings themselves (default /settings): the list on phones; elsewhere it opens the first page. */
  basePath?: string
  title?: string
  /** On top of the list on phones. */
  account?: React.ReactNode
  /** Above and below the navigation. */
  navBefore?: React.ReactNode
  navAfter?: React.ReactNode
  /** Replaces the navigation. */
  nav?: React.ReactNode
  /** Replaces the list on phones. */
  index?: React.ReactNode
  /** Shown instead of a registered page whose permission or feature is missing. */
  forbidden?: React.ReactNode
  className?: string
  /** The open page: the router's outlet. */
  children?: React.ReactNode
}

/** SettingsLayout puts the navigation beside the open page. On phones the navigation is a page of its own. */
export function SettingsLayout(given: SettingsLayoutProps) {
  const [custom, { registry, basePath = '/settings', title = 'Settings', account, navBefore, navAfter, nav, index, forbidden, children }] = splitParts(useComponentProps('SettingsLayout', given))
  const part = useParts<SettingsLayoutPart, object>('SettingsLayout', custom)
  const { usePathname, navigate } = useNavigation()
  const { access } = usePermissions()
  const pathname = usePathname()
  const mobile = useIsMobile()
  const atBase = pathname.replace(/\/$/, '') === basePath.replace(/\/$/, '')
  const open = registry.find(pathname)
  const allowed = !open || meets(access, open)
  const first = registry.visible(access)[0]?.pages[0]?.to
  React.useEffect(() => {
    if (atBase && !mobile && first) navigate(first, { replace: true })
  }, [atBase, mobile, first, navigate])
  const context = React.useMemo(() => ({ basePath, title }), [basePath, title])
  return (
    <SettingsContext.Provider value={context}>
      {part(
        'root',
        'div',
        { className: 'mx-auto flex w-full max-w-(--page-width-wide) items-start justify-center gap-8 px-4 pt-4 pb-(--space-section) sm:px-6 md:pt-(--space-page-top) lg:gap-10 lg:px-(--space-page-x)' },
        part('aside', 'aside', { className: 'sticky top-[calc(var(--shell-top,0px)+1.5rem)] max-h-[calc(100dvh-var(--shell-top,0px)-3rem)] -m-1 box-content w-(--settings-nav-width) shrink-0 overflow-y-auto p-1 max-md:hidden' }, navBefore, nav ?? <SettingsNav key="nav" registry={registry} label={title} />, navAfter),
        part('content', 'div', { className: 'min-w-0 flex-1 md:max-w-[1080px]' }, atBase ? (mobile ? (index ?? <SettingsIndex key="index" registry={registry} title={title} account={account} />) : null) : allowed ? children : (forbidden ?? <EmptyState key="forbidden" icon={Lock} title="You may not open this page" description="Ask an administrator if you need it, or it is turned off on this server." />)),
      )}
    </SettingsContext.Provider>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    SettingsNav: ComponentTheme<SettingsNavProps, SettingsNavPart>
    SettingsLayout: ComponentTheme<SettingsLayoutProps, SettingsLayoutPart>
  }
}
