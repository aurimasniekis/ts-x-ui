/**
 * Questions on screen that were asked for somebody who has left. A provider that
 * asks them may be outside of AuthProvider, so they meet here.
 */
const listeners = new Set<() => void>()

export function onWithdraw(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Each open question is answered with no. */
export function withdrawQuestions() {
  listeners.forEach((l) => l())
}
