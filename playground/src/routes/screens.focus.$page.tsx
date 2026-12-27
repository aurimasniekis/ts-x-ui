import { Button, ConfirmDialog, Input } from '@aurimasniekis/ts-x-ui'
import { ApiError, ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { AuthGuard, AuthProvider, goxAuth, type AuthAdapter } from '@aurimasniekis/ts-x-ui/auth'
import { useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import * as React from 'react'
import { mockClient } from '../mock'

// A sign-in that the browser tests can end. The request for what is not there stands for a refused one.
const me = { authenticated: true, limited: false, user: { id: 'me', username: 'me', name: 'Me' }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: 'x', providers: [] }
const adapter: AuthAdapter = { ...goxAuth(mockClient), me: async () => me, signIn: async () => me, info: undefined, isExpired: (e) => e instanceof ApiError && e.status === 404 }

/** Rows with plain buttons. The browser tests follow the focus when the page changes and when rows go. */
export const Route = createFileRoute('/screens/focus/$page')({ component: Screen })

function Screen() {
  const { page } = Route.useParams()
  if (page === 'session')
    return (
      <ApiProvider client={mockClient}>
        <AuthProvider adapter={adapter}>
          <AuthGuard>
            <Session />
          </AuthGuard>
        </AuthProvider>
      </ApiProvider>
    )
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 p-6">
      <h1>{page === 'list' ? 'Items' : page === 'next' ? 'Next items' : 'Archive'}</h1>
      {page === 'archive' ? <Button>Restore everything</Button> : <Items />}
    </main>
  )
}

function Items() {
  const navigate = useNavigate()
  const [rows, setRows] = React.useState(() => Array.from({ length: 40 }, (_, i) => `Item ${i + 1}`))
  const [asked, setAsked] = React.useState<{ action: 'Keep' | 'Archive' | 'Next'; row: string }>()
  // A change that somebody else made, as a live update brings it.
  React.useEffect(() => {
    const remove = (e: Event) => setRows((r) => r.filter((x) => x !== (e as CustomEvent<string>).detail))
    window.addEventListener('live-remove', remove)
    return () => window.removeEventListener('live-remove', remove)
  }, [])
  return (
    <>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <li key={row} className="flex items-center gap-2">
            <span className="flex-1">{row}</span>
            {(['Keep', 'Archive', 'Next'] as const).map((action) => (
              <Button key={action} aria-label={`${action} ${row}`} onClick={() => setAsked({ action, row })}>
                {action}
              </Button>
            ))}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(undefined)}
        title={`${asked?.action} ${asked?.row}?`}
        onConfirm={() => asked?.action !== 'Keep' && navigate({ to: '/screens/focus/$page', params: { page: asked?.action === 'Next' ? 'next' : 'archive' } })}
      />
    </>
  )
}

function Session() {
  const queries = useQueryClient()
  React.useEffect(() => {
    const end = () => void queries.fetchQuery({ queryKey: ['gone'], queryFn: () => mockClient.request('/gone'), retry: false, staleTime: 0 }).catch(() => {})
    window.addEventListener('session-ends', end)
    return () => window.removeEventListener('session-ends', end)
  }, [queries])
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 p-6">
      <h1>Notes</h1>
      <Input aria-label="Note" />
      {Array.from({ length: 60 }, (_, i) => (
        <p key={i}>Line {i + 1}</p>
      ))}
    </main>
  )
}
