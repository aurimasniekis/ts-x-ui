import * as React from 'react'
import { CalendarDays, CalendarPlus, Inbox, Users } from 'lucide-react'
import { Button, Checkbox, Heading } from '@aurimasniekis/ts-x-ui'
import { Calendar as CalendarView, MiniMonth, useCalendar } from '@aurimasniekis/ts-x-ui/calendar'
import { AppShell, NavigationButton, useSidebar } from '@aurimasniekis/ts-x-ui/layouts'
import type { Navigation } from '@aurimasniekis/ts-x-ui/navigation'
import { createFileRoute } from '@tanstack/react-router'
import { colors, demoEvents, zone } from '../demo-events'

export const Route = createFileRoute('/screens/calendar')({ component: Calendar })

const navigation: Navigation = [
  { id: 'calendar', label: 'Calendar', to: '/screens/calendar', icon: CalendarDays },
  { id: 'inbox', label: 'Requests', to: '/scenarios', icon: Inbox, badge: 2 },
  { id: 'people', label: 'People', to: '/theme', icon: Users },
]
const names = Object.keys(colors) as (keyof typeof colors)[]

/** A calendar application: an icon rail and a column of calendars from the parts of AppShell, and the calendar itself. */
function Calendar() {
  const calendar = useCalendar({ timeZone: zone })
  const [all] = React.useState(demoEvents)
  const [hidden, setHidden] = React.useState<readonly string[]>([])
  const events = React.useMemo(() => all.filter((e) => !hidden.includes(e.calendar ?? '')), [all, hidden])
  return (
    <AppShell.Root sidebar="rail" classNames={{ secondarySidebar: 'bg-canvas p-4', sidebar: 'bg-canvas' }}>
      <AppShell.Sidebar header={<AppShell.Brand />} action={null} navigation={navigation} />
      <AppShell.Header>
        <Menu />
        <Heading level={1} size="item">
          Calendar
        </Heading>
        <Button variant="primary" size="sm" className="ml-auto">
          <CalendarPlus aria-hidden="true" /> New event
        </Button>
      </AppShell.Header>
      <AppShell.SecondarySidebar label="Calendars">
        <MiniMonth timeZone={zone} value={calendar.date} onValueChange={calendar.setDate} range={[calendar.days[0]!, calendar.days.at(-1)!]} />
        <Heading level={2} size="item" className="mt-5">
          Calendars
        </Heading>
        <ul className="mt-3 flex flex-col gap-2 text-[13px]">
          {names.map((c) => (
            <li key={c}>
              <label className="flex items-center gap-2">
                <Checkbox checked={!hidden.includes(c)} onCheckedChange={(on) => setHidden(on ? hidden.filter((h) => h !== c) : [...hidden, c])} />
                <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: colors[c] }} /> {c}
              </label>
            </li>
          ))}
        </ul>
      </AppShell.SecondarySidebar>
      <AppShell.Main className="p-4">
        <CalendarView timeZone={zone} calendar={calendar} events={events} maxHeight="calc(100dvh - var(--shell-top, 0px) - 7rem)" />
      </AppShell.Main>
      <AppShell.Drawer navigation={navigation} />
      <AppShell.Commands navigation={navigation} />
    </AppShell.Root>
  )
}

function Menu() {
  return useSidebar().mode === 'mobile' ? <NavigationButton /> : null
}
