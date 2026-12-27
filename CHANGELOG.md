# Changelog

This project follows [Semantic Versioning](https://semver.org). While it is
below 1.0, a minor version can break things; such changes are marked.

## Unreleased

### Breaking

- **The page now always has its scrollbar**, so centred content no longer moves
  sideways between short and long pages where scrollbars take room, also when a
  dialog, drawer or menu opens. Toasts stay in place too. The styles set
  `overflow-y: scroll` on `<body>`; an `overflow` of your own on `<body>` wins
  over it. **Do not set `overflow` on `<html>`**, not even
  `overflow-x: hidden` or `overflow-y: scroll`: `<body>` then scrolls by itself,
  what is sticky does not stay, there is a second scrollbar track and in
  Chromium the wheel no longer scrolls the page. Move such a line to `<body>`.
  `<html data-scrollbar="auto">` gives back a scrollbar that only long pages
  have. During development `ThemeProvider` warns in the console when `<html>`
  has such an `overflow`.
- **Date and time fields count `step` from `min`, else from zero**, no longer from
  the value they show, because their default value now stays empty. A value
  between two steps, such as 09:10 with `step={900}` or a day with `step={7}`
  that is no whole number of weeks after 1970-01-01, is now not valid: the browser
  does not send a plain `<form>` with it, and the arrow keys step to other times.
  Set `min` to count from a time or day of your own. A `ref` of yours that reads
  `defaultValue` gets an empty string.
- **`checkSession` is given an `AbortSignal`, and `start` of a `createWatch`
  takes options.** `() => Promise<boolean>` works as before. A `checkSession`
  with an optional parameter of its own no longer compiles: take the signal
  first. Where you call `checkSession` of the props or options yourself, pass a
  signal, such as `new AbortController().signal`. Where `watch.start` is an event
  handler, write `() => watch.start()`.

### Also

- Fixed: a request that was sent before the session was renewed, as by a new
  password, and refused after it brought up "Your session has ended" although the
  user was still signed in, also in other tabs. The client now asks who is signed
  in. For the same user, a read is sent once more, and so is a change with an
  `Idempotency-Key`; **any other change fails with the new `ApiError` code
  `session_renewed`**, because it may have been made. See
  [API client](docs/data.md#api-client). When a session ended, there is one more
  request to `/auth/me` before the dialog.
- Fixed: an answer of `/auth/me` from before a renewal could sign the user out in
  the page. It is now asked again.
- Fixed: an upload that was cancelled while it waited to be sent was sent.
- Added: `clearable` for `DateInput`, `TimeInput`, `DateTimeInput` and
  `DateRangeInput`, a button that empties the field. It is off by default.
- Fixed: the date and time fields could not be emptied by a picker whose "Reset"
  sets the field back to its default value, as the one of iOS does. That "Reset"
  now empties the field.
- Fixed: a page with a `SplitLayout`, `WorkspaceLayout` or `EditorLayout` directly
  in the shell scrolled by the space that `ShellMain` leaves below a page, on
  phones too. In a wrapper of your own they scroll as before. A full-height
  layout of your own gets the same with `data-fill`, and then has no empty
  scrollbar track beside it either.
- Fixed: live updates could reconnect without asking who is signed in, after a
  short time offline or when the question had failed. `RealtimeProvider` and
  `createWatch` now ask before every reconnect, and `RealtimeProvider` also
  when it starts again in a page that had a stream. **While `checkSession`
  throws, nothing reconnects**; it is asked again, more and more slowly. The
  first question now comes after the back-off wait of about a second, so the
  "Your session has ended" dialog opens that much later. A `checkSession` of
  your own is called for every reconnect. Without `AuthProvider`, only a 401
  from `/auth/me` or an answer that says nobody is signed in stops the stream,
  and an unreachable server, 429 and 5xx make it wait.
- Fixed: a session question that never got an answer stopped live updates for
  good. It is now given up after 15 s, and at once when the browser is back
  online. `checkSession` gets an `AbortSignal` for this, and
  `createWatch` has `start({ askFirst: true })`.
- Fixed: with `AuthProvider`, a change is made only for the user who asked for
  it. When another user is signed in by then, it fails with the `ApiError` code
  `user_changed` and `AuthProvider` starts afresh. This covers a change whose
  CSRF token was refused, one that waited while offline or for the password, a
  mutation that would be tried again and the files that wait in `useUploads` and
  `useFileUpload`. The
  [limits](docs/auth.md#a-change-and-who-asked-for-it) are in the docs.
  **An adapter of your own has to pass the user's ID:**
  `setCSRFToken(token, userId)`, with the ID that `csrfPath` answers as
  `user.id`. Without it a change with a refused token is repeated as before.
- Fixed: a test of a webhook whose delivery was still waiting was announced as
  failed. It now says "Not delivered yet. It will be tried again."
- Fixed: with `AuthProvider`, an answer of `adapter.me` that came after the
  question was given up could still be taken over.
- Fixed: a question of a `createWatch` that was given up left its timer running.
- Fixed: the development warning about an `overflow` on `<html>` came for a page
  that hides the overflow of `<body>` too, and for a lock of a moment.
- Fixed: `useUploads` and `useFileUpload` went on to send waiting files after
  their list had left the page.
- Fixed: a question of `useConfirm` stayed over the sign-in page after "Sign
  out instead". It is now answered with no.
- Fixed: `expiredDialog={false}` held the page without any dialog. It now
  counts as `null`.
- Fixed: with `expiredDialog={null}`, when asking who is signed in failed after
  a refused request, later refused requests did not ask again.
- Fixed: a page that the browser brings back from its back/forward cache now
  asks who is signed in.
- Fixed: when another user was signed in after a refetch of the session, parts
  of what the first user had loaded could stay. `AuthProvider` now drops it
  however the new user is found out.
- Fixed: an open dialog or a half-filled form of the first user could stay under
  the second. **`AuthGuard` now builds its page anew for another user.**
- Fixed: a password question that was still open when another user signed in
  is now cancelled, and its change is not repeated. `Reauth` has a `cancel()`
  for this.
- Fixed: a question of `useConfirm` and toasts stayed for the next user. The
  question is now answered with no and the toasts are taken away.
- Fixed: a refetch of the session that found nobody, for example after going
  offline and online, led to the sign-in page and lost what was typed. The page
  of an `AuthGuard` now stays behind "Your session has ended". **A session
  that an application ends itself, not through `useAuth().signOut()`, now
  opens that dialog too.** To keep going to the sign-in page, set
  `expiredDialog={null}`: an ended session then leads there, also after a
  refused request.
- **The "session has ended" dialog is now shown only over a page of
  `AuthGuard`.** Elsewhere, as on a public page, the user becomes signed out.
  An application with a guard of its own no longer gets the dialog. With a
  guard of your own, put `AuthGuard` inside it to keep the dialog.
- Fixed: the breadcrumbs of a page and the back link of `Page.Header` no
  longer mark the parent page as the current page. Only the crumb of the page
  itself has `aria-current`.
- Fixed: an encoded slash (`%2F`) in an address is no longer taken for an
  encoded percent sign (`%252F`) when links are marked, with TanStack Router
  and without a router.
- Fixed: live updates stopped for good in other tabs when the session was
  renewed, for example by a password change. `RealtimeProvider` and
  `createWatch` now ask about the session again, after 1 s and 4 s more, before
  they stop. A `checkSession` of your own is called up to three times.
- Changed: when live updates stop because nobody is signed in any more, the
  "Your session has ended" dialog of `AuthProvider` now opens at once, also
  after a sign-out in another tab. The page and what was typed stay behind it.
  Signing in there, or in another tab and returning, goes on where you were. With two-factor sign-in a half-filled
  form is still lost: after the password the code is asked on the sign-in page.
- Fixed: when another user signed in, the other tabs kept showing the first
  user's name and data. They now take the new user over and drop that data.
- Fixed: after somebody else signed in through the dialog, parts of the page
  that did not render again kept the first user's data.
- `DashboardLayout` has a `toolbar` slot, between the header and the metrics. A
  toolbar placed after `Page.Header` in `header` touched the metrics; move it to
  the slot.
- `DetailLayout` spaces its sections: the main column has the form gap, as its
  aside has. A page that wrapped its sections in one element for that gap can
  drop the wrapper. A child's own bottom margin replaces that gap, larger or
  smaller, so `Page.Section` keeps its own margin.
- Fixed: in a resizable table that just fills its area, making a column narrower
  had little effect, because the browser spread the freed room over the columns
  again. Every step of a key or a drag now changes the column by exactly that
  step. **The room the columns no longer fill stays empty after the last one**;
  on a wider screen the columns and that room grow together. `ColumnLayout`
  has a new optional `gap` (px) for this, and `layout.resize` takes it as an
  optional second argument. A server or a schema that refuses unknown fields
  has to accept `gap`, or it refuses the layout once a column was narrowed.
- Fixed: pinned cells of a selected table row did not have the selected
  colour.

## 0.2.0 (2026-12-27)

### Breaking

- **`DateTimeInput` stores another instant for the same typed time** when a zone
  is set, by the server or by `TimeZoneProvider`, that is not the browser's. It
  shows, limits (`min`, `max`) and reads times in that zone, and names the zone
  below the field. Before, 09:30 typed in New York was 09:30 in New York; with
  `Europe/Vilnius` it is now 09:30 in Vilnius. The same goes for
  `DateTimeField` and `date-time` in `SchemaForm`. Values already stored are not
  changed, nor is one that is saved without an edit. Check stored times that were
  typed in a browser outside the zone of the page: they were read in the
  browser's zone and now show another clock time. Give the input `timeZone=""` to
  keep the browser's zone. Without a zone the same instants are stored as before.

### What you notice when you update

- **A server that already names a zone changes what times show.** `AuthProvider`
  takes the zone from it (`timezone` of `GET /features`). These follow the zone:
  `RelativeTime`, the date columns of `cells`, the times in the account, users,
  tokens, credentials, webhooks and audit pages, the activity feed, `LogViewer`,
  `VersionBadge`, the next runs of `CronInput`, the calendar, `TimeChart`, the
  presets of `DateRangeInput`, and the dialog of `useConfirm`. Without a zone
  instants are written as before.
- A day without a time (`2026-11-15`) stays that day, with and without a zone,
  and has no time of day. `formatDate`, `formatDateTime`, `Timestamp` and the
  date columns of `cells` write the day alone; before, a browser west of UTC
  showed the day before, and date and time forms added an hour. This also reaches
  what writes with these: the expiry of tokens and credentials, audit details,
  `VersionBadge`, the lines of `LogViewer` and the tooltip of `RelativeTime`.
  `formatTime` writes a dash and no longer the hour of midnight UTC. Relative
  times still count from midnight UTC.
- `TimeChart` over more than two days, with ticks less than a day apart, no
  longer repeats the date: its default labels show the date at the start of a
  day and the time elsewhere. **This also changes charts without a zone.** Their
  ticks are placed on the clocks of the browser's zone too, so on an axis with a
  change of the clocks some can sit elsewhere than before: for example at
  midnight, where one was at 01:00 or 23:00. `formatTimeTick` writes what it
  wrote before.
- **`DateTimeInput` now always has an element around it**, so that it keeps the
  focus and what is half typed when the zone arrives late. Without a zone to name
  the element is `display: contents`. This changes the layout where the input is
  placed directly in a parent that styles its children, such as with `space-y-*`
  or `*:flex-1`: an element without a box takes no margin and does not grow, and
  a CSS selector for a direct child no longer finds the input. Put a `div` around
  it that takes the style.
- In the account, tokens and credentials pages a date is now a `<time>` element
  of its own inside its line ("signed in …", "linked …", "expires …",
  "until …"). A test that looks for the whole line as the text of one element,
  as `getByText` of Testing Library does, no longer finds it. `cells.date` and
  `cells.dateTime` write a `<time>` where they wrote a `<span>`.
- `DateTimeInput` shows seconds, and fractions of them, when its `step` asks for
  them. Before, they stayed stored but disappeared from the field.
- On iOS, inputs of type `date`, `time`, `datetime-local`, `month` and `week`
  now have `appearance: none`, and their value starts at the left instead of the
  middle. Fields of full width are no longer wider than their container. The
  fields of `DateRangeInput` are at least 7.25rem wide.
- On phones, long text without a break no longer makes cards and fields in a grid
  wider than the screen: in the detail and dashboard layouts, settings and form
  columns, radio and checkbox groups, and the account, Pulse, Terraform, tokens,
  users and webhooks pages. Such text in hints, errors, choices, labels of
  `KVList` and the shortcut list now breaks. A `RadioGroup` or `CheckboxGroup`
  beside other text in a narrow row can now break its words: give it a `min-w-*`
  class there.
- On phones `DataTable.Filter` wraps instead of squeezing every filter into one
  row. The Columns and Clear buttons, the columns menu and the search field's
  clear button are 44 px high for touch.
- With TanStack Router, a link with `exact` (and a navigation item that is
  exact) is no longer marked as active on the pages below its address.

### New

- One time zone for the times on a page: `TimeZoneProvider`, `useTimeFormat`,
  `useTimeZone` and, without React, `timeFormatIn(zone)`, which also has
  `formatExact`.
- `Timestamp` writes a date or time in that zone, with the exact time and the zone
  in a tooltip when it is not the browser's.
- `TimeZoneNote` says `Times in <zone>` as plain text when the zone of the page
  is not the browser's, for those who cannot open a tooltip. An application puts
  it on a page itself.
- `TimeChart` puts its ticks on the clocks and calendar of the zone, also over
  the changes of summer time, and takes a `timeZone` of its own.
  `formatTimeTick` takes the zone as an optional third argument.
- `toZoneInput` and `fromZoneInput` are the two directions for an input of your
  own. `toLocalInput` stays in the browser's zone.
- `DateRangeInput` takes a `timeZone`, and `range` of a preset gets the zone's
  name.
- Table columns can start hidden (`defaultHidden`) or only filter
  (`filterOnly`).

### Fixed

- A day that does not exist, such as `2026-02-31`, is a dash in every format and
  every browser. Chromium and Firefox wrote it as 3 March.
- Typing over a filled `DateTimeInput` on the day summer time starts could store
  a time hours off, such as 04:05 for `2045`. A time in the skipped hour now
  stays as it is typed, and the field shows the moved one when it is left or
  Enter is pressed. The moved time is reported at once, as before.
- In a resizable table, a column that is switched on after a width was changed is
  no longer 0 px wide. It starts at 160 px, or its `minWidth` if that is larger.
- The search field shows one button that clears it, not the browser's cross
  beside it.
- A navigation item's `match`, the tab bar's "More" and links without a router
  find addresses with encoded characters, such as `caf%C3%A9`.
- A calendar that was not moved shows the right day when its time zone arrives
  after it, also near midnight.
- A click in the calendar on the hour that summer time skips gave a slot that
  ended before it started. A slot is now always `slotMinutes` long.
- `instantOf` of the calendar takes the first of two equal times also in zones
  east of UTC, as it always said, and not the second.
- `lastDays` counts days and not steps of 24 hours, which missed a day around
  midnight after a change of summer time.
- The long name of a row of a `Heatmap` wraps, in at most 40% of its width,
  instead of pushing the chart out of its container.
- `CronInput` with an unknown `timeZone` uses the browser's zone instead of
  failing.

## 0.1.0 (2026-12-26)

First version: theme engine with presets, components, inputs, forms, tables, charts,
technical viewers, application shell and layouts, authentication, settings and
administration pages, integrations, API client, realtime, and Vite, ESLint and
TypeScript configuration.

Also: terminals (live and recorded), a calendar, an activity feed, a board and a
sortable list, an expression editor, and completion and more languages in the
code editor.

The playground shows the code of every example, and is published at
<https://aurimasniekis.github.io/ts-x-ui/>.
