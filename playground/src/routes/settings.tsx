import { AccessProvider } from '@aurimasniekis/ts-x-ui/permissions'
import { SettingsLayout } from '@aurimasniekis/ts-x-ui/settings'
import { createFileRoute, Outlet } from '@tanstack/react-router'
import { settings } from '../settings'

export const Route = createFileRoute('/settings')({
  component: () => (
    <AccessProvider value={{ grants: [{ object: '*', action: '*' }], features: {} }}>
      <SettingsLayout registry={settings}>
        <Outlet />
      </SettingsLayout>
    </AccessProvider>
  ),
})
