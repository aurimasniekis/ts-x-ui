// A wrong field takes the focus so that it is seen. The browser only looks at
// the field: its message can stay below the visible part, or a bar that sticks
// can lie over both.

/** Between what is shown and the edge it is scrolled to. */
const GAP = 8
/** How long a message, a bar or a keyboard may still come after the focus. */
const SETTLE = 1000

let stop: (() => void) | undefined

/**
 * Focuses a wrong field and scrolls until its label, itself and its message are
 * in view. Where they already are, nothing moves.
 */
export function focusWrong(field: HTMLElement) {
  stop?.()
  // Not where the focus is already: WebKit then moves the caret of a date or time field to its first part.
  if ((field.getRootNode() as Document | ShadowRoot).activeElement !== field) field.focus({ preventScroll: true })
  // A group, such as of radio buttons, hands the focus to one of its own.
  if (!field.contains((field.getRootNode() as Document | ShadowRoot).activeElement)) return
  // Sideways, and boxes that only clip. Up and down is corrected below.
  field.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  reveal(field)
  stop = follow(field)
}

/** Reveals again as things arrive, until somebody does something. */
function follow(field: HTMLElement): () => void {
  const doc = field.ownerDocument
  const win = doc.defaultView!
  let frame = 0
  const again = () => {
    frame ||= win.requestAnimationFrame(() => {
      frame = 0
      if (field.isConnected) reveal(field)
    })
  }
  const changes = new win.MutationObserver(again)
  changes.observe(doc.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-describedby', 'class', 'hidden', 'style'] })
  // The keyboard of a phone, and a sheet that moves to stay above it.
  win.visualViewport?.addEventListener('resize', again)
  doc.addEventListener('transitionend', again, true)
  // `input` alone is what dictation and a paste from a menu give.
  const theirs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'input']
  const left = (e: FocusEvent) => {
    if (!field.contains(e.relatedTarget as Node | null)) end()
  }
  const end = () => {
    changes.disconnect()
    win.cancelAnimationFrame(frame)
    win.clearTimeout(timer)
    win.visualViewport?.removeEventListener('resize', again)
    doc.removeEventListener('transitionend', again, true)
    for (const type of theirs) doc.removeEventListener(type, end, true)
    field.removeEventListener('focusout', left)
  }
  const timer = win.setTimeout(end, SETTLE)
  for (const type of theirs) doc.addEventListener(type, end, true)
  field.addEventListener('focusout', left)
  again()
  return end
}

/** Scrolls each box around the field, from the inner one out. */
function reveal(field: HTMLElement) {
  if (!field.getClientRects().length) return
  const doc = field.ownerDocument
  const root = doc.documentElement
  const style = (el: Element) => doc.defaultView!.getComputedStyle(el)
  const labels = [...labelsOf(field), ...referred(field, 'aria-labelledby')]
  // A group of radio buttons says its message at the one that has the focus.
  const active = (field.getRootNode() as Document | ShadowRoot).activeElement
  const parts = active && active !== field && field.contains(active) ? [field, active] : [field]
  const messages = parts.flatMap((el) => [...referred(el, 'aria-describedby'), ...referred(el, 'aria-errormessage')])
  // Beside the path to the field: only there can something stick over it.
  let beside: Element[] = []
  for (let child: Element = field, el = field.parentElement; el; child = el, el = el.parentElement) {
    beside.push(...[...el.children].filter((c) => c !== child).flatMap(withCells))
    const css = style(el)
    const page = el === root || (el === doc.body && style(root).overflowY === 'visible')
    if (!page && !/^(visible|clip)?$/.test(css.overflowY)) {
      if (/auto|scroll|overlay/.test(css.overflowY) && el.scrollHeight > el.clientHeight) scroll(el, field, labels, messages, beside)
      // What sticks in this box sticks to it, also with nothing to scroll: it covers nothing outside.
      beside = []
    }
    // A dialog or drawer: what is behind it stays where it is.
    if (css.position === 'fixed') return
  }
  scroll(doc.scrollingElement ?? root, field, labels, messages, beside)
}

/**
 * The labels of the field and of what it is a part of: the label of a group, such
 * as of checkboxes, names the group and not the one that has the focus.
 */
function labelsOf(field: HTMLElement): Element[] {
  const own = (field as HTMLInputElement).labels
  const found: Element[] = [...(own ?? [])]
  for (let el: Element | null = own ? field.parentElement : field; el; el = el.parentElement)
    if (el.id) found.push(...(field.getRootNode() as Document).querySelectorAll(`label[for="${CSS.escape(el.id)}"]`))
  return found
}

/** The head or foot of a table with its rows and cells: it is often the cells that stick. */
const withCells = (el: Element) => (el.tagName === 'THEAD' || el.tagName === 'TFOOT' ? [el, ...el.querySelectorAll(':scope > tr, :scope > tr > *')] : [el])

const referred = (el: Element, attribute: string) => (el.getAttribute(attribute)?.split(/\s+/) ?? []).flatMap((id) => (el.getRootNode() as Document).getElementById?.(id) ?? [])

function scroll(box: Element, field: HTMLElement, labels: Element[], messages: Element[], beside: Element[]) {
  const doc = field.ownerDocument
  const win = doc.defaultView!
  const isPage = box === (doc.scrollingElement ?? doc.documentElement)
  const style = win.getComputedStyle(box)
  const number = (value: string) => parseFloat(value) || 0

  // A group can be taller than the room: then the part that has the focus is what must be seen.
  const active = (field.getRootNode() as Document | ShadowRoot).activeElement
  const own = (active && field.contains(active) ? active : field).getBoundingClientRect()
  // Only what this box can move: not what is outside it, or stuck apart from the field.
  const moves = (e: Element) => {
    if (!box.contains(e)) return false
    for (let el: Element | null = e; el && el !== box; el = el.parentElement) if (!el.contains(field) && win.getComputedStyle(el).position === 'sticky') return false
    return true
  }
  const rects = (els: Element[]) => els.filter(moves).map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0)
  const texts = rects(messages)
  // A message can be above its field, as that of a list above the button that adds
  // to it. With one below, what is above only introduces the field.
  const head = texts.some((r) => r.bottom > own.bottom) ? own.top : Math.min(own.top, ...texts.map((r) => r.top))
  const first = Math.min(head, ...rects(labels).map((r) => r.top))
  const last = Math.max(own.bottom, ...texts.map((r) => r.bottom))

  // The room there is in this box.
  const start = isPage ? 0 : box.getBoundingClientRect().top + box.clientTop
  const end = isPage ? win.innerHeight : start + box.clientHeight
  const seen = win.visualViewport
  let top = Math.max(start + number(style.scrollPaddingTop), seen?.offsetTop ?? 0)
  let bottom = Math.min(end - number(style.scrollPaddingBottom), seen ? seen.offsetTop + seen.height : end)

  // Less what lies over its edges.
  const under = (r: DOMRect) => r.height > 0 && r.left < own.right && r.right > own.left
  for (const el of beside) {
    const css = win.getComputedStyle(el)
    if (css.position !== 'sticky') continue
    const r = el.getBoundingClientRect()
    if (!under(r)) continue
    // Where it sticks, which is not where it is now. A bar for the bottom can
    // only lie over what comes before it, one for the top over what comes after.
    const after = field.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
    if (after && css.bottom !== 'auto') bottom = Math.min(bottom, end - number(css.bottom) - (isPage ? 0 : number(style.paddingBottom)) - r.height)
    else if (!after && css.top !== 'auto') top = Math.max(top, start + number(css.top) + (isPage ? 0 : number(style.paddingTop)) + r.height)
  }
  // The bars of the library that are fixed to the window say so. An application
  // uses scroll-padding for its own.
  if (isPage)
    for (const el of doc.querySelectorAll<HTMLElement>('[data-tsxui-covers]')) {
      const r = el.getBoundingClientRect()
      if (!under(r)) continue
      if (el.dataset.tsxuiCovers === 'top') top = Math.max(top, r.bottom)
      else bottom = Math.min(bottom, r.top)
    }

  const by = distance({ first, field: head, last }, top, bottom)
  if (by) box.scrollBy({ top: by, behavior: 'instant' })
}

/**
 * How far to scroll, down being positive. The field comes before its message,
 * and the message before the label.
 */
export function distance(at: { first: number; field: number; last: number }, top: number, bottom: number): number {
  const room = bottom - top - 2 * GAP
  const from = at.last - at.first <= room ? at.first : at.field
  // All of it does not fit: the field at the top leaves the message the most.
  if (at.last - from > room) return at.field >= top && at.last <= bottom ? 0 : at.field - top - GAP
  if (at.last > bottom) return at.last - bottom + GAP
  if (from < top) return from - top - GAP
  return 0
}
