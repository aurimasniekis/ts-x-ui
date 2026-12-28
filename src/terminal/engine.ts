import type { ITheme, Terminal } from 'ghostty-web'

/**
 * The terminal's own palette, the same in both modes: programs choose their
 * colours for a dark terminal.
 */
export const terminalTheme = {
  background: '#0d1117',
  foreground: '#d6dde6',
  cursor: '#d6dde6',
  selectionBackground: '#264f78',
  black: '#1b2028',
  red: '#f47067',
  green: '#57ab5a',
  yellow: '#c69026',
  blue: '#539bf5',
  magenta: '#b083f0',
  cyan: '#39c5cf',
  white: '#adbac7',
  brightBlack: '#636e7b',
  brightRed: '#ff938a',
  brightGreen: '#6bc46d',
  brightYellow: '#daaa3f',
  brightBlue: '#6cb6ff',
  brightMagenta: '#dcbdfb',
  brightCyan: '#56d4dd',
  brightWhite: '#cdd9e5',
} satisfies ITheme

type Module = typeof import('ghostty-web')
type Engine = [Module, InstanceType<Module['Ghostty']>]
let wasm: string | undefined
let ready: Promise<Engine> | undefined

/**
 * setTerminalWasm says where the terminal's WebAssembly is served. Call it once, before the first terminal:
 *
 *   import wasm from 'ghostty-web/ghostty-vt.wasm?url'
 *   setTerminalWasm(wasm)
 */
export function setTerminalWasm(url: string) {
  if (url !== wasm) ready = undefined
  wasm = url
}

function load(): Promise<Engine> {
  // ghostty-web's own way is a data: URL, which a content security policy refuses.
  if (!wasm) return Promise.reject(new Error('ts-x-ui: call setTerminalWasm(url) before showing a terminal.'))
  const url = wasm
  ready ??= import('ghostty-web')
    .then(async (m): Promise<Engine> => [m, await m.Ghostty.load(url)])
    .catch((e: unknown) => {
      ready = undefined // try again next time
      throw e
    })
  return ready
}

export interface EngineOptions {
  /** Without it nothing can be typed. */
  onInput?: (data: string) => void
  theme?: ITheme
  scrollback?: number
}

export async function createTerminal(el: HTMLElement, { onInput, theme = terminalTheme, scrollback = 10_000 }: EngineOptions = {}): Promise<Terminal> {
  const [{ Terminal }, ghostty] = await load()
  const font = getComputedStyle(el).getPropertyValue('--font-mono').trim()
  const term = new Terminal({ ghostty, cols: 80, rows: 24, theme, fontSize: MAX_FONT, fontFamily: font || 'ui-monospace, Menlo, monospace', disableStdin: !onInput, scrollback, cursorBlink: false })
  term.open(el)
  if (onInput) term.onData(onInput)
  return term
}

/**
 * With ghostty-web 0.4.0, disposing a terminal that drew a full-screen program
 * can hang the next one's resize unless a full reset (ESC c) is written first.
 */
export function disposeTerminal(term: Terminal) {
  try {
    term.write('\u001bc')
  } finally {
    term.dispose()
  }
}

const MIN_FONT = 8
const MAX_FONT = 13

const canvasOf = (term: Terminal) => term.element?.querySelector('canvas')

/** The width of a cell at each font size that a terminal was drawn with, and of the letter in the font it had then. */
const cellWidths = new WeakMap<Terminal, { letter?: number; cells: Map<number, number> }>()

/** The width of the letter that ghostty-web measures its cells with. It changes when a web font has loaded. */
function letterWidth(term: Terminal) {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return
  ctx.font = `${MAX_FONT}px ${term.options.fontFamily}`
  return ctx.measureText('M').width
}

/** fitFont scales the font so that the columns fit the box; below the smallest size the box scrolls sideways. */
export function fitFont(term: Terminal, box: HTMLElement) {
  const canvas = canvasOf(term)
  if (!canvas) return
  const style = getComputedStyle(box)
  // What the terminal wrote, not what is drawn: with reduced motion the drawn width is 1 ms behind.
  const have = () => parseFloat(canvas.style.width)
  const want = () => box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
  // Not above zero: also when the terminal has written no width yet.
  if (!(have() > 0 && want() > 0)) return
  const letter = letterWidth(term)
  let known = cellWidths.get(term)
  if (!known || known.letter !== letter) {
    // Another font than before: the terminal measures it only when its size changes.
    if (known) for (const size of [MAX_FONT - 0.5, MAX_FONT]) term.options.fontSize = size
    cellWidths.set(term, (known = { letter, cells: new Map() }))
  }
  const { cells } = known
  const draw = (size: number) => {
    term.options.fontSize = size
    cells.set(size, have() / term.cols)
  }
  let next = Math.max(MIN_FONT, Math.min(MAX_FONT, Math.floor(((term.options.fontSize * want()) / have()) * 2) / 2))
  // Drawing is slow and a window that is resized asks for every width, so a size known to be too wide is not drawn again.
  // A larger font is never narrower.
  for (const [size, cell] of cells) if (cell * term.cols > want()) next = Math.max(MIN_FONT, Math.min(next, size - 0.5))
  if (next !== term.options.fontSize) draw(next)
  // A cell is a whole number of px wide, so the width does not scale evenly with the font.
  while (next > MIN_FONT && have() > want()) draw((next -= 0.5))
}

/** followCursor keeps the cursor's row in view as output arrives, unless the viewer scrolled away. Returns the cleanup. */
export function followCursor(term: Terminal, box: HTMLElement): () => void {
  let last = -1
  let frame = 0
  const follow = () => {
    frame = 0
    const canvas = canvasOf(term)
    if (!canvas || term.rows <= 0) return
    const row = canvas.getBoundingClientRect().height / term.rows
    const max = box.scrollHeight - box.clientHeight
    if (row <= 0 || max <= 0) return
    const want = Math.max(0, Math.min(max, (term.buffer.active.cursorY + 3) * row - box.clientHeight))
    if (last >= 0 && Math.abs(box.scrollTop - last) > 2 && Math.abs(box.scrollTop - want) > row * 3) return
    box.scrollTop = want
    last = box.scrollTop
  }
  const later = () => void (frame ||= requestAnimationFrame(follow))
  // ghostty-web 0.4.0 never fires onRender, but onCursorMove when the cursor changes rows.
  const subs = [term.onCursorMove(later), term.onResize(later)]
  const ro = new ResizeObserver(later)
  ro.observe(box)
  return () => {
    cancelAnimationFrame(frame)
    subs.forEach((s) => s.dispose())
    ro.disconnect()
  }
}

/**
 * wheelScrollsBox gives the wheel to the box around the terminal first;
 * ghostty-web would take every wheel event. At the box's ends it goes to the
 * terminal's scrollback. Returns the cleanup.
 */
export function wheelScrollsBox(term: Terminal, box: HTMLElement): () => void {
  term.attachCustomWheelEventHandler((e) => {
    const max = box.scrollHeight - box.clientHeight
    if (max <= 0) return false
    const dy = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? e.deltaY * box.clientHeight : e.deltaY
    if ((dy > 0 && box.scrollTop < max - 1) || (dy < 0 && box.scrollTop > 0)) {
      box.scrollTop = Math.max(0, Math.min(max, box.scrollTop + dy))
      return true
    }
    return false
  })
  return () => term.attachCustomWheelEventHandler(undefined)
}
