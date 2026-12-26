import { createFormHookContexts } from '@tanstack/react-form'

/** The contexts behind useAppForm. Field components of your own read their field with useFieldContext. */
export const { fieldContext, formContext, useFieldContext, useFormContext } = createFormHookContexts()
