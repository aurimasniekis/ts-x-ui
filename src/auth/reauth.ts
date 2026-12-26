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
}

/** createReauth makes the guard of a provider. `kindOf` says why a request was refused. */
export function createReauth(kindOf: (error: unknown) => ReauthKind | undefined): Reauth {
  const store = new Store<ReauthRequest | null>(null)
  const ask = (kind: ReauthKind) =>
    new Promise<boolean>((resolve) => {
      const before = store.state
      const settle = (ok: boolean) => {
        store.setState(() => null)
        before?.settle(ok) // asked twice at the same time: one answer serves both
        resolve(ok)
      }
      store.setState(() => ({ kind, settle }))
    })
  return {
    store,
    guard: async (run) => {
      for (let asked = 0; ; asked++) {
        try {
          return await run()
        } catch (e) {
          const kind = kindOf(e)
          if (!kind || asked === 2 || !(await ask(kind))) throw e
        }
      }
    },
  }
}
