import type { Page } from '@playwright/test'
import { expect, test } from './helpers'
import { arrow, frame, hidden } from './virtual-table'

/** Firefox gives 48.999998 for 49. */
const rowHeight = async (page: Page, index: number) => Math.round((await page.locator(`tr[data-index="${index}"]`).boundingBox())?.height ?? 0)

/** The first row below the header. */
const firstRow = (page: Page) =>
  page.evaluate(() => {
    const table = document.querySelector('table')!
    const top = table.tHead!.getBoundingClientRect().bottom
    return Number([...table.querySelectorAll<HTMLElement>('tbody tr[data-index]')].find((r) => r.getBoundingClientRect().bottom > top + 1)?.dataset.index)
  })

/** Waits for rows of this height, then checks the place, the focus, and that the arrows still move. */
async function kept(page: Page, height: number, first: number, focused: number) {
  await expect.poll(() => rowHeight(page, first)).toBe(height)
  await frame(page)
  await expect.poll(() => firstRow(page)).toBe(first)
  await expect(page.locator(`tr[data-index="${focused}"] :focus`)).toBeAttached()
  await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
}

/** As ThemeProvider writes it, once the table is there. */
async function setDensity(page: Page, density: string) {
  await expect(page.getByRole('table', { name: 'Runs' })).toBeVisible()
  await page.evaluate((d) => void (document.documentElement.dataset.density = d), density)
}

/** Scrolls to about row 100 and focuses row 102. */
async function scrolled(page: Page, height: number) {
  await expect.poll(() => rowHeight(page, 0)).toBe(height)
  await page.getByRole('region', { name: 'Runs, scrollable' }).evaluate((el, top) => void (el.scrollTop = top), 100 * height)
  const box = page.getByRole('checkbox', { name: 'Select run-102', exact: true })
  await box.focus()
  await frame(page)
}

for (const [from, to, fromHeight, toHeight] of [
  ['comfortable', 'compact', 48, 28],
  ['compact', 'comfortable', 28, 48],
  ['normal', 'comfortable', 36, 48],
] as const) {
  test(`a change from ${from} to ${to} keeps the place and the focused row`, async ({ page }) => {
    await page.goto('/screens/virtual-table')
    await setDensity(page, from)
    await scrolled(page, fromHeight)
    await expect.poll(() => firstRow(page)).toBe(100)
    await setDensity(page, to)
    await kept(page, toHeight, 100, 102)
    await arrow(page, 'ArrowDown', 102, 10)
  })
}

test('two changes of density in a row keep the place and the focused row', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await scrolled(page, 36)
  await setDensity(page, 'comfortable')
  await frame(page)
  await setDensity(page, 'compact')
  await kept(page, 28, 100, 102)
})

test('a change of density leaves rows of an own rowHeight where they are', async ({ page }) => {
  await page.goto('/screens/virtual-table?rowHeight=64')
  await scrolled(page, 64)
  await setDensity(page, 'comfortable')
  await frame(page)
  await kept(page, 64, 100, 102)
})

test('a change of density keeps the place below an expanded row', async ({ page }) => {
  await page.goto('/screens/virtual-table?details=1')
  await page.getByRole('button', { name: 'Show details of run-1', exact: true }).click()
  await expect(page.getByText('Details of run-1', { exact: true })).toBeVisible()
  // A row with a button to expand it is a px higher than the estimate.
  await scrolled(page, 37)
  const first = await firstRow(page)
  await setDensity(page, 'comfortable')
  await expect.poll(() => rowHeight(page, 102)).toBe(49)
  await frame(page)
  // The px add up over the rows that are drawn above, so the first row can be its neighbour.
  await expect.poll(async () => Math.abs((await firstRow(page)) - first)).toBeLessThanOrEqual(1)
  await expect(page.locator('tr[data-index="102"] :focus')).toBeAttached()
  await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
})

test('a focused row at the end of the view stays in view when rows get higher', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await setDensity(page, 'compact')
  await scrolled(page, 28)
  await page.getByRole('checkbox', { name: 'Select run-109', exact: true }).focus()
  await frame(page)
  await setDensity(page, 'comfortable')
  await expect.poll(() => rowHeight(page, 109)).toBe(48)
  await expect(page.locator('tr[data-index="109"] :focus')).toBeAttached()
  await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
})
