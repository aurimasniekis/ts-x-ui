import * as React from 'react'
import { onWithdraw } from '../core/withdraw.js'
import { errorMessage } from './client.js'
import { announce } from '../core/announce.js'
import { failsFor, SentContext } from './sender.js'
import { showUnlessLapsed } from './session-lapse.js'

/**
 * For loads that open something when they are answered, such as "Change" in a
 * list: only the latest wish counts. `drop` forgets a load that runs, with its
 * error; leaving the page or another user signing in does the same. `loading`
 * is the key of the load that is still wanted. Not part of the package's API.
 */
export function useLatest() {
  const wish = React.useRef(0)
  const [loading, setLoading] = React.useState<string>()
  const send = React.useContext(SentContext)
  const drop = React.useCallback(() => {
    wish.current++
    setLoading(undefined)
  }, [])
  React.useEffect(() => {
    const off = onWithdraw(drop)
    return () => {
      off()
      // eslint-disable-next-line react-hooks/exhaustive-deps -- a counter, not a node: the latest value is the one to move on
      wish.current++
    }
  }, [drop])
  const load = React.useCallback(async <T>(key: string, run: () => Promise<T>, then: (value: T) => void) => {
    const own = ++wish.current
    const sent = send()
    const wanted = () => own === wish.current
    setLoading(key)
    try {
      const value = await run()
      if ((await sent.settled()) && wanted()) then(value)
    } catch (e) {
      if (wanted() && (await failsFor(sent, e))) showUnlessLapsed(e, () => wanted() && announce(errorMessage(e), 'error'))
    } finally {
      if (own === wish.current) setLoading(undefined)
    }
  }, [send])
  return { loading, load, drop }
}

/** Row actions that each drop a load that runs, before they do their own. */
export const dropping = <A extends { onSelect: () => void }>(drop: () => void, actions: readonly (A | false | null | undefined)[]) =>
  actions.map(
    (a) =>
      a && {
        ...a,
        onSelect: (): void => {
          drop()
          a.onSelect()
        },
      },
  )
