import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import type { Plugin } from 'vite'
import type { CodePart } from './src/code'

/*
 * The code shown beside an example is cut out of the file that runs it, so the
 * two cannot differ. What only the playground has is resolved: `UI.Button` is
 * written as Button, helpers and data of other files are written out, and only
 * the imports that are used stay.
 */

const src = path.join(import.meta.dirname, 'src')

interface Import {
  module: string
  kind: 'default' | 'namespace' | 'named'
  name: string
  type?: boolean
}
interface Source {
  file: string
  ast: ts.SourceFile
  imports: Map<string, Import>
  /** Top-level statements by the names they declare. */
  statements: Map<string, ts.Statement>
}

function read(file: string): Source {
  const ast = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imports: Source['imports'] = new Map()
  const statements: Source['statements'] = new Map()
  for (const s of ast.statements) {
    if (ts.isImportDeclaration(s) && s.importClause) {
      const module = (s.moduleSpecifier as ts.StringLiteral).text
      const { name, namedBindings: b, phaseModifier } = s.importClause
      const type = phaseModifier === ts.SyntaxKind.TypeKeyword
      if (name) imports.set(name.text, { module, kind: 'default', name: name.text, type })
      if (b && ts.isNamespaceImport(b)) imports.set(b.name.text, { module, kind: 'namespace', name: b.name.text, type })
      if (b && ts.isNamedImports(b)) for (const e of b.elements) imports.set(e.name.text, { module, kind: 'named', name: (e.propertyName ?? e.name).text, type: type || e.isTypeOnly })
    } else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) for (const n of names(d.name)) statements.set(n, s)
    else if ((ts.isFunctionDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name) statements.set(s.name.text, s)
  }
  return { file, ast, imports, statements }
}

const names = (b: ts.BindingName): string[] => (ts.isIdentifier(b) ? [b.text] : b.elements.flatMap((e) => (ts.isOmittedExpression(e) ? [] : names(e.name))))

/** The function or block that declares a name around a node, if it is not the file. */
function scopeOf(id: ts.Identifier): ts.Node | undefined {
  for (let n: ts.Node = id.parent; !ts.isSourceFile(n); n = n.parent) {
    if (ts.isFunctionLike(n) && (n.parameters.some((p) => names(p.name).includes(id.text)) || (ts.isFunctionExpression(n) && n.name?.text === id.text))) return n
    if (ts.isBlock(n) && n.statements.some((s) => (ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => names(d.name).includes(id.text))) || (ts.isFunctionDeclaration(s) && s.name?.text === id.text))) return n
    if ((ts.isForOfStatement(n) || ts.isForStatement(n)) && n.initializer && ts.isVariableDeclarationList(n.initializer) && n.initializer.declarations.some((d) => names(d.name).includes(id.text))) return n
  }
  return undefined
}

/** Whether an identifier stands for a value or type, and is not the name of a property or a declaration. */
function isReference(id: ts.Identifier) {
  const p = id.parent
  if (ts.isPropertyAccessExpression(p)) return p.expression === id
  if (ts.isQualifiedName(p)) return p.left === id
  if (ts.isJsxAttribute(p) || ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isBindingElement(p) || ts.isParameter(p) || ts.isVariableDeclaration(p) || ts.isFunctionLike(p) || ts.isInterfaceDeclaration(p) || ts.isTypeAliasDeclaration(p)) return 'name' in p && p.name !== id && !('propertyName' in p && p.propertyName === id)
  return !(ts.isJsxOpeningLikeElement(p) || ts.isJsxClosingElement(p)) || /^[A-Z]/.test(id.text)
}

class Example {
  private imports = new Map<string, Map<string, Import>>()
  private functions: CodePart[][] = []
  private values: CodePart[][] = []
  private done = new Set<ts.Node>()
  constructor(private files: (file: string) => Source) {}

  private use(as: string, i: Import) {
    const of = this.imports.get(i.module) ?? new Map<string, Import>()
    this.imports.set(i.module, of)
    const old = of.get(as)
    of.set(as, { ...i, type: i.type && (old?.type ?? true) })
  }

  /** Brings in what a name of a file stands for: an import, or a declaration with all that it needs. */
  private need(name: string, from: Source) {
    const i = from.imports.get(name)
    if (i) {
      if (!i.module.startsWith('.')) return this.use(name, i)
      const base = path.resolve(path.dirname(from.file), i.module)
      const file = [`${base}.ts`, `${base}.tsx`].find(existsSync)
      if (!file) throw new Error(`${from.file}: cannot find ${i.module}`)
      const other = this.files(file)
      this.need(i.name, other)
      // What a file does when it is loaded belongs to it, such as telling where a file is served.
      for (const s of other.ast.statements) if (ts.isExpressionStatement(s)) this.declare(s, other)
      return
    }
    const s = from.statements.get(name)
    if (!s) return // a global
    const d = ts.isVariableStatement(s) ? s.declarationList.declarations[0]! : undefined
    const whole = d && ts.isObjectBindingPattern(d.name) && d.initializer && ts.isIdentifier(d.initializer) ? from.imports.get(d.initializer.text) : undefined
    if (whole?.kind === 'namespace') this.use(name, { module: whole.module, kind: 'named', name })
    else this.declare(s, from)
  }

  private declare(s: ts.Statement, from: Source) {
    if (this.done.has(s)) return
    this.done.add(s)
    const exported = ts.canHaveModifiers(s) ? ts.getModifiers(s)?.find((m) => m.kind === ts.SyntaxKind.ExportKeyword) : undefined
    const parts = this.cut(s, from)
    if (exported) parts[0] = (parts[0] as string).replace(/^((?:\/\*\*[^]*?\*\/\s*)?)export /, '$1')
    // Functions may stand below what uses them, so the example comes first. Values have to keep their order.
    if (ts.isFunctionDeclaration(s)) this.functions.unshift(parts)
    else this.values.push(parts)
  }

  /** The code of a node, with its references resolved and the controls of `render` replaced. */
  private cut(node: ts.Node, from: Source, render?: ts.FunctionLikeDeclaration, controls: readonly string[] = []): CodePart[] {
    const text = from.ast.text
    const pattern = render?.parameters[0]?.name
    const bound = pattern && ts.isObjectBindingPattern(pattern) ? pattern.elements : undefined
    const rest = bound?.find((e) => e.dotDotDotToken)?.name.getText()
    const others = controls.filter((c) => !bound?.some((e) => e.name.getText() === c))
    const control = (n: ts.Expression | undefined): string | undefined => {
      if (n && (ts.isAsExpression(n) || ts.isParenthesizedExpression(n))) return control(n.expression)
      return n && ts.isIdentifier(n) && render && isReference(n) && scopeOf(n) === render ? n.text : undefined
    }
    const walk = (n: ts.Node, start = n.getStart(from.ast, true)): CodePart[] => {
      const out: CodePart[] = []
      let at = start
      const replace = (a: number, b: number, ...parts: CodePart[]) => {
        out.push(text.slice(at, a), ...parts)
        at = b
      }
      const visit = (c: ts.Node): void => {
        if (ts.isJsxAttribute(c) && c.initializer && ts.isJsxExpression(c.initializer) && c.initializer.expression) {
          const e = c.initializer.expression
          const name = c.name.getText()
          if (control(e) || choice(e)) {
            const pre = text.slice(c.pos, c.getStart())
            // A key of a control only starts the example over.
            return name === 'key' ? replace(c.pos, c.end) : replace(c.pos, c.end, { attr: name, pre, is: walk(e) })
          }
        }
        if (ts.isJsxSpreadAttribute(c) && rest && c.expression.getText() === rest) return replace(c.pos, c.end, { attrs: others, pre: text.slice(c.pos, c.getStart()) })
        if (ts.isJsxExpression(c) && !ts.isJsxAttribute(c.parent) && control(c.expression)) return replace(c.getStart(), c.end, { text: control(c.expression)! })
        if (ts.isExpression(c)) {
          const v = control(c)
          if (v) return replace(c.getStart(), c.end, { value: v })
          const ch = choice(c)
          if (ch) return replace(c.getStart(), c.end, ch)
        }
        if (ts.isShorthandPropertyAssignment(c) && render && scopeOf(c.name) === render) return replace(c.getStart(), c.end, `${c.name.text}: `, { value: c.name.text })
        if (ts.isIdentifier(c) && isReference(c) && !scopeOf(c)) {
          const i = from.imports.get(c.text)
          const p = c.parent
          const member = ts.isPropertyAccessExpression(p) ? p.name : ts.isQualifiedName(p) ? p.right : undefined
          if (i?.kind === 'namespace' && i.module !== 'react' && member) {
            this.use(member.text, { module: i.module, kind: 'named', name: member.text, type: ts.isQualifiedName(p) })
            return replace(c.getStart(), member.getStart())
          }
          this.need(c.text, from)
        }
        ts.forEachChild(c, visit)
      }
      const choice = (e: ts.Expression): CodePart | undefined => {
        if (ts.isConditionalExpression(e) && control(e.condition)) return { if: control(e.condition)!, then: walk(e.whenTrue), else: walk(e.whenFalse) }
        if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && control(e.left)) return { if: control(e.left)!, then: walk(e.right), else: ['false'] }
        return undefined
      }
      visit(n)
      out.push(text.slice(at, n.end))
      return out.filter((p) => p !== '')
    }
    return walk(node)
  }

  /** The whole code: imports, the example, and what it needs. */
  write(fn: ts.FunctionLikeDeclaration, from: Source, controls: readonly string[]): CodePart[] {
    const body = fn.body!
    const name = fn.name?.getText() ?? 'Example'
    let own: CodePart[]
    if (ts.isBlock(body)) own = [`export function ${name}() `, ...indent(this.cut(body, from, fn, controls), from, body, 0)]
    else {
      const e = ts.isParenthesizedExpression(body) ? body.expression : body
      const long = e.getText().includes('\n')
      own = [`export function ${name}() {\n  return ${long ? '(\n    ' : ''}`, ...indent(this.cut(e, from, fn, controls), from, e, long ? 4 : 2), long ? '\n  )\n}' : '\n}']
    }
    for (const s of from.ast.statements)
      if (ts.isModuleDeclaration(s) && s.body && ts.isModuleBlock(s.body)) {
        // Values an example added to the types of the library.
        const added = s.body.statements.flatMap((i) => (ts.isInterfaceDeclaration(i) ? i.members.map((m) => m.name!.getText()) : []))
        if (added.some((a) => fn.getText().includes(`"${a}"`))) this.declare(s, from)
      }
    const lines = [...this.imports].sort(([a], [b]) => Number(b === 'react') - Number(a === 'react') || a.localeCompare(b)).flatMap(([module, of]) => {
      const all = [...of].sort(([a], [b]) => a.localeCompare(b))
      const named = all.filter(([, i]) => i.kind === 'named').map(([as, i]) => (i.type ? 'type ' : '') + (as === i.name ? as : `${i.name} as ${as}`))
      return [...all.filter(([, i]) => i.kind !== 'named').map(([as, i]) => `import ${i.kind === 'namespace' ? '* as ' : ''}${as} from '${module}'`), ...(named.length ? [`import { ${named.join(', ')} } from '${module}'`] : [])]
    })
    return merge([lines.join('\n'), '\n\n', ...own, ...[...this.functions, ...this.values].flatMap((d) => ['\n\n', ...d]), '\n'])
  }
}

const lineIndent = (from: Source, pos: number) => /^ */.exec(from.ast.text.slice(from.ast.text.lastIndexOf('\n', pos - 1) + 1))![0].length

/** Moves the lines after the first so that the last one is indented by `to`. */
function indent(parts: CodePart[], from: Source, node: ts.Node, to: number): CodePart[] {
  const by = to - lineIndent(from, node.end)
  const move = (s: string) => s.replace(/\n( +)/g, (_, i: string) => `\n${' '.repeat(Math.max(0, i.length + by))}`)
  const each = (p: CodePart): CodePart =>
    typeof p === 'string' ? move(p) : 'attr' in p ? { ...p, pre: move(p.pre), is: p.is.map(each) } : 'attrs' in p ? { ...p, pre: move(p.pre) } : 'if' in p ? { ...p, then: p.then.map(each), else: p.else.map(each) } : p
  return parts.map(each)
}
const merge = (parts: CodePart[]) =>
  parts.reduce<CodePart[]>((out, p) => {
    const last = out.at(-1)
    if (typeof p === 'string' && typeof last === 'string') out[out.length - 1] = last + p
    else out.push(p)
    return out
  }, [])

const property = (o: ts.ObjectLiteralExpression, name: string) => o.properties.find((p) => p.name?.getText() === name)
const valueOf = (p: ts.ObjectLiteralElementLike | undefined) => (p && ts.isPropertyAssignment(p) ? p.initializer : undefined)

/** The code of every story by its id, and of every scenario by the name of its component. */
export function exampleCode() {
  const read_ = new Map<string, Source>()
  const files = (file: string) => {
    if (!read_.has(file)) read_.set(file, read(file))
    return read_.get(file)!
  }
  const out: Record<string, CodePart[]> = {}
  for (const f of readdirSync(path.join(src, 'stories')).filter((f) => f.endsWith('.tsx'))) {
    const s = files(path.join(src, 'stories', f))
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && n.expression.getText() === 'story' && n.arguments[0] && ts.isObjectLiteralExpression(n.arguments[0])) {
        const o = n.arguments[0]
        const controls = valueOf(property(o, 'controls'))
        const render = valueOf(property(o, 'render'))
        if (render && (ts.isArrowFunction(render) || ts.isFunctionExpression(render))) out[(valueOf(property(o, 'id')) as ts.StringLiteral).text] = new Example(files).write(render, s, controls && ts.isObjectLiteralExpression(controls) ? controls.properties.map((c) => c.name!.getText()) : [])
      } else ts.forEachChild(n, visit)
    }
    visit(s.ast)
  }
  const s = files(path.join(src, 'routes/scenarios.tsx'))
  for (const [, name] of s.ast.text.matchAll(/ code="(\w+)"/g)) out[name!] = new Example(files).write(s.statements.get(name!) as ts.FunctionDeclaration, s, [])
  return { code: out, files: [...read_.keys()] }
}

const ID = 'virtual:example-code'

export function exampleCodePlugin(): Plugin {
  return {
    name: 'example-code',
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load(id) {
      if (id !== `\0${ID}`) return
      const { code, files } = exampleCode()
      files.forEach((f) => this.addWatchFile(f))
      return `export default ${JSON.stringify(code)}`
    },
  }
}
