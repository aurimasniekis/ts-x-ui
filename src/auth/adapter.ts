import { queryOptions, type QueryClient } from '@tanstack/react-query'
import { ApiError, type BaseClient } from '../api/client.js'
import type { Grant } from '../permissions/index.js'

/** Me is the session as GET /auth/me describes it, also for visitors. */
export interface Me {
  authenticated: boolean
  /** The second factor is still missing: nothing else works yet. */
  limited: boolean
  user: { id: string; username: string; name: string } | null
  roles: string[] | null
  permissions: Grant[] | null
  two_factor_enabled: boolean
  has_password: boolean
  mfa_required?: boolean
  csrf_token: string
  providers: SignInProvider[] | null
  /** How many single sign-on identities are linked. */
  identities?: number
}

/** SignInProvider is an identity provider the server can sign in with. */
export interface SignInProvider {
  id: string
  label: string
}

export interface AuthSession {
  id: string
  current: boolean
  method: string
  provider?: string
  provider_label?: string
  created_at: string
  last_seen_at: string
  expires_at: string
  ip?: string
  user_agent?: string
}

/** LinkedIdentity is an account at an identity provider that signs the user in. */
export interface LinkedIdentity {
  id: string
  issuer: string
  provider: string
  /** Text of the provider's button; empty when it is no longer configured. */
  label: string
  linked_at: string
}

/** Enrollment is a new authenticator secret, which is shown only now. */
export interface Enrollment {
  secret: string
  otpauth_uri: string
}
/** Confirmation holds recovery codes, which are shown only now. */
export interface Confirmation {
  recovery_codes: string[] | null
  me?: Me
}

/** Proof is a password or a second factor. */
export type Proof = { password: string } | { code: string } | { recovery_code: string }

export interface SetupInput {
  token: string
  username: string
  display_name?: string
  password: string
}

/** ServerInfo is what the server has: GET /features. */
export interface ServerInfo {
  /** Name of this installation. */
  name: string
  version: string
  /** IANA name; empty is the browser's own. Times are shown in it, unless a TimeZoneProvider says otherwise. */
  timezone?: string
  features: Record<string, boolean>
}

/** AuthAdapter is how the library talks to a server about sessions. goxAuth is the one for go-x auth/webapi; spread it to change single calls. */
export interface AuthAdapter {
  me: (signal?: AbortSignal) => Promise<Me>
  /** Gets every named field of the sign-in form. */
  signIn: (values: Record<string, string>) => Promise<Me>
  secondFactor: (proof: Proof) => Promise<Me>
  signOut: () => Promise<void>
  reauthenticate: (proof: Proof) => Promise<Me | undefined>
  /** What a refused request wants to see again, if that is why it was refused. */
  reauthKind: (error: unknown) => 'password' | 'code' | undefined
  /** Whether an error says that the session is over. */
  isExpired: (error: unknown) => boolean
  changePassword: (input: { current_password?: string; new_password: string }) => Promise<Me | undefined>
  sessions: (signal?: AbortSignal) => Promise<AuthSession[]>
  revokeSession: (id: string) => Promise<void>
  signOutOthers: () => Promise<{ revoked: number }>
  enroll: () => Promise<Enrollment>
  confirmEnrollment: (code: string) => Promise<Confirmation>
  disableTwoFactor: () => Promise<void>
  newRecoveryCodes: () => Promise<Confirmation>
  identities: (signal?: AbortSignal) => Promise<LinkedIdentity[]>
  unlinkIdentity: (id: string) => Promise<void>
  /** Starts linking and answers with the provider's address. */
  linkIdentity: (provider: string, next: string) => Promise<{ url: string }>
  /** Address that starts single sign-on. */
  ssoHref: (provider: string, options?: { next?: string; reauth?: boolean }) => string
  /** Whether the first administrator is still to be made. Leave it out when the server has no setup page. */
  setup?: (signal?: AbortSignal) => Promise<{ required: boolean }>
  completeSetup?: (input: SetupInput) => Promise<unknown>
  /** Leave it out when the server does not say what it has. */
  info?: (signal?: AbortSignal) => Promise<ServerInfo>
}

/** goxAuth talks to go-x auth/webapi below /auth, and to /setup and /features of the template. */
export function goxAuth(client: BaseClient): AuthAdapter {
  const post = <T>(path: string, body?: unknown, query?: Record<string, string>) => client.request<T>(path, { method: 'POST', body, query })
  /** Every answer that describes the session brings the token that the next change needs. */
  const take = <T extends Me | undefined>(me: T): T => {
    if (me?.csrf_token) client.setCSRFToken(me.csrf_token, me.user?.id)
    return me
  }
  const confirmed = (c: Confirmation) => {
    take(c.me)
    return c
  }
  const id = encodeURIComponent
  const code = (e: unknown) => (e instanceof ApiError ? e.code : undefined)
  return {
    me: async (signal) => take(await client.request<Me>('/auth/me', { signal })),
    signIn: async ({ username = '', password = '' }) => take(await post<Me>('/auth/login', { username: username.trim(), password })),
    secondFactor: async (proof) => take(await post<Me>('/auth/login/2fa', proof)),
    signOut: () => post<void>('/auth/logout'),
    reauthenticate: async (proof) => take(await post<Me>('/auth/reauth', proof)),
    reauthKind: (e) => {
      const c = code(e)
      return c === 'reauth_required' ? 'password' : c === 'mfa_required' ? 'code' : undefined
    },
    isExpired: (e) => code(e) === 'unauthenticated',
    changePassword: async (input) => take(await post<Me>('/auth/password', input)),
    sessions: async (signal) => (await client.request<AuthSession[] | null>('/auth/sessions', { signal })) ?? [],
    revokeSession: (s) => client.request<void>(`/auth/sessions/${id(s)}`, { method: 'DELETE' }),
    signOutOthers: () => post('/auth/logout/others'),
    enroll: () => post('/auth/2fa/enroll'),
    confirmEnrollment: async (c) => confirmed(await post('/auth/2fa/confirm', { code: c })),
    disableTwoFactor: () => post('/auth/2fa/disable'),
    newRecoveryCodes: async () => confirmed(await post('/auth/2fa/recovery-codes')),
    identities: async (signal) => (await client.request<{ identities: LinkedIdentity[] | null }>('/auth/identities', { signal })).identities ?? [],
    unlinkIdentity: (i) => client.request<void>(`/auth/identities/${id(i)}`, { method: 'DELETE' }),
    linkIdentity: (provider, next) => post(`/auth/sso/${id(provider)}/link`, undefined, { next }),
    ssoHref: (provider, o = {}) => client.url(`/auth/sso/${id(provider)}/start`, { next: o.next, reauth: o.reauth ? 1 : undefined }),
    setup: (signal) => client.request('/setup', { signal }),
    completeSetup: (input) => post('/setup', input),
    info: (signal) => client.request('/features', { signal }),
  }
}

/** secondFactorProof tells a 6-digit code from a recovery code, so one field takes both. */
export function secondFactorProof(input: string): Proof {
  const digits = input.replace(/\s/g, '')
  return /^\d{6}$/.test(digits) ? { code: digits } : { recovery_code: input.trim() }
}

/** The step a session is at. */
export type SignInStep = 'password' | 'code' | 'done'
export const stepFor = (me: Pick<Me, 'authenticated' | 'limited'> | undefined): SignInStep => (!me?.authenticated ? 'password' : me.limited ? 'code' : 'done')

/**
 * sessionQuery is who is signed in. A router can fetch it before a page loads: `stepFor(await queryClient.fetchQuery(sessionQuery(auth)))`.
 * When nobody is any more, it asks once more: another tab may have renewed the session while the question was on its way.
 */
export const sessionQuery = (auth: AuthAdapter) =>
  queryOptions({
    queryKey: ['session'],
    queryFn: async ({ signal, client, queryKey }) => {
      const had = client.getQueryData<Me>(queryKey)?.authenticated
      try {
        const me = await auth.me(signal)
        if (!had || me.authenticated) return me
      } catch (e) {
        if (!had || !auth.isExpired(e)) throw e
      }
      return auth.me(signal)
    },
    staleTime: 60_000,
  })
export const serverInfoQuery = (auth: AuthAdapter) => queryOptions({ queryKey: ['features'], queryFn: ({ signal }) => auth.info!(signal), staleTime: 5 * 60_000 })
export const setupQuery = (auth: AuthAdapter) => queryOptions({ queryKey: ['setup'], queryFn: ({ signal }) => auth.setup!(signal), staleTime: 60_000 })
export const sessionsQuery = (auth: AuthAdapter) => queryOptions({ queryKey: ['sessions'], queryFn: ({ signal }) => auth.sessions(signal) })
export const identitiesQuery = (auth: AuthAdapter) => queryOptions({ queryKey: ['identities'], queryFn: ({ signal }) => auth.identities(signal) })

/** storeSession keeps the session an answer brought. */
export const storeSession = (qc: QueryClient, me: Me) => void qc.setQueryData(['session'], me)

/** clearUserData forgets everything that was loaded for a user; the session itself stays. */
export const clearUserData = (qc: QueryClient) => qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' && q.queryKey[0] !== 'setup' })

/**
 * safeNext returns the local address to continue to after sign-in. Anything
 * that could leave the origin, or lead back to the sign-in page or into the
 * API, becomes `home`.
 */
export function safeNext(next: string | undefined | null, { home = '/', refuse = ['/sign-in', '/setup', '/api'] }: { home?: string; refuse?: readonly string[] } = {}): string {
  if (!next || next.length > 2048 || !/^\/(?![/\\])/.test(next)) return home
  // Control characters, spaces and backslashes: browsers rewrite them before they parse.
  if ([...next].some((c) => c <= ' ' || c === '\\' || c === '\x7f')) return home
  let url: URL
  try {
    url = new URL(next, 'http://app.invalid')
  } catch {
    return home
  }
  if (url.origin !== 'http://app.invalid' || url.pathname.startsWith('//')) return home
  if (refuse.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return home
  return url.pathname + url.search + url.hash
}

/** signInHref is the sign-in page, which leads back to `next`. */
export function signInHref(next: string | undefined, loginPath = '/sign-in'): string {
  const to = safeNext(next, { refuse: [loginPath, '/setup', '/api'] })
  return to === '/' ? loginPath : `${loginPath}?next=${encodeURIComponent(to)}`
}

const ssoErrors: Record<string, string> = {
  denied: 'Single sign-on was cancelled.',
  unavailable: 'The identity provider could not be reached. Try again later.',
  not_allowed: 'This account has no access. Ask an administrator.',
  rate_limited: 'Too many attempts. Wait a minute and try again.',
  linked_elsewhere: 'That account is already linked to another user.',
}

/** ssoErrorText explains the sso_error a failed single sign-on comes back with. */
// Own keys only: a plain object also has __proto__ and constructor, which an address can name.
export const ssoErrorText = (code: string | undefined | null): string | undefined => (code ? (Object.hasOwn(ssoErrors, code) ? ssoErrors[code] : 'Single sign-on failed. Try again.') : undefined)
