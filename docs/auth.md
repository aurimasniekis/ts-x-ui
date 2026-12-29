# Signing in

`@aurimasniekis/ts-x-ui/auth` has everything around the session: a provider, a guard, the pages outside the application and the user's own security settings. It speaks to go-x `auth/webapi`; another server needs an adapter.

```tsx
<QueryClientProvider client={queryClient}>
  <ApiProvider client={client}>
    <NavigationProvider adapter={navigation}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </NavigationProvider>
  </ApiProvider>
</QueryClientProvider>
```

`AuthProvider`

- loads the session and, once signed in, what the server has (`GET /features`). Both reach `PermissionGate`, `FeatureGate` and `usePermissions`. `features` overrides the server's answer. A page of `AuthGuard` stays while the features load again;
- shows times in the `timezone` the server names, see [Time zone](application.md#time-zone);
- asks for the password, or the second factor, when the server answers `reauth_required` or `mfa_required`, and then repeats the change. This works for every `useAppMutation`; use `useAuth().reauth.guard(run)` for other calls. A change that is cancelled fails with the server's answer. One that is sent after this tab has noticed that the sign-in is not complete, such as while the session dialog waits for the code, asks nothing and fails with the server's answer, however late that comes;
- shows a dialog over a page of `AuthGuard` when the session ended, so nothing that was typed is lost. A request that is refused opens it, after the client has asked `/auth/me`: a [session that was renewed](data.md#api-client), here or in another tab, does not. Nor does a refusal where `/auth/me` finds the same session: signing in would not help there, so the error is shown. It does open when nobody is signed in or `/auth/me` fails, and for a late read after somebody else signed in in another tab. [Live updates](data.md#realtime) or a refetch of the session open it too when they find that nobody is signed in, also after a sign-out in another tab. The page stays behind the dialog with what it had loaded, until somebody signs in, "Sign out instead" is pressed or the guard's page is left. Where no `AuthGuard` is shown, as on a public page, the user just becomes signed out, without a dialog. With two-factor sign-in the dialog asks for the code too, or for a recovery code, and the page stays until it is accepted. A wrong code leaves it open for another try, and "Start over" goes back to the password. It also asks for the code when the same user has given only the password in another tab. A sign-in in the dialog gives the focus back to where it was on the page. Another account that signs in gets a new page, and is asked for its code on the sign-in page. Single sign-on in the dialog leaves the page for the identity provider, so what was typed is lost; signing in with it in another tab keeps it. Sign out with `signOut()` of `useAuth()`: a session that an application ends on its own looks the same as one that ran out;
- shows no error beside that dialog for what the dialog is about. While `SessionExpiredDialog` is open, the request that was refused is not shown in the form (`serverSubmit`, `submitTo`), the settings section (`SectionForm`), the upload list or a toast, and `useAppMutation` has no `error` for it. A form sent without a mutation, an upload and the "Change" actions of users, webhooks and credentials open the dialog in the same way. A form waits, busy, until the dialog is done. After a sign-in the error is gone for good: a mutation is as if it had not run, and a file says "May not have been uploaded. Check, then try again." When the same user has signed in, also after a second factor or in another tab, one message says "You are signed in again. Your last action may not have been carried out. Check, then try it again." It comes once for several requests, not for another user, and not when only uploads were refused. Give `<SessionExpiredDialog notDone="…" />` as `expiredDialog` for words of your own, or `notDone=""` for no message. Nothing is sent again by itself. When the dialog closes without a sign-in, as with "Sign out instead", the error is shown after all. It is also shown, as it comes, where there is no such dialog: without an `AuthGuard` page, with `expiredDialog={null}` or with a dialog of your own. `<SessionExpiredDialog title=… description=… />` counts as the library's. With a dialog of your own the errors stay as before, and no message follows. An `onError`, a `catch` around `mutateAsync` and a plain `useMutation` still get the error, so a message that you keep from them stays;
- starts afresh when another user signs in, however that is found out: what was loaded for the first one is dropped and fetched again, `AuthGuard` builds its page anew, so no dialog or draft stays, a question of `useConfirm` is answered with no, and toasts are taken away. A question for the password that is still open is cancelled, so its change is not repeated. A change that was already sent reports how it ended only to [who sent it](#notices-are-for-who-sent-the-request). The same user notices nothing after a new sign-in or a new password. State that you keep outside `AuthGuard` is yours to reset, for example with `key={useAuth().me?.user?.id}`;
- makes a change only for the user who asked for it, within [these limits](#a-change-and-who-asked-for-it). It tells the client whom the page shows. When another user is signed in by then, a refused change is not repeated, and a change that waited, while offline or for the password, is not made. It fails with the `ApiError` code `user_changed` and the page starts afresh;
- asks who is signed in when the browser brings a page back from its back/forward cache.

`reauthDialog` and `expiredDialog` replace the dialogs; `null` leaves them out. With `expiredDialog={null}` no page is held: an ended session leads to the sign-in page, and what was typed is lost. This is the simple way to keep the sign-in page. `false` counts as `null`. For a banner of your own that reads `useAuth().expired`, give `expiredDialog={<></>}`, which holds the page without a dialog. With two-factor sign-in the page stays through the code in `SessionExpiredDialog`, and in a dialog given as `expiredDialog` that has a `LoginForm` mounted inside it from the password to the code; any other, also a `<></>` or one that draws the steps itself, leaves for the sign-in page, which asks for the code. A dialog of your own goes on to the code by itself, when the password was given in another tab, only if its `useLoginForm` is without `fresh`: with it, the form stays at the password step. A way to sign in that you add there and that stays on the page, such as a passkey that ends in `useAuth().store(me)`, keeps what was typed.

### A change and who asked for it

This covers the changes of the `ApiProvider`'s client, the files of `useUploads` and `useFileUpload`, and every mutation of the query client that is still pending when the user changes, whether `useAppMutation` or `useMutation` made it: it is not tried again, whatever its `retry` says. It can use up its retries, without sending anything, before it reports the failure.

It does not cover:

- a function that sends several requests: each is checked for who is signed in when it starts, so the later ones can be made for the next user;
- a client that `AuthProvider` does not have, such as a second `createClient`, and an application without `AuthProvider`;
- a refused CSRF token when the server's answer at `csrfPath` has no `user.id`, or when the adapter never gives that ID to `setCSRFToken`: the change is repeated with the new token. See [other servers](#other-servers);
- a change that was already sent: it may still be made. Only its [notices](#notices-are-for-who-sent-the-request) are left out;
- a rollback of your own: the `onError` of a plain `useMutation` with an optimistic update still runs when the change is refused, and can put data of the user before back into the cache. Invalidate the query in `onSettled`;
- a mutation that was saved to storage and is resumed in a page loaded for another user: the page sees no change of user, so it is sent.

A `Reauth` of your own, from `createReauth`, has `cancel()`: it gives up the open question, and no change started before is repeated.

### Notices are for who sent the request

A notice is shown only to the person who sent the request. When the answer comes and somebody else or nobody is signed in in the tab:

- `useAppMutation`, and so the library's pages and dialogs, announces neither success nor failure, calls no `onSuccess` or `onError` (also not those given to `mutate` or `mutateAsync`) and has no result and no `error`. After a success what you named in `invalidate` is still loaded again. An `onSettled` given to `mutate` or `mutateAsync` still runs, with neither data nor error, so that it can end a busy state. Do not take that for a success;
- `mutateAsync` fails with the `ApiError` code `sender_gone`, **also when the change was made**. Its `status` is 0, as for `network_error`: it does not come from the server. Show nothing for it in a `catch`. The `onError` of a `MutationCache` of yours gets it too, and no `retry` sends such a change again;
- the "Change" actions of users, webhooks and credentials open nothing, `useUploads` and `useFileUpload` do not call `onDone`, and `client.download` saves no file.

While the session dialog is over the page, it is not known yet who goes on, so an answer waits and the change stays pending. When the same person signs in again, there or in another tab, everything goes on as if the answer had just come: the notice, the new secret, the saved form, the file. When somebody else signs in, with "Sign out instead" and when the guard's page is left, it is as above. An `expiredDialog` of your own holds answers in the same way.

A request that is sent while somebody is asked to sign in, such as the sign-in of a dialog of your own or a save that the page makes by itself behind the dialog, does not wait: the sign-in would wait for its own answer. It is answered as it comes, also with its failure. Only when somebody else has signed in by then, or with "Sign out instead", it is as above.

It is the same person after a new password or a renewed session, and when they left the page or signed in again before the answer. Requests sent from the sign-in page while nobody is signed in, such as signing in, and applications without `AuthProvider` behave as before. A change that the client did not make for somebody else still says so and still calls `onError`, as above, and a request that the session dialog takes over is handled as described before it.

A change that itself switches or ends the session, such as acting as another user, deleting one's own account, or a sign-in of your own where another account may sign in, must switch it in `onSuccess`: not in `mutationFn`, for example with `auth.store(me)`, and not by naming `['session']` in `invalidate`. Otherwise the new session looks the same as one that somebody else started in another tab, so nothing is announced and `onSuccess` is not called. Calling `signOut()` in `mutationFn` still works. Load the session in `onSuccess`, which runs after that check:

```tsx
const actAs = useAppMutation({
  mutationFn: (id: string) => client.request(`/users/${id}/act-as`, { method: 'POST' }),
  onSuccess: async () => {
    await queryClient.invalidateQueries({ queryKey: ['session'] })
    announce('You act for somebody else now.', 'success')
  },
})
```

For a notice of your own, around a plain request or a `useMutation`, use `useSender`. Call what it returns as you send, and ask the function you get back when the answer is here:

```tsx
import { useClient, useSender } from '@aurimasniekis/ts-x-ui/api'
import { Button } from '@aurimasniekis/ts-x-ui/components'
import { announce } from '@aurimasniekis/ts-x-ui/notifications'

function SendReport() {
  const client = useClient()
  const sender = useSender()
  const send = async () => {
    const stillThere = sender()
    await client.request('/reports', { method: 'POST' })
    if (stillThere()) announce('The report was sent.', 'success')
  }
  return <Button onClick={() => void send()}>Send the report</Button>
}
```

Ask it for the failure too, and before anything else an answer does, such as opening a dialog or showing a secret. Two mistakes are easy: calling `sender()` only after the `await`, which remembers whoever is there by then, and `if (sender())`, which is always true because it gives a function. It does not wait: while the session dialog is open it can say no although the same person is about to sign in again. Use `useAppMutation` where the answer must not be lost.

`useAuth()` has `status` (`loading`, `error`, `signed-out`, `second-factor`, `signed-in`), `me`, `server`, `signOut()` and the adapter.

## Guards

```tsx
<AuthGuard>…</AuthGuard> // others go to /sign-in?next=…
<AuthGuard permission="users:manage" feature="users" forbidden={<NotYours />}>…</AuthGuard>
```

Another user starts a guard's page afresh.

With a guard of your own, put `AuthGuard` inside it to keep the dialog.

A guard is for people, not for security: the server decides again on every request. `safeNext(next)` turns any address that leaves the origin into `/`. Use it wherever `next` comes from the address.

## The sign-in page

```tsx
<LoginPage
  next={search.next}
  ssoError={search.sso_error}
  logo={<Logo />}
  background={<Aurora />}
  left={<ProductTour />}
  extraProviders={[{ id: 'passkey', label: 'a passkey', onSelect: signInWithPasskey }]}
  fields={<Input name="tenant" aria-label="Tenant" />}
/>
```

- Named inputs in `fields` go to the adapter's `signIn(values)`. The default adapter sends only username and password, so give one that uses the others.
- `parts`, `classNames` and the theme change the look, as with every component.
- For a form of your own, `useLoginForm({ next, onDone })` has the steps, errors and requests without any look. It starts at the code when only the second factor is owed, also over a page that is held behind a dialog; with `fresh` it starts with the password whatever the session says. Without it, a form at the password step also goes on to the code when the session is read again and the password was given elsewhere, also after "Start over". Over a held page that happens when somebody comes back from another tab. `onDone` gets the session of who signed in: check that it is the same user before you send something from the page before. `PasswordStep`, `TwoFactorForm`, `RecoveryCodeForm` and `ProviderButtons` draw its parts.

`BootstrapPage` makes the first administrator with the one-time token the server printed. Put it at `/setup`.

## Other servers

```tsx
const adapter = useMemo(() => ({
  ...goxAuth(client),
  signIn: (values) => client.request<Me>('/login', { method: 'POST', body: values }),
}), [client])

<AuthProvider adapter={adapter}>
```

Leave out `info`, `setup` and `completeSetup` when the server does not have them. Keep the adapter stable.

An adapter of your own names whose the CSRF token is: `client.setCSRFToken(me.csrf_token, me.user?.id)`, with the same ID as `me.user.id` and as the `user.id` that the client reads at `csrfPath`. Without the ID, a change that the server refuses for its token is repeated whoever is signed in by then.

The client knows that a session was renewed in another tab by its new CSRF token. With a server that keeps the token, a request that was refused because of such a renewal counts as an ended session. A renewal in the same tab is known either way.

An adapter that spreads `goxAuth` keeps the `user.id` of `/auth/me`, because `goxAuth` names the token with it. With another ID, the first change after every new token is refused for the same user.

## The user's own pages

`AccountPage` (sections `profile`, `permissions`) and `SecurityPage` (sections `singleSignOn`, `password`, `twoFactor`, `sessions`) are made from `ProfileCard`, `MyPermissions`, `SingleSignOn`, `PasswordForm`, `TwoFactorSettings` and `SessionsList`. How to change them is in [settings.md](settings.md). Recovery codes and authenticator secrets are shown once and are not kept in the query cache.

`UserMenu` takes `items`, which gets its groups and returns yours:

```tsx
<UserMenu items={(own) => [[{ id: 'billing', label: 'Billing', to: '/billing' }], ...own]} />
```
