# Integrations

Pages for what connects a server to others. They work like the pages in [settings.md](settings.md): `sections` changes them, and their parts are exported.

| Entry | Page | Sections | Server |
| --- | --- | --- | --- |
| `mcp` | `McpPage` | `connect`, `settings`, `activity` | `/mcp-tools`, `/mcp-activity`, `/settings/mcp` |
| `pulse` | `PulsePage` | `connection`, `settings` | `/pulse/status`, `/pulse/test`, `/pulse/events/{id}/give-up`, `/settings/pulse` |
| `webhooks` | `WebhooksPage` | `webhooks`, `deliveries`, `policy`, `format` | `/webhooks`, `/webhook-deliveries`, `/event-types`, `/settings/webhooks` |
| `terralink` | `TerraLinkPage` | `connect`, `resources`, `dataSources` | `/terralink` |
| `credentials` | none, `CredentialList` | | yours |

**MCP.** `endpoint` is `/mcp` of the page's origin unless you say otherwise, and `name` is what clients call the server. The snippets hold a placeholder for the token. The settings limit all clients, below what their token may do.

**Pulse.** The credentials file is never shown again; an untouched field keeps it.

Events leave in order, so one that Pulse keeps refusing holds back all later ones. The server may name it in the status:

```ts
refused?: { id: string; subject: string; error: string; since: string }
```

It is the event at the head of the queue that Pulse refuses while connected, and it is counted in `pending`. `since` is when the refusing began. The connection section then shows it, and people with `settings:manage` can give it up after a question. A server that sends no `refused` needs nothing more.

`POST /pulse/events/{id}/give-up` drops that one event: it is not sent to Pulse, it is counted in `dead` ("Given up"), and Pulse then gets the events behind it, in order. It answers with the new status. It answers 404 or 409 when that event is no longer the one that waits, for example because it was sent meanwhile; the page says so and loads the status again.

**Webhooks.** The signing secret is shown once, after creating a webhook or replacing its secret. Give `header="Starter"` (what the server's delivery headers start with) to explain the format to those who write a receiver.

Two fields of a webhook are optional, and the list shows nothing of one the server leaves out:

```ts
created_by?: { id: string; name: string } | null // who added it; null: unknown
disabled_reason?: string // account_disabled or account_deleted
```

The list says who added a webhook. If one is off for one of these two reasons, the list says that too. Another reason is ignored. A server that turns webhooks off with the account can also [say so in the questions about the account](settings.md#webhooks-when-access-ends).

**TerraLink.** The example reads the token from a variable. `config` replaces the example. Each resource opens to its attributes, an example and the import command, as far as `/terralink` describes them; `TerraLinkSchema` shows one type anywhere else.

## Credentials

A list and a form for stored credentials, made from descriptions of the providers. The template's server has no such endpoint; `restCredentials` says in its comment what it expects.

```tsx
const providers: CredentialProvider[] = [
  {
    id: 'smtp',
    label: 'Mail server',
    icon: Mail,
    fields: [
      { name: 'host', label: 'Host', required: true },
      { name: 'password', label: 'Password', type: 'secret', required: true },
    ],
  },
]
const source = useMemo(() => restCredentials(client, '/credentials', ['test', 'delete']), [client])

<CredentialList source={source} providers={providers} canManage={useCan('credentials:manage')} />
```

A `CredentialSource` is a few functions, so credentials may come from anywhere. The actions test, rotate, disable and delete are offered when the source has them; `test: false` or `rotate: false` on a provider takes them away for it. `CredentialDialog` and `CredentialForm` keep the credential they were opened for, with its version, as the other [forms](settings.md#changing-a-built-in-page) do. Another source (`key`) starts them and `CredentialList` again. A `CredentialForm` that stays after its save takes a newer version only when nothing was typed since the save was sent. If something was typed before that version was there, the next save is refused and the form has to be opened again. `onSaved` is not called once the form is gone before the answer. Secrets follow the rule of [settings.md](settings.md): `has_password` comes back, and an untouched field sends nothing.
