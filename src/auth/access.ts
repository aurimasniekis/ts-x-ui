import { queryOptions, useQuery } from '@tanstack/react-query'
import type { BaseClient } from '../api/client.js'
import { useClient } from '../api/context.js'

/** A role of the server, as GET /access lists them. */
export interface RoleInfo {
  id: string
  label: string
  description: string
  /** object:action; `*` matches anything. */
  permissions: string[] | null
}
export interface PermissionInfo {
  id: string
  label: string
}
/** AccessInfo is every role, weakest first, and every permission. */
export interface AccessInfo {
  roles: RoleInfo[]
  permissions: PermissionInfo[]
}

export const accessQuery = (client: BaseClient) => queryOptions({ queryKey: ['access'], queryFn: ({ signal }) => client.request<AccessInfo>('/access', { signal }), staleTime: Infinity })

/** useRoles knows the server's roles and permissions, and what to call them. */
export function useRoles() {
  const query = useQuery(accessQuery(useClient()))
  const roles = query.data?.roles ?? []
  const permissions = query.data?.permissions ?? []
  const roleLabel = (id: string | undefined) => roles.find((r) => r.id === id)?.label ?? id ?? 'No role'
  return {
    query,
    roles,
    permissions,
    roleLabel,
    permissionLabel: (id: string) => permissions.find((p) => p.id === id)?.label ?? id,
    /** The role that decides what a user may do. */
    strongest: (ids: readonly string[] | null | undefined): string | undefined => roles.findLast((r) => ids?.includes(r.id))?.id ?? ids?.[0],
  }
}
