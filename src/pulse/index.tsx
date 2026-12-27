import * as React from 'react'
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query'
import { PlugZap } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { QueryBoundary } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { MetricCard } from '../components/card.js'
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

const STATES: Record<string, { label: string; dot: string }> = {
  connected: { label: 'Connected', dot: 'bg-success' },
  connecting: { label: 'Connecting', dot: 'bg-warning animate-pulse' },
  error: { label: 'Error', dot: 'bg-danger' },
  disabled: { label: 'Off', dot: 'bg-faint' },
}

/** PulseConnection shows the connection and the outbox, and tests it. */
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
  return (
    <SettingsSection
      title="Connection"
      description="Events go to Pulse through an outbox that survives restarts."
      actions={
        manage && (
          <Button onClick={() => test.mutate()} loading={test.isPending}>
            <PlugZap aria-hidden="true" /> Test connection
          </Button>
        )
      }
      {...props}
    >
      <QueryBoundary query={q} title="The state of Pulse could not be loaded">
        {(s) => {
          const state = STATES[s.state] ?? { label: s.state, dot: 'bg-faint' }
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
              {s.error && <Notice tone="danger">{s.error}</Notice>}
              {s.last_error && s.last_error !== s.error && (
                <Notice tone="warning" title="Last failed publish">
                  {s.last_error}
                </Notice>
              )}
            </div>
          )
        }}
      </QueryBoundary>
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
