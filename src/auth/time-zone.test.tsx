import type * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { AuditDetail } from '../audit/index.js'
import { TimeZoneProvider, useTimeFormat } from '../index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { AuthProvider, goxAuth, useAuth, type Me, type ServerInfo } from './index.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

const ada: Me = { authenticated: true, limited: false, user: { id: 'u1', username: 'ada', name: 'Ada' }, roles: [], permissions: [], two_factor_enabled: false, has_password: true, csrf_token: 'c', providers: [] }

function Times() {
  const { formatDateTime } = useTimeFormat()
  const { server } = useAuth()
  return (
    <>
      <p>{server ? 'answered' : 'waiting'}</p>
      <p data-testid="times">{['2026-03-29T00:30:00Z', '2026-03-29T01:30:00Z'].map(formatDateTime).join(' | ')}</p>
    </>
  )
}
const vilnius = '29 Mar 2026, 02:30:00 | 29 Mar 2026, 04:30:00'
const newYork = '28 Mar 2026, 20:30:00 | 28 Mar 2026, 21:30:00'
const utc = '29 Mar 2026, 00:30:00 | 29 Mar 2026, 01:30:00'

/** Renders with a server that says its zone when `answer` is called. */
function setup(ui: React.ReactNode, around: (children: React.ReactNode) => React.ReactNode = (c) => c) {
  const client = createClient()
  const info = Promise.withResolvers<ServerInfo>()
  const asked = vi.fn(() => info.promise)
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ApiProvider client={client}>
        <NavigationProvider adapter={browserNavigation}>{around(<AuthProvider adapter={{ ...goxAuth(client), me: async () => ada, info: asked }}>{ui}</AuthProvider>)}</NavigationProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return async (timezone?: string) => {
    await waitFor(() => expect(asked).toHaveBeenCalled())
    await act(async () => info.resolve({ name: 'Starter', version: '1', timezone, features: {} }))
    await screen.findByText('answered')
  }
}

it('shows times in the zone of the server once it says it', async () => {
  const answer = setup(<Times />)
  expect(screen.getByTestId('times')).toHaveTextContent(newYork)
  await answer('Europe/Vilnius')
  expect(screen.getByTestId('times')).toHaveTextContent(vilnius)
})

it.each([undefined, '', 'Mars/Olympus'])('stays in the zone of the browser when the server says %s', async (zone) => {
  await setup(<Times />)(zone)
  expect(screen.getByTestId('times')).toHaveTextContent(newYork)
})

it.each([
  ['outside', 'UTC', utc],
  ['inside', 'UTC', utc],
  ['outside', '', newYork],
  ['outside', undefined, vilnius],
  // Refused by the types, but usual in JSON.
  ['outside', null as unknown as undefined, vilnius],
])('lets the application decide from %s with %s', async (where, zone, want) => {
  const own = (c: React.ReactNode) => <TimeZoneProvider timeZone={zone}>{c}</TimeZoneProvider>
  await (where === 'outside' ? setup(<Times />, own) : setup(own(<Times />)))('Europe/Vilnius')
  expect(screen.getByTestId('times')).toHaveTextContent(want)
})

it('keeps a zone of the application through a provider without one', async () => {
  const own = (c: React.ReactNode) => (
    <TimeZoneProvider timeZone="UTC">
      <TimeZoneProvider timeZone={undefined}>{c}</TimeZoneProvider>
    </TimeZoneProvider>
  )
  await setup(<Times />, own)('Europe/Vilnius')
  expect(screen.getByTestId('times')).toHaveTextContent(utc)
})

it('reaches a page of the library', async () => {
  const event = { id: 'e1', seq: 1, time: '2026-03-29T01:30:00Z', action: 'user.create', outcome: 'success' } as React.ComponentProps<typeof AuditDetail>['event']
  await setup(<><Times /><AuditDetail event={event} /></>)('Europe/Vilnius')
  expect(screen.getByText(/^29 Mar 2026, 04:30:00 (EEST|GMT\+3) \(Europe\/Vilnius\)$/)).toBeInTheDocument()
})
