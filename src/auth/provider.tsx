import * as React from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, refusedInSession, userChanged } from '../api/client.js'
import { useClient } from '../api/context.js'
import { MutationGuardContext } from '../api/mutation.js'
import { onLapse, saidItself } from '../api/session-lapse.js'
import { SentContext, type Sent } from '../api/sender.js'
import { SessionUserContext } from '../api/session-user.js'
import { announceUserChanged, USER_CHANGED_TOAST } from '../api/user-changed.js'
import { ErrorState } from '../components/feedback.js'
import { Center } from '../components/layout.js'
import { Spinner } from '../components/spinner.js'
import { ServerTimeZone } from '../components/time-zone.js'
import { announce, dismissAllBut } from '../core/announce.js'
import { withdrawQuestions } from '../core/withdraw.js'
import { useNavigation } from '../navigation/adapter.js'
import { AppInfoProvider, useAppInfo } from '../navigation/app-info.js'
import { AccessProvider, usePermissions, type Access, type Requirement } from '../permissions/index.js'
import { clearUserData, goxAuth, serverInfoQuery, sessionQuery, signInHref, stepFor, storeSession, type AuthAdapter, type Me } from './adapter.js'
import { AuthContext, useAuth, type Auth, type AuthStatus } from './context.js'
import { ReauthDialog, SessionExpiredDialog } from './dialogs.js'
import { sessionFollowers } from './follow.js'
import { PageSessionContext } from './page.js'
import { createReauth } from './reauth.js'

/**
 * A change of the query client that is still pending is neither started nor
 * tried again: it was asked for by the user before.
 */
function refuseWaiting(qc: QueryClient) {
  for (const mutation of qc.getMutationCache().getAll()) {
    if (mutation.state.status !== 'pending') continue
    mutation.options = { ...mutation.options, mutationFn: () => Promise.reject(userChanged()), retry: false }
    // Its hook would hand in its own function again when it renders.
    mutation.setOptions = () => {}
  }
}

export interface AuthProviderProps {
  children: React.ReactNode
  /** How to talk to the server (default: goxAuth of the ApiProvider's client). Keep it stable. */
  adapter?: AuthAdapter
  /** Features that are on or off, over what the server says: modules, and facts about how it behaves, such as keeps_api_tokens. */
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
  // How many guards show their page. Without one, or without a dialog, there is nothing to hold.
  const [guards, setGuards] = React.useState(0)
  const show = React.useCallback(() => {
    setGuards((n) => n + 1)
    return () => setGuards((n) => n - 1)
  }, [])
  // false is what `condition && <Dialog />` gives, and means no dialog as null does.
  const holds = expiredDialog !== null && expiredDialog !== false && guards > 0
  // Who can ask for the second factor over the page: SessionExpiredDialog, or a LoginForm
  // inside `expiredDialog`. A LoginForm elsewhere is not over the page and does not count.
  const [dialogs, setDialogs] = React.useState(0)
  const [forms, setForms] = React.useState(0)
  const steps = React.useCallback(() => {
    setForms((n) => n + 1)
    return () => setForms((n) => n - 1)
  }, [])
  const knows = dialogs + forms > 0
  // A refetch may find nobody: the session ran out, or somebody signed out elsewhere. A guard's
  // page stays as it was, behind the dialog, until somebody signs in or this user signs out.
  // It also stays while this user, and no other, still owes the second factor and can be asked
  // for it there. Otherwise the sign-in page asks.
  const [kept, setKept] = React.useState<Me>()
  const found = session.data
  const complete = found !== undefined && stepFor(found) === 'done'
  const returning = knows && found?.limited === true && found.user?.id === kept?.user?.id
  const last = left || !holds ? undefined : complete ? found : found?.authenticated && !returning ? undefined : kept
  if (last !== kept) setKept(last)
  const held = !complete && last !== undefined
  const half = held && found?.authenticated === true
  // For what is asked outside of rendering.
  const halfRef = React.useRef(false)
  const heldRef = React.useRef(false)
  const knowsRef = React.useRef(false)
  const holdsRef = React.useRef(false)
  React.useLayoutEffect(() => {
    halfRef.current = half
    heldRef.current = held
    knowsRef.current = knows
    holdsRef.current = holds
  }, [half, held, knows, holds])
  const me = held ? last : found
  const signedIn = me?.authenticated === true && !me.limited
  const info = useQuery({ ...serverInfoQuery(adapter), enabled: signedIn && !!adapter.info })
  const [expired, setExpired] = React.useState(false)
  const expiredRef = React.useRef(false)
  // Asked after a refusal, the server said that nobody is there, as an error.
  const absent = React.useRef(false)
  React.useLayoutEffect(() => {
    expiredRef.current = expired
    if (!expired) absent.current = false
  }, [expired])
  // The refs follow a render, and `onDone` of a sign-in can send a change before that one.
  // The session in the cache is already complete then.
  const signInDone = React.useCallback(() => stepFor(qc.getQueryData<Me>(sessionQuery(adapter).queryKey)) === 'done', [qc, adapter])
  const stillHalf = React.useCallback(() => halfRef.current && !signInDone(), [signInDone])
  // Nor is anybody asked when the session says that nobody is there, however late a refusal comes.
  const nobody = React.useCallback(() => qc.getQueryData<Me>(sessionQuery(adapter).queryKey)?.authenticated === false, [qc, adapter])
  // While the dialog waits for the code, a refused change is its business, not a second question.
  const reauth = React.useMemo(() => createReauth((e) => (stillHalf() || nobody() ? undefined : adapter.reauthKind(e)), () => heldRef.current && !signInDone()), [adapter, stillHalf, nobody, signInDone])
  const ended = (held || (expired && holds)) && signedIn
  // Whose data is loaded.
  const owner = React.useRef<string>(undefined)
  // Who is signed in here, also before the second factor. Changes are made for this user.
  const here = React.useRef<string>(undefined)
  const sessionUser = React.useCallback(() => here.current, [])
  // What was just refused because somebody else is signed in.
  const refused = React.useRef<'change' | 'sign-out'>(undefined)

  // However the session arrives, an answer or a fetch of the application's, somebody else may be in it.
  React.useEffect(() => {
    const key = sessionQuery(adapter).queryKey
    let seen = qc.getQueryData(key)
    const follow = (next: Me) => {
      const before = owner.current
      const incomplete = seen !== undefined && stepFor(seen) !== 'done'
      const done = stepFor(next) === 'done'
      seen = next
      if (done) owner.current = next.user?.id
      if (next.authenticated) setLeft(false)
      const told = refused.current
      refused.current = undefined
      if (next.user && (done || next.user.id !== before)) {
        here.current = next.user.id
        client.setSessionUser?.(next.user.id)
      }
      if (!before || !next.user) return
      if (next.user.id !== before) {
        // Nothing of the user before may stay, also not on screen or in a question still open.
        // A change waiting for the password is left undone now.
        const waiting = reauth.store.state !== null
        reauth.cancel(userChanged())
        withdrawQuestions()
        dismissAllBut(USER_CHANGED_TOAST)
        refuseWaiting(qc)
        // The new page would not show that something was left undone.
        if (told === 'sign-out') announceUserChanged('Somebody else is signed in now, so you may not have been signed out.')
        else if (told || waiting) announceUserChanged()
        if (done) {
          setExpired(false)
          void qc.resetQueries({ predicate: (q) => q.queryKey[0] !== 'session' && q.queryKey[0] !== 'setup' })
        } else clearUserData(qc)
      } else if (done && incomplete) {
        setExpired(false)
        // What was refused in between is asked again.
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      }
    }
    if (seen) follow(seen)
    return qc.getQueryCache().subscribe((e) => {
      if (e.type === 'updated' && e.action.type === 'success' && e.query.queryKey[0] === 'session') follow(e.query.state.data as Me)
    })
  }, [qc, adapter, reauth, client])

  // The client found somebody else signed in: ask who, and the answer is followed above.
  React.useEffect(
    () =>
      client.onUserChanged?.(() => {
        // Further refusals join the question that is running: starting it again would only delay the answer.
        const asking = refused.current !== undefined
        refused.current ??= 'change'
        void qc.invalidateQueries({ queryKey: ['session'] }, { cancelRefetch: !asking })
      }),
    [client, qc],
  )

  // A page that the browser brings back as it was left may show who is no longer signed in.
  React.useEffect(() => {
    const restored = (e: PageTransitionEvent) => {
      if (e.persisted) void qc.invalidateQueries({ queryKey: ['session'] })
    }
    window.addEventListener('pageshow', restored)
    return () => window.removeEventListener('pageshow', restored)
  }, [qc])

  // Not a refusal after which the client has seen that the session holds.
  // Before the second factor the server refuses with what else asks for a code.
  const lapsed = React.useCallback((error: unknown) => (adapter.isExpired(error) && !refusedInSession.has(error as object)) || (stillHalf() && adapter.reauthKind(error) === 'code'), [adapter, stillHalf])

  // Whether it is still open who goes on here: the session dialog is over the page, or the
  // server is being asked after a refusal. Not once this provider is gone.
  const alive = React.useRef(true)
  const undecided = React.useCallback(() => {
    if (!alive.current) return false
    return signInDone() ? expiredRef.current && (holdsRef.current || !absent.current) : holdsRef.current
  }, [signInDone])
  const waiters = React.useRef<(() => void)[]>([])
  const decide = React.useCallback(() => {
    if (!undecided()) waiters.current.splice(0).forEach((go) => go())
  }, [undecided])
  // Who sends a request, for its answer.
  const send = React.useCallback((): Sent => {
    const who = here.current
    const unchanged = () => who === undefined || here.current === who
    // Sent while somebody is asked to sign in, such as that sign-in itself: waiting for the
    // sign-in could wait for this very answer. Only somebody else taking over keeps it back.
    // Without a held page the session may still be asked about while it is over: the sign-in
    // that ends it may come from this very request, so it is not waited for either.
    if (holdsRef.current ? !signInDone() || expiredRef.current : nobody() || expiredRef.current) {
      return { still: unchanged, settled: () => Promise.resolve(unchanged()) }
    }
    const open = () => here.current === who && undecided()
    const still = () => unchanged() && (who === undefined || (!nobody() && !(expiredRef.current && absent.current && !holdsRef.current)))
    return {
      still,
      settled: async (refusal) => {
        // The dialog is about this one. It is shown as it comes where no dialog takes it over.
        if (refusal !== undefined && lapsed(refusal)) return open() || still()
        while (open()) await new Promise<void>((go) => waiters.current.push(go))
        return still()
      },
    }
  }, [undecided, nobody, lapsed, signInDone])
  React.useEffect(() => {
    client.setSender?.(() => {
      const sent = send()
      return () => sent.settled()
    })
    return () => client.setSender?.(undefined)
  }, [client, send])

  // Any request may be the one that finds out that the session is over.
  React.useEffect(() => {
    if (!signedIn) return
    const notice = (error: unknown) => lapsed(error) && setExpired(true)
    const stop = [
      qc.getQueryCache().subscribe((e) => e.type === 'updated' && e.action.type === 'error' && notice(e.action.error)),
      qc.getMutationCache().subscribe((e) => e.type === 'updated' && e.action.type === 'error' && notice(e.action.error)),
    ]
    return () => stop.forEach((s) => s())
  }, [qc, lapsed, signedIn])

  // While SessionExpiredDialog is there to ask, a request it was refused for is its business,
  // and not an error for a form or a toast as well. A dialog of the application's own is not
  // known to be open, so errors are shown as they come.
  const notDone = React.useRef('')
  const cover = React.useCallback((message: string) => {
    notDone.current = message
    setDialogs((n) => n + 1)
    return () => setDialogs((n) => n - 1)
  }, [])
  const covering = dialogs > 0 && holds && signedIn
  const [claimed, setClaimed] = React.useState(0)
  const claimers = React.useRef<{ error: object; user: string | undefined; settle: (answered: boolean) => void }[]>([])
  // Gives the user who is to be told that something was not done, if anybody is.
  const answer = React.useCallback((answered: boolean) => {
    const all = claimers.current.splice(0)
    all.forEach((c) => c.settle(answered))
    return answered ? all.find((c) => c.user === here.current && !saidItself(c.error))?.user : undefined
  }, [])
  React.useEffect(() => {
    if (!covering) return
    return onLapse((error) => {
      if (!lapsed(error)) return undefined
      setExpired(true)
      setClaimed((n) => n + 1)
      return new Promise<boolean>((settle) => claimers.current.push({ error: error as object, user: here.current, settle }))
    })
  }, [covering, lapsed])
  // The dialog is gone: was somebody signed in again? A second factor still to come is one too.
  const asking = dialogs > 0 && ended
  const again = found?.authenticated === true && (!expired || found.limited)
  // Said once the sign-in is complete, so after a second factor that is still asked for.
  const owed = React.useRef<string>(undefined)
  const said = React.useRef(0)
  React.useEffect(() => {
    if (!asking) owed.current = answer(again) ?? owed.current
    if (owed.current === undefined || !found) return
    if (found.authenticated) {
      if (stepFor(found) !== 'done') return
      if (found.user?.id === owed.current && notDone.current) {
        // A new toast each time: a screen reader is not told of one that only stays.
        toast.dismiss(`ts-x-ui-not-done-${said.current}`)
        toast.error(notDone.current, { id: `ts-x-ui-not-done-${++said.current}`, duration: 10_000 })
      }
    }
    owed.current = undefined
  }, [asking, again, claimed, found, answer])
  React.useEffect(() => () => void answer(false), [answer])

  // A request was refused where no dialog is shown: ask who is there, so that the guard or
  // the page goes on from the answer.
  React.useEffect(() => {
    if (!expired || holds || !signedIn) return
    // Also when the question fails, so that the next refused request asks again. Not when it was
    // answered with "not signed in" as an error: that would ask without end.
    void qc.invalidateQueries({ queryKey: ['session'] }, { cancelRefetch: false, throwOnError: true }).then(
      () => setExpired(false),
      (e) => {
        if (!adapter.isExpired(e)) return setExpired(false)
        absent.current = true
        decide()
      },
    )
  }, [expired, holds, signedIn, qc, adapter, decide])

  // Nobody is signed in and no page is held: what was asked has nobody to answer it.
  const gone = found !== undefined && !found.authenticated && !held
  React.useEffect(() => {
    if (!gone || left || !owner.current) return
    reauth.cancel()
    withdrawQuestions()
    here.current = undefined
    client.setSessionUser?.(undefined)
  }, [gone, left, reauth, client])

  // Whatever decides who goes on is drawn, so answers that wait for it are looked at then.
  React.useEffect(decide)
  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      decide()
    }
  }, [decide])

  const store = React.useCallback(
    (next: Me) => {
      // An answer still on its way was asked before this one, and may say nobody.
      if (next.authenticated) void qc.cancelQueries({ queryKey: ['session'] })
      storeSession(qc, next)
      if (next.authenticated && !next.limited) setExpired(false)
    },
    [qc],
  )

  // After a sign-in in the dialog or in another tab, what was refused in between is read again.
  // For a held page the session was incomplete, so following the session does that, and once
  // is enough. It also clears the data for another account.
  const readAgain = React.useCallback(
    (now: Me) => {
      // A session that names no user is not followed, so it is read here.
      if (!(heldRef.current && owner.current) && now.user?.id === owner.current) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
    },
    [qc],
  )

  // For the change feed, whose stream may be the first to notice.
  React.useEffect(() => {
    const shown = () => qc.getQueryData(sessionQuery(adapter).queryKey)
    const follower = {
      check: async (signal?: AbortSignal) => {
        const was = shown()
        const before = owner.current
        const stored = () => qc.getQueryState(sessionQuery(adapter).queryKey)?.dataUpdateCount
        const asked = stored()
        // A "no" says nothing about a session that was stored after the question was sent.
        const since = () => stored() !== asked && stepFor(shown()) === 'done'
        let now: Me
        try {
          now = await adapter.me(signal)
        } catch (e) {
          if (adapter.isExpired(e) || (e instanceof ApiError && e.status === 401)) return since()
          throw e
        }
        // An adapter may not heed the signal, and by now the answer is out of date.
        signal?.throwIfAborted()
        if (stepFor(now) !== 'done') return since()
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
            if (over) return
            // There this user gave the password alone: the dialog goes on with the code.
            // Only where the code can be asked for: otherwise storing it would take the page away.
            if (stepFor(now) === 'code' && now.user?.id === owner.current && knowsRef.current) return store(now)
            if (stepFor(now) !== 'done') return
            store(now)
            readAgain(now)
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
  }, [ended, adapter, store, readAgain])

  const signOut = React.useCallback(async () => {
    const who = here.current
    try {
      await adapter.signOut()
    } catch (e) {
      // Somebody else is signed in: their session is not ended, and the page takes them over.
      if (e instanceof ApiError && e.code === 'user_changed') {
        refused.current = 'sign-out'
        return
      }
      if (!adapter.isExpired(e)) {
        if (here.current === who) announce('The server could not be told, so you may still be signed in. Try again when it is reachable.', 'error')
        return
      }
    }
    reauth.cancel()
    withdrawQuestions()
    here.current = undefined
    client.setSessionUser?.(undefined)
    setLeft(true)
    setExpired(false)
    const now = qc.getQueryData(sessionQuery(adapter).queryKey)
    if (now) storeSession(qc, { ...now, authenticated: false, limited: false, user: null, roles: null, permissions: null })
    navigate(loginPath)
    clearUserData(qc)
    // Visitors have a CSRF token too, and a sign-in needs it.
    await qc.invalidateQueries({ queryKey: ['session'] })
  }, [adapter, qc, navigate, loginPath, reauth, client])

  const page = React.useMemo(() => ({ held, half, show, cover, readAgain, steps: () => () => {} }), [held, half, show, cover, readAgain])
  const inDialog = React.useMemo(() => ({ ...page, steps }), [page, steps])

  const { refetch } = session
  const status: AuthStatus = !me ? (session.isError ? 'error' : 'loading') : signedIn ? 'signed-in' : me.authenticated ? 'second-factor' : 'signed-out'
  const value = React.useMemo<Auth>(
    () => ({
      adapter,
      status,
      me,
      server: info.data,
      // isFetched: a query that failed is pending again while it loads again, and that must not take the page away.
      ready: status !== 'loading' && status !== 'error' && (status !== 'signed-in' || !adapter.info || !info.isPending || info.isFetched),
      error: me ? undefined : session.error,
      retry: () => void refetch(),
      store,
      signOut,
      expired: ended,
      signInHref: (next) => signInHref(left ? undefined : (next ?? window.location.pathname + window.location.search + window.location.hash), loginPath),
      loginPath,
      reauth,
    }),
    [adapter, status, me, info.data, info.isPending, info.isFetched, session.error, refetch, store, signOut, ended, left, loginPath, reauth],
  )
  // An installation may have a name of its own.
  const given = useAppInfo()
  const name = info.data?.name
  const app = React.useMemo(() => (name ? { ...given, name } : given), [given, name])
  const access = React.useMemo<Access | undefined>(() => (signedIn ? { grants: me?.permissions ?? [], features: { ...info.data?.features, ...features } } : undefined), [signedIn, me, info.data, features])
  return (
    <AuthContext.Provider value={value}>
      <PageSessionContext.Provider value={page}>
      <AccessProvider value={access}>
        <SessionUserContext.Provider value={sessionUser}>
        <SentContext.Provider value={send}>
        <MutationGuardContext.Provider value={reauth.guard}>
          <AppInfoProvider app={app}>
            <ServerTimeZone timeZone={info.data?.timezone}>
              {children}
              {reauthDialog}
              <PageSessionContext.Provider value={inDialog}>{expiredDialog}</PageSessionContext.Provider>
            </ServerTimeZone>
          </AppInfoProvider>
        </MutationGuardContext.Provider>
        </SentContext.Provider>
        </SessionUserContext.Provider>
      </AccessProvider>
      </PageSessionContext.Provider>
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
  const { show } = React.useContext(PageSessionContext)
  const shown = auth.status === 'signed-in'
  React.useEffect(() => (shown ? show() : undefined), [shown, show])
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
