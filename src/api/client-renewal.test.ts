import { describe, expect, it, vi } from 'vitest'
import { createClient, refusedInSession } from './client.js'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

interface Server {
  user: string | undefined
  session: number
  seen: string[]
  slow: Set<string>
  then: Record<string, (() => void) | undefined>
  read: Record<string, (() => void) | undefined>
  signIn: (user: string | undefined) => void
  token: () => string
  release: () => void
  fetch: ReturnType<typeof vi.fn<typeof fetch>>
}

/** A server with one session in the browser's cookie, and requests that can be held on the way. */
function server(o: { token?: string } = {}): Server {
  let count = 0
  const held: (() => void)[] = []
  const s: Server = {
    user: 'ada' as string | undefined,
    session: 0,
    /** Every request that was sent. */
    seen: [] as string[],
    /** Requests to these paths carry the cookie of now, and are answered when they are let through. */
    slow: new Set<string>(),
    /** Run when a request is answered. */
    then: {} as Record<string, (() => void) | undefined>,
    /** Run when the client has read an answer, after all it does about renewals. */
    read: {} as Record<string, (() => void) | undefined>,
    signIn(user: string | undefined) {
      s.user = user
      s.session = ++count
    },
    token: () => o.token ?? `t-${s.session}`,
    release: () => held.shift()!(),
    fetch: vi.fn<typeof fetch>(async (input, init) => {
      const path = String(input).replace('/api/v1', '')
      const cookie = s.session
      s.seen.push(`${init?.method} ${path}`)
      if (s.slow.has(path)) await new Promise<void>((resolve) => held.push(resolve))
      const answer = () => {
        if (path === '/auth/me') return json({ csrf_token: s.token(), user: s.user && { id: s.user } })
        if (path === '/auth/login') {
          s.signIn('bob')
          return json({})
        }
        return cookie === s.session && s.user ? json({ of: s.user }) : json({ code: 'unauthenticated' }, 401)
      }
      const res = answer()
      const then = s.then[path]
      s.then[path] = undefined
      then?.()
      const read = s.read[path]
      s.read[path] = undefined
      if (read) {
        const json = res.json.bind(res)
        res.json = async () => {
          const body: unknown = await json()
          read()
          return body
        }
      }
      return res
    }),
  }
  s.signIn('ada')
  return s
}

/** A client of a page that shows ada. */
function page(s: Server) {
  const c = createClient({ fetch: s.fetch })
  c.setSessionUser!('ada')
  c.setCSRFToken(s.token(), 'ada')
  return c
}
const tick = () => new Promise((resolve) => setTimeout(resolve))
const sent = (s: Server, request: string) => s.seen.filter((x) => x === request).length

/** A read that is on its way when the session is renewed. */
async function onItsWay(s: Server, c = page(s), signal?: AbortSignal) {
  s.slow.add('/notes')
  const read = c.request('/notes', { signal })
  read.catch(() => {})
  await tick()
  s.slow.delete('/notes')
  return { c, read }
}

describe('a read that was refused because of a new session', () => {
  it('is not repeated after another user signed in here', async () => {
    const s = server()
    const { c, read } = await onItsWay(s)
    await c.request('/auth/login', { method: 'POST' })
    c.setSessionUser!('bob')
    s.release()
    await expect(read).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(sent(s, 'GET /notes')).toBe(1)
  })

  it('is not repeated for another user after the page was signed out', async () => {
    const s = server()
    const { c, read } = await onItsWay(s)
    c.setSessionUser!(undefined)
    s.signIn('bob')
    s.release()
    await expect(read).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(sent(s, 'GET /notes')).toBe(1)
  })

  it('is not repeated when another user signs in here just after the question who is signed in', async () => {
    const s = server()
    const { c, read } = await onItsWay(s)
    s.signIn('ada')
    let login: Promise<unknown> | undefined
    // The page has not heard of the new user yet.
    s.read['/auth/me'] = () => void (login = c.request('/auth/login', { method: 'POST' }))
    s.release()
    await expect(read).rejects.toMatchObject({ code: 'unauthenticated' })
    await login
    expect(sent(s, 'GET /notes')).toBe(1)
  })

  it('hands over no answer when another tab signed somebody else in while it was sent again', async () => {
    const s = server()
    const { c, read } = await onItsWay(s)
    s.signIn('ada')
    s.then['/auth/me'] = () => {
      s.signIn('bob')
      s.slow.add('/notes')
    }
    s.release()
    await vi.waitFor(() => expect(sent(s, 'GET /notes')).toBe(2))
    // This page hears of the new session while the answer is on its way.
    c.setCSRFToken(s.token(), 'bob')
    s.release()
    await expect(read).rejects.toMatchObject({ code: 'unauthenticated' })
    expect(sent(s, 'GET /notes')).toBe(2)
  })

  it('hands over the answer when the token changed for the same user', async () => {
    const s = server()
    const { c, read } = await onItsWay(s)
    s.signIn('ada')
    s.then['/auth/me'] = () => s.slow.add('/notes')
    s.release()
    await vi.waitFor(() => expect(sent(s, 'GET /notes')).toBe(2))
    s.slow.delete('/notes')
    c.setCSRFToken('another', 'ada')
    s.release()
    await expect(read).resolves.toEqual({ of: 'ada' })
    expect(sent(s, 'GET /notes')).toBe(2)
    expect(sent(s, 'GET /auth/me')).toBe(2)
  })

  it('stays bounded when every question gives a new token and reads are refused at different times', async () => {
    const s = server()
    const c = page(s)
    let questions = 0
    s.token = () => `t-${s.session}-${++questions}`
    const first = await onItsWay(s, c)
    const second = await onItsWay(s, c)
    s.signIn('ada')
    // Both repeats are held, so that each is under way while the other one asks.
    s.then['/auth/me'] = () => s.slow.add('/notes')
    s.release()
    await vi.waitFor(() => expect(sent(s, 'GET /notes')).toBe(3))
    s.release()
    await vi.waitFor(() => expect(sent(s, 'GET /notes')).toBe(4))
    s.slow.delete('/notes')
    s.release()
    s.release()
    await expect(first.read).resolves.toEqual({ of: 'ada' })
    await expect(second.read).resolves.toEqual({ of: 'ada' })
    expect(sent(s, 'GET /notes')).toBe(4)
    expect(sent(s, 'GET /auth/me')).toBeLessThanOrEqual(3)
  })

  it('knows of a renewal here when the server keeps its token', async () => {
    const s = server({ token: 'kept' })
    const { c, read } = await onItsWay(s)
    s.signIn('ada')
    // Signing in at this server is bob's: answer for a change of ada's password instead.
    s.fetch.mockImplementationOnce(async () => json({}))
    await c.request('/auth/password', { method: 'POST' })
    s.release()
    await expect(read).resolves.toEqual({ of: 'ada' })
  })

  it('stops waiting for the question who is signed in when it is cancelled', async () => {
    const s = server()
    const cancel = new AbortController()
    const { read } = await onItsWay(s, page(s), cancel.signal)
    s.signIn('ada')
    s.slow.add('/auth/me')
    s.release()
    await vi.waitFor(() => expect(sent(s, 'GET /auth/me')).toBe(1))
    cancel.abort()
    await expect(read).rejects.toMatchObject({ name: 'AbortError' })
    expect(sent(s, 'GET /notes')).toBe(1)
  })
})

describe('a session that ends behind a question who is signed in', () => {
  /** Whether the refusal opens the dialog: it is not marked as one the session held for. */
  const opens = (read: Promise<unknown>) => read.then(() => false, (e: object) => !refusedInSession.has(e))

  it('is noticed by a request that was refused while the question was running', async () => {
    const s = server()
    const c = page(s)
    const fetch = s.fetch.getMockImplementation()!
    let answer = () => {}
    // Refused although the session holds, and the question about it is answered late.
    s.fetch.mockImplementationOnce(async () => json({ code: 'unauthenticated' }, 401))
    s.fetch.mockImplementationOnce(async (input, init) => {
      const res = await fetch(input, init)
      await new Promise<void>((resolve) => (answer = resolve))
      return res
    })
    const first = opens(c.request('/notes'))
    await vi.waitFor(() => expect(sent(s, 'GET /auth/me')).toBe(1))
    s.signIn(undefined)
    const second = opens(c.request('/notes'))
    await tick()
    answer()
    await expect(first).resolves.toBe(false)
    await expect(second).resolves.toBe(true)
    expect(sent(s, 'GET /auth/me')).toBe(2)
  })

  it('is noticed by a read that is sent again', async () => {
    const s = server()
    const { read } = await onItsWay(s)
    const opened = opens(read)
    s.signIn('ada')
    s.then['/auth/me'] = () => s.signIn(undefined)
    s.release()
    await expect(opened).resolves.toBe(true)
    expect(sent(s, 'GET /notes')).toBe(2)
  })
})

it.each([{ headers: { 'Idempotency-Key': '' } }, { idempotencyKey: 'k1', headers: { 'Idempotency-Key': ' ' } }])('takes an empty idempotency key for none (%o)', async (o) => {
  const s = server()
  const c = page(s)
  s.slow.add('/save')
  const change = c.request('/save', { method: 'POST', ...o })
  change.catch(() => {})
  await tick()
  s.signIn('ada')
  s.release()
  await expect(change).rejects.toMatchObject({ code: 'session_renewed' })
  expect(sent(s, 'POST /save')).toBe(1)
})
