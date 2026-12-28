import * as React from 'react'

/** What AuthProvider and the pages inside tell each other. Not part of the package's API. */
export interface PageSession {
  /** The session is not complete, and the page of the user before is still shown. */
  held: boolean
  /** The held user gave the password, and the second factor is still to come. */
  half: boolean
  /** An AuthGuard shows its page, until the returned function is called. Only such a page is held. */
  show: () => () => void
  /**
   * The session dialog is there to ask, until the returned function is called.
   * `notDone` is what to say once a request it held back is answered by signing in.
   */
  cover: (notDone: string) => () => void
  /**
   * A useLoginForm inside `expiredDialog`, which knows the second step, is there
   * until the returned function is called. Elsewhere it does nothing.
   */
  steps: () => () => void
}

export const PageSessionContext = React.createContext<PageSession>({ held: false, half: false, show: () => () => {}, cover: () => () => {}, steps: () => () => {} })
