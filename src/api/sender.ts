import * as React from 'react'
import { ApiError } from './client.js'
import { hideForGood } from './session-lapse.js'

/** Remembers who is signed in, and says later whether they still are. */
export type Sender = () => () => boolean

/** One request, and the person who sent it. */
export interface Sent {
  /** Whether the person is signed in as far as is known now. */
  still: () => boolean
  /**
   * The same once it is known who goes on: while the session dialog is over the
   * page, that person may be about to sign in again. The session dialog and
   * who shows the error deal with `refusal` themselves when it is about the
   * session, so that does not wait.
   */
  settled: (refusal?: unknown) => Promise<boolean>
}

/** AuthProvider sets it. Without one there are no accounts. Not part of the package's API. */
export const SentContext = React.createContext<() => Sent>(() => ({ still: () => true, settled: () => Promise.resolve(true) }))

/**
 * useSender is for notices of your own. Call what it returns as a request is
 * sent. That gives a function that says, when the answer is here, whether the
 * same person is still signed in: false when it is somebody else or nobody.
 * It does not wait, so it can say no while the session dialog is open, although
 * the same person may be about to sign in again.
 * It is always true when nobody was signed in as the request was sent, and
 * without AuthProvider.
 *
 *   const sender = useSender()
 *   const send = async () => {
 *     const stillThere = sender()
 *     await client.api.post('/reports')
 *     if (stillThere()) announce('The report was sent.', 'success')
 *   }
 */
export function useSender(): Sender {
  const sent = React.useContext(SentContext)
  return React.useCallback(() => sent().still, [sent])
}

/** That a change was not made for somebody else is said to whoever is here; any other failure only to who sent it. */
export const failsFor = (sent: Sent, error: unknown) => (error instanceof ApiError && error.code === 'user_changed' ? Promise.resolve(true) : sent.settled(error))

/**
 * What useAppMutation makes of an answer that came too late for who asked: it
 * is shown nowhere. Not part of the package's API; applications see its code.
 * Like `network_error` it has no HTTP status, because the server did not say it.
 */
export class LateAnswer extends ApiError {
  constructor() {
    super(0, 'sender_gone', 'The person who sent this is no longer signed in.')
    // For forms and settings sections, which ask before they show an error.
    hideForGood(this)
  }
}
