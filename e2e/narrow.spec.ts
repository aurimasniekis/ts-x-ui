import type { Locator, Page } from '@playwright/test'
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

/** How far the text of each element reaches past the right edge of what holds it. */
const past = (holder: Locator) =>
  holder.evaluate((box) => {
    const edge = box.getBoundingClientRect().right
    const range = document.createRange()
    range.selectNodeContents(box)
    return Math.max(0, Math.round(Math.max(...[...range.getClientRects()].map((r) => r.right)) - edge))
  })

test('long names of the rows of a heatmap wrap, and are whole for a screen reader', async ({ page }) => {
  await open(page, 'heatmap')
  const plot = page.getByRole('slider', { name: 'Load by name' })
  const figure = page.getByRole('figure', { name: 'Load by name' })
  await expect(plot).toBeVisible()
  expect(await past(figure)).toBe(0)
  // The cells keep most of the room.
  const name = 'unbroken'.repeat(12)
  const box = (await plot.boundingBox())!
  expect((await plot.getByText(name).boundingBox())!.width).toBeLessThanOrEqual(box.width * 0.4 + 1)
  // A short name stays on one line.
  expect((await plot.getByText('Mon', { exact: true }).boundingBox())!.height).toBeLessThan(20)

  await plot.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(plot).toHaveAttribute('aria-valuetext', `${name}, 0: 1`)
  // Also the line below the plot that says what is read.
  expect(await past(figure)).toBe(0)
})

test('a long zone name wraps in a narrow place', async ({ page }) => {
  await open(page, 'note')
  const note = page.getByText('Times in America/Argentina/ComodRivadavia')
  await expect(note).toBeVisible()
  expect(await past(note)).toBe(0)
})

for (const width of [390, 768, 1280]) {
  test(`a long webhook address is cut short and leaves the state and the menu in view at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await open(page, 'webhooks')
    const row = page.getByRole('row', { name: /Long address/ })
    await expect(row.getByText('Delivering')).toBeInViewport({ ratio: 1 })
    await expect(row.getByRole('button', { name: 'Actions for Long address' })).toBeInViewport({ ratio: 1 })
    // Nothing to scroll sideways to.
    expect(await page.getByRole('table').evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBe(0)
    // Cut short where it is, and whole in the title.
    const address = row.getByText(/^https:/)
    expect(await address.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
    const whole = (await address.getAttribute('title'))!
    expect(whole).toHaveLength(200)
    await expect(address).toHaveText(whole)
    // The name column keeps a useful width in every row, also beside many event types.
    for (const name of ['Long address', 'Short address', 'Many events']) {
      const button = page.getByRole('button', { name, exact: true })
      expect(await button.evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth), name).toBe(true)
      expect((await button.locator('xpath=ancestor::th').boundingBox())!.width, name).toBeGreaterThanOrEqual(144)
    }
    // The events are cut short too, and all of them are in the title. A narrow screen hides them.
    if (width >= 768) {
      const events = page.getByRole('row', { name: /Many events/ }).getByText(/^user\.changed_1,/)
      expect(await events.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
      await expect(events).toHaveAttribute('title', (await events.textContent())!)
    }
  })
}

test('the name column of the webhooks keeps its width in a narrow box of a wide window', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, 'webhooks')
  // Every column shows, as the window is wide, and the box has no room for them.
  await page.getByRole('table').evaluate((t) => (t.closest('section')!.style.width = '480px'))
  for (const name of ['Long address', 'Short address', 'Many events']) {
    const cell = page.getByRole('rowheader', { name: new RegExp(name) })
    expect((await cell.boundingBox())!.width, name).toBeGreaterThanOrEqual(144)
  }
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
