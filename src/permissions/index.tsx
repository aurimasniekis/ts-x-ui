import * as React from 'react'

/** A grant as go-x rbac writes it; `*` matches anything. */
export interface Grant {
  object: string
  action: string
}

export interface Access {
  grants: readonly Grant[]
  /** Features of the server that are on: modules, and facts about how it behaves, such as keeps_api_tokens. A name that is missing counts as on, except for stops_webhooks. */
  features?: Record<string, boolean>
}

const Context = React.createContext<Access | undefined>(undefined)

/** AccessProvider tells the components what the signed-in user may do. AuthProvider includes one. */
export const AccessProvider = ({ value, children }: { value: Access | undefined; children: React.ReactNode }) => <Context.Provider value={value}>{children}</Context.Provider>

/** allows checks one permission, written object:action. Without grants nothing is allowed. */
export function allows(access: Access | undefined, permission: string): boolean {
  const i = permission.lastIndexOf(':')
  const [object, action] = [permission.slice(0, i), permission.slice(i + 1)]
  return (access?.grants ?? []).some((g) => (g.object === '*' || g.object === object) && (g.action === '*' || g.action === action))
}

export const hasFeature = (access: Access | undefined, name: string): boolean => access?.features?.[name] !== false

export interface Requirement {
  /** Every one of these is needed. */
  permission?: string | readonly string[]
  /** One of these is enough. */
  anyPermission?: readonly string[]
  feature?: string | readonly string[]
}

/** meets reports whether a page, link or action with this requirement is available. The server decides again. */
export function meets(access: Access | undefined, r: Requirement): boolean {
  const list = (v: string | readonly string[] | undefined) => (v === undefined ? [] : typeof v === 'string' ? [v] : v)
  return list(r.permission).every((p) => allows(access, p)) && (!r.anyPermission || r.anyPermission.some((p) => allows(access, p))) && list(r.feature).every((f) => hasFeature(access, f))
}

export function usePermissions() {
  const access = React.useContext(Context)
  return React.useMemo(() => ({ access, can: (p: string) => allows(access, p), meets: (r: Requirement) => meets(access, r), feature: (f: string) => hasFeature(access, f) }), [access])
}
/** useCan is one permission of the signed-in user. */
export const useCan = (permission: string): boolean => usePermissions().can(permission)
export const useFeature = (name: string): boolean => usePermissions().feature(name)

/** PermissionGate shows its children to who may use them. It hides, it does not protect: the server checks. */
export function PermissionGate({ children, fallback = null, ...r }: Requirement & { children: React.ReactNode; fallback?: React.ReactNode }) {
  return <>{usePermissions().meets(r) ? children : fallback}</>
}
/** FeatureGate shows its children when a module of the server is on. */
export const FeatureGate = ({ name, children, fallback = null }: { name: string; children: React.ReactNode; fallback?: React.ReactNode }) => <>{useFeature(name) ? children : fallback}</>
