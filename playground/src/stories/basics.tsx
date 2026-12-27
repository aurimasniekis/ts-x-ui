import * as React from 'react'
import { Archive, Bot, Copy, Inbox, Plus, Settings, Trash2 } from 'lucide-react'
import * as UI from '@aurimasniekis/ts-x-ui'
import { TimeChart } from '@aurimasniekis/ts-x-ui/charts-time'
import { DateTimeInput } from '@aurimasniekis/ts-x-ui/inputs'
import { NavLink } from '@aurimasniekis/ts-x-ui/navigation'
import { bool, number, Row, Stack, story, text, variants } from '../story'

const { Button, IconButton, Card, Badge, Chip, Text, Heading } = UI

const departures = [6, 9, 12, 15].map((h) => Date.UTC(2026, 0, 6, h))

function Departure({ title, planned }: { title: string; planned: string }) {
  const [at, setAt] = React.useState<string | undefined>(planned)
  const { formatTime, formatExact } = UI.useTimeFormat()
  return (
    <Card title={title}>
      <UI.KVList
        items={[
          { label: 'Departs', value: formatTime(at) },
          { label: 'Exact time', value: formatExact(at) },
          { label: 'Listed', value: <UI.Timestamp value={at} /> },
          { label: 'Relative', value: <UI.RelativeTime value={at} /> },
        ]}
      />
      <UI.Field label="New departure" className="mt-4">{(f) => <DateTimeInput {...f} className="max-w-64" value={at} onValueChange={setAt} />}</UI.Field>
    </Card>
  )
}

export default [
  story({
    id: 'button',
    group: 'Actions',
    title: 'Button',
    description: 'Every action with a label. One primary button per view.',
    controls: { variant: variants(['secondary', 'primary', 'ghost', 'danger', 'link']), size: variants(['md', 'sm', 'lg']), loading: bool(), disabled: bool(), label: text('Save changes') },
    render: ({ label, ...p }) => (
      <Stack>
        <Row>
          <Button {...p}>{label}</Button>
        </Row>
        <Row>
          {(['primary', 'secondary', 'ghost', 'danger', 'link'] as const).map((v) => (
            <Button key={v} variant={v}>
              <Plus aria-hidden="true" />
              {v}
            </Button>
          ))}
        </Row>
        <Row>
          <IconButton label="Settings" icon={<Settings />} />
          <IconButton label="Delete" icon={<Trash2 />} variant="danger" />
          <UI.ButtonGroup>
            <Button>Day</Button>
            <Button>Week</Button>
            <Button>Month</Button>
          </UI.ButtonGroup>
          <Button asChild variant="ghost">
            <a href="#link">A link that looks like a button</a>
          </Button>
        </Row>
      </Stack>
    ),
  }),
  story({
    id: 'typography',
    group: 'Foundations',
    title: 'Typography',
    description: 'Named roles instead of sizes, so a theme can change them.',
    render: () => (
      <Stack>
        <Heading level={1} size="title">
          Title
        </Heading>
        <Heading level={2} size="section">
          Section
        </Heading>
        <Heading level={3} size="item">
          Item
        </Heading>
        <Text>Body text with <UI.Code>inline code</UI.Code> and <UI.ExternalLink href="https://example.com">an external link</UI.ExternalLink>.</Text>
        <Text size="meta" tone="muted">
          Meta text, for times and hints
        </Text>
        <Text size="micro" tone="muted">
          Micro, for labels of groups
        </Text>
        <Text mono>01J8ZK4M2N</Text>
      </Stack>
    ),
  }),
  story({
    id: 'colors',
    group: 'Foundations',
    title: 'Colours',
    description: 'Semantic tokens. Components never use a palette directly.',
    render: () => (
      <UI.Grid columns="9rem" gap={3}>
        {['bg-canvas', 'bg-sidebar', 'bg-surface', 'bg-surface-hover', 'bg-elevated', 'bg-accent', 'bg-accent-solid', 'bg-accent-soft', 'bg-success', 'bg-success-soft', 'bg-warning', 'bg-warning-soft', 'bg-danger', 'bg-danger-soft', 'bg-info', 'bg-info-soft', 'bg-mcp', 'bg-mcp-soft', 'bg-chart1', 'bg-chart2', 'bg-chart3', 'bg-chart4', 'bg-chart5', 'bg-chart6', 'bg-chart7'].map((c) => (
          <div key={c}>
            <div className={`h-12 rounded-md border border-subtle ${c}`} />
            <Text size="meta" tone="muted" className="mt-1">
              {c.slice(3)}
            </Text>
          </div>
        ))}
      </UI.Grid>
    ),
  }),
  story({
    id: 'card',
    group: 'Display',
    title: 'Card',
    description: 'A surface with optional header and footer. Use props, or compose its parts.',
    controls: { variant: variants(['surface', 'elevated', 'outline', 'plain']), title: text('Nightly backup'), footer: bool(true) },
    render: ({ variant, title, footer }) => (
      <UI.Grid columns="17rem">
        <Card variant={variant} title={title} description="Copies the database at 03:00" icon={<Archive />} actions={<Badge tone="success">On</Badge>} footer={footer && <Button size="sm">Run now</Button>}>
          <Text tone="secondary">The last copy is 42 MB.</Text>
        </Card>
        <Card variant={variant}>
          <Card.Header>
            <Card.Title>Composed</Card.Title>
            <Card.Actions>
              <IconButton label="Copy" size="icon-sm" icon={<Copy />} />
            </Card.Actions>
          </Card.Header>
          <Card.Content>
            <Text tone="secondary">The same parts, in your order.</Text>
          </Card.Content>
        </Card>
        <UI.MetricCard label="Requests" value="12 480" hint="last 24 hours" trend={{ direction: 'up', label: '+8 %', good: true }} />
      </UI.Grid>
    ),
  }),
  story({
    id: 'badge',
    group: 'Display',
    title: 'Badge and Chip',
    description: 'Badges state something; chips are values, and can be removed.',
    controls: { dot: bool() },
    render: ({ dot }) => (
      <Stack>
        <Row>
          {(['neutral', 'accent', 'success', 'warning', 'danger', 'info', 'mcp'] as const).map((t) => (
            <Badge key={t} tone={t} dot={dot}>
              {t}
            </Badge>
          ))}
          <Badge shape="count" tone="accent">
            12
          </Badge>
        </Row>
        <Row>
          <Chip>plain</Chip>
          <Chip tone={UI.tintFor('backend')} dot>
            backend
          </Chip>
          <Chip onRemove={() => {}} removeLabel="Remove filter">
            status: open
          </Chip>
        </Row>
      </Stack>
    ),
  }),
  story({
    id: 'data',
    group: 'Display',
    title: 'Lists of facts',
    description: 'KVList, Timeline, Avatar, RelativeTime and CodeBlock with its colours.',
    render: () => (
      <Stack>
        <UI.KVList
          items={[
            { label: 'Owner', value: <Row><UI.Avatar name="Ada Lovelace" size="sm" /> Ada Lovelace</Row> },
            { label: 'Identifier', value: '01J8ZK4M2N', mono: true },
            { label: 'Created', value: <UI.RelativeTime value="2026-01-05T10:00:00Z" /> },
          ]}
        />
        <UI.Timeline
          items={[
            { id: '1', title: 'Deployed', time: '10:42', tone: 'success', description: 'Version 1.4.0' },
            { id: '2', title: 'Build failed', time: '10:31', tone: 'danger' },
            { id: '3', title: 'Created', time: '10:30' },
          ]}
        />
        <UI.AvatarGroup people={['Ada Lovelace', 'Alan Turing', 'Grace Hopper', 'Edsger Dijkstra', 'Barbara Liskov'].map((name) => ({ name }))} max={3} />
        <UI.CodeBlock caption="Shell" language="shell" code="pnpm add @aurimasniekis/ts-x-ui" />
        <UI.CodeBlock caption="main.tf" language="hcl" code={'# A webhook\nresource "tl_starter_webhook" "automation" {\n  name    = "Automation"\n  url     = "https://${var.host}/events"\n  enabled = true\n  retries = 8\n}'} />
        <UI.CodeBlock caption="config.json" language="json" code={JSON.stringify({ name: 'starter', port: 8090, tls: false, tags: ['a', 'b'] }, null, 2)} />
      </Stack>
    ),
  }),
  story({
    id: 'time-zone',
    group: 'Display',
    title: 'Time zone',
    description: 'TimeZoneProvider sets the zone of every time inside; useTimeFormat writes times of your own in it, and DateTimeInput reads what is typed in it. What is not in the zone of the browser says so.',
    controls: { timeZone: variants(['Europe/Vilnius', 'America/New_York', 'America/Argentina/Buenos_Aires', 'UTC', '']), chart: bool() },
    render: function Zones({ timeZone, chart }) {
      return (
        <Stack>
          <UI.TimeZoneProvider timeZone={timeZone}>
            <Departure title="Ferry" planned="2026-01-06T12:15:00Z" />
            <UI.TimeZoneProvider timeZone="Asia/Tokyo">
              <Departure title="Night train, in its own zone" planned="2026-01-06T12:15:00Z" />
            </UI.TimeZoneProvider>
          </UI.TimeZoneProvider>
          {chart && <TimeChart title="Passengers" timeZone={timeZone} times={departures} series={[{ label: 'Aboard', values: [42, 87, 64, 9] }]} />}
        </Stack>
      )
    },
  }),
  story({
    id: 'time-zone-note',
    group: 'Display',
    title: 'Time zone note',
    description: 'TimeZoneNote says which zone the times of a page are in, as text that needs no mouse or keyboard to open. Once per page; in the zone of the browser it shows nothing.',
    controls: { timeZone: variants(['Europe/Vilnius', 'America/New_York', 'UTC', '']) },
    render: ({ timeZone }) => (
      <UI.TimeZoneProvider timeZone={timeZone}>
        <Stack>
          <UI.TimeZoneNote />
          <UI.KVList items={[{ label: 'Departs', value: <UI.Timestamp value="2026-01-06T12:15:00Z" /> }]} />
        </Stack>
      </UI.TimeZoneProvider>
    ),
  }),
  story({
    id: 'feedback',
    group: 'Feedback',
    title: 'States',
    description: 'Empty, failed, loading, and notices in the page.',
    controls: { tone: variants(['info', 'success', 'warning', 'danger']), progress: number(40) },
    render: ({ tone, progress }) => (
      <Stack>
        <UI.Notice tone={tone} title="Two-factor sign-in is off" actions={<Button size="sm">Turn on</Button>}>
          Anyone with the password can sign in.
        </UI.Notice>
        <UI.Progress label="Upload" value={progress} />
        <Row>
          <UI.Spinner />
          <UI.Skeleton className="h-4 w-40" />
        </Row>
        <UI.EmptyState icon={Inbox} title="Nothing here yet" description="New messages arrive by webhook." action={<Button variant="primary">Add webhook</Button>} />
        <UI.ErrorState error={new Error('The server answered 503.')} onRetry={() => {}} />
      </Stack>
    ),
  }),
  story({
    id: 'navigation',
    group: 'Navigation',
    title: 'Tabs, Segmented, Accordion',
    description: 'Switches between parts of one page, and links that look like tabs for separate pages.',
    render: function Nav() {
      const [v, setV] = React.useState<'list' | 'board'>('list')
      return (
        <Stack>
          <UI.Tabs defaultValue="a">
            <UI.Tabs.List aria-label="Example">
              <UI.Tabs.Trigger value="a">Overview</UI.Tabs.Trigger>
              <UI.Tabs.Trigger value="b">Runs</UI.Tabs.Trigger>
            </UI.Tabs.List>
            <UI.Tabs.Content value="a" className="pt-3">The overview</UI.Tabs.Content>
            <UI.Tabs.Content value="b" className="pt-3">The runs</UI.Tabs.Content>
          </UI.Tabs>
          <nav aria-label="Pages that look like tabs" className={UI.tabListClass}>
            {/* Without `exact` this one would be marked on every page below it. */}
            <NavLink to="/components" exact className={UI.tabClass}>
              All components
            </NavLink>
            <NavLink to="/components/navigation" className={UI.tabClass}>
              This page
            </NavLink>
            <NavLink to="/theme" className={UI.tabClass}>
              Theme
            </NavLink>
          </nav>
          <Row>
            <UI.Segmented label="View" value={v} onValueChange={setV} options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} />
          </Row>
          <UI.Accordion defaultOpen={['1']} items={[{ id: '1', title: 'What is kept?', content: 'Thirty days of events.' }, { id: '2', title: 'Where?', content: 'In SQLite.' }]} />
        </Stack>
      )
    },
  }),
  story({
    id: 'inputs',
    group: 'Inputs',
    title: 'Basic inputs',
    description: 'Field joins the label, hint and error with any control.',
    controls: { error: bool(), disabled: bool(), size: variants(['md', 'sm', 'lg']) },
    render: function Inputs({ error, disabled, size }) {
      const [q, setQ] = React.useState('')
      const [n, setN] = React.useState<number | undefined>(30)
      const [s, setS] = React.useState<string>('eu')
      const [r, setR] = React.useState('daily')
      const [c, setC] = React.useState<string[]>(['mail'])
      const [level, setLevel] = React.useState(40)
      return (
        <Stack>
          <UI.Field label="Name" hint="Shown to everyone" error={error ? 'This name is taken.' : undefined} required>
            {(f) => <UI.Input {...f} inputSize={size} disabled={disabled} defaultValue="Nightly backup" />}
          </UI.Field>
          <UI.Field label="Region">{(f) => <UI.Select {...f} size={size} disabled={disabled} value={s} onValueChange={setS} options={[{ value: 'eu', label: 'Europe', description: 'Frankfurt' }, { value: 'us', label: 'United States', description: 'Virginia' }]} />}</UI.Field>
          <UI.Field label="Keep for">{(f) => <UI.NumberInput {...f} disabled={disabled} value={n} onValueChange={setN} unit="days" />}</UI.Field>
          <UI.Field label="Password">{(f) => <UI.PasswordInput {...f} disabled={disabled} defaultValue="correct horse" />}</UI.Field>
          <UI.SearchInput aria-label="Search" value={q} onValueChange={setQ} placeholder="Search" />
          <UI.Field label="Notes">{(f) => <UI.Textarea {...f} disabled={disabled} placeholder="Grows with its text" />}</UI.Field>
          <UI.RadioGroup label="Schedule" cards value={r} onValueChange={setR} options={[{ value: 'daily', label: 'Every day', description: 'At 03:00' }, { value: 'weekly', label: 'Every week', description: 'On Sunday' }]} />
          <UI.CheckboxGroup label="Tell me by" value={c} onValueChange={setC} options={[{ value: 'mail', label: 'Mail' }, { value: 'push', label: 'Push' }]} />
          <UI.Slider label="Level" value={level} onValueChange={setLevel} format={(v) => `${v} %`} />
          <UI.SwitchRow label="Enabled" description="Runs on schedule" defaultChecked disabled={disabled} />
        </Stack>
      )
    },
  }),
  story({
    id: 'overlays',
    group: 'Overlays',
    title: 'Dialogs, drawers and menus',
    description: 'Overlays trap focus, close with Escape and give the focus back.',
    controls: { size: variants(['sm', 'md', 'lg']) },
    render: function Overlays({ size }) {
      const [confirm, setConfirm] = React.useState(false)
      return (
        <Row>
          <UI.Dialog>
            <UI.Dialog.Trigger asChild>
              <Button>Dialog</Button>
            </UI.Dialog.Trigger>
            <UI.Dialog.Content
              size={size}
              title="Rename agent"
              description="Runs keep the old name."
              footer={
                <>
                  <UI.Dialog.Close asChild>
                    <Button variant="ghost">Cancel</Button>
                  </UI.Dialog.Close>
                  <Button variant="primary">Rename</Button>
                </>
              }
            >
              <UI.Field label="Name">{(f) => <UI.Input {...f} defaultValue="reviewer" />}</UI.Field>
            </UI.Dialog.Content>
          </UI.Dialog>
          <UI.Drawer>
            <UI.Drawer.Trigger asChild>
              <Button>Drawer</Button>
            </UI.Drawer.Trigger>
            <UI.Drawer.Content title="Run 42" description="Finished in 3 minutes">
              <UI.KVList items={[{ label: 'Agent', value: 'reviewer' }, { label: 'Tokens', value: '18 204' }]} />
            </UI.Drawer.Content>
          </UI.Drawer>
          <UI.DropdownMenu>
            <UI.DropdownMenu.Trigger asChild>
              <Button>Menu</Button>
            </UI.DropdownMenu.Trigger>
            <UI.DropdownMenu.Content>
              <UI.DropdownMenu.Label>Agent</UI.DropdownMenu.Label>
              <UI.DropdownMenu.Item shortcut="e">Edit</UI.DropdownMenu.Item>
              <UI.DropdownMenu.Item>Duplicate</UI.DropdownMenu.Item>
              <UI.DropdownMenu.Separator />
              <UI.DropdownMenu.Item destructive>Delete</UI.DropdownMenu.Item>
            </UI.DropdownMenu.Content>
          </UI.DropdownMenu>
          <UI.Popover>
            <UI.Popover.Trigger asChild>
              <Button>Popover</Button>
            </UI.Popover.Trigger>
            <UI.Popover.Content className="w-64 p-3">Anything can be in here.</UI.Popover.Content>
          </UI.Popover>
          <UI.Tooltip content="Starts a run" shortcut="r">
            <Button>
              <Bot aria-hidden="true" /> Tooltip
            </Button>
          </UI.Tooltip>
          <Button variant="danger" onClick={() => setConfirm(true)}>
            Confirm
          </Button>
          <UI.ConfirmDialog open={confirm} onOpenChange={setConfirm} tone="danger" title="Delete reviewer?" description="Its 128 runs are deleted too." typeToConfirm="reviewer" confirmLabel="Delete" onConfirm={() => new Promise((r) => setTimeout(r, 600))} />
        </Row>
      )
    },
  }),
]
