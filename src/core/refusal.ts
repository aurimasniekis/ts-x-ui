// What a send said of a form, which TanStack forgets too early and then holds on to.

import type { AnyFieldApi, AnyFormApi } from '@tanstack/react-form'

type Said = Pick<AnyFieldApi['state']['meta'], 'errorMap' | 'errorSourceMap'>

/**
 * What was said of a field. TanStack's types say its meta always holds both,
 * but that of a field set and never shown lacks them. That is: nothing was said.
 */
function said(meta: object | undefined): Said {
  const { errorMap = {}, errorSourceMap = {} } = (meta ?? {}) as Partial<Said>
  return { errorMap, errorSourceMap }
}

/**
 * What a send that asks again has taken off the fields for a moment, so that
 * what is said of them elsewhere does not go and come back.
 */
export const takenOff = new WeakMap<AnyFormApi['store'], Map<string, unknown>>()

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
  const held = Object.keys(form.state.fieldMeta).flatMap((name) => {
    const { errorMap, errorSourceMap } = said(form.getFieldMeta(name))
    const message = errorMap.onSubmit
    return message !== undefined && errorSourceMap.onSubmit === 'form' ? [{ name, message, value: form.getFieldValue(name) as unknown }] : []
  })
  const put = (name: string, message: unknown) =>
    form.setFieldMeta(name, (m) => ({ ...m, errorMap: { ...m.errorMap, onSubmit: message }, errorSourceMap: { ...m.errorSourceMap, onSubmit: message === undefined ? undefined : 'form' } }))
  // What was said of the whole form does not stop the validators, and they
  // replace it. Without one, an application put it there, and it would stop the send.
  const whole = validators.onSubmit || validators.onSubmitAsync ? undefined : form.state.errorMap.onSubmit
  takenOff.set(form.store, new Map(held.map((h) => [h.name, h.message])))
  for (const { name } of held) put(name, undefined)
  if (whole !== undefined) form.setErrorMap({ onSubmit: undefined })

  const restore = () => {
    for (const { name, message, value } of held) {
      // A row may have gone meanwhile, and a changed value is not the refused one.
      const meta = form.getFieldMeta(name)
      if (meta && said(meta).errorMap.onSubmit === undefined && Object.is(form.getFieldValue(name), value)) put(name, message)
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
    if (validators.onSubmitAsync) restore()
    takenOff.delete(form.store)
  })
  return form.handleSubmit().finally(() => {
    watched.unsubscribe()
    takenOff.delete(form.store)
    // Stopped by a field's own validator: nobody else was asked, so what was said stands.
    const stopped = Object.values(form.state.fieldMeta).some((meta) => {
      const { errorMap, errorSourceMap } = said(meta as object | undefined)
      return Object.entries(errorSourceMap).some(([key, source]) => source === 'field' && errorMap[key as keyof typeof errorMap])
    })
    if (asked || !stopped) return
    restore()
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
  const { value, meta } = field.store.state
  const { errorMap, errorSourceMap } = said(meta)
  const whole = field.form.state.errorMap.onSubmit
  field.handleBlur()
  // A listener of the blur may have changed it: then the message is about another value.
  if (!Object.is(field.store.state.value, value)) return
  if (errorMap.onSubmit !== undefined && said(field.store.state.meta).errorMap.onSubmit === undefined)
    field.setMeta((meta) => ({
      ...meta,
      errorMap: { ...meta.errorMap, onSubmit: errorMap.onSubmit },
      errorSourceMap: { ...meta.errorSourceMap, onSubmit: errorSourceMap.onSubmit },
    }))
  // And what the send said of the form as a whole, which stands above the buttons too.
  if (whole !== undefined && field.form.state.errorMap.onSubmit === undefined) field.form.setErrorMap({ onSubmit: whole })
}
