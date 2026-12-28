import * as React from 'react'
import { ChevronDown, Ellipsis, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react'
import { Badge } from '../components/badge.js'
import { Button, IconButton } from '../components/button.js'
import { Drawer, DrawerContent } from '../components/drawer.js'
import { renderIcon } from '../components/feedback.js'
import { KbdCombo } from '../components/kbd.js'
import { Tooltip } from '../components/tooltip.js'
import { cn } from '../core/cn.js'
import { installKeyboardVars } from '../core/keyboard.js'
import { useLayoutMode } from '../core/platform.js'
import { installShortcuts, openShortcutsHelp, register, useShortcut } from '../core/shortcuts.js'
import { isActive, NavLink, useNavigation } from '../navigation/adapter.js'
import { useAppInfo } from '../navigation/app-info.js'
import { CommandPalette } from '../navigation/command-palette.js'
import { flatNavigation, visibleNavigation, type NavGroup, type NavItem, type Navigation } from '../navigation/items.js'
import { settingsPaletteEntries, type SettingsRegistry } from '../settings/registry.js'
import { openPalette, togglePalette, usePaletteEntries, type PaletteEntry, type PaletteProvider } from '../navigation/palette.js'
import { ShortcutsHelp } from '../navigation/shortcuts-help.js'
import { usePermissions } from '../permissions/index.js'
import { createPreferences, usePreferenceKey, usePreferences } from '../preferences/index.js'
import { useComponentProps, useParts, type Customizable, type PartRenderer } from '../theme/parts.js'
import { SidebarContext, useSidebar, type SidebarState } from './shell-context.js'

export type ShellPart =
  | 'root'
  | 'skipLink'
  | 'sidebar'
  | 'sidebarHeader'
  | 'sidebarSearch'
  | 'sidebarNav'
  | 'sidebarFooter'
  | 'navGroup'
  | 'navGroupLabel'
  | 'navItem'
  | 'navItemIcon'
  | 'navItemLabel'
  | 'navItemBadge'
  | 'header'
  | 'secondarySidebar'
  | 'main'
  | 'aside'
  | 'footer'
  | 'tabBar'

type Custom = Customizable<ShellPart, SidebarState>
const PartsContext = React.createContext<Custom>({})

function useShellParts(own?: { className?: string }): PartRenderer<ShellPart> {
  const custom = React.useContext(PartsContext)
  return useParts<ShellPart, SidebarState>('AppShell', { ...custom, ...own }, React.useContext(SidebarContext))
}

export interface ShellRootProps extends Custom {
  children: React.ReactNode
  /** Icons only: always, never, or `auto` (on tablets, and when the user folds it). */
  sidebar?: 'auto' | 'rail' | 'full'
  collapsed?: boolean
  defaultCollapsed?: boolean
  onCollapsedChange?: (collapsed: boolean) => void
  /** The user may fold the sidebar (default true). */
  collapsible?: boolean
  className?: string
  style?: React.CSSProperties
}

/**
 * The frame: a grid with places for Sidebar, Header, SecondarySidebar, Main,
 * Aside and Footer. Put in what you need, in any order; what is absent takes
 * no room.
 */
export function ShellRoot(given: ShellRootProps) {
  const { children, sidebar = 'auto', collapsed: controlled, defaultCollapsed = false, onCollapsedChange, collapsible = true, classNames, styles, slots, slotProps, className, style } = useComponentProps('AppShell', given as AppShellProps) as ShellRootProps
  const mode = useLayoutMode()
  const key = usePreferenceKey('shell')
  const store = React.useMemo(() => createPreferences({ key, version: 1, defaults: { collapsed: defaultCollapsed } }), [key, defaultCollapsed])
  const saved = usePreferences(store, (s) => s.collapsed)
  const [drawerOpen, setDrawerOpen] = React.useState(false)
  const chosen = controlled ?? saved
  const canToggle = collapsible && sidebar === 'auto' && mode === 'desktop'
  const collapsed = sidebar === 'rail' || (sidebar === 'auto' && (mode === 'rail' || (mode === 'desktop' && chosen)))
  const state = React.useMemo<SidebarState>(() => {
    const setCollapsed = (v: boolean) => {
      if (controlled === undefined) store.set({ collapsed: v })
      onCollapsedChange?.(v)
    }
    return { mode, collapsed, canToggle, setCollapsed, toggle: () => setCollapsed(!chosen), drawerOpen, setDrawerOpen }
  }, [mode, collapsed, canToggle, chosen, controlled, drawerOpen, onCollapsedChange, store])
  const custom = React.useMemo<Custom>(() => ({ classNames, styles, slots, slotProps }), [classNames, styles, slots, slotProps])
  const part = useParts<ShellPart, SidebarState>('AppShell', { ...custom, className, style }, state)

  React.useEffect(installShortcuts, [])
  React.useEffect(installKeyboardVars, [])
  useShortcut('[', state.toggle, { description: 'Toggle sidebar', scope: 'General' }, canToggle)

  return (
    <SidebarContext.Provider value={state}>
      <PartsContext.Provider value={custom}>
        {part(
          'root',
          'div',
          {
            'data-shell': '',
            'data-mode': mode,
            'data-collapsed': collapsed || undefined,
            className:
              'grid min-h-dvh bg-canvas text-primary [grid-template-areas:"sidebar_header_header_header"_"sidebar_secondary_main_aside"_"sidebar_footer_footer_footer"] grid-cols-[auto_auto_minmax(0,1fr)_auto] grid-rows-[auto_1fr_auto] has-[>[data-part=header]]:[--shell-top:var(--topbar-height)]',
          },
          part('skipLink', 'a', { href: '#main', className: 'sr-only-focusable fixed top-2 left-2 z-[90] rounded-md bg-accent-solid px-3 py-1.5 text-[13px] font-medium text-on-accent' }, 'Skip to content'),
          children,
        )}
      </PartsContext.Provider>
    </SidebarContext.Provider>
  )
}

/** The application's logo, linking home. */
export function ShellBrand({ to = '/', className }: { to?: string; className?: string }) {
  const app = useAppInfo()
  const { collapsed, mode } = useSidebar()
  const icon = collapsed && mode !== 'mobile'
  return (
    <NavLink to={to} aria-label={`${app.name}, go to Home`} className={cn('flex min-w-0 items-center gap-2 rounded-md text-primary', className)}>
      {!icon && app.logoFull ? (
        app.logoFull
      ) : (
        <>
          {app.logo && (
            <span aria-hidden="true" className="flex shrink-0 [&_svg]:size-6">
              {app.logo}
            </span>
          )}
          {(!icon || !app.logo) && <span className="truncate text-[16px] leading-none font-semibold tracking-[-0.02em]">{icon ? app.name.slice(0, 1) : app.name}</span>}
        </>
      )}
    </NavLink>
  )
}

export function ShellSearch({ label = 'Search' }: { label?: string }) {
  const { collapsed, mode } = useSidebar()
  if (collapsed && mode !== 'mobile') return <IconButton label={label} shortcut="mod+k" icon={<Search />} variant="secondary" onClick={openPalette} tooltipSide="right" className="size-10" />
  return (
    <button
      type="button"
      onClick={openPalette}
      className="flex h-9 w-full items-center gap-2.5 rounded-md border border-default bg-surface pr-1.5 pl-2.5 text-[13px] text-muted transition-colors hover:border-strong hover:text-secondary"
    >
      <Search className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
      <span className="flex-1 text-left">{label}</span>
      <KbdCombo combo="mod+k" />
    </button>
  )
}

const itemActive = (path: string, i: NavItem) => isActive(path, i.to, i.exact ?? i.to === '/') || !!i.match?.some((m) => isActive(path, m))

function ItemBadge({ item, part }: { item: NavItem; part: PartRenderer<ShellPart> }) {
  if (item.badge === undefined || item.badge === null || item.badge === 0 || item.badge === false) return null
  return part('navItemBadge', Badge, { tone: item.badgeTone ?? 'accent', shape: 'count' }, item.badge)
}

function ShellNavItem({ item, collapsed, level = 0 }: { item: NavItem; collapsed: boolean; level?: number }) {
  const part = useShellParts()
  const path = useNavigation().usePathname()
  const active = itemActive(path, item)
  const within = active || !!item.items?.some((i) => itemActive(path, i))
  const link = part(
    'navItem',
    NavLink,
    {
      to: item.to,
      exact: item.exact ?? item.to === '/',
      'aria-label': collapsed ? item.label : undefined,
      'aria-disabled': item.disabled || undefined,
      ...(active ? { 'data-status': 'active', 'aria-current': 'page' } : {}),
      className: cn(
        'group relative flex items-center rounded-md text-[14px] font-medium text-nav transition-colors',
        'hover:bg-nav-hover hover:text-primary data-[status=active]:bg-nav-active data-[status=active]:text-nav-active-text',
        'aria-disabled:pointer-events-none aria-disabled:opacity-45',
        collapsed ? 'size-10 justify-center' : 'h-(--nav-item-height) gap-2.5 px-2.5 pointer-coarse:h-11',
        level > 0 && 'pl-9 text-[13px]',
      ),
    },
    item.icon ? part('navItemIcon', 'span', { className: 'flex shrink-0 text-muted transition-colors group-hover:text-secondary group-data-[status=active]:text-nav-active-icon', 'aria-hidden': true }, renderIcon(item.icon, { className: 'size-4' })) : null,
    collapsed ? null : part('navItemLabel', 'span', { className: 'min-w-0 flex-1 truncate' }, item.label),
    collapsed ? item.badge ? <span key="dot" aria-hidden="true" className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-sidebar" /> : null : <ItemBadge key="badge" item={item} part={part} />,
  )
  return (
    <li>
      {collapsed ? (
        <Tooltip content={item.label} shortcut={item.shortcut} side="right">
          {link}
        </Tooltip>
      ) : (
        link
      )}
      {!collapsed && within && !!item.items?.length && (
        <ul className="mt-px flex flex-col gap-px">
          {item.items.map((i) => (
            <ShellNavItem key={i.id} item={i} collapsed={false} level={level + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

function ShellNavGroup({ group, collapsed }: { group: NavGroup; collapsed: boolean }) {
  const part = useShellParts()
  const [open, setOpen] = React.useState(true)
  const id = React.useId()
  const list = (
    <ul id={id} aria-label={group.label} hidden={!open && !collapsed} className="flex flex-col gap-px">
      {group.items.map((i) => (
        <ShellNavItem key={i.id} item={i} collapsed={collapsed} />
      ))}
    </ul>
  )
  return part(
    'navGroup',
    'div',
    { className: cn('[&+&]:mt-4', collapsed && '[&+&]:mt-2 [&+&]:border-t [&+&]:border-sidebar-line [&+&]:pt-2') },
    group.label && !collapsed
      ? part(
          'navGroupLabel',
          'div',
          { className: 'mb-1 flex h-6 items-center justify-between gap-2 px-2.5 text-micro text-muted' },
          group.collapsible ? (
            <button key="b" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 rounded-xs hover:text-primary">
              {group.label}
              <ChevronDown className={cn('size-3 transition-transform', !open && '-rotate-90')} aria-hidden="true" />
            </button>
          ) : (
            <span key="l">{group.label}</span>
          ),
          group.action,
        )
      : null,
    list,
  )
}

/** The links of the navigation, for a sidebar of your own. */
export function ShellNavigation({ navigation, collapsed: given, label = 'Primary' }: { navigation: Navigation; collapsed?: boolean; label?: string }) {
  const { access } = usePermissions()
  const side = React.useContext(SidebarContext)
  const collapsed = given ?? (!!side?.collapsed && side.mode !== 'mobile')
  return (
    <nav aria-label={label}>
      {visibleNavigation(navigation, access).map((g) => (
        <ShellNavGroup key={g.id} group={g} collapsed={collapsed} />
      ))}
    </nav>
  )
}

export interface ShellSidebarProps {
  /** Above the search: default the brand and the button that folds the sidebar. */
  header?: React.ReactNode
  /** Between header and navigation: default the search. null leaves it out. */
  action?: React.ReactNode
  navigation?: Navigation
  /** Below the navigation, scrolling with it. */
  children?: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

/** The primary sidebar. Phones do not show it: see mobileNavigation. */
export function ShellSidebar({ header, action, navigation, children, footer, className }: ShellSidebarProps) {
  const { collapsed, canToggle, toggle, mode } = useSidebar()
  const part = useShellParts()
  if (mode === 'mobile') return null
  return part(
    'sidebar',
    'aside',
    {
      'aria-label': 'Sidebar',
      className: cn('sticky top-0 z-20 flex h-dvh shrink-0 flex-col self-start border-r border-sidebar-line bg-sidebar transition-[width] [grid-area:sidebar]', collapsed ? 'w-(--rail-width)' : 'w-(--sidebar-width)', className),
    },
    part(
      'sidebarHeader',
      'div',
      { className: cn('flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between gap-2 pr-2.5 pl-5') },
      header ?? (
        <>
          <ShellBrand />
          {canToggle && !collapsed && <IconButton label="Collapse sidebar" shortcut="[" icon={<PanelLeftClose />} size="icon-sm" onClick={toggle} tooltipSide="right" />}
        </>
      ),
    ),
    action === null ? null : part('sidebarSearch', 'div', { className: cn('shrink-0 pb-3', collapsed ? 'flex justify-center' : 'px-3') }, action ?? <ShellSearch />),
    part('sidebarNav', 'div', { className: cn('min-h-0 flex-1 overflow-y-auto', collapsed ? 'px-2.5' : 'px-3 pb-4') }, navigation ? <ShellNavigation navigation={navigation} /> : null, children),
    footer !== undefined || (canToggle && collapsed)
      ? part(
          'sidebarFooter',
          'div',
          { className: cn('shrink-0 border-t border-sidebar-line', collapsed ? 'flex flex-col items-center gap-1 py-2.5' : 'px-3 pt-2.5 pb-3') },
          canToggle && collapsed ? <IconButton key="expand" label="Expand sidebar" shortcut="[" icon={<PanelLeftOpen />} onClick={toggle} tooltipSide="right" /> : null,
          footer,
        )
      : null,
  )
}

/** A bar across the top, above the content. On phones it can hold the button for the navigation drawer. */
export function ShellHeader({ children, menuButton, className }: { children?: React.ReactNode; menuButton?: boolean; className?: string }) {
  const part = useShellParts()
  const { mode, setDrawerOpen } = useSidebar()
  return part(
    'header',
    'header',
    { className: cn('sticky top-0 z-30 flex min-h-(--topbar-height) items-center gap-3 border-b border-subtle bg-header px-4 pt-[env(safe-area-inset-top)] [grid-area:header]', className) },
    menuButton && mode === 'mobile' ? <IconButton key="menu" label="Open navigation" icon={<Menu />} onClick={() => setDrawerOpen(true)} tooltip={false} className="-ml-2" /> : null,
    children,
  )
}

export function ShellMain({ children, className, bottomBar }: { children: React.ReactNode; className?: string; /** Leaves room for the tab bar (default: on phones). */ bottomBar?: boolean }) {
  const part = useShellParts()
  const { mode } = useSidebar()
  const bar = bottomBar ?? mode === 'mobile'
  return part(
    'main',
    'main',
    { id: 'main', tabIndex: -1, 'data-bottom-bar': bar || undefined, className: cn('min-w-0 outline-none [grid-area:main]', bar ? 'pt-[env(safe-area-inset-top)] pb-[calc(var(--tabbar-height)+var(--shell-above-tabs,0px)+env(safe-area-inset-bottom)+16px)] has-[>[data-fill]]:pb-[calc(var(--tabbar-height)+var(--shell-above-tabs,0px)+env(safe-area-inset-bottom))] in-[[data-shell]:has(>[data-part=header])]:pt-0' : 'pb-12 has-[>[data-fill]]:pb-0', className) },
    children,
  )
}

/** A second column between the sidebar and the content, for filters, collections or a tree. Hidden on phones unless `mobile`. */
export function ShellSecondarySidebar({ children, label, mobile, className, style }: { children: React.ReactNode; label: string; mobile?: boolean; className?: string; style?: React.CSSProperties }) {
  const part = useShellParts()
  const { mode } = useSidebar()
  if (mode === 'mobile' && !mobile) return null
  return part('secondarySidebar', 'aside', { 'aria-label': label, style, className: cn('sticky top-(--shell-top,0px) h-[calc(100dvh-var(--shell-top,0px))] w-(--secondary-sidebar-width) self-start overflow-y-auto border-r border-sidebar-line bg-sidebar [grid-area:secondary]', className) }, children)
}

/** A column on the right, for an inspector or details. Hidden below the desktop width. */
export function ShellAside({ children, label, className, style }: { children: React.ReactNode; label: string; className?: string; style?: React.CSSProperties }) {
  const part = useShellParts()
  const { mode } = useSidebar()
  if (mode !== 'desktop') return null
  return part('aside', 'aside', { 'aria-label': label, style, className: cn('sticky top-(--shell-top,0px) h-[calc(100dvh-var(--shell-top,0px))] w-(--drawer-width) self-start overflow-y-auto border-l border-subtle bg-surface [grid-area:aside]', className) }, children)
}

export function ShellFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return useShellParts()('footer', 'footer', { className: cn('border-t border-subtle px-4 py-3 text-meta font-normal text-muted [grid-area:footer]', className) }, children)
}

/**
 * The navigation of phones, above the home indicator. More than five entries,
 * and those marked `secondary`, go behind "More", which opens the drawer.
 */
export function ShellTabBar({ navigation, above, max = 5 }: { navigation: Navigation; /** Something on top of the bar, such as a player. Set --shell-above-tabs to its height. */ above?: React.ReactNode; max?: number }) {
  const part = useShellParts()
  const { access } = usePermissions()
  const { mode, setDrawerOpen } = useSidebar()
  const path = useNavigation().usePathname()
  if (mode !== 'mobile') return null
  const all = visibleNavigation(navigation, access).flatMap((g) => g.items)
  const primary = all.filter((i) => !i.secondary)
  const overflow = primary.length > max || primary.length < all.length
  const shown = primary.slice(0, overflow ? Math.min(max - 1, primary.length) : max)
  const hidden = all.filter((i) => !shown.includes(i))
  const tab = 'group relative flex h-full w-full flex-col items-center justify-center gap-1 text-[10.5px] leading-3 font-medium text-muted transition-colors active:text-secondary data-[status=active]:text-accent-fg [&_svg]:size-[18px]'
  const mark = <span aria-hidden="true" className="absolute top-0 hidden h-0.5 w-7 rounded-b-full bg-accent group-data-[status=active]:block" />
  return (
    <div className="fixed inset-x-0 bottom-0 z-40" data-tsxui-covers="bottom">
      {above}
      {part(
        'tabBar',
        'nav',
        { 'aria-label': 'Primary', className: 'border-t border-sidebar-line bg-sidebar/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl' },
        <ul key="tabs" className="mx-auto flex h-(--tabbar-height) max-w-lg items-stretch">
          {shown.map((i) => {
            const active = itemActive(path, i)
            return (
              <li key={i.id} className="min-w-0 flex-1">
                <NavLink to={i.to} exact={i.exact ?? i.to === '/'} className={tab} {...(active ? { 'data-status': 'active', 'aria-current': 'page' as const } : {})}>
                  {mark}
                  <span className="relative">
                    {renderIcon(i.icon, {})}
                    {!!i.badge && <span className="absolute -top-1.5 left-3 rounded-full bg-accent-solid px-1 text-[9px] leading-[14px] text-on-accent">{i.badge}</span>}
                  </span>
                  <span className="max-w-full truncate px-0.5">{i.shortLabel ?? i.label}</span>
                </NavLink>
              </li>
            )
          })}
          {overflow && (
            <li className="min-w-0 flex-1">
              <button type="button" onClick={() => setDrawerOpen(true)} className={tab} data-status={hidden.some((i) => itemActive(path, i)) ? 'active' : undefined}>
                {mark}
                <Ellipsis strokeWidth={1.75} aria-hidden="true" />
                More
              </button>
            </li>
          )}
        </ul>,
      )}
    </div>
  )
}

/** The whole navigation as a drawer, for phones. It closes when the page changes. */
export function ShellDrawer({ navigation, footer }: { navigation: Navigation; footer?: React.ReactNode }) {
  const { mode, drawerOpen, setDrawerOpen } = useSidebar()
  const path = useNavigation().usePathname()
  const app = useAppInfo()
  React.useEffect(() => setDrawerOpen(false), [path, setDrawerOpen])
  return (
    <Drawer open={drawerOpen && mode === 'mobile'} onOpenChange={setDrawerOpen}>
      <DrawerContent title={app.name} footer={footer} classNames={{ footer: 'flex-row [&>*]:w-full' }}>
        <ShellNavigation navigation={navigation} collapsed={false} />
      </DrawerContent>
    </Drawer>
  )
}

/** ShellCommands registers the navigation with the palette and the shortcuts, and holds both dialogs. */
export function ShellCommands({ navigation = [], settings, palette = true }: { navigation?: Navigation; settings?: SettingsRegistry; palette?: boolean }) {
  const { access } = usePermissions()
  const { navigate } = useNavigation()
  const items = React.useMemo(() => flatNavigation(visibleNavigation(navigation, access)), [navigation, access])
  const entries = React.useMemo<PaletteEntry[]>(
    () => [
      ...items.map((n): PaletteEntry => ({ id: `nav.${n.id}`, group: 'Navigation', label: n.label, icon: n.icon, shortcut: n.shortcut, keywords: n.keywords, perform: (c) => c.navigate(n.to) })),
      { id: 'action.shortcuts', group: 'Actions', label: 'Keyboard shortcuts', shortcut: '?', keywords: ['help', 'keys'], perform: openShortcutsHelp },
    ],
    [items],
  )
  usePaletteEntries('shell', entries)
  const settingsEntries = React.useCallback<PaletteProvider>((env) => (settings ? settingsPaletteEntries(settings, env.access) : []), [settings])
  usePaletteEntries('settings', settingsEntries)
  useShortcut('mod+k', togglePalette, { description: 'Command palette', scope: 'General', allowInOverlay: true }, palette)
  useShortcut('?', openShortcutsHelp, { description: 'Keyboard shortcuts', scope: 'General' })
  React.useEffect(() => {
    const off = items.filter((n) => n.shortcut).map((n) => register(n.shortcut!, () => navigate(n.to), { description: `Go to ${n.label}`, scope: 'Navigation' }))
    return () => off.forEach((f) => f())
  }, [items, navigate])
  return (
    <>
      {palette && <CommandPalette />}
      <ShortcutsHelp />
    </>
  )
}

export interface AppShellProps extends Omit<ShellRootProps, 'children'> {
  navigation: Navigation
  children: React.ReactNode
  /** Replaces the brand at the top of the sidebar. */
  sidebarHeader?: React.ReactNode
  /** Replaces the search below it, for example with "New document". null leaves it out. */
  sidebarAction?: React.ReactNode
  /** Below the links. */
  sidebarContent?: React.ReactNode
  /** The end of the sidebar: usually the connection and the UserMenu. */
  sidebarFooter?: React.ReactNode
  /** A bar across the top. */
  header?: React.ReactNode
  secondarySidebar?: React.ReactNode
  aside?: React.ReactNode
  footer?: React.ReactNode
  /** Phones: a tab bar (default), only the drawer (give a header, which gets the button), or neither. */
  mobileNavigation?: 'tabs' | 'drawer' | 'none'
  /** On top of the tab bar. */
  aboveTabBar?: React.ReactNode
  /** The settings pages, for the command palette. */
  settings?: SettingsRegistry
  /** Command palette on ⌘K (default true). */
  palette?: boolean
}

/** The whole frame from props. For anything the props do not reach, compose the same parts yourself. */
function AppShellComplete(given: AppShellProps) {
  const p = useComponentProps('AppShell', given)
  const { navigation, settings, children, sidebarHeader, sidebarAction, sidebarContent, sidebarFooter, header, secondarySidebar, aside, footer, mobileNavigation = 'tabs', aboveTabBar, palette = true, ...root } = p
  return (
    <ShellRoot {...root}>
      <ShellSidebar navigation={navigation} header={sidebarHeader} action={sidebarAction ?? (palette && sidebarAction !== null ? undefined : null)} footer={sidebarFooter}>
        {sidebarContent}
      </ShellSidebar>
      {(header || mobileNavigation === 'drawer') && <ShellHeader menuButton={mobileNavigation === 'drawer'}>{header}</ShellHeader>}
      {secondarySidebar}
      <ShellMain bottomBar={mobileNavigation === 'tabs' ? undefined : false}>{children}</ShellMain>
      {aside}
      {footer && <ShellFooter>{footer}</ShellFooter>}
      {mobileNavigation === 'tabs' && <ShellTabBar navigation={navigation} above={aboveTabBar} />}
      {mobileNavigation !== 'none' && <ShellDrawer navigation={navigation} footer={sidebarFooter} />}
      <ShellCommands navigation={navigation} settings={settings} palette={palette} />
    </ShellRoot>
  )
}

/**
 * AppShell surrounds every page: a sidebar from 1024 px, an icon rail from
 * 768 px and a tab bar below. Use it with props, or compose AppShell.Root with
 * Sidebar, Header, SecondarySidebar, Main, Aside, Footer, TabBar and Commands.
 */
export const AppShell = Object.assign(AppShellComplete, {
  Root: ShellRoot,
  Sidebar: ShellSidebar,
  Brand: ShellBrand,
  Search: ShellSearch,
  Navigation: ShellNavigation,
  Header: ShellHeader,
  SecondarySidebar: ShellSecondarySidebar,
  Main: ShellMain,
  Aside: ShellAside,
  Footer: ShellFooter,
  TabBar: ShellTabBar,
  Drawer: ShellDrawer,
  Commands: ShellCommands,
})

/** A button that shows the navigation drawer, for a header of your own. */
export function NavigationButton({ children }: { children?: React.ReactNode }) {
  const { setDrawerOpen } = useSidebar()
  return (
    <Button variant="ghost" size="icon" aria-label="Open navigation" onClick={() => setDrawerOpen(true)}>
      {children ?? <Menu aria-hidden="true" />}
    </Button>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    AppShell: ComponentTheme<AppShellProps, ShellPart>
  }
}
