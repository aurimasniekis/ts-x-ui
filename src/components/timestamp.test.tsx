import * as React from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiProvider, createClient, createQueryClient } from '../api/index.js'
import { AuditFilterBar } from '../audit/index.js'
import { AuthProvider, goxAuth, SessionsList, SingleSignOn } from '../auth/index.js'
import { AgendaView, MiniMonth, MonthView, useCalendar, WeekView, type CalendarEvent } from '../calendar/index.js'
import { addDays } from '../calendar/time.js'
import { CredentialList, restCredentials } from '../credentials/index.js'
import { ActivityFeed } from '../feed/index.js'
import { TimeZoneNote, TimeZoneProvider, Timestamp, type TimestampProps } from '../index.js'
import { CronInput } from '../inputs/index.js'
import { browserNavigation, NavigationProvider } from '../navigation/adapter.js'
import { ConfirmProvider, toast, Toaster, useConfirm } from '../notifications/index.js'
import { AccessProvider } from '../permissions/index.js'
import { cells } from '../tables/index.js'
import { LogViewer, VersionBadge } from '../technical/index.js'
import { TokenDialog, TokenList } from '../tokens/index.js'
import { UsersTable } from '../users/index.js'
import { WebhookDetail, type Webhook } from '../webhooks/index.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

// The 29th in New York is still the 28th: a time in the zone of the browser gives another day.
const at = '2026-03-29T00:30:00Z'

const vilnius = (ui: React.ReactNode) => <TimeZoneProvider timeZone="Europe/Vilnius">{ui}</TimeZoneProvider>
const times = () => [...document.querySelectorAll('time')].map((t) => t.textContent)

/** Renders with an API that answers by path. */
function withApi(ui: React.ReactNode, routes: Record<string, unknown>) {
  const client = createClient({
    fetch: async (input) => {
      const path = String(input).replace('/api/v1', '').split('?')[0]!
      return new Response(JSON.stringify(routes[path] ?? {}), { headers: { 'Content-Type': 'application/json' } })
    },
  })
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ApiProvider client={client}>
        <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
          <NavigationProvider adapter={browserNavigation}>{vilnius(ui)}</NavigationProvider>
        </AccessProvider>
      </ApiProvider>
    </QueryClientProvider>,
  )
  return { client, user: userEvent.setup() }
}

describe('Timestamp', () => {
  it.each([
    ['2026-03-29T00:30:00Z', '29 Mar 2026', '29 Mar 2026, 02:30:00', '02:30:00'],
    ['2026-03-29T01:30:00Z', '29 Mar 2026', '29 Mar 2026, 04:30:00', '04:30:00'],
    ['2026-10-24T21:30:00Z', '25 Oct 2026', '25 Oct 2026, 00:30:00', '00:30:00'],
    ['2026-10-25T01:30:00Z', '25 Oct 2026', '25 Oct 2026, 03:30:00', '03:30:00'],
  ])('writes %s in the zone around it, over both changes of summer time', (value, date, dateTime, time) => {
    render(
      vilnius(
        <>
          <Timestamp value={value} format="date" />
          <Timestamp value={value} />
          <Timestamp value={value} format="time" />
        </>,
      ),
    )
    expect(times()).toEqual([date, dateTime, time])
  })

  it('has the exact time and the zone in a tooltip', async () => {
    render(vilnius(<Timestamp value={at} format="date" />))
    const time = screen.getByText('29 Mar 2026')
    expect(time).toHaveAttribute('datetime', at)
    await userEvent.hover(time)
    expect((await screen.findByRole('tooltip')).textContent).toMatch(/^29 Mar 2026, 02:30:00 (EET|GMT\+2) \(Europe\/Vilnius\)$/)
  })

  it.each([undefined, 'America/New_York', 'US/Eastern'])('adds nothing when the zone is %s, which is the browser’s', async (timeZone) => {
    render(<Timestamp value={at} timeZone={timeZone} />)
    const time = screen.getByText('28 Mar 2026, 20:30:00')
    await userEvent.hover(time)
    await act(() => new Promise((done) => setTimeout(done, 600)))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('takes its own zone before the one around it, and takes null for no zone', () => {
    render(
      vilnius(
        <>
          <Timestamp value={at} timeZone="UTC" />
          <Timestamp value={at} timeZone={null as unknown as undefined} />
          <TimeZoneProvider timeZone={null as unknown as undefined}>
            <Timestamp value={at} />
          </TimeZoneProvider>
        </>,
      ),
    )
    expect(times()).toEqual(['29 Mar 2026, 00:30:00', '29 Mar 2026, 02:30:00', '29 Mar 2026, 02:30:00'])
  })

  it('keeps a day without a time', () => {
    const day = (value: string, format?: TimestampProps['format']) => <Timestamp value={value} format={format} />
    render(
      <TimeZoneProvider timeZone="America/Chicago">
        {day('2026-03-29', 'date')}
        {day('2026-03-29')}
      </TimeZoneProvider>,
    )
    expect(times()).toEqual(['29 Mar 2026', '29 Mar 2026'])
  })

  it('keeps a day without a time in the browser’s zone, west of UTC, also in the cells of a table', async () => {
    const row = { day: '2026-11-15' }
    render(
      <>
        <Timestamp value={row.day} />
        <Timestamp value={row.day} format="date" />
        {cells.date((r: typeof row) => r.day)(row)}
        {cells.dateTime((r: typeof row) => r.day)(row)}
      </>,
    )
    expect(times()).toEqual(Array(4).fill('15 Nov 2026'))
    await userEvent.hover(screen.getAllByText('15 Nov 2026')[0]!)
    await act(() => new Promise((done) => setTimeout(done, 600)))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it.each([null, undefined, '', 'soon', new Date('soon'), Number.NaN])('writes a dash for no time: %s', (value) => {
    render(vilnius(<Timestamp value={value} />))
    expect(document.body).toHaveTextContent('–')
    expect(document.querySelector('time')).toBeNull()
  })

  it.each(['Europe/Vilnius', undefined])('writes a dash for the time of day of a day, in %s', (timeZone) => {
    render(<Timestamp value="2026-03-29" format="time" timeZone={timeZone} />)
    expect(document.body.textContent).toBe('–')
    expect(document.querySelector('time')).toBeNull()
  })

  it('keeps children that write a day in another way', () => {
    render(
      vilnius(
        <Timestamp value="2026-03-29" format="time">
          all day
        </Timestamp>,
      ),
    )
    expect(times()).toEqual(['all day'])
  })
})

describe('TimeZoneNote', () => {
  it('names the zone around it, as text that needs no tooltip', () => {
    render(vilnius(<TimeZoneNote className="mt-2" data-testid="note" />))
    expect(screen.getByTestId('note')).toHaveTextContent(/^Times in Europe\/Vilnius$/)
    expect(screen.getByTestId('note')).toHaveClass('mt-2', 'text-muted')
  })

  it('takes its own zone before the one around it', () => {
    render(vilnius(<TimeZoneNote timeZone="UTC" />))
    expect(document.body.textContent).toBe('Times in UTC')
  })

  it.each([undefined, '', 'Mars/Olympus', 'America/New_York', 'US/Eastern'])('is nothing in the zone of the browser: %s', (timeZone) => {
    const { container } = render(
      <TimeZoneProvider timeZone={timeZone}>
        <TimeZoneNote />
      </TimeZoneProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('appears when the zone arrives', () => {
    const at = (timeZone?: string) => (
      <TimeZoneProvider timeZone={timeZone}>
        <TimeZoneNote />
      </TimeZoneProvider>
    )
    const { container, rerender } = render(at())
    expect(container).toBeEmptyDOMElement()
    rerender(at('Europe/Vilnius'))
    expect(container).toHaveTextContent('Times in Europe/Vilnius')
  })
})

describe('the lines copied from LogViewer', () => {
  const lines = [{ time: at, text: 'started' }]
  const copy = async (ui: React.ReactNode) => {
    const user = userEvent.setup()
    render(ui)
    await user.click(screen.getByRole('button', { name: 'Copy lines' }))
    return navigator.clipboard.readText()
  }

  it('name a zone that is not the browser’s', async () => {
    expect(await copy(vilnius(<LogViewer label="Output" lines={lines} />))).toMatch(/^29 Mar 2026, 02:30:00 (EET|GMT\+2) \(Europe\/Vilnius\) started$/)
  })

  it('name none in the zone of the browser', async () => {
    expect(await copy(<LogViewer label="Output" lines={lines} />)).toBe('28 Mar 2026, 20:30:00 started')
  })

  it('keep a format of the application', async () => {
    expect(await copy(vilnius(<LogViewer label="Output" lines={lines} formatTime={() => 'then'} />))).toBe('then started')
  })
})

describe('the library shows times in the zone around it', () => {
  // The virtual list of LogViewer needs a height, which jsdom does not have.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20)
  })
  afterEach(() => vi.restoreAllMocks())

  it('in the cells of a table', () => {
    const row = { at }
    render(
      vilnius(
        <>
          {cells.date<typeof row>((r) => r.at)(row)}
          {cells.dateTime<typeof row>((r) => r.at)(row)}
        </>,
      ),
    )
    expect(times()).toEqual(['29 Mar 2026', '29 Mar 2026, 02:30:00'])
  })

  it('in the activity feed and the log', async () => {
    render(
      vilnius(
        <>
          <ActivityFeed entries={[{ id: 1, kind: 'line', text: 'done', time: at }]} />
          <LogViewer label="Output" lines={[{ text: 'started', time: at }]} defaultFollow={false} />
        </>,
      ),
    )
    await screen.findByText('started')
    expect(times()).toEqual(['02:30:00', '29 Mar 2026, 02:30:00'])
  })

  it('in the tooltip of a version', async () => {
    render(vilnius(<VersionBadge version="1.0.0" builtAt={at} />))
    await userEvent.hover(screen.getByText('v1.0.0'))
    expect((await screen.findByRole('tooltip')).textContent).toMatch(/^built 29 Mar 2026, 02:30:00 (EET|GMT\+2) \(Europe\/Vilnius\)$/)
  })

  it('in the start of a period in the audit filters, and names the zone', () => {
    render(vilnius(<AuditFilterBar filters={{ since: at }} onChange={() => {}} />))
    expect(screen.getByRole('option', { name: /^Since 29 Mar 2026, 02:30:00 (EET|GMT\+2) \(Europe\/Vilnius\)$/ })).toBeInTheDocument()
  })

  it('in the sessions and linked accounts', async () => {
    const adapter = {
      ...goxAuth(createClient()),
      me: async () => ({ authenticated: false }) as never,
      sessions: async () => [{ id: 's', user_agent: '', created_at: at, last_seen_at: at, expires_at: at, current: true, method: 'password' }],
      identities: async () => [{ id: 'i', provider: 'sso', issuer: 'https://id.example.com', label: 'Work', linked_at: at }],
    }
    withApi(
      <AuthProvider adapter={{ ...adapter, info: undefined }}>
        <SessionsList />
        <SingleSignOn />
      </AuthProvider>,
      {},
    )
    expect((await screen.findByText(/^signed in/, { selector: 'span' })).textContent).toBe('signed in 29 Mar 2026, 02:30:00')
    expect((await screen.findByText(/^linked/)).textContent).toBe('linked 29 Mar 2026, 02:30:00')
  })

  it('in the users, tokens, credentials and a webhook', async () => {
    const auth = { ...goxAuth(createClient()), me: async () => ({ authenticated: false }) as never, info: undefined }
    const source = restCredentials(createClient({ fetch: async () => new Response(JSON.stringify({ items: [{ id: 'c', name: 'Mail', provider: 'x', expires_at: at }] }), { headers: { 'Content-Type': 'application/json' } }) }), '/credentials')
    withApi(
      <>
        <AuthProvider adapter={auth}>
          <UsersTable onEdit={() => {}} />
        </AuthProvider>
        <TokenList />
        <CredentialList source={source} providers={[]} />
        <WebhookDetail webhook={{ id: 'w', name: 'Hook', url: 'https://example.com', enabled: true, event_types: [], created_at: at, updated_at: at, timeout_seconds: 5, max_attempts: 3 } as unknown as Webhook} />
      </>,
      {
        '/users': { items: [{ id: 'u', username: 'alice', roles: [], created_at: at }] },
        '/auth/tokens': [{ id: 't', name: 'ci', hint: 'abcd', permissions: null, created_at: at, expires_at: at, last_used_at: null }],
      },
    )
    const user = (await screen.findAllByText('alice'))[0]!.closest('tr')!
    expect(within(user).getByText('29 Mar 2026')).toBeInTheDocument()
    expect((await screen.findByText('ci')).closest('li')).toHaveTextContent('expires 29 Mar 2026')
    expect((await screen.findByText('Mail')).closest('li')).toHaveTextContent('expires 29 Mar 2026')
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }))
    expect(screen.getByText('29 Mar 2026, 02:30:00')).toBeInTheDocument()
  })

  it('in the dialog with a new token', async () => {
    const { user } = withApi(<TokenDialog onClose={() => {}} />, { '/auth/tokens': { id: 't', name: 'ci', token: 'secret', expires_at: at } })
    await user.type(screen.getByRole('textbox', { name: /Name/ }), 'ci')
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    expect(await screen.findByRole('dialog', { name: 'Copy your token now' })).toHaveAccessibleDescription('It is shown only once. Anyone who has it can act as you until 29 Mar 2026.')
  })
})

describe('the next runs of CronInput', () => {
  afterEach(() => vi.useRealTimers())
  const runs = () => [...document.querySelectorAll('time')].map((t) => t.getAttribute('datetime'))
  const input = (timeZone?: string, value = '30 3 * * *') => <CronInput aria-label="Schedule" value={value} onValueChange={() => {}} timeZone={timeZone} />

  it.each([
    // 03:30 does not exist on the 29th and is left out.
    ['2026-03-27T12:00:00Z', ['2026-03-28T01:30:00.000Z', '2026-03-30T00:30:00.000Z', '2026-03-31T00:30:00.000Z']],
    ['2026-10-24T12:00:00Z', ['2026-10-25T01:30:00.000Z', '2026-10-26T01:30:00.000Z', '2026-10-27T01:30:00.000Z']],
  ])('are in the zone around it, from %s', (now, want) => {
    vi.setSystemTime(now)
    render(vilnius(input()))
    expect(runs()).toEqual(want)
    expect(times()[1]).toContain('03:30')
  })

  it('are in its own zone before the one around it', () => {
    vi.setSystemTime('2026-03-27T12:00:00Z')
    render(vilnius(input('UTC')))
    expect(runs()[0]).toBe('2026-03-28T03:30:00.000Z')
  })

  it('name its own zone in the tooltip', async () => {
    render(input('Asia/Tokyo'))
    await userEvent.hover(document.querySelector('time')!)
    expect((await screen.findByRole('tooltip')).textContent).toMatch(/\(Asia\/Tokyo\)$/)
  })

  it.each([undefined, 'UTC'])('are in the zone of the browser for a zone nobody knows, inside %s', (around) => {
    vi.setSystemTime('2026-03-27T12:00:00Z')
    render(<TimeZoneProvider timeZone={around}>{input('Mars/Olympus')}</TimeZoneProvider>)
    expect(runs()[0]).toBe('2026-03-28T07:30:00.000Z')
  })
})

describe('the calendar', () => {
  afterEach(() => vi.useRealTimers())
  const events: CalendarEvent[] = [{ id: 'a', title: 'Stand-up', start: '2026-03-30T09:00:00+03:00', end: '2026-03-30T09:15:00+03:00' }]
  const name = 'Stand-up, 09:00 – 09:15'

  it.each([
    ['week', <WeekView key="w" days={['2026-03-30']} events={events} />],
    ['month', <MonthView key="m" month="2026-03-01" events={events} />],
    ['agenda', <AgendaView key="a" days={['2026-03-30']} events={events} />],
  ])('writes the %s in the zone around it', (_, view) => {
    render(vilnius(view))
    expect(screen.getByRole('button', { name: /Stand-up/ })).toHaveTextContent('09:00')
  })

  it('takes its own zone before the one around it', () => {
    render(vilnius(<WeekView days={['2026-03-30']} events={events} timeZone="UTC" />))
    expect(screen.queryByRole('button', { name })).toBeNull()
    expect(screen.getByRole('button', { name: 'Stand-up, 06:00 – 06:15' })).toBeInTheDocument()
  })

  it('takes today and the range of the days from the zone around it', () => {
    vi.setSystemTime('2026-03-29T22:30:00Z') // Monday the 30th in Vilnius, Sunday the 29th in New York
    function Shown() {
      const { date, range } = useCalendar({ defaultMode: 'day' })
      return <p data-testid="shown">{[date, range.from.toISOString()].join(' ')}</p>
    }
    render(
      vilnius(
        <>
          <Shown />
          <MiniMonth value="2026-03-01" onValueChange={() => {}} />
        </>,
      ),
    )
    expect(screen.getByTestId('shown')).toHaveTextContent('2026-03-30 2026-03-29T21:00:00.000Z')
    expect(screen.getByRole('button', { current: 'date' })).toHaveAccessibleName(/30 March/)
  })
})

describe('useCalendar, when the zone arrives after it', () => {
  // Monday the 30th in Vilnius, still Sunday the 29th in New York.
  beforeEach(() => void vi.setSystemTime('2026-03-29T22:30:00Z'))
  afterEach(() => vi.useRealTimers())

  function Shown({ onDateChange, ...options }: Parameters<typeof useCalendar>[0] & object) {
    const c = useCalendar({ defaultMode: 'day', onDateChange, ...options })
    return (
      <>
        <p data-testid="shown">{c.date}</p>
        <button onClick={c.next}>Later</button>
        <button onClick={c.previous}>Earlier</button>
        <button onClick={c.today}>Today</button>
        <button onClick={() => c.setDate(c.date)}>Pick</button>
        <button onClick={() => c.setDate((d) => addDays(d, 1))}>Day after</button>
      </>
    )
  }
  const page = (timeZone?: string, options: Parameters<typeof Shown>[0] = {}) => (
    <TimeZoneProvider timeZone={timeZone}>
      <Shown {...options} />
    </TimeZoneProvider>
  )
  const shown = () => screen.getByTestId('shown').textContent
  const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))

  it('shows the day it is there, also after Today on the same day', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { onDateChange: moved }))
    expect(shown()).toBe('2026-03-29')
    await press('Today')
    rerender(page('Europe/Vilnius', { onDateChange: moved }))
    expect(shown()).toBe('2026-03-30')
    expect(moved).not.toHaveBeenCalled()
  })

  it('stays where it was moved, also back to the first day', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { onDateChange: moved }))
    await press('Later')
    await press('Earlier')
    rerender(page('Europe/Vilnius', { onDateChange: moved }))
    expect(shown()).toBe('2026-03-29')
    expect(moved.mock.calls).toEqual([['2026-03-30'], ['2026-03-29']])
  })

  it('keeps a picked day, also when it is the day already shown', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { onDateChange: moved }))
    await press('Pick')
    rerender(page('Europe/Vilnius', { onDateChange: moved }))
    expect(shown()).toBe('2026-03-29')
    expect(moved).not.toHaveBeenCalled()
  })

  it.each(['Pick', 'Later'])('follows the zone again with Today after %s', async (first) => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { onDateChange: moved }))
    await press(first)
    await press('Today')
    const calls = moved.mock.calls.length
    rerender(page('Europe/Vilnius', { onDateChange: moved }))
    expect(shown()).toBe('2026-03-30')
    expect(moved).toHaveBeenCalledTimes(calls)
  })

  it('takes Today at the time it is pressed, not when it was opened', async () => {
    render(page())
    await press('Later')
    vi.setSystemTime('2026-04-02T12:00:00Z')
    await press('Today')
    expect(shown()).toBe('2026-04-02')
  })

  it('moves from the day a late zone brought', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { onDateChange: moved }))
    rerender(page('Europe/Vilnius', { onDateChange: moved }))
    // Back to the day it was opened on, which is not the day shown now.
    await press('Earlier')
    expect(shown()).toBe('2026-03-29')
    expect(moved.mock.calls).toEqual([['2026-03-29']])
  })

  it('moves from the date it is given now', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { date: '2026-01-05', onDateChange: moved }))
    rerender(page(undefined, { date: '2026-02-10', onDateChange: moved }))
    await press('Day after')
    expect(moved.mock.calls).toEqual([['2026-02-11']])
  })

  it('takes Today from a date it is given now', async () => {
    const moved = vi.fn()
    const { rerender } = render(page(undefined, { date: '2026-03-29', onDateChange: moved }))
    rerender(page(undefined, { date: '2026-02-10', onDateChange: moved }))
    await press('Today')
    expect(moved.mock.calls).toEqual([['2026-03-29']])
  })

  it.each(['date', 'defaultDate'] as const)('keeps the %s it was given', (prop) => {
    const { rerender } = render(page(undefined, { [prop]: '2026-01-05' }))
    rerender(page('Europe/Vilnius', { [prop]: '2026-01-05' }))
    expect(shown()).toBe('2026-01-05')
  })
})

describe('what is drawn outside the providers', () => {
  function Ask() {
    const confirm = useConfirm()
    return <button onClick={() => void confirm({ title: 'Send it?', description: <Timestamp value={at} /> })}>Ask</button>
  }

  it('keeps the zone of the component that asks in the dialog of useConfirm', async () => {
    render(<ConfirmProvider>{vilnius(<Ask />)}</ConfirmProvider>)
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('29 Mar 2026, 02:30:00')
  })

  it('asks with the same function after the zone changes, and shows the new zone', async () => {
    const asked = vi.fn()
    function AskOnce() {
      const confirm = useConfirm()
      React.useEffect(() => asked(confirm), [confirm])
      return <button onClick={() => void confirm({ title: 'Send it?', description: <Timestamp value={at} /> })}>Ask</button>
    }
    const page = (timeZone?: string) => (
      <ConfirmProvider>
        <TimeZoneProvider timeZone={timeZone}>
          <AskOnce />
        </TimeZoneProvider>
      </ConfirmProvider>
    )
    const { rerender } = render(page())
    rerender(page('Europe/Vilnius'))
    expect(asked).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('29 Mar 2026, 02:30:00')
  })

  it('has the zone in a toast when the toaster is inside the provider', async () => {
    render(vilnius(<Toaster />))
    act(() => void toast(<Timestamp value={at} />))
    expect(await screen.findByText('29 Mar 2026, 02:30:00')).toBeInTheDocument()
  })
})
