import * as React from 'react'
import { createLink, defaultParseSearch, useBlocker as useRouterBlocker, useRouter, useRouterState } from '@tanstack/react-router'
import { NotFoundPage, ServerErrorPage } from '../layouts/errors.js'
import { isActive, NavigationProvider, type NavigationAdapter, type NavLinkProps } from '../navigation/adapter.js'

/** The marks of a link, as the library decided them. */
type Marks = Pick<React.ComponentProps<'a'>, 'aria-current'> & { 'data-status'?: string }

// TanStack marks a link that matches the start of the address, and writes its
// marks over the ones passed in. So the anchor gets ours under another name.
const Anchor = createLink(({ marks, ...props }: React.ComponentProps<'a'> & { marks: Marks }) => {
  // eslint-disable-next-line jsx-a11y/anchor-has-content -- children come with the props
  return <a {...props} {...marks} />
}) as unknown as React.ComponentType<Record<string, unknown>>

const usePathname = () => useRouterState({ select: (s) => s.location.pathname })

const pickMarks = (props: object) => Object.fromEntries(Object.entries(props).filter(([name]) => name === 'data-status' || name === 'aria-current'))

function RouterLink({ to, exact, ...props }: NavLinkProps) {
  const active = isActive(usePathname(), to, exact)
  const [address = '', hash] = to.split('#')
  const [path, query] = address.split('?')
  const search = query ? defaultParseSearch(`?${query}`) : undefined
  // A caller that knows better, such as a navigation item with `match`, passes the marks itself.
  const marks: Marks = { 'data-status': active ? 'active' : undefined, 'aria-current': active ? 'page' : undefined, ...pickMarks(props) }
  return <Anchor to={path} search={search} hash={hash} activeProps={{}} {...props} marks={marks} />
}

function useBlocker(dirty: boolean) {
  const b = useRouterBlocker({ shouldBlockFn: () => dirty, enableBeforeUnload: dirty, disabled: !dirty, withResolver: true })
  return b.status === 'blocked' ? { blocked: true, proceed: b.proceed, reset: b.reset } : undefined
}

/** RouterNavigation lets the library's links, menus and pages use TanStack Router. Put it inside the router, in the root route. */
export function RouterNavigation({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const adapter = React.useMemo<NavigationAdapter>(() => ({ Link: RouterLink, usePathname, useBlocker, navigate: (to, o) => void router.navigate({ href: to, replace: o?.replace }) }), [router])
  return <NavigationProvider adapter={adapter}>{children}</NavigationProvider>
}

/**
 * searchParams makes a validateSearch from a parser per parameter. What a
 * parser refuses is dropped, so a hand-edited address never breaks a page.
 *
 *   validateSearch: searchParams({ q: asText, page: asNumber, sort: asOneOf(['name', 'created']) })
 */
export function searchParams<S extends Record<string, (v: unknown) => unknown>>(parsers: S) {
  return (raw: Record<string, unknown>): { [K in keyof S]?: Exclude<ReturnType<S[K]>, undefined> } => {
    const out: Record<string, unknown> = {}
    for (const [k, parse] of Object.entries(parsers)) {
      const v = parse(raw[k])
      if (v !== undefined) out[k] = v
    }
    return out as never
  }
}
export const asText = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? String(v) : undefined)
export const asNumber = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
export const asBoolean = (v: unknown): boolean | undefined => (v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined)
export const asOneOf =
  <const T extends string>(values: readonly T[]) =>
  (v: unknown): T | undefined =>
    values.find((x) => x === v)

/**
 * routerDefaults are options for createRouter that connect it to the library:
 *
 *   const router = createRouter({ ...routerDefaults, routeTree, context: { queryClient } })
 *
 * Preloads on intent, restores the scroll position, gives the library's links
 * the router, and shows the library's pages for errors and unknown addresses.
 */
export const routerDefaults = {
  InnerWrap: RouterNavigation,
  defaultPreload: 'intent' as const,
  // TanStack Query decides what is fresh.
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
  defaultNotFoundComponent: () => <NotFoundPage />,
  defaultErrorComponent: ({ error, reset }: { error: unknown; reset: () => void }) => <ServerErrorPage error={error} onRetry={reset} />,
}
