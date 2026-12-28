import * as React from 'react'
import { Dialog as D } from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '../core/cn.js'
import { useOverlayEscape } from '../core/overlay-stack.js'
import { usePortalContainer } from '../theme/context.js'
import { Apart } from './incomplete-field.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { Button, IconButton } from './button.js'
import { OverlayContext, useOverlayRoot, useReturnFocus, useTriggerRef, WhileOpen, type OverlayRootProps } from './overlay-root.js'

function DialogRoot({ children, ...props }: OverlayRootProps) {
  const state = useOverlayRoot(props)
  return (
    <OverlayContext.Provider value={state}>
      <D.Root open={state.open} onOpenChange={state.setOpen}>
        {children}
      </D.Root>
    </OverlayContext.Provider>
  )
}

export function DialogTrigger({ ref, ...props }: React.ComponentProps<typeof D.Trigger>) {
  return <D.Trigger {...props} ref={useTriggerRef(ref)} />
}
export const DialogClose = D.Close
export const DialogTitle = D.Title
export const DialogDescription = D.Description

export type DialogPart = 'overlay' | 'root' | 'header' | 'title' | 'description' | 'close' | 'body' | 'footer'

const sizes = { sm: 'md:max-w-(--dialog-width-sm)', md: 'md:max-w-(--dialog-width-md)', lg: 'md:max-w-(--dialog-width-lg)', xl: 'md:max-w-(--dialog-width-xl)' }

export interface DialogContentProps extends Omit<React.ComponentProps<typeof D.Content>, 'title'>, Customizable<DialogPart> {
  title: React.ReactNode
  description?: React.ReactNode
  /** Actions, right-aligned; a full-width stack on phones. */
  footer?: React.ReactNode
  size?: keyof typeof sizes
  /** Hides the visible header and close button; the title is still announced. */
  bare?: boolean
  /** false keeps the dialog open on Escape and on a click outside. */
  dismissible?: boolean
  closeLabel?: string
}

/** The dialog's surface. Every part can be changed through classNames, slots and slotProps. */
export function DialogContent(given: DialogContentProps) {
  const [custom, { title, description, footer, size = 'md', bare, dismissible = true, closeLabel = 'Close', children, onEscapeKeyDown, onInteractOutside, ...rest }] = splitParts(useComponentProps('Dialog', given))
  const part = useParts<DialogPart, object>('Dialog', custom, {}, { size })
  const { open, setOpen } = React.useContext(OverlayContext)
  const container = usePortalContainer()
  useOverlayEscape(open, () => dismissible && setOpen(false))
  const returnFocus = useReturnFocus(rest)
  return (
    <Apart>
      <D.Portal container={container}>
        {part('overlay', D.Overlay, {
          className: 'fixed inset-0 z-50 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in',
          // A click beside a dialog that stays would leave the focus on the page body.
          onMouseDown: dismissible ? undefined : (e: React.MouseEvent) => e.preventDefault(),
        })}
        {part(
          'root',
          D.Content,
          {
            ...(description ? {} : { 'aria-describedby': undefined }),
            ...rest,
            ...returnFocus,
            onEscapeKeyDown: (e: KeyboardEvent) => {
              onEscapeKeyDown?.(e)
              e.preventDefault() // core/overlay-stack closes the topmost overlay
            },
            onInteractOutside: (e: Parameters<NonNullable<typeof onInteractOutside>>[0]) => {
              onInteractOutside?.(e)
              if (!dismissible) e.preventDefault()
            },
            className: cn(
              'fixed z-50 flex flex-col overflow-hidden bg-dialog text-primary shadow-float outline-none',
              // Phones: a sheet from the bottom, above the keyboard. Otherwise a centred card.
              'inset-x-0 bottom-[var(--keyboard-inset,0px)] max-h-[min(92dvh,calc(var(--visual-height,100dvh)-8px))] rounded-t-xl pb-[env(safe-area-inset-bottom)] transition-[bottom] data-[state=closed]:animate-sheet-up-out data-[state=open]:animate-sheet-up-in',
              'md:inset-x-auto md:top-[12vh] md:bottom-auto md:left-1/2 md:max-h-[76vh] md:w-[calc(100vw-2rem)] md:-translate-x-1/2 md:rounded-xl md:pb-0 md:transition-none md:data-[state=closed]:animate-pop-out md:data-[state=open]:animate-pop-in',
              sizes[size],
            ),
          },
          <WhileOpen open={open}>
            {bare ? (
              <D.Title className="sr-only">{title}</D.Title>
            ) : (
              part(
                'header',
                'div',
                { className: 'flex items-start justify-between gap-3 px-5 pt-5 pb-3' },
                <div key="text" className="min-w-0">
                  {part('title', D.Title, { className: 'text-[15px] leading-6 font-semibold tracking-[-0.01em] text-primary' }, title)}
                  {description ? part('description', D.Description, { className: 'mt-1 text-[13px] leading-5 text-muted' }, description) : null}
                </div>,
                dismissible ? <D.Close key="close" asChild>{part('close', IconButton, { label: closeLabel, icon: <X />, size: 'icon-sm', className: '-mt-1 -mr-1.5', tooltip: false })}</D.Close> : null,
              )
            )}
          </WhileOpen>,
          part('body', 'div', { className: cn('min-h-0 flex-1 overflow-y-auto px-5', bare ? 'py-5' : 'pb-5') }, children),
          footer ? part('footer', DialogFooter, { className: 'mt-0 border-t border-subtle px-5 py-3.5' }, footer) : null,
        )}
      </D.Portal>
    </Apart>
  )
}

/** DialogFooter lays out actions: a row on the right, or a stack on phones. Use it inside forms. */
export function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end [&>*]:max-sm:w-full', className)} {...props} />
}

/** Dialog is a modal; on phones it rises from the bottom like a sheet. Controlled or not. */
export const Dialog = Object.assign(DialogRoot, { Trigger: DialogTrigger, Content: DialogContent, Footer: DialogFooter, Close: DialogClose, Title: DialogTitle, Description: DialogDescription })

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: React.ReactNode
  description?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'default' | 'danger'
  /** Text that has to be typed before the action can be confirmed. */
  typeToConfirm?: string
  /** May return a promise: the dialog stays open and busy until it settles, closes on success, and stays for another try on failure. */
  onConfirm: () => unknown | Promise<unknown>
  children?: React.ReactNode
}

/** ConfirmDialog asks before something that cannot be undone. Focus starts on Cancel, so Enter never confirms by accident. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'default', typeToConfirm, onConfirm, children }: ConfirmDialogProps) {
  const [busy, setBusy] = React.useState(false)
  const [typed, setTyped] = React.useState('')
  const id = React.useId()
  const cancel = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    if (open) setTyped('')
  }, [open])
  const run = async () => {
    setBusy(true)
    try {
      await onConfirm()
      onOpenChange(false)
    } catch {
      // The caller reports the error; the dialog stays for another try.
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent
        title={title}
        description={description}
        size="sm"
        role="alertdialog"
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          cancel.current?.focus()
        }}
      >
        {children}
        {typeToConfirm && (
          <label htmlFor={id} className="mt-1 flex flex-col gap-1.5 text-[13px] text-secondary">
            <span>
              Type <span className="font-mono text-primary">{typeToConfirm}</span> to confirm
            </span>
            <input id={id} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="h-(--control-md) rounded-md border border-field-line bg-field px-3 font-mono text-[13px] text-primary focus-visible:border-field-line-focus" />
          </label>
        )}
        <DialogFooter className="mt-4">
          <Button ref={cancel} onClick={() => onOpenChange(false)} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={run} loading={busy} disabled={!!typeToConfirm && typed !== typeToConfirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Dialog: ComponentTheme<DialogContentProps, DialogPart>
  }
}
