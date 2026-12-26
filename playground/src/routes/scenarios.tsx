import * as React from 'react'
import { Bot, Cpu, MapPin, Sparkles } from 'lucide-react'
import { Badge, Button, Card, ExternalLink, Heading, Text } from '@aurimasniekis/ts-x-ui'
import { TimeChart } from '@aurimasniekis/ts-x-ui/charts-time'
import { Combobox, type ComboboxOption } from '@aurimasniekis/ts-x-ui/inputs'
import { Page } from '@aurimasniekis/ts-x-ui/layouts'
import { DataTable, useDataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import { createTheme, ThemeProvider } from '@aurimasniekis/ts-x-ui/theme'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CodeTabs } from '../code-tabs'
import { runs, statusTone, type Run } from '../data'

export const Route = createFileRoute('/scenarios')({ component: Scenarios })

function Scenario({ id, title, how, code, children }: { id: string; title: string; how: string; /** The component it shows, whose code is offered. */ code?: string; children: React.ReactNode }) {
  return (
    <section data-testid={`scenario-${id}`} aria-labelledby={`s-${id}`} className="mb-(--space-section)">
      <Heading level={2} size="item" id={`s-${id}`}>
        {title}
      </Heading>
      <Text size="meta" tone="muted" className="mt-1 mb-3">
        {how}
      </Text>
      {code ? (
        <CodeTabs id={code} title={title}>
          {children}
        </CodeTabs>
      ) : (
        children
      )}
    </section>
  )
}

/** Everything here uses only the public API: no selectors into the library, no !important, no copies. */
function Scenarios() {
  return (
    <Page wide>
      <Page.Header title="Customization" description="What applications change without forking the library." />
      <Scenario id="theme" title="Another theme" how="createTheme with a brand, corners, density and component defaults, in a nested ThemeProvider." code="Branded">
        <Branded />
      </Scenario>
      <Scenario id="table" title="A table of one's own" how="Classes and attributes for its parts, custom cells and a toolbar made of its parts." code="OwnTable">
        <OwnTable />
      </Scenario>
      <Scenario id="combobox" title="A provider picker" how="Combobox with option rendering, groups and its own closed value." code="ProviderPicker">
        <ProviderPicker />
      </Scenario>
      <Scenario id="card" title="A card with another structure" how="slots, slotProps and a style the application added to the theme." code="OwnCard">
        <OwnCard />
      </Scenario>
      <Scenario id="chart" title="A weather chart" how="Own tooltip and legend, bands, and options of uPlot itself." code="Weather">
        <Weather />
      </Scenario>
      <Scenario id="cards" title="A list of cards from the table's logic" how="useDataTable without any of its markup." code="CardList">
        <CardList />
      </Scenario>
      <Scenario id="screens" title="Whole screens" how="A different shell, a sign-in page and a settings page, from the same parts.">
        <div className="flex gap-3">
          <Button asChild>
            <Link to="/screens/calendar">Calendar shell</Link>
          </Button>
          <Button asChild>
            <Link to="/screens/login">Sign-in page</Link>
          </Button>
          <Button asChild>
            <Link to="/screens/storage">Storage settings</Link>
          </Button>
        </div>
      </Scenario>
    </Page>
  )
}

const forest = createTheme({
  name: 'forest',
  brand: '#16a34a',
  radius: 'large',
  dark: { colors: { canvas: '#0b0f0c', surface: '#141c16' } },
  components: { Button: { defaultProps: { size: 'lg' } }, Card: { classNames: { title: 'uppercase tracking-wide' } } },
})
function Branded() {
  return (
    <ThemeProvider theme={forest} density="comfortable">
      <div className="rounded-lg border border-subtle bg-canvas p-5">
        <Card title="Greenhouse" description="Inherits the mode of the page" actions={<Badge tone="accent">New</Badge>} footer={<Button variant="primary">Water plants</Button>}>
          <Text tone="secondary">Buttons, focus, selection and overlays opened from here use this theme.</Text>
        </Card>
      </div>
    </ThemeProvider>
  )
}

const columns: Column<Run>[] = [
  { id: 'agent', header: 'Agent', sortable: true, rowHeader: true, value: (r) => r.agent, cell: (r) => <span className="flex items-center gap-2"><Bot className="size-4 text-accent-fg" aria-hidden="true" /> {r.agent}</span> },
  { id: 'status', header: 'Status', cell: (r) => <Badge tone={statusTone[r.status]} dot>{r.status}</Badge> },
  { id: 'tokens', header: 'Tokens', align: 'right', sortable: true, cell: (r) => r.tokens.toLocaleString('en') },
]
function OwnTable() {
  const table = useDataTable({ columns, rows: runs, rowId: (r) => r.id, defaultPage: { index: 0, size: 5 }, defaultSort: { id: 'tokens', desc: true } })
  return (
    <DataTable.Root table={table} classNames={{ headerCell: 'uppercase tracking-wide', row: 'hover:bg-accent-soft' }}>
      <div className="flex flex-col gap-3">
      <DataTable.Toolbar className="justify-between">
        <DataTable.Search placeholder="Find an agent" />
        <Button size="sm" variant="primary">
          <Sparkles aria-hidden="true" /> New run
        </Button>
      </DataTable.Toolbar>
      <DataTable.View<Run> label="Runs by tokens" rowProps={(r) => ({ 'data-status': r.status })} />
      <DataTable.Pagination />
      </div>
    </DataTable.Root>
  )
}

interface Provider extends ComboboxOption {
  models: number
}
const providers: Provider[] = [
  { value: 'local', label: 'On this machine', group: 'Own', models: 3, icon: <Cpu /> },
  { value: 'cloud-eu', label: 'Cloud, Europe', group: 'Hosted', models: 12, icon: <MapPin /> },
  { value: 'cloud-us', label: 'Cloud, United States', group: 'Hosted', models: 14, icon: <MapPin /> },
]
function ProviderPicker() {
  const [v, setV] = React.useState<string | null>('cloud-eu')
  return (
    <div className="max-w-md">
      <Combobox<Provider>
        aria-label="Provider"
        options={providers}
        value={v}
        onValueChange={setV}
        renderOption={(o) => (
          <span className="flex w-full items-center gap-2 [&_svg]:size-4">
            {o.icon}
            <span className="flex-1">{o.label}</span>
            <Badge>{o.models} models</Badge>
          </span>
        )}
      />
    </div>
  )
}

declare module '@aurimasniekis/ts-x-ui' {
  interface CardVariants {
    ticket: true
  }
}
function OwnCard() {
  return (
    <ThemeProvider components={{ Card: { variants: { variant: { ticket: 'border-dashed border-accent bg-accent-soft' } } } }}>
      <Card
        variant="ticket"
        title="Vilnius to Tallinn"
        description="Seat 12A"
        className="max-w-md"
        slots={{ header: 'header' }}
        slotProps={{ title: { className: 'font-mono' }, content: { 'aria-label': 'Details' } }}
        footer={<ExternalLink href="https://example.com">Open the ticket</ExternalLink>}
      >
        <Text>Departs 08:40</Text>
      </Card>
    </ThemeProvider>
  )
}

const hours = Array.from({ length: 24 }, (_, i) => Date.UTC(2026, 0, 5, i))
function Weather() {
  const temp = hours.map((_, i) => Math.round(80 * Math.sin((i - 8) / 4)) / 10)
  return (
    <TimeChart
      title="Today"
      times={hours}
      unit="°"
      series={[
        { label: 'High', values: temp.map((t) => t + 2), kind: 'band', color: 'chart-band' },
        { label: 'Low', values: temp.map((t) => t - 2), kind: 'band', color: 'chart-band' },
        { label: 'Temperature', values: temp, color: 'chart-2', width: 3 },
      ]}
      bands={[{ upper: 0, lower: 1 }]}
      thresholds={[{ value: 0, label: 'Freezing', color: 'info' }]}
      formatTime={(ms) => new Date(ms).toISOString().slice(11, 16)}
      formatTick={(ms) => new Date(ms).toISOString().slice(11, 16)}
      renderLegend={() => <p className="text-meta text-muted">The band shows the range of the forecasts.</p>}
      renderTooltip={(r) => <p className="p-1 text-[13px]">{temp[r.index]}° at {new Date(r.time).toISOString().slice(11, 16)}</p>}
    />
  )
}

function CardList() {
  const t = useDataTable({ columns, rows: runs, rowId: (r) => r.id, selectable: true, defaultPage: { index: 0, size: 3 } })
  return (
    <div>
      <ul className="grid gap-3 md:grid-cols-3" aria-label="Runs">
        {t.rows.map((r) => (
          <li key={r.id}>
            <button type="button" aria-pressed={t.selection.isSelected(r.id)} onClick={() => t.selection.toggle(r.id)} className="w-full rounded-lg border border-default bg-surface p-4 text-left aria-pressed:border-accent aria-pressed:bg-accent-soft">
              <Text as="span">{r.original.agent}</Text>
              <Text size="meta" tone="muted">
                {r.original.tokens} tokens
              </Text>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Button size="sm" onClick={() => t.paging.go(t.paging.page.index + 1)}>
          Next
        </Button>
        <Text size="meta" tone="muted" aria-live="polite">
          {t.selection.selected.length} selected
        </Text>
      </div>
    </div>
  )
}
