import { describe, expect, it } from 'vitest'
import { codeLanguage, highlightCode, type CodeLanguage } from './highlight.js'

const kinds = (code: string, language: CodeLanguage) => highlightCode(code, language).filter((t) => t.kind).map((t) => `${t.kind} ${t.text}`)

const samples: Record<CodeLanguage, string> = {
  json: '{\n  "a": "x: \\"y\\"",\n  "n": [1, -2.5e3, true, null]\n}',
  yaml: '# note\nhttp:\n  listen: "127.0.0.1:80" # end\n  - name: x\n  on: true',
  hcl: 'resource "tl_x" "a" {\n  # note\n  name    = "Hi ${var.who}"\n  values  = jsonencode({ a = 1 })\n  type = string\n  on = true\n}',
  shell: '# note\ncurl -H "Authorization: Bearer $TOKEN" \\\n  http://a.example/x-y | jq --raw .a',
  http: 'Content-Type: application/json\nX-Id: 1',
  css: '/* a */\n:root {\n  --brand: #0ea5e9;\n  margin: 0 1.5rem;\n}',
  ts: "// a\nimport { x } from 'y'\nexport const t = createTheme({ name: `a`, size: 2 })",
}

describe('highlightCode', () => {
  it.each(Object.entries(samples) as [CodeLanguage, string][])('%s keeps every character, also of unfinished code', (language, code) => {
    for (let n = 0; n <= code.length; n++) expect(highlightCode(code.slice(0, n), language).map((t) => t.text).join('')).toBe(code.slice(0, n))
  })
  it('json tells keys from strings', () => {
    expect(kinds(samples.json, 'json')).toEqual(['property "a"', 'string "x: \\"y\\""', 'property "n"', 'number 1', 'number -2.5e3', 'keyword true', 'keyword null'])
  })
  it('hcl marks blocks, attributes, functions and variables in strings', () => {
    expect(kinds(samples.hcl, 'hcl')).toEqual([
      'keyword resource', 'string "tl_x"', 'string "a"', 'comment # note', 'property name', 'string "Hi ', 'number ${var.who}', 'string "', 'property values', 'link jsonencode', 'property a', 'number 1', 'property type', 'link string', 'property on', 'keyword true',
    ])
  })
  it('shell marks commands, flags and variables, not a continued line', () => {
    expect(kinds(samples.shell, 'shell')).toEqual(['comment # note', 'keyword curl', 'property -H', 'string "Authorization: Bearer ', 'number $TOKEN', 'string "', 'keyword jq', 'property --raw'])
  })
  it('yaml, http, css and ts', () => {
    expect(kinds(samples.yaml, 'yaml')).toEqual(['comment # note', 'property http', 'property listen', 'string "127.0.0.1:80"', 'comment # end', 'property name', 'property on', 'keyword true'])
    expect(kinds(samples.http, 'http')).toEqual(['property Content-Type', 'string  application/json', 'property X-Id', 'string  1'])
    expect(kinds(samples.css, 'css')).toEqual(['comment /* a */', 'property --brand', 'number #0ea5e9', 'property margin', 'number 0', 'number 1.5rem'])
    expect(kinds(samples.ts, 'ts')).toEqual(['comment // a', 'keyword import', 'keyword from', "string 'y'", 'keyword export', 'keyword const', 'link createTheme', 'property name', 'string `a`', 'property size', 'number 2'])
  })
  it('leaves unknown and very long code plain, and finds languages by short names', () => {
    expect(highlightCode('a = 1')).toEqual([{ text: 'a = 1' }])
    expect(highlightCode('1 '.repeat(30_000), 'json')).toHaveLength(1)
    expect([codeLanguage('TF'), codeLanguage('bash'), codeLanguage('json'), codeLanguage('toString'), codeLanguage(undefined)]).toEqual(['hcl', 'shell', 'json', undefined, undefined])
  })
  it('stays fast with hostile input', () => {
    const t = performance.now()
    for (const language of Object.keys(samples) as CodeLanguage[]) for (const s of ['"\\', ' ', '-', '/*', 'a-', '${']) highlightCode(s.repeat(5000), language)
    expect(performance.now() - t).toBeLessThan(1500)
  })
})

it('colours JSX, and leaves apostrophes in its text alone', () => {
  const kinds = Object.fromEntries(highlightCode(`<Card title="x" wide={2}>It's fine</Card>`, 'ts').filter((t) => t.kind).map((t) => [t.text, t.kind]))
  expect(kinds).toEqual({ Card: 'link', title: 'property', '"x"': 'string', wide: 'property', '2': 'number' })
})
