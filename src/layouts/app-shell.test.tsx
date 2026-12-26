import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppInfoProvider, NavigationProvider, visibleNavigation, type NavigationAdapter, type Navigation } from '../navigation/index.js'
import { AccessProvider } from '../permissions/index.js'
import { AppShell, SplitLayout } from './index.js'

let width = 1280
const media = window.matchMedia
beforeEach(() => {
  localStorage.clear()
  window.matchMedia = (q: string) => ({ ...media(q), matches: /max-width: 767/.test(q) ? width < 768 : /min-width: 1024/.test(q) ? width >= 1024 : false, addEventListener: () => {}, removeEventListener: () => {} }) as MediaQueryList
})
afterEach(() => {
  window.matchMedia = media
  width = 1280
})

const navigate = vi.fn()
const adapter: NavigationAdapter = { Link: ({ to, exact: _, ...p }) => <a href={to} {...p} />, navigate, usePathname: () => '/runs/1' } // eslint-disable-line jsx-a11y/anchor-has-content
const nav: Navigation = [
  { id: 'home', label: 'Home', to: '/', shortcut: 'g h' },
  { id: 'runs', label: 'Runs', to: '/runs', badge: 3 },
  { id: 'admin', label: 'Admin', items: [{ id: 'users', label: 'Users', to: '/users', permission: 'users:manage' }, { id: 'hooks', label: 'Hooks', to: '/hooks', feature: 'webhooks', secondary: true }] },
]
const shell = (props: Partial<React.ComponentProps<typeof AppShell>> = {}, grants = [{ object: '*', action: '*' }], features = {}) =>
  render(
    <AppInfoProvider app={{ name: 'Test' }}>
      <NavigationProvider adapter={adapter}>
        <AccessProvider value={{ grants, features }}>
          <AppShell navigation={nav} {...props}>
            content
          </AppShell>
        </AccessProvider>
      </NavigationProvider>
    </AppInfoProvider>,
  )

describe('AppShell', () => {
  it('shows what the user may open and marks the current page', () => {
    shell({}, [{ object: 'runs', action: 'read' }], { webhooks: false })
    const n = screen.getByRole('navigation', { name: 'Primary' })
    expect(within(n).getAllByRole('link').map((l) => l.textContent)).toEqual(['Home', 'Runs3'])
    expect(within(n).getByRole('link', { name: /Runs/ })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByText('Admin')).toBeNull()
  })
  it('folds, and remembers it', async () => {
    const { unmount } = shell()
    await userEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.getByRole('link', { name: 'Runs' })).toBeInTheDocument()
    unmount()
    shell()
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
  })
  it('has a tab bar with a drawer for the rest on phones', async () => {
    width = 390
    shell({ sidebarFooter: 'me' })
    const n = screen.getByRole('navigation', { name: 'Primary' })
    expect(within(n).queryByRole('link', { name: 'Hooks' })).toBeNull()
    await userEvent.click(within(n).getByRole('button', { name: 'More' }))
    const drawer = await screen.findByRole('dialog', { name: 'Test' })
    expect(within(drawer).getByRole('link', { name: 'Hooks' })).toBeInTheDocument()
    expect(within(drawer).getByText('me')).toBeInTheDocument()
  })
  it('takes shortcuts and palette entries from the navigation', async () => {
    shell()
    await userEvent.keyboard('gh')
    expect(navigate).toHaveBeenCalledWith('/')
    await userEvent.click(screen.getByRole('button', { name: /^Search/ }))
    await userEvent.type(await screen.findByPlaceholderText(/Jump to/), 'user')
    await userEvent.keyboard('{Enter}')
    expect(navigate).toHaveBeenLastCalledWith('/users')
  })
  it('can be composed and restyled', () => {
    render(
      <AppShell.Root classNames={{ sidebar: 'custom', navItem: ({ collapsed }) => (collapsed ? 'c' : 'open') }}>
        <AppShell.Sidebar header={<b>Brand</b>} action={null} navigation={nav} />
        <AppShell.Header>bar</AppShell.Header>
        <AppShell.SecondarySidebar label="Filters">filters</AppShell.SecondarySidebar>
        <AppShell.Main>main</AppShell.Main>
      </AppShell.Root>,
    )
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toHaveClass('custom')
    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass('open')
    expect(screen.getByRole('complementary', { name: 'Filters' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Search/ })).toBeNull()
  })
})

it('keeps loose items and groups in order', () => {
  expect(visibleNavigation(nav, { grants: [{ object: '*', action: '*' }] }).map((g) => g.items.map((i) => i.id))).toEqual([['home', 'runs'], ['users', 'hooks']])
})

it('resizes a panel with the keyboard and saves it', async () => {
  const layout = <SplitLayout list="list" detail="detail" listLabel="List" detailLabel="Detail" saveAs="x" />
  const { unmount } = render(layout)
  const handle = screen.getByRole('separator', { name: 'Resize List' })
  handle.focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(handle).toHaveAttribute('aria-valuenow', '376')
  unmount()
  render(layout)
  expect(screen.getByRole('separator')).toHaveAttribute('aria-valuenow', '376')
})
