import * as React from 'react'
import { Badge, Button, Field } from '@aurimasniekis/ts-x-ui'
import { Board, SortableList, type BoardColumn } from '@aurimasniekis/ts-x-ui/board'
import { Calendar, MiniMonth, useCalendar, type CalendarMode } from '@aurimasniekis/ts-x-ui/calendar'
import { CodeEditor, ExpressionEditor, JSONEditor, MarkdownEditor, type CodeLanguage, type CompletionOption } from '@aurimasniekis/ts-x-ui/editor'
import { ActivityFeed, type FeedEntry } from '@aurimasniekis/ts-x-ui/feed'
import { toast } from '@aurimasniekis/ts-x-ui/notifications'
import { LiveTerminal, parseCast, TerminalPlayer } from '@aurimasniekis/ts-x-ui/terminal'
import { Bot, Brain, Download, FilePen, Play, SquareTerminal } from 'lucide-react'
import { demoEvents, zone } from '../demo-events'
import { fakeShell, recording } from '../demo-terminal'
import { bool, Stack, story, variants } from '../story'

const samples: Record<Exclude<CodeLanguage, 'json' | 'markdown'>, string> = {
  yaml: 'services:\n  web:\n    image: harbour:latest # built by CI\n    ports: ["8080:8080"]\n    restart: always\n',
  hcl: 'resource "harbour_token" "ci" {\n  name   = "ci"\n  expiry = 90 # days\n}\n',
  shell: '#!/bin/sh\nset -e\nexport PORT=8080\n./harbour --config "$HOME/harbour.yaml"\n',
  ts: "import { createClient } from './api'\n\nexport const client = createClient({ baseUrl: '/api', retries: 3 })\n",
  css: ':root {\n  --accent-primary: #6366f1; /* indigo */\n}\n',
  http: 'POST /api/runs HTTP/1.1\nContent-Type: application/json\n\n{"task": "nightly"}\n',
  text: 'Just text.\nNothing is coloured here.\n',
}
const words: CompletionOption[] = [
  { label: 'event.type', detail: 'string', info: 'Such as run.finished.' },
  { label: 'event.payload.state', detail: 'string' },
  { label: 'event.payload.duration', detail: 'number', info: 'In milliseconds.' },
  { label: 'contains', detail: 'function', apply: 'contains(' },
]

function Code({ language, readOnly }: { language: keyof typeof samples; readOnly?: boolean }) {
  const [value, setValue] = React.useState(samples[language])
  return <CodeEditor label="Code" language={language} readOnly={readOnly} value={value} onChange={setValue} />
}
function Expression() {
  const [value, setValue] = React.useState('event.type == "run.finished" && event.payload.stat == "failed"')
  const at = value.search(/\bevent\.payload\.stat\b/)
  return (
    <Field label="Condition" hint="Ctrl+Space offers names." error={at < 0 ? undefined : 'There is no field “stat”. Did you mean “state”?'}>
      {(f) => <ExpressionEditor {...f} label="Condition" value={value} onChange={setValue} completions={words} errorAt={at < 0 ? undefined : at} />}
    </Field>
  )
}
function Json() {
  const [value, setValue] = React.useState<unknown>({ name: 'nightly', retries: 3, tags: ['eu'] })
  return <JSONEditor label="Settings" value={value} onValueChange={setValue} />
}
function Notes() {
  const [value, setValue] = React.useState('## Release\n\nShips **Friday**, see [the plan](https://example.com).\n\n- [x] Build\n- [ ] Announce\n')
  return <MarkdownEditor label="Notes" value={value} onChange={setValue} />
}

function Shell() {
  const [shell] = React.useState(fakeShell)
  return <LiveTerminal label="Shell in web-1" source={shell.source} onInput={shell.input} />
}
const build = parseCast(recording)
const download = `data:application/x-asciicast,${encodeURIComponent(recording)}`

function Planner({ mode, hour12, busy }: { mode: CalendarMode; hour12?: boolean; busy?: boolean }) {
  const options = { timeZone: zone, hour12 }
  const calendar = useCalendar({ ...options, defaultMode: mode })
  const [events] = React.useState(demoEvents)
  return (
    <div className="flex flex-col gap-4">
      <Calendar {...options} calendar={calendar} events={events} busy={busy} maxHeight="34rem" onSelectEvent={(e) => toast(e.title)} onSelectSlot={(s) => toast(`New event at ${s.start.toISOString()}`)} />
      <MiniMonth timeZone={zone} value={calendar.date} onValueChange={calendar.setDate} range={[calendar.days[0]!, calendar.days.at(-1)!]} />
    </div>
  )
}

const T = Date.parse('2026-01-06T09:30:00Z')
const feed: FeedEntry[] = [
  { id: 1, kind: 'line', time: T, icon: Play, text: 'Running' },
  { id: 2, kind: 'line', time: T + 800, icon: Bot, text: 'Session started' },
  { id: 3, kind: 'detail', time: T + 2000, icon: Brain, title: 'Thinking', text: 'The port is probably set in two places.' },
  { id: 4, kind: 'message', text: 'The server ignores `PORT`. I will look at how the configuration is read.' },
  { id: 5, kind: 'action', name: 'Shell', title: 'grep -rn PORT .', icon: SquareTerminal, status: 'ok', durationMs: 240, sections: [{ label: 'Input', text: 'grep -rn PORT .', language: 'shell' }, { label: 'Output', text: 'config.go:12: os.Getenv("HTTP_PORT")' }] },
  { id: 6, kind: 'action', name: 'Edit', title: 'config.go', icon: FilePen, status: 'ok', durationMs: 90, open: true, sections: [{ label: 'Changes to config.go', hunks: [{ old_start: 11, new_start: 11, lines: [' func port() string {', '-\treturn os.Getenv("HTTP_PORT")', '+\treturn os.Getenv("PORT")', ' }'] }] }] },
  { id: 7, kind: 'line', time: T + 9000, tone: 'warning', text: 'The cache is cold; the tests take longer.' },
  { id: 8, kind: 'action', name: 'Shell', title: 'rm -rf /data', icon: SquareTerminal, status: 'denied', sections: [{ label: 'Why it was refused', text: 'Outside of the working folder.' }] },
  { id: 9, kind: 'action', name: 'Shell', title: 'go test ./...', icon: SquareTerminal, status: 'running' },
  { id: 10, kind: 'notice', tone: 'success', title: 'Result accepted', text: 'report.md, 2.1 KiB' },
]

interface Ship {
  id: string
  name: string
  cargo: string
}
const ship = (name: string, cargo: string): Ship => ({ id: name.toLowerCase(), name, cargo })
const fleet: BoardColumn<Ship>[] = [
  { id: 'sea', title: 'At sea', cards: [ship('Aurora', 'Grain'), ship('Borealis', 'Timber'), ship('Cygnus', 'Steel')] },
  { id: 'port', title: 'In port', cards: [ship('Draco', 'Cars')] },
  { id: 'dock', title: 'In dock', cards: [] },
  { id: 'sold', title: 'Sold', locked: true, cards: [ship('Eridanus', '–')] },
]
function Fleet({ readOnly }: { readOnly?: boolean }) {
  return (
    <Board
      label="Ships"
      columns={fleet}
      cardId={(s) => s.id}
      cardLabel={(s) => s.name}
      onMove={readOnly ? undefined : ({ card, to }) => void toast(`${card.name}: ${to}`)}
      renderCard={(s) => (
        <>
          <p className="text-[13.5px] font-medium text-primary">{s.name}</p>
          <Badge className="mt-1.5">{s.cargo}</Badge>
        </>
      )}
    />
  )
}
function Order() {
  const [items, setItems] = React.useState(['Met Office', 'Open-Meteo', 'Yr', 'Own station'])
  return (
    <SortableList label="Order of sources" items={items} onReorder={setItems} itemId={(i) => i} itemLabel={(i) => i}>
      {(item, i) => (
        <span className="flex justify-between text-[13px] text-primary">
          {item} <span className="text-muted">{i === 0 ? 'Asked first' : ''}</span>
        </span>
      )}
    </SortableList>
  )
}

export default [
  story({
    id: 'code-editor',
    group: 'Editors',
    title: 'Code editor',
    from: 'editor',
    description: 'CodeMirror in the colours of the theme. Escape, then Tab, leaves it.',
    controls: { language: variants(['yaml', 'hcl', 'shell', 'ts', 'css', 'http', 'text']), readOnly: bool() },
    render: ({ language, readOnly }) => <Code key={language} language={language as keyof typeof samples} readOnly={readOnly} />,
  }),
  story({ id: 'expression-editor', group: 'Editors', title: 'Expression editor', from: 'editor', description: 'One line with completion and a mark where the mistake is.', render: () => <Expression /> }),
  story({
    id: 'json-markdown-editor',
    group: 'Editors',
    title: 'JSON and Markdown editors',
    from: 'editor',
    description: 'JSON is checked while typing and gives a parsed value. Markdown has a preview.',
    render: () => (
      <div className="flex flex-col gap-6">
        <Json />
        <Notes />
      </div>
    ),
  }),
  story({ id: 'terminal-player', group: 'Terminal', title: 'Recorded terminal', from: 'terminal', description: 'Replays an asciinema recording or the records of a server. Long pauses are cut short.', render: () => (
      <TerminalPlayer
        label="Build 12"
        events={build}
        actions={
          <Button size="sm" asChild>
            <a href={download} download="build-12.cast">
              <Download aria-hidden="true" /> .cast
            </a>
          </Button>
        }
      />
    ) }),
  story({ id: 'terminal-live', group: 'Terminal', title: 'Live terminal', from: 'terminal', description: 'A screen as it changes. Give it onInput and it is a shell; try ls.', render: () => <Shell /> }),
  story({
    id: 'calendar',
    group: 'Calendar',
    title: 'Calendar',
    from: 'calendar',
    description: 'Day, week, month and agenda in any time zone. The views, the toolbar and the small month also work alone.',
    controls: { mode: variants(['week', 'day', 'month', 'agenda']), hour12: bool(), busy: bool() },
    render: ({ mode, ...o }) => <Planner key={mode} mode={mode as CalendarMode} {...o} />,
  }),
  story({ id: 'calendar-month', group: 'Calendar', title: 'Month', from: 'calendar', description: 'Six weeks. What does not fit is counted, and opens the day.', render: () => <Planner mode="month" hour12={false} busy={false} /> }),
  story({ id: 'calendar-agenda', group: 'Calendar', title: 'Agenda', from: 'calendar', description: 'Only the days with something on them.', render: () => <Planner mode="agenda" hour12={false} busy={false} /> }),
  story({ id: 'activity-feed', group: 'Technical', title: 'Activity feed', from: 'feed', description: 'What an agent, a job or a deployment did, as it happens.', controls: { live: bool(), empty: bool() }, render: ({ live, empty }) => <ActivityFeed entries={empty ? [] : feed} live={live} maxHeight="36rem" /> }),
  story({ id: 'board', group: 'Lists and boards', title: 'Board', from: 'board', description: 'Cards in columns. Drag them, or use the menu of a card.', controls: { readOnly: bool() }, render: ({ readOnly }) => <Fleet readOnly={readOnly} /> }),
  story({
    id: 'sortable-list',
    group: 'Lists and boards',
    title: 'Sortable list',
    from: 'board',
    description: 'For priorities. The handle also works with Space and the arrow keys.',
    render: () => (
      <Stack>
        <Order />
      </Stack>
    ),
  }),
]
