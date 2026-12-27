// Builds a small application with createSPAConfig and a service worker, and
// looks at what the worker keeps for later. A build also succeeds when the
// worker finds no files, and then the application no longer opens offline.
// Uses dist, so build first.
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { build } from 'vite'
import { createSPAConfig } from '../dist/vite/index.js'

const keep = process.argv.includes('--keep')
const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'ts-x-ui-pwa-')))
try {
  writeFileSync(path.join(root, 'index.html'), '<!doctype html><html lang="en"><head><title>App</title></head><body><h1>App</h1><script type="module" src="/main.js"></script></body></html>')
  writeFileSync(path.join(root, 'main.js'), "import './style.css'\ndocument.body.dataset.ready = 'yes'\n")
  writeFileSync(path.join(root, 'style.css'), 'h1 { margin: 0 }\n')
  // The patterns are left as vite-plugin-pwa has them.
  const config = await createSPAConfig({ router: false, outDir: path.join(root, 'dist'), pwa: {} })
  await build({ ...config, root, configFile: false, logLevel: 'warn' })

  const worker = readFileSync(path.join(root, 'dist/sw.js'), 'utf8')
  const files = [...worker.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1])
  const missing = ['html', 'js', 'css'].filter((type) => !files.some((f) => f.endsWith(`.${type}`)))
  if (missing.length) throw new Error(`the service worker keeps no ${missing.join(', ')} file, only: ${files.join(', ') || 'nothing'}`)
  console.log(`The service worker keeps ${files.length} files of a build.`)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally {
  if (keep) console.log('kept', root)
  else rmSync(root, { recursive: true, force: true })
}
