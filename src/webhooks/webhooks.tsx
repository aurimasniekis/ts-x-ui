import * as React from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Inbox, KeyRound, Pencil, Plus, RotateCcw, Send, Trash2, Webhook as WebhookIcon } from 'lucide-react'
import { type Versioned } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { dropping, useLatest } from '../api/latest.js'
import { flatPages } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { CodeBlock } from '../components/code-block.js'
import { KVList } from '../components/data-list.js'
import { ConfirmDialog } from '../components/dialog.js'
import { Drawer, DrawerContent } from '../components/drawer.js'
import { EmptyState } from '../components/feedback.js'
import { Tabs } from '../components/tabs.js'
import { Spinner } from '../components/spinner.js'
import { RelativeTime, Timestamp } from '../components/time.js'
import { Code } from '../components/typography.js'
import { announce } from '../core/announce.js'
import { formatDuration } from '../core/format.js'
import { useCan } from '../permissions/index.js'
import { SettingsLinesField, SettingsSwitchField } from '../settings/fields.js'
import { SectionedPage, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'
import { SectionForm } from '../settings/section-form.js'
import { useSettings } from '../settings/use-settings.js'
import { DataTable, type Column, type RowAction } from '../tables/index.js'
import { SecretOnceDialog } from '../tokens/tokens.js'
import { WebhookDialog, type WebhookDialogProps } from './dialog.js'
import { deliveriesQuery, webhooksQuery, type Delivery, type Webhook, type WebhookPolicy, type WebhookWithSecret } from './queries.js'

const one = (id: string, action = '') => `/webhooks/${encodeURIComponent(id)}${action}`

/** WebhookStatus shows whether a webhook is on, and whether its deliveries arrive. */
export function WebhookStatus({ webhook: w }: { webhook: Pick<Webhook, 'enabled' | 'last_status'> }) {
  if (!w.enabled) return <Badge>Disabled</Badge>
  return w.last_status === 'failing' ? <Badge tone="danger">Failing</Badge> : <Badge tone="success">{w.last_status === 'ok' ? 'Delivering' : 'Enabled'}</Badge>
}

const OFF_REASONS: Record<string, string> = {
  account_disabled: 'Off: the account that added it was disabled',
  account_deleted: 'Off: the account that added it was deleted',
}

/** Lines of their own and not a column: they are read on a phone too, so they wrap. */
function WebhookOrigin({ webhook: w }: { webhook: Webhook }) {
  const reason = !w.enabled && w.disabled_reason && Object.hasOwn(OFF_REASONS, w.disabled_reason) ? OFF_REASONS[w.disabled_reason] : undefined
  return (
    <>
      {w.created_by !== undefined && <span className="block text-micro font-normal wrap-anywhere text-muted">Added by {w.created_by?.name || 'an unknown account'}</span>}
      {reason && <span className="block text-micro font-normal wrap-anywhere text-secondary">{reason}</span>}
    </>
  )
}

const DELIVERY: Record<string, { label: string; tone: 'neutral' | 'success' | 'warning' | 'danger' }> = {
  pending: { label: 'Pending', tone: 'neutral' },
  succeeded: { label: 'Delivered', tone: 'success' },
  failed: { label: 'Retrying', tone: 'warning' },
  dead: { label: 'Given up', tone: 'danger' },
}

/** DeliveryStatus shows how far a delivery is. */
export function DeliveryStatus({ status }: { status: string }) {
  const s = Object.hasOwn(DELIVERY, status) ? DELIVERY[status]! : { label: status, tone: 'neutral' as const }
  return <Badge tone={s.tone}>{s.label}</Badge>
}

/** useWebhookActions are the changes to webhooks, with their announcements. */
export function useWebhookActions() {
  const client = useClient()
  const invalidate = [['webhooks'], ['webhook-deliveries']]
  const post = <T,>(path: string) => client.request<T>(path, { method: 'POST' })
  return {
    /** Loads the current version: a change names the version it is based on. */
    load: (id: string) => client.requestVersioned<Webhook>(one(id)),
    test: useAppMutation({
      mutationFn: (w: Webhook) => post<Delivery>(one(w.id, '/test')),
      invalidate,
      onSuccess: (d, w) => {
        const http = d.response_status ? ` with HTTP ${d.response_status}` : ''
        if (d.status === 'succeeded') announce(`${w.name} answered${http}.`, 'success')
        else if (d.status === 'pending') announce('Not delivered yet. It is still waiting to be sent.')
        else announce(`The test to ${w.name} failed${d.last_error ? `: ${d.last_error}` : `${http}.`}`, 'error')
      },
    }),
    rotate: useAppMutation({ mutationFn: (w: Webhook) => post<WebhookWithSecret>(one(w.id, '/rotate-secret')), invalidate, forget: true }),
    remove: useAppMutation({ mutationFn: (w: Webhook) => client.request(one(w.id), { method: 'DELETE' }), invalidate, success: (_, w) => `${w.name} was deleted.` }),
    retry: useAppMutation({ mutationFn: (d: Delivery) => post<Delivery>(`/webhook-deliveries/${encodeURIComponent(d.id)}/retry`), invalidate, success: 'The delivery was queued again.' }),
  }
}

/** WebhookSecretDialog shows a new signing secret, once. */
export function WebhookSecretDialog({ webhook, rotated, onClose }: { webhook: WebhookWithSecret; rotated?: boolean; onClose: () => void }) {
  return (
    <SecretOnceDialog
      title="Copy the signing secret now"
      description={rotated ? `Deliveries to ${webhook.name} are signed with this one from now on. It is shown only once.` : `The receiver uses it to check that deliveries come from this server. It is shown only once.`}
      label="Signing secret"
      secret={webhook.secret}
      onClose={onClose}
    />
  )
}

export interface DeliveriesTableProps {
  /** Only those of one webhook. */
  webhookId?: string
  columns?: (own: Column<Delivery>[]) => Column<Delivery>[]
}

/** DeliveriesTable lists deliveries, newest first, and sends failed ones again. */
export function DeliveriesTable({ webhookId, columns: change }: DeliveriesTableProps) {
  const client = useClient()
  const q = useInfiniteQuery(deliveriesQuery(client, webhookId ? { webhook_id: webhookId } : {}))
  const hooks = useQuery({ ...webhooksQuery(client), enabled: !webhookId })
  const manage = useCan('webhooks:manage')
  const { retry } = useWebhookActions()
  const own: Column<Delivery>[] = [
    {
      id: 'event_type',
      header: 'Event',
      rowHeader: true,
      cell: (d) => (
        <div className="min-w-0 py-1.5">
          <span className="block truncate font-mono text-[12.5px] text-primary">{d.event_type}</span>
          {!webhookId && <span className="block truncate text-meta font-normal text-muted">{hooks.data?.find((w) => w.id === d.webhook_id)?.name ?? d.webhook_id}</span>}
          {d.last_error && <span className="block text-meta font-normal break-words text-danger-fg">{d.last_error}</span>}
        </div>
      ),
    },
    { id: 'status', header: 'State', width: '6.5rem', cell: (d) => <DeliveryStatus status={d.status} /> },
    {
      id: 'answer',
      header: 'Answer',
      width: '9rem',
      from: 'sm',
      cell: (d) => (
        <span className="tabular text-secondary">
          {d.response_status > 0 ? `HTTP ${d.response_status}` : d.attempts > 0 ? 'No answer' : '–'}
          {d.duration_ms > 0 && <span className="text-muted"> in {formatDuration(d.duration_ms)}</span>}
        </span>
      ),
    },
    {
      id: 'time',
      header: 'Time',
      width: '9rem',
      from: 'sm',
      cell: (d) => (
        <span className="text-muted">
          <RelativeTime value={d.delivered_at ?? d.created_at} />
          {d.status === 'failed' && d.next_attempt_at && <span className="block text-micro font-normal">next <RelativeTime value={d.next_attempt_at} /></span>}
        </span>
      ),
    },
  ]
  return (
    <DataTable
      label="Deliveries"
      mode="server"
      columns={change ? change(own) : own}
      rows={flatPages(q.data)}
      rowId={(d) => d.id}
      rowLabel={(d) => d.event_type}
      rowActions={manage ? (d) => [(d.status === 'dead' || d.status === 'failed') && { label: 'Send again', icon: <RotateCcw />, disabled: retry.isPending, onSelect: () => retry.mutate(d) }] : undefined}
      loadMore={q}
      error={q.error}
      errorTitle={q.data ? 'The deliveries could not be reloaded' : 'The deliveries could not be loaded'}
      onRetry={() => q.refetch()}
      empty={<EmptyState icon={Inbox} title="Nothing delivered yet" description="Deliveries appear here when a matching event happens, or after a test." />}
    />
  )
}

export interface WebhookListProps extends Partial<SettingsSectionProps> {
  columns?: (own: Column<Webhook>[]) => Column<Webhook>[]
  rowActions?: (webhook: Webhook, own: RowAction[]) => (RowAction | false | null | undefined)[]
  /** Replaces the dialog that creates and changes webhooks. */
  renderDialog?: (o: WebhookDialogProps) => React.ReactNode
  empty?: React.ReactNode
}

type Open = { kind: 'form'; webhook?: Versioned<Webhook> } | { kind: 'rotate' | 'delete'; webhook: Webhook }
type Secret = { webhook: WebhookWithSecret; rotated?: boolean }

/** WebhookList manages the webhooks. A webhook opens in a drawer with its deliveries. */
export function WebhookList({ columns: change, rowActions, renderDialog = (o) => <WebhookDialog {...o} />, empty, ...section }: WebhookListProps) {
  const q = useQuery(webhooksQuery(useClient()))
  const manage = useCan('webhooks:manage')
  const { load, test, rotate, remove } = useWebhookActions()
  const [open, setOpen] = React.useState<Open>()
  const [selected, setSelected] = React.useState<string>()
  const current = q.data?.find((w) => w.id === selected)
  // Apart from what else is open: an answer with a secret must neither replace a form nor get lost.
  const [secrets, setSecrets] = React.useState<readonly Secret[]>([])
  const latest = useLatest()
  const show = (next: Open) => {
    latest.drop()
    setOpen(next)
  }
  const select = (id: string) => {
    latest.drop()
    setSelected(id)
  }
  const showSecret = (secret: Secret) => {
    latest.drop()
    setSecrets((all) => [...all, secret])
  }
  const edit = (w: Webhook) =>
    latest.load(
      w.id,
      () => load(w.id),
      (webhook) => setOpen({ kind: 'form', webhook }),
    )
  const form = open?.kind === 'form' ? open : undefined
  // Closes only the form it belongs to, also when it says so late.
  const closeForm = () => setOpen((now) => (now === form ? undefined : now))
  const closeConfirm = (o: boolean) => !o && setOpen(undefined)
  const actionsFor = (w: Webhook): RowAction[] =>
    manage
      ? [
          { label: 'Change', icon: <Pencil />, onSelect: () => void edit(w) },
          { label: 'Send test', icon: <Send />, disabled: test.isPending, onSelect: () => test.mutate(w) },
          { label: 'New signing secret', icon: <KeyRound />, onSelect: () => show({ kind: 'rotate', webhook: w }) },
          { label: 'Delete', icon: <Trash2 />, destructive: true, separated: true, onSelect: () => show({ kind: 'delete', webhook: w }) },
        ]
      : []
  const own: Column<Webhook>[] = [
    {
      id: 'name',
      header: 'Webhook',
      rowHeader: true,
      // Without a limit a long address makes the column, and so the table, wider: a cell is not cut short.
      // The smallest width keeps the column from giving all its room to the others.
      className: 'min-w-36 max-w-0',
      cell: (w) => (
        <div className="min-w-0 py-1">
          <span className="flex items-center gap-2">
            <button type="button" onClick={() => select(w.id)} className="block max-w-full min-w-0 truncate text-left font-medium text-primary hover:underline">
              {w.name}
            </button>
            {latest.loading === w.id && <Spinner size={14} />}
          </span>
          <span title={w.url} className="block truncate font-mono text-micro font-normal text-muted">{w.url}</span>
          <WebhookOrigin webhook={w} />
        </div>
      ),
    },
    { id: 'events', header: 'Events', width: '13rem', from: 'md', cell: (w) => (w.event_types?.length ? <span title={w.event_types.join(', ')} className="block max-w-46 truncate font-mono text-[12px]">{w.event_types.join(', ')}</span> : <span className="text-muted">All</span>) },
    { id: 'last', header: 'Last delivery', width: '9rem', from: 'sm', cell: (w) => (w.last_delivery_at ? <RelativeTime value={w.last_delivery_at} className="text-muted" /> : <span className="text-muted">Never</span>) },
    { id: 'status', header: 'State', width: '7rem', cell: (w) => <WebhookStatus webhook={w} /> },
  ]
  const add = manage && (
    <Button variant="primary" onClick={() => show({ kind: 'form' })}>
      <Plus aria-hidden="true" /> New webhook
    </Button>
  )
  return (
    <SettingsSection title="Webhooks" description="Failed deliveries are tried again, with growing pauses." bare actions={add} {...section}>
      <DataTable
        label="Webhooks"
        columns={change ? change(own) : own}
        rows={q.data}
        rowId={(w) => w.id}
        rowHeight={48}
        rowLabel={(w) => w.name}
        onRowClick={(w) => select(w.id)}
        selectedId={selected}
        rowActions={manage || rowActions ? (w) => dropping(latest.drop, rowActions ? rowActions(w, actionsFor(w)) : actionsFor(w)) : undefined}
        error={q.error}
        errorTitle={q.data ? 'The webhooks could not be reloaded' : 'The webhooks could not be loaded'}
        onRetry={() => q.refetch()}
        empty={empty ?? <EmptyState icon={WebhookIcon} title="No webhooks yet" description="A webhook tells another service what happens here." />}
      />
      <Drawer open={!!current} onOpenChange={(o) => !o && setSelected(undefined)}>
        {current && (
          <DrawerContent
            width={600}
            title={current.name}
            description={<span className="font-mono text-[12.5px] break-all">{current.url}</span>}
            actions={
              manage && (
                <Button size="sm" loading={test.isPending} onClick={() => test.mutate(current)}>
                  <Send aria-hidden="true" /> Send test
                </Button>
              )
            }
          >
            <WebhookDetail webhook={current} />
          </DrawerContent>
        )}
      </Drawer>
      {form &&
        renderDialog({
          webhook: form.webhook,
          onClose: closeForm,
          onCreated: (webhook) => {
            closeForm()
            showSecret({ webhook })
          },
        })}
      {open?.kind === 'rotate' && (
        <ConfirmDialog
          open
          onOpenChange={closeConfirm}
          title={`New signing secret for ${open.webhook.name}?`}
          description="The old secret stops signing at once. The receiver needs the new one, or it will refuse deliveries."
          confirmLabel="Replace secret"
          onConfirm={async () => {
            const webhook = await rotate.mutateAsync(open.webhook)
            setOpen(undefined)
            showSecret({ webhook, rotated: true })
          }}
        />
      )}
      {open?.kind === 'delete' && (
        <ConfirmDialog open onOpenChange={closeConfirm} tone="danger" title={`Delete ${open.webhook.name}?`} description="Waiting deliveries are dropped, and the history goes with it." confirmLabel="Delete webhook" onConfirm={() => remove.mutateAsync(open.webhook)} />
      )}
      {secrets[0] && <WebhookSecretDialog key={secrets[0].webhook.id + secrets[0].webhook.secret} webhook={secrets[0].webhook} rotated={secrets[0].rotated} onClose={() => setSecrets((all) => all.slice(1))} />}
    </SettingsSection>
  )
}

/** WebhookDetail is the content of the drawer: deliveries and settings of a webhook. */
export function WebhookDetail({ webhook: w }: { webhook: Webhook }) {
  return (
    <Tabs defaultValue="deliveries">
      <Tabs.List>
        <Tabs.Trigger value="deliveries">Deliveries</Tabs.Trigger>
        <Tabs.Trigger value="details">Details</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="deliveries" className="pt-4">
        <DeliveriesTable webhookId={w.id} />
      </Tabs.Content>
      <Tabs.Content value="details" className="pt-4">
        <KVList
          items={[
            { label: 'State', value: <WebhookStatus webhook={w} /> },
            { label: 'Events', value: w.event_types?.length ? <span className="flex flex-wrap gap-1">{w.event_types.map((t) => <Code key={t}>{t}</Code>)}</span> : 'Every event' },
            { label: 'Timeout', value: `${w.timeout_seconds} s` },
            { label: 'Attempts', value: `Up to ${w.max_attempts}` },
            { label: 'Secret', value: w.secret_hint ? `…${w.secret_hint}` : '–', mono: true },
            { label: 'Created', value: <Timestamp value={w.created_at} /> },
            { label: 'ID', value: w.id, mono: true },
          ]}
        />
      </Tabs.Content>
    </Tabs>
  )
}

/** WebhookPolicyForm says which addresses webhooks may reach. */
export function WebhookPolicyForm() {
  const settings = useSettings<WebhookPolicy>('webhooks')
  return (
    <SectionForm settings={settings} noun="The webhook settings">
      <SettingsSection title="Addresses" description="Public https:// addresses are always allowed.">
        <div className="flex flex-col gap-(--space-form)">
          <SettingsSwitchField name="allow_http" label="Allow http://" hint="Deliveries are then readable on the way." />
          <SettingsLinesField name="allowed_networks" label="Private networks webhooks may reach" placeholder="10.0.5.0/24" hint="One per line. Empty: none." />
        </div>
      </SettingsSection>
    </SectionForm>
  )
}

/** WebhookFormat explains what a receiver gets and how to check it. `header` starts the names of the headers, such as Starter. */
export function WebhookFormat({ header, ...props }: Partial<SettingsSectionProps> & { header: string }) {
  const headers = [
    'Content-Type: application/json',
    `${header}-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`,
    `${header}-Event-Id: <id>`,
    `${header}-Event-Type: user.created`,
    `${header}-Delivery-Id: <id>`,
  ].join('\n')
  const app = header.toLowerCase()
  const body = JSON.stringify({ id: '<id>', source: app, type: `${app}.user.created.v1`, subject: `evt.${app}.user.created`, time: '2026-01-31T12:00:00Z', specversion: '1.0', data: { id: '<id>', name: 'example' } }, null, 2)
  return (
    <SettingsSection
      title="Receiving deliveries"
      description={
        <>
          Each delivery is a POST of a CloudEvents envelope. Compute the HMAC-SHA256 of <Code>{'<t>.<body>'}</Code> with the secret, compare it with the signature, and refuse old timestamps. Any 2xx answer counts as delivered.
        </>
      }
      bare
      {...props}
    >
      <div className="flex flex-col gap-4">
        <CodeBlock caption="Headers" language="http" code={headers} copyLabel="Copy headers" />
        <CodeBlock caption="Example body" language="json" code={body} copyLabel="Copy example" />
      </div>
    </SettingsSection>
  )
}

export interface WebhooksPageProps extends PageProps<'webhooks' | 'deliveries' | 'policy' | 'format'>, Pick<WebhookListProps, 'columns' | 'rowActions' | 'renderDialog'> {
  /** Start of the names of the delivery headers, such as Starter; the format is explained when it is given. */
  header?: string
}

/** WebhooksPage manages webhooks, shows their deliveries and says which addresses they may reach. */
export function WebhooksPage({ columns, rowActions, renderDialog, header, ...page }: WebhooksPageProps) {
  const mayRead = useCan('settings:read')
  return (
    <SectionedPage
      title="Webhooks"
      description="Tell other services what happens here."
      page={page}
      sections={{
        webhooks: <WebhookList {...{ columns, rowActions, renderDialog }} />,
        deliveries: (
          <SettingsSection title="Latest deliveries" bare>
            <DeliveriesTable />
          </SettingsSection>
        ),
        policy: mayRead ? <WebhookPolicyForm /> : null,
        format: header ? <WebhookFormat header={header} /> : null,
      }}
    />
  )
}
