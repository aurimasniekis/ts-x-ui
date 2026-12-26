import { TanStackDevtools } from '@tanstack/react-devtools'
import { formDevtoolsPlugin } from '@tanstack/react-form-devtools'
import { ReactQueryDevtoolsPanel } from '@tanstack/react-query-devtools'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'

/**
 * One TanStack Devtools panel with Query, Router and Form. Load it lazily, in
 * development only:
 *
 *   const Devtools = import.meta.env.DEV ? React.lazy(() => import('@aurimasniekis/ts-x-ui/devtools')) : () => null
 */
export default function Devtools() {
  return (
    <TanStackDevtools
      config={{ position: 'bottom-right', openHotkey: [] }}
      plugins={[
        { id: 'query', name: 'TanStack Query', render: <ReactQueryDevtoolsPanel /> },
        { id: 'router', name: 'TanStack Router', render: <TanStackRouterDevtoolsPanel /> },
        formDevtoolsPlugin(),
      ]}
    />
  )
}
