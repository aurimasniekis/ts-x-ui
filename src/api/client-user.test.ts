import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient } from './client.js'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const make = (...answers: Response[]) => {
  const f = vi.fn<typeof fetch>(async () => answers.shift()!)
  const onError = vi.fn()
  return { f, onError, c: createClient({ fetch: f, onError }) }
}
const refused = () => json({ code: 'csrf_failed' }, 403)
const me = (id: string) => json({ csrf_token: `t-${id}`, user: { id } })

afterEach(() => vi.unstubAllGlobals())

describe('a change made for one user', () => {
  it('is not repeated when the token turns out to be another user’s, without a provider either', async () => {
    const { f, c, onError } = make(refused(), me('bob'))
    const changed = vi.fn()
    c.onUserChanged!(changed)
    c.setCSRFToken('t-ada', 'ada')
    await expect(c.request('/x', { method: 'POST' })).rejects.toMatchObject({ code: 'user_changed' })
    expect(f).toHaveBeenCalledTimes(2)
    expect(changed).toHaveBeenCalledOnce()
    expect(onError).toHaveBeenCalledOnce()
  })

  it('is not sent with a token of another user', async () => {
    const { f, c } = make()
    c.setSessionUser!('ada')
    c.setCSRFToken('t-bob', 'bob')
    await expect(c.request('/x', { method: 'DELETE' })).rejects.toMatchObject({ code: 'user_changed' })
    expect(f).not.toHaveBeenCalled()
  })

  it('is not sent when the user changed while it waited for the session', async () => {
    let answer!: () => void
    const f = vi.fn<typeof fetch>(async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return json({})
    })
    const c = createClient({ fetch: f })
    c.setSessionUser!('ada')
    const login = c.request('/auth/login', { method: 'POST' })
    const change = c.request('/x', { method: 'POST' })
    await new Promise((resolve) => setTimeout(resolve))
    c.setSessionUser!('bob')
    answer()
    await login
    await expect(change).rejects.toMatchObject({ code: 'user_changed' })
    expect(f).toHaveBeenCalledOnce()
  })

  it.each(['ada', 'bob'])('decides the same way for an upload (%s is signed in)', async (now) => {
    const sent: string[] = []
    vi.stubGlobal(
      'XMLHttpRequest',
      class {
        upload = {}
        status = 0
        responseText = ''
        token = ''
        onload?: () => void
        open() {}
        setRequestHeader(name: string, value: string) {
          if (name === 'X-CSRF-Token') this.token = value
        }
        getAllResponseHeaders = () => ''
        send() {
          sent.push(this.token)
          this.status = this.token === `t-${now}` && sent.length > 1 ? 204 : 403
          this.responseText = '{"code":"csrf_failed"}'
          this.onload?.()
        }
      },
    )
    const { c } = make(me(now))
    c.setSessionUser!('ada')
    c.setCSRFToken('old', 'ada')
    const upload = c.upload('/files', new Blob(['x']))
    if (now === 'ada') await upload
    else await expect(upload).rejects.toMatchObject({ code: 'user_changed' })
    expect(sent).toEqual(now === 'ada' ? ['old', 't-ada'] : ['old'])
  })
})
