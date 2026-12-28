// A send that is refused leaves the focus on the button: the wrong field has to
// be looked for, and a screen reader says nothing of it.

import * as React from 'react'
import { focusWrong } from './focus-wrong.js'

const DIALOG = '[role=dialog], [role=alertdialog]'
/** Pressed alone, such as to silence a screen reader, these do nothing. */
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Insert'])
const ACTIONS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'input']

/**
 * Starts to watch a send. Call the result once the check or the server has
 * answered: with true when the form is wrong, and its first wrong field that
 * can take the focus gets it in the next frame. Not when the reader has moved
 * on meanwhile.
 */
export function watchSend(form: HTMLElement) {
  const doc = form.ownerDocument
  const win = doc.defaultView!
  const root = form.getRootNode() as Document | ShadowRoot
  const from = root.activeElement
  const before = new Set(doc.querySelectorAll(DIALOG))
  // A dialog that the send itself opened, to confirm it or to ask for the
  // password: what is done there is a step of the send.
  const asking = (at: EventTarget | null) => {
    const dialog = at instanceof win.Element ? at.closest(DIALOG) : null
    return dialog && !before.has(dialog) ? dialog : null
  }
  let moved = false
  let frame = 0
  const note = (e: Event) => {
    if (!asking(e.target) && !(e instanceof win.KeyboardEvent && MODIFIERS.has(e.key))) moved = true
  }
  for (const type of ACTIONS) doc.addEventListener(type, note, true)
  const end = () => {
    moved = true
    win.cancelAnimationFrame(frame)
    for (const type of ACTIONS) doc.removeEventListener(type, note, true)
  }
  const answer = (wrong: boolean) => {
    if (!wrong || moved) return end()
    frame = win.requestAnimationFrame(() => {
      const still = !moved && form.isConnected
      end()
      if (!still) return
      const at = root.activeElement
      // Focus that went elsewhere stays there. A dialog of the send may still be closing.
      if (at && at !== from && at !== doc.body && asking(at)?.getAttribute('data-state') !== 'closed') return
      // In the order of the page. One in a part that is hidden cannot take it.
      for (const field of form.querySelectorAll<HTMLElement>('[aria-invalid="true"]')) {
        focusWrong(field)
        if (field.contains(root.activeElement)) return
      }
    })
  }
  return { answer, end }
}

/** watchSend for a component: a new send, or the form going away, ends the last one. */
export function useWatchSend() {
  const last = React.useRef<ReturnType<typeof watchSend>>(undefined)
  React.useEffect(() => () => last.current?.end(), [])
  return React.useCallback((form: HTMLElement) => {
    last.current?.end()
    last.current = watchSend(form)
    return last.current.answer
  }, [])
}
