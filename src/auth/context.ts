import * as React from 'react'
import type { AuthAdapter, Me, ServerInfo } from './adapter.js'
import type { Reauth } from './reauth.js'

export type AuthStatus = 'loading' | 'error' | 'signed-out' | 'second-factor' | 'signed-in'

export interface Auth {
  adapter: AuthAdapter
  status: AuthStatus
  /** The session; undefined until it is known. */
  me: Me | undefined
  /** What the server has; undefined until it is known, or when it does not say. */
  server: ServerInfo | undefined
  /** The session and what the server has are known, or asking for the latter has failed. It stays true while that is asked again. */
  ready: boolean
  error: unknown
  retry: () => unknown
  /** Keeps a session that an answer brought. */
  store: (me: Me) => void
  /** Ends the session, forgets everything that was loaded and shows the sign-in page. */
  signOut: () => Promise<void>
  /** The session ended while the application was open. */
  expired: boolean
  /** Address of the sign-in page that leads back to where the user is now. */
  signInHref: (next?: string) => string
  loginPath: string
  reauth: Reauth
}

/** Set by AuthProvider. */
export const AuthContext = React.createContext<Auth | undefined>(undefined)

/** useAuth is the session, and what can be done with it. */
export function useAuth(): Auth {
  const a = React.useContext(AuthContext)
  if (!a) throw new Error('ts-x-ui: this component needs an <AuthProvider>')
  return a
}
/** useSession is the session itself: undefined for visitors. */
export function useSession(): Me | undefined {
  const { me, status } = useAuth()
  return status === 'signed-in' ? me : undefined
}
/** displayName is what to call somebody. */
export const displayName = (me: Me | undefined): string => me?.user?.name || me?.user?.username || ''
