# Changelog

This project follows [Semantic Versioning](https://semver.org). While it is
below 1.0, a minor version can break things; such changes are marked.

## Unreleased

- Table columns can start hidden (`hidden`) or only filter (`filterOnly`).
- Fixed: on phones `DataTable.Filter` wraps instead of squeezing every filter
  into one row. The Columns and Clear buttons, the columns menu and the search
  field's clear button are 44 px high for touch.
- Fixed: in a resizable table, a column that is switched on after a width was
  changed is no longer 0 px wide.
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
  calendar, and the dialog of `useConfirm`. Charts and the inputs for dates and
  times do not yet. **A server that already names a zone changes what these
  show.** Without a zone the times are written as before.
- A day without a time (`2026-11-15`) stays that day in a zone.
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
