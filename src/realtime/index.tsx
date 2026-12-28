import * as React from 'react'
import { useQueryClient, type InvalidateQueryFilters, type Query, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useClient } from '../api/context.js'
import { ApiError } from '../api/client.js'
import type { Me } from '../auth/adapter.js'
import { sessionFollowers } from '../auth/follow.js'
import { cn } from '../core/cn.js'
import { createWatch, type ChangeEvent, type EventSourceLike, type WatchState } from './watch.js'

export * from './watch.js'

/** Which queries a change makes stale, by kind of resource. `*` is for every change. */
export type Affected = Record<string, readonly QueryKey[] | ((change: ChangeEvent) => readonly QueryKey[])>

// Queries whose running fetch is to be repeated, each with everyone who asked: whether they still want it.
const repeats = new WeakMap<Query, Set<() => boolean>>()

const always = () => true

/** Fetches a query once more when its running fetch has ended, however often this is asked until then. */
function repeatAfter(qc: QueryClient, query: Query, wanted: () => boolean): void {
  const asked = repeats.get(query)
  if (asked) return void asked.add(wanted)
  const running = query.promise
  if (!running) return
  const callers = new Set([wanted])
  repeats.set(query, callers)
  const again = () => {
    repeats.delete(query)
    // Busy again is a later fetch, which is right already. One that failed stays, not to fall back to loading.
    if (![...callers].some((still) => still()) || query.state.fetchStatus !== 'idle' || query.state.data === undefined) return
    void qc.invalidateQueries({ predicate: (q) => q === query })
  }
  void running.then(again, again)
}

/**
 * invalidateQueries reuses a first fetch that is running, and leaves alone the
 * fetch of a query that is not on screen, though either answer may be from
 * before the change. Such a fetch is repeated when it has ended.
 */
function invalidate(qc: QueryClient, filters: InvalidateQueryFilters, wanted: () => boolean): void {
  const kept = qc.getQueryCache().findAll(filters).filter((q) => (q.state.data === undefined || !q.isActive()) && q.state.fetchStatus !== 'idle')
  void qc.invalidateQueries(filters)
  for (const query of kept) repeatAfter(qc, query, wanted)
}

function apply(qc: QueryClient, changes: readonly ChangeEvent[], affected: Affected, wanted: () => boolean): void {
  const keys = new Map<string, QueryKey>()
  for (const c of changes)
    // Own keys only: the type comes from the server, and a plain object also has constructor.
    for (const rule of [Object.hasOwn(affected, c.type) ? affected[c.type] : undefined, affected['*']]) for (const k of (typeof rule === 'function' ? rule(c) : rule) ?? []) keys.set(JSON.stringify(k), k)
  for (const queryKey of keys.values()) invalidate(qc, { queryKey }, wanted)
}

/** applyChanges marks what a batch of changes affects as stale; what is on screen is fetched again. */
export function applyChanges(qc: QueryClient, changes: readonly ChangeEvent[], affected: Affected): void {
  apply(qc, changes, affected, always)
}

/**
 * Fetches again what was fetched, or began to be fetched, before now: a stream
 * that starts anew does not send what changed until then. The session is not
 * touched, it is followed on its own. A fetch that is still running is left to
 * finish and then repeated, so nothing falls back to loading and nothing is
 * fetched three times. A query that only failed stays as it is.
 */
function refetchEarlier(qc: QueryClient, wanted: () => boolean): void {
  const earlier = qc.getQueryCache().findAll({ predicate: (q) => q.queryKey[0] !== 'session' && (q.state.data !== undefined || q.state.fetchStatus !== 'idle') })
  const settled = new Set(earlier.filter((q) => q.state.fetchStatus === 'idle'))
  if (settled.size) void qc.invalidateQueries({ predicate: (q) => settled.has(q) })
  for (const query of earlier) if (!settled.has(query)) repeatAfter(qc, query, wanted)
}

/** What `within` adds to the age: a change's time is taken shortly before its commit, so this covers the longest write transaction. */
const MARGIN = 10
/** The longest time a go-x changefeed looks back, in seconds. */
const LOOK_BACK = 300
/** How many connections with nothing to continue from send `within`. */
const WITHIN_TRIES = 3

/**
 * How long ago, in milliseconds, the oldest thing that may be out of date began.
 * That is the page, or older data that was restored into the cache. Data dated
 * in the future has an age that is not known, which counts as endless.
 */
function oldestAge(qc: QueryClient): number {
  // The monotonic clock may stand still while the machine sleeps, the wall clock may be set back: the longer one.
  let age = Math.max(performance.now(), Date.now() - performance.timeOrigin)
  for (const q of qc.getQueryCache().getAll())
    if (q.queryKey[0] !== 'session' && q.state.data !== undefined) age = Math.max(age, q.state.dataUpdatedAt > Date.now() ? Infinity : Date.now() - q.state.dataUpdatedAt)
  return age
}

/** How many seconds of changes a stream that starts anew has to replay. undefined when the server cannot look back that far. */
function lookBack(qc: QueryClient): number | undefined {
  const seconds = Math.ceil(oldestAge(qc) / 1000) + MARGIN
  return seconds <= LOOK_BACK ? seconds : undefined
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
  /** Whether the session still holds, asked before every reconnect, and again before "no" is believed. A throw, or no answer within 15 s, means "unknown" and nothing reconnects yet. The signal aborts when the answer is no longer waited for. The default asks /auth/me. One of your own answers false for another user than the page shows. */
  checkSession?: (signal: AbortSignal) => Promise<boolean>
  /** Changes that arrive within this time are applied together (default 120 ms). */
  batchMs?: number
  createEventSource?: (url: string) => EventSourceLike
}

// The applications whose stream has been open. A later start may be for another session, so it asks first.
const hadStream = new WeakSet<QueryClient>()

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
    const wanted = () => !leaving
    let tries = 0
    const w = createWatch({
      url: (after) => {
        if (after !== undefined) return client.url(path, { after })
        // A server that refuses the parameter fails every time, and must still get its stream.
        return client.url(path, { live: 1, within: tries++ < WITHIN_TRIES ? lookBack(qc) : undefined })
      },
      onChange: (c) => {
        for (const l of listeners.current) if (!l.types || l.types.includes(c.type)) l.fn(c)
        batch.push(c)
        timer ??= setTimeout(() => {
          timer = undefined
          // Emptied first: whatever throws here must not stay and stop every later batch.
          const due = batch
          batch = []
          apply(qc, due, latest.current.affected, wanted)
        }, batchMs)
      },
      onGap: () => invalidate(qc, {}, wanted),
      onStart: () => refetchEarlier(qc, wanted),
      // Asked late, or with older data restored since: what is left of the margin no longer covers a write.
      covers: (within) => oldestAge(qc) <= (within - MARGIN / 2) * 1000,
      onState: (s) => {
        setState(s)
        if (s === 'online') hadStream.add(qc)
        // Idle without being told to stop: the session is over for this stream.
        if (s !== 'idle' || leaving) return
        over = true
        const auth = sessionFollowers.get(qc)
        // The default check has just heard that nobody is signed in; one of your own may mean something else.
        if (!latest.current.checkSession) auth?.end()
        else void auth?.check().then((ok) => ok || auth.end(), () => {})
      },
      checkSession: async (signal) => {
        if (latest.current.checkSession) return latest.current.checkSession(signal)
        const auth = sessionFollowers.get(qc)
        if (auth) return auth.check(signal)
        // Without AuthProvider there may be no sessions at all, so only a clear answer says no.
        try {
          const me = await client.request<{ authenticated?: unknown; limited?: boolean } | null | undefined>('/auth/me', { signal })
          return typeof me?.authenticated !== 'boolean' || (me.authenticated && !me.limited)
        } catch (e) {
          // Not JSON, such as the page of the application.
          if (e instanceof SyntaxError) return true
          if (!(e instanceof ApiError) || e.status === 429 || e.status >= 500 || e.status === 0) throw e
          return e.status !== 401
        }
      },
      createEventSource: latest.current.createEventSource,
    })
    w.start({ askFirst: hadStream.has(qc) })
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
