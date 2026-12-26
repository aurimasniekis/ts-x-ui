import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Eraser, RefreshCw } from 'lucide-react'
import { useClient } from '../api/context.js'
import { QueryBoundary } from '../api/query.js'
import { Button } from '../components/button.js'
import { MetricCard } from '../components/card.js'
import { EmptyState, Notice, Progress, Skeleton } from '../components/feedback.js'
import { Grid } from '../components/layout.js'
import { RelativeTime } from '../components/time.js'
import { formatBytes, formatCount } from '../core/format.js'
import { RetentionPolicyInput } from '../inputs/index.js'
import { useCan, usePermissions, type Requirement } from '../permissions/index.js'
import { SettingsField } from '../settings/fields.js'
import { SectionedPage, SettingsList, SettingsRow, SettingsSection, type PageProps, type SettingsSectionProps } from '../settings/page.js'
import { SectionForm, type FormErrors } from '../settings/section-form.js'
import { useSettings } from '../settings/use-settings.js'
import { CleanupDialog, type CleanupDialogProps } from './cleanup.js'
import { storageQuery, type StorageCategory } from './queries.js'

/** StorageUsage shows the size of the database and what is left of the disk. */
export function StorageUsage({ children, ...props }: Partial<SettingsSectionProps>) {
  const q = useQuery(storageQuery(useClient()))
  return (
    <SettingsSection title="Usage" bare {...props}>
      <QueryBoundary query={q} title="The storage could not be read" loading={<Skeleton className="h-28 rounded-lg" />}>
        {({ database: db, disk }) => {
          const used = disk.total_bytes - disk.free_bytes
          const share = disk.total_bytes ? used / disk.total_bytes : 0
          return (
            <Grid columns="14rem">
              <MetricCard label="Database" value={formatBytes(db.size_bytes)} hint={db.wal_bytes > 0 ? `and ${formatBytes(db.wal_bytes)} of recent changes` : undefined} />
              <MetricCard label="Free on the disk" value={formatBytes(disk.free_bytes)} hint={`of ${formatBytes(disk.total_bytes)}`} />
              <div className="flex flex-col justify-center gap-2 rounded-lg border border-card-line bg-card p-(--space-card)">
                <span className="text-meta text-muted">Disk used by everything: {Math.round(share * 100)}%</span>
                <Progress label="Disk used" value={used} max={disk.total_bytes} tone={share > 0.95 ? 'danger' : share > 0.85 ? 'warning' : 'accent'} />
              </div>
            </Grid>
          )
        }}
      </QueryBoundary>
      {children}
    </SettingsSection>
  )
}

export interface StorageCategoriesProps extends Partial<SettingsSectionProps> {
  /** Buttons of a category: gets the built-in ones, and a function that opens the cleanup. */
  categoryActions?: (category: StorageCategory, own: React.ReactNode, openCleanup: () => void) => React.ReactNode
  /** Replaces the cleanup dialog. CleanupDialog and useCleanup can be used in it. */
  renderCleanup?: (o: CleanupDialogProps) => React.ReactNode
}

/** StorageCategories lists what takes up space, with a cleanup for what may go. */
export function StorageCategories({ categoryActions, renderCleanup = (o) => <CleanupDialog {...o} />, ...props }: StorageCategoriesProps) {
  const q = useQuery(storageQuery(useClient()))
  const manage = useCan('storage:manage')
  const [open, setOpen] = React.useState<StorageCategory>()
  return (
    <SettingsSection title="Clean up storage" description="What is kept, and how much of it. Retention removes old entries on its own." bare {...props}>
      <QueryBoundary query={q} title="The storage could not be read" isEmpty={(r) => !r.categories?.length} empty={<EmptyState title="Nothing is kept" />}>
        {({ categories }) => (
          <SettingsList label="Storage by category">
            {categories?.map((c) => {
              const cleanup = () => setOpen(c)
              const own = manage && c.cleanable && (
                <Button size="sm" onClick={cleanup} disabled={c.count === 0} aria-label={`Clean up ${c.label}`}>
                  <Eraser aria-hidden="true" /> Clean up
                </Button>
              )
              return (
                <SettingsRow
                  key={c.id}
                  title={c.label}
                  description={[c.description, `${formatCount(c.count)} ${c.count === 1 ? 'entry' : 'entries'}`, formatBytes(c.bytes), c.oldest_at && <span>oldest <RelativeTime value={c.oldest_at} /></span>]}
                  actions={categoryActions ? categoryActions(c, own, cleanup) : own}
                />
              )
            })}
          </SettingsList>
        )}
      </QueryBoundary>
      {open && renderCleanup({ category: open, onClose: () => setOpen(undefined) })}
    </SettingsSection>
  )
}

export interface StoragePageProps extends PageProps<'usage' | 'categories'>, Pick<StorageCategoriesProps, 'categoryActions' | 'renderCleanup'> {}

/** StoragePage shows what takes up space and removes old data. */
export function StoragePage({ categoryActions, renderCleanup, ...page }: StoragePageProps) {
  const q = useQuery(storageQuery(useClient()))
  return (
    <SectionedPage
      title="Storage"
      description="What takes up space on the server."
      actions={
        <Button onClick={() => void q.refetch()} loading={q.isFetching}>
          <RefreshCw aria-hidden="true" /> Measure again
        </Button>
      }
      page={page}
      sections={{ usage: <StorageUsage />, categories: <StorageCategories {...{ categoryActions, renderCleanup }} /> }}
    />
  )
}

/** RetentionRule is a number of days in the section "retention"; 0 keeps forever. */
export interface RetentionRule extends Requirement {
  /** Name of the field, such as audit_days. */
  name: string
  label: string
  description?: React.ReactNode
  /** Suggested when a limit is turned on (default 90). */
  suggestedDays?: number
}

/** The rules of the template's own modules. */
export const retentionRules: readonly RetentionRule[] = [
  { name: 'audit_days', label: 'Audit log', description: 'Who did what.', suggestedDays: 365, feature: 'audit' },
  { name: 'mcp_days', label: 'MCP activity', description: 'The log of tool calls.', suggestedDays: 30, feature: 'mcp' },
  { name: 'deliveries_days', label: 'Webhook deliveries', description: 'Finished deliveries and published events.', suggestedDays: 30, feature: 'webhooks' },
]

/** RetentionField is one rule, inside a SectionForm. */
export function RetentionField({ rule: r }: { rule: RetentionRule }) {
  return (
    <SettingsField<number | undefined> name={r.name} label={r.label} hint={r.description} orientation="horizontal">
      {({ value, set, props: { required: _, ...p }, locked }) => <RetentionPolicyInput {...p} aria-label={r.label} suggestedDays={r.suggestedDays} disabled={locked} value={value === 0 ? null : value} onValueChange={(d) => set(d === null ? 0 : d)} />}
    </SettingsField>
  )
}

/** RetentionForm edits the rules. */
export function RetentionForm({ rules = retentionRules }: { rules?: readonly RetentionRule[] }) {
  const settings = useSettings<Record<string, number>>('retention')
  const { meets } = usePermissions()
  const shown = rules.filter((r) => meets(r))
  const validate = (d: Record<string, unknown>): FormErrors => Object.fromEntries(shown.filter((r) => typeof d[r.name] !== 'number').map((r) => [r.name, 'Enter a number of days']))
  return (
    <SectionForm settings={settings} noun="The retention settings" validate={validate} invalidate={[['storage']]}>
      <SettingsSection title="Keep history for">
        {shown.length ? (
          <div className="flex flex-col gap-(--space-section)">
            {shown.map((r) => (
              <RetentionField key={r.name} rule={r} />
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-muted">Nothing that is kept has an age limit.</p>
        )}
      </SettingsSection>
      <Notice>A shorter time takes effect when the cleanup job runs next, and what it removes cannot be brought back.</Notice>
    </SectionForm>
  )
}

export interface RetentionPageProps extends PageProps<'rules'> {
  /** Rules to show; add those of your own modules to `retentionRules`. */
  rules?: readonly RetentionRule[]
}

/** RetentionPage says how long history is kept. */
export function RetentionPage({ rules, ...page }: RetentionPageProps) {
  return <SectionedPage title="Retention" description="How long history is kept before the server deletes it." page={page} sections={{ rules: <RetentionForm rules={rules} /> }} />
}
