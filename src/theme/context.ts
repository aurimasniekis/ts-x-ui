import * as React from 'react'
import { defaultTheme, type Density, type Mode, type Theme } from './create-theme.js'
import type { ThemeComponents } from './registry.js'

export type ModePreference = Mode | 'system'

export interface ThemeState {
  theme: Theme
  /** What was chosen. */
  preference: ModePreference
  /** What is shown: `system` resolved. */
  mode: Mode
  setMode: (mode: ModePreference) => void
  density: Density
  setDensity: (density: Density) => void
  components: ThemeComponents
  /** Where portals go. null is document.body; a nested scope has its own element there. */
  portal: HTMLElement | null
  /** Rises with every nested provider; 0 without any. */
  depth: number
}

/** Components work without a provider: they then look like tokens.css. */
export const ThemeContext = React.createContext<ThemeState>({
  theme: defaultTheme,
  preference: 'dark',
  mode: 'dark',
  setMode: () => {},
  density: 'normal',
  setDensity: () => {},
  components: {},
  portal: null,
  depth: 0,
})

/** useTheme is the theme around the component, with setters for mode and density. */
export const useTheme = (): ThemeState => React.useContext(ThemeContext)

/** usePortalContainer is where a component must portal to, to stay in its theme scope. */
export const usePortalContainer = (): HTMLElement | undefined => React.useContext(ThemeContext).portal ?? undefined
