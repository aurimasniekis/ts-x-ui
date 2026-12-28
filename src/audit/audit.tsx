import * as React from 'react'
import { infiniteQueryOptions, useInfiniteQuery } from '@tanstack/react-query'
import { ScrollText, ShieldCheck } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { cursorPaging, flatPages, type CursorPage } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { Chip } from '../components/chip.js'
import { CodeBlock } from '../components/code-block.js'
import { KVList } from '../components/data-list.js'
import { Drawer, DrawerContent } from '../components/drawer.js'
import { EmptyState, Notice, renderIcon } from '../components/feedback.js'
import { Input, NativeSelect } from '../components/input.js'
import { RelativeTime } from '../components/time.js'
import { useTimeFormat } from '../components/time-zone.js'
import { clientName, formatCount } from '../core/format.js'
import { SectionedPage, type PageProps } from '../settings/page.js'
import { DataTable, type Column } from '../tables/index.js'
import { AuditAction, AuditTarget, useAuditRenderers, type AuditEvent } from './renderers.js'

/** AuditFilters choose events. Times are RFC 3339. */
export interface AuditFilters {
  action?: string
  outcome?: string
  actor_id?: string
  target_kind?: string
  target_id?: string
  since?: string
  until?: string
}

export const auditQuery = (client: BaseClient, filters: AuditFilters = {}) =>
  infiniteQueryOptions({
    queryKey: ['audit', filters],
    queryFn: ({ signal, pageParam }) => client.request<CursorPage<AuditEvent>>('/audit-events', { signal, query: { ...filters, cursor: pageParam, limit: 50 } }),
    ...cursorPaging,
  })

const outcomes = { success: 'neutral', failure: 'danger', denied: 'warning' } as const

/** AuditOutcome shows how an event ended. */
export const AuditOutcome = ({ outcome = 'unknown' }: { outcome?: string }) => <Badge tone={outcomes[outcome as keyof typeof outcomes] ?? 'neutral'}>{outcome}</Badge>

const actorName = (e: AuditEvent) => e.actor?.name || e.actor?.id || 'Unknown'

/** ActionFilter takes an exact action and suggests `known` ones. It applies on Enter, when a suggestion is picked and when left. */
export function ActionFilter({ value = '', known, onChange }: { value?: string; known: readonly string[]; onChange: (v: string | undefined) => void }) {
  const id = React.useId()
  const [draft, setDraft] = React.useState(value)
  const [last, setLast] = React.useState(value)
  if (last !== value) {
    setLast(value)
    setDraft(value)
  }
  const apply = (v: string) => v.trim() !== value && onChange(v.trim() || undefined)
  return (
    <form
      className="w-56 max-sm:w-full"
      onSubmit={(e) => {
        e.preventDefault()
        apply(draft)
      }}
    >
      <Input
        aria-label="Action"
        placeholder="Action, such as user.update"
        list={id}
        autoCapitalize="none"
        spellCheck={false}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value)
          // Typing carries the typed text; picking from the list does not.
          if (known.includes(e.target.value) && !(e.nativeEvent as InputEvent).data) apply(e.target.value)
        }}
        onBlur={() => apply(draft)}
      />
      <datalist id={id}>
        {known.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
    </form>
  )
}

const HOUR = 3_600_000
const periods = [
  { value: '24', label: 'Last 24 hours' },
  { value: '168', label: 'Last 7 days' },
  { value: '720', label: 'Last 30 days' },
]

export interface AuditFilterBarProps {
  filters: AuditFilters
  onChange: (filters: AuditFilters) => void
  /** Actions to suggest. */
  known?: readonly string[]
  /** More filters at the end. */
  children?: React.ReactNode
}

/** AuditFilterBar chooses action, outcome and period; the actor and target chosen from an event are chips. */
export function AuditFilterBar({ filters: f, onChange, known = [], children }: AuditFilterBarProps) {
  const { formatExact } = useTimeFormat()
  const set = (change: AuditFilters) => onChange(Object.fromEntries(Object.entries({ ...f, ...change }).filter(([, v]) => v)))
  // The start is fixed when it is chosen, so loading more does not move it.
  const [period, setPeriod] = React.useState<{ value: string; since: string }>()
  const shown = !f.since ? '' : period?.since === f.since ? period.value : 'own'
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <ActionFilter value={f.action} known={known} onChange={(action) => set({ action })} />
      <NativeSelect aria-label="Outcome" className="w-40 max-sm:w-full" value={f.outcome ?? ''} onChange={(e) => set({ outcome: e.target.value })}>
        <option value="">Any outcome</option>
        <option value="success">Success</option>
        <option value="failure">Failure</option>
        <option value="denied">Denied</option>
      </NativeSelect>
      <NativeSelect
        aria-label="Period"
        className="w-40 max-sm:w-full"
        value={shown}
        onChange={(e) => {
          const since = e.target.value ? new Date(Date.now() - Number(e.target.value) * HOUR).toISOString() : undefined
          setPeriod(since ? { value: e.target.value, since } : undefined)
          set({ since, until: undefined })
        }}
      >
        <option value="">Any time</option>
        {shown === 'own' && (
          <option value="own" disabled>
            Since {formatExact(f.since)}
          </option>
        )}
        {periods.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </NativeSelect>
      {children}
      {f.actor_id && (
        <Chip onRemove={() => set({ actor_id: undefined })} removeLabel="Show every actor">
          Actor {f.actor_id}
        </Chip>
      )}
      {(f.target_id || f.target_kind) && (
        <Chip onRemove={() => set({ target_id: undefined, target_kind: undefined })} removeLabel="Show every target">
          Target {[f.target_kind, f.target_id].filter(Boolean).join(' ')}
        </Chip>
      )}
      {Object.keys(f).length > 0 && (
        <Button variant="ghost" size="sm" onClick={() => onChange({})}>
          Clear
        </Button>
      )}
    </div>
  )
}

/** AuditDetail shows everything the log holds about one event. */
export function AuditDetail({ event: e }: { event: AuditEvent }) {
  const { details, actions } = useAuditRenderers().find(e)
  const { formatExact } = useTimeFormat()
  const raw = e.details && Object.keys(e.details).length > 0 ? JSON.stringify(e.details, null, 2) : undefined
  return (
    <div className="flex flex-col gap-5">
      <KVList
        labelWidth="7rem"
        items={[
          { label: 'Outcome', value: <AuditOutcome outcome={e.outcome} /> },
          e.reason && { label: 'Reason', value: e.reason },
          { label: 'Time', value: formatExact(e.time) },
          { label: 'Action', value: e.action, mono: true },
          { label: 'Actor', value: actorName(e) },
          e.actor?.id && e.actor.id !== e.actor.name && { label: 'Actor ID', value: e.actor.id, mono: true },
          e.actor?.kind && { label: 'Actor kind', value: e.actor.kind },
          e.actor?.via && { label: 'Via', value: e.actor.via },
          e.actor?.run && { label: 'Run', value: e.actor.run, mono: true },
          e.target?.kind && { label: 'Target', value: <AuditTarget event={e} /> },
          e.target?.id && { label: 'Target ID', value: e.target.id, mono: true },
          e.meta?.ip && { label: 'Address', value: e.meta.ip, mono: true },
          e.meta?.user_agent && { label: 'Client', value: <span title={e.meta.user_agent}>{clientName(e.meta.user_agent)}</span> },
          e.meta?.request_id && { label: 'Request', value: e.meta.request_id, mono: true },
          { label: 'Number', value: e.seq, mono: true },
        ]}
      />
      {details ? details(e) : raw && <CodeBlock caption="Details" language="json" code={raw} />}
      {actions && <div className="flex flex-wrap gap-2">{actions(e)}</div>}
    </div>
  )
}

export interface AuditTableProps extends AuditFilterBarProps {
  columns?: (own: Column<AuditEvent>[]) => Column<AuditEvent>[]
  /** More actions to suggest in the filter. */
  known?: readonly string[]
  empty?: React.ReactNode
}

/** AuditTable is the log with its filters; an event opens in a drawer. */
export function AuditTable({ filters, onChange, columns: change, known = [], empty, children }: AuditTableProps) {
  const q = useInfiniteQuery(auditQuery(useClient(), filters))
  const registry = useAuditRenderers()
  const [open, setOpen] = React.useState<AuditEvent>()
  const rows = flatPages(q.data)
  const actions = [...new Set([...known, ...Object.keys(registry.renderers).filter((k) => !/[*:]/.test(k)), ...(rows ?? []).map((e) => e.action)])].sort()
  const own: Column<AuditEvent>[] = [
    { id: 'time', header: 'Time', width: '8rem', cell: (e) => <RelativeTime value={e.time} className="tabular text-muted" /> },
    {
      id: 'action',
      header: 'Action',
      rowHeader: true,
      cell: (e) => (
        <button type="button" onClick={() => setOpen(e)} className="flex max-w-full items-center gap-2 truncate text-left text-primary hover:underline">
          {renderIcon(registry.find(e).icon, { className: 'size-4 shrink-0 text-muted' })}
          <AuditAction event={e} />
        </button>
      ),
    },
    { id: 'actor', header: 'Actor', width: '10rem', cell: (e) => <span className="block truncate">{actorName(e)}</span> },
    { id: 'target', header: 'Target', from: 'md', cell: (e) => <span className="block max-w-52 truncate text-secondary"><AuditTarget event={e} /></span> },
    { id: 'ip', header: 'Address', width: '9rem', from: 'lg', cell: (e) => <span className="font-mono text-[12px] text-muted">{e.meta?.ip ?? '–'}</span> },
    { id: 'outcome', header: 'Outcome', width: '6.5rem', from: 'sm', cell: (e) => <AuditOutcome outcome={e.outcome} /> },
  ]
  const only = (f: AuditFilters) => {
    onChange(f)
    setOpen(undefined)
  }
  return (
    <div className="flex flex-col gap-3">
      <AuditFilterBar filters={filters} onChange={onChange} known={actions}>
        {children}
      </AuditFilterBar>
      <DataTable
        label="Audit events"
        mode="server"
        columns={change ? change(own) : own}
        rows={rows}
        rowId={(e) => String(e.seq)}
        onRowClick={setOpen}
        selectedId={open && String(open.seq)}
        loadMore={q}
        error={q.error}
        errorTitle={q.data ? 'The audit log could not be reloaded' : 'The audit log could not be loaded'}
        onRetry={() => q.refetch()}
        empty={empty ?? <EmptyState icon={ScrollText} title={Object.keys(filters).length ? 'No events match' : 'Nothing recorded yet'} />}
      />
      <Drawer open={!!open} onOpenChange={(o) => !o && setOpen(undefined)}>
        {open && (
          <DrawerContent
            width={460}
            title={<AuditAction event={open} />}
            footer={
              <>
                {open.target?.id && <Button onClick={() => only({ target_kind: open.target?.kind, target_id: open.target?.id })}>Same target</Button>}
                {open.actor?.id && <Button onClick={() => only({ actor_id: open.actor?.id })}>Same actor</Button>}
              </>
            }
          >
            <AuditDetail event={open} />
          </DrawerContent>
        )}
      </Drawer>
    </div>
  )
}

export interface AuditVerification {
  ok: boolean
  events: number
  broken_at?: number
  problem?: string
}

/** useVerifyAudit checks that nobody changed the log. */
export function useVerifyAudit() {
  const client = useClient()
  return useAppMutation({ mutationFn: () => client.request<AuditVerification>('/audit-events/verify', { method: 'POST' }) })
}

/** AuditVerifyResult says what the check found. */
export function AuditVerifyResult({ result: r }: { result: AuditVerification }) {
  return r.ok ? (
    <Notice tone="success" icon>
      <span role="status">The log is complete: {formatCount(r.events)} events, none changed or missing.</span>
    </Notice>
  ) : (
    <Notice tone="danger" icon title="The log was changed">
      {r.broken_at ? `Event ${r.broken_at} does not fit the ones before it. ` : ''}
      {r.problem}
    </Notice>
  )
}

export interface AuditPageProps extends PageProps<'events'>, Pick<AuditTableProps, 'columns' | 'known' | 'empty'> {
  /** The filters, when they are kept in the address. */
  filters?: AuditFilters
  onFiltersChange?: (filters: AuditFilters) => void
  /** Filters to start with (default: those of the address). */
  defaultFilters?: AuditFilters
}

const names = ['action', 'outcome', 'actor_id', 'target_kind', 'target_id', 'since', 'until'] as const
const fromAddress = (): AuditFilters => {
  const q = new URLSearchParams(window.location.search)
  return Object.fromEntries(names.flatMap((n) => (q.get(n) ? [[n, q.get(n)]] : [])))
}

/** AuditPage shows who did what, and when. AuditRenderersProvider changes how single events look. */
export function AuditPage({ filters, onFiltersChange, defaultFilters, columns, known, empty, ...page }: AuditPageProps) {
  const [own, setOwn] = React.useState(() => defaultFilters ?? fromAddress())
  const verify = useVerifyAudit()
  return (
    <SectionedPage
      title="Audit log"
      description="Who did what, and when. Every event is chained to the one before it."
      actions={
        <Button onClick={() => verify.mutate()} loading={verify.isPending}>
          <ShieldCheck aria-hidden="true" /> Verify
        </Button>
      }
      before={verify.data && <AuditVerifyResult result={verify.data} />}
      page={page}
      sections={{
        events: (
          <AuditTable
            filters={filters ?? own}
            onChange={(f) => {
              setOwn(f)
              onFiltersChange?.(f)
            }}
            {...{ columns, known, empty }}
          />
        ),
      }}
    />
  )
}
