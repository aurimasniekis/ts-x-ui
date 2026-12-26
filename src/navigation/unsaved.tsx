import { ConfirmDialog } from '../components/dialog.js'
import { useNavigation } from './adapter.js'

/** UnsavedChangesGuard asks before a page with unsaved changes is left. Put it anywhere inside the page. */
export function UnsavedChangesGuard({ when, title = 'Leave without saving?', description = 'Your changes will be lost.', confirmLabel = 'Leave', cancelLabel = 'Stay' }: { when: boolean; title?: string; description?: string; confirmLabel?: string; cancelLabel?: string }) {
  const { useBlocker = useNothing } = useNavigation()
  const blocker = useBlocker(when)
  return <ConfirmDialog open={!!blocker?.blocked} onOpenChange={(open) => !open && blocker?.reset()} tone="danger" title={title} description={description} confirmLabel={confirmLabel} cancelLabel={cancelLabel} onConfirm={() => blocker?.proceed()} />
}
const useNothing = (_: boolean) => undefined
