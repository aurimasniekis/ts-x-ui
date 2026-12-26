import { queryOptions } from '@tanstack/react-query'
import type { BaseClient, Versioned } from '../api/client.js'
import type { IconLike } from '../components/feedback.js'

/** CredentialField is one thing a provider needs to know. */
export interface CredentialField {
  name: string
  label: string
  /** `secret` is never shown again; `secret-text` is one of several lines, such as a key. */
  type?: 'text' | 'url' | 'number' | 'switch' | 'select' | 'textarea' | 'secret' | 'secret-text'
  required?: boolean
  hint?: string
  placeholder?: string
  options?: readonly { value: string; label: string }[]
  /** Value of a new credential. */
  initial?: string | number | boolean
  /** Says what is wrong with a value. Not called for empty ones. */
  validate?: (value: string | number | boolean) => string | undefined
}

/** CredentialProvider describes a service somebody can store credentials for. Forms and lists are made from it. */
export interface CredentialProvider {
  id: string
  label: string
  description?: string
  icon?: IconLike
  fields: readonly CredentialField[]
  /** Below the fields, such as where to find the key. */
  help?: React.ReactNode
  /** What can be done (default: everything the source supports). */
  test?: boolean
  rotate?: boolean
}

/**
 * Credential is a stored credential. Values that are not secret are fields of
 * it; of a secret `x` it has only `has_x`.
 */
export interface Credential {
  id: string
  name: string
  provider: string
  disabled?: boolean
  /** ok, error or unknown; other words are shown as they are. */
  status?: string
  /** Why it does not work. */
  error?: string
  /** The end of the secret, to tell credentials apart. */
  hint?: string
  last_used_at?: string | null
  checked_at?: string | null
  expires_at?: string | null
  [field: string]: unknown
}

export interface CredentialTest {
  ok: boolean
  message?: string
}

/** CredentialSource is where credentials are kept. Calls that are left out are not offered. */
export interface CredentialSource {
  /** Query key of the list. */
  key: readonly unknown[]
  list: (signal?: AbortSignal) => Promise<Credential[]>
  get: (id: string) => Promise<Versioned<Credential>>
  create: (body: Record<string, unknown>) => Promise<unknown>
  update: (id: string, body: Record<string, unknown>, etag: string) => Promise<unknown>
  test?: (id: string) => Promise<CredentialTest>
  /** Makes a new secret. When the answer has a `secret`, it is shown once. */
  rotate?: (id: string) => Promise<{ secret?: string } | undefined>
  setDisabled?: (id: string, disabled: boolean) => Promise<unknown>
  remove?: (id: string) => Promise<unknown>
}

/**
 * restCredentials is a source below one path of the API: GET and POST on it,
 * GET, PUT and DELETE on /{id}, POST on /{id}/test, /{id}/rotate, /{id}/enable
 * and /{id}/disable. `only` names the actions the server has.
 */
export function restCredentials(client: BaseClient, path: string, only: readonly ('test' | 'rotate' | 'disable' | 'delete')[] = ['test', 'rotate', 'disable', 'delete']): CredentialSource {
  const one = (id: string, action = '') => `${path}/${encodeURIComponent(id)}${action}`
  const post = <T>(p: string, body?: unknown) => client.request<T>(p, { method: 'POST', body })
  return {
    key: ['credentials', path],
    list: async (signal) => (await client.request<{ items: Credential[] | null }>(path, { signal })).items ?? [],
    get: (id) => client.requestVersioned(one(id)),
    create: (body) => post(path, body),
    update: (id, body, etag) => client.request(one(id), { method: 'PUT', body, ifMatch: etag }),
    ...(only.includes('test') && { test: (id) => post<CredentialTest>(one(id, '/test')) }),
    ...(only.includes('rotate') && { rotate: (id) => post<{ secret?: string } | undefined>(one(id, '/rotate')) }),
    ...(only.includes('disable') && { setDisabled: (id, disabled) => post(one(id, disabled ? '/disable' : '/enable')) }),
    ...(only.includes('delete') && { remove: (id) => client.request(one(id), { method: 'DELETE' }) }),
  }
}

export const credentialsQuery = (source: CredentialSource) => queryOptions({ queryKey: source.key, queryFn: ({ signal }) => source.list(signal) })
