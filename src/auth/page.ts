import * as React from 'react'
import type { Me } from './adapter.js'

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
  /** Reads again what was refused, after signing in in the dialog, unless that happens anyway. */
  readAgain: (now: Me) => void
  /**
   * A LoginForm inside `expiredDialog`, which draws the second step, is there
   * until the returned function is called. Elsewhere it does nothing.
   */
  steps: () => () => void
}

export const PageSessionContext = React.createContext<PageSession>({ held: false, half: false, show: () => () => {}, cover: () => () => {}, readAgain: () => {}, steps: () => () => {} })
