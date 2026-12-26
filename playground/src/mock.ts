import { createClient } from '@aurimasniekis/ts-x-ui/api'

type Handler = (url: URL, init: RequestInit | undefined) => unknown
const handlers = new Map<string, Handler>()

/** mock answers "GET /path" with what the handler returns. Pages of the playground register what they need. */
export const mock = (route: string, handler: Handler) => void handlers.set(route, handler)

export const mockClient = createClient({
  fetch: async (input, init) => {
    const url = new URL(String(input), location.origin)
    const path = url.pathname.replace(/^\/api\/v1/, '')
    const method = init?.method ?? 'GET'
    await new Promise((r) => setTimeout(r, 120))
    const exact = handlers.get(`${method} ${path}`)
    const found = exact ?? [...handlers].find(([k]) => new RegExp(`^${k.replace(/:\w+/g, '[^/]+')}$`).test(`${method} ${path}`))?.[1]
    if (!found) return new Response(JSON.stringify({ status: 404, title: 'Not found', code: 'not_found', detail: `The playground has no answer for ${method} ${path}.` }), { status: 404, headers: { 'Content-Type': 'application/problem+json' } })
    const body = found(url, init)
    return body === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', ETag: '"1"' } })
  },
})
