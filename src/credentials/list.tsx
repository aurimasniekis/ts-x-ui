import * as React from 'react'
import { hashKey, useQuery } from '@tanstack/react-query'
import { Ellipsis, KeyRound, Pencil, PlugZap, Plus, Power, RefreshCw, Trash2 } from 'lucide-react'
import { type Versioned } from '../api/client.js'
import { useAppMutation } from '../api/mutation.js'
import { dropping, useLatest } from '../api/latest.js'
import { QueryBoundary } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button, IconButton } from '../components/button.js'
import { ConfirmDialog } from '../components/dialog.js'
import { EmptyState, renderIcon } from '../components/feedback.js'
import { DropdownMenu } from '../components/menu.js'
import { Spinner } from '../components/spinner.js'
import { RelativeTime, Timestamp } from '../components/time.js'
import { announce } from '../core/announce.js'
import { SettingsList, SettingsRow, SettingsSection, type SettingsSectionProps } from '../settings/page.js'
import type { RowAction } from '../tables/index.js'
import { SecretOnceDialog } from '../tokens/tokens.js'
import { CredentialDialog } from './form.js'
import { credentialsQuery, type Credential, type CredentialProvider, type CredentialSource } from './types.js'

/** CredentialStatus shows whether a credential works. */
export function CredentialStatus({ credential: c }: { credential: Pick<Credential, 'disabled' | 'status' | 'expires_at'> }) {
  if (c.disabled) return <Badge>Disabled</Badge>
  if (c.expires_at && Date.parse(c.expires_at) < Date.now()) return <Badge tone="danger">Expired</Badge>
  if (c.status === 'ok') return <Badge tone="success">Works</Badge>
  if (c.status === 'error') return <Badge tone="danger">Fails</Badge>
  return c.status && c.status !== 'unknown' ? <Badge>{c.status}</Badge> : null
}

export interface CredentialListProps extends Partial<SettingsSectionProps> {
  source: CredentialSource
  providers: readonly CredentialProvider[]
  /** Whether the user may change them (default true). The server decides again. */
  canManage?: boolean
  /** Changes what can be done to a credential. */
  rowActions?: (credential: Credential, own: RowAction[]) => (RowAction | false | null | undefined)[]
  empty?: React.ReactNode
}

type Secret = { name: string; value: string }
type Asked = { kind: 'rotate' | 'disable' | 'delete'; credential: Credential }

/** CredentialList lists stored credentials, and adds, tests, rotates, disables and deletes them, as far as the source and the provider can. */
export function CredentialList(props: CredentialListProps) {
  // Here, so that a new secret stays when the source changes: it is shown only once.
  const [secrets, setSecrets] = React.useState<readonly Secret[]>([])
  const secret = secrets[0]
  return (
    <>
      {/* Credentials belong to their source: another one starts again. */}
      <SourceList key={hashKey(props.source.key)} {...props} onSecret={(next) => setSecrets((all) => [...all, next])} />
      {secret && <SecretOnceDialog key={secret.name + secret.value} title="Copy the new secret now" label={secret.name} secret={secret.value} onClose={() => setSecrets((all) => all.slice(1))} />}
    </>
  )
}

function SourceList({ source, providers, canManage = true, rowActions, empty, onSecret, ...section }: CredentialListProps & { onSecret: (secret: Secret) => void }) {
  const q = useQuery(credentialsQuery(source))
  const [open, setOpen] = React.useState<{ credential?: Versioned<Credential> }>()
  const [asked, setAsked] = React.useState<Asked>()
  const invalidate = [source.key]
  const test = useAppMutation({
    mutationFn: (c: Credential) => source.test!(c.id),
    invalidate,
    onSuccess: (r, c) => void announce(r.ok ? (r.message ?? `${c.name} works.`) : `${c.name} does not work${r.message ? `: ${r.message}` : '.'}`, r.ok ? 'success' : 'error'),
  })
  const rotate = useAppMutation({
    mutationFn: (c: Credential) => source.rotate!(c.id),
    invalidate,
    forget: true,
    success: (_, c) => `${c.name} has a new secret.`,
    onSuccess: (r, c) => r?.secret && onSecret({ name: c.name, value: r.secret }),
  })
  const setDisabled = useAppMutation({ mutationFn: (v: { credential: Credential; disabled: boolean }) => source.setDisabled!(v.credential.id, v.disabled), invalidate, success: (_, v) => `${v.credential.name} was ${v.disabled ? 'disabled' : 'enabled'}.` })
  const remove = useAppMutation({ mutationFn: (c: Credential) => source.remove!(c.id), invalidate, success: (_, c) => `${c.name} was deleted.` })
  const latest = useLatest()
  const edit = (c: Credential) =>
    latest.load(
      c.id,
      () => source.get(c.id),
      (credential) => setOpen({ credential }),
    )
  const actionsFor = (c: Credential, p: CredentialProvider | undefined): RowAction[] => {
    if (!canManage) return []
    const list: (RowAction | false | undefined)[] = [
      { label: 'Change', icon: <Pencil />, onSelect: () => void edit(c) },
      source.test && p?.test !== false && { label: 'Test', icon: <PlugZap />, disabled: test.isPending, onSelect: () => test.mutate(c) },
      source.rotate && p?.rotate !== false && { label: 'New secret', icon: <RefreshCw />, onSelect: () => setAsked({ kind: 'rotate', credential: c }) },
      source.setDisabled && (c.disabled ? { label: 'Enable', icon: <Power />, onSelect: () => setDisabled.mutate({ credential: c, disabled: false }) } : { label: 'Disable', icon: <Power />, onSelect: () => setAsked({ kind: 'disable', credential: c }) }),
      source.remove && { label: 'Delete', icon: <Trash2 />, destructive: true, separated: true, onSelect: () => setAsked({ kind: 'delete', credential: c }) },
    ]
    return list.filter((a) => !!a)
  }
  const add = canManage && providers.length > 0 && (
    <Button
      onClick={() => {
        latest.drop()
        setOpen({})
      }}
    >
      <Plus aria-hidden="true" /> New credential
    </Button>
  )
  const name = asked?.credential.name
  const close = (o: boolean) => !o && setAsked(undefined)
  return (
    <SettingsSection title="Credentials" bare actions={add} {...section}>
      <QueryBoundary query={q} title="The credentials could not be loaded" empty={empty ?? <EmptyState icon={KeyRound} title="No credentials yet" />}>
        {(list) => (
          <SettingsList label="Credentials">
            {list.map((c) => {
              const p = providers.find((x) => x.id === c.provider)
              const own = actionsFor(c, p)
              const actions = dropping(latest.drop, rowActions ? rowActions(c, own) : own).filter((a) => !!a)
              return (
                <SettingsRow
                  key={c.id}
                  icon={renderIcon(p?.icon ?? KeyRound, {})}
                  title={
                    <>
                      {c.name} <CredentialStatus credential={c} />
                      {latest.loading === c.id && <Spinner size={14} />}
                    </>
                  }
                  description={[
                    p?.label ?? c.provider,
                    c.hint && <span className="font-mono">…{c.hint}</span>,
                    c.last_used_at && <span>used <RelativeTime value={c.last_used_at} /></span>,
                    c.expires_at && <span>expires <Timestamp value={c.expires_at} format="date" /></span>,
                    c.status === 'error' && c.error && <span className="text-danger-fg">{c.error}</span>,
                  ]}
                  actions={
                    actions.length > 0 && (
                      <DropdownMenu>
                        <DropdownMenu.Trigger asChild>
                          <IconButton label={`Actions for ${c.name}`} icon={<Ellipsis />} size="icon-sm" tooltip={false} />
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Content align="end">
                          {actions.map((a) => (
                            <React.Fragment key={a.label}>
                              {a.separated && <DropdownMenu.Separator />}
                              <DropdownMenu.Item destructive={a.destructive} disabled={a.disabled} shortcut={a.shortcut} onSelect={a.onSelect}>
                                {a.icon} {a.label}
                              </DropdownMenu.Item>
                            </React.Fragment>
                          ))}
                        </DropdownMenu.Content>
                      </DropdownMenu>
                    )
                  }
                />
              )
            })}
          </SettingsList>
        )}
      </QueryBoundary>
      {open && <CredentialDialog source={source} providers={providers} credential={open.credential} onClose={() => setOpen((now) => (now === open ? undefined : now))} />}
      <ConfirmDialog open={asked?.kind === 'rotate'} onOpenChange={close} title={`New secret for ${name}?`} description="The old one stops working at once." confirmLabel="Replace secret" onConfirm={() => rotate.mutateAsync(asked!.credential)} />
      <ConfirmDialog open={asked?.kind === 'disable'} onOpenChange={close} title={`Disable ${name}?`} description="What uses it stops working until you enable it again." confirmLabel="Disable" onConfirm={() => setDisabled.mutateAsync({ credential: asked!.credential, disabled: true })} />
      <ConfirmDialog open={asked?.kind === 'delete'} onOpenChange={close} tone="danger" title={`Delete ${name}?`} description="Its secret is removed for good. What uses it stops working." confirmLabel="Delete credential" onConfirm={() => remove.mutateAsync(asked!.credential)} />
    </SettingsSection>
  )
}
