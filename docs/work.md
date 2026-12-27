# Editors, terminals, calendars, feeds and boards

Larger parts for pages where people work. Each has its own entry, so an
application without them does not load them. All follow the
[customization contract](customization.md), except the editors, which take a
`className`. The playground shows each one: `pnpm dev`.

## Editors

```tsx
import { CodeEditor, ExpressionEditor, JSONEditor, MarkdownEditor } from '@aurimasniekis/ts-x-ui/editor'
```

- `CodeEditor` edits `json` (checked while typing), `markdown`, `yaml`, `hcl`,
  `shell`, `ts`, `css`, `http` and `text`. For another language pass its
  CodeMirror package as `extensions`.
- `JSONEditor` gives the parsed value, and keeps the last valid one while the
  text is broken. `MarkdownEditor` has a preview.
- `ExpressionEditor` is one line that looks like an `Input`. `errorAt` underlines
  the word at an offset; put the message into the `Field` around it.

`completions` is a list, or a function for names that depend on what is typed.
Keep it stable between renders.

```tsx
const names = [{ label: 'event.type', detail: 'string', info: 'Such as run.finished.' }]
<ExpressionEditor label="Condition" value={value} onChange={setValue} completions={names} />
```

CodeMirror is large. Load a page that does not always show an editor lazily.

## Terminals

They draw with [ghostty-web](https://github.com/coder/ghostty-web), the terminal
Ghostty as WebAssembly:

```sh
pnpm add ghostty-web
```

Two things are needed once. Tell where the WebAssembly is served, before the
first terminal is shown:

```ts
import wasm from 'ghostty-web/ghostty-vt.wasm?url'
import { setTerminalWasm } from '@aurimasniekis/ts-x-ui/terminal'

setTerminalWasm(wasm)
```

And allow WebAssembly in the content security policy: `script-src 'self'
'wasm-unsafe-eval'`. It does not allow `eval` of JavaScript. The server has to
send `.wasm` as `application/wasm`.

### Recorded

```tsx
const events = parseCast(text) // an asciinema recording, version 2 or 3
<TerminalPlayer label="Build 12" events={events} actions={<a href={url} download>.cast</a>} />
```

It shows the end first, because how it ended is what people look for;
`startAt="start"` and `autoPlay` change that. Pauses longer than `maxIdle` are
cut short. Markers in a recording become chapters. `fromRecords` reads the
records of a server instead: `{ seq, t, k, d, cols, rows, exit_code, reason }`
with `t` in Unix microseconds, `d` in base64, and `k` one of `open`, `size`, `o`,
`gap`, `trunc` and `close`. Keep the array of events stable between renders.

`useTerminalPlayer` is the same without its look.

### Live

```tsx
const source = useMemo(() => terminalStream(`/api/runs/${id}/terminal`), [id])
<LiveTerminal label="Screen" source={source} />
```

`terminalStream` reads server-sent events: `start` with the size, `records` with
lists of the records above, and `end`. Any other transport is a function that
gets a sink and returns how to disconnect:

```ts
const source: TerminalSource = (sink) => {
  const ws = new WebSocket(url)
  ws.binaryType = 'arraybuffer'
  ws.onopen = () => (sink.start({ cols: 120, rows: 40 }), sink.status('live'))
  ws.onmessage = (m) => sink.push([{ at: 0, type: 'output', data: new Uint8Array(m.data) }])
  ws.onclose = () => sink.status('ended')
  return () => ws.close()
}
```

A terminal is watch-only until it gets `onInput`. Then it is a shell, and
Shift+Escape gives the keyboard back to the page. Whoever may type there can do
what the program behind it can: check that on the server.

A terminal is a picture for assistive technology. Where the output matters, also
offer it as text, such as in a `LogViewer`.

## Calendar

```tsx
const options = { timeZone: 'Europe/Vilnius', weekStart: 'monday' } as const
const calendar = useCalendar(options)
const events = useQuery(eventsBetween(calendar.range))
<Calendar {...options} calendar={calendar} events={events.data ?? none} onSelectEvent={open} onSelectSlot={create} />
```

The calendar is in its `timeZone`, else in the
[zone of the page](application.md#time-zone), else in the browser's.

`useCalendar` holds the view and the date; both can be controlled, to keep them
in the address. Without a date it shows today. When the server's zone arrives
later, today is taken again in that zone, unless the calendar has been moved or
a day picked, also the one that is shown. "Today" is not a pick and follows the
zone. `Calendar` is a toolbar with one of the views. For another
arrangement use `CalendarToolbar`, `WeekView` (also for one day), `MonthView`,
`AgendaView` and `MiniMonth` yourself.

An event has a `title`, `start` and `end`; for whole days these are dates, and
the end is the day after the last. `status` is `tentative`, `proposed` or
`cancelled`, `free` draws it weaker, `color` tints it, `marks` adds small icons,
and `renderEvent` replaces its content. Days are strings such as `2026-01-31`, so
that no time zone moves them.

Clicking on free time works only with a mouse: also offer a button. A slot is
`slotMinutes` long, also where the clock changes. To edit it in a `DateTimeInput`,
give both the same `timeZone`, or neither. Moving events
by dragging is not included.

## Activity feed

```tsx
<ActivityFeed live={run.active} entries={entries} />
```

An entry is a `message` (Markdown), a `detail` behind its title, an `action` with
a status and sections for its input, output or diff, a `line`, a `notice`, or
`custom`. Translate the events of your server into entries, and keep entries that
did not change the same objects. While `live`, the end stays in view until the
reader scrolls away.

## Board and sortable list

```sh
pnpm add @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities
```

`Board` shows cards in columns. It moves a card at once and calls `onMove`; when
the promise that returns fails, the card goes back. Cards move by mouse, by a
long press, with the keyboard, and from a menu that needs no dragging.
`SortableList` is one list in an order that people choose.
