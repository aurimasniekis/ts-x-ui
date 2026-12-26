import * as React from 'react'
import type { IconLike } from '../components/feedback.js'

/** AuditEvent is an entry of the audit log. */
export interface AuditEvent {
  seq: number
  id?: string
  time: string
  /** What happened, such as user.update. */
  action: string
  outcome?: string
  reason?: string
  actor?: { kind?: string; id?: string; name?: string; via?: string; run?: string; channel?: string }
  target?: { kind?: string; id?: string; name?: string }
  meta?: { request_id?: string; correlation_id?: string; ip?: string; user_agent?: string; via?: string }
  details?: Record<string, unknown>
}

/** AuditRenderer draws one kind of event. What it leaves out is drawn as usual. */
export interface AuditRenderer {
  icon?: IconLike
  /** The action in words. */
  label?: string | ((event: AuditEvent) => React.ReactNode)
  /** The target in the table and the drawer, such as a link. */
  target?: (event: AuditEvent) => React.ReactNode
  /** Replaces the details in the drawer. */
  details?: (event: AuditEvent) => React.ReactNode
  /** Buttons in the drawer. */
  actions?: (event: AuditEvent) => React.ReactNode
}

/**
 * Renderers by key: an action (`user.update`), all actions below a prefix
 * (`user.*`), a kind of target (`target:user`), or `*` for the rest.
 */
export type AuditRendererMap = Record<string, AuditRenderer>

/** AuditRendererRegistry finds the renderer of an event. Every method returns a new registry. */
export interface AuditRendererRegistry {
  readonly renderers: AuditRendererMap
  add: (renderers: AuditRendererMap) => AuditRendererRegistry
  remove: (...keys: string[]) => AuditRendererRegistry
  /** Everything known about an event, the most exact key first. */
  find: (event: Pick<AuditEvent, 'action' | 'target'>) => AuditRenderer
}

/** createAuditRenderers makes a registry. */
export function createAuditRenderers(renderers: AuditRendererMap = {}): AuditRendererRegistry {
  return {
    renderers,
    add: (more) => createAuditRenderers({ ...renderers, ...Object.fromEntries(Object.entries(more).map(([k, r]) => [k, { ...renderers[k], ...r }])) }),
    remove: (...keys) => createAuditRenderers(Object.fromEntries(Object.entries(renderers).filter(([k]) => !keys.includes(k)))),
    find: ({ action, target }) => {
      const parts = action.split('.')
      const keys = [action, ...parts.slice(1).map((_, i) => `${parts.slice(0, parts.length - 1 - i).join('.')}.*`), ...(target?.kind ? [`target:${target.kind}`] : []), '*']
      const out: AuditRenderer = {}
      for (const k of keys) for (const [name, v] of Object.entries(renderers[k] ?? {})) if (v !== undefined) (out as Record<string, unknown>)[name] ??= v
      return out
    },
  }
}

const Context = React.createContext<AuditRendererRegistry>(createAuditRenderers())

/**
 * AuditRenderersProvider changes how events look below it. Its renderers come
 * on top of those of the providers around it; `replace` starts afresh.
 */
export function AuditRenderersProvider({ renderers, replace, children }: { renderers: AuditRendererMap | AuditRendererRegistry; replace?: boolean; children: React.ReactNode }) {
  const outer = React.useContext(Context)
  const map = (typeof renderers.find === 'function' ? (renderers as AuditRendererRegistry).renderers : renderers) as AuditRendererMap
  const value = React.useMemo(() => (replace ? createAuditRenderers(map) : outer.add(map)), [outer, map, replace])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

/** useAuditRenderers is the registry of the providers around a component. */
export const useAuditRenderers = (): AuditRendererRegistry => React.useContext(Context)

/** The action of an event in words. */
export function AuditAction({ event }: { event: AuditEvent }) {
  const { label } = useAuditRenderers().find(event)
  return <>{(typeof label === 'function' ? label(event) : label) ?? <span className="font-mono text-[12.5px]">{event.action}</span>}</>
}

/** The target of an event. */
export function AuditTarget({ event }: { event: AuditEvent }) {
  const { target } = useAuditRenderers().find(event)
  const t = event.target
  return <>{target?.(event) ?? ([t?.kind, t?.name || t?.id].filter(Boolean).join(' ') || <span className="text-faint">–</span>)}</>
}
