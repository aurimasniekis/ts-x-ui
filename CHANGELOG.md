# Changelog

This project follows [Semantic Versioning](https://semver.org). While it is
below 1.0, a minor version can break things; such changes are marked.

## Unreleased

## 0.7.0 (2026-12-29)

### Added

- `useSender` in `/api`, for notices of your own: it says, when an answer is
  here, whether the person who sent the request is still signed in.
- `setSender` of the client, which `AuthProvider` uses for `download`. An
  application needs it only for a client of its own.

### Breaking

- **`mutateAsync` of `useAppMutation` can fail although the change was made**,
  with the new `ApiError` code `sender_gone` (`status` 0), when somebody else or
  nobody is signed in as the answer comes. Look at a `catch` that shows a
  message, code after the `await`, a `mutateAsync` without a `catch`, and the
  `onError` of a `MutationCache`, such as one that reports errors: ignore
  `sender_gone` there.
- **Switch the session in `onSuccess`, not in `mutationFn` or `invalidate`**,
  in a change that itself switches or ends the session, such as acting as
  another user, deleting one's own account, or a sign-in of your own where
  another account may sign in. Look for `auth.store(me)` in a
  `mutationFn` and `['session']` in `invalidate`. Otherwise its success message
  and its `onSuccess`, such as a redirect, are left out: the new session looks
  the same as one that somebody else started in another tab. `signOut()` in
  `mutationFn` still works.
  [Example](docs/auth.md#notices-are-for-who-sent-the-request).
- **`onSettled` given to `mutate` or `mutateAsync` can run with neither data nor
  error**, for an answer that comes too late. Code such as
  `error ? failed() : done(data)` takes that for a success: look at `data` too.

### Changed

- A notice is shown only to the person who sent the request. When somebody else
  or nobody is signed in as the answer comes, `useAppMutation` announces
  nothing and calls no `onSuccess` or `onError`. "Change" opens nothing, an
  upload calls no `onDone` and `client.download` saves no file. See
  [Notices are for who sent the request](docs/auth.md#notices-are-for-who-sent-the-request).
- An answer that comes while the session dialog is open waits until it is done,
  and the change stays pending. The same person gets the message, the new secret
  or the file after signing in again. A request sent while somebody is asked to
  sign in, such as that sign-in itself, does not wait.
- The message of the code `user_changed` says that the change may not have been
  made, and that of a sign-out that you may not have been signed out. Change a
  test of yours that looks for the text.

## 0.6.1 (2026-12-29)

### Fixed

- A form can be sent after `form.setFieldValue` on a field that was never shown.
  Before, the send ended in an error that nothing caught, and in rare cases the
  form was not sent at all.
- A refusal of a field that is not shown is said above the form, as
  `name: message`. Before, nobody was told. This applies to `FormErrors`,
  `PasswordForm` and the setup form of `BootstrapPage`. A form that uses
  `FormErrors` and also prints the message of such a field itself, without a
  `form.Field`, now shows it twice.
- A refusal of `roles` in `UserDialog` is said at the Role field. Before, it was
  not said.
- The question for turning off the two-factor sign-in of a user in `UsersPage` says
  that the user is signed out too, where the server revokes API tokens for good
  (`keeps_api_tokens: false`). Before, it mentioned only the tokens.
- "Try again" shows that it is running where the error stays in place during the
  reload, as when the `select` of a query throws. Where nothing was loaded yet,
  the loading state takes its place, as before.
- A long address or many event types in `WebhookList` are cut short and no longer
  make the table wider, which pushed the state and the row menu out of view. The
  full text is in its title and, as before, in the webhook's drawer.
- A `TimelineView` that follows keeps following when a window is turned or
  resized late in the day and the browser limits the scroll position at a size
  that does not last. Right after a window resize, a move back that the
  application's own code makes is undone in such a view.

## 0.6.0 (2026-12-28)

### Added

- For a server that turns off the webhooks an account added when that account is
  disabled or deleted. `Webhook` takes `created_by` and `disabled_reason`, and
  the webhook list says who added one and why it is off. With the feature
  `stops_webhooks: true`, from `GET /features` or the `features` of
  `AuthProvider`, the questions for "Disable" and "Delete" in `UsersPage` and
  "May sign in" in `UserDialog` say so. Without them everything is as before.
- `TimelineView` takes `tolerance`, in minutes: events that overlap by no more
  than `tolerance` share a lane, and the earlier one is drawn shorter. Off by
  default.
- For a server that revokes the API tokens of an account for good when an
  administrator disables it, sets a new password for it or turns off its
  two-factor sign-in: with the feature `keeps_api_tokens: false`, from
  `GET /features` or the `features` of `AuthProvider`, `UsersPage` and
  `UserDialog` say so. Without it the texts are as before.

### Changed

- **A send that is refused now moves the focus to the first wrong field**, in
  `FormRoot` and in the library's own forms and dialogs (users, tokens,
  webhooks, credentials, password, sign-in, first administrator, two-factor and
  confirming it is you), as `SectionForm` did. Before, it stayed on the button
  and a screen reader said nothing. It happens for the errors of a validator and
  for server errors shown at fields, not for a reader who went on meanwhile,
  which `SectionForm` now respects too. An application that moves the focus
  itself wins. To keep the focus where it is with `FormRoot`, call
  `preventDefault` and `stopPropagation` in its `onSubmit` and send it yourself;
  see [Forms](docs/forms.md).
- **Leaving a field no longer takes away what a refused send said of it.** The
  message stays until the value changes, in the bound fields, in `useBoundField`
  and in the users, tokens and webhooks forms; the next send asks again. Before,
  the next press on Save or Cancel could be lost, as the message went and the
  button moved. A field that calls TanStack's `handleBlur` itself still drops
  it.
- `TimelineView` opens faster. Made in the browser, it now draws its first
  events about where it starts, not at the left edge and for a 1280 px width.
  The times of its events are worked out once for each day.
- When `hourWidth` or the width of a `TimelineView` changes, the time an eighth
  from the left stays there, where the view opens. Before, a zoom kept the time
  in the middle and another width the time at the left edge. A view at the start
  of its range stays there when only its width changes; a smooth `scrollTo`
  started as the width changes can end early.
- The messages of the events of a webhook, of the permissions of a token and of
  a list in `SchemaForm` are no longer alerts: the part that takes the focus
  says them. One comes back as an alert where no part can take it. Shown by
  itself, such as an `EventTypePicker` outside a form, or while somebody types,
  the message is not announced, as that of a `Field`.

### Fixed

- A refused send moved the focus nowhere when what was wrong was a
  `CheckboxGroup`, a `KeyValueEditor`, a `Slider`, a stored secret, the events
  of a webhook or a list of objects in `SchemaForm`. Their parts now say that
  they are wrong, and the first one to act on takes the focus; see
  [Forms](docs/forms.md). `CheckboxGroup` takes `id`, `aria-invalid` and
  `aria-describedby`, and `Slider` gives the last two to its thumb.
- A screen reader did not say the message of a `DateRangeInput` at its days, and
  a `RetentionPolicyInput` with a number of days now takes the focus there.
- A sticky header cell of a table did not count as covering the wrong field
  below it, unless the whole `thead` was sticky.
- A sign-in that failed after a click left the focus on the page body, on the
  sign-in page and in the "Your session has ended" dialog. It now goes to the
  password or the code, whatever the reason, unless the server marks a field,
  which then gets it. Nothing is focused while the form cannot be sent again.
- A screen reader did not say the message of a `RadioGroup`, or of "Keep
  forever" in a `RetentionPolicyInput`, at the radio button that had the focus.
- A wrong field whose message is above it, such as a list in `SchemaForm`, could
  be scrolled to with the message out of view.
- A wrong field below a box with sticky head cells that does not scroll up and
  down, such as a wide table, could be scrolled for nothing.
- In Safari and other WebKit browsers, a send from a partly filled date or time
  field keeps the caret in the part it was in. It went back to the first one.
- Save did nothing after a refusal until the refused field had been visited and
  left, or changed: also when another field was what had to be corrected, or the
  name had become free. `FormRoot` and the users, tokens and webhooks forms now
  check and ask the server again at each send. The old messages stay until the
  new answer, apart from the cases named in [Forms](docs/forms.md), which also
  says when a form with slow blur or change checks needs one more press. A send
  of your own with `form.handleSubmit()` has to clear them first.
- "Show password" now takes a touch over 44 px on touch screens. It looks as
  before.
- On touch screens a tap at the end of a long text in `PasswordInput`,
  `SearchInput` or a `clearable` `Combobox` pressed the button after it instead
  of placing the cursor. The text now ends before the button. In WebKit a tap or
  click at the end of a long search also emptied the field, through the
  browser's own clear button; that button is hidden now.
- On the sign-in page at 320 px with very large text, "Use a recovery code" now
  wraps, and the page no longer scrolls sideways.
- A half-filled form was lost when somebody with two-factor sign-in signed in
  again in the "Your session has ended" dialog: after the password the page left
  for the sign-in page. The dialog now asks for the code, or a recovery code,
  and the page stays until it is accepted. It does the same when the same user
  has given only the password in another tab. Another account still gets a new
  page. A dialog of your own given as `expiredDialog` keeps the page and asks
  for the code when a `LoginForm` is inside it; any other leaves for the sign-in
  page, as before. With `useLoginForm({ fresh: true })` it does not go on to the
  code by itself when the password was given in another tab: it stays at the
  password step, as before. Single sign-on from the dialog still leaves the
  page.
- A change that a tab sent once it knew that the second factor was pending, and
  that was answered after the code was accepted, asked for a code a second time.
- After signing in again with a second factor, or after the session was found to
  have ended, each list on screen was requested twice.
- After signing in in the "Your session has ended" dialog the focus was on the
  page body when a button that was busy had it before. It returns there, or,
  when that button is gone, to what takes its place, such as the same button of
  the next row.
- A click beside a dialog that stays open (`dismissible={false}`) no longer
  takes the focus out of it.
- "Start over", "Use a recovery code" and "Sign out instead" are 44 px high on
  touch screens. "Use a recovery code" moves to a line of its own instead of
  being cut off on a narrow screen with large text.
- A `useLoginForm` without `fresh` that appears over a held page when only the
  second factor is owed starts at the code. Before, it asked for the password
  again. It also goes on to the code, without what it said about the password,
  when the password is given elsewhere, also after "Start over".
- The "Your session has ended" dialog could come back right after signing in,
  with live updates off behind it, when an earlier question who is signed in was
  answered late.
- The field that takes the focus when a form is held back is now scrolled into
  view with its label and message, also above a save bar or footer that sticks.
  This holds for `holdIncomplete`, `FormRoot`, `SectionForm` and the dialogs of
  the library. Before, the message under a field near the end of a dialog could
  stay out of view.
- Turning a phone and back, with another `hourWidth` for each way, moved a
  `TimelineView` that does not follow.
- A hidden `TimelineView` whose `range` changed came back at the start of the
  range.
- `DataTable` said nothing when a reload failed while it showed rows. It now
  keeps them and shows a notice above them, with a retry button when there is
  `onRetry`. **An application that already passes `error` gets this notice
  too:** remove a message of your own for a failed reload, or there are two. The
  notice is the `error` part, so `classNames.error`, its style and its slot
  apply to it as well as to the large error. Give an `errorTitle` that is also
  right above rows that are shown. No notice is shown while
  `SessionExpiredDialog` asks to sign in again.
- A failed next page of `loadMore` with `isFetchNextPageError`, as an infinite
  query has it, is said beside "Load more", which tries again, and not by the
  notice. `autoLoad` then waits; it asked for the page again without end.
- `autoLoad` asks for nothing while there is an `error`. It cancelled a reload
  of the whole list to ask for the next page.
- When "Load more" goes away with the last page while it has the focus, the
  focus goes to the first new row or card, or to the last one when none is new.
  Tab and Shift+Tab go on from there.
- When a retry takes the error or the notice away while it has the focus, the
  focus goes to the table or the cards, not to the page. Cards without rows keep
  it when the retry fails again.
- "Try again" of `DataTable` and `ErrorState` shows that it runs and that it
  failed again, when `onRetry` returns a promise, such as
  `() => query.refetch()`. The pages of the library do.
- Only the text of `ErrorState` is the alert now, not its button. Its markup has
  changed: the text is in an element of its own, and with `onRetry` there is
  always a `role="status"` and two more boxes around the button, which a test or
  a theme of an application may notice.
- A table whose first load or other search had failed stayed `aria-busy`.
- `useCleanup` fetches the storage report again after a failed cleanup too,
  which may have removed something. `CleanupDialog` then asks for a new count.

## 0.5.0 (2026-12-28)

### Breaking

- **Call `holdIncomplete(form)` before you send from a form of your own** with a
  date, time or number in it. `DateInput`, `TimeInput`, `DateTimeInput` and
  `NumberInput`, and so the fields made of them, no longer call `onValueChange`
  while they are only partly filled. A form that sends without asking sends the
  last whole value while the field shows a half-empty one; before, it got
  `undefined`.

### Added

- `holdIncomplete(form)` says whether a field is partly filled, shows why and
  moves the focus there. Call it before you send from a form of your own. See
  [Partly filled fields](docs/forms.md#partly-filled-fields).

### Fixed

- A change made while live updates first connected, or while something was
  loading for the first time or out of view, could stay unseen until the next
  change or a reload. `RealtimeProvider` now asks the server for the changes of
  the last seconds with `within` (go-x changefeed 0.3.0 and later). With an
  older server, or when the server cannot look back that far, **it loads what
  the page shows a second time**. A listener of `useLiveEvent` can now get
  changes from shortly before the page loaded, and after a later start the same
  change a second time. **Check `replayed` before a toast or a sound:** it is
  true for those changes, with go-x changefeed 0.4.0 and later. A server of your
  own has to ignore parameters it does not know. `createWatch` has a new
  optional `onStart` and `covers` for a watch of your own, and a change has its
  time in `at`. See [Realtime](docs/data.md#realtime).
- A page of `AuthGuard` stays, with what was typed, while the features load
  again.
- A virtual `DataTable` took every row for 36 px high. At density
  `comfortable` the arrow keys could leave the focused row far out of view. It
  now takes the row height of the density. When the density changes, it keeps
  its place and the focused row. A `rowHeight` of your own still wins.
- After a change of columns a terminal could stay one font step too wide, and
  with reduced motion more than that.
- At some widths a terminal flickered without end between two font sizes, such as
  with 140 columns in 904 px. It now stays at the one that fits.
- A terminal whose box changed its size no longer reports the error
  "ResizeObserver loop completed with undelivered notifications".
- A toast is above an open dialog, drawer, popover and command palette, and
  can be used there: it was drawn under them. A press on it or a swipe leaves
  them open, and `Alt`+`T` takes the keyboard to it. `Toaster` now draws into
  the body, or the portal element of a nested theme, and not where you put it:
  CSS that reaches the toasts through an element around `<Toaster />`, such as
  `#root [data-sonner-toaster]`, no longer matches. See
  [Dialogs and toasts](docs/application.md).
- While a dialog or drawer is open, toasts are at the top centre and not over
  its buttons, such as Save. A toast that is already shown stays where it is.
  `useOverlayEscape` takes a third argument that leaves them at the bottom.
- `Toaster` hydrates what a server rendered.
- A dialog opened by a toast's button keeps the focus, and gives it back to
  where it was before the toast. The focus went back to the page under it.
  `onFocus` of an element of your own inside a toast is no longer called.
- With the focus outside its field, such as in `renderFooter`, `Escape` closes
  the list of a `Combobox` or `MultiSelect`. From a control in the list the
  focus goes to the field, and no longer to the page, also when the list is
  closed by the `close` of `renderFooter`.
- The command palette gives the focus back to where it was opened from when it
  closes, such as to a field of the dialog under it. It left it on the page.
  A command chosen with the mouse can move the focus at once.
- `DateInput`, `TimeInput`, `DateTimeInput` and `NumberInput` no longer report
  `undefined` while they are only partly filled: `onValueChange` comes when the
  field is whole or empty, and the value stays until then.
- A date, time or number field that is only partly filled is no longer sent as
  empty, which removed the stored value without a word. `FormRoot`,
  `SectionForm` and the library's forms send nothing until it is complete or
  empty, and say so at the field. The same holds for an unreadable
  `DurationInput`.
- A virtual `DataTable` that was scrolled, taken off the page or hidden, and put
  back later, could stay blank until the next scroll or jump to the top. It now
  shows its place again.
- With reduced motion, the arrow keys of a virtual `DataTable` keep the
  focused row in view. It could end up far above or below what is shown.
- With reduced motion, `TerminalScreen`, and so the live and recorded
  terminals, fits its font to a new number of columns. It was fitted to the old
  width, and the terminal was cut off or too small.
- With reduced motion, an item of a `SortableList` and a card of a `Board` no
  longer flash in the wrong place when they are dropped.
- With reduced motion, the lines of a `LogViewer` are no longer drawn over each
  other or apart for a moment, and one that follows no longer stops just short
  of the end when a line arrives.
- With reduced motion, the text and the line numbers of `CodeEditor`, and of the
  editors made of it, no longer come apart for a moment when it scrolls.
  `ExpressionEditor` has no transitions inside it either.

## 0.4.0 (2026-12-28)

### Breaking

- **Pass the value or values you have to `timeZones()`**, and compare zones, not
  their names. It and `TimezoneSelect` list renamed zones under their current
  names in every browser, so where Chromium had `Asia/Calcutta` the value is
  now `Asia/Kolkata`. Looking up a stored old name in the result finds nothing,
  and a `Combobox` or `MultiSelect` of your own does not show it as chosen:
  use `timeZones(value)`. A stored value stays as it is until another zone is
  chosen. A server with an old time zone database may not know a new name:
  update it. See [Time zone names](docs/forms.md#time-zone-names).

### Added

- `TimelineView` in `/calendar`: rows of anything, such as rooms, people or
  machines, with time from left to right. Only the rows, events and hours in view
  are in the page, for thousands of events, and the keyboard reaches all of them
  and shows the text of each.
  An event with `to` is a link. Any event can have a `className`, and the view's
  `eventLabel` adds to their names. `renderEvent` also gets the size of the box.
  With `follow` the view goes with the clock until the reader moves it
  sideways, says so through `onFollowChange`, and goes back when `follow` is true
  again.
  Overlapping events make a row grow, or with `rowHeight` share it, those on now
  first. Short events that follow each other stay in one lane and are drawn
  narrower where the next one leaves no room; see
  [Timeline](docs/work.md#timeline) for the scale to choose. A row without
  events can say so with `empty`. When `range` changes, the time at the left
  edge stays there if the new range has it, and a range that moved on past it
  shows its new start.
  [A complete example](docs/work.md#timeline) is in the docs and the playground.
  Checked with automated tools and by keyboard in Chromium, Firefox and WebKit,
  not yet with a real screen reader; reports are welcome.
- **Give up an event that Pulse refuses.** When `PulseStatus` has the new
  `refused`, `PulseConnection` shows the event that holds the others back, and
  people who may manage settings can give it up with
  `POST /pulse/events/{id}/give-up`. Without `refused` nothing changes.

### Changed

- The calendar views take less time with many all-day events, and `layoutBars`
  with many events in a row. Both place them as before.

### Fixed

- "Change" in the lists of users, webhooks and credentials opens what was asked
  for last. Opening another dialog, another row action or leaving the page drops
  a load that still runs, also its error message. The row says that it is
  loading.
- `UserDialog`, `UserForm`, `WebhookDialog`, `CredentialDialog` and
  `CredentialForm` keep the record they were opened for, with its version.
  Another record starts them again, and so does a `SectionForm` for another
  resource and a `CleanupDialog` for another category. Another source starts
  `CredentialList`, `CredentialDialog` and `CredentialForm` again. A `UserForm`
  or `CredentialForm` that stays after it saved takes the newer version it is
  given then, unless something was typed since the save was sent.
- `SectionForm` waits for the values of its resource while the query has only
  placeholder data.
- A dialog that was closed while it saved closes nothing that was opened later.
  The secret of a new webhook is still shown, and an open form stays behind it.
  `onSaved` and `onClose` are not called once the form is gone before its save
  was answered.
- `SingleSignOn` no longer leaves for the identity provider once its page was
  left.
- **An unknown code never breaks the sign-in page.** A `sso_error` of
  `__proto__` or `constructor` now gives the general text, as any other
  unknown code does. Pulse states, webhook deliveries, health states and MCP
  tool classes show such a name as it is. `SchemaForm` looks up its widgets,
  fields, hints, errors, `x-labels` and values by their own names only, also for
  a property called `constructor`. `goxAuth` no longer asks for the password on
  such a code.
- **Live changes go on after a change that cannot be applied.** One that throws,
  such as in a rule of `affected`, no longer stops the ones after it, and a
  kind such as `constructor` has no rule of its own.
- A long tooltip no longer goes off the right edge of a 320 px screen.
- **A dialog or drawer opened from a menu** gives the focus back to the menu's
  button when it closes, instead of leaving it on the page. The same holds for
  any one that is opened by state, without a `Trigger`, also from a popover or
  the command palette, and the page is not scrolled to it. After a change of the
  path the focus is left alone. When the row is gone, the focus moves to the
  control of the next row that says the same, also where rows show initials
  before the name, at the same address. This can happen up to 5 seconds after
  the dialog closed. While a dialog around the lost element is open, the focus
  stays in it. See [Where the focus
  goes](docs/customization.md#where-the-focus-goes), also for the limits.
- **"Stay" after the browser's Back or Forward** returns the focus to where it
  was, with `RouterNavigation`, also in a `SectionForm`.
- The title and description of a dialog or drawer no longer change while it
  fades out, such as "Disable Bob?" turning into "Disable ?".
- A time zone is found by its current and its old name, such as Kathmandu and
  Katmandu or Kyiv and Kiev, whichever the browser lists.
- `TimeZoneNote`, `Timestamp` and `DateTimeInput` no longer take the browser's
  own zone for another one when it goes by two names, and name a zone by its
  current name. `Etc/UTC` counts as `UTC` in WebKit too.
- `TimezoneSelect` finds a city typed with accents, such as São Paulo.
- With TanStack Router, an `aria-current` you set on a `NavLink` stays on a link
  to the current page, as it does without a router.
- In high contrast (forced colours), `WeekView` shows the line for now and the
  selected event again, and events of `WeekView` and `MonthView` have edges.
- With reduced motion, opening or closing a dialog no longer moves centred content
  sideways for a frame, where a scrollbar takes room.
- No "sign in" error is left after signing in again in "Your session has
  ended". While that dialog is open, a request it was opened for is no longer
  also an error in the form, the settings section, the upload list or a toast,
  and `useAppMutation` does not hold it as its `error`. What was typed stays,
  and nothing is sent again by itself. When the same user has signed in, one
  message says that the last action may not have been carried out; a file in the
  upload list says that it may not have been uploaded.
  `SessionExpiredDialog` takes the message as `notDone`, where an empty text
  shows none. Without
  `SessionExpiredDialog`, or when it closes without a sign-in, the error is
  shown as before. A dialog of your own, and a message that you keep yourself
  from a `catch` or `onError`, behave as before.
- The "Your session has ended" dialog now also opens for a form sent with
  `serverSubmit` or `submitTo` without a mutation, for an upload, and for the
  "Change" actions of users, webhooks and credentials.
- A request that is refused as `unauthenticated` although the client finds the
  session in order no longer opens that dialog. Its error is shown where it
  failed.

## 0.3.0 (2026-12-27)

### Breaking

- **Move an `overflow` of your own from `<html>` to `<body>`**, also
  `overflow-x: hidden` and `overflow-y: scroll`. The page now always has its
  scrollbar, so centred content no longer moves sideways between short and long
  pages where scrollbars take room. The styles set `overflow-y: scroll` on
  `<body>`, and an `overflow` of your own on `<body>` wins over it. With one on
  `<html>`, `<body>` scrolls by itself: what is sticky does not stay, there is a
  second scrollbar track and in Chromium the wheel no longer scrolls the page.
  During development `ThemeProvider` warns about it in the console.
  `<html data-scrollbar="auto">` gives back a scrollbar that only long pages
  have. See [Scrollbars](docs/application.md#scrollbars).
- **Set `min` on a date or time field with a `step`** that counts from a time or
  day of your own. Without `min`, `step` now counts from zero and no longer from
  the value shown. A value between two steps, such as 09:10 with `step={900}` or
  a day with `step={7}` that is no whole number of weeks after 1970-01-01, is now
  not valid: the browser does not send a plain `<form>` with it, and the arrow
  keys step to other times. For 09:10 with `step={900}`, set `min="00:10"`:
  then 09:10 is one of the steps.
- **Remove `defaultValue` from `DateInput`, `TimeInput`, `DateTimeInput` and
  their form fields**: the types no longer take it, use `value`. The default
  value of the input now stays empty, so a `ref` of yours that reads
  `defaultValue`, or a selector on the `value` attribute, finds nothing.
- **Take the `AbortSignal` first in a `checkSession` with a parameter of its
  own.** `() => Promise<boolean>` works as before. Where you call `checkSession`
  of the props or options yourself, pass a signal, such as
  `new AbortController().signal`. `start` of a `createWatch` now takes options:
  where `watch.start` is an event handler, write `() => watch.start()`.
- **With an adapter of your own, pass the user's ID:**
  `setCSRFToken(token, userId)`, with the ID that `csrfPath` answers as
  `user.id`. Without it a change with a refused token is repeated as before. A
  change refused because the session was renewed counts as an ended session,
  unless `AuthProvider` tells the client who is signed in: then it fails with
  `session_renewed` and the page stays.
- **With a guard of your own, put `AuthGuard` inside it** to keep the "Your
  session has ended" dialog. It is now shown only over a page of `AuthGuard`.
  Elsewhere, as on a public page, the user becomes signed out and
  `useAuth().expired` stays false.
- **If your application ends a session itself, use `useAuth().signOut()`.** A
  session that ends in another way now opens that dialog, also when a refetch of
  the session finds it. To go to the sign-in page instead, set
  `expiredDialog={null}`: then an ended session leads there, also after a refused
  request. For a banner of your own that reads `useAuth().expired`, give
  `expiredDialog={<></>}`, which holds the page without a dialog.
- **Handle the new `ApiError` code `session_renewed`** where you act on a failed
  change. The session was renewed while the change was on its way, and it may
  have been made: check before you send it again. The client now repeats a
  change that has an `Idempotency-Key`, so set `idempotencyKey` only for a server
  that answers a repeated key without making the change again. See
  [API client](docs/data.md#api-client).
- **Accept `spareWidth` in stored table layouts** if your server or schema refuses
  unknown fields. `ColumnLayout` has it once a column was narrowed, and without
  it the server refuses the layout.
- **Add `cancel()` to a `Reauth` object that you build yourself** instead of
  taking it from `createReauth`.

### What you notice when you update

- **A session that ends** leaves the page of an `AuthGuard`, and what was typed,
  behind "Your session has ended". This also goes for a refetch of the session
  that finds nobody, for example after going offline and online, and for live
  updates that stop: the dialog opens at once, also after a sign-out in another
  tab. Signing in there, or in another tab and returning, goes on where you
  were. With two-factor sign-in a half-filled form is still lost: after the
  password the code is asked on the sign-in page. Before the dialog, there is one
  more request to `/auth/me`.
- **Another user who signs in** starts afresh. `AuthProvider` drops what was
  loaded for the first one, `AuthGuard` builds its page anew, an open question
  for the password or of `useConfirm` is given up and toasts are taken away.
  Other tabs take the new user over. A change is made only for the user who
  asked for it: when another one is signed in by then, it fails with the new
  `ApiError` code `user_changed`. The
  [limits](docs/auth.md#a-change-and-who-asked-for-it) are in the docs.
- **Live updates ask who is signed in before every reconnect**, and
  `RealtimeProvider` also when it starts again in a page that had a stream. A
  `checkSession` of your own is called each time, and should answer false for
  another user than the page shows. "No" is asked again, after 1 s and 4 s more,
  before it is believed. While it throws, or has not answered after 15 s,
  nothing reconnects; it is asked again, more and more slowly. The first question
  comes after the back-off wait of about a second. Without `AuthProvider`, only
  a 401 from `/auth/me` or an answer that says nobody is signed in stops the
  stream; an unreachable server, 429 and 5xx make it wait.
- `DetailLayout` spaces its sections: the main column has the form gap, as its
  aside has. A page that wrapped its sections in one element for that gap can
  drop the wrapper. A child's own bottom margin replaces that gap, larger or
  smaller, so `Page.Section` keeps its own margin.
- A `SplitLayout`, `WorkspaceLayout` or `EditorLayout` directly in the shell no
  longer scrolls by the space that `ShellMain` leaves below a page, on phones
  too. In a wrapper of your own they scroll as before. A full-height layout of
  your own gets the same with `data-fill`, and then has no empty scrollbar track
  beside it either.
- In a resizable table, the room that narrowed columns no longer fill stays empty
  after the last one, before columns pinned to the end. On a wider screen the
  columns and that room grow together.

### Added

- `clearable` for `DateInput`, `TimeInput`, `DateTimeInput` and
  `DateRangeInput`, a button that empties the field. It is off by default.
  `clearLabel` names it, and `clearFromLabel` and `clearToLabel` for a range.
- A `toolbar` slot for `DashboardLayout`, between the header and the metrics. A
  toolbar placed after `Page.Header` in `header` touched the metrics; move it to
  the slot.
- `spareWidth` in `ColumnLayout` (px), and an optional second argument of
  `layout.resize` for it.
- `start({ askFirst: true })` for `createWatch`.

### Fixed

- A request that was sent before the session was renewed, as by a new password,
  and refused after it brought up "Your session has ended" although the user was
  still signed in, also in other tabs. The client now asks who is signed in. For
  the same user, a read is sent once more. An answer of `/auth/me` from before a
  renewal no longer signs the user out in the page.
- Live updates stopped for good in other tabs when the session was renewed.
- Live updates could reconnect without asking who is signed in, after a short
  time offline or when the question had failed. A question that never got an
  answer stopped them for good.
- When another user signed in, other tabs, parts of the page, open dialogs,
  half-filled forms, questions of `useConfirm` and toasts could keep what
  belonged to the first user.
- A page that the browser brings back from its back/forward cache now asks who
  is signed in.
- A question of `useConfirm` stayed over the sign-in page after "Sign out
  instead".
- An `action` of `useConfirm` that ended after the next question was asked
  answered that one with yes.
- The date and time fields could not be emptied by a picker whose "Reset" sets
  the field back to its default value, as the one of iOS does.
- `useUploads` and `useFileUpload` went on to send waiting files after their list
  had left the page, and sent an upload that was cancelled while it waited.
- A test of a webhook whose delivery was still waiting was announced as failed.
- The breadcrumbs of a page and the back link of `Page.Header` marked the parent
  page as the current page.
- An encoded slash (`%2F`) in an address was taken for an encoded percent sign
  (`%252F`) when links were marked.
- In a resizable table that just fills its area, making a column narrower had
  little effect. Every step of a key or a drag now changes it by that step.
- Pinned cells of a selected table row did not have the selected colour.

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
