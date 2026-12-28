// A send that is refused leaves the focus on the button: the wrong field has to
// be looked for, and a screen reader says nothing of it.

import * as React from 'react'
import { focusWrong } from './focus-wrong.js'

const DIALOG = '[role=dialog], [role=alertdialog]'
/** Pressed alone, such as to silence a screen reader, these do nothing. */
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Insert'])
const ACTIONS = ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown', 'input']
/**
 * A wrong field says so with aria-invalid. Where the role of the element does not
 * allow that, as of a button, with data-tsxui-wrong.
 */
// React writes `data-tsxui-wrong={false}` as "false".
const WRONG = '[aria-invalid="true"], [data-tsxui-wrong]:not([data-tsxui-wrong="false"])'
/** How long the message of a refusal may take to be drawn. */
const FRAMES = 10

/**
 * Starts to watch a send. Call the result once the check or the server has
 * answered: with true when the form is wrong, and its first wrong field that
 * can take the focus gets it in the next frame, or a few later. Not when the
 * reader has moved on meanwhile.
 *
 * `otherwise` selects a field for a refusal that no field is marked for. It gets
 * the focus only when the send has lost it: from the button, or to nowhere.
 */
export function watchSend(form: HTMLElement) {
  const doc = form.ownerDocument
  const win = doc.defaultView!
  const root = form.getRootNode() as Document | ShadowRoot
  const from = root.activeElement
  const before = new Set(doc.querySelectorAll(DIALOG))
  // A dialog that the send itself opened, to confirm it or to ask for the
  // password: what is done there is a step of the send.
  const sends = () => Array.from((form as HTMLFormElement).elements as HTMLCollectionOf<HTMLButtonElement>).filter((b) => b.type === 'submit')
  const asking = (at: EventTarget | null) => {
    const dialog = at instanceof win.Element ? at.closest(DIALOG) : null
    return dialog && !before.has(dialog) ? dialog : null
  }
  // The send button pressed again, as in a double click, or Enter once more.
  // While it is busy it lets the pointer through, so the place counts too.
  const again = (e: Event) => {
    const key = e instanceof win.KeyboardEvent ? e.key : undefined
    if (key === 'Enter' && e.target === from) return true
    const point = e.type === 'touchstart' ? (e as TouchEvent).touches[0] : e.type === 'pointerdown' ? (e as PointerEvent) : undefined
    if (!point && key !== 'Enter' && key !== ' ') return false
    const buttons = sends()
    if (buttons.some((b) => b.contains(e.target as Node))) return true
    if (!point) return false
    const on = (r: DOMRect) => r.width > 0 && point.clientX >= r.left && point.clientX <= r.right && point.clientY >= r.top && point.clientY <= r.bottom
    return buttons.some((b) => on(b.getBoundingClientRect()))
  }
  let moved = false
  let frame = 0
  const note = (e: Event) => {
    if (!asking(e.target) && !again(e) && !(e instanceof win.KeyboardEvent && MODIFIERS.has(e.key))) moved = true
  }
  for (const type of ACTIONS) doc.addEventListener(type, note, true)
  const end = () => {
    moved = true
    win.cancelAnimationFrame(frame)
    for (const type of ACTIONS) doc.removeEventListener(type, note, true)
  }
  // Looks again where the message is drawn later than the answer.
  const look = (left: number, otherwise: string | undefined) => {
    if (moved || !form.isConnected) return end()
    const at = root.activeElement
    // Focus that went elsewhere stays there. The dialog around the form takes it
    // when the button that had it goes, and a dialog of the send may still be closing.
    if (at && at !== from && at !== doc.body && !at.contains(form) && asking(at)?.getAttribute('data-state') !== 'closed') return end()
    // In the order of the page. One in a part that is hidden cannot take it.
    for (const field of form.querySelectorAll<HTMLElement>(WRONG)) {
      focusWrong(field)
      if (field.contains(root.activeElement)) return end()
    }
    if (left > 1) {
      frame = win.requestAnimationFrame(() => look(left - 1, otherwise))
      return
    }
    const lost = !at || at === doc.body || at.contains(form) || sends().includes(at as HTMLButtonElement)
    // Not while the form cannot be sent again, as when an application blocks it for a time.
    const blocked = sends().length > 0 && sends().every((b) => b.disabled)
    const field = otherwise && lost && !blocked ? form.querySelector<HTMLElement>(otherwise) : null
    if (field) focusWrong(field)
    end()
  }
  const answer = (wrong: boolean, otherwise?: string) => {
    if (!wrong || moved) return end()
    frame = win.requestAnimationFrame(() => look(FRAMES, otherwise))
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
