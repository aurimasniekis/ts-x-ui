import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// The width of the document says nothing about what a card clips or a dialog
// scrolls, so the edges of the elements are compared with those of their grid.
test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })

/** What sticks out of its grid, or a grid out of what holds it. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const grids = [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).display === 'grid' && el.getBoundingClientRect().width > 0)
    const out: string[] = []
    const check = (el: Element, holder: Element, what: string) => {
      const a = el.getBoundingClientRect()
      const b = holder.getBoundingClientRect()
      if (a.width > 1 && (a.left < b.left - 1 || a.right > b.right + 1)) out.push(`${what} by ${Math.round(Math.max(b.left - a.left, a.right - b.right))} px: ${el.outerHTML.slice(0, 120)}`)
    }
    for (const grid of grids) {
      check(grid, grid.parentElement!, 'grid out of its parent')
      // A parent can grow with it, as a fieldset does.
      check(grid, grid.closest('[role=dialog]') ?? document.body, 'grid out of the page or its dialog')
      const walk = (el: Element) => {
        if (getComputedStyle(el).position === 'absolute') return
        check(el, grid, 'out of its grid')
        // What an element clips is inside it, whatever its own box says.
        if (getComputedStyle(el).overflowX !== 'visible') return
        // A word that does not break leaves a box that fits.
        for (const node of el.childNodes) {
          if (node.nodeType !== Node.TEXT_NODE) continue
          const range = document.createRange()
          range.selectNodeContents(node)
          if ([...range.getClientRects()].some((r) => r.right > grid.getBoundingClientRect().right + 1)) out.push(`text out of its grid: ${el.outerHTML.slice(0, 120)}`)
        }
        ;[...el.children].forEach(walk)
      }
      ;[...grid.children].forEach(walk)
    }
    return { grids: grids.length, out }
  })

/** A long word in every cell of every grid, also those whose own texts are fixed. */
const stretch = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('body *')) {
      if (getComputedStyle(el).display !== 'grid') continue
      for (const cell of el.children) {
        if (cell.matches('input, select, textarea, svg') || getComputedStyle(cell).position === 'absolute') continue
        const word = document.createElement('span')
        word.textContent = 'unbroken'.repeat(12)
        // Takes the room it needs for itself and shows none of it, like a truncated line.
        word.style.cssText = 'display:block;white-space:nowrap;overflow:hidden;contain:paint;min-width:max-content'
        const wrapper = document.createElement('div')
        wrapper.style.cssText = 'overflow:hidden'
        wrapper.append(word)
        cell.append(wrapper)
      }
    }
  })

async function open(page: Page, show: string) {
  await page.goto(`/screens/narrow?show=${show}`)
  await page.evaluate(() => document.fonts.ready)
}

const views: [show: string, grids: number, ready: (page: Page) => Promise<void>][] = [
  ['layouts', 3, (page) => expect(page.getByRole('heading', { name: 'Aside' })).toBeVisible()],
  ['settings', 8, (page) => expect(page.getByRole('list', { name: 'API tokens' })).toBeVisible()],
  ['user', 2, (page) => expect(page.getByRole('radio')).toBeVisible()],
  [
    'token',
    2,
    async (page) => {
      await page.getByRole('radio', { name: 'Only selected' }).click()
      await expect(page.getByRole('group', { name: 'Permissions of the token' }).getByRole('checkbox').first()).toBeVisible()
    },
  ],
  ['webhook', 2, (page) => expect(page.getByRole('checkbox', { name: /created/ })).toBeVisible()],
  ['shortcuts', 1, (page) => expect(page.getByRole('dialog')).toBeVisible()],
]

// The overflow itself happens only on iOS, which no engine here is. This keeps
// what prevents it: no native look, and with it gone the same size as before.
test('date and time fields have no look of their own and stay in their card', async ({ page }) => {
  await open(page, 'fields')
  const fields = page.locator('input:is([type=date], [type=time], [type=datetime-local])')
  await expect(fields).toHaveCount(8)
  const card = (await page.locator('[data-part=root]', { hasText: 'Dates and times' }).first().boundingBox())!
  for (const field of await fields.all()) {
    await expect(field).toHaveCSS('appearance', 'none')
    const box = (await field.boundingBox())!
    // Empty, and as high as any field for touch.
    expect(box.height).toBe(44)
    expect(box.x).toBeGreaterThanOrEqual(card.x)
    expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width)
  }
  // The two of a range are as wide as a filled one, also when empty.
  for (const name of ['From', 'To']) expect((await page.getByLabel(name, { exact: true }).boundingBox())!.width).toBeGreaterThanOrEqual(116)
})

for (const [show, grids, ready] of views) {
  test(`long words stay inside the grids: ${show}`, async ({ page }) => {
    await open(page, show)
    await ready(page)
    expect((await outside(page)).out).toEqual([])
    await stretch(page)
    const after = await outside(page)
    // The page still shows what this is about.
    expect(after.grids).toBeGreaterThanOrEqual(grids)
    expect(after.out).toEqual([])
  })
}
