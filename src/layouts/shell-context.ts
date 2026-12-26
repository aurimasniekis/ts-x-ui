import * as React from 'react'
import type { LayoutMode } from '../core/platform.js'

export interface SidebarState {
  /** The screen: phone, tablet (icon rail) or desktop. */
  mode: LayoutMode
  /** The sidebar shows icons only. */
  collapsed: boolean
  setCollapsed: (v: boolean) => void
  toggle: () => void
  /** The user can change it: on a desktop, when the shell allows it. */
  canToggle: boolean
  /** The navigation drawer of phones. */
  drawerOpen: boolean
  setDrawerOpen: (v: boolean) => void
}

export const SidebarContext = React.createContext<SidebarState | undefined>(undefined)

/** useSidebar reads and changes the sidebar of the AppShell around. */
export function useSidebar(): SidebarState {
  const s = React.useContext(SidebarContext)
  if (!s) throw new Error('ts-x-ui: useSidebar needs an <AppShell> or <AppShell.Root> around it')
  return s
}
