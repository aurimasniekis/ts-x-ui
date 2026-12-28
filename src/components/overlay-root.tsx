import * as React from 'react'
import { composeRefs } from '../core/compose.js'
import { currentPlace, dialogPlaces, placeBeforeToast, returnFocus, type Place } from '../core/return-focus.js'

interface OverlayState {
  open: boolean
  setOpen: (open: boolean) => void
  /** What had the focus when it opened. */
  place?: Place
  /** The dialog's own trigger, if it has one. */
  trigger?: React.RefObject<HTMLElement | null>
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
  const trigger = React.useRef<HTMLElement>(null)
  return React.useMemo(() => ({ open: value, setOpen, place, trigger }), [value, setOpen, place])
}

type ContentProps = Pick<React.ComponentProps<'div'>, 'onFocus'> & { onCloseAutoFocus?: (e: Event) => void }

/** The props that give the focus back when a dialog's surface goes. */
export function useReturnFocus(props: ContentProps): Required<ContentProps> {
  return returnFocusProps(React.useContext(OverlayContext), props)
}

/** The same for a surface that is not in an `OverlayContext`, such as the command palette's. */
export function returnFocusProps({ place, trigger }: Pick<OverlayState, 'place' | 'trigger'>, { onFocus, onCloseAutoFocus }: ContentProps): Required<ContentProps> {
  return {
    onFocus: (e) => {
      onFocus?.(e)
      if (place) dialogPlaces.set(e.currentTarget, place)
    },
    onCloseAutoFocus: (e) => {
      onCloseAutoFocus?.(e)
      if (e.defaultPrevented) return
      const surface = e.target as HTMLElement
      const at = document.activeElement
      // The toasts give it back themselves, once the toast goes or is left.
      if (placeBeforeToast(at)) return e.preventDefault()
      if (!place) return
      // Strict mode runs this once for a dialog that stays.
      if (surface.isConnected && surface.dataset.state === 'open') return
      // Somewhere else by now, such as in the dialog that replaced this one.
      if (at && at !== document.body && !surface.contains(at)) return
      // A trigger of its own wins: Radix gives the focus back to it.
      const own = trigger?.current
      if (own?.isConnected && !own.matches(':disabled')) return
      if (returnFocus(place)) e.preventDefault()
    },
  }
}

/** The ref for a dialog's own trigger. */
export function useTriggerRef(ref?: React.Ref<HTMLButtonElement>): React.RefCallback<HTMLButtonElement> {
  const { trigger } = React.useContext(OverlayContext)
  return React.useMemo(() => composeRefs<HTMLButtonElement>(ref, trigger as React.RefObject<HTMLButtonElement | null> | undefined), [ref, trigger])
}

/** Keeps what it shows while the dialog fades out: what it was about is often gone by then. */
export const WhileOpen = React.memo(
  ({ children }: { open: boolean; children: React.ReactNode }) => children,
  (_, next) => !next.open,
)
