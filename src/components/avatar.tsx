import { Avatar as A } from 'radix-ui'
import { cn } from '../core/cn.js'

const tones = ['bg-accent-soft text-accent-fg', 'bg-warning-soft text-warning-fg', 'bg-success-soft text-success-fg', 'bg-danger-soft text-danger-fg', 'bg-mcp-soft text-mcp-fg']
const sizes = { sm: 'size-5 text-[9px]', md: 'size-7 text-[11px]', lg: 'size-9 text-[13px]', xl: 'size-12 text-base' }

export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

/** toneFor picks a stable accent for a name so the same person keeps the same colour. */
function toneFor(name: string) {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return tones[h % tones.length]!
}

/** Avatar shows a picture when given, otherwise initials on a stable accent wash. Decorative: pair it with a visible name. */
export function Avatar({ name, src, size = 'md', className }: { name: string; src?: string; size?: keyof typeof sizes; className?: string }) {
  return (
    <A.Root className={cn('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold select-none', sizes[size], toneFor(name), className)} aria-hidden="true">
      {src && <A.Image src={src} alt="" className="size-full object-cover" />}
      <A.Fallback delayMs={src ? 300 : 0}>{initials(name)}</A.Fallback>
    </A.Root>
  )
}

/** AvatarGroup overlaps avatars; `max` folds the rest into a count. */
export function AvatarGroup({ people, max = 4, size = 'md', className }: { people: { name: string; src?: string }[]; max?: number; size?: keyof typeof sizes; className?: string }) {
  const shown = people.slice(0, max)
  const more = people.length - shown.length
  return (
    <span role="img" aria-label={people.map((p) => p.name).join(', ')} className={cn('inline-flex -space-x-1.5 [&>*]:ring-2 [&>*]:ring-canvas', className)}>
      {shown.map((p) => (
        <Avatar key={p.name} {...p} size={size} />
      ))}
      {more > 0 && <span className={cn('inline-flex items-center justify-center rounded-full bg-elevated font-semibold text-secondary', sizes[size])}>+{more}</span>}
    </span>
  )
}
