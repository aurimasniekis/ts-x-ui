import { render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { AccessProvider } from '../permissions/index.js'
import { createSettingsRegistry, SettingsLayout } from './index.js'

const registry = createSettingsRegistry({
  groups: [{ id: 'app', label: 'Application' }],
  pages: [
    { id: 'about', group: 'app', to: '/settings/about', label: 'About' },
    { id: 'users', group: 'app', to: '/settings/users', label: 'Users', permission: 'users:manage' },
    { id: 'mcp', group: 'app', to: '/settings/mcp', label: 'MCP', feature: 'mcp' },
  ],
})
const at = (path: string) => {
  window.history.pushState({}, '', path)
  render(
    <AccessProvider value={{ grants: [], features: { mcp: false } }}>
      <SettingsLayout registry={registry}>the page</SettingsLayout>
    </AccessProvider>,
  )
}
afterEach(() => window.history.pushState({}, '', '/'))

it('shows a page somebody may open, and lists only those', () => {
  at('/settings/about')
  expect(screen.getByText('the page')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
})
it.each(['/settings/users', '/settings/mcp'])('does not show %s without its permission or feature', (path) => {
  at(path)
  expect(screen.queryByText('the page')).not.toBeInTheDocument()
  expect(screen.getByText('You may not open this page')).toBeInTheDocument()
})
it('leaves pages it does not know to the router', () => {
  at('/settings/other')
  expect(screen.getByText('the page')).toBeInTheDocument()
})
