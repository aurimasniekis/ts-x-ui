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

/** Whether no element has the focus, as after the one that had it has gone. */
const nowhere = () => !document.activeElement || document.activeElement === document.body

/** Focuses what is not a control, such as a table or a row, without scrolling. */
export function focusOn(el: HTMLElement) {
  if (!el.hasAttribute('tabindex')) {
    el.tabIndex = -1
    // Not while only the window loses the focus: that would take it from the element.
    el.addEventListener('blur', () => document.activeElement !== el && el.removeAttribute('tabindex'))
  }
  el.focus({ preventScroll: true })
}

/**
 * For what goes away once loading works, or once it has failed again. Call it
 * while the element is still on the page: when it holds the focus, the focus
 * moves to the table, the cards or the error that are there instead.
 */
export function handOverFocus(el: HTMLElement) {
  if (!el.contains(document.activeElement)) return
  const root = el.closest('[data-table-root]')
  // Once it is gone, and what takes its place is there.
  queueMicrotask(() => {
    const to = root?.isConnected && nowhere() && root.querySelector<HTMLElement>('[data-table-main]')
    if (to) focusOn(to)
  })
}

/**
 * Around what goes away. `main` makes it a place for the focus itself. With
 * `onGone` the caller says where the focus goes, after the same render.
 */
export function KeepFocus({ main, onGone, children }: { main?: boolean; onGone?: (root: Element) => void; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const gone = React.useRef(onGone)
  React.useLayoutEffect(() => {
    gone.current = onGone
  })
  React.useLayoutEffect(() => {
    const el = ref.current!
    return () => {
      if (!gone.current) return handOverFocus(el)
      const root = el.closest('[data-table-root]')
      if (root && el.contains(document.activeElement)) gone.current(root)
    }
  }, [])
  return (
    <div ref={ref} data-table-main={main ? '' : undefined}>
      {children}
    </div>
  )
}
