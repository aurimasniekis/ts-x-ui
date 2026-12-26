import { AppShell } from '@aurimasniekis/ts-x-ui/layouts'
import type { Navigation } from '@aurimasniekis/ts-x-ui/navigation'
import { createRootRoute, Outlet } from '@tanstack/react-router'
import { House, Table } from 'lucide-react'

const navigation: Navigation = [
  { id: 'home', label: 'Home', to: '/', icon: House },
  { id: 'table', label: 'Table', to: '/table', icon: Table },
]

export const Route = createRootRoute({
  component: () => (
    <AppShell navigation={navigation}>
      <Outlet />
    </AppShell>
  ),
})
