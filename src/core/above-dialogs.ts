/**
 * The element toasts are drawn in. It is a child of the body, beside the
 * dialogs: #root is `isolation: isolate`, so that no z-index of a page reaches
 * over a dialog, and nothing inside it can be above one.
 *
 * Out there a modal dialog still takes a press for one outside it, which closes
 * it, and focus for an escape, which it takes back. Both listen on the
 * document, so what happens in this element is stopped below it. React listens
 * on `surface`, inside, and hears everything.
 */
export function createToastLayer() {
  const host = document.createElement('div')
  host.dataset.txuToasts = ''
  // A modal dialog sets `pointer-events: none` on the body.
  host.style.pointerEvents = 'auto'
  const surface = host.appendChild(document.createElement('div'))

  return {
    surface,
    /** Puts the layer into `parent` and returns what takes it out again. */
    attach(parent: HTMLElement): () => void {
      // What had the focus before it came in here, and what has it in here.
      let from: HTMLElement | undefined
      let held: Node | undefined

      const stop = (e: Event) => e.stopPropagation()
      const enter = (e: FocusEvent) => {
        e.stopPropagation()
        held = e.target as Node
        if (e.relatedTarget instanceof HTMLElement && !host.contains(e.relatedTarget)) from = e.relatedTarget
      }
      // The other half of a move in here is told by what lost the focus, which is outside.
      const leave = (e: FocusEvent) => {
        if (e.relatedTarget instanceof Node && host.contains(e.relatedTarget)) e.stopPropagation()
      }
      // A toast that goes with the focus in it would leave the focus nowhere.
      const gone = new MutationObserver(() => {
        if (!held || held.isConnected) return
        held = undefined
        const at = document.activeElement
        if ((!at || at === document.body) && from?.isConnected) from.focus({ preventScroll: true })
      })

      host.addEventListener('pointerdown', stop)
      host.addEventListener('focusin', enter)
      host.addEventListener('focusout', stop)
      document.documentElement.addEventListener('focusout', leave)
      gone.observe(host, { childList: true, subtree: true })
      parent.append(host)
      return () => {
        gone.disconnect()
        host.removeEventListener('pointerdown', stop)
        host.removeEventListener('focusin', enter)
        host.removeEventListener('focusout', stop)
        document.documentElement.removeEventListener('focusout', leave)
        host.remove()
      }
    },
  }
}
