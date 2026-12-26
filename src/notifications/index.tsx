import * as React from 'react'
import { ConfirmDialog, type ConfirmDialogProps } from '../components/dialog.js'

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
const Context = React.createContext<Confirm | undefined>(undefined)

/** ConfirmProvider holds the dialog of useConfirm. createApplication includes it. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<{ options: ConfirmOptions; open: boolean }>()
  const answer = React.useRef<((ok: boolean) => void) | undefined>(undefined)
  const settle = (ok: boolean) => {
    answer.current?.(ok)
    answer.current = undefined
  }
  const confirm = React.useCallback<Confirm>(
    (options) =>
      new Promise((resolve) => {
        settle(false) // a question that was still open is answered with no
        answer.current = resolve
        setState({ options, open: true })
      }),
    [],
  )
  return (
    <Context.Provider value={confirm}>
      {children}
      {state && (
        <ConfirmDialog
          {...state.options}
          open={state.open}
          onOpenChange={(open) => {
            if (open) return
            settle(false)
            setState((s) => s && { ...s, open: false })
          }}
          onConfirm={async () => {
            await state.options.action?.()
            settle(true)
          }}
        />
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
  return c
}
