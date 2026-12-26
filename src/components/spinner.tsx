import { cn } from '../core/cn.js'

/** Spinner is an indeterminate progress ring; it announces its label to screen readers. */
export function Spinner({ className, size = 16, label = 'Loading' }: { className?: string; size?: number; label?: string }) {
  return (
    <span role="status" className={cn('inline-flex text-muted', className)}>
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className="animate-spin" aria-hidden="true">
        <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.75" />
        <path d="M14.25 8A6.25 6.25 0 0 0 8 1.75" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  )
}
