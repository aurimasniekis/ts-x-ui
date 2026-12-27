import * as React from 'react'
import { TimeZoneNote, TimeZoneProvider } from '@aurimasniekis/ts-x-ui'
import { TimezoneSelect } from '@aurimasniekis/ts-x-ui/inputs'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/screens/zones')({
  validateSearch: (s: Record<string, unknown>): { stored?: string; around?: string } => ({ stored: s.stored as string | undefined, around: s.around as string | undefined }),
  component: Zones,
})

/** A stored time zone, for the browser tests: each engine has its own names for some zones. */
function Zones() {
  const { stored, around } = Route.useSearch()
  const [value, setValue] = React.useState<string | null>(stored ?? null)
  return (
    <main className="flex max-w-sm flex-col gap-3 p-6">
      <TimezoneSelect aria-label="Time zone" value={value} onValueChange={setValue} />
      <output aria-label="Stored value">{value}</output>
      <TimeZoneProvider timeZone={around}>
        <TimeZoneNote />
      </TimeZoneProvider>
    </main>
  )
}
