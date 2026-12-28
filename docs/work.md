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

### Timeline

```tsx
<TimelineView label="Rooms" rows={rooms} events={bookings} range={calendar.range} hourWidth={120} />
```

`TimelineView` has a row for anything and time from left to right. An event
names its `row`; with `to` it is a link. A row with `empty` says that while it
has no events in the range.

Made in the browser, the view measures itself before it draws its rows, so they
are drawn once. An effect of yours that runs as it mounts may not find them yet.

A complete example, the "Timeline of a week" of the playground:

```tsx
import { CalendarToolbar, type TimelineEvent, type TimelineRow, TimelineView, useCalendar } from '@aurimasniekis/ts-x-ui/calendar'

export function Shifts() {
  const calendar = useCalendar({ timeZone: 'Europe/Vilnius', weekStart: 'sunday', defaultMode: 'week', defaultDate: '2026-10-25' })
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <CalendarToolbar calendar={calendar} modes={['day', 'week']} />
      <TimelineView label="Shifts" timeZone="Europe/Vilnius" rows={crews} events={shifts} range={calendar.range} hourWidth={96} />
    </div>
  )
}

const crews: TimelineRow[] = [
  { id: 'ferry', title: 'Night ferry', subtitle: 'Crew of 6' },
  { id: 'lock', title: 'Lock keepers', subtitle: '2 posts' },
  { id: 'tug', title: 'Tug', empty: 'Laid up for the winter' },
]

/** `to` is an address of your application. It makes the event a link. */
const shift = (row: string, id: string, title: string, start: string, end: string): TimelineEvent => ({ id, row, title, start, end, to: `/components/timeline-week?shift=${id}` })

/** Summer time ends on 25 October 2026 at 04:00, so the hour from 03:00 comes twice. */
const shifts = [
  shift('ferry', 'out', 'Crossing', '2026-10-25T01:00+03:00', '2026-10-25T03:30+03:00'),
  shift('ferry', 'back', 'Return', '2026-10-25T03:30+02:00', '2026-10-25T05:30+02:00'),
  shift('lock', 'night', 'Night watch', '2026-10-25T00:00+03:00', '2026-10-25T06:00+02:00'),
  shift('ferry', 'monday', 'Crossing', '2026-10-26T07:00+02:00', '2026-10-26T10:00+02:00'),
  shift('lock', 'tuesday', 'Gate service', '2026-10-27T09:00+02:00', '2026-10-27T12:00+02:00'),
]
```

The axis is elapsed time: a day on which the clocks change is an hour shorter or
longer in most zones. A repeated hour takes its room twice, and from `hourWidth`
64 it has two labels, each with the name of its offset.

The view is at most `maxHeight` high (44rem by default) and scrolls inside. Only
the rows, hours and events in it, and a little around them, are in the page;
Keep `rows` and `events` stable between renders. When `range` changes, the time
at the left edge stays there if the new range has it. `showTime` scrolls to a
time. When `hourWidth` or the width of the view changes, the time an eighth from
the left stays there, where the view opens. So now stays in view when a panel
opens beside it, and turning a phone and back ends where it began, also when
`range` changes together with the width. A view at the start of its range stays
there when only its width changes. A scroll that is going on while the width
changes, and a position set together with it, are left as they are. A smooth `scrollTo` that starts while the width is
changing, for example while a panel slides open, can be ended by it. Start it
when the width has settled, or set the position without `smooth`.

**Following the clock.** With `follow` the view keeps `showTime`, or now without
it, an eighth from the left: as the clock goes on, and when the range changes to
one that has it. It stops when the reader moves the view sideways, by wheel,
touch, scrollbar, keys or a focus that scrolls, and calls `onFollowChange(false)`.
Up and down does not count, nor does anything the view does itself: a zoom, a
resize. A trackpad or a finger is seldom quite straight, so a scroll of theirs
that also goes up or down counts as sideways only from 8 px, and from a quarter
of the way up or down. Code of yours that sets `scrollLeft` to another place, as a router that
restores a position can, counts as the reader.

With `follow` or `defaultFollow` given, a view that does not follow stays where
the reader left it: another `showTime` does not move it, and another `range` keeps
the time at the left edge, or the nearest one it has. `follow` set to true goes back. Give it together with the
new `range` and `showTime` to open another day in the same view:

```tsx
const [view, setView] = React.useState<{ showTime?: Date; follow: boolean }>({ follow: true })
const open = (day: DateKey) => {
  calendar.setDate(day)
  // Eight in the morning of that day. A fixed time is kept until the reader moves.
  setView({ follow: true, showTime: new Date(instantOf(day, 8 * 60, timeZone)) })
}
const now = () => {
  calendar.today()
  setView({ follow: true })
}

return (
  <TimelineView
    label="Rooms"
    rows={rooms}
    events={bookings}
    range={calendar.range}
    showTime={view.showTime}
    follow={view.follow}
    onFollowChange={(follow) => setView((v) => ({ ...v, follow }))}
  />
)
```

To keep `follow` false, give the view `key={day}` instead: each day then mounts a
view of its own, which opens at its `showTime`. That draws everything again, which
takes longer on a phone. `defaultFollow` is for a view that needs no "Now" button
and no state of yours.

It was checked with automated tools and by keyboard in Chromium, Firefox and
WebKit, not yet with a real screen reader; reports are welcome.

Events share a lane when one ends no later than the next starts; only those that
overlap, or start together, get lanes of their own. A row grows by its lanes, or
with `rowHeight` they share it: the rest is counted as "+2" in the head, and
those on now are shown first. A row also opens when a refetch or the time
hides the event with the focus, and stays open until "Less".

**Small overlaps.** Times from real systems often overlap by a minute. With
`tolerance={1}` an overlap of up to a minute takes no lane of its own: the earlier
event is drawn shorter, up to where the later one begins. Its name, text and
times stay the true ones. It is off by default. Keep it well below the shortest
events, since what is left of them can be as narrow as 3 px.

**Short events.** An event is as wide as its time, and at least 24 px (44 px on a
touch screen) where the next one of its lane leaves the room. Else it ends where
that one begins, down to a 3 px edge, which pushes the start of what follows by
3 px at most. At the end of the range an event moves left for its width, into
free room only; several in the last few pixels are 1 px each. So thin an event
cannot all be told apart, but every one is still reached by keyboard. Its text is
in a tooltip: under the pointer, and on an event that the keyboard brings the
focus to, until Escape (in a `Dialog` that Escape also closes the dialog).

Watch your scale. [WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
asks for pointer targets of 24 × 24 px. Events that touch do not meet its
exception for spaced targets, and do not count on the one for an essential
presentation. Choose `hourWidth` so that your usual short event is wide enough:
`24 * 60 / minutes`, so 96 for a quarter of an hour (176 for 44 px on touch).
Where shorter ones matter, offer the same on that page another way, such as a
control that zooms, or a list such as `AgendaView` that opens the same event.

**Name and class.** The name and tooltip of an event are made of its title, times,
location, calendar and status, as "Run, 09:00 – 10:30, Hall, Work, cancelled".
`eventLabel` changes them. Its `own` is that text: keep it whole and add to it,
so that people who speak to their device can still say what they see, and none
loses the status.

```tsx
<TimelineView
  label="Rooms"
  rows={rooms}
  events={bookings}
  range={calendar.range}
  eventLabel={(event, own) => (event.free ? `${own}, time not taken` : own)}
/>
```

`className` styles the box of one event; `classNames.event` styles every one, and
wins.

**What is inside.** `renderEvent(event, own, box)` replaces it. `box` is the
`{ width, height }` of the event as drawn, in pixels, so that a narrow one can
show less.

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
