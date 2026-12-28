import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../api/client.js'
import { Button } from '../components/button.js'
import { Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { Field } from '../components/field.js'
import { Input } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { useStore } from '../core/store.js'
import { secondFactorProof } from './adapter.js'
import { PageSessionContext } from './page.js'
import { displayName, useAuth } from './context.js'
import { LoginForm, useLoginForm } from './login-form.js'
import type { ReauthKind } from './reauth.js'

export interface ReauthDialogProps {
  title?: React.ReactNode
  description?: React.ReactNode
}

/** ReauthDialog asks for the password or the second factor before a sensitive change, which is then repeated. AuthProvider includes one. */
export function ReauthDialog({ title = 'Confirm it is you', description = 'This change needs a recent sign-in. The confirmation is valid for a few minutes.' }: ReauthDialogProps) {
  const pending = useStore(useAuth().reauth.store)
  return (
    <Dialog open={!!pending} onOpenChange={(o) => !o && pending?.settle(false)}>
      <DialogContent title={title} description={description} size="sm">
        {pending && <ReauthForm key={pending.kind} kind={pending.kind} settle={pending.settle} />}
      </DialogContent>
    </Dialog>
  )
}

const here = () => window.location.pathname + window.location.search

/** ReauthForm is the content of ReauthDialog, for a dialog of your own. */
export function ReauthForm({ kind, settle }: { kind: ReauthKind; settle: (ok: boolean) => void }) {
  const { adapter, me, store } = useAuth()
  const [value, setValue] = React.useState('')
  const [error, setError] = React.useState<string>()
  const [busy, setBusy] = React.useState(false)
  const watch = useWatchSend()
  const provider = me?.providers?.[0]

  if (kind === 'password' && me && !me.has_password)
    return (
      <>
        <p className="text-[13px] leading-5 text-secondary">Your account has no password. Sign in again with {provider?.label ?? 'your identity provider'}, then repeat the change.</p>
        <DialogFooter>
          <Button onClick={() => settle(false)}>Cancel</Button>
          {provider && (
            <Button asChild variant="primary">
              <a href={adapter.ssoHref(provider.id, { next: here(), reauth: true })}>Continue with {provider.label}</a>
            </Button>
          )}
        </DialogFooter>
      </>
    )

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!value || busy) return
    const refused = watch(e.currentTarget as HTMLFormElement)
    setBusy(true)
    setError(undefined)
    try {
      const answer = await adapter.reauthenticate(kind === 'password' ? { password: value } : secondFactorProof(value))
      if (answer) store(answer)
      refused(false)
      settle(true)
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
      refused(true)
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)}>
      <Field label={kind === 'password' ? 'Password' : 'Authentication code'} hint={kind === 'code' ? 'From your authenticator app, or a recovery code.' : undefined} error={error}>
        {(p) => (
           
          <Input {...p} autoFocus type={kind === 'password' ? 'password' : 'text'} autoComplete={kind === 'password' ? 'current-password' : 'one-time-code'} value={value} onChange={(e) => setValue(e.target.value)} />
        )}
      </Field>
      <DialogFooter>
        <Button onClick={() => settle(false)}>Cancel</Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!value}>
          Confirm
        </Button>
      </DialogFooter>
    </form>
  )
}

export interface SessionExpiredDialogProps {
  title?: React.ReactNode
  description?: React.ReactNode
  /** The message after signing in again, when the request that asked for it may not have been carried out. Empty: no message. */
  notDone?: string
}

/** SessionExpiredDialog asks to sign in again when the session ended, without leaving the page, so nothing that was typed is lost. AuthProvider includes one. */
export function SessionExpiredDialog({ title = 'Your session has ended', description, notDone = 'You are signed in again. Your last action may not have been carried out. Check, then try it again.' }: SessionExpiredDialogProps) {
  const { expired, me, signOut } = useAuth()
  const name = displayName(me)
  const { cover } = React.useContext(PageSessionContext)
  React.useEffect(() => cover(notDone), [cover, notDone])
  return (
    <Dialog open={expired}>
      <DialogContent title={title} description={description ?? `Sign in again${name ? ` as ${name}` : ''} to go on where you were.`} size="sm" dismissible={false}>
        {expired && <ExpiredForm onLeave={() => void signOut()} />}
      </DialogContent>
    </Dialog>
  )
}

function ExpiredForm({ onLeave }: { onLeave: () => void }) {
  const qc = useQueryClient()
  const form = useLoginForm({ next: here(), fresh: true, onDone: () => void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' }) })
  // The password may have been given elsewhere, such as in another tab.
  const { half } = React.useContext(PageSessionContext)
  const askCode = React.useEffectEvent(() => form.step === 'password' && form.show('code'))
  React.useEffect(() => {
    if (half) askCode()
  }, [half])
  return (
    <div className="flex flex-col gap-3">
      <LoginForm form={form} />
      <Button variant="ghost" size="sm" className="self-center" onClick={onLeave}>
        Sign out instead
      </Button>
    </div>
  )
}
