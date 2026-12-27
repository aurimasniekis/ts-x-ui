import * as React from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../core/cn.js'
import { mergeComponents, type Density, type Theme, type Vars } from './create-theme.js'
import { ThemeContext, type ModePreference, type ThemeState } from './context.js'
import type { ThemeComponents } from './registry.js'

export interface ThemePreference {
  mode?: ModePreference
  density?: Density
}

/** Keeps the choice of mode and density. The default writes to localStorage. */
export interface ThemeStorage {
  load: () => ThemePreference
  save: (p: ThemePreference) => void
}

/** The key themeInitScript reads as well. */
export const THEME_STORAGE_KEY = 'ts-x-ui.theme'

export function localThemeStorage(key = THEME_STORAGE_KEY): ThemeStorage {
  return {
    load: () => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? '{}') as ThemePreference
      } catch {
        return {}
      }
    },
    save: (p) => {
      try {
        localStorage.setItem(key, JSON.stringify(p))
      } catch {
        // Storage is off: the choice lasts until the page is closed.
      }
    },
  }
}

export interface ThemeProviderProps {
  children: React.ReactNode
  theme?: Theme
  /** Controlled mode. */
  mode?: ModePreference
  defaultMode?: ModePreference
  onModeChange?: (mode: ModePreference) => void
  density?: Density
  defaultDensity?: Density
  onDensityChange?: (density: Density) => void
  /** Where the outermost provider keeps the choices; false keeps them only while the page is open. */
  storage?: ThemeStorage | false
  /** Component settings on top of the theme's. */
  components?: ThemeComponents
  /**
   * The outermost provider styles the whole document. A nested one, or one
   * with `scoped`, wraps its children in an element of its own.
   */
  scoped?: boolean
  className?: string
  style?: React.CSSProperties
}

const LIGHT = '(prefers-color-scheme: light)'

function useSystemMode(): 'dark' | 'light' {
  return React.useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(LIGHT)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => (window.matchMedia(LIGHT).matches ? 'light' : 'dark'),
    () => 'dark',
  )
}

/** useApplyVars keeps CSS variables on an element without touching its other inline styles. */
function useApplyVars(el: HTMLElement | null, vars: Vars, mode: string, density: string) {
  React.useLayoutEffect(() => {
    if (!el) return
    el.dataset.theme = mode
    el.dataset.density = density
    for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v)
    return () => Object.keys(vars).forEach((k) => el.style.removeProperty(k))
  }, [el, vars, mode, density])
}

let warnedOfRootOverflow = false

/** How long an overflow has to stay to be taken for the application's own, and not for a lock of a moment. */
const ROOT_OVERFLOW_WAIT = 1000

function hasRootOverflow(root: HTMLElement) {
  if (warnedOfRootOverflow || root.dataset.scrollbar === 'auto') return false
  const { overflowX, overflowY } = getComputedStyle(root)
  if (![overflowX, overflowY].some((v) => v && v !== 'visible')) return false
  // A page that scrolls inside its own boxes hides both of <body> too. The check counts that as
  // fine and stays quiet, also where an overflow on <html> still scrolls part of the page away.
  const body = getComputedStyle(document.body)
  return body.overflowX !== 'hidden' || body.overflowY !== 'hidden'
}

/** Says why a page with an overflow on <html> scrolls wrongly: the scrollbar rule of the styles is on <body>. */
function warnOfRootOverflow() {
  warnedOfRootOverflow = true
  console.warn('ts-x-ui: <html> has an overflow of its own, so <body> scrolls by itself: sticky parts do not stay and there is a second scrollbar track. Move the overflow to <body>, or set <html data-scrollbar="auto">.')
}

/** ThemeProvider applies a theme, and gives components their defaults. Providers nest. */
export function ThemeProvider({ children, theme: own, mode: modeProp, defaultMode, onModeChange, density: densityProp, defaultDensity, onDensityChange, storage, components, scoped, className, style }: ThemeProviderProps) {
  const parent = React.useContext(ThemeContext)
  const nested = scoped || parent.depth > 0
  const store = React.useMemo(() => (storage === false || nested ? undefined : (storage ?? localThemeStorage())), [storage, nested])
  const [chosen, setChosen] = React.useState<ThemePreference>(() => store?.load() ?? {})
  const system = useSystemMode()

  const theme = own ?? parent.theme
  const preference = modeProp ?? chosen.mode ?? defaultMode ?? (parent.depth > 0 ? parent.preference : 'dark')
  const mode = preference === 'system' ? system : preference
  const density = densityProp ?? chosen.density ?? defaultDensity ?? parent.density

  const callbacks = React.useRef({ onModeChange, onDensityChange })
  React.useEffect(() => {
    callbacks.current = { onModeChange, onDensityChange }
  })
  const choose = React.useCallback(
    (p: ThemePreference) =>
      setChosen((old) => {
        const next = { ...old, ...p }
        store?.save(next)
        return next
      }),
    [store],
  )
  const setMode = React.useCallback(
    (m: ModePreference) => {
      choose({ mode: m })
      callbacks.current.onModeChange?.(m)
    },
    [choose],
  )
  const setDensity = React.useCallback(
    (d: Density) => {
      choose({ density: d })
      callbacks.current.onDensityChange?.(d)
    },
    [choose],
  )

  const vars = React.useMemo<Vars>(() => ({ ...theme.vars, ...theme[mode] }), [theme, mode])
  const [scope, setScope] = React.useState<HTMLElement | null>(null)
  const [portal, setPortal] = React.useState<HTMLElement | null>(null)
  const root = nested || typeof document === 'undefined' ? null : document.documentElement
  useApplyVars(root, vars, mode, density)
  useApplyVars(scope, vars, mode, density)
  useApplyVars(portal, vars, mode, density)

  React.useLayoutEffect(() => {
    if (!root) return
    const color = getComputedStyle(root).getPropertyValue('--bg-canvas').trim()
    if (color) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  }, [root, vars, mode])

  // A hint for development. It looks when the page has loaded, and again a moment
  // later before it says anything.
  React.useEffect(() => {
    // Bundlers replace this, and drop the hint from a production build.
    if (process.env.NODE_ENV === 'production' || !root) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = () => {
      timer = setTimeout(() => {
        if (!hasRootOverflow(root)) return
        timer = setTimeout(() => {
          if (hasRootOverflow(root)) warnOfRootOverflow()
        }, ROOT_OVERFLOW_WAIT)
      }, ROOT_OVERFLOW_WAIT)
    }
    if (document.readyState === 'complete') look()
    else window.addEventListener('load', look, { once: true })
    return () => {
      window.removeEventListener('load', look)
      clearTimeout(timer)
    }
  }, [root])

  const inherited = own ? undefined : parent.components
  const value = React.useMemo<ThemeState>(
    () => ({
      theme,
      preference,
      mode,
      setMode,
      density,
      setDensity,
      components: mergeComponents(inherited ?? theme.components, components),
      portal: nested ? portal : null,
      depth: parent.depth + 1,
    }),
    [theme, preference, mode, setMode, density, setDensity, inherited, components, nested, portal, parent.depth],
  )

  if (!nested) return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  return (
    <ThemeContext.Provider value={value}>
      {/* The attributes are here from the first paint; the variables follow before the browser paints. */}
      <div ref={setScope} data-theme={mode} data-density={density} className={cn('text-body', className)} style={style}>
        {children}
      </div>
      {typeof document !== 'undefined' && createPortal(<div ref={setPortal} data-theme={mode} data-density={density} data-txu-portal="" />, document.body)}
    </ThemeContext.Provider>
  )
}

/**
 * themeInitScript is a script for the document's head that sets the saved mode
 * before the first paint, so that a light page does not flash dark. The Vite
 * plugin serves it as a file, which a strict Content-Security-Policy allows.
 */
export function themeInitScript({ storageKey = THEME_STORAGE_KEY, defaultMode = 'dark' as ModePreference } = {}): string {
  return `(function(){var p={};try{p=JSON.parse(localStorage.getItem(${JSON.stringify(storageKey)})||"{}")}catch(e){}var m=p.mode||${JSON.stringify(defaultMode)};if(m==="system")m=matchMedia(${JSON.stringify(LIGHT)}).matches?"light":"dark";var d=document.documentElement;d.dataset.theme=m;d.dataset.density=p.density||"normal"})();`
}
