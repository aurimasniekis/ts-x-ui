/** A piece of an example's code: text, or a place that depends on the controls. */
export type CodePart =
  | string
  /** The value of a control. */
  | { value: string }
  /** The same as text between tags. */
  | { text: string }
  /** An attribute, left out when its value says nothing. `pre` is the space before it. */
  | { attr: string; pre: string; is: CodePart[] }
  /** One attribute for each of the controls. */
  | { attrs: string[]; pre: string }
  | { if: string; then: CodePart[]; else: CodePart[] }

const attribute = (pre: string, name: string, value: string) => {
  if (value === 'undefined' || value === 'false') return ''
  const quoted = /^(["'])([^"'\\{}&]*)\1$/.exec(value)
  return pre + (value === 'true' ? name : quoted ? `${name}="${quoted[2]}"` : `${name}={${value}}`)
}

/** writeCode fills in the values of the controls. */
export function writeCode(parts: readonly CodePart[], values: Record<string, unknown>): string {
  const literal = (name: string) => JSON.stringify(values[name]) ?? 'undefined'
  return parts
    .map((p) => {
      if (typeof p === 'string') return p
      if ('value' in p) return literal(p.value)
      if ('text' in p) return /^[^{}<>&\n]*\S$/.test(String(values[p.text])) ? String(values[p.text]) : `{${literal(p.text)}}`
      if ('attrs' in p) return p.attrs.map((a) => attribute(p.pre, a, literal(a))).join('')
      if ('attr' in p) return attribute(p.pre, p.attr, writeCode(p.is, values))
      return writeCode(values[p.if] ? p.then : p.else, values)
    })
    .join('')
}
