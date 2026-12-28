/**
 * Live changes: one EventSource on the server's change feed (go-x changefeed).
 * `position` gives the sequence number to resume from, `change` names a
 * resource that changed, `gap` says changes were missed for good, and `end`
 * that the session is over. A first connection may ask for the changes of the
 * last seconds with `within`; a `position` that has it too says they follow,
 * and its `latest` is the newest change there was, so those up to it are marked.
 *
 * Reconnecting is done here instead of by the browser, to back off and to
 * stop when the session ended: a refused stream is a bare error to
 * EventSource, so before every reconnect the client asks `checkSession`.
 * The wait comes first, so that the answer is fresh and the pages of a
 * restarted server do not all ask at once. A question with no answer is given up
 * after a time, and counts as "unknown".
 *
 * "Not signed in" is not believed at once. When a session is renewed, the
 * server closes the other streams before their tab has the new cookie.
 */

export type WatchState = 'idle' | 'connecting' | 'online' | 'reconnecting'

export interface ChangeEvent {
  seq: number
  /** When the server recorded it, in Unix milliseconds by the server's clock. */
  at?: number
  /** Kind of the resource, such as `user`, `task` or `run`. */
  type: string
  id: string
  action: 'created' | 'updated' | 'deleted' | (string & {})
  /**
   * The change was recorded before the stream connected and is sent again
   * because of `within`: not news for a toast or a sound. Never set by a server
   * that does not send `latest` (go-x changefeed before 0.4.0).
   */
  replayed?: boolean
}

/** The part of EventSource that is used; tests pass a fake. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (e: MessageEvent<string>) => void): void
  onerror: (() => void) | null
  close(): void
}

export interface WatchOptions {
  /** The address to open, given where to continue; undefined when there is nothing to continue from. Asked anew for every connection. */
  url: (after: number | undefined) => string
  onChange: (c: ChangeEvent) => void
  /** Changes were missed: everything shown may be stale. */
  onGap: () => void
  /**
   * A connection that had no change to continue from got a `position` without
   * `within`. The changes before it are not sent, so what you fetched, or began
   * to fetch, before this call may be out of date: fetch it again. Later
   * connections continue with `after` and do not call this. Nor does one whose
   * `position` has `within`, because `url` asked for it: the changes follow.
   * Unless `covers` says that they do not reach back far enough.
   */
  onStart?: () => void
  /**
   * Asked when such a connection's `position` has `within`. The server counts
   * back from when the request reached it, which may be long after `url` was
   * asked. false means that changes may be missing, and `onStart` is called.
   * Without it, `within` is believed.
   */
  covers?: (within: number) => boolean
  onState?: (s: WatchState) => void
  /**
   * Whether the session still holds, asked before every reconnect. false is asked
   * again after 1 s and 4 s more before the watch stops. A throw means
   * "unknown": nothing reconnects, and it is asked again after a longer wait.
   * The same goes for no answer within 15 s. The signal aborts when the answer
   * is no longer waited for; pass it on to the request.
   */
  checkSession: (signal: AbortSignal) => Promise<boolean>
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

/** How long an answer is waited for. A request that hangs may hold up the next one to the same address. */
const TIME_LIMIT = 15_000

export function createWatch(o: WatchOptions) {
  const make = o.createEventSource ?? ((url: string): EventSourceLike => new EventSource(url) as unknown as EventSourceLike)
  let source: EventSourceLike | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let last: number | undefined
  // The newest change at the first position; a filter may keep that one from us.
  // A reconnect sends no position, so it stays.
  let replayedUpTo = 0
  let running = false
  // The question whose answer is waited for. Any other answer is out of date.
  let question: AbortController | undefined

  function connect() {
    timer = undefined
    o.onState?.(attempt ? 'reconnecting' : 'connecting')
    // With nothing to continue from, the server starts at its latest change.
    let fresh = last === undefined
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
      const { seq, within, latest } = JSON.parse(data) as { seq: number; within?: number; latest?: number }
      last = seq
      online()
      if (!fresh) return
      fresh = false
      replayedUpTo = latest ?? 0
      if (within === undefined || o.covers?.(within) === false) o.onStart?.()
    })
    on('change', (data) => {
      const c = JSON.parse(data) as ChangeEvent
      // Numbers that start again, as from a restored server, are not replays.
      if (last !== undefined && c.seq <= last) replayedUpTo = 0
      last = c.seq
      o.onChange(c.seq <= replayedUpTo ? { ...c, replayed: true } : c)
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
    const mine = (question = new AbortController())
    const answered = (then: () => void) => {
      clearTimeout(limit)
      if (question !== mine) return
      question = undefined
      then()
    }
    const limit = setTimeout(() => {
      answered(askLater)
      mine.abort()
    }, TIME_LIMIT)
    // A question that is given up may never be answered, so its limit goes with it.
    mine.signal.addEventListener('abort', () => clearTimeout(limit))
    o.checkSession(mine.signal).then(
      (ok) =>
        answered(() => {
          if (ok) connect()
          else if (asked < RECHECKS.length) timer = setTimeout(ask, RECHECKS[asked], asked + 1)
          else stop()
        }),
      () => answered(askLater),
    )
  }

  function giveUp() {
    const old = question
    question = undefined
    old?.abort()
  }

  function stop() {
    giveUp()
    running = false
    clearTimeout(timer)
    timer = undefined
    source?.close()
    source = undefined
    o.onState?.('idle')
  }

  return {
    /** Connects. With `askFirst` only after `checkSession` said that the session holds. */
    start({ askFirst = false }: { askFirst?: boolean } = {}) {
      if (running) return
      running = true
      attempt = 0
      if (!askFirst) return connect()
      o.onState?.('connecting')
      // Not at once: whoever answers may be starting in the same moment.
      timer = setTimeout(ask, 0, 0)
    },
    stop,
    /** Skips the rest of the wait and asks at once, when the browser is back online. */
    reconnectNow() {
      if (!running || source) return
      clearTimeout(timer)
      // An answer still on its way is out of date, and its request would hold up the new one.
      giveUp()
      ask(0)
    },
  }
}

export type Watch = ReturnType<typeof createWatch>
