import * as React from 'react'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlugZap } from 'lucide-react'
import { ApiError, type BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation, useStoringMutation } from '../api/mutation.js'
import { QueryBoundary } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { MetricCard } from '../components/card.js'
import { ConfirmDialog } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { RelativeTime } from '../components/time.js'
import { announce } from '../core/announce.js'
import { cn } from '../core/cn.js'
import { formatCount } from '../core/format.js'
import { useCan } from '../permissions/index.js'
import { SettingsFields, SettingsSecretField, SettingsSwitchField, SettingsTextArea, SettingsTextField } from '../settings/fields.js'
import { SectionedPage, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'
import { SectionForm, type FormErrors } from '../settings/section-form.js'
import { useSettings } from '../settings/use-settings.js'

/** PulseStatus is the connection to Pulse, the event bus events are published to. */
export interface PulseStatus {
  state: 'disabled' | 'connecting' | 'connected' | 'error'
  error?: string
  url?: string
  client_id?: string
  since?: string
  /** Events waiting in the outbox. */
  pending: number
  published: number
  /** Events given up after repeated failures. */
  dead: number
  last_error?: string
  /** The event at the head of the queue that Pulse refuses while connected. All later ones wait behind it. */
  refused?: PulseRefused
}

/** PulseRefused is an event that Pulse keeps refusing. */
export interface PulseRefused {
  id: string
  subject: string
  error: string
  since: string
}

/** PulseSettings is the section "pulse". The credentials are never returned. */
export interface PulseSettings {
  enabled: boolean
  url: string
  prefix: string
  ca: string
  has_credentials: boolean
}

export const pulseStatusQuery = (client: BaseClient) => queryOptions({ queryKey: ['pulse'], queryFn: ({ signal }) => client.request<PulseStatus>('/pulse/status', { signal }), refetchInterval: 15_000 })

/** How many events wait behind the refused one, which is counted among the waiting. */
const behind = (n: number) => (n < 1 ? 'No other event waits behind it.' : n === 1 ? '1 event waits behind it.' : `${formatCount(n)} events wait behind it.`)

const STATES: Record<string, { label: string; dot: string }> = {
  connected: { label: 'Connected', dot: 'bg-success' },
  connecting: { label: 'Connecting', dot: 'bg-warning animate-pulse' },
  error: { label: 'Error', dot: 'bg-danger' },
  disabled: { label: 'Off', dot: 'bg-faint' },
}

/** Says that the event is not the one that waits any more. The other 409s are the client's own, about the session. */
const gone = (e: unknown) => e instanceof ApiError && (e.status === 404 || (e.status === 409 && e.code !== 'user_changed' && e.code !== 'session_renewed'))

/** PulseConnection shows the connection and the outbox, tests it, and gives up an event that Pulse refuses. */
export function PulseConnection(props: Partial<SettingsSectionProps>) {
  const client = useClient()
  const qc = useQueryClient()
  const q = useQuery(pulseStatusQuery(client))
  const manage = useCan('settings:manage')
  const test = useAppMutation({
    mutationFn: () => client.request<PulseStatus>('/pulse/test', { method: 'POST' }),
    onSuccess: (s) => {
      qc.setQueryData(pulseStatusQuery(client).queryKey, s)
      const why = s.error || s.last_error
      if (s.state === 'connected') announce('Pulse answered. Events can be published.', 'success')
      else announce(s.state === 'disabled' ? 'Pulse is off.' : `Pulse did not answer${why ? `: ${why}` : '.'}`, s.state === 'disabled' ? 'info' : 'error')
    },
  })
  // Kept apart from the status, which is loaded again while the question is open.
  const [asked, setAsked] = React.useState<PulseRefused>()
  // As the status says it now, also while the question is open.
  const waiting = (q.data?.pending ?? 0) - 1
  // The button that asked goes with its event. Once the dialog is off the page, a
  // focus that was lost with the button moves to "Test connection", which stays.
  const [question, setQuestion] = React.useState<HTMLElement | null>(null)
  const [left, setLeft] = React.useState<string>()
  const stays = React.useRef<HTMLButtonElement>(null)
  const head = q.data?.refused?.id
  React.useEffect(() => {
    // Until the status is loaded again, the event can still be shown.
    if (!left || question || head === left) return
    // After the dialog has tried to give the focus back.
    const timer = setTimeout(() => {
      if (!head && document.activeElement === document.body) stays.current?.focus()
      setLeft(undefined)
    })
    return () => clearTimeout(timer)
  }, [left, question, head])
  const giveUp = useStoringMutation({
    mutationFn: async (id: string) => {
      try {
        return await client.request<PulseStatus>(`/pulse/events/${encodeURIComponent(id)}/give-up`, { method: 'POST' })
      } catch (e) {
        if (gone(e)) return null
        throw e
      }
    },
    // A load that started before would bring the event back.
    store: (s) => s && qc.cancelQueries({ queryKey: pulseStatusQuery(client).queryKey }),
    onSuccess: (s, id) => {
      setLeft(id)
      if (s) {
        qc.setQueryData(pulseStatusQuery(client).queryKey, s)
        announce('The event was given up.', 'success')
      } else {
        void qc.invalidateQueries({ queryKey: pulseStatusQuery(client).queryKey })
        announce('That event no longer waits to be given up. It may have been sent meanwhile.')
      }
    },
  })
  return (
    <SettingsSection
      title="Connection"
      description="Events go to Pulse through an outbox that survives restarts."
      actions={
        manage && (
          <Button ref={stays} onClick={() => test.mutate()} loading={test.isPending}>
            <PlugZap aria-hidden="true" /> Test connection
          </Button>
        )
      }
      {...props}
    >
      <QueryBoundary query={q} title="The state of Pulse could not be loaded">
        {(s) => {
          const state = Object.hasOwn(STATES, s.state) ? STATES[s.state]! : { label: s.state, dot: 'bg-faint' }
          return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <span className="flex items-center gap-2" role="status">
                  <span aria-hidden="true" className={cn('size-2 rounded-full', state.dot)} />
                  <span className="text-item text-primary">{state.label}</span>
                </span>
                {s.url && <span className="truncate font-mono text-[12.5px] text-secondary">{s.url}</span>}
                {s.client_id && <Badge>client {s.client_id}</Badge>}
                {s.since && (
                  <span className="text-meta font-normal text-muted">
                    since <RelativeTime value={s.since} />
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:max-w-lg sm:grid-cols-3">
                <MetricCard label="Waiting" value={formatCount(s.pending)} />
                <MetricCard label="Published" value={formatCount(s.published)} />
                <MetricCard label="Given up" value={<span className={s.dead > 0 ? 'text-danger-fg' : undefined}>{formatCount(s.dead)}</span>} />
              </div>
              {s.refused && (
                <div className="flex flex-col items-start gap-2">
                  {/* An alert is read out whole when it changes: what changes by itself stays outside. */}
                  <Notice tone="danger" title="Pulse refuses an event, and later ones wait behind it" className="self-stretch">
                    <p className="font-mono text-[12.5px] break-all">{s.refused.subject}</p>
                    <p>{s.refused.error}</p>
                  </Notice>
                  <p className="text-meta font-normal text-muted">
                    First refused <RelativeTime value={s.refused.since} />. {behind(s.pending - 1)}
                  </p>
                  {manage && <Button onClick={() => setAsked(s.refused)}>Give up this event</Button>}
                </div>
              )}
              {s.error && s.error !== s.refused?.error && <Notice tone="danger">{s.error}</Notice>}
              {s.last_error && s.last_error !== s.error && s.last_error !== s.refused?.error && (
                <Notice tone="warning" title="Last failed publish">
                  {s.last_error}
                </Notice>
              )}
            </div>
          )
        }}
      </QueryBoundary>
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(undefined)}
        tone="danger"
        title="Give up this event?"
        description={
          <>
            <span ref={setQuestion} className="font-mono break-all">
              {asked?.subject}
            </span>{' '}
            is not sent to Pulse and is counted under “Given up”.{waiting > 0 && ' Pulse then gets the events behind it, in order.'}
          </>
        }
        confirmLabel="Give up event"
        onConfirm={() => asked && giveUp.mutateAsync(asked.id)}
      />
    </SettingsSection>
  )
}

/** checkPulse finds what is wrong with the settings before they are sent. */
export function checkPulse(d: Record<string, unknown>): FormErrors {
  const out: FormErrors = {}
  const text = (k: string) => String(d[k] ?? '').trim()
  if (d.enabled === true && !text('url')) out.url = 'Enter the address of Pulse'
  else if (text('url') && !/^(nats|tls|wss?):\/\/\S+$/.test(text('url'))) out.url = 'An address such as tls://pulse.example.com:4222'
  if (!text('prefix')) out.prefix = 'Enter a subject prefix'
  const c = d.credentials as { action?: string; value?: string } | undefined
  if (c?.action === 'replace' && c.value && !c.value.includes('-----BEGIN NATS USER JWT-----')) out.credentials = 'Paste the whole .creds file, with its JWT and seed'
  return out
}

/** PulseSettingsForm edits the connection. Stored credentials are kept until they are replaced or removed. */
export function PulseSettingsForm({ children }: { children?: React.ReactNode }) {
  const settings = useSettings<PulseSettings>('pulse')
  return (
    <SectionForm settings={settings} noun="The Pulse settings" secrets={['credentials']} validate={checkPulse} invalidate={[['pulse']]}>
      <SettingsSection title="Settings">
        <div className="flex flex-col gap-(--space-form)">
          <SettingsSwitchField name="enabled" label="Publish to Pulse" hint="Off: events still go to webhooks." />
          <SettingsFields>
            <SettingsTextField name="url" label="Address" mono placeholder="tls://pulse.example.com:4222" />
            <SettingsTextField name="prefix" label="Subject prefix" mono placeholder="evt.app" hint="Subjects of events start with it." />
          </SettingsFields>
        </div>
      </SettingsSection>
      <SettingsSection title="Security" description="The server signs in to Pulse with a credentials file of its own.">
        <div className="flex flex-col gap-(--space-form)">
          <SettingsSecretField name="credentials" label="Credentials (.creds)" multiline placeholder="-----BEGIN NATS USER JWT-----" hint="The content of the .creds file Pulse issued. It is not shown again." />
          <SettingsTextArea name="ca" label="Certificate authority" mono placeholder="-----BEGIN CERTIFICATE-----" hint="PEM certificate, when that of Pulse is not publicly trusted." />
        </div>
      </SettingsSection>
      {children}
    </SectionForm>
  )
}

/** PulsePage connects the server to Pulse. */
export function PulsePage(page: PageProps<'connection' | 'settings'>) {
  return <SectionedPage title="Pulse" description="Publish what happens here to the Pulse event bus." page={page} sections={{ connection: <PulseConnection />, settings: <PulseSettingsForm /> }} />
}
