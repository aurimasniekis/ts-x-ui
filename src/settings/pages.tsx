import * as React from 'react'
import { queryOptions, useQuery } from '@tanstack/react-query'
import { Monitor, Moon, RefreshCw, Sun } from 'lucide-react'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'
import { QueryBoundary } from '../api/query.js'
import { Badge } from '../components/badge.js'
import { Button } from '../components/button.js'
import { RadioGroup } from '../components/choice.js'
import { KVList, type KVListProps } from '../components/data-list.js'
import { EmptyState } from '../components/feedback.js'
import { Segmented } from '../components/tabs.js'
import { RelativeTime } from '../components/time.js'
import { formatDuration } from '../core/format.js'
import { TimezoneSelect } from '../inputs/index.js'
import { DataTable, type Column } from '../tables/index.js'
import { useTheme, type ModePreference } from '../theme/context.js'
import type { Density, Theme } from '../theme/create-theme.js'
import { SettingsField, SettingsTextField } from './fields.js'
import { SectionedPage, SettingsSection, type PageProps, type SettingsSectionProps } from './page.js'
import { SectionForm, type SectionFormProps } from './section-form.js'
import { useSettings } from './use-settings.js'

// ---- Appearance ----------------------------------------------------------------

const MODES = [
  { value: 'dark', label: 'Dark', icon: <Moon aria-hidden="true" /> },
  { value: 'light', label: 'Light', icon: <Sun aria-hidden="true" /> },
  { value: 'system', label: 'System', icon: <Monitor aria-hidden="true" /> },
] as const

/** ModeSetting chooses dark, light or what the system says. */
export function ModeSetting(props: Partial<SettingsSectionProps>) {
  const { preference, setMode } = useTheme()
  return (
    <SettingsSection title="Mode" description="System follows your device." {...props}>
      <Segmented<ModePreference> label="Mode" options={MODES} value={preference} onValueChange={setMode} />
    </SettingsSection>
  )
}

/** DensitySetting chooses how much room controls and rows take. */
export function DensitySetting(props: Partial<SettingsSectionProps>) {
  const { density, setDensity } = useTheme()
  return (
    <SettingsSection title="Density" description="How much room controls and rows take." {...props}>
      <Segmented<Density>
        label="Density"
        options={[
          { value: 'compact', label: 'Compact' },
          { value: 'normal', label: 'Normal' },
          { value: 'comfortable', label: 'Comfortable' },
        ]}
        value={density}
        onValueChange={setDensity}
      />
    </SettingsSection>
  )
}

/** ThemeChoice is a theme somebody can choose. */
export interface ThemeChoice {
  theme: Theme
  label: string
  description?: string
}

/** ThemeSetting chooses among the application's themes, which it holds itself. */
export function ThemeSetting({ themes, value, onChange, ...props }: Partial<SettingsSectionProps> & { themes: readonly ThemeChoice[]; value?: string; onChange: (theme: Theme) => void }) {
  const { theme } = useTheme()
  return (
    <SettingsSection title="Theme" {...props}>
      <RadioGroup
        label="Theme"
        cards
        className="sm:grid-cols-2"
        value={value ?? theme.name}
        onValueChange={(name) => {
          const next = themes.find((t) => t.theme.name === name)
          if (next) onChange(next.theme)
        }}
        options={themes.map((t) => ({ value: t.theme.name, label: t.label, description: t.description }))}
      />
    </SettingsSection>
  )
}

export interface AppearancePageProps extends PageProps<'theme' | 'mode' | 'density'> {
  /** Themes to choose from; with fewer than two the choice is left out. */
  themes?: readonly ThemeChoice[]
  /** Name of the theme in use (default: the provider's). */
  theme?: string
  onThemeChange?: (theme: Theme) => void
}

/** AppearancePage holds the look of the interface: theme, mode and density. */
export function AppearancePage({ themes = [], theme, onThemeChange, ...page }: AppearancePageProps) {
  return (
    <SectionedPage
      title="Appearance"
      description="How the interface looks for you."
      page={page}
      sections={{ theme: themes.length > 1 && onThemeChange ? <ThemeSetting themes={themes} value={theme} onChange={onThemeChange} /> : null, mode: <ModeSetting />, density: <DensitySetting /> }}
    />
  )
}

// ---- General -------------------------------------------------------------------

/** GeneralSettings is the section "general". */
export interface GeneralSettings {
  instance_name: string
  /** IANA name; empty is the browser's own. */
  timezone: string
}

/** InstanceNameField is the name of the installation. */
export const InstanceNameField = () => <SettingsTextField name="instance_name" label="Name" required maxLength={100} hint="Shown in the interface." />

/** TimezoneField is the time zone times are shown in. */
export function TimezoneField() {
  return (
    <SettingsField<string> name="timezone" label="Time zone" hint="Empty: everyone sees times in the zone of their browser.">
      {({ value, set, props, locked }) => <TimezoneSelect {...props} disabled={locked} value={value || null} onValueChange={(v) => set(v ?? '')} />}
    </SettingsField>
  )
}

export interface GeneralPageProps extends PageProps<'form'> {
  /** More fields of the section, below the standard ones. */
  fields?: React.ReactNode
  form?: Partial<SectionFormProps<GeneralSettings, never>>
}

/** GeneralPage edits the name and time zone of the installation. */
export function GeneralPage({ fields, form, ...page }: GeneralPageProps) {
  const settings = useSettings<GeneralSettings>('general')
  return (
    <SectionedPage
      title="General"
      description="Name and formats of this installation."
      page={page}
      sections={{
        form: (
          <SectionForm settings={settings} noun="The general settings" invalidate={[['features']]} {...form}>
            <SettingsSection title="Installation">
              <div className="flex max-w-lg flex-col gap-(--space-form)">
                <InstanceNameField />
                <TimezoneField />
                {fields}
              </div>
            </SettingsSection>
          </SectionForm>
        ),
      }}
    />
  )
}

// ---- Health --------------------------------------------------------------------

export interface HealthCheck {
  name: string
  status: string
  required: boolean
  code?: string
  detail?: string
  duration_ms?: number
}
export interface HealthReport {
  status: string
  checks: HealthCheck[] | null
  checked_at?: string
}

/** healthQuery is GET /health, asked again every 30 seconds. */
export const healthQuery = (client: BaseClient) => queryOptions({ queryKey: ['health'], queryFn: ({ signal }) => client.request<HealthReport>('/health', { signal }), refetchInterval: 30_000 })

const states: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' }> = {
  ready: { label: 'Healthy', tone: 'success' },
  ok: { label: 'OK', tone: 'success' },
  starting: { label: 'Starting', tone: 'neutral' },
  stopping: { label: 'Stopping', tone: 'warning' },
  degraded: { label: 'Degraded', tone: 'warning' },
  failed: { label: 'Failing', tone: 'danger' },
}

/** HealthStatus shows the state of the server or of one check. A failing check that is not required is a warning. */
export function HealthStatus({ status, required = true }: { status: string; required?: boolean }) {
  const s = Object.hasOwn(states, status) ? states[status]! : { label: status, tone: 'neutral' as const }
  return <Badge tone={s.tone === 'danger' && !required ? 'warning' : s.tone}>{s.label}</Badge>
}

/** HealthOverview is the state as a whole. `items` adds lines, such as the live connection. */
export function HealthOverview({ items = [], ...props }: Partial<SettingsSectionProps> & { items?: KVListProps['items'] }) {
  const q = useQuery(healthQuery(useClient()))
  return (
    <SettingsSection title="Overview" {...props}>
      <QueryBoundary query={q} title="The health of the server could not be loaded">
        {(h) => <KVList items={[{ label: 'Server', value: <HealthStatus status={h.status} /> }, { label: 'Last checked', value: <RelativeTime value={h.checked_at} /> }, ...items]} />}
      </QueryBoundary>
    </SettingsSection>
  )
}

const checkColumns: Column<HealthCheck>[] = [
  { id: 'name', header: 'Check', cell: (c) => <span className="font-medium text-primary">{c.name}</span>, rowHeader: true },
  { id: 'status', header: 'State', width: '8rem', cell: (c) => <HealthStatus status={c.status} required={c.required} /> },
  { id: 'detail', header: 'Detail', from: 'sm', cell: (c) => <span className="text-secondary">{c.detail || (c.required ? '–' : 'Not required')}</span> },
  { id: 'duration', header: 'Took', width: '6rem', align: 'right', from: 'md', cell: (c) => <span className="tabular text-muted">{c.duration_ms === undefined ? '–' : formatDuration(c.duration_ms)}</span> },
]

/** HealthChecks lists the single checks. */
export function HealthChecks(props: Partial<SettingsSectionProps>) {
  const q = useQuery(healthQuery(useClient()))
  if (q.isError && !q.data) return null
  return (
    <SettingsSection title="Checks" description="A required check that fails makes the server not ready." bare {...props}>
      <DataTable label="Health checks" columns={checkColumns} rows={q.data && (q.data.checks ?? [])} rowId={(c) => c.name} empty={<EmptyState title="No checks" />} />
    </SettingsSection>
  )
}

/** HealthPage shows the checks of the server. */
export function HealthPage(page: PageProps<'overview' | 'checks'>) {
  const q = useQuery(healthQuery(useClient()))
  return (
    <SectionedPage
      title="Health"
      description="Checks of the server and of what it needs."
      actions={
        <Button onClick={() => void q.refetch()} loading={q.isFetching}>
          <RefreshCw aria-hidden="true" /> Check again
        </Button>
      }
      page={page}
      sections={{ overview: <HealthOverview />, checks: <HealthChecks /> }}
    />
  )
}

// ---- About ---------------------------------------------------------------------

export interface ServerVersion {
  name?: string
  version: string
  commit?: string
  date?: string
  modified?: boolean
  go_version: string
  platform: string
}

/** versionQuery is GET /version. */
export const versionQuery = (client: BaseClient) => queryOptions({ queryKey: ['version'], queryFn: ({ signal }) => client.request<ServerVersion>('/version', { signal }), staleTime: Infinity })

/** VersionInfo says what is running. `items` adds lines. */
export function VersionInfo({ items = [], ...props }: Partial<SettingsSectionProps> & { items?: KVListProps['items'] }) {
  const q = useQuery(versionQuery(useClient()))
  return (
    <SettingsSection title="Version" {...props}>
      <QueryBoundary query={q} title="The version could not be loaded">
        {(v) => (
          <KVList
            items={[
              { label: 'Version', value: v.version + (v.modified ? ' (modified)' : ''), mono: true },
              v.commit && { label: 'Commit', value: v.commit, mono: true },
              v.date && { label: 'Built', value: <RelativeTime value={v.date} /> },
              { label: 'Go', value: v.go_version, mono: true },
              { label: 'Platform', value: v.platform, mono: true },
              ...items,
            ]}
          />
        )}
      </QueryBoundary>
    </SettingsSection>
  )
}

/** AboutPage says which version is running. Add licences and links as `after` or as sections of your own. */
export function AboutPage(page: PageProps<'version'>) {
  return <SectionedPage title="About" page={page} sections={{ version: <VersionInfo /> }} />
}
