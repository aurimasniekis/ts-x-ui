/**
 * createClient makes the API client of an application. `api` is typed from an
 * OpenAPI document (openapi-typescript); `request` is for anything else.
 *
 *   import type { paths } from './schema.gen'
 *   export const client = createClient<paths>({ prefix: '/api/v1', appName: 'Starter' })
 *   const { items } = await client.api.get('/users')
 *   await client.api.put('/users/{id}', { path: { id }, body, ifMatch: etag })
 *
 * It sends the CSRF token, turns problem+json into ApiError and renews a stale
 * token once. A change is not repeated, or sent at all, when somebody else than
 * the one it was made for is signed in: it fails with `user_changed`. A request
 * that was refused because the session was renewed after it had been sent is
 * sent once more. A change is only with an idempotency key, and else fails with
 * `session_renewed`. Wrap `fetch` for anything more, such as tracing.
 */

export interface FieldError {
  field: string
  message: string
}

interface Problem {
  title?: string
  detail?: string
  status?: number
  code?: string
  errors?: FieldError[] | null
}

export class ApiError extends Error {
  readonly status: number
  /** Stable machine-readable code, such as `validation_failed`; `network_error` when there was no answer. */
  readonly code: string
  readonly fields: FieldError[]
  readonly requestId?: string
  /** Seconds to wait, from Retry-After. */
  readonly retryAfter?: number
  /** The message is written for people. */
  readonly expected = true

  constructor(status: number, code: string, message: string, o: { fields?: FieldError[] | null; requestId?: string; retryAfter?: number } = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = o.fields ?? []
    this.requestId = o.requestId
    this.retryAfter = o.retryAfter
  }

  /** The first message per body field, for showing next to the inputs. */
  fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {}
    for (const f of this.fields) out[f.field.replace(/^body\./, '')] ??= f.message
    return out
  }
}

/** errorMessage is what to tell the user, with the request ID for finding it in the server's log. */
export function errorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Something went wrong. Try again.'
  const wait = e.retryAfter ? ` Try again in ${e.retryAfter} s.` : ''
  return e.message + wait + (e.requestId && e.status >= 500 ? ` (request ${e.requestId})` : '')
}


/**
 * A change that was made for one user is not made once somebody else is signed
 * in. Not part of the package's API.
 */
export const userChanged = () => new ApiError(409, 'user_changed', 'Somebody else is signed in now, so the change may not have been made.')

/**
 * Refusals as `unauthenticated` after which the client has seen that the session
 * holds: they are about the request, and signing in would not help. Not part of
 * the package's API.
 */
export const refusedInSession = new WeakSet<object>()

/** The session holds, so this is not `unauthenticated`, which would ask to sign in again. */
const sessionRenewed = () => new ApiError(409, 'session_renewed', 'Your session was renewed while this was on its way, so it may not have been done. Check, then try again.')

export type QueryValue = string | number | boolean | null | undefined
export interface RequestOptions {
  method?: string
  body?: unknown
  query?: Record<string, QueryValue | readonly string[]>
  headers?: Record<string, string>
  ifMatch?: string
  signal?: AbortSignal
  /** Sent as Idempotency-Key, so that a repeated request is answered once. With it the client may repeat a change, so give it only to a server that does this. */
  idempotencyKey?: string
}

export interface ClientOptions {
  /** Before every path (default /api/v1). */
  prefix?: string
  /** Named in the message when the server cannot be reached. */
  appName?: string
  /** Replaces fetch, for wrapping requests and for tests. */
  fetch?: typeof fetch
  /** More headers for every request, such as a bearer token. */
  headers?: () => Record<string, string>
  /** Where the current CSRF token is read after another tab rotated the session. false turns CSRF handling off. */
  csrfPath?: string | false
  /** Changes below this path may replace the session cookie; other requests wait for them (default /auth/). */
  rotatingPath?: string
  /** Reads an error response in another format than problem+json. Return undefined for the default. */
  parseError?: (body: unknown, res: Response) => ApiError | undefined
  /** Called for every failed request, for example to notice a session that ended. */
  onError?: (error: ApiError) => void
}

// ---- Types of the OpenAPI document -------------------------------------------

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'
type PathsWith<T, M extends Method> = { [P in keyof T]: T[P] extends { [K in M]?: infer O } ? (O extends { responses: unknown } ? P : never) : never }[keyof T] & string
type Op<T, P extends keyof T, M extends Method> = T[P] extends { [K in M]?: infer O } ? NonNullable<O> : never
type JSONOf<C> = C extends { content: { 'application/json': infer T } } ? T : undefined
type OkStatus = 200 | 201 | 202 | 204
type Responses<O> = O extends { responses: infer R } ? R : never
/** What an operation answers. */
export type ResponseOf<T, P extends keyof T, M extends Method = 'get'> = JSONOf<Responses<Op<T, P, M>>[OkStatus & keyof Responses<Op<T, P, M>>]>
/** What an operation takes. */
export type BodyOf<T, P extends keyof T, M extends Method> = Op<T, P, M> extends { requestBody: { content: { 'application/json': infer B } } } ? B : never
export type QueryOf<T, P extends keyof T, M extends Method = 'get'> = Op<T, P, M> extends { parameters: { query?: infer Q } } ? Exclude<Q, undefined> : never
type PathOf<T, P extends keyof T, M extends Method> = Op<T, P, M> extends { parameters: { path: infer Q } } ? Q : never
type Options<T, P extends keyof T, M extends Method> = Pick<RequestOptions, 'signal' | 'ifMatch' | 'headers' | 'idempotencyKey'> &
  ([PathOf<T, P, M>] extends [never] ? { path?: undefined } : { path: PathOf<T, P, M> }) &
  ([BodyOf<T, P, M>] extends [never] ? { body?: undefined } : { body: BodyOf<T, P, M> }) &
  ([QueryOf<T, P, M>] extends [never] ? { query?: undefined } : { query?: QueryOf<T, P, M> })
type Args<T, P extends keyof T, M extends Method> = [PathOf<T, P, M>] extends [never] ? ([BodyOf<T, P, M>] extends [never] ? [o?: Options<T, P, M>] : [o: Options<T, P, M>]) : [o: Options<T, P, M>]

/** A resource with the entity tag to send as `ifMatch` with an update. */
export interface Versioned<T> {
  data: T
  etag: string
}

type Call<T, M extends Method> = <P extends PathsWith<T, M>>(template: P, ...args: Args<T, P, M>) => Promise<ResponseOf<T, P, M>>
type CallVersioned<T, M extends Method> = <P extends PathsWith<T, M>>(template: P, ...args: Args<T, P, M>) => Promise<Versioned<ResponseOf<T, P, M>>>

export interface TypedApi<T> {
  get: Call<T, 'get'>
  post: Call<T, 'post'>
  put: Call<T, 'put'>
  patch: Call<T, 'patch'>
  delete: Call<T, 'delete'>
  /** Like get, with the entity tag an update has to name. */
  getVersioned: CallVersioned<T, 'get'>
  postVersioned: CallVersioned<T, 'post'>
  putVersioned: CallVersioned<T, 'put'>
}

/** The part of a client the library's modules use; it does not depend on the application's document. */
export interface BaseClient {
  readonly prefix: string
  request: <T>(path: string, o?: RequestOptions) => Promise<T>
  requestVersioned: <T>(path: string, o?: RequestOptions) => Promise<Versioned<T>>
  /** The successful response itself, for downloads and headers. */
  requestRaw: (path: string, o?: RequestOptions) => Promise<Response>
  url: (path: string, query?: RequestOptions['query']) => string
  /**
   * The token for the next change, and the ID of the user it belongs to, as
   * `user.id` at csrfPath has it. Without an ID a refused change is repeated
   * with a renewed token, whoever is signed in by then.
   */
  setCSRFToken: (token: string | undefined, userId?: string) => void
  /**
   * Whom the page shows: a change made for one user fails with `user_changed`
   * for another. AuthProvider uses it; an application needs it only for a client
   * of its own.
   */
  setSessionUser?: (userId: string | undefined) => void
  /**
   * Called when a change was refused because somebody else is signed in.
   * AuthProvider uses it; an application needs it only for a client of its own.
   */
  onUserChanged?: (listener: () => void) => () => void
  /**
   * Tells `download` whom a file is for. The function is called as a download
   * begins; what it returns says, once the file is here, whether the one who
   * asked is still there, and may wait until that is known. AuthProvider uses
   * it; an application needs it only for a client of its own.
   */
  setSender?: (sender: (() => () => Promise<boolean>) | undefined) => void
  /** Sends a file or form, with progress from 0 to 1. */
  upload: <T>(path: string, body: Blob | FormData, o?: { method?: string; onProgress?: (share: number) => void; signal?: AbortSignal; headers?: Record<string, string> }) => Promise<T>
  /** Fetches with the session and saves the answer as a file. */
  download: (path: string, o?: RequestOptions & { filename?: string }) => Promise<void>
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Client<T = {}> extends BaseClient {
  api: TypedApi<T>
}

/** expand fills {name} in a path template. */
export function expand(template: string, values: Record<string, unknown> = {}): string {
  return template.replace(/\{([^}]+)\}/g, (_, k: string) => {
    const v = values[k]
    if (v === undefined || v === '') throw new Error(`no value for {${k}} in ${template}`)
    return encodeURIComponent(String(v))
  })
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export function createClient<T = {}>(options: ClientOptions = {}): Client<T> {
  const { prefix = '/api/v1', appName = 'The server', csrfPath = '/auth/me', rotatingPath = '/auth/' } = options
  let csrf = ''
  // Whose token it is and whom the page shows, as far as either is known.
  let tokenUser: string | undefined
  let pageUser: string | undefined
  let sender: (() => () => Promise<boolean>) | undefined
  // Whether tokens come with their user. Until then, the IDs at csrfPath may not be the ones the page has.
  let named = false
  const asId = (id: unknown) => (id === undefined || id === null ? undefined : String(id))
  const userListeners = new Set<() => void>()

  /** Throws when somebody else than `user`, for whom a change was made, is here now. */
  const sameUser = (user: string | undefined, ...now: (string | undefined)[]) => {
    if (user === undefined || now.every((u) => u === undefined || u === user)) return
    userListeners.forEach((l) => l())
    const error = userChanged()
    options.onError?.(error)
    throw error
  }

  const url: BaseClient['url'] = (path, query = {}) => {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (Array.isArray(v)) v.forEach((x: string) => q.append(k, x))
      else if (v !== undefined && v !== null && v !== '') q.set(k, String(v))
    }
    const s = q.toString()
    return prefix + path + (s ? `?${s}` : '')
  }

  /**
   * Changes below rotatingPath may replace the session cookie (sign-in, a
   * second factor, a new password). A request that goes out meanwhile carries
   * the old cookie, which is refused once the new session exists. So every
   * other request waits for those answers. One that was sent before them can
   * still be refused; `exchange` deals with it.
   */
  let rotation: Promise<unknown> = Promise.resolve()
  // How many of those changes succeeded, each of which may have replaced the cookie.
  let renewals = 0

  const headersFor = (method: string, o: { headers?: Record<string, string>; ifMatch?: string; idempotencyKey?: string }) => {
    const h: Record<string, string> = { Accept: 'application/json', ...options.headers?.() }
    if (method !== 'GET' && csrf) h['X-CSRF-Token'] = csrf
    if (o.ifMatch) h['If-Match'] = o.ifMatch
    if (o.idempotencyKey) h['Idempotency-Key'] = o.idempotencyKey
    return { ...h, ...o.headers }
  }
  const unreachable = () => new ApiError(0, 'network_error', `${appName} could not be reached. Check your connection and that the server is running.`)

  async function sendNow(path: string, method: string, o: RequestOptions): Promise<Response> {
    const headers = headersFor(method, o)
    if (o.body !== undefined) headers['Content-Type'] ??= 'application/json'
    try {
      // Cancelled while it waited to be sent.
      o.signal?.throwIfAborted()
      return await (options.fetch ?? fetch)(url(path, o.query), { method, headers, credentials: 'same-origin', signal: o.signal, body: o.body === undefined ? undefined : JSON.stringify(o.body) })
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e
      throw unreachable()
    }
  }

  async function problem(res: Response): Promise<ApiError> {
    let body: unknown
    try {
      body = JSON.parse(await res.text())
    } catch {
      // A proxy in front of the server may answer with something else.
    }
    const own = options.parseError?.(body, res)
    if (own) return own
    const p = (body ?? {}) as Problem
    return new ApiError(res.status, p.code ?? 'error', p.detail || p.title || `The request failed (HTTP ${res.status}).`, {
      fields: p.errors,
      requestId: res.headers.get('X-Request-ID') ?? undefined,
      retryAfter: Number(res.headers.get('Retry-After')) || undefined,
    })
  }

  interface Here {
    signedIn: boolean
    user?: string
    token: string
  }
  const read = async (res: Response): Promise<Here> => {
    const me = ((await res.json().catch(() => undefined)) ?? {}) as { authenticated?: boolean; limited?: boolean; csrf_token?: string; user?: { id?: unknown } | null }
    const user = asId(me.user?.id)
    return { signedIn: res.ok && user !== undefined && me.authenticated !== false && !me.limited, user, token: me.csrf_token ?? '' }
  }
  const whoIsHere = async () => read((await exchange(csrfPath as string, {}, () => sendNow(csrfPath as string, 'GET', {}))).res)

  // Requests that are refused together ask together.
  let question: Promise<Here | undefined> | undefined
  const ask = () => (question ??= whoIsHere().catch(() => undefined).finally(() => (question = undefined)))

  /** Another tab rotated the session: take its token, unless it is somebody else's. */
  async function renewCSRF(user: string | undefined) {
    const here = await whoIsHere()
    // The token is left as it was, so the next change of this page is refused too.
    if (named) sameUser(user, here.user)
    csrf = here.token
    tokenUser = named && user !== undefined ? here.user : undefined
  }

  /**
   * What to do about a request that was sent with `token`, after `before` renewals,
   * and refused because nobody was signed in. When the session was renewed after it
   * was sent, here or in another tab, it was the old cookie that was refused and the
   * user is still there.
   */
  async function outrun(o: Sending, user: string | undefined, token: string, before: number, running?: typeof question): Promise<'ended' | 'refused' | 'uncertain' | 'repeat'> {
    const change = isChange(o)
    let here: Here | undefined
    // The same session as before: the refusal is about the request itself. Not every
    // server changes the token with the session, but this tab knows what it renewed.
    const same = () => !!token && here?.token === token && renewals === before
    let asked: number
    let asking: typeof question
    do {
      asked = renewals
      asking = ask()
      here = await unlessCancelled(asking, o.signal)
      await rotation
      // Ask again after a sign-in here since then, and when a question that was running
      // at the refusal says that nothing happened: it may be older than the end.
    } while (renewals !== asked || (asking === running && here?.signedIn && same()))
    if (!here?.signedIn) return 'ended'
    if (same()) return 'refused'
    if (change) {
      sameUser(user, pageUser, named ? here.user : undefined)
      // Nobody can say that it is for the one who asked.
      if (user === undefined || here.user !== user) return 'ended'
    } else if ([user, pageUser].some((u) => u !== undefined && u !== here.user)) return 'ended'
    if (user !== undefined && user === pageUser) {
      csrf = here.token
      tokenUser = named ? here.user : undefined
    }
    // A server can also refuse a change that it has made, or a part of it: when the session
    // ends before the answer. Only the key keeps such a change from being made twice.
    return !change || hasKey(o) ? 'repeat' : 'uncertain'
  }

  type Sending = Pick<RequestOptions, 'method' | 'idempotencyKey' | 'headers' | 'signal'>
  const isChange = (o: Sending) => (o.method ?? 'GET') !== 'GET'
  // An empty one does not tell a server which change it was.
  const hasKey = (o: Sending) => Object.entries({ 'Idempotency-Key': o.idempotencyKey, ...o.headers }).some(([name, value]) => name.toLowerCase() === 'idempotency-key' && !!value?.trim())

  /** `answer`, unless the request that waits for it is cancelled first. Others may wait for it too. */
  const unlessCancelled = <R>(answer: Promise<R>, signal?: AbortSignal) =>
    new Promise<R>((resolve, reject) => {
      const cancel = () => reject(signal!.reason as Error)
      if (signal?.aborted) return cancel()
      signal?.addEventListener('abort', cancel, { once: true })
      void answer.then(resolve, reject).finally(() => signal?.removeEventListener('abort', cancel))
    })

  /**
   * Sends a request with `attempt`, again when its CSRF token was stale or the
   * session was renewed under it. `rotates`: it may replace the session itself.
   */
  async function exchange(path: string, o: Sending, attempt: () => Promise<Response>, rotates = false): Promise<{ res: Response; err?: ApiError }> {
    const user = pageUser
    const asksWho = path === csrfPath && !isChange(o)
    let tokenRenewed = false
    // Set when the request was refused and is sent again: that refusal, and the token then.
    let again: { res: Response; err: ApiError; token: string } | undefined
    for (;;) {
      if (!rotates) await rotation
      if (isChange(o)) sameUser(user, pageUser, tokenUser)
      // A read is repeated only for the user who asked.
      else if (again && user !== undefined && pageUser !== user) return again
      const token = csrf
      const before = renewals
      const answer = attempt()
      if (rotates) {
        const done = answer.then(
          (r) => void (r.ok && renewals++),
          () => undefined,
        )
        rotation = Promise.all([rotation, done])
      }
      const res = await answer
      // Sent before the answer was here, so it may not say that the session has ended since.
      const running = question
      if (asksWho) {
        await rotation
        // Asked before the session was renewed: whatever it says is out of date.
        if (renewals !== before) continue
        return res.ok ? { res } : { res, err: await problem(res) }
      }
      if (res.ok) {
        if (!again || isChange(o) || user === undefined) return { res }
        // Another tab may have signed somebody else in since it was asked who is here. A new
        // token that no renewal of this tab explains is a sign of that: ask once more.
        if (pageUser === user && (csrf === again.token || renewals !== before)) return { res }
        return (await outrun(o, user, '', before)) === 'repeat' ? { res } : again
      }
      const err = await problem(res)
      if (csrfPath === false) return { res, err }
      if (err.code === 'csrf_failed' && !tokenRenewed) {
        tokenRenewed = true
        await renewCSRF(user)
        continue
      }
      if (err.code !== 'unauthenticated') return { res, err }
      await rotation
      // Sent again once, and once more only for a renewal that came after that.
      if (again && renewals === before) {
        if ((await outrun(o, user, token, before, running)) !== 'ended') refusedInSession.add(err)
        return { res, err }
      }
      const next = await outrun(o, user, token, before, running)
      if (next === 'refused') refusedInSession.add(err)
      if (next !== 'repeat') return { res, err: next === 'uncertain' ? sessionRenewed() : err }
      again = { res, err, token: csrf }
    }
  }
  const fail = (e: ApiError): never => {
    options.onError?.(e)
    throw e
  }

  async function requestRaw(path: string, o: RequestOptions = {}): Promise<Response> {
    const method = o.method ?? 'GET'
    let answer: Awaited<ReturnType<typeof exchange>>
    try {
      answer = await exchange(path, o, () => sendNow(path, method, o), method !== 'GET' && path.startsWith(rotatingPath))
    } catch (e) {
      // sameUser has told onError itself.
      if (e instanceof ApiError && e.code !== 'user_changed') fail(e)
      throw e
    }
    return answer.err ? fail(answer.err) : answer.res
  }

  async function decode<R>(res: Response): Promise<R> {
    if (res.status === 204) return undefined as R
    const text = await res.text()
    return (text ? JSON.parse(text) : undefined) as R
  }

  const upload: BaseClient['upload'] = async (path, body, o = {}) => {
    const attempt = () =>
      // fetch cannot report the progress of an upload.
      new Promise<Response>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open(o.method ?? 'POST', url(path))
        for (const [k, v] of Object.entries(headersFor(o.method ?? 'POST', o))) xhr.setRequestHeader(k, v)
        xhr.responseType = 'text'
        xhr.upload.onprogress = (e) => e.lengthComputable && o.onProgress?.(e.loaded / e.total)
        xhr.onerror = () => reject(unreachable())
        xhr.onabort = () => reject(new DOMException('The upload was cancelled.', 'AbortError'))
        xhr.onload = () => {
          const headers = new Headers()
          for (const line of xhr.getAllResponseHeaders().trim().split(/\r?\n/)) {
            const i = line.indexOf(':')
            if (i > 0) headers.append(line.slice(0, i).trim(), line.slice(i + 1).trim())
          }
          resolve(new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status, headers }))
        }
        // Cancelled while it waited to be sent.
        if (o.signal?.aborted) return xhr.onabort(new ProgressEvent('abort'))
        o.signal?.addEventListener('abort', () => xhr.abort(), { once: true })
        xhr.send(body)
      })
    const { res, err } = await exchange(path, { ...o, method: o.method ?? 'POST' }, attempt)
    return err ? fail(err) : decode(res)
  }

  const download: BaseClient['download'] = async (path, { filename, ...o } = {}) => {
    const user = pageUser
    const stillThere = sender?.()
    const res = await requestRaw(path, o)
    const named = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1]
    const blob = await res.blob()
    // The file is for who asked: it is not saved once somebody else or nobody is there.
    if (stillThere && !(await stillThere())) return
    if (user !== undefined && pageUser !== user) return
    // Cancelled while it waited.
    o.signal?.throwIfAborted()
    const href = URL.createObjectURL(blob)
    const a = Object.assign(document.createElement('a'), { href, download: filename ?? named ?? 'download' })
    a.click()
    setTimeout(() => URL.revokeObjectURL(href), 10_000)
  }

  interface Loose extends RequestOptions {
    path?: Record<string, unknown>
  }
  const raw = (method: Method, template: string, { path, ...o }: Loose = {}) => requestRaw(expand(template, path), { ...o, method: method.toUpperCase() })
  const versioned = async <R>(res: Response): Promise<Versioned<R>> => ({ etag: res.headers.get('ETag') ?? '', data: await decode<R>(res) })
  const call = (method: Method) => async (template: string, o?: Loose) => decode(await raw(method, template, o))
  const callVersioned = (method: Method) => async (template: string, o?: Loose) => versioned(await raw(method, template, o))

  return {
    prefix,
    url,
    requestRaw,
    request: async (path, o) => decode(await requestRaw(path, o)),
    requestVersioned: async (path, o) => versioned(await requestRaw(path, o)),
    setCSRFToken: (t, userId) => {
      csrf = t ?? ''
      tokenUser = asId(userId)
      named ||= tokenUser !== undefined
    },
    setSessionUser: (userId) => {
      pageUser = asId(userId)
      // What was known about the token is out of date.
      if (tokenUser !== pageUser) tokenUser = undefined
    },
    setSender: (next) => void (sender = next),
    onUserChanged: (listener) => {
      userListeners.add(listener)
      return () => void userListeners.delete(listener)
    },
    upload,
    download,
    api: {
      get: call('get'),
      post: call('post'),
      put: call('put'),
      patch: call('patch'),
      delete: call('delete'),
      getVersioned: callVersioned('get'),
      postVersioned: callVersioned('post'),
      putVersioned: callVersioned('put'),
    } as unknown as TypedApi<T>,
  }
}
