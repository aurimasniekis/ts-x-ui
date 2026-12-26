import { queryOptions, useQuery, type QueryKey, type UseQueryResult } from '@tanstack/react-query'
import type { BaseClient, Versioned } from '../api/client.js'
import { useClient } from '../api/context.js'
import { usePermissions } from '../permissions/index.js'

/** settingsQuery reads a section with the version a change has to name. */
export const settingsQuery = <T>(client: BaseClient, section: string) =>
  queryOptions({
    queryKey: ['settings', section],
    queryFn: ({ signal }) => client.requestVersioned<T>(`/settings/${encodeURIComponent(section)}`, { signal }),
  })

/** SettingsResource is what a SectionForm edits. useSettings makes one; any versioned resource can be another. */
export interface SettingsResource<T> {
  query: Pick<UseQueryResult<Versioned<T>>, 'data' | 'error' | 'isPending' | 'isError' | 'refetch'>
  queryKey: QueryKey
  put: (value: T, etag: string) => Promise<Versioned<T>>
  /** Whether the user may change it. The server decides again. */
  canManage: boolean
}

export interface UseSettingsOptions {
  /** Needed to change the section (default settings:manage). */
  permission?: string
}

/** useSettings is one section of GET/PUT /settings/{section}. */
export function useSettings<T>(section: string, { permission = 'settings:manage' }: UseSettingsOptions = {}): SettingsResource<T> {
  const client = useClient()
  const options = settingsQuery<T>(client, section)
  const query = useQuery(options)
  return {
    query,
    queryKey: options.queryKey,
    put: (value, etag) => client.requestVersioned<T>(`/settings/${encodeURIComponent(section)}`, { method: 'PUT', body: value, ifMatch: etag }),
    canManage: usePermissions().can(permission),
  }
}
