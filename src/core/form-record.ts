import * as React from 'react'

/**
 * A form keeps the record it was opened for, with its version. `key` starts the
 * form again for another record, and for a newer version that is here after the
 * form saved its own: `saved` takes the version the form was opened with, or
 * nothing while the form has to keep it.
 */
export function useFormRecord(id = '', etag?: string): [key: string, saved: (opened: string | undefined) => void] {
  const [state, setState] = React.useState<{ round: number; id: string; saved?: string }>({ round: 0, id })
  if (state.id !== id) setState({ round: state.round, id })
  else if (state.saved !== undefined && state.saved !== etag) setState({ round: state.round + 1, id })
  const saved = React.useCallback((opened: string | undefined) => setState((s) => ({ ...s, saved: opened })), [])
  return [`${state.round} ${id}`, saved]
}

/** Whether the component is still there, for what is done once a request was answered. */
export function useAlive(): React.RefObject<boolean> {
  const alive = React.useRef(true)
  React.useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  return alive
}
