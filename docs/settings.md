# Settings

`@aurimasniekis/ts-x-ui/settings` has the frame, the forms and a few pages. The pages of the modules are entries of their own: `users`, `tokens`, `audit`, `storage`, `jobs`, and those in [integrations.md](integrations.md).

## The list of pages

```tsx
export const settings = createSettingsRegistry({
  groups: [{ id: 'you', label: 'You' }, { id: 'system', label: 'System' }],
  pages: [
    { id: 'account', to: '/settings/account', label: 'Account', group: 'you', icon: User },
    { id: 'storage', to: '/settings/storage', label: 'Storage', group: 'system', permission: 'storage:read', feature: 'storage', keywords: ['disk'] },
  ],
})
```

A registry never changes; every method returns a new one: `add(page, { before | after })`, `remove(...ids)`, `replace(id, change)`, `reorder(ids)`, `group(id, label)`, `reorderGroups(ids)`. `visible(access)` is what somebody may open.

Give the registry to the shell, `<AppShell settings={settings}>`, and ⌘K finds every page somebody may open. With `sections: ['Usage', 'Clean up storage']` on a page it finds those too and scrolls to them. A `SettingsSection` with a text title has an address of its own, such as `/settings/storage#clean-up-storage`; a section can also be an object with `keywords`, `id`, `permission` or `feature`.

`<SettingsLayout registry={settings}>{outlet}</SettingsLayout>` draws the navigation. On phones `/settings` is the list and every page links back to it.

## Changing a built-in page

Every page takes `title`, `description`, `actions`, `before`, `after`, and `sections` by name. An element replaces a section, a function wraps it, `null` leaves it out. `children` replace all of them.

```tsx
<StoragePage
  title="Disk"
  sections={{ usage: (own) => <>{own}<Forecast /></> }}
/>
```

The sections are exported too, so a page of your own can use some of them. To replace "Clean up storage" with your own confirmation and more actions:

```tsx
<StoragePage
  renderCleanup={(o) => <MyCleanup {...o} />}
  categoryActions={(category, own) => <><ExportButton category={category} />{own}</>}
/>

function MyCleanup({ category, onClose }: CleanupDialogProps) {
  const { preview, run } = useCleanup(category)
  // preview.mutate(days) only counts; run.mutate(days) removes
}
```

`run` fetches the storage report again when it ends, also when it failed: a cleanup that stopped halfway has removed something. `CleanupDialog` then drops its count, which may be wrong by now, and asks for a new one.

`CleanupDialog` itself takes `children` and `confirmed`, for one more question before the removal. It always counts first, and another age needs another count.

| Page | Sections |
| --- | --- |
| `AppearancePage` | `theme`, `mode`, `density` |
| `GeneralPage` | `form` (add fields with `fields`) |
| `HealthPage`, `AboutPage` | `overview`, `checks`; `version` |
| `UsersPage`, `RolesPage` | `users`; `roles`, `permissions` |
| `TokensPage` | `tokens` |
| `AuditPage` | `events` |
| `StoragePage`, `RetentionPage` | `usage`, `categories`; `rules` |
| `JobsPage` | `jobs` |

"Change" in the lists of users and webhooks loads the record and then opens its dialog. The row says that it is loading, and only the latest wish counts: another row action or dialog, or leaving the page, drops the load.

`UserDialog`, `UserForm` and `WebhookDialog` keep the record they were opened for, with its version, also when yours passes on a newer one; another record starts them again. A `UserForm` that stays after it saved takes the newer version you pass on then, unless something was typed since the save was sent. If something was typed before that version was there, the next save is refused and the form has to be opened again. `onSaved` and `onClose` are not called once the form is gone before its save was answered.

Tables take `columns={(own) => …}` and `rowActions={(row, own) => …}`.

`UsersPage` needs an `AuthProvider`: nobody can disable or delete their own account there.

## API tokens when access ends

The users page says what happens to the API tokens of an account. By default the server holds them back while the account is disabled, and they work again once it is enabled. A server that revokes them for good when an administrator disables an account, sets a new password for it or turns off its two-factor sign-in says so with `keeps_api_tokens: false`, in the `features` of `GET /features` or on the provider:

```tsx
<AuthProvider features={{ keeps_api_tokens: false }}>…</AuthProvider>
```

An application whose server always revokes sets it on the provider too, so that it also holds when `GET /features` fails.

The three dialogs, and the switch "May sign in" of `UserDialog`, then say that the tokens are revoked. This changes only the texts: the server does the revoking.

## Webhooks when access ends

A server may turn off the webhooks that an account added when an administrator disables or deletes it. Enabling the account does not turn them on again. It says so with `stops_webhooks: true`, in the `features` of `GET /features` or on the provider. Unlike a module, a name that is missing counts as off. `useFeature('stops_webhooks')` is true when the server says nothing, so do not use it to ask this.

```tsx
<AuthProvider features={{ stops_webhooks: true }}>…</AuthProvider>
```

An application whose server always does sets it on the provider, so that it also holds when `GET /features` fails. The questions for "Disable" and "Delete", and the switch "May sign in" of `UserDialog`, then say it. This changes only the texts: the server turns the webhooks off. What the webhook list shows of it is in [Integrations](integrations.md).

## A section of your own

```tsx
function MailPage() {
  const settings = useSettings<Mail>('mail') // GET and PUT /settings/mail
  return (
    <SettingsPage title="Mail">
      <SectionForm settings={settings} noun="The mail settings" secrets={['password']} managed={{ host: 'Set by APP_MAIL_HOST' }}>
        <SettingsSection title="Server">
          <SettingsTextField name="host" label="Host" />
          <SettingsNumberField name="port" label="Port" />
          <SettingsSecretField name="password" label="Password" />
        </SettingsSection>
      </SectionForm>
    </SettingsPage>
  )
}
```

- **Versions.** A save names the version it was based on (`If-Match`). When somebody else saved first, nothing is overwritten: the form says so and offers to reload.
- **Secrets.** The server answers `has_password`, never the password. The form sends `password` only for a new, non-empty value and `clear_password: true` only after "Remove". An untouched or empty field sends neither, so the stored secret stays.
- **Errors.** Problems the server names (`body.host`) appear at their fields. `fields` maps names that differ.
- **Managed fields** are shown with the reason and cannot be changed.
- **Leaving.** With changes, `useBlocker` holds navigation back. Without it the browser asks before the page is closed; moving inside the application is then not held back.

Another resource (`queryKey`) starts the form again, and placeholder data counts as still loading. `SettingsField` puts any control into the form; `useSectionForm()` has the draft for anything else.

A problem of a value that nothing shows, from the server or from `validate`, is said above the form as `name: message`. A control of your own that reads `errors` counts as showing one while the message itself is in the form; put it in a `SettingsField` if you translate or rephrase it.

## Audit log

Say how your events look; a more exact key wins, and what it leaves out comes from the wider ones:

```tsx
<AuditRenderersProvider renderers={{
  'printer.pause': { label: 'Paused a printer', icon: Pause },
  'printer.*': { details: (e) => <PrinterChange event={e} /> },
  'target:printer': { target: (e) => <NavLink to={`/printers/${e.target?.id}`}>{e.target?.name}</NavLink> },
}}>
```

Providers inside each other add up; `replace` starts afresh. `AuditPage` starts with the filters in the address (`?actor_id=…`); `filters` and `onFiltersChange` keep them there.

## Retention

`RetentionPage` edits the section `retention`. Add rules of your own: `rules={[...retentionRules, { name: 'print_days', label: 'Print history' }]}`. The server needs the field too. `0` keeps forever.
