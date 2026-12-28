// What a send said of a form, which TanStack forgets too early and then holds on to.

import type { AnyFieldApi, AnyFormApi } from '@tanstack/react-form'

/**
 * handleSubmit that asks again. TanStack does not send while a field holds an
 * error, and what the form's validators and the server said may no longer be
 * so: another field was corrected, or the record that had the name is gone. A
 * field's own validator runs again and may still stop the send.
 *
 * The messages stay while the answer is awaited: without them the buttons would
 * move, and the second click of a double click would hit another one.
 */
export function askAgain(form: AnyFormApi): Promise<void> {
  const held = Object.keys(form.state.fieldMeta).flatMap((name) => {
    const meta = form.getFieldMeta(name)
    const message: unknown = meta?.errorMap.onSubmit
    return message !== undefined && meta?.errorSourceMap.onSubmit === 'form' ? [{ name, message }] : []
  })
  const whole = form.state.errorMap.onSubmit
  for (const { name } of held) form.setFieldMeta(name, (m) => ({ ...m, errorMap: { ...m.errorMap, onSubmit: undefined }, errorSourceMap: { ...m.errorSourceMap, onSubmit: undefined } }))
  if (whole !== undefined) form.setErrorMap({ onSubmit: undefined })

  const restore = () => {
    for (const { name, message } of held)
      if (form.getFieldMeta(name)?.errorMap.onSubmit === undefined) form.setFieldMeta(name, (m) => ({ ...m, errorMap: { ...m.errorMap, onSubmit: message }, errorSourceMap: { ...m.errorSourceMap, onSubmit: 'form' } }))
    if (whole !== undefined && form.state.errorMap.onSubmit === undefined) form.setErrorMap({ onSubmit: whole })
  }
  // TanStack has let the send through once the form's validators run. What they answer replaces these.
  let asked = false
  const watched = form.store.subscribe(() => {
    if (asked || !form.state.isFormValidating) return
    asked = true
    restore()
  })
  return form.handleSubmit().finally(() => {
    watched.unsubscribe()
    // Stopped by a field's own validator: the server was not asked, so what it said stands.
    const stopped = Object.values(form.state.fieldMeta).some((meta) => Object.entries((meta as { errorSourceMap: Record<string, string> }).errorSourceMap).some(([key, source]) => source === 'field' && (meta as { errorMap: Record<string, unknown> }).errorMap[key]))
    if (!asked && stopped) restore()
  })
}

/**
 * handleBlur that keeps what a send said. TanStack clears it on leaving a field,
 * although the value is still the refused one. After a refused send the focus is
 * in that field, so the next press leaves it: the message would go, and the
 * button under the pointer would move before the click arrives.
 */
export function leaveField(field: AnyFieldApi) {
  // `field.state` is what React last drew. The store is what is there now.
  const {
    value,
    meta: { errorMap, errorSourceMap },
  } = field.store.state
  const whole = field.form.state.errorMap.onSubmit
  field.handleBlur()
  // A listener of the blur may have changed it: then the message is about another value.
  if (!Object.is(field.store.state.value, value)) return
  if (errorMap.onSubmit !== undefined && field.store.state.meta.errorMap.onSubmit === undefined)
    field.setMeta((meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onSubmit: errorMap.onSubmit },
      errorSourceMap: { ...meta.errorSourceMap, onSubmit: errorSourceMap.onSubmit },
    }))
  // And what the send said of the form as a whole, which stands above the buttons too.
  if (whole !== undefined && field.form.state.errorMap.onSubmit === undefined) field.form.setErrorMap({ onSubmit: whole })
}
