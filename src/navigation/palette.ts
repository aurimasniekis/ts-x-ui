import * as React from 'react'
import type { IconLike } from '../components/feedback.js'
import type { LayoutMode } from '../core/platform.js'
import { Store, useStore } from '../core/store.js'
import { meets, type Access, type Requirement } from '../permissions/index.js'

/**
 * Command palette entries come from providers. AppShell registers the
 * navigation; features add theirs at module load or with usePaletteEntries:
 *
 *   registerPaletteEntries('tasks', [
 *     { id: 'tasks.new', group: 'Actions', label: 'New task', icon: Plus, permission: 'tasks:write',
 *       perform: (ctx) => ctx.navigate('/tasks/new') },
 *   ])
 *
 * Entries that depend on what is typed, such as tasks found by the server,
 * come from registerAsyncPaletteEntries.
 */

export interface PaletteContext {
  /** Opens a local address, search parameters included. */
  navigate: (href: string) => void
}

export interface PaletteEntry extends Requirement {
  /** Unique and stable. */
  id: string
  label: string
  /** Heading the entry is grouped under. */
  group: string
  icon?: IconLike
  description?: string
  keywords?: string[]
  /** Shortcut shown on the right, such as "g r". */
  shortcut?: string
  /** Left out until something is typed, for entries that would make the list long. */
  searchOnly?: boolean
  perform: (ctx: PaletteContext) => void
}

export interface PaletteEnv {
  access: Access | undefined
  /** Current shell layout, so providers can leave out entries that do nothing there. */
  layout: LayoutMode
}

export type PaletteProvider = (env: PaletteEnv) => PaletteEntry[]

/** Group order in the palette; unknown groups follow in registration order. */
export const GROUP_ORDER = ['Navigation', 'Actions', 'Settings', 'Account']

const providers = new Store<Map<string, PaletteProvider>>(new Map())

/** registerPaletteEntries adds (or replaces) a provider under `id` and returns its removal. */
export function registerPaletteEntries(id: string, provider: PaletteProvider | PaletteEntry[]): () => void {
  const fn: PaletteProvider = typeof provider === 'function' ? provider : () => provider
  providers.setState((m) => new Map(m).set(id, fn))
  return () =>
    providers.setState((m) => {
      if (m.get(id) !== fn) return m
      const next = new Map(m)
      next.delete(id)
      return next
    })
}

/** collectPaletteEntries runs every provider and drops entries the session may not use. */
export function collectPaletteEntries(env: PaletteEnv, map: Map<string, PaletteProvider> = providers.state): PaletteEntry[] {
  const out: PaletteEntry[] = []
  const seen = new Set<string>()
  for (const p of map.values()) {
    for (const e of p(env)) {
      if (seen.has(e.id) || !meets(env.access, e)) continue
      seen.add(e.id)
      out.push(e)
    }
  }
  return out
}

// ---- Async providers (entries that depend on what is typed) --------------------

/**
 * An async provider answers the palette's text, e.g. matching items from the
 * server. It runs after a short pause once the query is at least `minChars`
 * long, and its request is aborted when the text changes again. Entries come
 * back like any other (own `group`, `perform`).
 */
export type PaletteAsyncProvider = (query: string, signal: AbortSignal, env: PaletteEnv) => Promise<PaletteEntry[]>

interface AsyncRegistration {
  provider: PaletteAsyncProvider
  minChars: number
}

const asyncProviders = new Store<Map<string, AsyncRegistration>>(new Map())

/** registerAsyncPaletteEntries adds (or replaces) an async provider under `id` and returns its removal. */
export function registerAsyncPaletteEntries(id: string, provider: PaletteAsyncProvider, opts: { minChars?: number } = {}): () => void {
  const reg: AsyncRegistration = { provider, minChars: opts.minChars ?? 2 }
  asyncProviders.setState((m) => new Map(m).set(id, reg))
  return () =>
    asyncProviders.setState((m) => {
      if (m.get(id) !== reg) return m
      const next = new Map(m)
      next.delete(id)
      return next
    })
}

/** collectAsyncPaletteEntries runs the providers whose minimum length the query reaches; a failing provider adds nothing. */
export async function collectAsyncPaletteEntries(query: string, env: PaletteEnv, signal: AbortSignal, map: Map<string, AsyncRegistration> = asyncProviders.state): Promise<PaletteEntry[]> {
  const q = query.trim()
  const runs = [...map.values()].filter((r) => q.length >= r.minChars).map((r) => r.provider(q, signal, env).catch(() => [] as PaletteEntry[]))
  const seen = new Set<string>()
  const out: PaletteEntry[] = []
  for (const e of (await Promise.all(runs)).flat()) {
    if (seen.has(e.id) || !meets(env.access, e)) continue
    seen.add(e.id)
    out.push(e)
  }
  return out
}

/** useAsyncPaletteEntries returns the async entries for the typed text (debounced); empty while the palette is closed. */
export function useAsyncPaletteEntries(query: string, env: PaletteEnv, enabled: boolean, debounceMs = 200): PaletteEntry[] {
  const registered = useStore(asyncProviders)
  const [result, setResult] = React.useState<{ query: string; entries: PaletteEntry[] }>({ query: '', entries: [] })
  const envRef = React.useRef(env)
  React.useEffect(() => {
    envRef.current = env
  })
  const q = query.trim()
  React.useEffect(() => {
    if (!enabled || registered.size === 0) return
    const ctl = new AbortController()
    const t = setTimeout(() => {
      void collectAsyncPaletteEntries(q, envRef.current, ctl.signal, registered).then((entries) => {
        if (!ctl.signal.aborted) setResult({ query: q, entries })
      })
    }, debounceMs)
    return () => {
      clearTimeout(t)
      ctl.abort()
    }
  }, [q, enabled, registered, debounceMs])
  // Stale answers (for text that has since changed) are dropped by the palette's own filter; none are shown for a different query.
  return enabled && result.query === q ? result.entries : []
}

export function usePaletteProviders() {
  return useStore(providers)
}

/** groupEntries orders entries into headed groups. */
export function groupEntries(entries: PaletteEntry[]): [string, PaletteEntry[]][] {
  const groups = new Map<string, PaletteEntry[]>()
  for (const e of entries) groups.set(e.group, [...(groups.get(e.group) ?? []), e])
  const rank = (g: string) => {
    const i = GROUP_ORDER.indexOf(g)
    return i === -1 ? GROUP_ORDER.length : i
  }
  return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))
}

// ---- Palette open state ------------------------------------------------------

export const paletteStore = new Store({ open: false })
export const openPalette = () => paletteStore.setState(() => ({ open: true }))
export const closePalette = () => paletteStore.setState(() => ({ open: false }))
export const togglePalette = () => paletteStore.setState((s) => ({ open: !s.open }))
export const usePaletteOpen = () => useStore(paletteStore, (s) => s.open)

/** usePaletteEntries adds entries while the component is mounted. Keep the array stable. */
export function usePaletteEntries(id: string, entries: PaletteProvider | PaletteEntry[]): void {
  React.useEffect(() => registerPaletteEntries(id, entries), [id, entries])
}

/** useCommandPalette opens and closes the palette from anywhere. */
export const useCommandPalette = () => ({ open: usePaletteOpen(), show: openPalette, hide: closePalette, toggle: togglePalette })
