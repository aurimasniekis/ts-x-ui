import * as React from 'react'

export interface NavLinkProps extends Omit<React.ComponentProps<'a'>, 'href'> {
  /** An address of the application, search included. */
  to: string
  /** Active only on exactly this address, not on the pages below it. */
  exact?: boolean
}

/**
 * How the library moves between pages. Components never import a router; they
 * use this. '@aurimasniekis/ts-x-ui/router' has the adapter for TanStack Router.
 * Link must set data-status="active" and aria-current="page" on active links.
 */
export interface NavigationAdapter {
  Link: React.ComponentType<NavLinkProps>
  navigate: (to: string, options?: { replace?: boolean }) => void
  /** The current path without search; a hook. */
  usePathname: () => string
  /** Holds navigation back while there are unsaved changes; a hook. Without it only closing the page asks. */
  useBlocker?: (dirty: boolean) => NavigationBlocker | undefined
}

export interface NavigationBlocker {
  /** Somebody wanted to leave: ask, then call one of the two. */
  blocked: boolean
  proceed: () => void
  reset: () => void
}

// A router's path is decoded and an address usually is not. A `%` that starts no character stays.
const plain = (path: string) =>
  path.replace(/(%(?!25)[\da-f]{2})+/gi, (run) => {
    try {
      return decodeURI(run)
    } catch {
      return run
    }
  }).replace(/\/$/, '') || '/'

/** isActive is true on the address and, unless `exact`, below it. */
export function isActive(pathname: string, to: string, exact?: boolean): boolean {
  const path = plain(to.split(/[?#]/)[0]!)
  const here = plain(pathname)
  return here === path || (!exact && path !== '/' && here.startsWith(`${path}/`))
}

const subscribe = (cb: () => void) => {
  window.addEventListener('popstate', cb)
  return () => window.removeEventListener('popstate', cb)
}
const usePathname = () => React.useSyncExternalStore(subscribe, () => window.location.pathname, () => '/')

function PlainLink({ to, exact, ...props }: NavLinkProps) {
  const active = isActive(usePathname(), to, exact)
  // eslint-disable-next-line jsx-a11y/anchor-has-content -- children come with the props
  return <a href={to} data-status={active ? 'active' : undefined} aria-current={active ? 'page' : undefined} {...props} />
}

/** Without a router: ordinary links that load the page. */
export const browserNavigation: NavigationAdapter = {
  Link: PlainLink,
  navigate: (to, o) => (o?.replace ? window.location.replace(to) : window.location.assign(to)),
  usePathname,
}

const Context = React.createContext<NavigationAdapter>(browserNavigation)
export const NavigationProvider = ({ adapter, children }: { adapter: NavigationAdapter; children: React.ReactNode }) => <Context.Provider value={adapter}>{children}</Context.Provider>
export const useNavigation = (): NavigationAdapter => React.useContext(Context)

/** NavLink is a link through the current adapter. */
export function NavLink(props: NavLinkProps) {
  const { Link } = useNavigation()
  return <Link {...props} />
}
