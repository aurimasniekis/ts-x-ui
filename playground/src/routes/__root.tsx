import { Blocks, FlaskConical, Palette, Rocket, Settings } from 'lucide-react'
import { IconButton } from '@aurimasniekis/ts-x-ui'
import { AppShell, useSidebar } from '@aurimasniekis/ts-x-ui/layouts'
import type { Navigation } from '@aurimasniekis/ts-x-ui/navigation'
import { useTheme } from '@aurimasniekis/ts-x-ui/theme'
import { createRootRoute, Outlet, useRouterState } from '@tanstack/react-router'
import { Moon, Sun } from 'lucide-react'
import { settings } from '../settings'
import { groups, stories } from '../stories'

const navigation: Navigation = [
  { id: 'start', label: 'Start', to: '/', icon: Rocket },
  { id: 'theme', label: 'Theme editor', shortLabel: 'Theme', to: '/theme', icon: Palette },
  { id: 'scenarios', label: 'Customization', shortLabel: 'Customize', to: '/scenarios', icon: FlaskConical },
  { id: 'settings', label: 'Settings', to: '/settings', icon: Settings },
  ...groups.map((g) => ({ id: `g-${g}`, label: g, items: stories.filter((s) => s.group === g).map((s) => ({ id: s.id, label: s.title, to: `/components/${s.id}`, icon: Blocks, secondary: true })) })),
]

export const Route = createRootRoute({ component: Root })

function Root() {
  // Examples of whole screens bring their own frame.
  const bare = useRouterState({ select: (s) => s.location.pathname.startsWith('/screens/') })
  if (bare) return <Outlet />
  return (
    <AppShell navigation={navigation} settings={settings} sidebarFooter={<ModeSwitch />}>
      <Outlet />
    </AppShell>
  )
}

function ModeSwitch() {
  const { mode: resolvedMode, setMode } = useTheme()
  const { collapsed } = useSidebar()
  const dark = resolvedMode === 'dark'
  return (
    <div className="flex items-center justify-between text-[13px] text-muted">
      {!collapsed && (dark ? 'Dark' : 'Light')}
      <IconButton label={dark ? 'Light mode' : 'Dark mode'} icon={dark ? <Sun /> : <Moon />} onClick={() => setMode(dark ? 'light' : 'dark')} />
    </div>
  )
}
