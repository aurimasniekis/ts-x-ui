import * as React from 'react'
import { createLink, defaultParseSearch, useBlocker as useRouterBlocker, useRouter, useRouterState } from '@tanstack/react-router'
import { undoingTraversal } from '../core/return-focus.js'
import { NotFoundPage, ServerErrorPage } from '../layouts/errors.js'
import { isActive, NavigationProvider, type NavigationAdapter, type NavLinkProps } from '../navigation/adapter.js'

/** `own` is laid over what TanStack sets on an active link. */
const Anchor = createLink(({ own, ...props }: React.ComponentProps<'a'> & { own?: object }) => {
  // eslint-disable-next-line jsx-a11y/anchor-has-content -- children come with the props
  return <a {...props} {...own} />
}) as unknown as React.ComponentType<Record<string, unknown>>

const usePathname = () => useRouterState({ select: (s) => s.location.pathname })

function RouterLink({ to, exact, ...props }: NavLinkProps) {
  const active = isActive(usePathname(), to, exact)
  const [address = '', hash] = to.split('#')
  const [path, query] = address.split('?')
  const search = query ? defaultParseSearch(`?${query}`) : undefined
  // TanStack marks a link by its own rule, over the props given here. These options make it the rule of `isActive`.
  const activeOptions = { exact: !!exact, includeSearch: false }
  // As without a router, an `aria-current` of the caller stays, also an empty one.
  const own = 'aria-current' in props ? { 'aria-current': props['aria-current'] } : undefined
  return <Anchor own={own} to={path} search={search} hash={hash} activeOptions={activeOptions} activeProps={{}} data-status={active ? 'active' : undefined} aria-current={active ? 'page' : undefined} {...props} />
}

function useBlocker(dirty: boolean) {
  const b = useRouterBlocker({ shouldBlockFn: () => dirty, enableBeforeUnload: dirty, disabled: !dirty, withResolver: true })
  if (b.status !== 'blocked') return undefined
  // A dialog that has proceeded closes like one that stays, and calls reset too.
  const proceed = () => {
    proceeded.add(b.proceed)
    b.proceed()
  }
  const reset = () => {
    // A link is held back before the address changes, Back and Forward only after.
    if (b.action !== 'PUSH' && b.action !== 'REPLACE' && !proceeded.has(b.proceed)) undoingTraversal()
    b.reset()
  }
  return { blocked: true, proceed, reset }
}
const proceeded = new WeakSet<() => void>()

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
