import { useCallback, useRef, useSyncExternalStore } from 'react'

/** Store is a value with subscribers, for the small global states of the library (palette, shortcuts, preferences). */
export class Store<T> {
  private value: T
  private readonly listeners = new Set<() => void>()

  constructor(initial: T) {
    this.value = initial
  }

  get state(): T {
    return this.value
  }

  setState(update: (prev: T) => T): void {
    const next = update(this.value)
    if (Object.is(next, this.value)) return
    this.value = next
    this.listeners.forEach((l) => l())
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }
}

/** useStore re-renders when the selected part of a store changes. */
export function useStore<T, S = T>(store: Store<T>, select: (s: T) => S = (s) => s as unknown as S): S {
  const last = useRef<{ from: T; select: unknown; value: S } | null>(null)
  const read = () => {
    const from = store.state
    if (last.current && Object.is(last.current.from, from) && last.current.select === select) return last.current.value
    const value = select(from)
    // Selecting the same content again must not look like a change.
    if (last.current && Object.is(last.current.value, value)) return last.current.value
    last.current = { from, select, value }
    return value
  }
  return useSyncExternalStore(useCallback((cb) => store.subscribe(cb), [store]), read, read)
}
