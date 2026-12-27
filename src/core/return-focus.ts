/**
 * Where the focus goes when a dialog closes. Radix gives it back to the
 * dialog's own trigger only. A dialog opened by state, above all from a menu,
 * has none, and the focus would be lost on the page.
 */

export interface Place {
  element: HTMLElement
  /** The element and what is around it, each with its position, for when it is gone. */
  path: { parent: Element; index: number }[]
  /** Where the dialog around the element goes back to, for when that dialog is gone too. */
  before?: Place
}

const DIALOG = '[role=dialog], [role=alertdialog]'
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

/** Remembered on the surface of each dialog, for a dialog opened from inside it. */
export const dialogPlaces = new WeakMap<Element, Place>()

let contextOrigin: HTMLElement | null = null

/** A context menu does not say what it belongs to, so this is asked when it opens. */
export function rememberContextOrigin(): void {
  contextOrigin = focused()
}

function focused(): HTMLElement | null {
  if (typeof document === 'undefined') return null
  const el = document.activeElement
  return el instanceof HTMLElement && el !== document.body ? el : null
}

function placeOf(element: HTMLElement, before?: Place): Place {
  const path: Place['path'] = []
  for (let node: Element = element; node.parentElement && node !== document.body; node = node.parentElement) {
    path.push({ parent: node.parentElement, index: Array.prototype.indexOf.call(node.parentElement.children, node) })
  }
  return { element, path, before }
}

/** The place to come back to, asked at the moment a dialog opens. */
export function currentPlace(): Place | undefined {
  let element = focused()
  // An item of a menu goes away with its menu: what opened the menu stays.
  for (let menu = element?.closest('[role=menu]'); menu; menu = element?.closest('[role=menu]')) {
    const id = menu.getAttribute('aria-labelledby')
    const opener = id ? document.getElementById(id) : contextOrigin
    element = opener === element ? null : opener
  }
  if (!element) return undefined
  const dialog = element.closest(DIALOG)
  return placeOf(element, dialog ? dialogPlaces.get(dialog) : undefined)
}

function focus(el: HTMLElement): boolean {
  if (!el.isConnected) return false
  el.focus()
  return document.activeElement === el
}

/** What takes the focus in the place of an element that is gone: the same kind of control in the next row, or the one before. */
function nearby({ element, path }: Place): HTMLElement | null {
  const popup = element.getAttribute('aria-haspopup')
  const alike = (el: HTMLElement) => el.tagName === element.tagName && el.getAttribute('aria-haspopup') === popup
  for (const { parent, index } of path) {
    // Never out of the dialog, and never to the start of the whole page.
    if (parent === document.body) break
    const boundary = parent.matches(`main, ${DIALOG}`)
    if (parent.isConnected) {
      const children = [...parent.children]
      const found = [...children.slice(index), ...children.slice(0, index).reverse()]
        .flatMap((c) => [c, ...c.querySelectorAll(FOCUSABLE)])
        .filter((c): c is HTMLElement => c instanceof HTMLElement && c.matches(FOCUSABLE) && c.tabIndex >= 0)
      const next = [...found.filter(alike), ...found.filter((c) => !alike(c))].find(focus)
      if (next) return next
      if (boundary && parent instanceof HTMLElement) {
        if (!parent.hasAttribute('tabindex')) parent.tabIndex = -1
        if (focus(parent)) return parent
      }
    }
    if (boundary) break
  }
  return null
}

let unwatch: (() => void) | undefined

/** A list is often loaded again only after the dialog closed: the focus then moves on when its element goes. */
function watch(place: Place): void {
  unwatch?.()
  const observer = new MutationObserver(() => {
    if (place.element.isConnected) return
    end()
    if (!focused()) returnFocus(place)
  })
  const end = () => {
    observer.disconnect()
    document.removeEventListener('focusin', end, true)
    document.removeEventListener('pointerdown', end, true)
  }
  unwatch = end
  observer.observe(document.body, { childList: true, subtree: true })
  // Somebody who has moved on keeps their own place.
  document.addEventListener('focusin', end, true)
  document.addEventListener('pointerdown', end, true)
}

/** Focuses the place, or what is nearest to it. False when there was nothing to focus. */
export function returnFocus(place: Place): boolean {
  const element = focus(place.element) ? place.element : nearby(place)
  if (element) {
    watch(element === place.element ? place : placeOf(element, place.before))
    return true
  }
  return place.before ? returnFocus(place.before) : false
}
