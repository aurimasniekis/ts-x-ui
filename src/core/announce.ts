import { toast } from 'sonner'

export type Tone = 'info' | 'success' | 'error'

/**
 * announce shows a transient message in the toaster. Sonner renders toasts in
 * an aria-live region, so screen readers hear outcomes without focus moving.
 * Errors stay longer. Returns the toast id so callers can dismiss it.
 */
export function announce(message: string, tone: Tone = 'info', durationMs?: number) {
  const opts = durationMs ? { duration: durationMs } : tone === 'error' ? { duration: 10_000 } : {}
  if (tone === 'success') return toast.success(message, opts)
  if (tone === 'error') return toast.error(message, opts)
  return toast(message, opts)
}

export function dismiss(id?: string | number) {
  toast.dismiss(id)
}

/** Takes every toast away but the one with this ID, which would not come back if it were dismissed and said again at once. */
export function dismissAllBut(id: string) {
  for (const t of toast.getToasts()) if (t.id !== id) toast.dismiss(t.id)
}
