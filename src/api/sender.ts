import * as React from 'react'
import { ApiError } from './client.js'
import { hideForGood } from './session-lapse.js'

/** Remembers who is signed in, and says later whether they still are. */
export type Sender = () => () => boolean

/** AuthProvider sets it. Without one there are no accounts. Not part of the package's API. */
export const SenderContext = React.createContext<Sender>(() => () => true)

/**
 * useSender is for notices of your own. Call what it returns as a request is
 * sent. That gives a function that says, when the answer is here, whether the
 * same person is still signed in: false when it is somebody else or nobody.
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
  return React.useContext(SenderContext)
}

/**
 * What useAppMutation makes of an answer that came too late for who asked: it
 * is shown nowhere. Not part of the package's API; applications see its code.
 */
export class LateAnswer extends ApiError {
  constructor() {
    super(409, 'sender_gone', 'The person who sent this is no longer signed in.')
    // For forms and settings sections, which ask before they show an error.
    hideForGood(this)
  }
}
