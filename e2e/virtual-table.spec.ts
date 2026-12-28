import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

/** How far the focused row is out of the area below the header, in px. */
const hidden = (page: Page) =>
  page.evaluate(() => {
    const row = document.activeElement!.closest('tr')!.getBoundingClientRect()
    const table = document.activeElement!.closest('table')!
    const top = table.tHead!.getBoundingClientRect().bottom
    const bottom = table.parentElement!.getBoundingClientRect().bottom
    return Math.round(Math.max(0, top - row.top, row.bottom - bottom))
  })

/** A frame, in which the table hears of the last scroll. Keys held down do not repeat faster. */
const frame = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

/** Presses an arrow one row at a time; the focused row must be in view after each. */
async function arrow(page: Page, key: 'ArrowDown' | 'ArrowUp', from: number, times: number) {
  for (let i = 1; i <= times; i++) {
    await page.keyboard.press(key)
    const index = from + (key === 'ArrowDown' ? i : -i)
    await expect(page.locator(`tr[data-index="${index}"] :focus`)).toBeAttached()
    await frame(page)
    await expect.poll(() => hidden(page), { message: `row ${index} out of view`, timeout: 2000 }).toBeLessThanOrEqual(1)
  }
}

/** All 200 rows take their height in the scroll area, also the ones that are not drawn. */
async function arrows(page: Page, height: number) {
  await expect.poll(async () => (await page.locator('tr[data-index="0"]').boundingBox())!.height).toBe(height)
  await expect.poll(() => page.evaluate(() => Math.round(document.querySelector('tbody')!.offsetHeight / 200))).toBe(height)
  await page.getByRole('checkbox', { name: 'Select run-0', exact: true }).focus()
  await arrow(page, 'ArrowDown', 0, 50)
  await arrow(page, 'ArrowUp', 50, 50)
}

for (const [density, height] of [
  ['compact', 28],
  ['normal', 36],
  ['comfortable', 48],
] as const) {
  test(`the arrows keep the focused row of a virtual table in view at density ${density}`, async ({ page }) => {
    await page.goto('/screens/virtual-table')
    await expect(page.getByRole('table', { name: 'Runs' })).toBeVisible()
    // As ThemeProvider writes it, also after the table is there.
    await page.evaluate((d) => void (document.documentElement.dataset.density = d), density)
    await arrows(page, height)
  })
}

test('a virtual table has rows of its own density', async ({ page }) => {
  await page.goto('/screens/virtual-table?density=comfortable')
  await arrows(page, 48)
})

test('a rowHeight of the application wins over the density', async ({ page }) => {
  await page.goto('/screens/virtual-table?density=comfortable&rowHeight=64')
  await arrows(page, 64)
})
