import * as React from 'react'

export { useIsMobile, useLayoutMode, useMediaQuery, isApplePlatform, type LayoutMode } from '../core/platform.js'
export { useShortcut, useShortcutList, formatCombo } from '../core/shortcuts.js'
export { useOverlayEscape } from '../core/overlay-stack.js'
export { useKeyboardInset } from '../core/keyboard.js'
export { composeHandlers, composeRefs, mergeProps } from '../core/compose.js'
export { useTheme } from '../theme/context.js'

/** useControlled holds a value the caller may control: with `value` it only reports changes. */
export function useControlled<T>({ value, defaultValue, onChange }: { value?: T; defaultValue: T; onChange?: (v: T) => void }): [T, (next: T | ((prev: T) => T)) => void] {
  const [inner, setInner] = React.useState(defaultValue)
  const controlled = value !== undefined
  const current = controlled ? value : inner
  const latest = React.useRef({ current, onChange, controlled })
  React.useEffect(() => {
    latest.current = { current, onChange, controlled }
  })
  const set = React.useCallback((next: T | ((prev: T) => T)) => {
    const l = latest.current
    const v = typeof next === 'function' ? (next as (p: T) => T)(l.current) : next
    if (Object.is(v, l.current)) return
    l.current = v
    if (!l.controlled) setInner(v)
    l.onChange?.(v)
  }, [])
  return [current, set]
}

/** useDisclosure is the open state of something that opens: a dialog, a drawer, a row. */
export function useDisclosure({ open, defaultOpen = false, onOpenChange }: { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void } = {}) {
  const [isOpen, setOpen] = useControlled({ value: open, defaultValue: defaultOpen, onChange: onOpenChange })
  return React.useMemo(() => ({ open: isOpen, onOpenChange: setOpen as (o: boolean) => void, show: () => setOpen(true), hide: () => setOpen(false), toggle: () => setOpen((o) => !o) }), [isOpen, setOpen])
}

/**
 * useDialog opens a dialog for something, such as a row to delete, and keeps
 * that for the closing animation: `target` stays until the next one.
 */
export function useDialog<T = true>() {
  const [state, setState] = React.useState<{ open: boolean; target: T | undefined }>({ open: false, target: undefined })
  return React.useMemo(
    () => ({
      ...state,
      show: (target: T) => setState({ open: true, target }),
      hide: () => setState((s) => ({ ...s, open: false })),
      onOpenChange: (open: boolean) => setState((s) => ({ ...s, open })),
    }),
    [state],
  )
}

/** useDebounced follows a value after it stopped changing for `ms`. */
export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = React.useState(value)
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** useEvent is a function that never changes and always calls the latest one. For effects and callbacks, not for rendering. */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = React.useRef(fn)
  React.useLayoutEffect(() => {
    ref.current = fn
  })
  return React.useCallback((...args: A) => ref.current(...args), [])
}

/** useCopy copies text and is `copied` for a moment afterwards. */
export function useCopy(ms = 1600): { copied: boolean; copy: (text: string) => Promise<boolean> } {
  const [copied, setCopied] = React.useState(false)
  React.useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), ms)
    return () => clearTimeout(t)
  }, [copied, ms])
  const copy = React.useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      return true
    } catch {
      return false
    }
  }, [])
  return { copied, copy }
}
