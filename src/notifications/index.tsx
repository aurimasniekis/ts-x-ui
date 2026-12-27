import * as React from 'react'
import { ConfirmDialog, type ConfirmDialogProps } from '../components/dialog.js'
import { KeepTimeZone, useZoneAround } from '../components/time-zone.js'
import { onWithdraw } from '../core/withdraw.js'

export { announce, dismiss } from '../core/announce.js'
export { Toaster } from './toaster.js'
import { toast } from 'sonner'
/** Sonner's own toast, for what announce does not cover, such as a toast with an action or for a promise. */
export { toast }

export type ConfirmOptions = Pick<ConfirmDialogProps, 'title' | 'description' | 'confirmLabel' | 'cancelLabel' | 'tone' | 'typeToConfirm'> & {
  /** Runs while the dialog stays open and busy; confirm() then answers after it succeeded. */
  action?: () => unknown | Promise<unknown>
}

type Confirm = (o: ConfirmOptions) => Promise<boolean>
type Around = ReturnType<typeof useZoneAround>
const Context = React.createContext<((o: ConfirmOptions, around: Around) => Promise<boolean>) | undefined>(undefined)

/** ConfirmProvider holds the dialog of useConfirm. createApplication includes it. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{ options: ConfirmOptions; around: Around; open: boolean; resolve: (ok: boolean) => void }>()
  const answer = React.useRef<((ok: boolean) => void) | undefined>(undefined)
  const settle = React.useCallback((ok: boolean) => {
    answer.current?.(ok)
    answer.current = undefined
  }, [])
  // Another user is here: the question is not theirs, and leaves the screen at once.
  React.useEffect(
    () =>
      onWithdraw(() => {
        settle(false)
        setState(undefined)
      }),
    [settle],
  )
  const confirm = React.useCallback(
    (options: ConfirmOptions, around: Around): Promise<boolean> =>
      new Promise((resolve) => {
        settle(false) // a question that was still open is answered with no
        answer.current = resolve
        setState({ options, around, open: true, resolve })
      }),
    [settle],
  )
  return (
    <Context.Provider value={confirm}>
      {children}
      {state && (
        /* The dialog is up here, the question was asked further in: show its zone. */
        <KeepTimeZone around={state.around}>
          <ConfirmDialog
            {...state.options}
            open={state.open}
            onOpenChange={(open) => {
              // An action that ends late does not answer the next question.
              if (open || (answer.current && answer.current !== state.resolve)) return
              settle(false)
              setState((s) => s && { ...s, open: false })
            }}
            onConfirm={async () => {
              await state.options.action?.()
              if (answer.current === state.resolve) settle(true)
            }}
          />
        </KeepTimeZone>
      )}
    </Context.Provider>
  )
}

/**
 * useConfirm asks a question in a dialog:
 *
 *   const confirm = useConfirm()
 *   if (await confirm({ title: 'Delete it?', tone: 'danger', confirmLabel: 'Delete' })) remove.mutate(id)
 */
export function useConfirm(): Confirm {
  const c = React.useContext(Context)
  if (!c) throw new Error('ts-x-ui: useConfirm needs a <ConfirmProvider> around the application')
  const around = useZoneAround()
  // The function stays the same when the zone changes, so an effect that asks does not run again.
  const latest = React.useRef(around)
  React.useLayoutEffect(() => {
    latest.current = around
  })
  return React.useCallback((o) => c(o, latest.current), [c])
}
