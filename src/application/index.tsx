import '../core/csp.js'
import * as React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { ApiProvider } from '../api/context.js'
import type { BaseClient } from '../api/client.js'
import { createQueryClient } from '../api/query.js'
import { TooltipGroup } from '../components/tooltip.js'
import { AppInfoProvider, type AppInfo } from '../navigation/app-info.js'
import { ConfirmProvider } from '../notifications/index.js'
import { Toaster } from '../notifications/toaster.js'
import { PreferencesNamespace } from '../preferences/index.js'
import { ThemeProvider, type ThemeProviderProps } from '../theme/provider.js'

export { cspNonce } from '../core/csp.js'

type ThemeOptions = Omit<ThemeProviderProps, 'children'>

function HookedTheme({ use, children }: { use: () => ThemeOptions; children: React.ReactNode }) {
  return <ThemeProvider {...use()}>{children}</ThemeProvider>
}

export interface ApplicationOptions {
  app: AppInfo
  /** From createClient. */
  client: BaseClient
  queryClient?: QueryClient
  /**
   * Props of the ThemeProvider: theme, defaultMode, storage … A function is
   * called while rendering and may use hooks, for a theme that people choose.
   */
  theme?: ThemeOptions | (() => ThemeOptions)
  /** Prefix of the keys in localStorage (default: the name in lower case). */
  storageNamespace?: string
  /** Adds the application's own providers, inside the library's. */
  providers?: (children: React.ReactNode) => React.ReactNode
  /** null leaves the toaster out. */
  toaster?: React.ReactNode
}

/** ApplicationProviders is what createApplication wraps around the application, for one that renders itself. */
export function ApplicationProviders({ app, client, queryClient, theme, storageNamespace, providers, toaster = <Toaster />, children }: ApplicationOptions & { children: React.ReactNode }) {
  const [qc] = React.useState(() => queryClient ?? createQueryClient())
  const inside = (
    <TooltipGroup>
      <ConfirmProvider>
        {providers ? providers(children) : children}
        {toaster}
      </ConfirmProvider>
    </TooltipGroup>
  )
  return (
    <QueryClientProvider client={qc}>
      <ApiProvider client={client}>
        <AppInfoProvider app={app}>
          <PreferencesNamespace name={storageNamespace ?? app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
            {typeof theme === 'function' ? <HookedTheme use={theme}>{inside}</HookedTheme> : <ThemeProvider {...theme}>{inside}</ThemeProvider>}
          </PreferencesNamespace>
        </AppInfoProvider>
      </ApiProvider>
    </QueryClientProvider>
  )
}

export interface Application {
  /** Renders into an element, or the one a selector finds (default #root). */
  mount: (target?: string | Element) => Root
  Providers: React.ComponentType<{ children: React.ReactNode }>
}

/**
 * createApplication joins the providers of the library and mounts what
 * `render` returns, usually <RouterProvider router={router} />.
 */
export function createApplication({ render, ...options }: ApplicationOptions & { render: () => React.ReactNode }): Application {
  const queryClient = options.queryClient ?? createQueryClient()
  const Providers = ({ children }: { children: React.ReactNode }) => (
    <ApplicationProviders {...options} queryClient={queryClient}>
      {children}
    </ApplicationProviders>
  )
  return {
    Providers,
    mount: (target = '#root') => {
      const el = typeof target === 'string' ? document.querySelector(target) : target
      if (!el) throw new Error(`ts-x-ui: nothing to mount into at ${String(target)}`)
      const root = createRoot(el)
      root.render(
        <React.StrictMode>
          <Providers>{render()}</Providers>
        </React.StrictMode>,
      )
      return root
    },
  }
}
