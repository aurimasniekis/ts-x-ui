// The browser tests in one fixed Linux environment, the official Playwright image
// of the version in package.json. CI and contributors run this, so the pictures
// in e2e/pictures/linux are made and compared with the same browser and fonts.
// Arguments go to `playwright test`. It needs Docker.
//
// The checkout is copied into the container instead of mounted: node_modules of
// the host may be for another system, and nothing comes back owned by root.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const image = `mcr.microsoft.com/playwright:v${pkg.devDependencies['@playwright/test']}-noble`
const args = process.argv.slice(2)
const update = args.some((a) => /^(-u|--update-snapshots)/.test(a))
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim()

// The image has no pnpm.
const run = `npx --yes ${pkg.packageManager} install --frozen-lockfile && exec xvfb-run -a node_modules/.bin/playwright test "$@"`
const staging = mkdtempSync(path.join(os.tmpdir(), 'ts-x-ui-e2e-'))
// Ctrl-C ends the tests in the container; this script stays to remove it.
process.on('SIGINT', () => {})
let container
try {
  const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })
  for (const file of files.split('\0')) if (file && existsSync(path.join(root, file))) cpSync(path.join(root, file), path.join(staging, file))

  // One architecture everywhere: ARM draws some pixels differently.
  container = docker('create', '--platform', 'linux/amd64', '--init', '--shm-size=1g', '--env', 'CI', '--env', 'E2E_DISPLAY=1', '--workdir', '/work', image, 'sh', '-c', run, 'e2e', ...args)
  docker('cp', `${staging}/.`, `${container}:/work`)
  process.exitCode = spawnSync('docker', ['start', '--attach', container], { stdio: 'inherit' }).status ?? 1

  const fetch = (from, to) => {
    // There is nothing to fetch when the run ended before writing it.
    spawnSync('docker', ['cp', `${container}:/work/${from}`, path.join(root, to)], { stdio: 'ignore' })
  }
  rmSync(path.join(root, 'test-results'), { recursive: true, force: true })
  fetch('test-results', 'test-results')
  if (update) fetch('e2e/pictures/linux/.', 'e2e/pictures/linux')
} finally {
  if (container) docker('rm', '--force', container)
  rmSync(staging, { recursive: true, force: true })
}
