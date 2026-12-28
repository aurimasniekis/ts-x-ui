import { Pencil, Trash2 } from 'lucide-react'
import { Badge, Button } from '@aurimasniekis/ts-x-ui'
import { BarChart, Donut, Gauge, Heatmap, MeterBar, Sparkline } from '@aurimasniekis/ts-x-ui/charts'
import { TimeChart } from '@aurimasniekis/ts-x-ui/charts-time'
import { DataTable, type Column } from '@aurimasniekis/ts-x-ui/tables'
import { DiffViewer, JSONViewer, LogViewer } from '@aurimasniekis/ts-x-ui/technical'
import { runs, statusTone, type Run } from '../data'
import { bool, story, variants } from '../story'

const columns: Column<Run>[] = [
  { id: 'id', header: 'Run', cell: (r) => <span className="font-mono text-[13px]">{r.id}</span>, sortable: true, rowHeader: true },
  { id: 'agent', header: 'Agent', cell: (r) => r.agent, sortable: true },
  { id: 'status', header: 'Status', cell: (r) => <Badge tone={statusTone[r.status]}>{r.status}</Badge>, sortable: true },
  { id: 'tokens', header: 'Tokens', cell: (r) => r.tokens.toLocaleString('en'), align: 'right', sortable: true, footer: 'sum', format: (n) => n.toLocaleString('en') },
]
const filterColumns: Column<Run>[] = [
  ...columns,
  // Off until it is switched on in the columns menu.
  { id: 'started', header: 'Started', cell: (r) => r.started.slice(0, 10), sortable: true, defaultHidden: true },
  // `from` also leaves a column out on narrower screens.
  { id: 'hour', header: 'Hour', cell: (r) => r.started.slice(11, 16), defaultHidden: true, from: 'sm' },
  { id: 'thousands', header: 'Thousands', cell: (r) => Math.round(r.tokens / 1000), align: 'right', defaultHidden: true, from: 'md' },
  { id: 'day', header: 'Day', cell: (r) => r.started.slice(8, 10), defaultHidden: true, from: 'lg' },
  { id: 'month', header: 'Month', cell: (r) => r.started.slice(5, 7), defaultHidden: true, from: 'lg' },
  { id: 'note', header: 'Note', cell: (r) => `${r.agent}, ${r.status}`, minWidth: 240, defaultHidden: true },
  // Never shown: they are there for the filters.
  { id: 'region', header: 'Region', cell: () => null, filterOnly: true, value: (r) => (r.tokens % 2 ? 'north' : 'south') },
  { id: 'size', header: 'Size', cell: () => null, filterOnly: true, filter: (r, wanted) => (r.tokens > 20_000) === (wanted === 'large') },
]
const start = Date.UTC(2026, 0, 5)
const times = Array.from({ length: 48 }, (_, i) => start + i * 1_800_000)
const wave = (a: number, b: number, c: number) => times.map((_, i) => Math.round((a + b * Math.sin(i / 6 + c)) * 10) / 10)

export default [
  story({
    id: 'table',
    group: 'Tables',
    title: 'DataTable',
    from: 'tables',
    description: 'Sorting, search, selection, paging, columns and row actions, on TanStack Table.',
    controls: { density: variants(['normal', 'compact', 'comfortable']), selectable: bool(true), resizable: bool(), loading: bool(), failed: bool() },
    render: ({ density, selectable, resizable, loading, failed }) => (
      <DataTable
        label="Runs"
        columns={columns}
        rows={loading ? undefined : runs}
        error={failed ? new Error('The server did not answer.') : undefined}
        onRetry={() => {}}
        rowId={(r) => r.id}
        density={density}
        selectable={selectable}
        resizable={resizable}
        defaultSort={{ id: 'id', desc: false }}
        defaultPage={{ index: 0, size: 10 }}
        rowLabel={(r) => r.id}
        rowActions={(r) => [
          { label: 'Rename', icon: <Pencil />, onSelect: () => {} },
          { label: 'Delete', icon: <Trash2 />, destructive: true, disabled: r.status === 'running', onSelect: () => {} },
        ]}
        bulkActions={({ rows, clear }) => (
          <Button size="sm" onClick={clear}>
            Run {rows.length} again
          </Button>
        )}
        toolbar={
          <>
            <DataTable.Search />
            <DataTable.Filter column="status" label="Status" options={[{ value: 'done', label: 'Done' }, { value: 'failed', label: 'Failed' }, { value: 'running', label: 'Running' }]} />
            <DataTable.ColumnMenu />
          </>
        }
      />
    ),
  }),
  story({
    id: 'table-filters',
    group: 'Tables',
    title: 'Filters and hidden columns',
    from: 'tables',
    description: 'Columns that are only there to filter by, and columns that start hidden. Some columns only appear on wider screens. On a phone the filters wrap.',
    render: () => (
      <DataTable
        label="Runs to filter"
        columns={filterColumns}
        rows={runs}
        rowId={(r) => r.id}
        defaultPage={{ index: 0, size: 5 }}
        resizable
        saveAs="runs-to-filter"
        toolbar={
          <>
            <DataTable.Search />
            <DataTable.Filter column="status" label="Status" options={[{ value: 'done', label: 'Done' }, { value: 'failed', label: 'Failed' }, { value: 'running', label: 'Running' }]} />
            <DataTable.Filter column="agent" label="Agent" options={[{ value: 'reviewer', label: 'Reviewer' }, { value: 'librarian', label: 'Librarian' }, { value: 'gardener', label: 'Gardener' }]} />
            <DataTable.Filter column="region" label="Region" options={[{ value: 'north', label: 'North' }, { value: 'south', label: 'South' }]} />
            <DataTable.Filter column="size" label="Size" options={[{ value: 'large', label: 'Large' }, { value: 'small', label: 'Small' }]} />
            <DataTable.ClearFilters />
            <DataTable.ColumnMenu />
          </>
        }
      />
    ),
  }),
  story({
    id: 'table-expanded',
    group: 'Tables',
    title: 'Expanded and virtual rows',
    from: 'tables',
    description: 'Details below a row, and only the visible rows in the page.',
    render: () => (
      <div className="flex flex-col gap-6">
        <DataTable label="Runs with details" columns={columns} rows={runs.slice(0, 4)} rowId={(r) => r.id} defaultExpanded={['run-002']} renderExpanded={(r) => <p className="p-3 text-[13px] text-secondary">{r.agent} used {r.tokens} tokens.</p>} />
        <DataTable label="Many runs" columns={columns} rows={runs} rowId={(r) => r.id} virtualHeight="16rem" />
      </div>
    ),
  }),
  story({
    id: 'time-chart',
    group: 'Charts',
    title: 'TimeChart',
    from: 'charts-time',
    description: 'Lines, areas, bands, thresholds and annotations. Drag to zoom; arrow keys read values.',
    render: () => (
      <TimeChart
        title="Temperature"
        times={times}
        unit="°C"
        series={[
          { label: 'Office', values: wave(21, 2, 0) },
          { label: 'Server room', values: wave(26, 3, 1.5) },
          { label: 'Cellar', values: wave(14, 1, 3), dashed: true },
        ]}
        thresholds={[{ value: 28, label: 'Too warm' }]}
        annotations={[{ at: times[20]!, label: 'Window opened' }]}
        formatTime={(ms) => new Date(ms).toISOString().slice(11, 16)}
        formatTick={(ms) => new Date(ms).toISOString().slice(11, 16)}
      />
    ),
  }),
  story({
    id: 'bar-chart',
    group: 'Charts',
    title: 'BarChart',
    from: 'charts',
    description: 'Stacked or grouped, upright or lying.',
    controls: { layout: variants(['stacked', 'grouped']), orientation: variants(['vertical', 'horizontal']) },
    render: ({ layout, orientation }) => (
      <BarChart
        title="Runs per day"
        layout={layout}
        orientation={orientation}
        series={[
          { key: 'done', label: 'Done' },
          { key: 'failed', label: 'Failed' },
        ]}
        data={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => ({ key: d, label: d, value: { done: 20 + ((i * 13) % 30), failed: (i * 5) % 9 } }))}
      />
    ),
  }),
  story({
    id: 'small-charts',
    group: 'Charts',
    title: 'Small charts',
    from: 'charts',
    description: 'Sparkline, donut, gauge, meter and heatmap.',
    render: () => (
      <div className="grid gap-6 md:grid-cols-2">
        <Sparkline label="Requests" values={wave(20, 8, 0)} area />
        <MeterBar label="Disk" value={72} thresholds={[{ from: 70, color: 'warning', label: 'Getting full' }]} showLabel />
        <Donut title="Tokens by agent" data={[{ label: 'reviewer', value: 48 }, { label: 'librarian', value: 27 }, { label: 'gardener', value: 25 }]} />
        <Gauge label="CPU" value={41} showLabel />
        <div className="md:col-span-2">
          <Heatmap title="Activity" rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} columns={Array.from({ length: 24 }, (_, i) => String(i))} labelEvery={3} values={Array.from({ length: 5 }, (_, r) => Array.from({ length: 24 }, (_, c) => (c > 6 && c < 20 ? ((r + 2) * c) % 17 : 0)))} />
        </div>
      </div>
    ),
  }),
  story({
    id: 'json-viewer',
    group: 'Technical',
    title: 'JSON, logs and diffs',
    from: 'technical',
    description: 'For payloads, output and changes.',
    render: () => (
      <div className="flex flex-col gap-6">
        <JSONViewer value={{ id: 'run-001', ok: true, usage: { input: 1200, output: 340 }, tags: ['nightly', 'eu'], parent: null }} />
        <LogViewer
          label="Output"
          lines={[
            { text: 'Starting reviewer', level: 'info' },
            { text: 'Cache is cold', level: 'warn' },
            { text: '\u001b[32mdone\u001b[0m in 3.2 s', level: 'info' },
            { text: 'cannot reach registry', level: 'error' },
          ]}
        />
        <DiffViewer before={'name: a\nport: 80\n'} after={'name: a\nport: 8080\nhost: ::\n'} />
      </div>
    ),
  }),
]
