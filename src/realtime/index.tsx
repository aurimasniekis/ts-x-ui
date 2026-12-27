import * as React from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useClient } from '../api/context.js'
import { ApiError } from '../api/client.js'
import type { Me } from '../auth/adapter.js'
import { sessionFollowers } from '../auth/follow.js'
import { cn } from '../core/cn.js'
import { createWatch, type ChangeEvent, type EventSourceLike, type WatchState } from './watch.js'

export * from './watch.js'

/** Which queries a change makes stale, by kind of resource. `*` is for every change. */
export type Affected = Record<string, readonly QueryKey[] | ((change: ChangeEvent) => readonly QueryKey[])>

/** applyChanges marks what a batch of changes affects as stale; what is on screen is fetched again. */
export function applyChanges(qc: QueryClient, changes: readonly ChangeEvent[], affected: Affected): void {
  const keys = new Map<string, QueryKey>()
  for (const c of changes)
    for (const rule of [affected[c.type], affected['*']]) for (const k of (typeof rule === 'function' ? rule(c) : rule) ?? []) keys.set(JSON.stringify(k), k)
  for (const queryKey of keys.values()) void qc.invalidateQueries({ queryKey })
}

type Listener = (c: ChangeEvent) => void
interface Live {
  state: WatchState
  listen: (types: readonly string[] | undefined, fn: Listener) => () => void
}
const Context = React.createContext<Live>({ state: 'idle', listen: () => () => {} })

export interface RealtimeProviderProps {
  children: React.ReactNode
  affected?: Affected
  /** Open the stream only while this holds: usually "someone is signed in". */
  enabled?: boolean
  /** The path of the change feed below the client's prefix (default /changes). */
  path?: string
  /** Whether the session still holds, asked before every reconnect, and again before "no" is believed. A throw means "unknown" and nothing reconnects yet. The default asks /auth/me. One of your own answers false for another user than the page shows. */
  checkSession?: () => Promise<boolean>
  /** Changes that arrive within this time are applied together (default 120 ms). */
  batchMs?: number
  createEventSource?: (url: string) => EventSourceLike
}

/** RealtimeProvider keeps one connection for the whole application and refreshes the queries that changes affect. */
export function RealtimeProvider({ children, affected = {}, enabled = true, path = '/changes', checkSession, batchMs = 120, createEventSource }: RealtimeProviderProps) {
  const client = useClient()
  const qc = useQueryClient()
  const [state, setState] = React.useState<WatchState>('idle')
  const listeners = React.useRef(new Set<{ types: readonly string[] | undefined; fn: Listener }>())
  const latest = React.useRef({ affected, checkSession, createEventSource })
  React.useEffect(() => {
    latest.current = { affected, checkSession, createEventSource }
  })

  React.useEffect(() => {
    if (!enabled) return
    let batch: ChangeEvent[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    let leaving = false
    // Stopped by itself because the session was over; a new sign-in starts it again.
    let over = false
    const w = createWatch({
      url: (after) => client.url(path, after === undefined ? { live: 1 } : { after }),
      onChange: (c) => {
        for (const l of listeners.current) if (!l.types || l.types.includes(c.type)) l.fn(c)
        batch.push(c)
        timer ??= setTimeout(() => {
          timer = undefined
          applyChanges(qc, batch, latest.current.affected)
          batch = []
        }, batchMs)
      },
      onGap: () => void qc.invalidateQueries(),
      onState: (s) => {
        setState(s)
        // Idle without being told to stop: the session is over for this stream.
        if (s !== 'idle' || leaving) return
        over = true
        const auth = sessionFollowers.get(qc)
        // The default check has just heard that nobody is signed in; one of your own may mean something else.
        if (!latest.current.checkSession) auth?.end()
        else void auth?.check().then((ok) => ok || auth.end(), () => {})
      },
      checkSession: async () => {
        if (latest.current.checkSession) return latest.current.checkSession()
        const auth = sessionFollowers.get(qc)
        if (auth) return auth.check()
        try {
          const me = await client.request<{ authenticated?: boolean; limited?: boolean }>('/auth/me')
          return !!me.authenticated && !me.limited
        } catch (e) {
          if (e instanceof ApiError && e.status === 401) return false
          // A server without sessions has nobody to ask about.
          if (e instanceof ApiError && e.status === 404) return true
          throw e
        }
      },
      createEventSource: latest.current.createEventSource,
    })
    w.start()
    const resume = qc.getQueryCache().subscribe((e) => {
      if (!over || e.type !== 'updated' || e.action.type !== 'success' || e.query.queryKey[0] !== 'session') return
      const me = e.query.state.data as Me | undefined
      if (!sessionFollowers.has(qc) || !me?.authenticated || me.limited) return
      over = false
      w.start()
    })
    window.addEventListener('online', w.reconnectNow)
    return () => {
      window.removeEventListener('online', w.reconnectNow)
      clearTimeout(timer)
      leaving = true
      resume()
      w.stop()
    }
  }, [client, qc, enabled, path, batchMs])

  const listen = React.useCallback<Live['listen']>((types, fn) => {
    const entry = { types, fn }
    listeners.current.add(entry)
    return () => void listeners.current.delete(entry)
  }, [])
  const value = React.useMemo(() => ({ state, listen }), [state, listen])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/** useLiveEvent calls back for every change of a kind of resource (or of several). It shares the one connection. */
export function useLiveEvent(type: string | readonly string[], fn: Listener): void {
  const { listen } = React.useContext(Context)
  const latest = React.useRef(fn)
  React.useEffect(() => {
    latest.current = fn
  })
  const key = typeof type === 'string' ? type : type.join('\n')
  React.useEffect(() => listen(key === '*' ? undefined : key.split('\n'), (c) => latest.current(c)), [listen, key])
}

export type ConnectionState = 'online' | 'offline' | 'reconnecting'

function subscribe(cb: () => void) {
  window.addEventListener('online', cb)
  window.addEventListener('offline', cb)
  return () => {
    window.removeEventListener('online', cb)
    window.removeEventListener('offline', cb)
  }
}
export const useOnline = (): boolean => React.useSyncExternalStore(subscribe, () => navigator.onLine, () => true)

/** useRealtimeConnection says whether changes on the server arrive here by themselves. */
export function useRealtimeConnection(): { state: ConnectionState; label: string } {
  const online = useOnline()
  const { state } = React.useContext(Context)
  if (!online) return { state: 'offline', label: 'Offline' }
  if (state === 'online') return { state: 'online', label: 'Live' }
  return { state: 'reconnecting', label: state === 'reconnecting' ? 'Reconnecting…' : 'Connecting…' }
}

/** ConnectionDot is the state as a coloured dot. Put the words next to it. */
export function ConnectionDot({ state, className }: { state: ConnectionState; className?: string }) {
  return (
    <span className={cn('relative flex size-2 shrink-0', className)} aria-hidden="true">
      {state === 'online' && <span className="absolute inset-0 rounded-full bg-success opacity-40 [animation-duration:2.4s] [animation-iteration-count:2] motion-safe:animate-ping" />}
      <span className={cn('relative size-2 rounded-full', state === 'online' ? 'bg-success' : state === 'reconnecting' ? 'bg-warning' : 'bg-faint')} />
    </span>
  )
}
