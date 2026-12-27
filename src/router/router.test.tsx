import { createBrowserHistory, createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '../layouts/index.js'
import { PageHeader } from '../layouts/page.js'
import { isActive, NavLink, UnsavedChangesGuard, type Navigation } from '../navigation/index.js'
import { routerDefaults } from './index.js'

function app(dirty: boolean) {
  const root = createRootRoute({ component: () => <Outlet /> })
  const page = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component })
  const router = createRouter({
    ...routerDefaults,
    routeTree: root.addChildren([
      page('/', () => (
        <>
          <UnsavedChangesGuard when={dirty} />
          <NavLink to="/b?x=1#part">Go</NavLink>
        </>
      )),
      page('/b', () => <h1>Second</h1>),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router as never} />)
  return router
}

it('splits an address into path, search and hash', async () => {
  const router = app(false)
  await userEvent.click(await screen.findByRole('link', { name: 'Go' }))
  await screen.findByText('Second')
  expect(router.state.location).toMatchObject({ pathname: '/b', search: { x: 1 }, hash: 'part' })
})

it('asks before unsaved changes are left', async () => {
  const router = app(true)
  await userEvent.click(await screen.findByRole('link', { name: 'Go' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Stay' }))
  expect(router.state.location.pathname).toBe('/')
  await userEvent.click(screen.getByRole('link', { name: 'Go' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Leave' }))
  await screen.findByText('Second')
})

// Scroll restoration calls it; jsdom only says that it cannot.
window.scrollTo = () => {}

describe('"Stay" after the browser\'s Back', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState(null, '', '/')
  })

  /** A form with unsaved changes, opened from another page, in the browser's own history. */
  async function form() {
    window.history.replaceState(null, '', '/')
    const root = createRootRoute({ component: () => <Outlet /> })
    const page = (path: string, component: () => React.ReactNode) => createRoute({ getParentRoute: () => root, path, component })
    const history = createBrowserHistory()
    const router = createRouter({
      ...routerDefaults,
      routeTree: root.addChildren([
        page('/', () => <NavLink to="/form">Edit</NavLink>),
        page('/form', () => (
          <>
            <UnsavedChangesGuard when />
            <input aria-label="Name" />
          </>
        )),
      ]),
      history,
    })
    const view = render(<RouterProvider router={router as never} />)
    await userEvent.click(await screen.findByRole('link', { name: 'Edit' }))
    const field = await screen.findByRole('textbox', { name: 'Name' })
    field.focus()
    const state: unknown = window.history.state
    return {
      field,
      // A browser brings the address back before the dialog has closed. jsdom is often slower, and then
      // the focus comes back without the fix too. So this `go` restores the form's entry at once.
      restoreAtOnce: () =>
        vi.spyOn(window.history, 'go').mockImplementation(() => {
          // The browser's own method: the history's patched one would count this as a navigation.
          History.prototype.replaceState.call(window.history, state, '', '/form')
          window.dispatchEvent(new PopStateEvent('popstate', { state }))
        }),
      done: () => {
        view.unmount()
        history.destroy()
      },
    }
  }

  const back = () => act(() => window.history.back())
  const closed = () => waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  const stay = [
    ['the button', () => userEvent.click(screen.getByRole('button', { name: 'Stay' }))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ] as const

  it.each(stay)('returns the focus to the field, without scrolling (%s)', async (_, answer) => {
    const { field, restoreAtOnce, done } = await form()
    await back()
    await screen.findByRole('alertdialog')
    expect(location.pathname).toBe('/')
    const focus = vi.spyOn(field, 'focus')
    const go = restoreAtOnce()
    await answer()
    await closed()
    expect(go).toHaveBeenCalledWith(1)
    await waitFor(() => expect(location.pathname).toBe('/form'))
    await waitFor(() => expect(document.activeElement).toBe(field))
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
    done()
  })
})

/** A router with real pages, and `links` outside them so they stay while the address changes. */
async function site(links: React.ReactNode) {
  const root = createRootRoute({
    component: () => (
      <>
        {links}
        <Outlet />
      </>
    ),
  })
  const pages = ['/', '/guide', '/guide/timeline', '/guide/$name', '/guide/$name/more', '/guidebook', '/other'].map((path) => createRoute({ getParentRoute: () => root, path, component: () => null }))
  const router = createRouter({ ...routerDefaults, routeTree: root.addChildren(pages), history: createMemoryHistory({ initialEntries: ['/'] }) })
  render(<RouterProvider router={router as never} />)
  await screen.findAllByRole('link')
  return (href: string) => act(() => router.navigate({ href }))
}

/** The names of the marked links. Both marks have to say the same. */
function marked(within_: HTMLElement = document.body) {
  return within(within_)
    .getAllByRole('link')
    .filter((link) => {
      const status = link.getAttribute('data-status')
      const current = link.getAttribute('aria-current')
      expect([status, current], link.textContent!).toEqual(status ? ['active', 'page'] : [null, null])
      return status
    })
    .map((link) => link.getAttribute('aria-label') ?? link.textContent)
}

describe('which links are marked', () => {
  const on = ['Guide', 'Guide exactly', 'With search', 'With hash']
  const below = ['Guide', 'With search', 'With hash', 'Timeline']
  it.each([
    ['/', ['Home']],
    ['/guide', on],
    ['/guide?tab=a', on],
    ['/guide?tab=b', on],
    ['/guide#part', on],
    ['/guide/timeline', below],
    ['/guide/timeline?tab=a#part', below],
    ['/guidebook', []],
    ['/other?tab=a', []],
  ])('on %s', async (address, expected) => {
    const go = await site(
      <>
        <NavLink to="/">Home</NavLink>
        <NavLink to="/guide">Guide</NavLink>
        <NavLink to="/guide" exact>
          Guide exactly
        </NavLink>
        <NavLink to="/guide?tab=a">With search</NavLink>
        <NavLink to="/guide#part">With hash</NavLink>
        <NavLink to="/guide/timeline" exact>
          Timeline
        </NavLink>
      </>,
    )
    await go(address)
    expect(marked()).toEqual(expected)
  })
})

it('leaves an aria-current of the caller on a link to this page', async () => {
  const go = await site(
    <>
      <NavLink to="/guide?item=1" aria-current={undefined}>
        One
      </NavLink>
      <NavLink to="/guide?item=2" aria-current="true">
        Two
      </NavLink>
    </>,
  )
  await go('/guide?item=2')
  expect(screen.getByRole('link', { name: 'One' })).not.toHaveAttribute('aria-current')
  expect(screen.getByRole('link', { name: 'Two' })).toHaveAttribute('aria-current', 'true')
})

describe('the navigation of the shell', () => {
  const navigation: Navigation = [
    { id: 'home', label: 'Home', to: '/' },
    { id: 'guide', label: 'Guide', to: '/guide', exact: true, match: ['/other'] },
    { id: 'books', label: 'Books', to: '/guidebook' },
  ]
  const media = window.matchMedia
  afterEach(() => {
    window.matchMedia = media
  })

  it.each(['sidebar', 'tab bar'])('follows exact and match in the %s', async (place) => {
    if (place === 'tab bar') window.matchMedia = (q: string) => ({ ...media(q), matches: /max-width: 767/.test(q) }) as MediaQueryList
    const go = await site(
      <AppShell.Root>{place === 'sidebar' ? <AppShell.Sidebar header={null} action={null} navigation={navigation} /> : <AppShell.TabBar navigation={navigation} />}</AppShell.Root>,
    )
    const links = () => marked(screen.getByRole('navigation', { name: 'Primary' }))
    for (const [address, expected] of [
      ['/guide', ['Guide']],
      ['/guide/timeline', []],
      ['/other', ['Guide']],
      ['/guidebook', ['Books']],
      ['/', ['Home']],
    ] as const) {
      await go(address)
      expect(links(), address).toEqual(expected)
    }
  })
})

// The router's pathname is decoded, an address in `to` usually is not.
describe('addresses with encoded characters', () => {
  it.each([
    ['a%20b', 'a%20b'],
    ['caf%C3%A9', 'caf%C3%A9'],
    ['café', 'caf%C3%A9'],
    ['a%2Fb', 'a%2Fb'],
    ['100%25', '100%25'],
  ])('marks a link to %s', async (to, name) => {
    const go = await site(
      <>
        <NavLink to={`/guide/${to}`}>Page</NavLink>
        <NavLink to={`/guide/${to}`} exact>
          Page exactly
        </NavLink>
      </>,
    )
    await go(`/guide/${name}`)
    expect(marked()).toEqual(['Page', 'Page exactly'])
    await go(`/guide/${name}/more`)
    expect(marked()).toEqual(['Page'])
    await go('/guide/other')
    expect(marked()).toEqual([])
  })

  const navigation: Navigation = [
    { id: 'plain', label: 'Plain', to: '/guide/a%20b' },
    { id: 'matching', label: 'Matching', to: '/guide/caf%C3%A9', match: ['/guide/na%C3%AFve'] },
  ]

  it('marks sidebar items, by their address and by `match`', async () => {
    const go = await site(
      <AppShell.Root>
        <AppShell.Sidebar header={null} action={null} navigation={navigation} />
      </AppShell.Root>,
    )
    const links = () => marked(screen.getByRole('navigation', { name: 'Primary' }))
    for (const [address, expected] of [
      ['/guide/a%20b', ['Plain']],
      ['/guide/a%20b/more', ['Plain']],
      ['/guide/caf%C3%A9', ['Matching']],
      ['/guide/na%C3%AFve', ['Matching']],
      ['/guide/other', []],
    ] as const) {
      await go(address)
      expect(links(), address).toEqual(expected)
    }
  })

  it('does not take an encoded slash for an encoded percent sign', () => {
    expect(isActive('/guide/%2F', '/guide/%252F')).toBe(false)
  })

  it('leaves a malformed `%` as it is', () => {
    expect(isActive('/guide/100%', '/guide/100%')).toBe(true)
    expect(isActive('/guide/%E9', '/guide/%E9')).toBe(true)
    expect(isActive('/guide/%E9', '/guide/é')).toBe(false)
  })

  it('marks "More" in the tab bar for a page that is under it', async () => {
    const media = window.matchMedia
    window.matchMedia = (q: string) => ({ ...media(q), matches: /max-width: 767/.test(q) }) as MediaQueryList
    try {
      const go = await site(
        <AppShell.Root>
          <AppShell.TabBar
            navigation={[
              { id: 'home', label: 'Home', to: '/' },
              { id: 'hidden', label: 'Hidden', to: '/guide/a%20b', secondary: true },
            ]}
          />
        </AppShell.Root>,
      )
      await go('/guide/a%20b')
      expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute('data-status', 'active')
    } finally {
      window.matchMedia = media
    }
  })
})

describe('a child page', () => {
  it('marks only its own crumb, and no link back to a parent', async () => {
    const root = createRootRoute({ component: () => <Outlet /> })
    const router = createRouter({
      ...routerDefaults,
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: '/guide', component: () => <h1>Guide</h1> }),
        createRoute({
          getParentRoute: () => root,
          path: '/guide/timeline',
          component: () => <PageHeader title="Timeline" breadcrumbs={[{ label: 'Guide', to: '/guide' }, { label: 'Timeline' }]} back={{ to: '/guide', label: 'Guide' }} />,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ['/guide/timeline'] }),
    })
    render(<RouterProvider router={router as never} />)
    const crumbs = await screen.findByRole('navigation', { name: 'Breadcrumb' })
    expect(crumbs.querySelectorAll('[aria-current]')).toHaveLength(1)
    expect(within(crumbs).getByText('Timeline')).toHaveAttribute('aria-current', 'page')
    const guide = screen.getAllByRole('link', { name: 'Guide' })
    expect(guide).toHaveLength(2)
    for (const link of guide) expect(link).not.toHaveAttribute('aria-current')
  })
})
