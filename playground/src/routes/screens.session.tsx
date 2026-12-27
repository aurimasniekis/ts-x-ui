import { createClient, createQueryClient, ApiProvider, useAppMutation, useClient } from '@aurimasniekis/ts-x-ui/api'
import { AuthGuard, AuthProvider } from '@aurimasniekis/ts-x-ui/auth'
import { serverSubmit, useAppForm } from '@aurimasniekis/ts-x-ui/forms'
import { Button } from '@aurimasniekis/ts-x-ui'
import { QueryClientProvider } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'

// A server of its own, whose one session can be ended.
let signedIn = true
const me = () => ({ authenticated: signedIn, limited: false, user: signedIn ? { id: 'u1', username: 'ada', name: 'Ada' } : null, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: signedIn ? 'in' : 'out', providers: [] })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const client = createClient({
  fetch: async (input) => {
    const path = String(input).replace('/api/v1', '')
    if (path === '/auth/login') signedIn = true
    if (path === '/auth/me' || path === '/auth/login') return json(me())
    if (path === '/features') return json({ name: 'ts-x-ui', version: '1', features: {} })
    return signedIn ? json({}) : json({ code: 'unauthenticated', detail: 'sign in or send an API token' }, 401)
  },
})
const queryClient = createQueryClient()

export const Route = createFileRoute('/screens/session')({
  component: () => (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <AuthProvider>
          <AuthGuard>
            <NoteForm />
          </AuthGuard>
        </AuthProvider>
      </ApiProvider>
    </QueryClientProvider>
  ),
})

/** A form that is sent after the session has ended, for the browser tests. */
function NoteForm() {
  const api = useClient()
  const save = useAppMutation({ mutationFn: (v: { title: string }) => api.request('/notes', { method: 'POST', body: v }) })
  const form = useAppForm({
    defaultValues: { title: '' },
    ...serverSubmit((v: { title: string }) => save.mutateAsync(v), ['title']),
  })
  return (
    <main className="flex max-w-sm flex-col gap-3 p-6">
      <Button onClick={() => (signedIn = false)}>End the session</Button>
      <form.AppForm>
        <form.FormRoot>
          <form.FormErrors />
          <form.AppField name="title">{(f) => <f.TextField label="Title" />}</form.AppField>
          <form.SubmitButton />
        </form.FormRoot>
      </form.AppForm>
    </main>
  )
}
