import AxeBuilder from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'

/** Every test fails on an error in the console or an uncaught exception. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      // Relative times and previews of schedules must not change from day to day.
      await page.clock.setFixedTime('2026-01-06T09:30:00Z')
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await use()
      expect(errors, 'errors in the browser').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

/** noViolations checks accessibility. Colours in the middle of a transition are not the page's colours, so it looks again before it fails. */
export async function noViolations(page: Page) {
  const violations = async () => {
    const found = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    return found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary ?? ''}`).join('\n   ')}`)
  }
  await expect.poll(violations, { timeout: 5000 }).toEqual([])
}

export const setMode = (page: Page, mode: 'dark' | 'light') => page.addInitScript((m) => localStorage.setItem('ts-x-ui.theme', JSON.stringify({ mode: m })), mode)

/** No control sticks out of the card it is in. A picture of the stage does not show that for what is beside it. */
export async function controlsInside(page: Page) {
  // The shell needs a moment to change its layout after the window has another width.
  const outside = () => page.evaluate(() =>
    [...document.querySelectorAll('main :is(button, input, select, textarea, [role=switch], [role=combobox])')].flatMap((el) => {
      const card = el.closest('.bg-card')
      const a = el.getBoundingClientRect()
      const b = card?.getBoundingClientRect()
      // What scrolls inside its card, and what is only for assistive technology, may be anywhere.
      let clipped = a.width <= 1
      for (let p = el.parentElement; p && p !== card; p = p.parentElement) clipped ||= getComputedStyle(p).overflowX !== 'visible'
      return b && !clipped && (a.right > b.right + 1 || a.left < b.left - 1) ? [el.outerHTML.slice(0, 160)] : []
    }),
  )
  await expect.poll(outside, { message: 'controls outside their card', timeout: 2000 }).toEqual([])
}
