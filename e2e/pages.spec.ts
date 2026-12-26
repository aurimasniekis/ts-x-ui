import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'

// The playground as GitHub Pages serves it: below the repository's name, with
// 404.html for every address that is not a file.
const base = '/ts-x-ui'
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
let dir: string
let server: Server
let site: string

test.describe.configure({ mode: 'serial' })

test.beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'playground-'))
  execFileSync(path.resolve('node_modules/.bin/vite'), ['build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { cwd: 'playground', env: { ...process.env, PLAYGROUND_BASE: base } })
  server = createServer((req, res) => {
    const { pathname } = new URL(req.url!, 'http://localhost')
    const file = path.join(dir, pathname === `${base}/` ? 'index.html' : pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : 'outside')
    const found = existsSync(file) && statSync(file).isFile()
    const send = found ? file : path.join(dir, '404.html')
    res.writeHead(found ? 200 : 404, { 'Content-Type': types[path.extname(send)] ?? 'application/octet-stream' }).end(readFileSync(send))
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

test.afterAll(() => {
  server?.close()
  if (dir) rmSync(dir, { recursive: true })
})

test('the playground works below a folder, also when opened at one of its pages', async ({ page }) => {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(e.message))
  // The page itself is a 404 for GitHub Pages; nothing it loads may be one.
  page.on('response', (r) => r.status() >= 400 && r.request().resourceType() !== 'document' && problems.push(r.url()))

  await page.goto(`${site}${base}/`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const links = await page.locator('a[href^="/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))
  expect(links.length).toBeGreaterThan(20)
  expect(links.filter((l) => !l.startsWith(`${base}/`) && l !== base)).toEqual([])

  await page.getByRole('list', { name: 'Actions' }).getByRole('link', { name: 'Button' }).click()
  await expect(page).toHaveURL(`${site}${base}/components/button`)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Button' })).toBeVisible()
  await expect(page.locator('[data-part=navItem][aria-current=page]')).toHaveText('Button')

  await page.goto(`${site}${base}/settings/storage`)
  await expect(page.getByRole('heading', { name: 'Storage', exact: true }).first()).toBeVisible()
  expect(problems).toEqual([])
})
