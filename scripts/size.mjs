// Measures what applications of different kinds download, against dist (run the
// build first). Prints a table and checks that small imports stay small.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')
const tmp = path.join(root, 'node_modules', '.cache')
mkdirSync(tmp, { recursive: true })
const dir = mkdtempSync(path.join(tmp, 'size-'))
const L = '@aurimasniekis/ts-x-ui'
const use = (imports) => imports.map(([names, from], i) => `import { ${names.map((n) => `${n} as ${n}_${i}`).join(', ')} } from '${L}${from}'\nconsole.log(${names.map((n) => `${n}_${i}`).join(', ')})`).join('\n')

const minimal = [[['createApplication'], '/application'], [['Button', 'Card', 'Dialog', 'Field', 'Input'], ''], [['createClient'], '/api']]
const standard = [...minimal, [['AppShell', 'Page'], '/layouts'], [['AuthProvider', 'LoginPage', 'AuthGuard', 'UserMenu', 'SecurityPage'], '/auth'], [['SettingsLayout', 'SectionForm'], '/settings'], [['RealtimeProvider'], '/realtime'], [['RouterNavigation'], '/router']]
const crud = [...standard, [['DataTable'], '/tables'], [['useAppForm', 'SchemaForm'], '/forms'], [['UsersPage'], '/users'], [['AuditPage'], '/audit']]
const cases = {
  'Button only': [[['Button'], '']],
  'Minimal application': minimal,
  'Authenticated application': standard,
  'CRUD application': crud,
  'Dashboard application': [...standard, [['TimeChart'], '/charts-time'], [['BarChart', 'Sparkline'], '/charts']],
  'Calendar only': [[['Calendar', 'useCalendar'], '/calendar']],
  'Everything': [...crud, [['TimeChart'], '/charts-time'], [['BarChart', 'Sparkline', 'Heatmap'], '/charts'], [['Combobox', 'SecretInput'], '/inputs'], [['CodeEditor'], '/editor'], [['Markdown'], '/markdown'], [['WebhooksPage'], '/webhooks'], [['McpPage'], '/mcp'], [['PulsePage'], '/pulse'], [['TerraLinkPage'], '/terralink'], [['StoragePage'], '/storage'], [['JobsPage'], '/jobs'], [['CredentialList'], '/credentials'], [['JSONViewer'], '/technical'], [['Calendar', 'useCalendar', 'TimelineView'], '/calendar'], [['TerminalPlayer', 'LiveTerminal'], '/terminal'], [['ActivityFeed'], '/feed'], [['Board', 'SortableList'], '/board']],
}
// What a kind of application must not contain, by module path.
const never = {
  'Button only': /tanstack|cmdk|uplot|codemirror|sonner|react-markdown|qrcode|ghostty|dnd-kit/,
  'Minimal application': /react-router|react-table|react-form|uplot|codemirror|react-markdown|qrcode|cmdk|ghostty|dnd-kit/,
  'Authenticated application': /react-table|uplot|codemirror|react-markdown|ghostty|dnd-kit/,
  'CRUD application': /uplot|react-markdown|ghostty|dnd-kit/,
  'Dashboard application': /codemirror|react-markdown|ghostty|dnd-kit/,
  'Calendar only': /calendar\/timeline|react-router|uplot|codemirror|react-markdown|ghostty|dnd-kit/,
}

const measure = async ([name, imports], i) => {
  const entry = path.join(dir, `case${i}.js`)
  writeFileSync(entry, use(imports))
  const out = await build({
    root: dir,
    configFile: false,
    logLevel: 'error',
    resolve: { alias: [{ find: /^@aurimasniekis\/ts-x-ui$/, replacement: `${root}/dist/index.js` }, { find: /^@aurimasniekis\/ts-x-ui\/(.*)$/, replacement: `${root}/dist/$1/index.js` }] },
    define: { 'process.env.NODE_ENV': '"production"' },
    build: { write: false, rollupOptions: { input: entry, preserveEntrySignatures: false }, modulePreload: false },
  })
  const chunks = out.output.filter((o) => o.type === 'chunk')
  const entryChunk = chunks.find((c) => c.isEntry)
  const first = new Set()
  const walk = (c) => {
    if (!c || first.has(c)) return
    first.add(c)
    c.imports.forEach((f) => walk(chunks.find((x) => x.fileName === f)))
  }
  walk(entryChunk)
  const kb = (list) => +(list.reduce((n, c) => n + gzipSync(c.code).length, 0) / 1024).toFixed(1)
  const modules = [...first].flatMap((c) => Object.entries(c.modules).filter(([, m]) => m.renderedLength > 0).map(([id]) => id))
  const bad = never[name] ? [...new Set(modules.map((m) => never[name].exec(m.split('node_modules/').pop())?.[0]).filter(Boolean))] : []
  const own = [...first].flatMap((c) => Object.entries(c.modules)).filter(([id]) => id.startsWith(`${root}/dist/`)).reduce((n, [, m]) => n + m.renderedLength, 0)
  return { Application: name, 'First load (gzip kB)': kb([...first]), 'Loaded later (gzip kB)': kb(chunks.filter((c) => !first.has(c))), 'Library code (kB, unminified)': Math.round(own / 1024), Unwanted: bad.join(' ') || '–' }
}
try {
  const rows = await Promise.all(Object.entries(cases).map(measure))
  console.log(`| ${Object.keys(rows[0]).join(' | ')} |\n|${Object.keys(rows[0]).map(() => ' --- |').join('')}`)
  for (const r of rows) console.log(`| ${Object.values(r).join(' | ')} |`)
  if (rows.some((r) => r.Unwanted !== '–')) {
    console.error('\nA kind of application loads code it does not use.')
    process.exitCode = 1
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
