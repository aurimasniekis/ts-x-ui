import * as React from 'react'

/** What AuthProvider tells a sign-in page. Not part of the package's API. */
export interface HeldSession {
  /** The server says nobody is signed in, and the page of the user before is still shown. */
  held: boolean
  /** Lets go of that page: a sign-in page is shown. */
  release: () => void
}

export const HeldSessionContext = React.createContext<HeldSession>({ held: false, release: () => {} })
