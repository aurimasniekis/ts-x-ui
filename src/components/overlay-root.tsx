import * as React from 'react'
import { currentPlace, dialogPlaces, returnFocus, type Place } from '../core/return-focus.js'

interface OverlayState {
  open: boolean
  setOpen: (open: boolean) => void
  /** What had the focus when it opened. */
  place?: Place
}

export const OverlayContext = React.createContext<OverlayState>({ open: false, setOpen: () => {} })

export interface OverlayRootProps {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
}

/** useOverlayRoot holds controlled or uncontrolled open state for Dialog and Sheet. */
export function useOverlayRoot({ open, defaultOpen, onOpenChange }: Omit<OverlayRootProps, 'children'>): OverlayState {
  const [inner, setInner] = React.useState(defaultOpen ?? false)
  const controlled = open !== undefined
  const value = controlled ? open : inner
  const cb = React.useRef(onOpenChange)
  React.useEffect(() => {
    cb.current = onOpenChange
  })
  const setOpen = React.useCallback(
    (o: boolean) => {
      if (!controlled) setInner(o)
      cb.current?.(o)
    },
    [controlled],
  )
  // Asked while rendering: once the dialog is on the page, the focus is inside.
  const [place, setPlace] = React.useState(() => (value ? currentPlace() : undefined))
  const [was, setWas] = React.useState(value)
  if (value !== was) {
    setWas(value)
    if (value) setPlace(currentPlace())
  }
  return React.useMemo(() => ({ open: value, setOpen, place }), [value, setOpen, place])
}

type ContentProps = Pick<React.ComponentProps<'div'>, 'onFocus'> & { onCloseAutoFocus?: (e: Event) => void }

/** The props that give the focus back when a dialog's surface goes. */
export function useReturnFocus({ onFocus, onCloseAutoFocus }: ContentProps): Required<ContentProps> {
  const { place } = React.useContext(OverlayContext)
  return {
    onFocus: (e) => {
      onFocus?.(e)
      if (place) dialogPlaces.set(e.currentTarget, place)
    },
    onCloseAutoFocus: (e) => {
      onCloseAutoFocus?.(e)
      if (e.defaultPrevented || !place) return
      const surface = e.target as HTMLElement
      // Strict mode runs this once for a dialog that stays.
      if (surface.isConnected && surface.dataset.state === 'open') return
      // Somewhere else by now, such as in the dialog that replaced this one.
      const at = document.activeElement
      if (at && at !== document.body && !surface.contains(at)) return
      if (returnFocus(place)) e.preventDefault()
    },
  }
}

/** Keeps what it shows while the dialog fades out: what it was about is often gone by then. */
export const WhileOpen = React.memo(
  ({ children }: { open: boolean; children: React.ReactNode }) => children,
  (_, next) => !next.open,
)
