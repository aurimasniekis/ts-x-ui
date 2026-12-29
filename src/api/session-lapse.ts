import { Store, useStore } from '../core/store.js'

/**
 * A request that is refused because the session ended is the business of the
 * dialog that asks to sign in again, when there is one: whoever would show the
 * error asks here first. AuthProvider answers. Not part of the package's API.
 */
type Claim = (error: unknown) => Promise<boolean> | undefined

const claims = new Set<Claim>()
/** The errors the dialog is still asking about. */
const waiting = new WeakMap<object, Promise<boolean>>()
/** Those that are not to be shown: asked about now, or dealt with by signing in. */
const hidden = new WeakSet<object>()
/** Those whose place says by itself that nothing was done. */
const told = new WeakSet<object>()
const shown = new Store(0)

export function onLapse(claim: Claim): () => void {
  claims.add(claim)
  return () => void claims.delete(claim)
}

/**
 * undefined: nobody takes the error over, so show it. Otherwise leave it out,
 * and wait: true means that somebody signed in again and it is over, false that
 * the dialog went away without that, so show it after all. `tells`: the caller
 * then says itself that nothing was done, so AuthProvider need not.
 */
export function claimLapse(error: unknown, tells = false): Promise<boolean> | undefined {
  if (typeof error !== 'object' || !error) return undefined
  if (tells) told.add(error)
  const asked = waiting.get(error)
  if (asked) return asked
  // Somebody signed in again since: it is over, also for who only shows it now.
  if (hidden.has(error)) return Promise.resolve(true)
  let claim: Promise<boolean> | undefined
  for (const own of claims) if ((claim = own(error))) break
  if (!claim) return undefined
  const answer = claim.then((answered) => {
    waiting.delete(error)
    if (!answered) {
      hidden.delete(error)
      shown.setState((n) => n + 1)
    }
    return answered
  })
  waiting.set(error, answer)
  hidden.add(error)
  return answer
}

/** For an error that is never to be shown, to anybody. */
export const hideForGood = (error: object) => void hidden.add(error)

/** Whether it was claimed with `tells`. */
export const saidItself = (error: object) => told.has(error)

/** For a message that is shown once, such as a toast. */
export function showUnlessLapsed(error: unknown, show: () => void): void {
  const claim = claimLapse(error)
  if (claim) void claim.then((answered) => answered || show())
  else show()
}

/** Whether to leave out an error that is shown for as long as it is kept. */
export function useLapsed(error: unknown): boolean {
  useStore(shown)
  return typeof error === 'object' && !!error && hidden.has(error)
}
