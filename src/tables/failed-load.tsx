import * as React from 'react'
import { claimLapse, useLapsed } from '../api/session-lapse.js'

/** Whether the sign-in dialog has taken the error over, so that nothing is said behind it. */
export function useAskedToSignIn(error: unknown): boolean {
  const [, redraw] = React.useReducer((n: number) => n + 1, 0)
  React.useLayoutEffect(() => {
    // It only loaded something: there is no action to report as not done.
    if (error && claimLapse(error, true)) redraw()
  }, [error])
  return useLapsed(error)
}

/**
 * Around what goes away once loading works. When it goes while it holds the
 * focus, the focus moves to the table or the cards, not to the page.
 */
export function KeepFocus({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    const el = ref.current!
    return () => {
      if (!el.contains(document.activeElement)) return
      const root = el.closest('[data-table-root]')
      // Once it is gone, and the cards that take its place are there.
      queueMicrotask(() => {
        const to = root?.isConnected && (!document.activeElement || document.activeElement === document.body) && root.querySelector<HTMLElement>('[data-table-main]')
        if (!to) return
        to.tabIndex = -1
        to.focus({ preventScroll: true })
      })
    }
  }, [])
  return <div ref={ref}>{children}</div>
}
