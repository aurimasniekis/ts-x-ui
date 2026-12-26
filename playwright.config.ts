import path from 'node:path'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'line',
  // Text is drawn differently on each system, so each has its own pictures.
  snapshotPathTemplate: '{testDir}/pictures/{platform}/{arg}{ext}',
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled' } },
  timeout: 20_000,
  use: { timezoneId: 'UTC', locale: 'en-GB', actionTimeout: 5_000, navigationTimeout: 10_000, baseURL: 'http://127.0.0.1:4180', viewport: { width: 1280, height: 860 }, contextOptions: { reducedMotion: 'reduce' }, trace: 'retain-on-failure' },
  webServer: { command: 'vite build && vite preview --port 4180 --strictPort --host 127.0.0.1', cwd: 'playground', env: { PATH: `${path.resolve('node_modules/.bin')}:${process.env.PATH}` }, url: 'http://127.0.0.1:4180', reuseExistingServer: !process.env.CI, timeout: 60_000 },
})
