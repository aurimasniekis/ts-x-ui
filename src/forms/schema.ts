/**
 * The part of JSON Schema the generated form understands, and what it reads
 * from it. Anything else is edited as JSON; the server checks the whole schema
 * either way.
 */
export interface Schema {
  $ref?: string
  $defs?: Record<string, Schema>
  definitions?: Record<string, Schema>
  type?: string | string[]
  title?: string
  description?: string
  properties?: Record<string, Schema>
  required?: string[]
  enum?: unknown[]
  const?: unknown
  default?: unknown
  examples?: unknown[]
  format?: string
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  pattern?: string
  items?: Schema
  minItems?: number
  maxItems?: number
  uniqueItems?: boolean
  readOnly?: boolean
  writeOnly?: boolean
  allOf?: Schema[]
  anyOf?: Schema[]
  not?: Schema
  if?: Schema
  then?: Schema
  else?: Schema
  dependentRequired?: Record<string, string[]>
  dependentSchemas?: Record<string, Schema>

  /** Name of a widget from the registry. */
  'x-widget'?: string
  /** Edited in several lines. */
  'x-multiline'?: boolean
  'x-placeholder'?: string
  /** Written after a number. */
  'x-unit'?: string
  /** Texts for the values of an enum, by value. */
  'x-labels'?: Record<string, string>
  'x-hidden'?: boolean
  /** On an object: columns of its fields from the md width on. */
  'x-columns'?: number
  /** On a field: how many of those columns it takes. */
  'x-span'?: number
  /** On an object: the order of its properties; the rest follows. */
  'x-order'?: string[]
}

/** Hints about one field, laid over its schema. For schemas that cannot be changed. */
export type SchemaHints = Partial<Pick<Schema, 'title' | 'description' | 'readOnly' | 'x-widget' | 'x-multiline' | 'x-placeholder' | 'x-unit' | 'x-labels' | 'x-hidden' | 'x-columns' | 'x-span' | 'x-order'>>

/** The control a property gets. */
export type SchemaKind = 'string' | 'text' | 'secret' | 'number' | 'integer' | 'boolean' | 'enum' | 'list' | 'choices' | 'object' | 'objects' | 'json'

type Obj = Record<string, unknown>
const isObject = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const scalar = (v: unknown) => ['string', 'number', 'boolean'].includes(typeof v)

export function typeOf(s: Schema): string | undefined {
  if (Array.isArray(s.type)) {
    const t = s.type.filter((x) => x !== 'null')
    return t.length === 1 ? t[0] : undefined
  }
  if (s.type) return s.type
  if (s.properties) return 'object'
  return undefined
}

export function kindOf(s: Schema): SchemaKind {
  if (s.enum?.length && s.enum.every(scalar)) return 'enum'
  const t = typeOf(s)
  switch (t) {
    case 'string':
      if (s.writeOnly || s.format === 'password') return 'secret'
      return s['x-multiline'] || (s.maxLength ?? 0) > 200 || s.format === 'markdown' ? 'text' : 'string'
    case 'number':
    case 'integer':
    case 'boolean':
      return t
    case 'object':
      return s.properties && Object.keys(s.properties).length > 0 ? 'object' : 'json'
    case 'array': {
      const it = s.items ?? {}
      if (it.enum?.length && it.enum.every(scalar)) return 'choices'
      if (kindOf(it) === 'object') return 'objects'
      return ['string', 'number', 'integer'].includes(typeOf(it) ?? '') ? 'list' : 'json'
    }
  }
  return 'json'
}

/** formFits reports whether a value can be edited as a form: an object with named properties. */
export const formFits = (s: unknown): s is Schema => isObject(s) && kindOf(deref(s as Schema, s as Schema)) === 'object'

/** deref follows a local $ref ("#/$defs/name"); what stands beside it wins. */
export function deref(s: Schema, root: Schema, depth = 0): Schema {
  if (!s.$ref || depth > 20) return s
  let at: unknown = root
  if (!s.$ref.startsWith('#')) return s
  for (const p of s.$ref.slice(1).split('/').filter(Boolean)) at = isObject(at) ? at[p.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined
  if (!isObject(at)) return s
  const { $ref: _, ...own } = s
  return { ...deref(at as Schema, root, depth + 1), ...own }
}

const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** matches evaluates the simple conditions people write in `if`: const, enum, type, required, properties, ranges, pattern, not, allOf and anyOf. */
export function matches(v: unknown, s: Schema): boolean {
  if (s.const !== undefined && !sameValue(v, s.const)) return false
  if (s.enum && !s.enum.some((e) => sameValue(e, v))) return false
  if (s.not && matches(v, s.not)) return false
  if (s.allOf && !s.allOf.every((x) => matches(v, x))) return false
  if (s.anyOf && !s.anyOf.some((x) => matches(v, x))) return false
  if (s.type && v !== undefined) {
    const actual = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v
    const types = Array.isArray(s.type) ? s.type : [s.type]
    if (!types.some((t) => t === actual || (t === 'integer' && Number.isInteger(v)))) return false
  }
  if (typeof v === 'number' && ((s.minimum !== undefined && v < s.minimum) || (s.maximum !== undefined && v > s.maximum))) return false
  if (typeof v === 'string' && s.pattern && !safeTest(s.pattern, v)) return false
  if (isObject(v)) {
    if (s.required?.some((k) => v[k] === undefined)) return false
    // As in JSON Schema, a missing property does not contradict a condition about it.
    for (const [k, p] of Object.entries(s.properties ?? {})) if (v[k] !== undefined && !matches(v[k], p)) return false
  }
  return true
}

/** A pattern the browser cannot read is left to the server. */
function safeTest(pattern: string, text: string): boolean {
  try {
    return new RegExp(pattern, 'u').test(text)
  } catch {
    return true
  }
}

function merge(a: Schema, b: Schema): Schema {
  const properties = { ...a.properties }
  for (const [k, p] of Object.entries(b.properties ?? {})) properties[k] = { ...properties[k], ...p }
  return { ...a, ...b, properties, required: [...new Set([...(a.required ?? []), ...(b.required ?? [])])] }
}

/** resolveSchema is the schema that holds for a value: $ref, allOf, if/then/else, dependentRequired and dependentSchemas applied. */
export function resolveSchema(schema: Schema, value: unknown, root: Schema = schema, depth = 0): Schema {
  let s = deref(schema, root)
  // The kind of a list depends on its items, so their $ref is followed too.
  if (s.items?.$ref) s = { ...s, items: deref(s.items, root) }
  if (depth > 20) return s
  const { allOf, if: cond, then, else: otherwise, dependentRequired, dependentSchemas, ...base } = s
  if (!allOf && !cond && !dependentRequired && !dependentSchemas) return s
  s = base
  const add = (part: Schema | undefined) => {
    if (part) s = merge(s, resolveSchema(part, value, root, depth + 1))
  }
  allOf?.forEach(add)
  const obj = isObject(value) ? value : {}
  if (cond) add(matches(obj, deref(cond, root)) ? then : otherwise)
  for (const [k, names] of Object.entries(dependentRequired ?? {})) if (!isEmpty(obj[k])) add({ required: names })
  for (const [k, part] of Object.entries(dependentSchemas ?? {})) if (!isEmpty(obj[k])) add(part)
  return s
}

/** Properties that some condition may add. When it does not hold their values are dropped. */
function conditional(s: Schema, root: Schema, depth = 0): Set<string> {
  const out = new Set<string>()
  if (depth > 20) return out
  const d = deref(s, root)
  for (const part of [d.then, d.else, ...(d.allOf ?? []), ...Object.values(d.dependentSchemas ?? {})]) {
    if (!part) continue
    Object.keys(deref(part, root).properties ?? {}).forEach((k) => out.add(k))
    conditional(part, root, depth + 1).forEach((k) => out.add(k))
  }
  return out
}

/** initialValue is where a form starts: defaults, constants, and objects of those. */
export function initialValue(schema: Schema, root: Schema = schema, depth = 0): unknown {
  const s = resolveSchema(schema, undefined, root)
  if (s.default !== undefined) return structuredClone(s.default)
  if (s.const !== undefined) return s.const
  if (kindOf(s) !== 'object' || depth > 10) return undefined
  const read = (r: Schema) => {
    const out: Obj = {}
    for (const [k, p] of Object.entries(r.properties ?? {})) {
      const v = initialValue(p, root, depth + 1)
      if (v !== undefined) out[k] = v
    }
    return out
  }
  // The defaults may themselves meet a condition that adds fields.
  return read(resolveSchema(schema, read(s), root))
}

export const isEmpty = (v: unknown): boolean => v === undefined || v === '' || (Array.isArray(v) && v.length === 0) || (isObject(v) && Object.keys(v).length === 0)

/** cleanValue drops optional fields left empty and fields whose condition no longer holds, so the server sees them as missing. */
export function cleanValue(v: unknown, schema: Schema, root: Schema = schema): unknown {
  const s = resolveSchema(schema, v, root)
  if (Array.isArray(v) && kindOf(s) === 'objects') return v.map((x) => cleanValue(x, s.items!, root))
  if (kindOf(s) !== 'object' || !isObject(v)) return v
  const required = new Set(s.required ?? [])
  const gone = conditional(schema, root)
  const out: Obj = {}
  for (const [k, raw] of Object.entries(v)) {
    const p = s.properties?.[k]
    if (!p && gone.has(k)) continue
    const c = p ? cleanValue(raw, p, root) : raw
    if (isEmpty(c) && !required.has(k)) continue
    out[k] = c
  }
  return out
}

/** Messages by the dotted path of a field, such as "repo.branch" or "steps.0.name". */
export type SchemaErrors = Record<string, string>

export const joinPath = (path: string, key: string | number): string => (path ? `${path}.${key}` : String(key))

/** checkValue finds what is plainly missing or out of range, before asking the server. It does not replace the server's validation. */
export function checkValue(v: unknown, schema: Schema, path = '', root: Schema = schema): SchemaErrors {
  const s = resolveSchema(schema, v, root)
  const kind = kindOf(s)
  const errors: SchemaErrors = {}
  if (kind === 'object') {
    const obj = isObject(v) ? v : {}
    for (const k of s.required ?? []) {
      const p = s.properties?.[k]
      // A required object is reported by its own fields.
      if (isEmpty(obj[k]) && !(p && kindOf(resolveSchema(p, obj[k], root)) === 'object')) errors[joinPath(path, k)] = 'Required'
    }
    for (const [k, p] of Object.entries(s.properties ?? {})) {
      const at = joinPath(path, k)
      const wanted = s.required?.includes(k)
      if ((obj[k] === undefined && !wanted) || errors[at]) continue
      Object.assign(errors, checkValue(obj[k], p, at, root))
    }
    return errors
  }
  if (v === undefined || v === '') return errors
  const fail = (m: string) => ({ [path]: m })
  if ((kind === 'number' || kind === 'integer') && typeof v === 'number') {
    if (kind === 'integer' && !Number.isInteger(v)) return fail('Must be a whole number')
    if (s.minimum !== undefined && v < s.minimum) return fail(`At least ${s.minimum}`)
    if (s.maximum !== undefined && v > s.maximum) return fail(`At most ${s.maximum}`)
  }
  if ((kind === 'string' || kind === 'text' || kind === 'secret') && typeof v === 'string') {
    if (s.minLength !== undefined && v.length < s.minLength) return fail(`At least ${s.minLength} characters`)
    if (s.maxLength !== undefined && v.length > s.maxLength) return fail(`At most ${s.maxLength} characters`)
    if ((s.format === 'uri' || s.format === 'url') && !/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(v)) return fail('Must be an address such as https://example.com/')
    if (s.format === 'email' && !/^[^\s@]+@[^\s@]+$/.test(v)) return fail('Must be an email address')
    if (s.pattern && !safeTest(s.pattern, v)) return fail(`Must match ${s.pattern}`)
  }
  if (Array.isArray(v)) {
    if (s.minItems !== undefined && v.length < s.minItems) return fail(`At least ${s.minItems}`)
    if (s.maxItems !== undefined && v.length > s.maxItems) return fail(`At most ${s.maxItems}`)
    if (s.uniqueItems && new Set(v.map((x) => JSON.stringify(x))).size < v.length) return fail('Every entry may appear once')
    if (kind === 'objects') v.forEach((x, i) => Object.assign(errors, checkValue(x, s.items!, joinPath(path, i), root)))
    if (kind === 'list' && v.some((x) => typeof x === 'number' && Number.isNaN(x))) return fail('Only numbers')
  }
  return errors
}

/** fieldPath turns a server's error field, such as "body.input.repo.branch" or "input/repo/0", into a form path. `prefix` is where the value sits in the request. */
export function fieldPath(field: string, prefix = ''): string {
  const p = field.replace(/^body[./]/, '').replace(/\[(\d+)\]/g, '.$1').replace(/^\//, '').replaceAll('/', '.')
  return prefix && (p === prefix || p.startsWith(`${prefix}.`)) ? p.slice(prefix.length + 1) : p
}

/** schemaLabel is the title of a property, or its name made readable. */
export function schemaLabel(key: string, s: Schema): string {
  if (s.title) return s.title
  const words = key.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}
