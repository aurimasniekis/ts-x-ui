import { ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { AuthProvider, goxAuth, type AuthAdapter } from '@aurimasniekis/ts-x-ui/auth'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { UsersPage, type User } from '@aurimasniekis/ts-x-ui/users'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

const user = (id: string, name: string): User => ({ id, username: id, display_name: name, roles: ['viewer'], disabled: false, has_password: true, two_factor_enabled: false, created_at: '2025-09-01T08:00:00Z' })
let users = [user('alice', 'Alice'), user('bob', 'Bob'), user('carol', 'Carol')]
const idOf = (url: URL) => url.pathname.split('/').pop()
mock('GET /access', () => ({ roles: [{ id: 'viewer', label: 'Viewer', description: 'Reads.', permissions: [] }], permissions: [] }))
mock('GET /users', () => ({ items: users }))
mock('GET /users/:id', (url) => users.find((u) => u.id === idOf(url)))
mock('PUT /users/:id', (url, init) => {
  users = users.map((u) => (u.id === idOf(url) ? { ...u, ...(JSON.parse(String(init?.body)) as Partial<User>) } : u))
  return users.find((u) => u.id === idOf(url))
})
mock('DELETE /users/:id', (url) => void (users = users.filter((u) => u.id !== idOf(url))))

// An adapter of its own, so the answers of the sign-in page's example stay as they are.
const me = { authenticated: true, limited: false, user: { id: 'me', username: 'me', name: 'Me' }, roles: ['admin'], permissions: [{ object: '*', action: '*' }], two_factor_enabled: false, has_password: true, csrf_token: 'x', providers: [] }
const adapter: AuthAdapter = { ...goxAuth(mockClient), me: async () => me, info: undefined }

/** The built-in users page. The browser tests follow the focus through its menus and dialogs. */
export const Route = createFileRoute('/screens/users')({
  component: () => (
    <ApiProvider client={mockClient}>
      <AuthProvider adapter={adapter}>
        <Page className="py-10">
          <UsersPage />
        </Page>
      </AuthProvider>
    </ApiProvider>
  ),
})
