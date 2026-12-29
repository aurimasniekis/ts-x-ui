// What a send said of a field that nothing shows would be told to nobody.

import * as React from 'react'
import type { AnyFormApi } from '@tanstack/react-form'
import { takenOff } from '../core/refusal.js'
import { firstError } from './submit.js'

/**
 * What the form's validators and the server said of fields that are not on the
 * page. A field takes its message while it is rendered with form.Field.
 */
function unshown(form: AnyFormApi): string[] {
  // Before the first send, a validator of the whole form may name fields of a later step.
  if (!form.state.submissionAttempts) return []
  const moment = takenOff.get(form.store)
  return Object.entries(form.state.fieldMeta).flatMap(([name, meta]) => {
    if (form.fieldInfo[name as never]?.['instance']) return []
    // TanStack's types say its meta always holds both, but that of a field never shown may not.
    const { errorMap = {}, errorSourceMap = {} } = (meta ?? {}) as { errorMap?: Record<string, unknown>; errorSourceMap?: Record<string, unknown> }
    const said = Object.entries(errorMap).flatMap(([key, error]) => (errorSourceMap[key] === 'form' ? error : []))
    const message = firstError([...said, moment?.get(name)])
    return message ? [`${name}: ${message}`] : []
  })
}

/** The text above a form: what belongs to no field that is shown. */
export function useFormErrorText(form: AnyFormApi): string | undefined {
  const subscribe = React.useCallback(
    (changed: () => void) => {
      const store = form.store.subscribe(changed)
      // A field that comes or goes does not always change the form, but it changes the page.
      const page = new MutationObserver(changed)
      page.observe(document.body, { childList: true, subtree: true })
      return () => {
        store.unsubscribe()
        page.disconnect()
      }
    },
    [form],
  )
  const read = () => [firstError(form.state.errors as readonly unknown[]), ...unshown(form)].filter(Boolean).join('; ') || undefined
  return React.useSyncExternalStore(subscribe, read, read)
}
