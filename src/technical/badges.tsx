import * as React from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { cn } from '../core/cn.js'
import { relativeTime } from '../core/format.js'
import { Badge, type BadgeProps, type Tone } from '../components/badge.js'
import { CopyButton } from '../components/code-block.js'
import { Tooltip } from '../components/tooltip.js'
import { NavLink } from '../navigation/adapter.js'
import { useComponentProps, useThemeClasses } from '../theme/parts.js'
import { useTimeFormat } from '../components/time-zone.js'

const REASONS: Record<number, string> = {
  101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content',
  301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable', 408: 'Request Timeout', 409: 'Conflict', 410: 'Gone', 412: 'Precondition Failed', 413: 'Content Too Large', 415: 'Unsupported Media Type', 422: 'Unprocessable Content', 425: 'Too Early', 428: 'Precondition Required', 429: 'Too Many Requests', 499: 'Client Closed Request',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
}
export const httpReason = (code: number): string | undefined => REASONS[code]
export const httpTone = (code: number): Tone => (code >= 500 ? 'danger' : code >= 400 ? 'warning' : code >= 300 ? 'info' : code >= 200 ? 'success' : 'neutral')

/** HTTPStatus is the code of an answer. Without a code there was none: "No response". */
export function HTTPStatus({ code, reason, ...props }: { code: number | null | undefined; /** Writes the reason too: "404 Not Found". */ reason?: boolean } & Omit<BadgeProps, 'children'>) {
  if (!code) return <Badge tone="danger" {...props}>No response</Badge>
  const words = httpReason(code)
  return (
    <Badge tone={httpTone(code)} title={reason ? undefined : words} {...props}>
      <span className="tabular">{code}</span>
      {reason ? words : words && <span className="sr-only">{words}</span>}
    </Badge>
  )
}

const METHODS: Record<string, Tone> = { GET: 'info', HEAD: 'neutral', OPTIONS: 'neutral', POST: 'success', PUT: 'warning', PATCH: 'warning', DELETE: 'danger' }
export function HTTPMethod({ method, className, ...props }: { method: string } & Omit<BadgeProps, 'children'>) {
  const m = method.toUpperCase()
  return (
    <Badge tone={METHODS[m] ?? 'neutral'} className={cn('font-mono', className)} {...props}>
      {m}
    </Badge>
  )
}

export interface IdentifierDisplayProps extends Omit<React.ComponentProps<'span'>, 'children'> {
  value: string
  /** Characters shown of a long one; `end` shows its last ones, which differ in ids that start with a time. Default: all. */
  length?: number
  keep?: 'start' | 'end'
  /** Makes it a link. */
  to?: string
  copyable?: boolean
  /** What the button copies, for its name (default "ID"). */
  name?: string
}

/** IdentifierDisplay is an id: whole in the tooltip and for screen readers, however short it is drawn. */
export function IdentifierDisplay(given: IdentifierDisplayProps) {
  const { value, length, keep = 'end', to, copyable = true, name = 'ID', className, ...rest } = useComponentProps('IdentifierDisplay', given)
  const themed = useThemeClasses('IdentifierDisplay')
  const cut = length !== undefined && value.length > length + 1
  return <Short {...rest} className={cn(themed, className)} full={value} short={cut ? (keep === 'end' ? `…${value.slice(-length)}` : `${value.slice(0, length)}…`) : value} to={to} copy={copyable ? `Copy ${name}` : undefined} />
}

function Short({ full, short, to, copy, className, ...rest }: { full: string; short: string; to?: string; copy?: string } & Omit<React.ComponentProps<'span'>, 'children'>) {
  const cut = short !== full
  const text = cut ? (
    <>
      <span aria-hidden="true">{short}</span>
      <span className="sr-only">{full}</span>
    </>
  ) : (
    full
  )
  const mono = 'min-w-0 truncate font-mono text-[12.5px]'
  const body = to ? (
    <NavLink to={to} className={cn(mono, 'rounded-xs text-primary hover:underline')}>
      {text}
    </NavLink>
  ) : (
    <span className={mono}>{text}</span>
  )
  return (
    <span className={cn('inline-flex max-w-full min-w-0 items-center gap-1 align-middle', className)} {...rest}>
      {cut ? <Tooltip content={<span className="font-mono break-all">{full}</span>}>{body}</Tooltip> : body}
      {copy && <CopyButton iconOnly text={full} label={copy} />}
    </span>
  )
}

export interface HashDisplayProps extends Omit<React.ComponentProps<'span'>, 'children'> {
  /** With or without its algorithm, such as "sha256:9f86…". */
  value: string
  /** Characters shown (default 12). */
  length?: number
  to?: string
  copyable?: boolean
}

/** HashDisplay is a digest or a commit: its first characters, after the algorithm. */
export function HashDisplay(given: HashDisplayProps) {
  const { value, length = 12, to, copyable = true, className, ...rest } = useComponentProps('HashDisplay', given)
  const themed = useThemeClasses('HashDisplay')
  const colon = value.indexOf(':')
  const digest = value.slice(colon + 1)
  const short = digest.length > length + 1 ? `${value.slice(0, colon + 1)}${digest.slice(0, length)}…` : value
  return <Short {...rest} className={cn(themed, className)} full={value} short={short} to={to} copy={copyable ? 'Copy hash' : undefined} />
}

/** EnvironmentBadge names where the application runs. Production stands out, as mistakes cost the most there. */
export function EnvironmentBadge({ environment, tones, ...props }: { environment: string; /** For names of your own. */ tones?: Record<string, BadgeProps['tone']> } & Omit<BadgeProps, 'children'>) {
  const e = environment.toLowerCase()
  const tone = tones?.[environment] ?? (/^prod/.test(e) ? 'danger' : /^(stag|preprod|uat|pre-?prod)/.test(e) ? 'warning' : /^(dev|local)/.test(e) ? 'info' : 'neutral')
  return (
    <Badge tone={tone} {...props}>
      {environment}
    </Badge>
  )
}

export type Health = 'healthy' | 'degraded' | 'unhealthy' | 'unknown'
const HEALTH: Record<Health, { label: string; dot: string }> = {
  healthy: { label: 'Healthy', dot: 'bg-success' },
  degraded: { label: 'Degraded', dot: 'bg-warning' },
  unhealthy: { label: 'Unhealthy', dot: 'bg-danger' },
  unknown: { label: 'Unknown', dot: 'border-2 border-muted bg-transparent' },
}
/** healthOf reads the words that health checks answer with. */
export function healthOf(v: string | boolean | null | undefined): Health {
  if (typeof v === 'boolean') return v ? 'healthy' : 'unhealthy'
  const s = v?.toLowerCase() ?? ''
  if (/^(ok|up|healthy|pass|passing|ready|online|connected)$/.test(s)) return 'healthy'
  if (/^(degraded|warn|warning|partial|slow)$/.test(s)) return 'degraded'
  return /^(down|fail|failing|failed|unhealthy|error|critical|offline|disconnected)$/.test(s) ? 'unhealthy' : 'unknown'
}

export interface HealthIndicatorProps extends Omit<React.ComponentProps<'span'>, 'children'> {
  /** A state, or what a health check said ("ok", "down", true). */
  status: string | boolean | null | undefined
  /** Instead of the state's word. */
  label?: string
  /** Why, in a tooltip. */
  detail?: React.ReactNode
  checkedAt?: string
  /** Only the dot; the word stays for screen readers. */
  compact?: boolean
}

export function HealthIndicator(given: HealthIndicatorProps) {
  const { status, label, detail, checkedAt, compact, className, ...rest } = useComponentProps('HealthIndicator', given)
  const themed = useThemeClasses('HealthIndicator')
  const h = HEALTH[healthOf(status)]
  const body = (
    <span className={cn('inline-flex items-center gap-2 text-[13px] text-secondary', themed, className)} {...rest}>
      <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', h.dot)} />
      <span className={compact ? 'sr-only' : undefined}>{label ?? h.label}</span>
    </span>
  )
  if (!detail && !checkedAt) return body
  return (
    <Tooltip content={<span>{detail}{detail && checkedAt && ' · '}{checkedAt && `checked ${relativeTime(checkedAt)}`}</span>}>{body}</Tooltip>
  )
}

export interface VersionBadgeProps extends Omit<BadgeProps, 'children'> {
  version: string | undefined
  commit?: string
  builtAt?: string
  /** A newer version, when there is one. */
  latest?: string
}

/** VersionBadge is the version, with the build in its tooltip, and a sign when a newer one exists. */
export function VersionBadge({ version, commit, builtAt, latest, ...props }: VersionBadgeProps) {
  const { formatExact } = useTimeFormat()
  const write = (v: string) => (/^\d/.test(v) ? `v${v}` : v)
  const same = (v: string) => v.replace(/^v/, '')
  const newer = latest && version && same(latest) !== same(version) ? write(latest) : undefined
  const detail = [newer && `${newer} is available`, commit && `commit ${commit.slice(0, 12)}`, builtAt && `built ${formatExact(builtAt)}`].filter(Boolean).join(' · ')
  return (
    <Tooltip content={detail}>
      <Badge tone={newer ? 'accent' : 'neutral'} {...props}>
        <span className="font-mono">{version ? write(version) : 'dev'}</span>
        {newer && <ArrowUpCircle aria-hidden="true" />}
        {newer && <span className="sr-only">, {newer} is available</span>}
      </Badge>
    </Tooltip>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    IdentifierDisplay: ComponentTheme<IdentifierDisplayProps, 'root'>
    HashDisplay: ComponentTheme<HashDisplayProps, 'root'>
    HealthIndicator: ComponentTheme<HealthIndicatorProps, 'root'>
  }
}
