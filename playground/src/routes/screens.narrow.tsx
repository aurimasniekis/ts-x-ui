import * as React from 'react'
import { Button, Card, CheckboxGroup, Field, Input, KVList, RadioGroup, TimeZoneNote } from '@aurimasniekis/ts-x-ui'
import { ApiProvider } from '@aurimasniekis/ts-x-ui/api'
import { AuthProvider, MyPermissions, ProfileCard } from '@aurimasniekis/ts-x-ui/auth'
import { Heatmap } from '@aurimasniekis/ts-x-ui/charts'
import { FormSection, SchemaForm } from '@aurimasniekis/ts-x-ui/forms'
import { DateInput, DateRangeInput, DateTimeInput, TimeInput } from '@aurimasniekis/ts-x-ui/inputs'
import { DashboardLayout, DetailLayout, Page } from '@aurimasniekis/ts-x-ui/layouts'
import { openShortcutsHelp, registerShortcut, ShortcutsHelp } from '@aurimasniekis/ts-x-ui/navigation'
import { AccessProvider } from '@aurimasniekis/ts-x-ui/permissions'
import { SettingsFields, ThemeSetting } from '@aurimasniekis/ts-x-ui/settings'
import { TerraLinkSchema } from '@aurimasniekis/ts-x-ui/terralink'
import { createTheme } from '@aurimasniekis/ts-x-ui/theme'
import { TokenDialog, TokenList } from '@aurimasniekis/ts-x-ui/tokens'
import { UserDialog } from '@aurimasniekis/ts-x-ui/users'
import { WebhookDialog, WebhookList } from '@aurimasniekis/ts-x-ui/webhooks'
import { createFileRoute } from '@tanstack/react-router'
import { mock, mockClient } from '../mock'

// A page for the browser tests: every layout with columns, filled with text that
// has nowhere to break. Nothing may get wider than what holds it.
const long = 'unbroken'.repeat(12)

const access = {
  roles: [{ id: 'admin', label: long, description: long }],
  permissions: [{ id: 'items:read', label: long }],
}
mock('GET /access', () => access)
mock('GET /auth/me', () => ({ authenticated: true, limited: false, user: { id: '1', username: long, name: long }, roles: ['admin'], permissions: [{ object: 'items', action: 'read' }], two_factor_enabled: false, has_password: true, csrf_token: 'demo' }))
mock('GET /auth/tokens', () => [{ id: '1', name: long, hint: 'a1b2', permissions: null, created_at: '2026-01-01T00:00:00Z', expires_at: null, last_used_at: null }])
// An address of 200 characters, a short one, and many event types.
const webhook = { enabled: true, event_types: ['user.created'], timeout_seconds: 10, max_attempts: 8, last_status: 'ok', last_delivery_at: '2026-01-06T09:00:00Z', secret_hint: 'a1b2', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
const address = 'https://example.com/hooks/'
mock('GET /webhooks', () => ({ items: [{ ...webhook, id: 'long', name: 'Long address', url: address + 'a'.repeat(200 - address.length) }, { ...webhook, id: 'short', name: 'Short address', url: address + 'short' }, { ...webhook, id: 'many', name: 'Many events', url: address + 'many', event_types: Array.from({ length: 20 }, (_, i) => `user.changed_${i + 1}`) }] }))
mock('GET /event-types', () => ({ items: [{ name: `${long}.created`, description: long }] }))

type Show = 'layouts' | 'spacing' | 'fields' | 'settings' | 'user' | 'token' | 'webhook' | 'webhooks' | 'shortcuts' | 'heatmap' | 'note'

export const Route = createFileRoute('/screens/narrow')({
  validateSearch: (s: Record<string, unknown>): { show?: Show } => ({ show: s.show as Show | undefined }),
  component: function Narrow() {
    const { show = 'layouts' } = Route.useSearch()
    return (
      <ApiProvider client={mockClient}>
        <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
          <AuthProvider>
            {show === 'layouts' && <Layouts />}
            {show === 'spacing' && <Spacing />}
            {show === 'fields' && <Fields />}
            {show === 'settings' && <Settings />}
            {show === 'user' && <UserDialog onClose={() => {}} />}
            {show === 'token' && <TokenDialog onClose={() => {}} />}
            {show === 'webhook' && <WebhookDialog onClose={() => {}} onCreated={() => {}} />}
            {show === 'webhooks' && <Webhooks />}
            {show === 'shortcuts' && <Shortcuts />}
            {show === 'heatmap' && <Heatmaps />}
            {show === 'note' && <Note />}
          </AuthProvider>
        </AccessProvider>
      </ApiProvider>
    )
  },
})

const Text = ({ title }: { title: string }) => (
  <Card title={title}>
    <p className="truncate">{long}</p>
  </Card>
)

function Layouts() {
  return (
    <>
      <DetailLayout header={<Page.Header title="Detail" />} aside={<Text title="Aside" />}>
        <Text title="Content" />
      </DetailLayout>
      <DashboardLayout header={<Page.Header title="Dashboard" />} metrics={<Text title="Metric" />}>
        <Text title="One" />
        <Text title="Two" />
      </DashboardLayout>
    </>
  )
}

/** The space between the children of a detail page: a wrapper, a loose button, sections and cards. */
function Spacing() {
  return (
    <DetailLayout header={<Page.Header title="Spacing" />}>
      <div className="mx-auto max-w-lg">
        <Card title="Centred">
          <p>Inside one wrapper.</p>
        </Card>
      </div>
      <Button>Loose</Button>
      <Page.Section title="First section">
        <p>Text.</p>
      </Page.Section>
      <Page.Section title="Second section">
        <p>Text.</p>
      </Page.Section>
      <Card title="Card one" data-testid="card-one">
        <p>Text.</p>
      </Card>
      <Card title="Card two" data-testid="card-two">
        <p>Text.</p>
      </Card>
    </DetailLayout>
  )
}

function Fields() {
  const [when, setWhen] = React.useState<string>()
  const none = () => {}
  return (
    <Page>
      <Card title="Dates and times">
        <div className="flex flex-col gap-(--space-form)">
          <Field label="Date">{(f) => <DateInput {...f} value={undefined} onValueChange={none} />}</Field>
          <Field label="Time">{(f) => <TimeInput {...f} value={undefined} onValueChange={none} />}</Field>
          <Field label="Date and time">{(f) => <DateTimeInput {...f} value={when} onValueChange={setWhen} />}</Field>
          <Field label="In another zone">{(f) => <DateTimeInput {...f} timeZone="Pacific/Auckland" value={when} onValueChange={setWhen} />}</Field>
          <Field label="Small">{(f) => <DateTimeInput {...f} inputSize="sm" value={when} onValueChange={setWhen} />}</Field>
          <Field label="Large">{(f) => <DateTimeInput {...f} inputSize="lg" value={when} onValueChange={setWhen} />}</Field>
          <Field label="Week">{(f) => <Input {...f} type="week" />}</Field>
          <Field label="Month">{(f) => <Input {...f} type="month" />}</Field>
          <DateRangeInput value={{}} onValueChange={none} />
        </div>
      </Card>
    </Page>
  )
}

function Settings() {
  const options = [{ value: 'a', label: long, description: long }, { value: 'b', label: 'Short' }]
  return (
    <Page>
      <Card title="Groups">
        <div className="flex flex-col gap-(--space-form)">
          <RadioGroup label="One" cards value="a" onValueChange={() => {}} options={options} />
          <CheckboxGroup label="Several" value={[]} onValueChange={() => {}} options={options} />
          <Field label="Beside" orientation="horizontal" hint={long}>{(f) => <Input {...f} />}</Field>
          <SettingsFields>
            <Field label="First" hint={long}>{(f) => <Input {...f} />}</Field>
            <Field label="Second">{(f) => <Input {...f} />}</Field>
          </SettingsFields>
          <FormSection title="Section" columns={2}>
            <Field label="First" error={long}>{(f) => <Input {...f} />}</Field>
          </FormSection>
          <SchemaForm schema={{ type: 'object', 'x-columns': 2, properties: { first: { type: 'string', title: 'First', description: long }, second: { type: 'string', title: 'Second' } } }} value={{}} onChange={() => {}} />
          <KVList items={[{ label: long, value: long }]} />
        </div>
      </Card>
      <ProfileCard />
      <MyPermissions />
      <TokenList />
      <ThemeSetting themes={[{ label: long, description: long, theme: createTheme({ name: 'long' }) }]} onChange={() => {}} />
      <TerraLinkSchema type={{ name: 'tl_demo', summary: long, attributes: [{ name: long, type: 'string', required: true, description: long }] }} />
    </Page>
  )
}

// A name of a row that no phone is wide enough for, with and without places to break.
const names = ['Mon', 'unbroken'.repeat(12), 'a long name of a row '.repeat(5).trim()]

function Heatmaps() {
  return (
    <Page>
      <Card title="Load">
        <Heatmap label="Load by name" rows={names} columns={Array.from({ length: 24 }, (_, i) => String(i))} labelEvery={6} values={names.map((_, r) => Array.from({ length: 24 }, (_, c) => r + c))} />
      </Card>
    </Page>
  )
}

/** A place narrower than the name of the zone. */
function Note() {
  return (
    <div className="w-35">
      <TimeZoneNote timeZone="America/Argentina/ComodRivadavia" />
    </div>
  )
}

function Webhooks() {
  return (
    <Page>
      {/* With the right to change them, so that each row has its menu. */}
      <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
        <WebhookList />
      </AccessProvider>
    </Page>
  )
}

function Shortcuts() {
  React.useEffect(() => {
    const off = registerShortcut('mod+j', () => {}, { description: long, scope: 'General' })
    openShortcutsHelp()
    return off
  }, [])
  return <ShortcutsHelp />
}
