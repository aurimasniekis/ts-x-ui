import { AuthProvider, goxAuth, LoginPage } from '@aurimasniekis/ts-x-ui/auth'
import { Heading, Text } from '@aurimasniekis/ts-x-ui'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

const signedOut = { authenticated: false, limited: false, user: null, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: 'x', providers: [{ id: 'company', label: 'Company account' }] }
mock('GET /auth/me', () => signedOut)
mock('GET /setup', () => ({ required: false }))
mock('GET /features', () => ({ features: {} }))
const adapter = goxAuth(mockClient)

export const Route = createFileRoute('/screens/login')({
  component: () => (
    <AuthProvider adapter={adapter}>
      <LoginPage
        title="Welcome to Harbour"
        description="Sign in to see your ships."
        classNames={{ card: 'border-0 bg-transparent p-0 shadow-none' }}
        left={
          <div className="flex h-full flex-col justify-end bg-linear-to-br from-accent-soft to-transparent p-10">
            <Heading level={2} size="title">
              Every ship, every port
            </Heading>
            <Text tone="secondary" className="mt-2">
              A panel of the application's own.
            </Text>
          </div>
        }
        footer="Trouble signing in? Ask the harbour master."
      />
    </AuthProvider>
  ),
})
