import * as React from 'react'
import { infiniteQueryOptions, queryOptions, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Bot } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { cursorPaging, flatPages, QueryBoundary, type CursorPage } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Checkbox } from '../components/choice.js'
import { CodeBlock, CopyButton } from '../components/code-block.js'
import { KVList } from '../components/data-list.js'
import { EmptyState, Skeleton } from '../components/feedback.js'
import { SearchInput } from '../components/input.js'
import { RelativeTime } from '../components/time.js'
import { Code } from '../components/typography.js'
import { formatDuration } from '../core/format.js'
import { NavLink } from '../navigation/adapter.js'
import { useAppInfo } from '../navigation/app-info.js'
import { SettingsField, SettingsSwitchField } from '../settings/fields.js'
import { SectionedPage, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'
import { SectionForm } from '../settings/section-form.js'
import { useSettings } from '../settings/use-settings.js'
import { DataTable, type Column } from '../tables/index.js'

/** McpTool is an operation offered to MCP clients. */
export interface McpTool {
  name: string
  title: string
  description: string
  /** read, write or destructive. */
  class: string
  /** What the caller's token needs. */
  permission?: string
  /** Offered, as far as the settings go. */
  enabled: boolean
}

/** McpCall is a tool call in the activity log. */
export interface McpCall {
  id: string
  at: string
  user_id: string
  username: string
  token_id: string
  tool: string
  /** ok, or how the call failed. */
  outcome: string
  /** HTTP status of the API's answer; 0: it was not called. */
  status: number
  duration_ms: number
}

/** McpSettings is the section "mcp". */
export interface McpSettings {
  read_only: boolean
  disabled_tools: string[] | null
}

export const mcpToolsQuery = (client: BaseClient) => queryOptions({ queryKey: ['mcp-tools'], queryFn: async ({ signal }) => (await client.request<{ items: McpTool[] | null }>('/mcp-tools', { signal })).items ?? [] })
export interface McpActivityFilters {
  tool?: string
  user_id?: string
  outcome?: string
}
export const mcpActivityQuery = (client: BaseClient, filters: McpActivityFilters = {}) =>
  infiniteQueryOptions({
    queryKey: ['mcp-activity', filters],
    queryFn: ({ signal, pageParam }) => client.request<CursorPage<McpCall>>('/mcp-activity', { signal, query: { ...filters, cursor: pageParam, limit: 25 } }),
    ...cursorPaging,
  })

/** What stands in for a token. */
const TOKEN = '<your API token>'

export interface McpConnection {
  /** Name of the server in the client's configuration, such as starter. */
  name: string
  endpoint: string
  token?: string
}

/** claudeCodeCommand adds the server to Claude Code. */
export const claudeCodeCommand = ({ name, endpoint, token = TOKEN }: McpConnection) => `claude mcp add --transport http ${name} ${endpoint} --header "Authorization: Bearer ${token}"`

/** mcpRemoteConfig is the entry for clients that start a command, through the mcp-remote bridge. The token goes in env, so the arguments hold no secret. */
export function mcpRemoteConfig({ name, endpoint, token = TOKEN }: McpConnection): string {
  const variable = `${name.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}_TOKEN`
  return JSON.stringify({ mcpServers: { [name]: { command: 'npx', args: ['-y', 'mcp-remote', endpoint, '--header', `Authorization: Bearer \${${variable}}`], env: { [variable]: token } } } }, null, 2)
}

export interface McpConnectProps extends Partial<SettingsSectionProps> {
  /** Name of the server in the client's configuration (default: the host). */
  name?: string
  /** Address (default: /mcp of this origin). */
  endpoint?: string
  /** Where API tokens are made (default /settings/tokens). */
  tokensPath?: string
}

/** McpConnect says how to connect an assistant: the address and ready-made snippets. */
export function McpConnect({ name: given, endpoint = `${window.location.origin}/mcp`, tokensPath = '/settings/tokens', children, ...props }: McpConnectProps) {
  const app = useAppInfo().name
  const name = given ?? (app.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'server')
  const c = { name, endpoint }
  return (
    <SettingsSection
      title="Connect"
      description={
        <>
          Assistants call the server&apos;s API as tools. They sign in with an{' '}
          <NavLink to={tokensPath} className="text-accent-fg underline underline-offset-4">
            API token
          </NavLink>{' '}
          and may do what it allows.
        </>
      }
      bare
      {...props}
    >
      <div className="flex flex-col gap-4">
        <KVList
          items={[
            {
              label: 'Address',
              value: (
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px] break-all">{endpoint}</span>
                  <CopyButton text={endpoint} label="Copy address" iconOnly />
                </span>
              ),
            },
            { label: 'Transport', value: 'Streamable HTTP' },
            { label: 'Header', value: <Code>Authorization: Bearer {TOKEN}</Code> },
          ]}
        />
        <CodeBlock caption="Claude Code" language="shell" code={claudeCodeCommand(c)} copyLabel="Copy command" />
        <CodeBlock caption="Clients that start a command, such as Claude Desktop" language="json" code={mcpRemoteConfig(c)} copyLabel="Copy configuration" />
        {children}
      </div>
    </SettingsSection>
  )
}

const classes: Record<string, { label: string; tone: 'neutral' | 'warning' | 'danger' }> = { read: { label: 'Reads', tone: 'neutral' }, write: { label: 'Changes', tone: 'warning' }, destructive: { label: 'Deletes', tone: 'danger' } }

/** McpToolClass shows whether a tool only reads. */
export function McpToolClass({ value }: { value: string }) {
  const c = Object.hasOwn(classes, value) ? classes[value]! : { label: value, tone: 'neutral' as const }
  return <Badge tone={c.tone}>{c.label}</Badge>
}

/** McpToolPicker is the list of tools with a checkbox each. `disabled` are the names that are not offered. */
export function McpToolPicker({ tools, disabled, onChange, locked, readOnly }: { tools: readonly McpTool[]; disabled: readonly string[]; onChange: (disabled: string[]) => void; locked?: boolean; readOnly?: boolean }) {
  const [search, setSearch] = React.useState('')
  const id = React.useId()
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = tools.filter((t) => words.every((w) => `${t.name} ${t.title} ${t.description}`.toLowerCase().includes(w)))
  return (
    <div className="flex flex-col gap-3">
      <SearchInput value={search} onValueChange={setSearch} placeholder="Find a tool" aria-label="Find a tool" className="max-w-xs" />
      <ul aria-label="Tools" className="max-h-[28rem] divide-y divide-subtle overflow-y-auto rounded-md border border-default">
        {shown.map((t) => (
          <li key={t.name} className="flex items-start gap-3 px-3 py-2">
            <Checkbox
              id={`${id}-${t.name}`}
              className="mt-0.5"
              checked={!disabled.includes(t.name)}
              disabled={locked}
              onCheckedChange={(on) => onChange(on === true ? disabled.filter((x) => x !== t.name) : [...disabled, t.name])}
            />
            <label htmlFor={`${id}-${t.name}`} className="min-w-0 flex-1">
              <span className="block font-mono text-[12.5px] text-primary">{t.name}</span>
              <span className="block text-meta font-normal text-muted">{t.title || t.description}</span>
              {readOnly && t.class !== 'read' && <span className="block text-meta font-normal text-warning-fg">Not offered while only reading is allowed.</span>}
            </label>
            <McpToolClass value={t.class} />
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-4 text-center text-[13px] text-muted">No tool matches.</li>}
      </ul>
    </div>
  )
}

/** McpSettingsForm limits what MCP clients may do, below what their token may. */
export function McpSettingsForm({ children }: { children?: React.ReactNode }) {
  const settings = useSettings<McpSettings>('mcp')
  const tools = useQuery(mcpToolsQuery(useClient()))
  return (
    <SectionForm settings={settings} noun="The MCP settings" invalidate={[['mcp-tools']]}>
      {(draft) => (
        <SettingsSection title="Tools" description="These limits hold for every client, whatever its token allows.">
          <div className="flex flex-col gap-(--space-form)">
            <SettingsSwitchField name="read_only" label="Only reading" hint="Offer only tools that change nothing." />
            <QueryBoundary query={tools} title="The tools could not be loaded" loading={<Skeleton className="h-48" />} empty={<EmptyState icon={Bot} title="No tools" />}>
              {(list) => (
                <SettingsField<string[] | null> name="disabled_tools" label="Offered tools">
                  {({ value, set, locked }) => <McpToolPicker tools={list} disabled={value ?? []} onChange={set} locked={locked} readOnly={draft.read_only === true} />}
                </SettingsField>
              )}
            </QueryBoundary>
            {children}
          </div>
        </SettingsSection>
      )}
    </SectionForm>
  )
}

/** McpOutcome shows how a call ended. */
export function McpOutcome({ call: c }: { call: Pick<McpCall, 'outcome' | 'status'> }) {
  const ok = c.outcome === 'ok'
  return (
    <Badge tone={ok ? 'success' : c.status >= 500 ? 'danger' : 'warning'}>
      {ok ? 'OK' : (c.outcome || 'unknown').replaceAll('_', ' ')}
      {!ok && c.status > 0 && ` ${c.status}`}
    </Badge>
  )
}

const callColumns: Column<McpCall>[] = [
  { id: 'at', header: 'Time', width: '8rem', cell: (c) => <RelativeTime value={c.at} className="tabular text-muted" /> },
  { id: 'tool', header: 'Tool', rowHeader: true, cell: (c) => <span className="block truncate font-mono text-[12.5px] text-primary">{c.tool}</span> },
  { id: 'username', header: 'User', width: '9rem', from: 'sm', cell: (c) => c.username || '–' },
  { id: 'duration', header: 'Took', width: '6rem', align: 'right', from: 'md', cell: (c) => <span className="tabular text-muted">{formatDuration(c.duration_ms)}</span> },
  { id: 'outcome', header: 'Outcome', width: '9rem', cell: (c) => <McpOutcome call={c} /> },
]

/** McpActivity lists the latest tool calls. Arguments and results are not kept. */
export function McpActivity({ filters, columns, ...props }: Partial<SettingsSectionProps> & { filters?: McpActivityFilters; columns?: (own: Column<McpCall>[]) => Column<McpCall>[] }) {
  const q = useInfiniteQuery(mcpActivityQuery(useClient(), filters))
  return (
    <SettingsSection title="Activity" description="The latest tool calls. Arguments and results are not kept." bare {...props}>
      <DataTable
        label="Tool calls"
        mode="server"
        columns={columns ? columns(callColumns) : callColumns}
        rows={flatPages(q.data)}
        rowId={(c) => c.id}
        loadMore={q}
        error={q.error}
        errorTitle={q.data ? 'The activity could not be reloaded' : 'The activity could not be loaded'}
        onRetry={() => q.refetch()}
        empty={<EmptyState icon={Bot} title="No calls yet" />}
      />
    </SettingsSection>
  )
}

export interface McpPageProps extends PageProps<'connect' | 'settings' | 'activity'>, Pick<McpConnectProps, 'name' | 'endpoint' | 'tokensPath'> {}

/** McpPage connects assistants, limits their tools and shows what they called. */
export function McpPage({ name, endpoint, tokensPath, ...page }: McpPageProps) {
  return <SectionedPage title="MCP" description="Let assistants use this server through the Model Context Protocol." page={page} sections={{ connect: <McpConnect {...{ name, endpoint, tokensPath }} />, settings: <McpSettingsForm />, activity: <McpActivity /> }} />
}
