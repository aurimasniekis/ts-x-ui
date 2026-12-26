import { createApplication } from '@aurimasniekis/ts-x-ui/application'
import { createClient, createQueryClient } from '@aurimasniekis/ts-x-ui/api'
import { routerDefaults } from '@aurimasniekis/ts-x-ui/router'
import { createTheme } from '@aurimasniekis/ts-x-ui/theme'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './index.css'

// A variant of the application's own, known to TypeScript and to the theme.
declare module '@aurimasniekis/ts-x-ui' {
  interface ButtonVariants {
    brand: true
  }
}

const router = createRouter({ ...routerDefaults, routeTree })
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const theme = createTheme({ name: 'consumer', brand: '#0ea5e9', components: { Button: { variants: { variant: { brand: 'border-accent text-accent-fg' } } } } })

createApplication({ app: { name: 'Consumer' }, client: createClient(), queryClient: createQueryClient(), theme: { theme }, render: () => <RouterProvider router={router} /> }).mount()
