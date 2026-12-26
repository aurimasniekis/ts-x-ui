// Builds dist: one JavaScript module and declaration per source file, so that
// bundlers keep only what is imported, plus the stylesheets.
import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(root)
const run = promisify(execFile)
const bin = (n) => path.join('node_modules', '.bin', n)

rmSync('dist', { recursive: true, force: true })
mkdirSync('dist/styles', { recursive: true })
for (const f of ['tokens.css', 'tailwind.css', 'fonts.css']) cpSync(`src/styles/${f}`, `dist/styles/${f}`)
const { palette } = await import('../src/theme/palette.ts')
writeFileSync('dist/styles/palette.css', `/* The primitive scales as Tailwind colours (bg-indigo-500 …) and variables. */\n@theme {\n${Object.entries(palette).flatMap(([n, s]) => Object.entries(s).map(([k, v]) => `  --color-${n}-${k}: ${v};`)).join('\n')}\n}\n`)

try {
  await Promise.all([
    run(bin('tsc'), ['-p', 'tsconfig.build.json']),
    run(bin('tailwindcss'), ['-i', 'src/styles/styles.css', '-o', 'dist/styles/styles.css', '--minify']),
  ])
} catch (e) {
  console.error(e.stdout || e.stderr || e)
  process.exit(1)
}

// The exports follow the folders of src; every folder with an index is an entry.
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const entry = (dir) => ({ types: `./dist/${dir}index.d.ts`, default: `./dist/${dir}index.js` })
const exports = { '.': entry('') }
for (const d of readdirSync('src', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort())
  if (existsSync(`src/${d}/index.ts`) || existsSync(`src/${d}/index.tsx`)) exports[`./${d}`] = entry(`${d}/`)
for (const css of ['styles', 'tailwind', 'tokens', 'fonts', 'palette']) exports[`./${css}.css`] = `./dist/styles/${css}.css`
Object.assign(exports, { './eslint': './tooling/eslint/index.js', './tsconfig/*.json': './tooling/tsconfig/*.json', './package.json': './package.json' })
if (JSON.stringify(pkg.exports) !== JSON.stringify(exports)) {
  pkg.exports = exports
  writeFileSync('package.json', JSON.stringify(pkg, null, 2) + '\n')
  console.log('package.json: exports updated')
}
