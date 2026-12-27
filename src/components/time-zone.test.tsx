import * as React from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { RelativeTime, TimeZoneNote, TimeZoneProvider, useTimeFormat } from '../index.js'

// The browser is somewhere else than what is shown.
vi.hoisted(() => {
  process.env.TZ = 'America/New_York'
})

const winter = '2026-03-29T00:30:00Z'
const summer = '2026-03-29T01:30:00Z'

/** Not drawn again when its parent is, as in a table. */
const Times = React.memo(function Times({ id = 'times', timeZone }: { id?: string; timeZone?: string }) {
  const { formatDateTime } = useTimeFormat(timeZone)
  return <p data-testid={id}>{[winter, summer].map(formatDateTime).join(' | ')}</p>
})
const vilnius = '29 Mar 2026, 02:30:00 | 29 Mar 2026, 04:30:00'
const newYork = '28 Mar 2026, 20:30:00 | 28 Mar 2026, 21:30:00'
const utc = '29 Mar 2026, 00:30:00 | 29 Mar 2026, 01:30:00'

it('shows times in the zone of the provider, and follows it', () => {
  const at = (timeZone: string | undefined) => (
    <TimeZoneProvider timeZone={timeZone}>
      <Times />
    </TimeZoneProvider>
  )
  const { rerender } = render(at('Europe/Vilnius'))
  expect(screen.getByTestId('times')).toHaveTextContent(vilnius)
  for (const [zone, want] of [['UTC', utc], [undefined, newYork], ['Mars/Olympus', newYork], ['Europe/Vilnius', vilnius], ['', newYork]] as const) {
    rerender(at(zone))
    expect(screen.getByTestId('times')).toHaveTextContent(want)
  }
})

it('is in the zone of the browser without a provider', () => {
  render(<Times />)
  expect(screen.getByTestId('times')).toHaveTextContent(newYork)
})

it('takes no children for the note, which has its own words', () => {
  render(
    <TimeZoneProvider timeZone="Europe/Vilnius">
      {/* @ts-expect-error they would be dropped */}
      <TimeZoneNote>Our times</TimeZoneNote>
    </TimeZoneProvider>,
  )
  expect(screen.getByRole('paragraph')).toHaveTextContent('Times in Europe/Vilnius')
})

it('takes another zone for a part, and for one component', () => {
  render(
    <>
      <TimeZoneProvider timeZone="Europe/Vilnius">
        <Times id="outer" />
        <Times id="own" timeZone="UTC" />
        <TimeZoneProvider timeZone="UTC">
          <Times id="inner" />
        </TimeZoneProvider>
        <TimeZoneProvider timeZone={undefined}>
          <Times id="kept" />
        </TimeZoneProvider>
        <TimeZoneProvider timeZone="">
          <Times id="browser" />
        </TimeZoneProvider>
      </TimeZoneProvider>
      <TimeZoneProvider timeZone="UTC">
        <Times id="beside" />
      </TimeZoneProvider>
    </>,
  )
  const shown = Object.fromEntries(['outer', 'own', 'inner', 'kept', 'browser', 'beside'].map((id) => [id, screen.getByTestId(id).textContent]))
  expect(shown).toEqual({ outer: vilnius, own: utc, inner: utc, kept: vilnius, browser: newYork, beside: utc })
})

it.each([
  ['Europe/Vilnius', /^29 Mar 2026, 04:30:00 (EEST|GMT\+3) \(Europe\/Vilnius\)$/],
  [undefined, /^28 Mar 2026, 21:30:00$/],
])('names the zone in the tooltip of a relative time when it is not the browser’s: %s', async (zone, want) => {
  render(
    <TimeZoneProvider timeZone={zone}>
      <RelativeTime value={summer} />
    </TimeZoneProvider>,
  )
  await userEvent.hover(screen.getByText(/ago|in \d/))
  expect((await screen.findByRole('tooltip')).textContent).toMatch(want)
})
