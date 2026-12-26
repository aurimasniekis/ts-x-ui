import { createApplication } from '@aurimasniekis/ts-x-ui/application'
import { createQueryClient } from '@aurimasniekis/ts-x-ui/api'
import { routerDefaults } from '@aurimasniekis/ts-x-ui/router'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { mockClient } from './mock'
import { routeTree } from './routeTree.gen'
import { usePlaygroundTheme } from './theme-state'
import { ThemeProvider } from '@aurimasniekis/ts-x-ui/theme'
import './index.css'

const router = createRouter({ ...routerDefaults, routeTree })
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

/** The theme that the editor changes applies to the whole playground. */
function Themed() {
  const { theme, density } = usePlaygroundTheme()
  return (
    <ThemeProvider theme={theme} density={density}>
      <RouterProvider router={router} />
    </ThemeProvider>
  )
}

createApplication({ app: { name: 'ts-x-ui', description: 'Component playground', logo: <Logo /> }, client: mockClient, queryClient: createQueryClient(), render: () => <Themed /> }).mount()

function Logo() {
  return (
    <svg viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="var(--accent-primary-solid)" />
      <path d="M6 8h12M12 8v9" stroke="var(--text-on-accent)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  )
}
