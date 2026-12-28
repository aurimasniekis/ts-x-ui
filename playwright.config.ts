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
  // scrollbar.spec.ts runs apart, in every engine and with scrollbars that take
  // room. Headless Firefox hides them all, so e2e:linux gives it a display.
  projects: [
    { name: 'chromium', testIgnore: 'scrollbar.spec.ts' },
    { name: 'scrollbars-chromium', testMatch: 'scrollbar.spec.ts', use: { launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } } },
    { name: 'scrollbars-firefox', testMatch: 'scrollbar.spec.ts', use: { browserName: 'firefox', headless: !process.env.E2E_DISPLAY, launchOptions: { firefoxUserPrefs: { 'ui.useOverlayScrollbars': 0 } } } },
    { name: 'scrollbars-webkit', testMatch: 'scrollbar.spec.ts', use: { browserName: 'webkit' } },
    // Engines list some time zones under different names.
    { name: 'zones-firefox', testMatch: 'time-zone-names.spec.ts', use: { browserName: 'firefox' } },
    { name: 'zones-webkit', testMatch: 'time-zone-names.spec.ts', use: { browserName: 'webkit' } },
    // Engines move a scrolled box differently when its rows change height.
    { name: 'density-firefox', testMatch: 'virtual-table-density.spec.ts', use: { browserName: 'firefox' } },
    { name: 'density-webkit', testMatch: 'virtual-table-density.spec.ts', use: { browserName: 'webkit' } },
    // Engines tell about a web font that has loaded in their own way.
    { name: 'terminal-firefox', testMatch: 'terminal-fit.spec.ts', use: { browserName: 'firefox' } },
    { name: 'terminal-webkit', testMatch: 'terminal-fit.spec.ts', use: { browserName: 'webkit' } },
    // Engines tell about scrolls and focus differently.
    { name: 'follow-firefox', testMatch: 'timeline-follow.spec.ts', use: { browserName: 'firefox' } },
    { name: 'follow-webkit', testMatch: 'timeline-follow.spec.ts', use: { browserName: 'webkit' } },
    { name: 'turn-firefox', testMatch: 'timeline-turn.spec.ts', use: { browserName: 'firefox' } },
    { name: 'turn-webkit', testMatch: 'timeline-turn.spec.ts', use: { browserName: 'webkit' } },
    // Engines differ in where a press leaves the focus.
    { name: 'toast-firefox', testMatch: ['toast.spec.ts', 'toast-focus.spec.ts'], use: { browserName: 'firefox' } },
    { name: 'toast-webkit', testMatch: ['toast.spec.ts', 'toast-focus.spec.ts'], use: { browserName: 'webkit' } },
    // Each engine has its own date and time fields.
    { name: 'incomplete-firefox', testMatch: 'incomplete.spec.ts', use: { browserName: 'firefox' } },
    { name: 'incomplete-webkit', testMatch: 'incomplete.spec.ts', use: { browserName: 'webkit' } },
    // Engines scroll to a focused field differently.
    { name: 'reveal-firefox', testMatch: 'reveal.spec.ts', use: { browserName: 'firefox' } },
    { name: 'reveal-webkit', testMatch: 'reveal.spec.ts', use: { browserName: 'webkit' } },
    // Engines differ in whether a button that is pressed takes the focus.
    { name: 'refused-firefox', testMatch: 'refused.spec.ts', use: { browserName: 'firefox' } },
    { name: 'refused-webkit', testMatch: 'refused.spec.ts', use: { browserName: 'webkit' } },
    // Engines differ in what becomes of the focus when its element goes.
    { name: 'failed-load-firefox', testMatch: 'failed-load.spec.ts', use: { browserName: 'firefox' } },
    { name: 'failed-load-webkit', testMatch: 'failed-load.spec.ts', use: { browserName: 'webkit' } },
    { name: 'groups-firefox', testMatch: 'groups.spec.ts', use: { browserName: 'firefox' } },
    { name: 'groups-webkit', testMatch: 'groups.spec.ts', use: { browserName: 'webkit' } },
    { name: 'session-firefox', testMatch: 'session.spec.ts', use: { browserName: 'firefox' } },
    { name: 'session-webkit', testMatch: 'session.spec.ts', use: { browserName: 'webkit' } },
    // WebKit takes a tap on the browser's own clear button of a search field.
    { name: 'field-ends-webkit', testMatch: 'field-ends.spec.ts', use: { browserName: 'webkit' } },
  ],
  webServer: { command: 'vite build && vite preview --port 4180 --strictPort --host 127.0.0.1', cwd: 'playground', env: { PATH: `${path.resolve('node_modules/.bin')}:${process.env.PATH}` }, url: 'http://127.0.0.1:4180', reuseExistingServer: !process.env.CI, timeout: 60_000 },
})
