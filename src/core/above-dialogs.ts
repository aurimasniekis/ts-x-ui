import { dialogPlaces, placeAt, returnFocus, TOASTS } from './return-focus.js'

/**
 * The element toasts are drawn in. It is a child of the body, beside the
 * dialogs: #root is `isolation: isolate`, so that no z-index of a page reaches
 * over a dialog, and nothing inside it can be above one.
 *
 * Out there a modal dialog still takes a press for one outside it, which closes
 * it, and focus for an escape, which it takes back. Both listen on the
 * document, so what happens in this element is stopped below it. React listens
 * on `surface`, inside, and hears everything but `focusin`.
 *
 * The focus has one rule. The layer remembers where it was before it came in,
 * and gives it back when a toast goes with it or Tab leads out. Focus that is
 * moved elsewhere, by a press or by the application, stays there. Sonner would
 * take it back also from there, such as from a dialog that a toast's button
 * opens. It learns of the focus from `focusin` only, so it is not told.
 */
export function createToastLayer() {
  const host = document.createElement('div')
  host.setAttribute(TOASTS, '')
  // A modal dialog sets `pointer-events: none` on the body.
  host.style.pointerEvents = 'auto'
  const surface = host.appendChild(document.createElement('div'))
  const inside = (at: EventTarget | null) => at instanceof Node && host.contains(at)

  return {
    surface,
    /** Puts the layer into `parent` and returns what takes it out again. */
    attach(parent: HTMLElement): () => void {
      // What has the focus in here.
      let held: Node | undefined
      let tabbing = false

      const giveBack = () => {
        held = undefined
        const place = dialogPlaces.get(host)
        if (place) returnFocus(place)
      }
      const press = (e: Event) => {
        e.stopPropagation()
        tabbing = false
      }
      const key = (e: KeyboardEvent) => (tabbing = e.key === 'Tab')
      const enter = (e: FocusEvent) => {
        e.stopPropagation()
        tabbing = false
        const from = e.relatedTarget
        if (from instanceof HTMLElement && !inside(from)) dialogPlaces.set(host, placeAt(from))
        // The same element again is a window that was left and came back.
        else if (!from && e.target !== held) dialogPlaces.delete(host)
        held = e.target as Node
      }
      const leave = (e: FocusEvent) => {
        e.stopPropagation()
        if (inside(e.relatedTarget)) return
        if (tabbing) {
          tabbing = false
          giveBack()
        } else if (e.relatedTarget) held = undefined
        // To nowhere: a press beside everything, unless its toast went or the window was left.
        else setTimeout(() => held?.isConnected && document.hasFocus() && !inside(document.activeElement) && (held = undefined))
      }
      // The other half of a move in here is told by what lost the focus, which is outside.
      const outside = (e: FocusEvent) => inside(e.relatedTarget) && e.stopPropagation()
      // A toast that goes with the focus in it would leave the focus nowhere.
      const check = () => {
        if (!held || held.isConnected) return
        const at = document.activeElement
        if (!at || at === document.body) giveBack()
        else held = undefined
      }
      const gone = new MutationObserver(check)

      host.addEventListener('pointerdown', press)
      host.addEventListener('keydown', key, true)
      host.addEventListener('focusin', enter, true)
      host.addEventListener('focusout', leave)
      document.documentElement.addEventListener('focusout', outside)
      gone.observe(host, { childList: true, subtree: true })
      parent.append(host)
      return () => {
        gone.disconnect()
        host.removeEventListener('pointerdown', press)
        host.removeEventListener('keydown', key, true)
        host.removeEventListener('focusin', enter, true)
        host.removeEventListener('focusout', leave)
        document.documentElement.removeEventListener('focusout', outside)
        host.remove()
        check()
      }
    },
  }
}
