import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useClient } from '../api/context.js'
import { useAppMutation } from '../api/mutation.js'
import { errorMessage } from '../api/client.js'
import { Button } from '../components/button.js'
import { Dialog, DialogContent, DialogFooter } from '../components/dialog.js'
import { Notice } from '../components/feedback.js'
import { Field } from '../components/field.js'
import { NumberInput } from '../components/input.js'
import { holdIncomplete } from '../core/incomplete.js'
import { formatBytes, formatCount } from '../core/format.js'
import type { StorageCategory } from './queries.js'

export interface CleanupResult {
  count: number
  bytes: number
  dry_run: boolean
}

/** useCleanup counts what a cleanup would remove (`preview`), and removes it (`run`). Both take a number of days. */
export function useCleanup(category: Pick<StorageCategory, 'id' | 'label'>) {
  const client = useClient()
  const queries = useQueryClient()
  const send = (older_than_days: number, dry_run: boolean) => client.request<CleanupResult>(`/storage/${encodeURIComponent(category.id)}/cleanup`, { method: 'POST', body: { older_than_days, dry_run } })
  return {
    preview: useAppMutation({ mutationFn: (days: number) => send(days, true), silentErrors: true }),
    run: useAppMutation({
      mutationFn: (days: number) => send(days, false),
      invalidate: [['storage']],
      // A cleanup that stopped halfway has removed something.
      onError: () => void queries.invalidateQueries({ queryKey: ['storage'] }),
      silentErrors: true,
      success: (r) => `${category.label}: ${formatCount(r.count)} removed, ${formatBytes(r.bytes)} freed.`,
    }),
  }
}

export interface CleanupDialogProps {
  category: StorageCategory
  onClose: () => void
  /** Suggested age in days (default 90). */
  defaultDays?: number
  title?: React.ReactNode
  description?: React.ReactNode
  /** More to say or ask before the removal, once it is known what goes. */
  children?: React.ReactNode | ((preview: CleanupResult) => React.ReactNode)
  /** false keeps the last button disabled, for a confirmation of your own. */
  confirmed?: boolean
  onCleaned?: (result: CleanupResult) => void
}

/** CleanupDialog removes old data of a category. It first counts what would go; only then can it be removed, and changing the age needs a new count. */
export function CleanupDialog(props: CleanupDialogProps) {
  // Another category starts again.
  return <OpenCleanupDialog key={props.category.id} {...props} />
}

function OpenCleanupDialog({ category, onClose, defaultDays = 90, title, description, children, confirmed = true, onCleaned }: CleanupDialogProps) {
  const { preview, run } = useCleanup(category)
  const [days, setDays] = React.useState<number | undefined>(defaultDays)
  const found = preview.isSuccess && preview.variables === days ? preview.data : undefined
  const error = preview.error ?? run.error
  const bad = days === undefined || days < 0
  return (
    <Dialog open onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent title={title ?? `Clean up ${category.label.toLowerCase()}`} description={description ?? category.description} size="sm">
        <form
          noValidate
          className="flex flex-col gap-(--space-form)"
          onSubmit={(e) => {
            e.preventDefault()
            if (holdIncomplete(e.currentTarget)) return
            if (bad || run.isPending || preview.isPending) return
            if (!found) {
              // The error of the removal that failed goes with the new count.
              run.reset()
              return preview.mutate(days)
            }
            if (found.count > 0 && confirmed)
              run.mutate(days, {
                onSuccess: (r) => {
                  onCleaned?.(r)
                  onClose()
                },
                // Some of what was counted may be gone, so the count is wrong now.
                onError: () => preview.reset(),
              })
          }}
        >
          <Field label="Remove what is older than">
            {(p) => (
              <NumberInput
                {...p}
                integer
                unit="days"
                value={days}
                disabled={run.isPending}
                onValueChange={(v) => {
                  setDays(v)
                  run.reset()
                }}
              />
            )}
          </Field>
          {error && <Notice tone="danger">{errorMessage(error)}</Notice>}
          {found && (
            <Notice tone={found.count > 0 ? 'warning' : 'neutral'} role="status">
              {found.count > 0 ? `${formatCount(found.count)} ${found.count === 1 ? 'entry' : 'entries'}, ${formatBytes(found.bytes)}, will be removed. This cannot be undone.` : 'Nothing is that old.'}
            </Notice>
          )}
          {found && found.count > 0 && (typeof children === 'function' ? children(found) : children)}
          <DialogFooter className="mt-2">
            <Button onClick={onClose} disabled={run.isPending}>
              Cancel
            </Button>
            {found ? (
              <Button key="remove" type="submit" variant="danger" loading={run.isPending} disabled={found.count === 0 || !confirmed}>
                Remove {formatCount(found.count)}
              </Button>
            ) : (
              <Button key="check" type="submit" variant="primary" loading={preview.isPending} disabled={bad}>
                Check what would go
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
