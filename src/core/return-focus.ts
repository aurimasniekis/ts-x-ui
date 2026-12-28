/**
 * Where the focus goes when a dialog closes. Radix gives it back to the
 * dialog's own trigger only. A dialog opened by state, above all from a menu,
 * has none, and the focus would be lost on the page.
 *
 * Where it would not certainly help, it is left where the browser puts it.
 */

export interface Place {
  element: HTMLElement
  /** The dialog or popover it was in. */
  surface: HTMLElement | null
  /** The address it was on. */
  href: string
  /** The row it was in, for when both are gone. */
  row?: Row
  /** Where the dialog or popover around it goes back to, for when that is gone too. */
  before?: Place
}

interface Row {
  element: Element
  /** The other rows, nearest first: the ones after it, then the ones before. */
  others: Element[]
  /** Which control of the row it was, out of how many. */
  at: number
  count: number
}

const DIALOG = '[role=dialog], [role=alertdialog]'
const ROW = 'tr, li, [role=row], [role=listitem]'
const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'
/** The attribute of the element that toasts are drawn in. */
export const TOASTS = 'data-txu-toasts'
/** Time enough for a list to be loaded again. */
const WATCH_MS = 5000

/** Remembered on the surface of each dialog, for a dialog opened from inside it, and on the element of the toasts. */
export const dialogPlaces = new WeakMap<Element, Place>()

let contextOrigin: HTMLElement | null = null

/** A Back or Forward that is being undone: the address it went to, and the page's own. */
let undone: { from: string; to: string } | undefined

/**
 * For a router that holds back a Back or Forward: the address has changed before
 * it can ask, and it goes back only afterwards. Call this before saying no, so
 * that a dialog opened meanwhile still knows its page.
 */
export function undoingTraversal(): void {
  const from = location.href
  window.addEventListener('popstate', () => (undone = { from, to: location.href }), { once: true })
}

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
  if (!row?.parentElement) return undefined
  const rows = [...row.parentElement.children].filter((c) => c.tagName === row.tagName)
  const i = rows.indexOf(row)
  const controls = [...row.querySelectorAll(FOCUSABLE)]
  const at = element === row ? -1 : controls.indexOf(element)
  return { element: row, others: [...rows.slice(i + 1), ...rows.slice(0, i).reverse()], at, count: controls.length }
}

/** Where the focus was before it went to a toast, when `at` is in one. A toast goes by itself, so it is no place to come back to. */
export const placeBeforeToast = (at: Element | null | undefined): Place | undefined => dialogPlaces.get(at?.closest(`[${TOASTS}]`) as Element)

function placeOf(element: HTMLElement, before?: Place, href = location.href): Place {
  return { element, href, before, row: rowOf(element), surface: element.closest<HTMLElement>(DIALOG) }
}

/** The place of an element that has or had the focus. */
export const placeAt = (element: HTMLElement): Place => placeOf(element, around(element))

/** The button of a menu or popover, which says what it controls. */
const controller = (surface: Element) => (surface.id ? document.querySelector<HTMLElement>(`[aria-controls="${surface.id}"]`) : null)

/** The place to come back to, asked at the moment a dialog opens. */
export function currentPlace(): Place | undefined {
  undone = undefined
  let element = focused()
  if (element?.closest(`[${TOASTS}]`)) {
    const place = placeBeforeToast(element)
    if (!place?.element.isConnected) return place
    element = place.element
  }
  // An item of a menu goes away with its menu: what opened the menu stays.
  for (let menu = element?.closest('[role=menu]'); menu; menu = element?.closest('[role=menu]')) {
    // A button with an id of its own is not the one the menu is labelled by, and a menu
    // that is closing is no longer controlled by its button: so both are asked.
    const opener: HTMLElement | null = document.getElementById(menu.getAttribute('aria-labelledby') ?? '') ?? controller(menu) ?? contextOrigin
    element = opener === element ? null : opener
  }
  // Safari does not focus a button that is clicked: the focus stays on the page's
  // main area, which is not what opened anything.
  if (!element || element.matches('main, [role=main]')) return undefined
  return placeAt(element)
}

/** Where to go when the dialog or popover around an element is gone with it. */
function around(element: HTMLElement): Place | undefined {
  const surface = element.closest(DIALOG)
  if (!surface) return undefined
  const known = dialogPlaces.get(surface)
  if (known) return known
  const trigger = controller(surface) // A popover.
  return trigger && !surface.contains(trigger) ? placeAt(trigger) : undefined
}

function focus(el: HTMLElement): boolean {
  if (!el.isConnected) return false
  // What is on screen stays: the element can be far from where somebody has scrolled to.
  el.focus({ preventScroll: true })
  return document.activeElement === el
}

/** The path of an address, also where a router keeps it in the hash. */
function path(href: string): string {
  const { pathname, hash } = new URL(href)
  return pathname + (/^#!?\/[^?]*/.exec(hash)?.[0] ?? '')
}

const label = (el: Element) => (el.hasAttribute('aria-labelledby') ? '' : (el.getAttribute('aria-label') ?? el.textContent ?? '')).trim()

/** A label without what its row is about, in any language: "Delete Bob" in Bob's row is "Delete". */
function verb(control: Element, row: Element): string {
  let rest = label(control)
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
  const parts: string[] = []
  for (let text = texts.nextNode(); text; text = texts.nextNode()) {
    const part = text.textContent?.trim()
    if (part && !control.contains(text)) parts.push(part)
  }
  // The longest first: the initials before a name are part of it, and would break it up.
  for (const part of parts.sort((a, b) => b.length - a.length)) rest = rest.split(part).join(' ')
  return rest.replace(/\s+/g, ' ').trim()
}

/** Whether two controls say that they do the same. When in doubt, they do not. */
function alike(a: Element, rowA: Element, b: Element, rowB: Element): boolean {
  if (!label(a) || !label(b)) return false
  if (label(a) === label(b)) return true
  const rest = verb(a, rowA)
  return rest !== '' && rest === verb(b, rowB)
}

/**
 * Focuses what takes over when the row is gone: the control at the same position
 * in the next row, or the one before. A label that says the same once the row's own
 * text is taken out is taken to do the same. Where the action's word is in that text
 * too, another action can match ("Pause job" beside "Delete job" both become "job"):
 * the focus moves there, and nothing runs.
 */
function nearby({ element, href, row }: Place): HTMLElement | null {
  // Without its row, or at another address, there is no telling what would help.
  if (!row || row.element.isConnected || href !== location.href) return null
  for (const other of row.others) {
    if (!other.isConnected) continue
    const controls = other.querySelectorAll(FOCUSABLE)
    // The row can be the control itself.
    const found = row.at < 0 ? other : controls.length === row.count ? controls[row.at] : null
    if (!(found instanceof HTMLElement) || found.tagName !== element.tagName || found.getAttribute('aria-haspopup') !== element.getAttribute('aria-haspopup')) continue
    if (row.at >= 0 && !alike(element, row.element, found, other)) continue
    if (focus(found)) return found
  }
  return null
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

/**
 * Like `returnFocus`, also for a control that is still disabled, such as a button
 * whose request is being finished: it gets the focus once it is enabled again,
 * unless somebody has moved on by then.
 */
export function returnFocusWhenEnabled(place: Place): void {
  const { element } = place
  if (!element.matches(':disabled')) return void returnFocus(place)
  const moves = ['focusin', 'pointerdown', 'keydown', 'wheel', 'touchmove']
  const observer = new MutationObserver(() => {
    if (element.matches(':disabled')) return
    end()
    if (!focused()) returnFocus(place)
  })
  const end = () => {
    observer.disconnect()
    clearTimeout(timer)
    for (const type of moves) document.removeEventListener(type, end, true)
  }
  const timer = setTimeout(end, WATCH_MS)
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
  for (const type of moves) document.addEventListener(type, end, { capture: true, passive: true })
}

/**
 * Tells `keep` which control was focused or pressed last, outside `surface`.
 * A button loses the focus when it is disabled for its request, and Safari does not
 * focus one that is pressed, so asking when a dialog opens can be too late.
 */
export function lastPlace(surface: string, keep: (place: Place | undefined) => void): () => void {
  const note = (e: Event) => {
    const at = e.target instanceof Element ? e.target.closest<HTMLElement>(FOCUSABLE) : null
    if (at?.closest(surface)) return
    // Safari gives the focus to the main area when a button in it is pressed.
    if (e.type === 'focusin' && at?.matches('main, [role=main]')) return
    keep(at && !at.matches('main, [role=main]') ? placeAt(at) : undefined)
  }
  const types = ['focusin', 'pointerdown']
  for (const type of types) document.addEventListener(type, note, true)
  return () => {
    for (const type of types) document.removeEventListener(type, note, true)
  }
}

/** Focuses the place, or what is nearest to it. False when there was nothing to focus. */
export function returnFocus(place: Place): boolean {
  const { element, surface, before, href } = place
  // Somebody who is on another page by now has no use for what they left.
  const on = undone?.from === href ? [href, undone.to] : [href]
  if (!on.some((page) => path(page) === path(location.href))) return false
  const to = element.isConnected ? (focus(element) ? element : null) : nearby(place)
  if (to) {
    watch(placeOf(to, before, href))
    return true
  }
  // While the dialog around it is open, the focus never goes to something under it.
  if (surface?.isConnected && surface.dataset.state !== 'closed') return focus(surface)
  // Disabled or hidden, but there: a neighbour would do something else.
  return !element.isConnected && before ? returnFocus(before) : false
}
