/**
 * Where the focus goes when a dialog closes. Radix gives it back to the
 * dialog's own trigger only. A dialog opened by state, above all from a menu,
 * has none, and the focus would be lost on the page.
 *
 * Where it would not certainly help, it is left where the browser puts it.
 */

export interface Place {
  element: HTMLElement
  /** The address it was on: something else is looked for on that page only. */
  href: string
  /** The row it was in, for when both are gone. */
  row?: Row
  /** Where the dialog or popover around it goes back to, for when that is gone too. */
  before?: Place
}

interface Row {
  element: Element
  /** The list, table body or other element the rows are in. */
  list: Element
  /** The other rows, nearest first: the ones after it, then the ones before. */
  others: Element[]
  /** Which control of the row it was, out of how many. */
  at: number
  count: number
}

const DIALOG = '[role=dialog], [role=alertdialog]'
const ROW = 'tr, li, [role=row], [role=listitem]'
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'
/** Time enough for a list to be loaded again. */
const WATCH_MS = 5000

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

function rowOf(element: HTMLElement): Row | undefined {
  const row = element.closest(ROW)
  const list = row?.parentElement
  if (!row || !list) return undefined
  const rows = [...list.children].filter((c) => c.tagName === row.tagName)
  const i = rows.indexOf(row)
  const controls = [...row.querySelectorAll(FOCUSABLE)]
  // The row can be the control itself.
  const at = element === row ? -1 : controls.indexOf(element)
  return { element: row, list, others: [...rows.slice(i + 1), ...rows.slice(0, i).reverse()], at, count: controls.length }
}

function placeOf(element: HTMLElement, before?: Place, href = location.href): Place {
  return { element, href, row: rowOf(element), before }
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
  // Safari does not focus a button that is clicked: the focus stays on the page's
  // main area, which is not what opened anything.
  if (!element || element.matches('main, [role=main]')) return undefined
  return placeOf(element, around(element))
}

/** Where to go when the dialog or popover around an element is gone with it. */
function around(element: HTMLElement): Place | undefined {
  const surface = element.closest(DIALOG)
  if (!surface) return undefined
  const known = dialogPlaces.get(surface)
  if (known) return known
  // A popover: its button says which one it controls.
  const trigger = surface.id ? document.querySelector<HTMLElement>(`[aria-controls="${surface.id}"]`) : null
  return trigger && !surface.contains(trigger) ? placeOf(trigger, around(trigger)) : undefined
}

function focus(el: HTMLElement, options?: FocusOptions): boolean {
  if (!el.isConnected) return false
  el.focus(options)
  return document.activeElement === el
}

/** The text of a control, unless it has a label of its own, which may well name its row. */
const words = (el: Element) => (el.hasAttribute('aria-label') ? '' : el.textContent)

/**
 * What takes the focus when the row is gone: the control at the same position in
 * the next row, or the one before. Never one that does something else.
 */
function nearby({ element, href, row }: Place): HTMLElement | null {
  // Without its row, or on another page, there is no telling what would help.
  if (!row || row.element.isConnected || href !== location.href) return null
  const popup = element.getAttribute('aria-haspopup')
  for (const other of row.others) {
    if (!other.isConnected) continue
    const controls = other.querySelectorAll(FOCUSABLE)
    if (row.at >= 0 && controls.length !== row.count) continue
    const found = row.at < 0 ? other : controls[row.at]
    if (!(found instanceof HTMLElement) || found.tagName !== element.tagName || found.getAttribute('aria-haspopup') !== popup) continue
    // A menu's button opens the menu of its row, whatever it says.
    if (row.at >= 0 && !popup && words(found) !== words(element)) continue
    if (focus(found, { preventScroll: true })) return found
  }
  // The list is still there, so this is the same view: its surroundings keep the place.
  const boundary = row.list.isConnected ? row.list.closest<HTMLElement>(`main, ${DIALOG}`) : null
  if (!boundary) return null
  if (!boundary.hasAttribute('tabindex')) boundary.tabIndex = -1
  return focus(boundary, { preventScroll: true }) ? boundary : null
}

let unwatch: (() => void) | undefined

/** A list is often loaded again only after the dialog closed: the focus then moves on when its element goes. */
function watch(place: Place): void {
  unwatch?.()
  let current = place
  const observer = new MutationObserver(() => {
    const { element, before, href } = current
    // Rows can come and go around it meanwhile.
    if (element.isConnected) return void (current = placeOf(element, before, href))
    end()
    if (!focused()) returnFocus(current)
  })
  // Somebody who has moved on keeps their own place, also one who only scrolls.
  const moves = ['focusin', 'pointerdown', 'keydown', 'wheel', 'touchmove']
  const end = () => {
    observer.disconnect()
    clearTimeout(timer)
    for (const type of moves) document.removeEventListener(type, end, true)
  }
  const timer = setTimeout(end, WATCH_MS)
  unwatch = end
  observer.observe(document.body, { childList: true, subtree: true })
  for (const type of moves) document.addEventListener(type, end, { capture: true, passive: true })
}

/** Focuses the place, or what is nearest to it. False when there was nothing to focus. */
export function returnFocus(place: Place): boolean {
  const { element, before, href } = place
  if (element.isConnected) {
    // Disabled or hidden: a neighbour would do something else.
    if (!focus(element)) return false
    watch(placeOf(element, before, href))
    return true
  }
  const next = nearby(place)
  if (next) {
    watch(placeOf(next, before, href))
    return true
  }
  return before ? returnFocus(before) : false
}
