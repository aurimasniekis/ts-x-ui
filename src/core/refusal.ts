// What a send said of a form, which TanStack forgets too early and then holds on to.

import type { AnyFieldApi, AnyFormApi } from '@tanstack/react-form'

/**
 * Where the form's validators put what they say of a field. A send runs them
 * all, and a slow one can get what a faster one said, so every place counts.
 */
const KEYS = ['onChange', 'onBlur', 'onSubmit', 'onDynamic'] as const

/**
 * handleSubmit that asks again. TanStack does not send while the form holds an
 * error, and what its validators and the server said may no longer be so:
 * another field was corrected, or the record that had the name is gone. A
 * field's own validator runs again and may still stop the send.
 *
 * A message is only taken away when a new answer replaces it: without it the
 * buttons would move, and the second click of a double click would hit another
 * one, and a screen reader would read the same message again when it came back.
 */
export function askAgain(form: AnyFormApi): Promise<void> {
  // The messages of the send that runs stay as they are.
  if (form.state.isSubmitting) return form.handleSubmit()
  const validators: Record<string, unknown> = { ...form.options.validators }
  // TanStack looks at the fields before it asks the validators of the form, so theirs have to go.
  const held = Object.keys(form.state.fieldMeta).flatMap((name) =>
    KEYS.flatMap((key) => {
      const meta = form.getFieldMeta(name)
      const message: unknown = meta?.errorMap[key]
      return message !== undefined && meta?.errorSourceMap[key] === 'form' ? [{ name, key, message, value: form.getFieldValue(name) as unknown }] : []
    }),
  )
  const put = (name: string, key: (typeof KEYS)[number], message: unknown) =>
    form.setFieldMeta(name, (m) => ({ ...m, errorMap: { ...m.errorMap, [key]: message }, errorSourceMap: { ...m.errorSourceMap, [key]: message === undefined ? undefined : 'form' } }))
  // What was said of the whole form does not stop the validators, and they
  // replace it. Without one, an application put it there, and it would stop the send.
  const whole = validators.onSubmit || validators.onSubmitAsync ? undefined : form.state.errorMap.onSubmit
  for (const { name, key } of held) put(name, key, undefined)
  if (whole !== undefined) form.setErrorMap({ onSubmit: undefined })

  const restore = (which: typeof held) => {
    for (const { name, key, message, value } of which) {
      // A row may have gone meanwhile, and a changed value is not the refused one.
      const meta = form.getFieldMeta(name)
      if (meta && meta.errorMap[key] === undefined && Object.is(form.getFieldValue(name), value)) put(name, key, message)
    }
  }
  // While an answer is awaited, the messages are back until it replaces them.
  // Only a check that starts with this send is that answer: one of a blur or a
  // change may already run. What has no such check has its answer already.
  let asked = false
  let validating = form.state.isFormValidating
  const watched = form.store.subscribe(() => {
    const began = !validating && form.state.isFormValidating
    validating = form.state.isFormValidating
    if (asked || !began || !form.state.isSubmitting || form.state.isFieldsValidating) return
    asked = true
    restore(held.filter(({ key }) => validators[`${key}Async`]))
  })
  return form.handleSubmit().finally(() => {
    watched.unsubscribe()
    // Stopped by a field's own validator: nobody else was asked, so what was said stands.
    const stopped = Object.values(form.state.fieldMeta).some((meta) => Object.entries((meta as { errorSourceMap: Record<string, string> }).errorSourceMap).some(([key, source]) => source === 'field' && (meta as { errorMap: Record<string, unknown> }).errorMap[key]))
    if (asked || !stopped) return
    restore(held)
    if (whole !== undefined && form.state.errorMap.onSubmit === undefined) form.setErrorMap({ onSubmit: whole })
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
