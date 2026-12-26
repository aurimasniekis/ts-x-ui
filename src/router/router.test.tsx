import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { NavLink, UnsavedChangesGuard } from '../navigation/index.js'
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
