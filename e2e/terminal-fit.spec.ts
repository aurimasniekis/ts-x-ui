import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

/** The font is fitted a frame after the columns change: this is the canvas once nothing moves any more. */
const fitted = (page: Page) =>
  page.getByRole('region', { name: 'Screen' }).evaluate(async (box) => {
    for (let i = 0; i < 10; i++) await new Promise((done) => requestAnimationFrame(done))
    const style = getComputedStyle(box)
    const canvas = box.querySelector('canvas')!
    const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    return { room, width: canvas.getBoundingClientRect().width }
  })

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`a terminal fits its box after its columns change, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await page.goto('/screens/terminal-fit')
    await expect(page.locator('canvas')).toBeVisible()
    const before = await fitted(page)
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Change the columns' }).click()
      const wide = await fitted(page)
      expect(wide.width).toBeLessThanOrEqual(wide.room)
      // And no smaller than it has to be: the next font size would not fit.
      expect(wide.width).toBeGreaterThan(wide.room - 132 - 1)
      await page.getByRole('button', { name: 'Change the columns' }).click()
      expect(await fitted(page)).toEqual(before)
    }
  })
}
