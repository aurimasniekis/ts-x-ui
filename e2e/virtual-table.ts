import type { Page } from '@playwright/test'
import { expect } from './helpers'

/** How far the focused row is out of the area between the header and the footer, in px. */
export const hidden = (page: Page) =>
  page.evaluate(() => {
    const row = document.activeElement!.closest('tr')!.getBoundingClientRect()
    const table = document.activeElement!.closest('table')!
    const top = table.tHead!.getBoundingClientRect().bottom
    const bottom = table.tFoot?.getBoundingClientRect().top ?? table.parentElement!.getBoundingClientRect().bottom
    return Math.round(Math.max(0, top - row.top, row.bottom - bottom))
  })

/** A frame, in which the table hears of the last scroll. Keys held down do not repeat faster. */
export const frame = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

/** Presses an arrow one row at a time; the focused row must be in view after each. */
export async function arrow(page: Page, key: 'ArrowDown' | 'ArrowUp', from: number, times: number) {
  for (let i = 1; i <= times; i++) {
    await page.keyboard.press(key)
    const index = from + (key === 'ArrowDown' ? i : -i)
    await expect(page.locator(`tr[data-index="${index}"] :focus`)).toBeAttached()
    await frame(page)
    await expect.poll(() => hidden(page), { message: `row ${index} out of view`, timeout: 2000 }).toBeLessThanOrEqual(1)
  }
}
