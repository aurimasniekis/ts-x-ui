import type * as React from 'react'

/**
 * composeHandlers runs the application's handler first, then the library's,
 * unless the application called preventDefault(). This is the rule for every
 * event both sides handle.
 */
export function composeHandlers<E extends { defaultPrevented?: boolean }>(theirs: ((e: E) => unknown) | undefined, ours: ((e: E) => unknown) | undefined): (e: E) => void {
  return (e) => {
    theirs?.(e)
    if (!e?.defaultPrevented) ours?.(e)
  }
}

/** composeRefs gives one element to several refs. */
export function composeRefs<T>(...refs: (React.Ref<T> | undefined)[]): React.RefCallback<T> {
  return (el) => {
    const cleanups = refs.map((r) => {
      if (typeof r === 'function') return r(el)
      if (r) (r as React.RefObject<T | null>).current = el
      return undefined
    })
    if (cleanups.some((c) => typeof c === 'function'))
      return () =>
        cleanups.forEach((c, i) => {
          if (typeof c === 'function') return c()
          const r = refs[i]
          if (typeof r === 'function') r(null)
          else if (r) (r as React.RefObject<T | null>).current = null
        })
  }
}

type AnyProps = Record<string, unknown>

/** mergeProps lays `over` on `base`: handlers are composed (over first), class names and styles are left to the caller. */
export function mergeProps(base: AnyProps, over: AnyProps | undefined): AnyProps {
  if (!over) return base
  const out: AnyProps = { ...base }
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) continue
    const b = base[k]
    if (/^on[A-Z]/.test(k) && typeof v === 'function' && typeof b === 'function') out[k] = composeHandlers(v as (e: Event) => void, b as (e: Event) => void)
    else if (k === 'ref' && b && v) out[k] = composeRefs(v as React.Ref<unknown>, b as React.Ref<unknown>)
    else out[k] = v
  }
  return out
}
