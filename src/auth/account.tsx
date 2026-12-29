import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { KeyRound, Link2, Monitor } from 'lucide-react'
import { ApiError, errorMessage } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { QueryBoundary } from '../api/query.js'
import { Avatar } from '../components/avatar.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { KVList } from '../components/data-list.js'
import { ConfirmDialog } from '../components/dialog.js'
import { Field } from '../components/field.js'
import { Notice } from '../components/feedback.js'
import { PasswordInput } from '../components/input.js'
import { RelativeTime, Timestamp } from '../components/time.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { useAlive } from '../core/form-record.js'
import { clientName } from '../core/format.js'
import { SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'
import { useRoles } from './access.js'
import { identitiesQuery, sessionsQuery, ssoErrorText, type AuthSession, type LinkedIdentity } from './adapter.js'
import { displayName, useAuth } from './context.js'
import { TwoFactorSettings } from './two-factor.js'

/** PasswordForm changes the user's password, or sets the first one of an account that signs in with single sign-on. */
export function PasswordForm({ minLength = 12, onChanged }: { minLength?: number; onChanged?: () => void }) {
  const { adapter, me, store } = useAuth()
  const has = me?.has_password !== false
  const form = React.useRef<HTMLFormElement>(null)
  const watch = useWatchSend()
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const change = useAppMutation({
    mutationFn: (v: { current_password?: string; new_password: string }) => adapter.changePassword(v),
    success: 'Your password was changed. Your other sessions were signed out.',
    silentErrors: true,
    forget: true,
    invalidate: [['sessions']],
    onSuccess: (next) => {
      if (next) store(next)
      form.current?.reset()
      onChanged?.()
    },
    onError: (e) => setErrors(e instanceof ApiError ? { ...e.fieldErrors(), ...(e.code === 'invalid_credentials' ? { current_password: e.message } : {}) } : {}),
  })
  const shown = ['new_password', 'repeat', ...(has ? ['current_password'] : [])]
  // What the server says of a field this form does not have goes above it.
  const rest = Object.entries(errors).filter(([k]) => !shown.includes(k))
  const message = rest.length ? rest.map(([k, m]) => `${k}: ${m}`).join('; ') : change.error && Object.keys(errors).length === 0 ? errorMessage(change.error) : undefined
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const [current, next, repeat] = ['current_password', 'new_password', 'repeat'].map((k) => String(f.get(k) ?? '')) as [string, string, string]
    const bad: Record<string, string> = {}
    if (has && !current) bad.current_password = 'Enter your current password'
    if (next.length < minLength) bad.new_password = `At least ${minLength} characters`
    else if (next !== repeat) bad.repeat = 'The passwords are not the same'
    setErrors(bad)
    const answer = watch(e.currentTarget)
    if (Object.keys(bad).length > 0) return answer(true)
    change.mutate({ ...(has ? { current_password: current } : {}), new_password: next }, { onSuccess: () => answer(false), onError: () => answer(true) })
  }
  return (
    <form ref={form} noValidate onSubmit={submit} className="flex max-w-sm flex-col gap-(--space-form)">
      {message && <Notice tone="danger">{message}</Notice>}
      {/* Lets password managers know whose password this is. */}
      <input type="text" name="username" autoComplete="username" defaultValue={me?.user?.username} hidden readOnly />
      {has && (
        <Field label="Current password" error={errors.current_password}>
          {(p) => <PasswordInput {...p} name="current_password" autoComplete="current-password" />}
        </Field>
      )}
      <Field label="New password" hint={`At least ${minLength} characters.`} error={errors.new_password}>
        {(p) => <PasswordInput {...p} name="new_password" autoComplete="new-password" />}
      </Field>
      <Field label="Repeat the new password" error={errors.repeat}>
        {(p) => <PasswordInput {...p} name="repeat" autoComplete="new-password" />}
      </Field>
      <Button type="submit" variant="primary" className="self-start" loading={change.isPending}>
        {has ? 'Change password' : 'Set password'}
      </Button>
    </form>
  )
}

/** SessionsList shows where the user is signed in, and ends sessions. */
export function SessionsList(props: Partial<SettingsSectionProps>) {
  const { adapter } = useAuth()
  const q = useQuery(sessionsQuery(adapter))
  const [ask, setAsk] = React.useState(false)
  const revoke = useAppMutation({ mutationFn: (s: AuthSession) => adapter.revokeSession(s.id), invalidate: [['sessions']], success: 'The session was signed out.' })
  const others = useAppMutation({ mutationFn: () => adapter.signOutOthers(), invalidate: [['sessions']], success: (r) => (r.revoked === 1 ? '1 session was signed out.' : `${r.revoked} sessions were signed out.`) })
  const many = (q.data?.length ?? 0) > 1
  return (
    <SettingsSection title="Sessions" description="Browsers where you are signed in." bare actions={many && <Button onClick={() => setAsk(true)}>Sign out the others</Button>} {...props}>
      <QueryBoundary query={q} title="Your sessions could not be loaded">
        {(list) => (
          <SettingsList label="Sessions">
            {list.map((s) => (
              <SettingsRow
                key={s.id}
                icon={<Monitor />}
                title={
                  <>
                    {clientName(s.user_agent)} {s.current && <Badge tone="success">This session</Badge>}
                  </>
                }
                description={[s.ip && <span className="font-mono">{s.ip}</span>, <span>active <RelativeTime value={s.last_seen_at} /></span>, <span>signed in <Timestamp value={s.created_at} /></span>, s.method !== 'password' && (s.provider_label || s.provider || s.method)]}
                actions={
                  !s.current && (
                    <Button size="sm" disabled={revoke.isPending} aria-label={`Sign out ${clientName(s.user_agent)}`} onClick={() => revoke.mutate(s)}>
                      Sign out
                    </Button>
                  )
                }
              />
            ))}
          </SettingsList>
        )}
      </QueryBoundary>
      <ConfirmDialog open={ask} onOpenChange={setAsk} title="Sign out your other sessions?" description="Every browser but this one has to sign in again." confirmLabel="Sign out" onConfirm={() => others.mutateAsync()} />
    </SettingsSection>
  )
}

export interface SingleSignOnProps extends Partial<SettingsSectionProps> {
  /** What a failed link brought back (default: ?sso_error= of the address). */
  error?: string
  /** Where the provider sends the browser back to (default: this page). */
  next?: string
}

/** SingleSignOn lists the linked accounts of identity providers, and links and unlinks them. It shows nothing when the server has no provider. */
export function SingleSignOn({ error = new URLSearchParams(window.location.search).get('sso_error') ?? undefined, next = window.location.pathname, ...props }: SingleSignOnProps) {
  const { adapter, me } = useAuth()
  const q = useQuery(identitiesQuery(adapter))
  const [ask, setAsk] = React.useState<LinkedIdentity>()
  const providers = me?.providers ?? []
  // A provider with a linked account has nothing to link again.
  const linkable = providers.filter((p) => !q.data?.some((i) => i.provider === p.id))
  const unlink = useAppMutation({ mutationFn: (i: LinkedIdentity) => adapter.unlinkIdentity(i.id), invalidate: [['identities'], ['session']], success: 'The account was unlinked.' })
  // The browser leaves for the identity provider, which sends it back. Not once the page was left.
  const alive = useAlive()
  const link = useAppMutation({ mutationFn: (provider: string) => adapter.linkIdentity(provider, next), onSuccess: (r) => alive.current && window.location.assign(r.url) })
  if (providers.length === 0 && !q.data?.length && !error) return null
  const name = (i: LinkedIdentity | undefined) => i?.label || i?.provider || 'this account'
  return (
    <SettingsSection title="Single sign-on" description="Accounts at an identity provider that sign you in without a password." bare {...props}>
      <div className="flex flex-col gap-3">
        {error && <Notice tone="danger">{ssoErrorText(error)}</Notice>}
        <QueryBoundary query={q} title="Your linked accounts could not be loaded" empty={<p className="text-[13px] text-muted">No account is linked yet.</p>}>
          {(list) => (
            <SettingsList label="Linked accounts">
              {list.map((i) => (
                <SettingsRow
                  key={i.id}
                  icon={<KeyRound />}
                  title={name(i)}
                  description={[<span className="font-mono">{i.issuer}</span>, <span>linked <Timestamp value={i.linked_at} /></span>]}
                  actions={
                    <Button size="sm" onClick={() => setAsk(i)} aria-label={`Unlink ${name(i)}`}>
                      Unlink
                    </Button>
                  }
                />
              ))}
            </SettingsList>
          )}
        </QueryBoundary>
        {linkable.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {linkable.map((p) => (
              <Button key={p.id} onClick={() => link.mutate(p.id)} loading={link.isPending && link.variables === p.id}>
                <Link2 aria-hidden="true" /> Link {p.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <ConfirmDialog
        open={!!ask}
        onOpenChange={(o) => !o && setAsk(undefined)}
        tone="danger"
        title={`Unlink ${name(ask)}?`}
        description="You can no longer sign in with it, and your other sessions that used it are signed out. Linking it again needs a new sign-in with the provider."
        confirmLabel="Unlink"
        onConfirm={() => ask && unlink.mutateAsync(ask)}
      />
    </SettingsSection>
  )
}

/** SecurityPage holds the user's password, second factor, linked accounts and sessions. */
export function SecurityPage(page: PageProps<'singleSignOn' | 'password' | 'twoFactor' | 'sessions'>) {
  return (
    <SectionedPage
      title="Security"
      description="How you sign in, and where you are signed in."
      page={page}
      sections={{
        singleSignOn: <SingleSignOn />,
        password: (
          <SettingsSection title="Password" description="A new password signs your other sessions out.">
            <PasswordForm />
          </SettingsSection>
        ),
        twoFactor: <TwoFactorSettings />,
        sessions: <SessionsList />,
      }}
    />
  )
}

/** ProfileCard is who the user is: name, username and roles. */
export function ProfileCard(props: Partial<SettingsSectionProps>) {
  const { me } = useAuth()
  const { roleLabel } = useRoles()
  const name = displayName(me)
  return (
    <SettingsSection title="Profile" description="An administrator can change your name and roles." {...props}>
      <div className="flex items-start gap-4">
        <Avatar name={name} size="lg" />
        <KVList
          className="min-w-0 flex-1"
          items={[
            { label: 'Name', value: name },
            { label: 'Username', value: me?.user?.username, mono: true },
            { label: 'Roles', value: (me?.roles ?? []).map(roleLabel).join(', ') || 'No role' },
          ]}
        />
      </div>
    </SettingsSection>
  )
}

/** MyPermissions lists what the user may do. */
export function MyPermissions(props: Partial<SettingsSectionProps>) {
  const { me } = useAuth()
  const { permissionLabel } = useRoles()
  const grants = me?.permissions ?? []
  const all = grants.some((g) => g.object === '*' && g.action === '*')
  return (
    <SettingsSection title="What you may do" {...props}>
      {all ? (
        <p className="text-[13px] text-secondary">Everything.</p>
      ) : grants.length === 0 ? (
        <p className="text-[13px] text-muted">Nothing yet. Ask an administrator for a role.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-[13px] text-secondary sm:grid-cols-2">
          {grants.map((g) => (
            <li key={`${g.object}:${g.action}`} className="break-words">{permissionLabel(`${g.object}:${g.action}`)}</li>
          ))}
        </ul>
      )}
    </SettingsSection>
  )
}

/** AccountPage shows the user's profile and permissions. */
export function AccountPage(page: PageProps<'profile' | 'permissions'>) {
  return <SectionedPage title="Account" description="Who you are here." page={page} sections={{ profile: <ProfileCard />, permissions: <MyPermissions /> }} />
}
