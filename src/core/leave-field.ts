import type { AnyFieldApi } from '@tanstack/react-form'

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
