import * as React from 'react'
import { checkValue, cleanValue, initialValue, type Schema, type SchemaErrors } from './schema.js'

export interface UseSchemaFormOptions {
  schema: Schema
  /** Where to start (default: the schema's defaults). */
  value?: unknown
  /** Checks the cleaned value too, with any JSON Schema validator; answers messages by path. */
  validate?: (value: unknown, schema: Schema) => SchemaErrors | undefined | Promise<SchemaErrors | undefined>
}

/** useSchemaForm holds the value and errors of a SchemaForm. Spread `props` on it; `check` gives the value to send, or undefined with errors shown. */
export function useSchemaForm({ schema, value: start, validate }: UseSchemaFormOptions) {
  const [value, setValue] = React.useState<unknown>(() => start ?? initialValue(schema) ?? {})
  const [errors, setErrors] = React.useState<SchemaErrors>({})
  const onChange = (next: unknown) => {
    setValue(next)
    // Messages already shown follow the value; new ones wait for the next check.
    setErrors((old) => {
      if (!Object.keys(old).length) return old
      const now = checkValue(cleanValue(next, schema), schema)
      return Object.fromEntries(Object.entries(now).filter(([k]) => k in old))
    })
  }
  const check = async (): Promise<unknown> => {
    const clean = cleanValue(value, schema)
    const found = { ...(await validate?.(clean, schema)), ...checkValue(clean, schema) }
    setErrors(found)
    return Object.keys(found).length ? undefined : clean
  }
  return { value, setValue, errors, setErrors, check, props: { schema, value, onChange, errors } }
}
