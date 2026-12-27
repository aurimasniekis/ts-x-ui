# Changelog

This project follows [Semantic Versioning](https://semver.org). While it is
below 1.0, a minor version can break things; such changes are marked.

## Unreleased

- Fixed: live updates stopped for good in other tabs when the session was
  renewed, for example by a password change. `RealtimeProvider` and
  `createWatch` now ask about the session again, after 1 s and 4 s more, before
  they stop. A `checkSession` of your own is called up to three times.
- Changed: when live updates stop because nobody is signed in any more, the
  "Your session has ended" dialog of `AuthProvider` now opens at once, also
  after a sign-out in another tab. The page and what was typed stay behind it.
  Signing in there, or in another tab and returning, goes on where you were.
- Fixed: when another user signed in, the other tabs kept showing the first
  user's name and data. They now take the new user over and drop that data.
- Fixed: after somebody else signed in through the dialog, parts of the page
  that did not render again kept the first user's data.

## Unreleased

- Fixed: on iOS, date and time fields of full width were wider than their
  container. Inputs of type `date`, `time`, `datetime-local`, `month` and
  `week` now have `appearance: none`, and their value starts at the left instead
  of the middle. The fields of `DateRangeInput` are at least 7.25rem wide.
- Fixed: on phones, long text without a break made cards and fields in a grid
  wider than the screen: in the detail and dashboard layouts, settings and form
  columns, radio and checkbox groups, and the account, Pulse, Terraform, tokens,
  users and webhooks pages. Such text in hints, errors, choices, labels of
  `KVList` and the shortcut list now breaks. A `RadioGroup` or `CheckboxGroup`
  beside other text in a narrow row can now break its words: give it a `min-w-*`
  class there.
- Table columns can start hidden (`hidden`) or only filter (`filterOnly`).
- Fixed: on phones `DataTable.Filter` wraps instead of squeezing every filter
  into one row. The Columns and Clear buttons, the columns menu and the search
  field's clear button are 44 px high for touch.
- Fixed: in a resizable table, a column that is switched on after a width was
  changed is no longer 0 px wide. It starts at 160 px, or its `minWidth` if that
  is larger.
- Fixed: the search field shows one button that clears it, not the browser's
  cross beside it.
- Fixed: with TanStack Router, a link with `exact` (and a navigation item that is
  exact) is no longer marked as active on the pages below its address.
- Fixed: a navigation item's `match`, the tab bar's "More" and links without a
  router find addresses with encoded characters, such as `caf%C3%A9`.
- One time zone for the times on a page: `TimeZoneProvider`, `useTimeFormat`,
  `useTimeZone` and, without React, `timeFormatIn(zone)`. `AuthProvider` takes the
  zone from the server (`timezone` of `GET /features`).
- `Timestamp` writes a date or time in that zone, with the exact time and the zone
  in a tooltip when it is not the browser's.
- These follow the zone: `RelativeTime`, the date columns of `cells`, the times
  in the account, users, tokens, credentials, webhooks and audit pages, the
  activity feed, `LogViewer`, `VersionBadge`, the next runs of `CronInput`, the
  calendar, `TimeChart`, and the dialog of `useConfirm`. **A server that
  already names a zone changes what these show.** Without a zone instants are
  written as before.
- `TimeChart` puts its ticks on the clocks and calendar of the zone, also over
  the changes of summer time, and takes a `timeZone` of its own.
  `formatTimeTick` takes the zone as an optional third argument.
- `TimeChart` over more than two days, with ticks less than a day apart, no
  longer repeats the date: its default labels show the date at the start of a
  day and the time elsewhere. **This also changes charts without a zone.**
  Their ticks are placed on the clocks of the browser's zone too, so on an axis
  with a change of the clocks some can sit elsewhere than before: for example at
  midnight, where one was at 01:00 or 23:00.
  `formatTimeTick` writes what it wrote before.
- Fixed: a long zone name wraps in a chart's tooltip and no longer pushes it off
  a narrow screen.
- **Breaking: `DateTimeInput` stores another instant for the same typed time**
  when a zone is set, by the server or by `TimeZoneProvider`, that is not the
  browser's. It shows, limits (`min`, `max`) and reads times in that zone, and
  names the zone below the field. Before, 09:30 typed in New York was 09:30 in New
  York; with `Europe/Vilnius` it is now 09:30 in Vilnius. The same goes for
  `DateTimeField` and `date-time` in `SchemaForm`. Values already stored are
  not changed, nor is one that is saved without an edit. Check stored times that
  were typed in a browser outside the zone of the page: they were read in the
  browser's zone and now show another clock time. Give the input `timeZone=""` to
  keep the browser's zone. Without a zone the same instants are stored as before.
- Fixed: a `DateTimeInput` that is disabled while it has the focus shows the
  stored time, not a typed one that summer time skips.
- `DateTimeInput` shows seconds, and fractions of them, when its `step` asks for
  them. Before, they stayed stored but disappeared from the field.
- Fixed: typing over a filled `DateTimeInput` on the day summer time starts could
  store a time hours off, such as 04:05 for `2045`. A time in the skipped hour now
  stays as it is typed, and the field shows the moved one when it is left or Enter
  is pressed. The moved time is reported at once, as before.
- `DateTimeInput` keeps the focus and what is half typed when the zone arrives
  late. A time already typed stays as it is, in the browser's zone, which is then
  named below. For this the input always has an element around it; without a zone
  to name it is `display: contents`. **This changes the layout where the input is
  placed directly in a parent that styles its children**, such as with
  `space-y-*` or `*:flex-1`: an element without a box takes no margin and does not
  grow, and a CSS selector for a direct child no longer finds the input. Put a
  `div` around it that takes the style.
- `toZoneInput` and `fromZoneInput` are the two directions for an input of your
  own. `toLocalInput` stays in the browser's zone.
- The presets of `DateRangeInput` take today from the zone; `range` of a preset
  gets its name. `DateRangeInput` has a `timeZone` for it.
- Fixed: `lastDays` counts days and not steps of 24 hours, which missed a day
  around midnight after a change of summer time.
- Fixed: `instantOf` of the calendar takes the first of two equal times also in
  zones east of UTC, as it always said, and not the second.
- Fixed: a click in the calendar on the hour that summer time skips gave a slot
  that ended before it started. A slot is now always `slotMinutes` long.
- `TimeZoneNote` says "Times in <zone>" as plain text when the zone of the page
  is not the browser's, for those who cannot open a tooltip. An application puts
  it on a page itself.
- Fixed: a day without a time (`2026-11-15`) stays that day, with and without a
  zone, and has no time of day. `formatDate`, `formatDateTime`, `formatExact`,
  `Timestamp` and the date columns of `cells` write the day alone; before, a
  browser west of UTC showed the day before, and date and time forms added an
  hour. This also reaches what writes with these: the expiry of tokens and
  credentials, audit details, `VersionBadge`, the lines of `LogViewer` and the
  tooltip of `RelativeTime`. `formatTime` and `Timestamp` with `format="time"`
  write a dash and no longer the hour of midnight UTC. Relative times still
  count from midnight UTC.
- Fixed: the long name of a row of a `Heatmap` wraps, in at most 40% of its
  width, instead of pushing the chart out of its container.
- Fixed: the lines copied from `LogViewer` name a zone that is not the
  browser's.
- Fixed: the function from `useConfirm` stays the same when the zone changes.
- Fixed: a calendar that was not moved shows the right day when the server's
  zone arrives after it, also near midnight. A day that was picked stays, also
  when it is the one already shown; "Today" follows the zone.
- Fixed: a `TimeChart` axis that starts at the first moment of a day whose
  midnight the clocks skip has a tick and the date there.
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
