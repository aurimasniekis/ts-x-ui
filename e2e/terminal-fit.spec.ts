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
    const change = () => page.getByRole('button', { name: 'Change the columns' }).click()
    // Once there and back first: the terminal may have measured its cells before its web font
    // had loaded, and it measures again only when the size of the font changes.
    await change()
    await fitted(page)
    await change()
    const narrow = await fitted(page)
    expect(narrow.width).toBeLessThanOrEqual(narrow.room)
    for (let i = 0; i < 3; i++) {
      await change()
      const wide = await fitted(page)
      expect(wide.width).toBeLessThanOrEqual(wide.room)
      // And no smaller than it has to be: the next font size would not fit.
      expect(wide.width).toBeGreaterThan(wide.room - 132 - 1)
      await change()
      expect(await fitted(page)).toEqual(narrow)
    }
  })
}

test('a terminal fits its columns with a web font that loads after it as with one that was there', async ({ page }) => {
  /** The size of the canvas with 132 columns. Its height tells font sizes apart that give the same width. */
  const size = async () => {
    await expect(page.locator('canvas')).toBeVisible()
    for (let i = 0; i < 3; i++) {
      await fitted(page)
      await page.getByRole('button', { name: 'Change the columns' }).click()
    }
    await fitted(page)
    return page.locator('canvas').evaluate((c) => ({ width: c.style.width, height: c.style.height }))
  }
  let arrive = () => {}
  const held = new Promise<void>((done) => (arrive = done))
  await page.route(/jetbrains-mono-latin-wght.*woff2/, async (route) => {
    await held
    await route.continue()
  })
  const loaded = () => page.evaluate(async () => (await document.fonts.load('13px "JetBrains Mono Variable"')).length)
  await page.goto('/screens/terminal-fit')
  await size()
  arrive()
  expect(await loaded()).toBe(1)
  // Back to 80 columns, so that both terminals change them as often.
  await page.getByRole('button', { name: 'Change the columns' }).click()
  const late = await size()
  // Without loading the page again, the next terminal has the font from the start.
  const go = (path: string) =>
    page.evaluate((to) => {
      history.pushState({}, '', to)
      dispatchEvent(new PopStateEvent('popstate'))
    }, path)
  await go('/screens/virtual-table')
  await expect(page.locator('canvas')).toHaveCount(0)
  await go('/screens/terminal-fit')
  expect(late).toEqual(await size())
})

test('a terminal fits its box again when the box changes, without a loop of the observer', async ({ page }) => {
  await page.goto('/screens/terminal-fit')
  await expect(page.locator('canvas')).toBeVisible()
  await fitted(page)
  // The font gets another height too, and so does the box. The browser reports it when that happens while it tells about sizes.
  for (const width of [500, 900, 640]) {
    await page.getByRole('region', { name: 'Screen' }).evaluate((box, w) => void (box.parentElement!.style.width = `${w}px`), width)
    const { room, width: drawn } = await fitted(page)
    expect(drawn).toBeLessThanOrEqual(room)
    expect(drawn).toBeGreaterThan(Math.min(room, 80 * 8) - 80 - 1)
  }
})
