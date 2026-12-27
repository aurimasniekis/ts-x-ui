import * as React from 'react'
import { Tooltip as T } from 'radix-ui'
import { useComponentProps } from '../theme/parts.js'
import { KbdCombo } from './kbd.js'
import { TooltipBox } from './tooltip-box.js'

/** TooltipProvider shares the delay between tooltips, so that moving along a toolbar shows the next at once. Optional. */
export const TooltipProvider = T.Provider
const Within = React.createContext(false)

export interface TooltipProps {
  content: React.ReactNode
  /** Shown after the content, such as "mod+k". */
  shortcut?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  delay?: number
  className?: string
  children: React.ReactElement
}

/** Tooltip supplements, never replaces, a visible or accessible name. Touch devices never see it. */
export function Tooltip(props: TooltipProps) {
  const { content, shortcut, side = 'top', align, delay = 400, className, children } = useComponentProps('Tooltip', props)
  const within = React.useContext(Within)
  if (!content) return children
  const root = (
    <T.Root delayDuration={delay}>
      <T.Trigger asChild>{children}</T.Trigger>
      <TooltipBox side={side} align={align} className={className}>
        {content}
        {shortcut && <KbdCombo combo={shortcut} />}
      </TooltipBox>
    </T.Root>
  )
  return within ? root : <T.Provider>{root}</T.Provider>
}

/** TooltipGroup shares the delay between the tooltips inside. createApplication adds one around the whole app. */
export function TooltipGroup({ children, delay = 400 }: { children: React.ReactNode; delay?: number }) {
  return (
    <Within.Provider value={true}>
      <T.Provider delayDuration={delay} skipDelayDuration={300}>
        {children}
      </T.Provider>
    </Within.Provider>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Tooltip: ComponentTheme<TooltipProps, 'root'>
  }
}
