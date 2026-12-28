import * as React from 'react'
import { RefreshCw } from 'lucide-react'
import { cn } from '../core/cn.js'
import { Button, type ButtonProps } from './button.js'
import { Spinner } from './spinner.js'

/**
 * The retry of a failed load. When `onRetry` returns a promise, it says that it
 * runs and, if the error is still there afterwards, that it failed again. It is
 * `aria-disabled` and not `disabled` meanwhile, so it keeps the focus.
 * Not part of the package's API.
 */
export function RetryButton({ onRetry, label, ...props }: Omit<ButtonProps, 'onClick' | 'children'> & { onRetry: () => unknown; label: React.ReactNode }) {
  const [state, setState] = React.useState<'idle' | 'running' | 'failed'>('idle')
  const running = React.useRef(false)
  const shown = React.useRef(false)
  React.useEffect(() => {
    shown.current = true
    return () => void (shown.current = false)
  }, [])
  const press = () => {
    if (running.current) return
    const answer = onRetry()
    if (typeof (answer as PromiseLike<unknown> | undefined)?.then !== 'function') return
    running.current = true
    setState('running')
    // A query answers a failed refetch with isError instead of rejecting.
    const done = (failed: boolean) =>
      // Later, so that a load that worked has taken the error, and this button, away.
      setTimeout(() => {
        running.current = false
        if (shown.current) setState(failed ? 'failed' : 'idle')
      })
    void (answer as PromiseLike<{ isError?: boolean } | undefined>).then(
      (result) => done(result?.isError !== false),
      () => done(true),
    )
  }
  const busy = state === 'running'
  return (
    // Under the button: beside it, it would squeeze a notice on a phone.
    <div className="flex flex-col items-center">
      <Button {...props} aria-disabled={busy || undefined} onClick={press}>
        {busy ? (
          <span aria-hidden="true" className="inline-flex">
            <Spinner className="text-current" size={14} label="" />
          </span>
        ) : (
          <RefreshCw aria-hidden="true" />
        )}{' '}
        {busy ? 'Trying again' : label}
      </Button>
      <span role="status" className={cn(state === 'failed' ? 'mt-1 text-meta' : 'sr-only')}>
        {busy ? 'Trying again' : state === 'failed' ? 'It failed again.' : ''}
      </span>
    </div>
  )
}
