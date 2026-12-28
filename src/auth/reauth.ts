import type { MutationGuard } from '../api/mutation.js'
import { Store } from '../core/store.js'

/** What the server wants to see again: the password, or the second factor. */
export type ReauthKind = 'password' | 'code'

export interface ReauthRequest {
  kind: ReauthKind
  /** true repeats the request that was refused, false gives up. */
  settle: (ok: boolean) => void
}

/** Reauth asks for a fresh sign-in when a request needs one. */
export interface Reauth {
  /** The question ReauthDialog shows. */
  store: Store<ReauthRequest | null>
  /** Runs a request. When the server wants a recent sign-in, asks for the password and, if that is not enough, for the second factor, then repeats it. */
  guard: MutationGuard
  /** Gives up what is being asked, and repeats nothing that was started until now: somebody else is here. A change that was waiting fails with `reason`, or with the server's answer. */
  cancel: (reason?: Error) => void
}

/**
 * createReauth makes the guard of a provider. `kindOf` says why a request was
 * refused. `early` is asked as a request is sent: true means that the sign-in is
 * not complete, so its refusal asks nothing, however late the answer comes.
 */
export function createReauth(kindOf: (error: unknown) => ReauthKind | undefined, early: () => boolean = () => false): Reauth {
  const store = new Store<ReauthRequest | null>(null)
  let turn = 0
  let why: Error | undefined
  const ask = (kind: ReauthKind) =>
    new Promise<boolean>((resolve) => {
      const before = store.state
      let settled = false
      const settle = (ok: boolean) => {
        if (settled) return // cancelled, and then answered after all
        settled = true
        store.setState(() => null)
        before?.settle(ok) // asked twice at the same time: one answer serves both
        resolve(ok)
      }
      store.setState(() => ({ kind, settle }))
    })
  return {
    store,
    cancel: (reason) => {
      why = reason
      turn++
      store.state?.settle(false)
    },
    guard: async (run) => {
      const mine = turn
      for (let asked = 0; ; asked++) {
        const unfinished = early()
        try {
          return await run()
        } catch (e) {
          const kind = unfinished ? undefined : kindOf(e)
          // Asked again after the answer: it may have been cancelled meanwhile.
          if (!kind || asked === 2) throw e
          if (mine === turn && (await ask(kind)) && mine === turn) continue
          throw mine === turn ? e : (why ?? e)
        }
      }
    },
  }
}
