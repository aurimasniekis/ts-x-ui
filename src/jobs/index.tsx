import * as React from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Play, Timer } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { Badge } from '../components/badge.js'
import { EmptyState } from '../components/feedback.js'
import { RelativeTime } from '../components/time.js'
import { formatCount, formatDuration } from '../core/format.js'
import { useCan } from '../permissions/index.js'
import { SectionedPage, type PageProps } from '../settings/page.js'
import { DataTable, type Column, type RowAction } from '../tables/index.js'

/** Job is a background job of the server. */
export interface Job {
  name: string
  description: string
  interval_seconds: number
  running: boolean
  last_run_at?: string
  last_duration_ms: number
  /** Empty when the latest run succeeded. */
  last_error: string
  next_run_at?: string
  /** Since the server started. */
  runs: number
  failures: number
}

/** jobsQuery lists the jobs; it asks more often while one runs. */
export const jobsQuery = (client: BaseClient) =>
  queryOptions({
    queryKey: ['jobs'],
    queryFn: async ({ signal }) => (await client.request<{ items: Job[] | null }>('/jobs', { signal })).items ?? [],
    refetchInterval: (q) => (q.state.data?.some((j) => j.running) ? 2_000 : 30_000),
  })

/** useRunJob starts a job now. It goes on in the background. */
export function useRunJob() {
  const client = useClient()
  return useAppMutation({ mutationFn: (name: string) => client.request<Job>(`/jobs/${encodeURIComponent(name)}/run`, { method: 'POST' }), invalidate: [['jobs']], success: (_, name) => `${name} was started.` })
}

/** JobStatus shows whether a job runs, and how its latest run ended. */
export function JobStatus({ job }: { job: Pick<Job, 'running' | 'last_error' | 'last_run_at'> }) {
  if (job.running) return <Badge tone="info">Running</Badge>
  if (job.last_error) return <Badge tone="danger">Failed</Badge>
  return job.last_run_at ? <Badge tone="success">OK</Badge> : <Badge>Waiting</Badge>
}

export interface JobsTableProps {
  columns?: (own: Column<Job>[]) => Column<Job>[]
  rowActions?: (job: Job, own: RowAction[]) => (RowAction | false | null | undefined)[]
  empty?: React.ReactNode
}

/** JobsTable lists the jobs and starts them. */
export function JobsTable({ columns: change, rowActions, empty }: JobsTableProps) {
  const q = useQuery(jobsQuery(useClient()))
  const may = useCan('jobs:run')
  const run = useRunJob()
  const own: Column<Job>[] = [
    {
      id: 'name',
      header: 'Job',
      rowHeader: true,
      cell: (j) => (
        <div className="min-w-48 py-1.5">
          <span className="block truncate font-mono text-[12.5px] text-primary">{j.name}</span>
          <span className="block text-meta font-normal text-muted">{j.description}</span>
          {j.last_error && <span className="block text-meta font-normal break-words text-danger-fg">{j.last_error}</span>}
        </div>
      ),
    },
    { id: 'status', header: 'State', width: '6.5rem', cell: (j) => <JobStatus job={j} /> },
    { id: 'interval', header: 'Every', width: '6rem', from: 'md', cell: (j) => <span className="tabular whitespace-nowrap">{formatDuration(j.interval_seconds * 1000)}</span> },
    {
      id: 'last',
      header: 'Last run',
      width: '10rem',
      from: 'sm',
      cell: (j) => (
        <span className="text-secondary">
          <RelativeTime value={j.last_run_at} />
          {j.last_run_at && !j.running && <span className="block text-micro font-normal text-muted">took {formatDuration(j.last_duration_ms)}</span>}
        </span>
      ),
    },
    { id: 'next', header: 'Next run', width: '8rem', from: 'lg', cell: (j) => (j.running ? '–' : <RelativeTime value={j.next_run_at} />) },
    { id: 'runs', header: 'Runs', width: '7rem', align: 'right', from: 'lg', cell: (j) => <span className="tabular">{formatCount(j.runs)}{j.failures > 0 && <span className="text-danger-fg"> ({formatCount(j.failures)} failed)</span>}</span> },
  ]
  const actionsFor = (j: Job): RowAction[] => (may ? [{ label: 'Run now', icon: <Play />, disabled: j.running || run.isPending, onSelect: () => run.mutate(j.name) }] : [])
  return (
    <DataTable
      label="Background jobs"
      columns={change ? change(own) : own}
      rows={q.data}
      rowId={(j) => j.name}
      rowLabel={(j) => j.name}
      rowActions={may || rowActions ? (j) => (rowActions ? rowActions(j, actionsFor(j)) : actionsFor(j)) : undefined}
      error={q.error}
      errorTitle={q.data ? 'The jobs could not be reloaded' : 'The jobs could not be loaded'}
      onRetry={() => q.refetch()}
      empty={empty ?? <EmptyState icon={Timer} title="No background jobs" />}
    />
  )
}

export interface JobsPageProps extends PageProps<'jobs'>, JobsTableProps {}

/** JobsPage shows what the server does on its own. */
export function JobsPage({ columns, rowActions, empty, ...page }: JobsPageProps) {
  return <SectionedPage title="Background jobs" description="What the server does on its own. Counts start when it starts." page={page} sections={{ jobs: <JobsTable {...{ columns, rowActions, empty }} /> }} />
}
