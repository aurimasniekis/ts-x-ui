/**
 * Live changes: one EventSource on the server's change feed (go-x changefeed).
 * `position` gives the sequence number to resume from, `change` names a
 * resource that changed, `gap` says changes were missed for good, and `end`
 * that the session is over.
 *
 * Reconnecting is done here instead of by the browser, to back off and to
 * stop when the session ended: a refused stream is a bare error to
 * EventSource, so before every reconnect the client asks `checkSession`.
 * The wait comes first, so that the answer is fresh and the pages of a
 * restarted server do not all ask at once.
 *
 * "Not signed in" is not believed at once. When a session is renewed, the
 * server closes the other streams before their tab has the new cookie.
 */

export type WatchState = 'idle' | 'connecting' | 'online' | 'reconnecting'

export interface ChangeEvent {
  seq: number
  /** Kind of the resource, such as `user`, `task` or `run`. */
  type: string
  id: string
  action: 'created' | 'updated' | 'deleted' | (string & {})
}

/** The part of EventSource that is used; tests pass a fake. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (e: MessageEvent<string>) => void): void
  onerror: (() => void) | null
  close(): void
}

export interface WatchOptions {
  /** The address to open, given where to continue; undefined is the first connection. */
  url: (after: number | undefined) => string
  onChange: (c: ChangeEvent) => void
  /** Changes were missed: everything shown may be stale. */
  onGap: () => void
  onState?: (s: WatchState) => void
  /**
   * Whether the session still holds, asked before every reconnect. false is asked
   * again after 1 s and 4 s more before the watch stops. A throw means
   * "unknown": nothing reconnects, and it is asked again after a longer wait.
   */
  checkSession: () => Promise<boolean>
  createEventSource?: (url: string) => EventSourceLike
  random?: () => number
}

/** backoffDelay is the wait before attempt n (from 0): doubling from 1 s to 30 s, half of it random. */
export function backoffDelay(n: number, random: () => number = Math.random): number {
  const full = Math.min(30_000, 1000 * 2 ** Math.min(n, 10))
  return Math.round(full / 2 + (random() * full) / 2)
}

/** The pauses before "not signed in" is asked again; after the last one it is believed. */
const RECHECKS = [1000, 4000]

export function createWatch(o: WatchOptions) {
  const make = o.createEventSource ?? ((url: string): EventSourceLike => new EventSource(url) as unknown as EventSourceLike)
  let source: EventSourceLike | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let last: number | undefined
  let running = false
  // Changes with every connect and stop, so that a late answer about an earlier stream is ignored.
  let turn = 0

  function connect() {
    turn++
    timer = undefined
    o.onState?.(attempt ? 'reconnecting' : 'connecting')
    const src = make(o.url(last))
    source = src
    const on = (type: string, fn: (data: string, id: string) => void) =>
      src.addEventListener(type, (e) => {
        if (source === src) fn(e.data, e.lastEventId)
      })
    const online = () => {
      attempt = 0
      o.onState?.('online')
    }
    on('open', online)
    on('position', (data) => {
      last = (JSON.parse(data) as { seq: number }).seq
      online()
    })
    on('change', (data) => {
      const c = JSON.parse(data) as ChangeEvent
      last = c.seq
      o.onChange(c)
    })
    on('gap', () => o.onGap())
    on('end', () => failed(src))
    src.onerror = () => failed(src)
  }

  function failed(src: EventSourceLike) {
    if (source !== src) return
    src.close()
    source = undefined
    o.onState?.('reconnecting')
    askLater()
  }

  function askLater() {
    timer = setTimeout(ask, backoffDelay(attempt++, o.random), 0)
  }

  /** Reconnects if the session holds; `asked` counts the "no" answers before this one. */
  function ask(asked: number) {
    const mine = turn
    o.checkSession().then(
      (ok) => {
        if (mine !== turn) return
        if (ok) connect()
        else if (asked < RECHECKS.length) timer = setTimeout(ask, RECHECKS[asked], asked + 1)
        else stop()
      },
      () => {
        if (mine === turn) askLater()
      },
    )
  }

  function stop() {
    turn++
    running = false
    clearTimeout(timer)
    timer = undefined
    source?.close()
    source = undefined
    o.onState?.('idle')
  }

  return {
    start() {
      if (running) return
      running = true
      attempt = 0
      connect()
    },
    stop,
    /** Skips the rest of the wait and asks at once, when the browser is back online. */
    reconnectNow() {
      if (!running || source) return
      clearTimeout(timer)
      // An answer still on its way is out of date.
      turn++
      ask(0)
    },
  }
}

export type Watch = ReturnType<typeof createWatch>
