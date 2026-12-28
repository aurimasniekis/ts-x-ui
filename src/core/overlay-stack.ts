import { useEffect, useRef } from 'react'
import { placeBeforeToast } from './return-focus.js'

/**
 * One Escape handler for every open overlay (dialog, sheet, palette).
 *
 * Overlays register while open; Escape closes only the most recently opened
 * one. Dialog and Sheet turn off Radix's own Escape handling and register
 * here instead, so a confirm opened from a sheet closes alone. Menus,
 * selects and popovers inside an overlay keep handling their own Escape.
 *
 * The shortcut registry reads overlayDepth() to keep page shortcuts quiet
 * while something modal is open.
 */

type Entry = { id: number; onEscape: () => void; toastsAtTop: boolean }

const stack: Entry[] = []
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())
let nextId = 1
let listening = false

/** True when the Escape belongs to a nested popup (menu, listbox, popover) rather than the overlay. */
function ownedByPopup(target: HTMLElement | null): boolean {
  if (!target?.closest) return false
  if (target.closest('[data-radix-popper-content-wrapper], [role="menu"], [role="listbox"]')) return true
  return target.getAttribute('aria-expanded') === 'true' && target.hasAttribute('aria-haspopup')
}

export function handleEscape(e: KeyboardEvent): boolean {
  if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return false
  const target = e.target as HTMLElement | null
  // On a toast, Escape goes where it went before the focus came there.
  const before = target instanceof Element ? placeBeforeToast(target)?.element : undefined
  if (ownedByPopup(before?.isConnected ? before : target)) return false
  const top = stack[stack.length - 1]
  if (!top) return false
  e.preventDefault()
  e.stopPropagation()
  top.onEscape()
  return true
}

function ensureListener(): void {
  if (listening || typeof window === 'undefined') return
  window.addEventListener('keydown', handleEscape, { capture: true })
  listening = true
}

/** pushOverlay registers an Escape handler and returns its removal. */
export function pushOverlay(onEscape: () => void, toastsAtTop = true): () => void {
  ensureListener()
  const entry: Entry = { id: nextId++, onEscape, toastsAtTop }
  stack.push(entry)
  changed()
  return () => {
    const i = stack.findIndex((x) => x.id === entry.id)
    if (i >= 0) stack.splice(i, 1)
    changed()
  }
}

/**
 * useOverlayEscape registers the overlay while `open`; Escape calls `onEscape` when it is on top.
 * Toasts are at the top while it is, away from buttons at its bottom. Pass `false` as
 * `toastsAtTop` for one with its own controls at the top of the screen.
 */
export function useOverlayEscape(open: boolean, onEscape: () => void, toastsAtTop = true): void {
  const handler = useRef(onEscape)
  useEffect(() => {
    handler.current = onEscape
  })
  useEffect(() => {
    if (!open) return
    return pushOverlay(() => handler.current(), toastsAtTop)
  }, [open, toastsAtTop])
}

/** Calls `listener` when an overlay opens or closes, and returns what stops that. */
export function subscribeOverlays(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Whether the overlay on top wants toasts at the top. */
export function toastsBelongAtTop(): boolean {
  return stack[stack.length - 1]?.toastsAtTop ?? false
}

/** Number of open overlays. */
export function overlayDepth(): number {
  return stack.length
}
