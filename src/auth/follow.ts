import type { QueryClient } from '@tanstack/react-query'

/** What AuthProvider does for the change feed, which may be outside of it. Not part of the package's API. */
export interface SessionFollower {
  /** Asks who is signed in and takes over another user. False when nobody is. */
  check: (signal?: AbortSignal) => Promise<boolean>
  /** Nobody is signed in any more: asks to sign in again, over the page. */
  end: () => void
}

/** One per QueryClient, which the two share whatever their order. */
export const sessionFollowers = new WeakMap<QueryClient, SessionFollower>()
