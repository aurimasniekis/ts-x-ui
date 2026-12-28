import type { Page } from '@playwright/test'
import { expect, test } from './helpers'
import { arrow } from './virtual-table'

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
