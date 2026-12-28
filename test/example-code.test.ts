import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { exampleCode } from '../playground/example-code'
import { writeCode, type CodePart } from '../playground/src/code'

const { code } = exampleCode()

it('fills in the values of controls', () => {
  const button = (o: object) => writeCode(code.button!, { variant: 'primary', size: 'md', loading: false, disabled: true, label: 'Save', ...o })
  expect(button({})).toContain('<Button variant="primary" size="md" disabled>Save</Button>')
  expect(button({ label: 'a < b' })).toContain('>{"a < b"}</Button>')
  expect(writeCode(code.card!, { variant: 'plain', title: 'T', footer: false })).not.toContain('Run now')
  expect(writeCode(code.card!, { variant: 'plain', title: 'T', footer: true })).toContain('footer={<Button size="sm">Run now</Button>}')
})

it('has nothing of the playground itself', () => {
  for (const [id, parts] of Object.entries(code)) expect(writeCode(parts, defaults[id] ?? {}), id).not.toMatch(/^import .* from '\.|\bUI\.|\bstory\(/m)
})

it('is what the docs show as the complete timeline', () => {
  const docs = readFileSync(path.resolve(import.meta.dirname, '../docs/work.md'), 'utf8')
  expect(docs).toContain(`\`\`\`tsx\n${writeCode(code['timeline-week']!, {}).trimEnd()}\n\`\`\``)
})

/** Controls that an example asks for, with a value that fits. */
const defaults: Record<string, Record<string, unknown>> = {
  button: { variant: 'primary', size: 'md', loading: true, disabled: false, label: 'Save' },
  card: { variant: 'surface', title: 'T', footer: true },
  badge: { dot: true },
  'time-zone': { timeZone: 'Europe/Vilnius', chart: true },
  'time-zone-note': { timeZone: 'Europe/Vilnius' },
  feedback: { tone: 'info', progress: 40 },
  inputs: { error: true, disabled: false, size: 'md' },
  overlays: { size: 'md' },
  table: { density: 'compact', selectable: true, resizable: false, loading: false, failed: true },
  'bar-chart': { layout: 'grouped', orientation: 'vertical' },
  'code-editor': { language: 'yaml', readOnly: false },
  calendar: { mode: 'week', hour12: true, busy: false },
  timeline: { fixed: true, busy: false },
  'timeline-many': { rows: '120' },
  'activity-feed': { live: true, empty: false },
  board: { readOnly: false },
}
const controlsIn = (parts: readonly CodePart[]): string[] => parts.flatMap((p) => (typeof p === 'string' ? [] : 'value' in p ? [p.value] : 'text' in p ? [p.text] : 'attrs' in p ? p.attrs : 'attr' in p ? controlsIn(p.is) : [p.if, ...controlsIn(p.then), ...controlsIn(p.else)]))

it('compiles on its own, every example', { timeout: 90_000 }, () => {
  const root = path.resolve(import.meta.dirname, '..')
  const config = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, root)
  const files = new Map(
    Object.entries(code).map(([id, parts]) => {
      const values = defaults[id] ?? {}
      expect(controlsIn(parts).filter((c) => !(c in values)), `controls of ${id} without a value in this test`).toEqual([])
      return [path.join(root, `playground/src/__example-${id}.tsx`), writeCode(parts, values)]
    }),
  )
  const host = ts.createCompilerHost(config.options)
  const { getSourceFile, fileExists, readFile } = host
  host.fileExists = (f) => files.has(f) || fileExists(f)
  host.readFile = (f) => files.get(f) ?? readFile(f)
  host.getSourceFile = (f, ...o) => (files.has(f) ? ts.createSourceFile(f, files.get(f)!, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX) : getSourceFile(f, ...o))
  const program = ts.createProgram([...files.keys()], { ...config.options, noUnusedLocals: true }, host)
  const problems = [...files.keys()].flatMap((f) => ts.getPreEmitDiagnostics(program, program.getSourceFile(f)).map((d) => `${path.basename(f)}:${ts.getLineAndCharacterOfPosition(d.file!, d.start!).line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 250)}\n    ${d.file!.text.split('\n')[ts.getLineAndCharacterOfPosition(d.file!, d.start!).line]!.slice(0, 200)}`))
  expect(problems.join('\n')).toBe('')
})
