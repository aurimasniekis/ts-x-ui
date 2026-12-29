# Data, realtime, preferences and permissions

## API client

```ts
const client = createClient<paths>({ appName: 'Harbour' }) // paths: from openapi-typescript
const ship = await client.api.get('/ships/{id}', { path: { id } })
const { data, etag } = await client.api.getVersioned('/ships/{id}', { path: { id } })
await client.api.put('/ships/{id}', { path: { id }, body, ifMatch: etag })
```

Failures are `ApiError`s with `status`, `code`, `message`, `requestId` and
`fieldErrors()`. The defaults follow go-x: problem+json, an `X-CSRF-Token`
renewed once when it is stale, `If-Match` for versions. With
`AuthProvider`, a change is only repeated for the same user: when another one is
signed in it fails with the code `user_changed`. This needs the user's ID in
`setCSRFToken(token, userId)`, which `goxAuth` gives; see
[the limits](auth.md#a-change-and-who-asked-for-it). Set `parseError`,
`headers` or `csrfPath` for another server. Nothing is retried behind your back
except for that token and for a renewed session; TanStack Query decides about
the rest.

A new password and some other changes renew the session. A request that was sent
before that and refused after it with `unauthenticated` does not count as an
ended session, whichever tab renewed it. The client asks at `csrfPath` who is
signed in, and when it is still the same user

- a read is sent once more;
- a change or an upload with an `Idempotency-Key` is sent once more. Set
  `idempotencyKey`, or the header for an upload, only for a server that answers
  a repeated key without making the change again;
- any other change fails with the code `session_renewed`, because a server can
  refuse a change that it has already made in part. The message asks to check and
  try again. Fetch the data again in `onError` if the page should show what
  happened. A `useMutation` with a `retry` of its own still sends it again,
  without a key; `useAppMutation` has none, unless your `QueryClient` sets one
  for all mutations.

A request is sent again once for this, and once more for each further renewal in
the same tab. One that another tab's renewals outrun twice counts as an ended
session, also a change with a key.

A change needs the user's ID for this, as above. Without it, or with
`csrfPath: false`, the refusal counts as an ended session. With `AuthProvider`
and a `csrfPath`, a refusal because the session was renewed fails with
`session_renewed` and the page stays.

`useAppMutation` adds a success toast, an error toast, invalidation and the
question for the password when the server asks for it. Its answer is
[for who sent the request](auth.md#notices-are-for-who-sent-the-request). While the session dialog
handles a refused request, the mutation has no error for it, see
[Signing in](auth.md). `QueryBoundary` shows the
loading, failed and empty states of a query.

## Realtime

One `EventSource` for the application, with back-off and a check of the session.

When the stream ends, `checkSession` (by default `GET /auth/me`) says whether to
reconnect. It is asked before every reconnect, after the back-off wait, which is
partly random so that the pages of a restarted server do not all ask at once.
When the browser is back online, it is asked at once. "Not signed in" is asked
again after 1 s and 4 s more, because a session that was renewed in another tab
closes this stream before the new cookie arrives. After the third "not signed
in" the stream stays closed. While the question fails, nothing reconnects: it is
asked again, more and more slowly. A question with no answer within 15 s counts
as failed, and the `signal` that `checkSession` gets is aborted: pass it on to
your request. It is aborted too when the browser is back online, and the question
is asked anew.

Without `AuthProvider`, the default takes 401 as "not signed in". An unreachable
server, 429 and 5xx mean that it is not known yet. Every other answer, such as
403, 404 or a page, means that the stream reconnects, so a server without
sessions keeps its live updates.

Once a stream has been open, a later start (`enabled` again, a newly mounted
provider) asks before it connects. The first start of a page does not. A
reconnect continues after the last change it saw, so the server sends what
changed in between.

A change, or a `gap`, can arrive while a query is fetched for the first time,
or while a query that is not on screen is fetched again, and that answer may be
from before the change. Such a fetch is left to finish and then repeated, once
however many changes came; a query that is not on screen is only marked as
stale, and is fetched when it is next used. A first fetch that fails is not
repeated. A running fetch of a query on screen that already has data is
cancelled and started again, as `invalidateQueries` does.

A stream that has no change to continue from, at the first start, at a later
one, or after it ended before its `position`, would not report what changed
before it connected. So `RealtimeProvider` asks for the changes of the last
seconds: `live=1&within=<seconds>`. The value is the age of the page, or of
older data that was restored into the query cache, plus 10 s. The margin covers
the longest write transaction, because a change gets its time shortly before its
commit. It is worked out anew for every connection.

A server that can replay that far, such as go-x changefeed 0.3.0, answers with
`within` in `position` and then sends those changes. They are handled like any
other change, so **a usual page load asks for everything once**, and again only
for what a replayed change affects. The data may have that change already.

The request may reach the server long after the value was worked out, or older
data may be restored meanwhile. So the age is checked again when `position`
arrives: if less than 5 s of the margin is left, it counts as not covered.

The server cannot when the value is above 300 s, when too much changed (go-x:
more than 1000 changes), or when its log does not reach back that far. Then, and
with a server that does not know `within`, `position` has none and what was
fetched or began to be fetched before it is fetched again, once: queries on
screen at once, others when they are next used. Above 300 s, or with data dated
in the future, the provider does not send `within`, so a later start on a page that has been open for a while
does this.

For this second fetch, a first fetch that is still running is left to finish and
then repeated. Queries that start after the position are not fetched twice. The
`session` query is left alone, and so is a query that has only failed. A query
with `staleTime: 'static'` is never fetched again: use it only for what no
change affects.

A server of your own has to ignore parameters it does not know. One that refuses
`within` refuses the first three connections; after that the provider connects
without it and fetches again, some seconds later than usual.

`createWatch` sends what your `url` returns, and calls `onStart` for a
`position` without `within`. If `url` adds `within`, work it out on every call,
and give `covers` to say when a `position` with `within` came too late.

Inside an `AuthProvider` the page follows the session. After the third "not
signed in" the dialog "Your session has ended" opens over a page of `AuthGuard`, as it does
when saving is refused. The page stays, with its forms and what was typed in
them. After a sign-out in another tab this is the same, because the server
answers the same. Behind the dialog, what was already loaded stays readable,
until somebody else signs in or "Sign out instead" is pressed. When the same
user signs in, live updates run again and missed changes are loaded. With
two-factor sign-in the dialog asks for the code too, and the page stays until it
is accepted.

When another user is signed in, in the dialog or in another tab, the page starts
afresh, see [Signing in](auth.md). While the dialog is open, the
page asks who is signed in each time you return to it. A `checkSession` of your
own has to answer false for another user.

A change invalidates the queries that `affected` names:

```tsx
<RealtimeProvider affected={{ ship: [['ships']], user: (e) => [['users'], ['user', e.id]] }}>

useLiveEvent('ship', (e) => …)
const { state } = useRealtimeConnection()
```

A listener of `useLiveEvent` also gets the replayed changes, so some can be
from before the page was loaded. **Check `replayed` before a toast or a sound:**

```tsx
useLiveEvent('ship', (e) => {
  if (!e.replayed) toast.success('A ship changed')
})
```

`replayed` is true for a change up to `latest`, the newest one there was when the
stream connected, which go-x changefeed 0.4.0 sends in `position`. After a later
start, such as `enabled` again, a change that the listener already got comes a
second time and is marked too, as is one made while the stream was off. If the
server cannot look back that far, a listener does not get those changes at all;
the queries are fetched again. A change missed during a reconnect of an open
stream is not marked: it counts as new.
`createWatch` marks the same way if its `url` adds `within`.

With an older server nothing is marked. There, compare the change with what the
page shows, or look at `at`, the time the server recorded it (Unix milliseconds,
by the server's clock).

After a gap in the stream everything is invalidated, because changes may have
been missed.

## Preferences

```ts
const prefs = createPreferences({ key: 'harbour.list', version: 2, defaults: { wide: false }, migrate: (old, v) => … })
const wide = usePreferences(prefs, (p) => p.wide)
prefs.set({ wide: true })
```

Values of an older version are migrated or dropped, broken ones ignored, and
other tabs follow. `storage` replaces localStorage, for example with the
server. Never keep secrets in them.

## Permissions

```tsx
<PermissionGate permission="ships:write" fallback={<ReadOnly />}>…</PermissionGate>
<FeatureGate name="webhooks">…</FeatureGate>
```

`AuthProvider` fills them from the session; `AccessProvider` does it by hand.
They decide what is shown. The server decides what is allowed.

## Messages

`toast.success('Saved')` with an optional `action`; `useConfirm()` asks:

```ts
const confirm = useConfirm()
if (await confirm({ title: 'Delete the ship?', tone: 'danger', typeToConfirm: 'Aurora' })) …
```
