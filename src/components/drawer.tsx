import * as React from 'react'
import { Dialog as D } from 'radix-ui'
import { X } from 'lucide-react'
import { useOverlayEscape } from '../core/overlay-stack.js'
import { useIsMobile } from '../core/platform.js'
import { cn } from '../core/cn.js'
import { usePortalContainer } from '../theme/context.js'
import { Apart } from './incomplete-field.js'
import { splitParts, useComponentProps, useParts, type Customizable } from '../theme/parts.js'
import { IconButton } from './button.js'
import { OverlayContext, useOverlayRoot, useReturnFocus, useTriggerRef, WhileOpen, type OverlayRootProps } from './overlay-root.js'

/**
 * Drawer (also exported as Sheet) is one responsive drawer: a 400 px panel from the right on desktop,
 * a bottom sheet with a grab handle on phones that can be dragged down to
 * dismiss and rides above the on-screen keyboard. Escape closes only the
 * topmost overlay.
 */
function DrawerRoot({ children, ...props }: OverlayRootProps) {
  const state = useOverlayRoot(props)
  return (
    <OverlayContext.Provider value={state}>
      <D.Root open={state.open} onOpenChange={state.setOpen}>
        {children}
      </D.Root>
    </OverlayContext.Provider>
  )
}

export function DrawerTrigger({ ref, ...props }: React.ComponentProps<typeof D.Trigger>) {
  return <D.Trigger {...props} ref={useTriggerRef(ref)} />
}
export const DrawerClose = D.Close

export type DrawerPart = 'overlay' | 'root' | 'handle' | 'header' | 'title' | 'description' | 'body' | 'footer'

export interface DrawerContentProps extends Omit<React.ComponentProps<typeof D.Content>, 'title'>, Customizable<DrawerPart, { mobile: boolean }> {
  title: React.ReactNode
  description?: React.ReactNode
  /** An icon or element before the title. */
  leading?: React.ReactNode
  /** Actions next to the close button. */
  actions?: React.ReactNode
  footer?: React.ReactNode
  /** Desktop width, in px or any CSS length (default: the theme's drawerWidth). */
  width?: number | string
  side?: 'right' | 'left'
  /** Hides the visible header; the title is still announced. */
  bare?: boolean
}

const DISMISS_DISTANCE = 120
const DISMISS_VELOCITY = 0.6 // px per ms

export function DrawerContent(given: DrawerContentProps) {
  const [custom, { title, description, leading, actions, footer, width = 'var(--drawer-width)', side = 'right', bare, children, ...props }] = splitParts(useComponentProps('Drawer', given))
  const container = usePortalContainer()
  const { open, setOpen } = React.useContext(OverlayContext)
  const mobile = useIsMobile()
  const part = useParts<DrawerPart, { mobile: boolean }>('Drawer', custom, { mobile }, { side })
  const contentRef = React.useRef<HTMLDivElement>(null)
  const drag = React.useRef<{ y0: number; y: number; t: number; v: number } | null>(null)
  useOverlayEscape(open, () => setOpen(false))
  const returnFocus = useReturnFocus(props)

  const onPointerDown = (e: React.PointerEvent) => {
    if (!mobile || e.button !== 0) return
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [role="button"]')) return
    drag.current = { y0: e.clientY, y: e.clientY, t: e.timeStamp, v: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (contentRef.current) contentRef.current.style.transition = 'none'
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    const el = contentRef.current
    if (!d || !el) return
    const dt = Math.max(1, e.timeStamp - d.t)
    d.v = (e.clientY - d.y) / dt
    d.y = e.clientY
    d.t = e.timeStamp
    const dy = e.clientY - d.y0
    // Resist upward drags; follow the finger downwards.
    el.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    const el = contentRef.current
    drag.current = null
    if (!d || !el) return
    e.currentTarget.releasePointerCapture(e.pointerId)
    const dy = e.clientY - d.y0
    if (dy > Math.min(DISMISS_DISTANCE, el.offsetHeight * 0.3) || d.v > DISMISS_VELOCITY) {
      // The exit animation starts from the current inline transform.
      setOpen(false)
      return
    }
    el.style.transition = 'transform var(--motion-sheet) var(--motion-ease)'
    el.style.transform = ''
  }

  const slide = side === 'left' ? 'left-0 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in' : 'right-0 data-[state=closed]:animate-sheet-right-out data-[state=open]:animate-sheet-right-in'
  return (
    <Apart>
      <D.Portal container={container}>
        {part('overlay', D.Overlay, { className: 'fixed inset-0 z-50 bg-scrim data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in' })}
        {part(
          'root',
          D.Content,
          {
            ...(description ? {} : { 'aria-describedby': undefined }),
            ...props,
            ...returnFocus,
            ref: contentRef,
            onEscapeKeyDown: (e: KeyboardEvent) => e.preventDefault(),
            style: mobile ? undefined : { width: `min(${typeof width === 'number' ? `${width}px` : width}, 100vw)` },
            className: cn(
              'fixed z-50 flex flex-col bg-dialog text-primary shadow-float outline-none',
              mobile
                ? 'inset-x-0 bottom-[var(--keyboard-inset,0px)] max-h-[min(92dvh,calc(var(--visual-height,100dvh)-8px))] rounded-t-xl transition-[bottom] data-[state=closed]:animate-sheet-up-out data-[state=open]:animate-sheet-up-in'
                : cn('inset-y-0', slide),
            ),
          },
          <div key="top" className={cn('shrink-0', mobile && 'touch-none select-none')} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
            {mobile && part('handle', 'div', { className: 'flex justify-center pt-2 pb-1', 'aria-hidden': true }, <span className="h-1 w-9 rounded-full bg-strong" />)}
            <WhileOpen open={open}>
              {bare ? (
                <D.Title className="sr-only">{title}</D.Title>
              ) : (
                part(
                  'header',
                  'div',
                  { className: cn('flex items-start gap-3 px-5 pb-3', mobile ? 'pt-2' : 'pt-5') },
                  leading ? <div className="mt-0.5 shrink-0">{leading}</div> : null,
                  <div className="min-w-0 flex-1">
                    {part('title', D.Title, { className: 'text-[15px] leading-6 font-semibold tracking-[-0.01em] text-primary' }, title)}
                    {description ? part('description', D.Description, { className: 'mt-0.5 text-[13px] leading-5 text-muted' }, description) : null}
                  </div>,
                  <div className="-mt-1 -mr-1.5 flex shrink-0 items-center gap-1">
                    {actions}
                    <D.Close asChild>
                      <IconButton label="Close" icon={<X />} size="icon-sm" tooltip={false} />
                    </D.Close>
                  </div>,
                )
              )}
            </WhileOpen>
          </div>,
          part('body', 'div', { className: 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5' }, children),
          footer
            ? part('footer', 'div', { className: 'flex shrink-0 flex-col-reverse gap-2 border-t border-subtle px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-end' }, footer)
            : null,
          !footer && mobile ? <div className="h-[env(safe-area-inset-bottom)] shrink-0" aria-hidden="true" /> : null,
        )}
      </D.Portal>
    </Apart>
  )
}

export const Drawer = Object.assign(DrawerRoot, { Trigger: DrawerTrigger, Content: DrawerContent, Close: DrawerClose })
/** The name the applications use for Drawer. */
export const Sheet = Drawer
export { DrawerContent as SheetContent, DrawerTrigger as SheetTrigger, DrawerClose as SheetClose }
export type { DrawerContentProps as SheetContentProps }

declare module '../theme/registry.js' {
  interface ComponentThemes {
    Drawer: ComponentTheme<DrawerContentProps, DrawerPart>
  }
}
