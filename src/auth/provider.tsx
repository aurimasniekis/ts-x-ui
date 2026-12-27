import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../api/client.js'
import { useClient } from '../api/context.js'
import { MutationGuardContext } from '../api/mutation.js'
import { ErrorState } from '../components/feedback.js'
import { Center } from '../components/layout.js'
import { Spinner } from '../components/spinner.js'
import { ServerTimeZone } from '../components/time-zone.js'
import { announce } from '../core/announce.js'
import { useNavigation } from '../navigation/adapter.js'
import { AppInfoProvider, useAppInfo } from '../navigation/app-info.js'
import { AccessProvider, usePermissions, type Access, type Requirement } from '../permissions/index.js'
import { clearUserData, goxAuth, serverInfoQuery, sessionQuery, signInHref, stepFor, storeSession, type AuthAdapter, type Me } from './adapter.js'
import { AuthContext, useAuth, type Auth, type AuthStatus } from './context.js'
import { ReauthDialog, SessionExpiredDialog } from './dialogs.js'
import { sessionFollowers } from './follow.js'
import { HeldSessionContext } from './page.js'
import { createReauth } from './reauth.js'

export interface AuthProviderProps {
  children: React.ReactNode
  /** How to talk to the server (default: goxAuth of the ApiProvider's client). Keep it stable. */
  adapter?: AuthAdapter
  /** Modules that are on or off, over what the server says. */
  features?: Record<string, boolean>
  /** Address of the sign-in page (default /sign-in). */
  loginPath?: string
  /** Replaces the dialog that asks for the password again; null shows none, for one of your own. */
  reauthDialog?: React.ReactNode
  /** Replaces the dialog shown when the session ended; null shows none. */
  expiredDialog?: React.ReactNode
}

/**
 * AuthProvider knows who is signed in. It provides the permissions and server
 * features to the gates and the server's time zone to everything that shows
 * times, asks for the password again when a change needs a recent sign-in and
 * repeats that change, and notices a session that ended.
 * Put it inside ApiProvider, QueryClientProvider and the navigation adapter.
 */
export function AuthProvider({ children, adapter: own, features, loginPath = '/sign-in', reauthDialog = <ReauthDialog />, expiredDialog = <SessionExpiredDialog /> }: AuthProviderProps) {
  const client = useClient()
  const adapter = React.useMemo(() => own ?? goxAuth(client), [own, client])
  const qc = useQueryClient()
  const { navigate } = useNavigation()
  const session = useQuery(sessionQuery(adapter))
  const [left, setLeft] = React.useState(false)
  // A refetch may find nobody: the session ran out, or somebody signed out elsewhere. The page
  // stays as it was, behind the dialog, until somebody signs in or this user signs out.
  const [kept, setKept] = React.useState<Me>()
  const found = session.data
  const complete = found !== undefined && stepFor(found) === 'done'
  const last = left ? undefined : complete ? found : found?.authenticated ? undefined : kept
  if (last !== kept) setKept(last)
  const held = !complete && last !== undefined
  const me = held ? last : found
  const signedIn = me?.authenticated === true && !me.limited
  const info = useQuery({ ...serverInfoQuery(adapter), enabled: signedIn && !!adapter.info })
  const [expired, setExpired] = React.useState(false)
  const reauth = React.useMemo(() => createReauth(adapter.reauthKind), [adapter])
  const ended = (expired || held) && signedIn
  // Whose data is loaded.
  const owner = React.useRef<string>(undefined)

  // However the session arrives, an answer or a fetch of the application's, somebody else may be in it.
  React.useEffect(() => {
    const key = sessionQuery(adapter).queryKey
    let seen = qc.getQueryData(key)
    const follow = (next: Me) => {
      const before = owner.current
      const nobody = seen !== undefined && !seen.authenticated
      const done = stepFor(next) === 'done'
      seen = next
      if (done) owner.current = next.user?.id
      if (next.authenticated) setLeft(false)
      if (!before || !next.user) return
      if (next.user.id !== before) {
        // Nothing of the user before may stay, also not on screen or in a question still open.
        reauth.cancel()
        if (done) {
          setExpired(false)
          void qc.resetQueries({ predicate: (q) => q.queryKey[0] !== 'session' && q.queryKey[0] !== 'setup' })
        } else clearUserData(qc)
      } else if (done && nobody) {
        setExpired(false)
        // What was refused in between is asked again.
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      }
    }
    if (seen) follow(seen)
    return qc.getQueryCache().subscribe((e) => {
      if (e.type === 'updated' && e.action.type === 'success' && e.query.queryKey[0] === 'session') follow(e.query.state.data as Me)
    })
  }, [qc, adapter, reauth])

  // Any request may be the one that finds out that the session is over.
  React.useEffect(() => {
    if (!signedIn) return
    const notice = (error: unknown) => adapter.isExpired(error) && setExpired(true)
    const stop = [
      qc.getQueryCache().subscribe((e) => e.type === 'updated' && e.action.type === 'error' && notice(e.action.error)),
      qc.getMutationCache().subscribe((e) => e.type === 'updated' && e.action.type === 'error' && notice(e.action.error)),
    ]
    return () => stop.forEach((s) => s())
  }, [qc, adapter, signedIn])

  const store = React.useCallback(
    (next: Me) => {
      storeSession(qc, next)
      if (next.authenticated && !next.limited) setExpired(false)
    },
    [qc],
  )

  // For the change feed, whose stream may be the first to notice.
  React.useEffect(() => {
    const shown = () => qc.getQueryData(sessionQuery(adapter).queryKey)
    const follower = {
      check: async () => {
        const was = shown()
        const before = owner.current
        let now: Me
        try {
          now = await adapter.me()
        } catch (e) {
          if (adapter.isExpired(e) || (e instanceof ApiError && e.status === 401)) return false
          throw e
        }
        if (stepFor(now) !== 'done') return false
        // Unless the session here changed while the answer was on its way.
        if (before && now.user && shown() === was && (now.user.id !== before || was?.user?.id !== before)) store(now)
        return true
      },
      end: () => {
        const me = shown()
        if (me && stepFor(me) === 'done') setExpired(true)
      },
    }
    sessionFollowers.set(qc, follower)
    return () => void sessionFollowers.delete(qc)
  }, [qc, adapter, store])

  // Somebody may have signed in in another tab while the dialog was open.
  React.useEffect(() => {
    if (!ended) return
    let asking = false
    let over = false
    const look = () => {
      if (asking || document.visibilityState === 'hidden') return
      asking = true
      void adapter
        .me()
        .then(
          (now) => {
            if (over || stepFor(now) !== 'done') return
            store(now)
            void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
          },
          () => {}, // the dialog stays
        )
        .finally(() => (asking = false))
    }
    window.addEventListener('focus', look)
    document.addEventListener('visibilitychange', look)
    return () => {
      over = true
      window.removeEventListener('focus', look)
      document.removeEventListener('visibilitychange', look)
    }
  }, [ended, adapter, store, qc])

  const signOut = React.useCallback(async () => {
    try {
      await adapter.signOut()
    } catch (e) {
      if (!adapter.isExpired(e)) {
        announce('The server could not be told, so you may still be signed in. Try again when it is reachable.', 'error')
        return
      }
    }
    reauth.cancel()
    setLeft(true)
    setExpired(false)
    const now = qc.getQueryData(sessionQuery(adapter).queryKey)
    if (now) storeSession(qc, { ...now, authenticated: false, limited: false, user: null, roles: null, permissions: null })
    navigate(loginPath)
    clearUserData(qc)
    // Visitors have a CSRF token too, and a sign-in needs it.
    await qc.invalidateQueries({ queryKey: ['session'] })
  }, [adapter, qc, navigate, loginPath, reauth])

  const release = React.useCallback(() => {
    setKept(undefined)
    setExpired(false)
  }, [])
  const page = React.useMemo(() => ({ held, release }), [held, release])

  const { refetch } = session
  const status: AuthStatus = !me ? (session.isError ? 'error' : 'loading') : signedIn ? 'signed-in' : me.authenticated ? 'second-factor' : 'signed-out'
  const value = React.useMemo<Auth>(
    () => ({
      adapter,
      status,
      me,
      server: info.data,
      ready: status !== 'loading' && status !== 'error' && (status !== 'signed-in' || !adapter.info || !info.isPending),
      error: me ? undefined : session.error,
      retry: () => void refetch(),
      store,
      signOut,
      expired: ended,
      signInHref: (next) => signInHref(left ? undefined : (next ?? window.location.pathname + window.location.search + window.location.hash), loginPath),
      loginPath,
      reauth,
    }),
    [adapter, status, me, info.data, info.isPending, session.error, refetch, store, signOut, ended, left, loginPath, reauth],
  )
  // An installation may have a name of its own.
  const given = useAppInfo()
  const name = info.data?.name
  const app = React.useMemo(() => (name ? { ...given, name } : given), [given, name])
  const access = React.useMemo<Access | undefined>(() => (signedIn ? { grants: me?.permissions ?? [], features: { ...info.data?.features, ...features } } : undefined), [signedIn, me, info.data, features])
  return (
    <AuthContext.Provider value={value}>
      <HeldSessionContext.Provider value={page}>
      <AccessProvider value={access}>
        <MutationGuardContext.Provider value={reauth.guard}>
          <AppInfoProvider app={app}>
            <ServerTimeZone timeZone={info.data?.timezone}>
              {children}
              {reauthDialog}
              {expiredDialog}
            </ServerTimeZone>
          </AppInfoProvider>
        </MutationGuardContext.Provider>
      </AccessProvider>
      </HeldSessionContext.Provider>
    </AuthContext.Provider>
  )
}

export interface AuthGuardProps extends Requirement {
  children: React.ReactNode
  /** While the session is being loaded. */
  fallback?: React.ReactNode
  /** For somebody who is signed in but may not see this. */
  forbidden?: React.ReactNode
}

/** AuthGuard shows its children to who is signed in, and sends others to the sign-in page. With a requirement it also checks permissions and features. The server checks again. */
export function AuthGuard({ children, fallback, forbidden, ...requirement }: AuthGuardProps) {
  const auth = useAuth()
  const { navigate } = useNavigation()
  const { meets } = usePermissions()
  const away = auth.status === 'signed-out' || auth.status === 'second-factor'
  const href = away ? auth.signInHref() : undefined
  React.useEffect(() => {
    if (href) navigate(href, { replace: true })
  }, [href, navigate])
  if (auth.status === 'error')
    return (
      <Center className="min-h-dvh">
        <ErrorState title="The application could not be started" error={auth.error} onRetry={auth.retry} />
      </Center>
    )
  if (away || !auth.ready)
    return (
      <>
        {fallback ?? (
          <Center className="min-h-dvh">
            <Spinner />
          </Center>
        )}
      </>
    )
  if (!meets(requirement)) return <>{forbidden ?? <ErrorState title="You may not see this page" />}</>
  // Another user starts afresh: no open dialog, no draft of the one before.
  return <React.Fragment key={auth.me?.user?.id}>{children}</React.Fragment>
}
