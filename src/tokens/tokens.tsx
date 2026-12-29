import * as React from 'react'
import { useForm } from '@tanstack/react-form'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { KeyRound, Plus } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { QueryBoundary } from '../api/query.js'
import { useRoles } from '../auth/access.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { CheckboxGroup } from '../components/choice.js'
import { CodeBlock } from '../components/code-block.js'
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { EmptyState, Notice } from '../components/feedback.js'
import { Field } from '../components/field.js'
import { Input, NativeSelect } from '../components/input.js'
import { Segmented } from '../components/tabs.js'
import { RelativeTime, Timestamp } from '../components/time.js'
import { Tooltip } from '../components/tooltip.js'
import { useWatchSend } from '../core/focus-after-send.js'
import { askAgain, leaveField } from '../core/refusal.js'
import { firstError, submitTo } from '../forms/index.js'
import { useFormErrorText } from '../forms/unshown.js'
import { usePermissions, type Grant } from '../permissions/index.js'
import { SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'

export interface ApiToken {
  id: string
  name: string
  /** The last characters. */
  hint: string
  /** Empty: everything its owner may do. */
  permissions: Grant[] | null
  created_at: string
  expires_at: string | null
  last_used_at: string | null
}
/** IssuedToken is the answer to creating a token. `token` is shown once. */
export type IssuedToken = ApiToken & { token: string }

export const tokensQuery = (client: BaseClient) => queryOptions({ queryKey: ['tokens'], queryFn: async ({ signal }) => (await client.request<ApiToken[] | null>('/auth/tokens', { signal })) ?? [] })

export interface SecretOnceDialogProps {
  title?: React.ReactNode
  description?: React.ReactNode
  /** Caption of the secret. */
  label: string
  secret: string
  /** Below the secret, such as how to use it. */
  children?: React.ReactNode
  doneLabel?: string
  onClose: () => void
}

/** SecretOnceDialog shows a new secret, once. A click beside it does not close it, so the secret is not lost by accident. */
export function SecretOnceDialog({ title = 'Copy it now', description = 'It is shown only once.', label, secret, children, doneLabel = 'I have copied it', onClose }: SecretOnceDialogProps) {
  // A double click sends a second click too. Once the next secret is there it would close that one unseen, so only a single click closes this one.
  return (
    <Dialog open>
      <DialogContent title={title} description={description} size="lg" dismissible={false}>
        <div className="flex flex-col gap-4">
          <CodeBlock caption={label} code={secret} copyLabel="Copy" />
          {children}
        </div>
        <DialogFooter>
          <Button
            variant="primary"
            onClick={(e) => {
              if (e.detail < 2) onClose()
            }}
          >
            {doneLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export interface TokenDialogProps {
  onClose: () => void
  /** Lifetimes to choose from, in days (default 7, 30, 90 and 365). */
  lifetimes?: readonly number[]
  /** Explains how to use the new token (default: a curl command). */
  usage?: (token: IssuedToken) => React.ReactNode
}

/** TokenDialog creates an API token and then shows it, once. */
export function TokenDialog({ onClose, lifetimes, usage }: TokenDialogProps) {
  const client = useClient()
  const [issued, setIssued] = React.useState<IssuedToken>()
  if (issued)
    return (
      <SecretOnceDialog title="Copy your token now" description={<>It is shown only once. Anyone who has it can act as you{issued.expires_at && <> until <Timestamp value={issued.expires_at} format="date" /></>}.</>} label={issued.name} secret={issued.token} onClose={onClose}>
        {usage ? usage(issued) : <CodeBlock caption="Try it" language="shell" code={`curl -H "Authorization: Bearer $TOKEN" ${window.location.origin}${client.url('/version')}`} copyLabel="Copy" />}
      </SecretOnceDialog>
    )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="New API token" description="A token acts as you, with the permissions you give it here." size="lg">
        <TokenForm onIssued={setIssued} onClose={onClose} lifetimes={lifetimes} />
      </DialogContent>
    </Dialog>
  )
}

/** TokenForm is the first step of TokenDialog. */
export function TokenForm({ onIssued, onClose, lifetimes = [7, 30, 90, 365] }: { onIssued: (t: IssuedToken) => void; onClose: () => void; lifetimes?: readonly number[] }) {
  const client = useClient()
  const { can } = usePermissions()
  const { permissions } = useRoles()
  const mine = permissions.filter((p) => can(p.id))
  const create = useAppMutation({
    mutationFn: (v: { name: string; days: string; scope: string; permissions: string[] }) =>
      client.request<IssuedToken>('/auth/tokens', {
        method: 'POST',
        body: { name: v.name.trim(), expires_in: Number(v.days) * 86_400, ...(v.scope === 'some' ? { permissions: v.permissions.map((p) => ({ object: p.slice(0, p.lastIndexOf(':')), action: p.slice(p.lastIndexOf(':') + 1) })) } : {}) },
      }),
    invalidate: [['tokens']],
    silentErrors: true,
    forget: true,
    onSuccess: onIssued,
  })
  const watch = useWatchSend()
  const permissionsError = React.useId()
  const form = useForm({
    defaultValues: { name: '', days: String(lifetimes.includes(90) ? 90 : lifetimes[0]), scope: 'all' as 'all' | 'some', permissions: [] as string[] },
    canSubmitWhenInvalid: true,
    validators: { onSubmitAsync: ({ value }) => submitTo(() => create.mutateAsync(value), ['name']) },
  })
  const said = useFormErrorText(form)
  return (
    <form
      noValidate
      className="flex flex-col gap-(--space-form)"
      onSubmit={(e) => {
        e.preventDefault()
        const answer = watch(e.currentTarget)
        void askAgain(form).finally(() => answer(!form.state.isValid))
      }}
    >
      {said && <Notice tone="danger">{said}</Notice>}
      <div className="grid grid-cols-1 gap-(--space-form) sm:grid-cols-[2fr_1fr]">
        <form.Field name="name" validators={{ onSubmit: ({ value }) => (value.trim() ? undefined : 'Enter a name') }}>
          {(f) => (
            <Field label="Name" required hint="What uses it, such as terraform or ci." error={firstError(f.state.meta.errors)}>
              {(p) => <Input {...p} autoComplete="off" value={f.state.value} onBlur={() => leaveField(f)} onChange={(e) => f.handleChange(e.target.value)} />}
            </Field>
          )}
        </form.Field>
        <form.Field name="days">
          {(f) => (
            <Field label="Expires after">
              {(p) => (
                <NativeSelect {...p} value={f.state.value} onChange={(e) => f.handleChange(e.target.value)}>
                  {lifetimes.map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          )}
        </form.Field>
      </div>
      <form.Field name="scope">
        {(f) => (
          <div className="flex flex-col items-start gap-1.5">
            <span className="text-meta text-secondary">Permissions</span>
            <Segmented
              label="Permissions"
              value={f.state.value}
              onValueChange={f.handleChange}
              options={[
                { value: 'all', label: 'Everything I may do' },
                { value: 'some', label: 'Only selected' },
              ]}
            />
          </div>
        )}
      </form.Field>
      <form.Subscribe selector={(s) => s.values.scope}>
        {(scope) =>
          scope === 'some' && (
            <form.Field name="permissions" validators={{ onSubmit: ({ value }) => (value.length ? undefined : 'Select at least one permission') }}>
              {(f) => (
                <div className="flex flex-col gap-1.5">
                  <CheckboxGroup label="Permissions of the token" aria-invalid={!!firstError(f.state.meta.errors)} aria-describedby={firstError(f.state.meta.errors) ? permissionsError : undefined} className="rounded-md border border-default p-3 sm:grid-cols-2" value={f.state.value} onValueChange={f.handleChange} options={mine.map((p) => ({ value: p.id, label: p.label, description: <span className="font-mono text-micro">{p.id}</span> }))} />
                  {firstError(f.state.meta.errors) && (
                    <p id={permissionsError} role={mine.length ? undefined : 'alert'} className="text-meta font-normal text-danger-fg">
                      {firstError(f.state.meta.errors)}
                    </p>
                  )}
                </div>
              )}
            </form.Field>
          )
        }
      </form.Subscribe>
      <DialogFooter className="mt-2">
        <Button onClick={onClose}>Cancel</Button>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(busy) => (
            <Button type="submit" variant="primary" loading={busy}>
              Create token
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  )
}

/** TokenScope says what a token may do. */
export function TokenScope({ permissions }: { permissions: Grant[] | null }) {
  const { permissionLabel } = useRoles()
  const list = permissions ?? []
  if (list.length === 0 || list.some((p) => p.object === '*' && p.action === '*')) return <Badge>Everything</Badge>
  return (
    <Tooltip content={list.map((p) => permissionLabel(`${p.object}:${p.action}`)).join(', ')}>
      <Badge tabIndex={0}>{list.length === 1 ? '1 permission' : `${list.length} permissions`}</Badge>
    </Tooltip>
  )
}

/** TokenList lists the user's own tokens and revokes them. */
export function TokenList({ empty, ...props }: Partial<SettingsSectionProps> & { empty?: React.ReactNode }) {
  const client = useClient()
  const q = useQuery(tokensQuery(client))
  const [ask, setAsk] = React.useState<ApiToken>()
  const revoke = useAppMutation({ mutationFn: (t: ApiToken) => client.request(`/auth/tokens/${encodeURIComponent(t.id)}`, { method: 'DELETE' }), invalidate: [['tokens']], success: (_, t) => `${t.name} was revoked.` })
  return (
    <SettingsSection bare {...props}>
      <QueryBoundary query={q} title="Your tokens could not be loaded" empty={empty ?? <EmptyState icon={KeyRound} title="No tokens yet" description="A token lets a script, Terraform or an MCP client act as you." />}>
        {(list) => (
          <SettingsList label="API tokens">
            {list.map((t) => (
              <SettingsRow
                key={t.id}
                icon={<KeyRound />}
                title={
                  <>
                    {t.name} <TokenScope permissions={t.permissions} />
                  </>
                }
                description={[<span className="font-mono">…{t.hint}</span>, t.last_used_at ? <span>used <RelativeTime value={t.last_used_at} /></span> : 'never used', t.expires_at ? <span>expires <Timestamp value={t.expires_at} format="date" /></span> : 'does not expire']}
                actions={
                  <Button size="sm" onClick={() => setAsk(t)} aria-label={`Revoke ${t.name}`}>
                    Revoke
                  </Button>
                }
              />
            ))}
          </SettingsList>
        )}
      </QueryBoundary>
      <ConfirmDialog open={!!ask} onOpenChange={(o) => !o && setAsk(undefined)} tone="danger" title={`Revoke ${ask?.name ?? 'this token'}?`} description="What uses it stops working at once." confirmLabel="Revoke token" onConfirm={() => ask && revoke.mutateAsync(ask)} />
    </SettingsSection>
  )
}

export interface TokensPageProps extends PageProps<'tokens'>, Pick<TokenDialogProps, 'lifetimes' | 'usage'> {}

/** TokensPage manages the user's own API tokens. */
export function TokensPage({ lifetimes, usage, ...page }: TokensPageProps) {
  const [open, setOpen] = React.useState(false)
  return (
    <>
      <SectionedPage
        title="API tokens"
        description="Access for scripts, Terraform and MCP clients. A token acts as you."
        actions={
          <Button variant="primary" onClick={() => setOpen(true)}>
            <Plus aria-hidden="true" /> New token
          </Button>
        }
        page={page}
        sections={{ tokens: <TokenList /> }}
      />
      {open && <TokenDialog lifetimes={lifetimes} usage={usage} onClose={() => setOpen(false)} />}
    </>
  )
}
