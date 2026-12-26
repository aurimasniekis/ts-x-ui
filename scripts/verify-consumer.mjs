// Packs the library, installs the tarball into a new application outside the
// repository, and there typechecks, builds and opens it in a browser. This
// finds missing exports, types, stylesheets, peers and copies of React that
// the playground, which uses the sources, cannot.
import { execFile, spawn } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { chromium } from '@playwright/test'

const run = promisify(execFile)
const root = path.resolve(import.meta.dirname, '..')
const keep = process.argv.includes('--keep')
const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ts-x-ui-consumer-')))
const sh = async (cmd, args, cwd = dir) => {
  try {
    return (await run(cmd, args, { cwd, maxBuffer: 1e8 })).stdout
  } catch (e) {
    throw new Error(`${cmd} ${args.join(' ')} failed\n${e.stdout}\n${e.stderr}`, { cause: e })
  }
}
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
let preview
try {
  cpSync(path.join(root, 'test/consumer'), dir, { recursive: true })
  await sh('pnpm', ['pack', '--pack-destination', dir], root)
  const tarball = readdirSync(dir).find((f) => f.endsWith('.tgz'))
  const dev = (names) => Object.fromEntries(names.map((n) => [n, pkg.devDependencies[n]]))
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'consumer',
      private: true,
      type: 'module',
      dependencies: { [pkg.name]: `file:./${tarball}`, ...dev(['react', 'react-dom', '@tanstack/react-query', '@tanstack/react-router', '@tanstack/react-form', '@tanstack/react-table', '@tanstack/react-virtual']), 'lucide-react': pkg.dependencies['lucide-react'] },
      devDependencies: dev(['@tanstack/router-plugin', '@vitejs/plugin-react', '@tailwindcss/vite', 'tailwindcss', 'typescript', 'vite', '@types/react', '@types/react-dom', '@types/node', 'eslint', '@eslint/js', 'typescript-eslint', 'eslint-plugin-react-hooks', 'eslint-plugin-jsx-a11y', 'globals']),
    }),
  )
  writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - .\n')
  await sh('pnpm', ['install', '--prefer-offline', '--ignore-scripts'])
  console.log('installed', tarball)
  await sh('pnpm', ['exec', 'vite', 'build']) // also writes the route tree the types need
  console.log('built')
  await Promise.all([sh('pnpm', ['exec', 'tsc', '--noEmit']).then(() => console.log('typechecked')), sh('pnpm', ['exec', 'eslint', '.']).then(() => console.log('linted'))])
  const copies = readdirSync(path.join(dir, 'node_modules/.pnpm')).filter((d) => /^(react|react-dom)@/.test(d))
  if (copies.length !== 2) throw new Error(`more than one copy of React: ${copies.join(', ')}`)

  preview = spawn(path.join(dir, 'node_modules/.bin/vite'), ['preview', '--port', '4199', '--strictPort', '--host', '127.0.0.1'], { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('the preview server did not start')), 15_000)
    preview.stdout.on('data', (d) => /4199/.test(String(d)) && (clearTimeout(t), resolve()))
    preview.on('exit', (c) => reject(new Error(`the preview server ended with ${c}`)))
  })
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto('http://127.0.0.1:4199/')
    await page.getByRole('heading', { level: 1, name: 'Consumer' }).waitFor()
    const accent = await page.getByRole('button', { name: 'Primary' }).evaluate((b) => globalThis.getComputedStyle(b).backgroundColor)
    if (/rgba\(0, 0, 0, 0\)|transparent/.test(accent)) throw new Error('the primary button has no colour: the stylesheet was not applied')
    await page.getByRole('link', { name: 'Table' }).first().click()
    await page.getByRole('table').waitFor()
    await page.screenshot({ path: path.join(root, 'test-results', 'consumer.png') })
    if (errors.length) throw new Error(`errors in the browser:\n${errors.join('\n')}`)
    console.log('opened in a browser, button colour', accent)
  } finally {
    await browser.close()
  }
  console.log('The packed library works in a new application.')
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  preview?.kill()
  if (keep) console.log('kept', dir)
  else rmSync(dir, { recursive: true, force: true })
}
