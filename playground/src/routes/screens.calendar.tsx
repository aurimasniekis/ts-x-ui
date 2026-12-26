import { CalendarDays, CalendarPlus, Inbox, Users } from 'lucide-react'
import { Button, Checkbox, Heading } from '@aurimasniekis/ts-x-ui'
import { AppShell, NavigationButton, useSidebar } from '@aurimasniekis/ts-x-ui/layouts'
import type { Navigation } from '@aurimasniekis/ts-x-ui/navigation'
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/screens/calendar')({ component: Calendar })

const navigation: Navigation = [
  { id: 'calendar', label: 'Calendar', to: '/screens/calendar', icon: CalendarDays },
  { id: 'inbox', label: 'Requests', to: '/scenarios', icon: Inbox, badge: 2 },
  { id: 'people', label: 'People', to: '/theme', icon: Users },
]
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** A calendar's frame: an icon rail, a column of calendars and a toolbar across the top, from the parts of AppShell. */
function Calendar() {
  return (
    <AppShell.Root sidebar="rail" classNames={{ secondarySidebar: 'bg-canvas p-4', sidebar: 'bg-canvas' }}>
      <AppShell.Sidebar header={<AppShell.Brand />} action={null} navigation={navigation} />
      <AppShell.Header>
        <Menu />
        <Heading level={1} size="item">
          January 2026
        </Heading>
        <Button variant="primary" size="sm" className="ml-auto">
          <CalendarPlus aria-hidden="true" /> New event
        </Button>
      </AppShell.Header>
      <AppShell.SecondarySidebar label="Calendars">
        <Heading level={2} size="item">
          Calendars
        </Heading>
        <ul className="mt-3 flex flex-col gap-2 text-[13px]">
          {['Work', 'Family', 'Holidays'].map((c) => (
            <li key={c}>
              <label className="flex items-center gap-2">
                <Checkbox defaultChecked /> {c}
              </label>
            </li>
          ))}
        </ul>
      </AppShell.SecondarySidebar>
      <AppShell.Main className="pb-0">
        <div className="grid h-full min-h-[calc(100dvh-var(--shell-top))] grid-cols-7">
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="min-h-20 border-r border-b border-subtle p-2 text-meta text-muted">
              {i < 7 && <span className="mr-1">{days[i]}</span>}
              {((i + 28) % 31) + 1}
              {i % 6 === 2 && <span className="mt-1 block truncate rounded-xs bg-accent-soft px-1.5 py-0.5 text-accent-fg">Meeting</span>}
            </div>
          ))}
        </div>
      </AppShell.Main>
      <AppShell.Drawer navigation={navigation} />
      <AppShell.Commands navigation={navigation} />
    </AppShell.Root>
  )
}

function Menu() {
  return useSidebar().mode === 'mobile' ? <NavigationButton /> : null
}
