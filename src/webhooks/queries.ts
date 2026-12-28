import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import type { BaseClient } from '../api/client.js'
import { cursorPaging, type CursorPage } from '../api/query.js'

/** Webhook is an address that gets a signed POST for every matching event. */
export interface Webhook {
  id: string
  name: string
  url: string
  enabled: boolean
  /** Event names or patterns such as user.*; empty: every event. */
  event_types: string[] | null
  /** Last characters of the signing secret. */
  secret_hint: string
  timeout_seconds: number
  max_attempts: number
  /** How the latest delivery ended: ok, failing, or empty when there was none. */
  last_status: string
  last_delivery_at?: string
  /** Who added it; null: unknown. A server that does not keep this leaves it out. */
  created_by?: { id: string; name: string } | null
  /** Why the server turned it off: account_disabled or account_deleted, for the account that added it. */
  disabled_reason?: string
  created_at: string
  updated_at: string
}

export interface WebhookInput {
  name: string
  url: string
  enabled: boolean
  event_types: string[]
  timeout_seconds?: number
  max_attempts?: number
}

/** WebhookWithSecret is the only answer that has the signing secret. */
export type WebhookWithSecret = Webhook & { secret: string }

export interface Delivery {
  id: string
  webhook_id: string
  event_id: string
  event_type: string
  /** failed: it is tried again; dead: given up. */
  status: 'pending' | 'succeeded' | 'failed' | 'dead'
  attempts: number
  next_attempt_at?: string
  /** HTTP status of the latest answer; 0: none. */
  response_status: number
  duration_ms: number
  last_error: string
  created_at: string
  delivered_at?: string
}

export interface EventType {
  /** Name used in filters, such as user.created. */
  name: string
  description: string
}

/** WebhookPolicy is the section "webhooks". */
export interface WebhookPolicy {
  allow_http: boolean
  allowed_networks: string[] | null
}

const items = async <T>(p: Promise<{ items: T[] | null }>) => (await p).items ?? []
export const webhooksQuery = (client: BaseClient) => queryOptions({ queryKey: ['webhooks'], queryFn: ({ signal }) => items<Webhook>(client.request('/webhooks', { signal })) })
export const eventTypesQuery = (client: BaseClient) => queryOptions({ queryKey: ['event-types'], queryFn: ({ signal }) => items<EventType>(client.request('/event-types', { signal })), staleTime: Infinity })
/** deliveriesQuery lists deliveries, newest first, of one webhook or of all. */
export const deliveriesQuery = (client: BaseClient, filters: { webhook_id?: string; status?: string } = {}) =>
  infiniteQueryOptions({
    queryKey: ['webhook-deliveries', filters],
    queryFn: ({ signal, pageParam }) => client.request<CursorPage<Delivery>>('/webhook-deliveries', { signal, query: { ...filters, cursor: pageParam, limit: 25 } }),
    refetchInterval: 15_000,
    ...cursorPaging,
  })

/**
 * matchesPattern matches an event name as the server does (Go's path.Match):
 * `*` is any run of characters, `?` one character, `[…]` a class.
 */
export function matchesPattern(pattern: string, name: string): boolean {
  let re = ''
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern.charAt(i)
    if (c === '*') re += '[^/]*'
    else if (c === '?') re += '[^/]'
    else if (c === '[') {
      const end = pattern.indexOf(']', i + 2)
      if (end < 0) return false // Go: a bad pattern matches nothing.
      re += `[${pattern.slice(i + 1, end)}]`
      i = end
    } else re += c.replace(/[.+^${}()|\\/]/g, '\\$&')
  }
  try {
    return new RegExp(`^${re}$`).test(name)
  } catch {
    return false
  }
}
