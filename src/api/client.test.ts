import { describe, expect, it, vi } from 'vitest'
import { ApiError, createClient, errorMessage } from './client.js'

interface paths {
  '/users/{id}': { get: { parameters: { path: { id: string } }; responses: { 200: { content: { 'application/json': { id: string } } } } } }
}
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers })
const make = (...answers: (Response | Error)[]) => {
  const f = vi.fn<typeof fetch>(async () => {
    const a = answers.shift()!
    if (a instanceof Error) throw a
    return a
  })
  return { f, c: createClient<paths>({ fetch: f, appName: 'Test' }) }
}

describe('createClient', () => {
  it('fills the path and returns the entity tag', async () => {
    const { f, c } = make(json({ id: 'a/b' }, 200, { ETag: '"1"' }))
    expect(await c.api.getVersioned('/users/{id}', { path: { id: 'a/b' } })).toEqual({ data: { id: 'a/b' }, etag: '"1"' })
    expect(f.mock.calls[0]![0]).toBe('/api/v1/users/a%2Fb')
  })
  it('turns a problem into an ApiError with messages per field', async () => {
    const { c } = make(json({ code: 'validation_failed', detail: 'Bad', errors: [{ field: 'body.name', message: 'taken' }] }, 422, { 'X-Request-ID': 'r1' }))
    const e = (await c.request('/x', { method: 'POST', body: {} }).catch((x: unknown) => x)) as ApiError
    expect(e).toBeInstanceOf(ApiError)
    expect(e.fieldErrors()).toEqual({ name: 'taken' })
    expect(e.requestId).toBe('r1')
  })
  it('renews a stale CSRF token once', async () => {
    const { f, c } = make(json({ code: 'csrf_failed' }, 403), json({ csrf_token: 'new' }), json({}, 204))
    await c.request('/x', { method: 'POST' })
    expect((f.mock.calls[2]![1]!.headers as Record<string, string>)['X-CSRF-Token']).toBe('new')
  })
  it('says which server cannot be reached', async () => {
    const { c } = make(new TypeError('failed'))
    expect(errorMessage(await c.request('/x').catch((x: unknown) => x))).toMatch(/^Test could not be reached/)
  })
  it('holds other requests while the session may be replaced', async () => {
    const order: string[] = []
    let release!: () => void
    const c = createClient({
      fetch: async (u) => {
        order.push(String(u))
        if (String(u).includes('login')) await new Promise<void>((r) => (release = r))
        return json({})
      },
    })
    const login = c.request('/auth/login', { method: 'POST' })
    const other = c.request('/users')
    await Promise.resolve()
    await new Promise((r) => setTimeout(r))
    expect(order).toEqual(['/api/v1/auth/login'])
    release()
    await Promise.all([login, other])
    expect(order).toHaveLength(2)
  })
})
