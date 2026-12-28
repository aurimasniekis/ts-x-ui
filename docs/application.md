# Application, shell and layouts

## createApplication

```tsx
import { createClient, createQueryClient } from '@aurimasniekis/ts-x-ui/api'
import { createApplication } from '@aurimasniekis/ts-x-ui/application'
import { routerDefaults } from '@aurimasniekis/ts-x-ui/router'

const queryClient = createQueryClient()
const router = createRouter({ ...routerDefaults, routeTree, context: { queryClient } })

createApplication({
  app: { name: 'Harbour', logo: <Logo /> },
  client: createClient<paths>({ appName: 'Harbour' }),
  queryClient,
  theme: { theme, defaultMode: 'system' },
  render: () => <RouterProvider router={router} />,
}).mount()
```

It joins providers and nothing else: Query, API client, application name,
preferences, theme, tooltips, confirmations and toasts. `providers` adds yours
inside. To render yourself, use `ApplicationProviders`, or the single providers
in the order of `src/application/index.tsx`.

`app.name` is used in the document's title, messages and storage keys, so it is
written once.

`routerDefaults` restore scroll positions, also of boxes within a page. One whose
content changes with the address, such as a timeline that shows the day of the
address, gets the old position back after a change. Give it an id per content:

```tsx
<TimelineView
  slotProps={{ root: { 'data-scroll-restoration-id': `rooms-${day}` } }}
  …
/>
```

## Time zone

Times are shown in the zone of the browser. An installation for one place wants
the zone of that place, also for somebody who reads from another country.

**From the server.** `AuthProvider` takes `timezone` from `GET /features`, an IANA
name such as `Europe/Vilnius`. There is nothing else to do. The answer comes
after the sign-in; `AuthGuard` waits for it, so pages inside do not show another
zone first.

**By hand.** `TimeZoneProvider` works without a session, and wins over the
server, outside and inside `AuthProvider`:

```tsx
createApplication({
  …
  providers: (children) => <TimeZoneProvider timeZone="Europe/Vilnius">{children}</TimeZoneProvider>,
})
```

Providers nest: put one around the part of a page that shows another place.

| `timeZone` | Shows |
| ---------- | ----- |
| A name | That zone |
| `undefined` | The zone around it, such as the server's |
| `''` or an unknown name | The zone of the browser |

**A time on the page** is a `Timestamp`. It writes the value in the zone around
it, and when that is not the browser's, a tooltip has the exact time and the
zone:

```tsx
<Timestamp value={order.created_at} />                 // 15 Nov 2026, 09:30:05
<Timestamp value={order.due_at} format="date" />       // 15 Nov 2026
<Timestamp value={order.sent_at} format="time" />      // 09:30:05
```

The tooltip needs a mouse. So put a `TimeZoneNote` once on a page that shows
times. It writes "Times in Europe/Vilnius" as plain text when the zone around it
is not the browser's, and nothing otherwise. The library puts it nowhere by
itself; it names one zone, so keep it outside of a provider for another place.

```tsx
<TimeZoneNote />
```

In a detail view `formatExact` writes the zone with one time.

Some zones have been renamed, such as `Asia/Calcutta` to `Asia/Kolkata`. Both
names are one zone: a browser in it gets no note for either, and the current name
is what people see. See [time zone names](forms.md#time-zone-names) for the
field that picks one.

A day without a time, written `2026-11-15`, is not an instant: with and without a
zone it stays that day, and it has no time of day. `formatDate`, `formatDateTime`
and `formatExact` write the day alone, and `format="time"` writes a dash. Only
relative times ("3 h ago") count from midnight UTC, so give them instants.

A date and time written without `Z` or an offset, such as
`2026-11-15T09:30:00`, is read in the zone of the browser, not in the zone of
the page. Send instants with one.

**Your own text** takes the formats from the hook:

```tsx
import { useTimeFormat } from '@aurimasniekis/ts-x-ui'

function Departure({ at }: { at: string }) {
  const { formatTime, formatExact } = useTimeFormat()
  return <time dateTime={at} title={formatExact(at)}>{formatTime(at)}</time>
}
```

`formatExact` adds the zone when it is not the browser's:
`29 Mar 2026, 04:30:00 EEST (Europe/Vilnius)`. Use it once for each time that
people act on, in a tooltip or a detail view. A component with a `timeZone` prop
passes it on, `useTimeFormat(timeZone)`. `useTimeZone()` is only the name;
`undefined` is the browser's zone.

Outside React use `timeFormatIn('Europe/Vilnius')`. The plain `formatDate`,
`formatDateTime` and `formatTime` know nothing of a provider and stay in the
browser's zone.

**What follows the zone:** `Timestamp`, `RelativeTime`, the date columns of
`cells`, the times in the account, users, tokens, credentials, webhooks and audit
pages, the activity feed, `LogViewer` (unless it has a `formatTime`),
`VersionBadge`, the next runs of `CronInput`, the calendar, `TimeChart` (ticks,
tooltip and table), `DateTimeInput` (also
as `DateTimeField` and in `SchemaForm`) and the presets of `DateRangeInput`. A
`timeZone` prop of a component wins.

**What people type.** `DateTimeInput` reads and writes in the zone, so the zone
decides which instant is stored for a typed time. See
[Dates and times](forms.md#dates-and-times).

`DateInput` and `TimeInput` are a day and a time of day, not an instant, and have
no zone.

**Dialogs and toasts.** `createApplication` draws the dialog of `useConfirm` and
the toasts outside your providers. The dialog shows the zone of the component
that asked. A toast does not: give it text that `useTimeFormat()` has written. To
show components with times in toasts, leave the toaster out with `toaster={null}`
and put `<Toaster />` inside `AuthProvider` or `TimeZoneProvider`.

A toast is above an open dialog, drawer, popover and the command palette.
While a dialog or drawer is open, toasts are at the top centre, so that they
cover none of its buttons at the bottom, and a swipe up takes one away. The
place changes only when no toast is shown: one that is already at the bottom
when a dialog opens stays there, and so do those that join it, until all have
gone. Popovers, menus and the command palette move nothing. An overlay of your
own that uses `useOverlayEscape` moves them too; pass `false` as its third
argument if its controls are at the top of the screen.
Wherever you put `<Toaster />`, it draws into the body, or into the portal
element of a nested theme. Using a toast closes nothing. `Alt`+`T`
(`Option`+`T` on a Mac) takes the keyboard to the toasts, `Tab` goes on to their
buttons, and the focus returns when you leave them or the toast goes. Focus that
a button of a toast moves, such as into a dialog it opens, stays there; that
dialog gives it back to where it was before the toast. `Escape` still closes what
is open. An `onFocus` of your own inside a toast is not called. A toaster of your
own, such as Sonner's, does none of this.

In tests, wrap the component in `<TimeZoneProvider timeZone="UTC">` and its
times do not depend on the computer.

## AppShell

Give it the navigation:

```tsx
const navigation: Navigation = [
  { id: 'home', label: 'Home', to: '/', icon: House, shortcut: 'g h' },
  { id: 'ships', label: 'Ships', to: '/ships', icon: Ship, permission: 'ships:read', badge: 3 },
  {
    id: 'manage',
    label: 'Manage',
    items: [{ id: 'hooks', label: 'Webhooks', to: '/webhooks', icon: Webhook, feature: 'webhooks', secondary: true }],
  },
]

<AppShell navigation={navigation} sidebarFooter={<UserMenu />}>
  <Outlet />
</AppShell>
```

From this list come the sidebar (from 1024 px), an icon rail (from 768 px), a
tab bar with "More" on phones, the entries of the command palette (⌘K) and the
shortcuts. Entries with a `permission`, `anyPermission` or `feature` that the
user does not have are left out. That hides links; the server must still check.

Props cover the usual places: `header`, `sidebarHeader`, `sidebarAction` (null
removes the search), `sidebarFooter`, `secondarySidebar`, `aside`, `footer`,
`aboveTabBar`, `mobileNavigation="tabs" | "drawer" | "none"`.

For another frame, use the parts. What you leave out takes no room:

```tsx
<AppShell.Root sidebar="rail">
  <AppShell.Sidebar header={<AppShell.Brand />} action={null} navigation={navigation} />
  <AppShell.Header>…</AppShell.Header>
  <AppShell.SecondarySidebar label="Calendars">…</AppShell.SecondarySidebar>
  <AppShell.Main><Outlet /></AppShell.Main>
  <AppShell.TabBar navigation={navigation} />
  <AppShell.Drawer navigation={navigation} />
  <AppShell.Commands navigation={navigation} />
</AppShell.Root>
```

`useSidebar()` reads and changes its state.

## Which link is marked

A link of the library (`NavLink`, the sidebar, the tab bar) has
`data-status="active"` and `aria-current="page"` on its address and on the pages
below it. With `exact` it has them on the address alone; `/` is always exact.
Search parameters and the hash do not count. A navigation item with `match` is
marked on those addresses too. An address may be written encoded
(`/guide/caf%C3%A9`) or not.

`tabListClass` and `tabClass` give a row of links the look of tabs:

```tsx
<nav aria-label="Guide" className={tabListClass}>
  <NavLink to="/guide" exact className={tabClass}>Overview</NavLink>
  <NavLink to="/guide/timeline" className={tabClass}>Timeline</NavLink>
</nav>
```

## Pages

| Layout | For |
| ------ | --- |
| `Page`, `Page.Header`, `Page.Section` | Anything; `wide` for tables and editors |
| `ListLayout` | One table or list with a toolbar and filters |
| `DetailLayout` | One thing, with facts beside it |
| `DashboardLayout` | Metrics and cards |
| `SplitLayout` | List and detail; phones show one of them |
| `WorkspaceLayout` | Explorer, work area and inspector, resizable |
| `EditorLayout` | A document that fills the screen |
| `SettingsLayout` (`/settings`) | Sections with their own navigation |
| `AuthScreen` (`/auth`) | Sign-in and similar |

`DashboardLayout` takes a `toolbar` for buttons and filters, between the header and the metrics. Put it there and not beside `Page.Header` in `header`: the space under a header is inside it, so a toolbar placed after it touches the metrics.

`DetailLayout` spaces its sections itself, so they need no wrapper. A child's own bottom margin replaces that gap, larger or smaller, so `Page.Section` keeps its own margin. Its aside has the same gap.

`SplitLayout`, `WorkspaceLayout` and `EditorLayout` fill the screen. Put one
directly in `AppShell` (or `main`), without a wrapper: then the page does not
scroll and has no empty track beside it. In a wrapper it scrolls by the space
below a page. A full-height layout of your own gets the same with `data-fill`.

`ResizablePanel` keeps its width under `saveAs` and is operated with the pointer
or the arrow keys.

`NotFoundPage`, `ForbiddenPage`, `MaintenancePage`, `ServerErrorPage` and
`ErrorBoundary` cover the rest.

## Scrollbars

Where scrollbars take room, a centred page would move sideways between a short
and a long page. So the styles give the page its scrollbar always
(`overflow-y: scroll` on `<body>`), also on sign-in and other pages without the
shell. While a dialog, drawer or menu locks scrolling, a margin takes the place
of the scrollbar. Scrollbars that float over the page, as on phones, take no
room, so nothing looks different there.

- Set `overflow` for the page on `<body>`, not on `<html>`. With any `overflow`
  on `<html>`, as in `html { overflow-x: hidden }`, `<body>` scrolls by itself:
  what is sticky does not stay, there is a second scrollbar track and in
  Chromium the wheel no longer scrolls the page. If it has to stay on `<html>`,
  use `data-scrollbar="auto"`. During development `ThemeProvider` warns about
  this once in the console. It looks only at the start, shortly after the page
  has loaded.
- Another library that locks scrolling with `overflow: hidden` on `<html>` makes
  the sidebar and header of the shell jump while its overlay is open.
- An `overflow` of your own on `<body>` wins. An application that scrolls inside
  its own boxes, with `body { overflow: hidden }`, has no track.
- A fixed element of your own at the right edge can stay in place while the page
  is locked: `right: var(--removed-body-scroll-bar-size, 0px)`, added to its own
  distance. Toasts do this already.
- `<html data-scrollbar="auto">` leaves the scrollbar to the browser: only long
  pages have one, and centred content moves. It is about the scrollbar only;
  toasts and full-height layouts behave the same with it. Use it, for example,
  for a dark application in an iframe on a light page, where the empty track
  would show as a light strip. With an `overflow` on `<html>` it helps only in
  part: an open dialog still moves what is sticky, and toasts move by the width
  of the scrollbar.

## Another router

Only `/router` knows TanStack Router. For another one, give a
`NavigationProvider` an adapter with `Link`, `navigate` and `usePathname`.

## Vite

```ts
import { createSPAConfig } from '@aurimasniekis/ts-x-ui/vite'

export default defineConfig(createSPAConfig({ outDir: '../internal/webui/dist', api: process.env.APP_API }))
```

It sets up file routes, React, Tailwind, the theme script, a proxy for `/api`,
and a build that a strict Content-Security-Policy accepts (no inline styles or
`data:` assets). It returns an ordinary config: change it with `mergeConfig`.
