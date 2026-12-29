import * as React from 'react'
import { useForm, useStore } from '@tanstack/react-form'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Ban, CircleCheck, Pencil, Plus, ScrollText, ShieldOff, Trash2, Users as UsersIcon } from 'lucide-react'
import { ApiError, errorMessage, type BaseClient, type Versioned } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { dropping, useLatest } from '../api/latest.js'
import { useRoles } from '../auth/access.js'
import { useSession } from '../auth/context.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { RadioGroup, SwitchRow } from '../components/choice.js'
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { EmptyState, Notice } from '../components/feedback.js'
import { Field } from '../components/field.js'
import { Spinner } from '../components/spinner.js'
import { Input, PasswordInput } from '../components/input.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { askAgain, leaveField } from '../core/refusal.js'
import { useAlive, useFormRecord } from '../core/form-record.js'
import { firstError, submitTo } from '../forms/index.js'
import { useNavigation } from '../navigation/adapter.js'
import { useCan, useFeature, usePermissions } from '../permissions/index.js'
import { SectionedPage, type PageProps } from '../settings/page.js'
import { DataTable, type Column, type RowAction } from '../tables/index.js'
import { Timestamp } from '../components/time.js'

/** User is an account as administrators see it. */
export interface User {
  id: string
  username: string
  display_name: string
  roles: string[] | null
  disabled: boolean
  has_password: boolean
  two_factor_enabled: boolean
  created_at: string
  updated_at?: string
}

/** UserInput creates or changes a user. Without a password the stored one stays. */
export interface UserInput {
  username: string
  display_name: string
  roles: string[]
  disabled: boolean
  password?: string
}

const userName = (u: Pick<User, 'display_name' | 'username'>) => u.display_name || u.username
const one = (id: string) => `/users/${encodeURIComponent(id)}`

export const usersQuery = (client: BaseClient) => queryOptions({ queryKey: ['users'], queryFn: async ({ signal }) => (await client.request<{ items: User[] | null }>('/users', { signal })).items ?? [] })

/**
 * Whether the server only holds back the API tokens of an account that loses
 * access, so that they work again later. A server that revokes them for good
 * when an administrator disables an account, sets a new password for it or
 * turns off its two-factor sign-in says so with the feature keeps_api_tokens:
 * false. Such a server also ends the sessions of the account at a two-factor
 * reset; the question for it then says that the user is signed out too.
 */
const useKeptTokens = () => useFeature('keeps_api_tokens')

/**
 * Whether the server turns off the webhooks an account added when that account
 * is disabled or deleted, which it says with the feature stops_webhooks: true.
 * Unlike a module, a name that is missing counts as off: most servers do not.
 */
const useStopsWebhooks = () => usePermissions().access?.features?.stops_webhooks === true

/** What the questions of UsersTable and the switch of UserDialog say of access that ends. */
function accessTexts(keptTokens: boolean, stopsWebhooks: boolean) {
  const webhooks = 'the webhooks they added are turned off'
  const tokens = keptTokens ? 'They are signed out and their API tokens stop working until you enable the account again.' : 'They are signed out and their API tokens are revoked for good.'
  return {
    disable: !stopsWebhooks
      ? keptTokens
        ? tokens
        : `${tokens} Enabling the account again does not bring the tokens back.`
      : keptTokens
        ? `${tokens} The webhooks they added are turned off, and enabling the account does not turn them on again.`
        : `They are signed out, their API tokens are revoked for good and ${webhooks}. Enabling the account again brings back neither.`,
    switch: !stopsWebhooks
      ? keptTokens
        ? undefined
        : 'Turning this off revokes their API tokens for good.'
      : keptTokens
        ? 'Turning this off also turns off the webhooks they added. Enabling the account does not turn them on again.'
        : 'Turning this off revokes their API tokens for good and turns off the webhooks they added. Enabling the account brings back neither.',
    remove: `Their sessions and API tokens go with the account${stopsWebhooks ? `, and ${webhooks}` : ''}. The audit log keeps what they did.`,
  }
}

/** useUserActions are the changes to users, with their announcements. */
export function useUserActions() {
  const client = useClient()
  const invalidate = [['users'], ['session'], ['webhooks']]
  const load = (id: string) => client.requestVersioned<User>(one(id))
  return {
    /** Loads the current version: a change names the version it is based on. */
    load,
    save: useAppMutation({
      mutationFn: ({ user, input }: { user?: Versioned<User>; input: UserInput }) =>
        client.request<User>(user ? one(user.data.id) : '/users', user ? { method: 'PUT', body: input, ifMatch: user.etag } : { method: 'POST', body: input }),
      invalidate,
      silentErrors: true,
      success: (u, { user }) => `${userName(u)} was ${user ? 'changed' : 'created'}.`,
    }),
    setDisabled: useAppMutation({
      mutationFn: async ({ id, disabled }: { id: string; disabled: boolean }) => {
        const { data: u, etag } = await load(id)
        return client.request<User>(one(id), { method: 'PUT', body: { username: u.username, display_name: u.display_name, roles: u.roles ?? [], disabled }, ifMatch: etag })
      },
      invalidate,
      success: (u) => `${userName(u)} was ${u.disabled ? 'disabled and signed out' : 'enabled'}.`,
    }),
    resetTwoFactor: useAppMutation({
      mutationFn: (u: User) => client.request(`${one(u.id)}/reset-two-factor`, { method: 'POST' }),
      invalidate,
      success: (_, u) => `Two-factor authentication of ${userName(u)} is off.`,
    }),
    remove: useAppMutation({ mutationFn: (u: User) => client.request(one(u.id), { method: 'DELETE' }), invalidate, success: (_, u) => `${userName(u)} was deleted.` }),
  }
}

export interface UserDialogProps {
  /** The user to change, with its version; without one a user is created. */
  user?: Versioned<User>
  onClose: () => void
  /** Changes what is sent, for fields of your own. */
  toInput?: (input: UserInput) => UserInput
  /** More fields, above the buttons. */
  children?: React.ReactNode
}

/** UserDialog creates or changes a user. It keeps the user it was opened for, with its version; another user starts it again. */
export function UserDialog(props: UserDialogProps) {
  return <OpenUserDialog key={props.user?.data.id ?? ''} {...props} />
}

function OpenUserDialog({ user: given, ...props }: UserDialogProps) {
  const [user] = React.useState(given)
  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent title={user ? `Change ${user.data.username}` : 'New user'} size="lg">
        <UserForm user={user} {...props} />
      </DialogContent>
    </Dialog>
  )
}

/** UserForm is the content of UserDialog, and keeps the user it was opened for in the same way. */
export function UserForm(props: UserDialogProps) {
  const [key, saved] = useFormRecord(props.user?.data.id, props.user?.etag)
  return <OpenUserForm key={key} {...props} onSaved={saved} />
}

function OpenUserForm({ user: given, onClose, toInput = (i) => i, children, onSaved }: UserDialogProps & { onSaved: (version: string | undefined) => void }) {
  const [user] = React.useState(given)
  const alive = useAlive()
  const watch = useWatchSend()
  const u = user?.data
  const keptTokens = useKeptTokens()
  const texts = accessTexts(keptTokens, useStopsWebhooks())
  const self = useSession()?.user?.id === u?.id && !!u
  const { roles, strongest, query } = useRoles()
  const { save } = useUserActions()
  // After a save of its own, the form takes a newer version only while it holds what was sent.
  const [sent, setSent] = React.useState<string>()
  const [stored, setStored] = React.useState(false)
  // Also what is typed into fields of the application, which the values do not have.
  const [typedSince, setTypedSince] = React.useState(false)
  const form = useForm({
    defaultValues: { username: u?.username ?? '', display_name: u?.display_name ?? '', role: u ? (strongest(u.roles) ?? '') : '', enabled: !u?.disabled, password: '' },
    canSubmitWhenInvalid: true,
    validators: {
      onSubmitAsync: async ({ value: v }) => {
        const refused = await submitTo(
          () => {
            // A role that was not touched keeps the others the user has.
            const kept = u && v.role === (strongest(u.roles) ?? '') ? (u.roles ?? []) : undefined
            setSent(JSON.stringify(v))
            setStored(false)
            setTypedSince(false)
            onSaved(undefined)
            return save.mutateAsync({ user, input: toInput({ username: v.username.trim(), display_name: v.display_name.trim(), roles: kept ?? (v.role ? [v.role] : []), disabled: !v.enabled, ...(v.password ? { password: v.password } : {}) }) })
          },
          ['username', 'display_name', 'password', 'roles'],
        )
        // The server says `roles` of what is chosen in the Role field.
        if (refused?.fields.roles) {
          const { roles: role, ...others } = refused.fields
          return { ...refused, fields: { ...others, role } }
        }
        return refused
      },
    },
    onSubmit: () => {
      // A form that is gone closes nothing: another may be open by now.
      if (!alive.current) return
      setStored(true)
      onClose()
    },
  })
  const values = useStore(form.store, (s) => JSON.stringify(s.values))
  React.useEffect(() => {
    if (stored) onSaved(!typedSince && values === sent ? user?.etag : undefined)
  }, [stored, typedSince, values, sent, user, onSaved])
  const conflict = save.error instanceof ApiError && save.error.status === 412
  return (
    <form
      noValidate
      onChange={() => setTypedSince(true)}
      onSubmit={(e) => {
        e.preventDefault()
        const answer = watch(e.currentTarget)
        void askAgain(form).finally(() => answer(!form.state.isValid))
      }}
      className="flex flex-col gap-(--space-form)"
    >
      {conflict ? (
        <Notice tone="danger">Someone else changed this user after you opened it. Close the dialog and open it again to see their version.</Notice>
      ) : (
        <form.Subscribe selector={(s) => firstError(s.errors)}>{(error) => error && <Notice tone="danger">{error}</Notice>}</form.Subscribe>
      )}
      <div className="grid grid-cols-1 gap-(--space-form) sm:grid-cols-2">
        <form.Field name="username" validators={{ onSubmit: ({ value }) => (value.trim() ? undefined : 'Enter a username') }}>
          {(f) => (
            <Field label="Username" required error={firstError(f.state.meta.errors)} hint="Lower-case letters, digits, dots, dashes and underscores.">
              {(p) => <Input {...p} autoComplete="off" autoCapitalize="none" spellCheck={false} value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value.toLowerCase())} />}
            </Field>
          )}
        </form.Field>
        <form.Field name="display_name">
          {(f) => (
            <Field label="Name" error={firstError(f.state.meta.errors)}>
              {(p) => <Input {...p} autoComplete="off" value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value)} />}
            </Field>
          )}
        </form.Field>
      </div>
      <form.Field name="role" validators={{ onSubmit: ({ value }) => (value || u ? undefined : 'Choose a role') }}>
        {(f) => (
          <Field label="Role" error={query.error ? errorMessage(query.error) : firstError(f.state.meta.errors)} hint={self ? 'Another administrator has to change your own role.' : undefined}>
            {({ required: _, ...p }) => <RadioGroup {...p} label="Role" cards disabled={self} value={f.state.value} onValueChange={f.handleChange} options={roles.map((r) => ({ value: r.id, label: r.label, description: r.description }))} />}
          </Field>
        )}
      </form.Field>
      {!self && (
        <form.Field name="password">
          {(f) => (
            <Field
              label={u ? 'New password' : 'Password'}
              error={firstError(f.state.meta.errors)}
              hint={u ? `Leave empty to keep the current one. A new password signs the user out everywhere${keptTokens ? '' : ' and revokes their API tokens for good'}.` : 'At least 12 characters. Leave empty for an account that signs in with single sign-on only.'}
            >
              {(p) => <PasswordInput {...p} autoComplete="new-password" value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value)} />}
            </Field>
          )}
        </form.Field>
      )}
      {u && !self && <form.Field name="enabled">{(f) => <SwitchRow label="May sign in" description={u.disabled ? undefined : texts.switch} checked={f.state.value} onCheckedChange={f.handleChange} />}</form.Field>}
      {children}
      <DialogFooter className="mt-2">
        <Button onClick={onClose}>Cancel</Button>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(busy) => (
            <Button type="submit" variant="primary" loading={busy} disabled={conflict}>
              {u ? 'Save' : 'Create user'}
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  )
}

export interface UsersTableProps {
  onEdit: (user: User) => void
  /** Changes the columns. */
  columns?: (own: Column<User>[]) => Column<User>[]
  /** Changes what a row can do. */
  rowActions?: (user: User, own: RowAction[]) => (RowAction | false | null | undefined)[]
  /** Address of the audit log, for "What they did" (default /settings/audit); false leaves the action out. */
  auditPath?: string | false
  empty?: React.ReactNode
}

type Asked = { kind: 'disable' | 'two-factor' | 'delete'; user: User }

/** What UsersPage tells its table: the user that is loading to be changed, and how to drop that. */
const PageLoad = React.createContext<{ loading?: string; drop: () => void }>({ drop: () => {} })

/** UsersTable lists the users with what can be done to each. */
export function UsersTable({ onEdit, columns: change, rowActions, auditPath = '/settings/audit', empty }: UsersTableProps) {
  const q = useQuery(usersQuery(useClient()))
  const actions = useUserActions()
  const me = useSession()?.user?.id
  const manage = useCan('users:manage')
  const keptTokens = useKeptTokens()
  const texts = accessTexts(keptTokens, useStopsWebhooks())
  const mayAudit = useCan('audit:read')
  const audit = useFeature('audit') && mayAudit && auditPath !== false
  const { navigate } = useNavigation()
  const { roleLabel, strongest } = useRoles()
  const { loading, drop } = React.useContext(PageLoad)
  const [asked, setAsked] = React.useState<Asked>()
  const own: Column<User>[] = [
    {
      id: 'username',
      header: 'User',
      rowHeader: true,
      value: (u) => `${userName(u)} ${u.username}`,
      sortable: true,
      cell: (u) => (
        <div className="min-w-0 py-1">
          <span className="flex items-center gap-2">
            {manage ? (
              <button type="button" onClick={() => onEdit(u)} className="truncate font-medium text-primary hover:underline">
                {userName(u)}
              </button>
            ) : (
              <span className="truncate font-medium text-primary">{userName(u)}</span>
            )}
            {u.id === me && <Badge>You</Badge>}
            {u.disabled && <Badge tone="warning">Disabled</Badge>}
            {u.id === loading && <Spinner size={14} />}
          </span>
          <span className="block truncate font-mono text-micro font-normal text-muted">{u.username}</span>
        </div>
      ),
    },
    { id: 'role', header: 'Role', width: '9rem', value: (u) => roleLabel(strongest(u.roles)), sortable: true, cell: (u) => roleLabel(strongest(u.roles)) },
    { id: 'sign_in', header: 'Sign-in', width: '13rem', from: 'md', cell: (u) => <span className="text-secondary">{[u.has_password ? 'Password' : 'Single sign-on', u.two_factor_enabled && 'two-factor'].filter(Boolean).join(', ')}</span> },
    { id: 'created_at', header: 'Created', width: '8rem', from: 'lg', sortable: true, cell: (u) => <Timestamp value={u.created_at} format="date" className="tabular text-muted" /> },
  ]
  const actionsFor = (u: User): RowAction[] => {
    const self = u.id === me
    const list: (RowAction | false)[] = [
      manage && { label: 'Change', icon: <Pencil />, onSelect: () => onEdit(u) },
      audit && { label: 'What they did', icon: <ScrollText />, onSelect: () => navigate(`${auditPath}?actor_id=${encodeURIComponent(u.id)}`) },
      manage && !self && u.two_factor_enabled && { label: 'Turn off two-factor', icon: <ShieldOff />, onSelect: () => setAsked({ kind: 'two-factor', user: u }) },
      manage && !self && (u.disabled ? { label: 'Enable', icon: <CircleCheck />, onSelect: () => actions.setDisabled.mutate({ id: u.id, disabled: false }) } : { label: 'Disable', icon: <Ban />, onSelect: () => setAsked({ kind: 'disable', user: u }) }),
      manage && !self && { label: 'Delete', icon: <Trash2 />, destructive: true, separated: true, onSelect: () => setAsked({ kind: 'delete', user: u }) },
    ]
    return list.filter((a) => a !== false)
  }
  const name = asked ? userName(asked.user) : ''
  const close = (o: boolean) => !o && setAsked(undefined)
  return (
    <>
      <DataTable
        label="Users"
        columns={change ? change(own) : own}
        rows={q.data}
        rowId={(u) => u.id}
        rowHeight={48}
        rowLabel={userName}
        rowActions={(u) => dropping(drop, rowActions ? rowActions(u, actionsFor(u)) : actionsFor(u))}
        error={q.error}
        errorTitle={q.data ? 'The users could not be reloaded' : 'The users could not be loaded'}
        onRetry={() => q.refetch()}
        empty={empty ?? <EmptyState icon={UsersIcon} title="No users" />}
      />
      <ConfirmDialog open={asked?.kind === 'disable'} onOpenChange={close} title={`Disable ${name}?`} description={texts.disable} confirmLabel="Disable" onConfirm={() => actions.setDisabled.mutateAsync({ id: asked!.user.id, disabled: true })} />
      <ConfirmDialog
        open={asked?.kind === 'two-factor'}
        onOpenChange={close}
        tone="danger"
        title={`Turn off two-factor authentication of ${name}?`}
        description={`For somebody who lost their device and recovery codes. Make sure it is really them who asks: the password alone signs in afterwards.${keptTokens ? '' : ' They are signed out and their API tokens are revoked for good.'}`}
        confirmLabel="Turn off"
        onConfirm={() => actions.resetTwoFactor.mutateAsync(asked!.user)}
      />
      <ConfirmDialog open={asked?.kind === 'delete'} onOpenChange={close} tone="danger" title={`Delete ${name}?`} description={texts.remove} confirmLabel="Delete user" onConfirm={() => actions.remove.mutateAsync(asked!.user)} />
    </>
  )
}

export interface UsersPageProps extends PageProps<'users'>, Omit<UsersTableProps, 'onEdit'> {
  /** Replaces the dialog that creates and changes users. */
  renderDialog?: (o: { user?: Versioned<User>; onClose: () => void }) => React.ReactNode
}

/** UsersPage manages the accounts. */
export function UsersPage({ columns, rowActions, auditPath, empty, renderDialog = (o) => <UserDialog {...o} />, ...page }: UsersPageProps) {
  const manage = useCan('users:manage')
  const { load } = useUserActions()
  const [open, setOpen] = React.useState<{ user?: Versioned<User> }>()
  const latest = useLatest()
  const edit = (u: User) =>
    latest.load(
      u.id,
      () => load(u.id),
      (user) => setOpen({ user }),
    )
  return (
    <>
      <SectionedPage
        title="Users"
        description="Who can sign in, and what they may do."
        actions={
          manage && (
            <Button
              variant="primary"
              onClick={() => {
                latest.drop()
                setOpen({})
              }}
            >
              <Plus aria-hidden="true" /> New user
            </Button>
          )
        }
        page={page}
        sections={{
          users: (
            <PageLoad.Provider value={latest}>
              <UsersTable onEdit={(u) => void edit(u)} {...{ columns, rowActions, auditPath, empty }} />
            </PageLoad.Provider>
          ),
        }}
      />
      {/* Closes only the dialog it belongs to, also when it says so late. */}
      {open && renderDialog({ user: open.user, onClose: () => setOpen((now) => (now === open ? undefined : now)) })}
    </>
  )
}
