import { test as own, type Page } from '@playwright/test'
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

/** Scrolls to about row 100 and focuses row 102, or to others. */
async function scrolled(page: Page, height: number, first = 100, focused = 102) {
  const region = page.getByRole('region', { name: 'Runs, scrollable' })
  // A row has the height of a new density before the table has heard of it, and a scroll in between
  // is kept at the row it was at with the old one. So wait until all 200 rows are counted with it.
  await expect.poll(async () => Math.abs((await region.evaluate((el) => (el.scrollHeight - el.querySelector('thead')!.offsetHeight) / 200)) - height)).toBeLessThan(2)
  await region.evaluate((el, top) => void (el.scrollTop = top), first * height)
  const box = page.getByRole('checkbox', { name: `Select run-${focused}`, exact: true })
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

// Both ways: with reduced motion every element has a transition of 1 ms, and without it the engines
// move the box in another order.
for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test.describe(`at the very end, motion: ${reducedMotion}`, () => {
    test.use({ contextOptions: { reducedMotion } })

    for (const [from, to, fromHeight, toHeight, query] of [
      ['comfortable', 'compact', 48, 28, ''],
      ['compact', 'comfortable', 28, 48, ''],
      ['compact', 'comfortable', 28, 48, '?footer=1'],
    ] as const) {
      test(`from ${from} to ${to}${query && ' with a footer'}, the last row stays in view`, async ({ page }) => {
        await page.goto(`/screens/virtual-table${query}`)
        await setDensity(page, from)
        await scrolled(page, fromHeight, 199, 199)
        await setDensity(page, to)
        await expect.poll(() => rowHeight(page, 199)).toBe(toHeight)
        await frame(page)
        await expect(page.locator('tr[data-index="199"] :focus')).toBeAttached()
        await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
      })
    }
  })
}

test('a sticky footer does not cover the focused row when rows get higher', async ({ page }) => {
  await page.goto('/screens/virtual-table?footer=1')
  await setDensity(page, 'compact')
  await scrolled(page, 28, 100, 108)
  await setDensity(page, 'comfortable')
  await expect.poll(() => rowHeight(page, 108)).toBe(48)
  await expect(page.locator('tr[data-index="108"] :focus')).toBeAttached()
  await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
})

/** The name of the first row below the header, and how far the header covers it. */
const place = (page: Page) =>
  page.evaluate(() => {
    const table = document.querySelector('table')!
    const top = table.tHead!.getBoundingClientRect().bottom
    const row = [...table.querySelectorAll('tbody tr[data-index]')].find((r) => r.getBoundingClientRect().bottom > top + 1)!
    return { row: row.querySelector('th')!.textContent, covered: Math.round(top - row.getBoundingClientRect().top) }
  })

/** After a reload, place() throws until the table draws a row below its header, and expect.poll does not retry a throw. */
async function drawn(page: Page) {
  await expect(page.getByRole('table', { name: 'Runs' })).toBeVisible()
  await expect.poll(() => firstRow(page)).not.toBeNaN()
}

/** Presses a button of the page without taking the focus from the table. */
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).evaluate((b: HTMLElement) => b.click())

for (const [change, density, height, act] of [
  ['10 rows added at once', 'normal', 36, (page: Page) => press(page, 'Add 10 rows')],
  ['10 rows added at once', 'comfortable', 48, (page: Page) => press(page, 'Add 10 rows')],
  [
    '10 rows added one by one',
    'normal',
    36,
    async (page: Page) => {
      for (let i = 0; i < 10; i++) {
        await press(page, 'Add a row')
        await frame(page)
      }
    },
  ],
  ['5 rows removed', 'normal', 36, (page: Page) => press(page, 'Remove 5 rows')],
] as const) {
  test(`${change} above the view keep the place and the focused row at density ${density}`, async ({ page }) => {
    await page.goto('/screens/virtual-table')
    await setDensity(page, density)
    await scrolled(page, height)
    const before = await place(page)
    expect(before.row).toBe('run-100')
    await act(page)
    // The rows are there: the focused one has another index.
    await expect(page.locator('tr[data-index="102"]', { hasText: 'run-102' })).toHaveCount(0)
    await frame(page)
    await expect.poll(() => place(page)).toEqual(before)
    await expect(page.getByRole('checkbox', { name: 'Select run-102', exact: true })).toBeFocused()
    await expect.poll(() => hidden(page)).toBeLessThanOrEqual(1)
  })
}

test('details opened above the view keep the first row', async ({ page }) => {
  await page.goto('/screens/virtual-table?details=1')
  await scrolled(page, 37, 30, 32)
  const before = await place(page)
  const above = Number(before.row!.replace('run-', '')) - 2
  await press(page, `Show details of run-${above}`)
  await expect(page.getByText(`Details of run-${above}`, { exact: true })).toBeAttached()
  await frame(page)
  // The estimate of the details is replaced by their height, a few px that the engines count differently.
  await expect.poll(async () => Math.abs((await place(page)).covered - before.covered)).toBeLessThanOrEqual(5)
  expect((await place(page)).row).toBe(before.row)
  await expect(page.getByRole('checkbox', { name: 'Select run-32', exact: true })).toBeFocused()
})

test('at the very top, rows that are added show', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await expect.poll(() => rowHeight(page, 0)).toBe(36)
  await press(page, 'Add 10 rows')
  await expect.poll(() => place(page)).toEqual({ row: 'run--10', covered: 0 })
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

// The virtualizer reads the box once more 150 ms after a scroll, and reads 0 from a table that is
// away. So each is hidden at once, and shown after that: a later timer of the same page runs after it.
// Nothing on the page tells of the read, as a table without a size draws no rows.
for (const [kind, query] of [
  ['a virtual table', ''],
  ['a table that is not virtual', '?plain=1'],
] as const) {
  for (const how of ['hidden', 'taken off the page'] as const) {
    test(`${kind} that is ${how} right after a scroll and shown later is not blank`, async ({ page }) => {
      await page.goto(`/screens/virtual-table${query}`)
      await expect(page.getByRole('table', { name: 'Runs' })).toBeVisible()
      const region = page.getByRole('region', { name: 'Runs, scrollable' })
      await region.evaluate((el) => void (el.scrollTop = 3600))
      await frame(page)
      const before = await place(page)
      const show = await region.evaluateHandle((el, remove) => {
        const table = el.parentElement!.parentElement!
        const [parent, next] = [table.parentElement!, table.nextSibling]
        if (remove) table.remove()
        else table.style.display = 'none'
        return { box: el, again: () => (remove ? void parent.insertBefore(table, next) : void (table.style.display = '')) }
      }, how === 'taken off the page')
      await page.evaluate(() => new Promise((done) => setTimeout(done, 300)))
      await show.evaluate((h) => h.again())
      // A table that is not virtual is as the browser leaves it: at the top after it was taken off.
      const top = query && how === 'taken off the page'
      await expect.poll(() => show.evaluate((h) => h.box.scrollTop)).toBe(top ? 0 : 3600)
      await frame(page)
      if (!top) await expect.poll(() => place(page)).toEqual(before)
    })
  }
}

test('a place that the application gives a table as it is put back stays', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await scrolled(page, 36)
  const region = page.getByRole('region', { name: 'Runs, scrollable' })
  const box = await region.elementHandle()
  await box!.evaluate(async (el) => {
    const table = el.parentElement!.parentElement!
    const [parent, next] = [table.parentElement!, table.nextSibling]
    const later = () => new Promise((done) => setTimeout(done, 300))
    table.remove()
    await later()
    parent.insertBefore(table, next)
    // Scrolled again after the table has heard of the first scroll, and before it hears of its size:
    // as from a callback of the next frame, which these tests cannot order with their own clock.
    el.addEventListener('scroll', () => (el.scrollTop = 1800), { once: true })
    el.scrollTop = 1
    await later()
  })
  expect(await box!.evaluate((el) => el.scrollTop)).toBe(1800)
  await expect.poll(async () => (await place(page)).row).toBe('run-50')
})

test('a place that was restored after a reload stays when the table is taken off the page', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await scrolled(page, 36)
  const before = await place(page)
  await page.reload()
  await drawn(page)
  const region = page.getByRole('region', { name: 'Runs, scrollable' })
  await expect.poll(() => place(page)).toEqual(before)
  await region.evaluate(async (el) => {
    const table = el.parentElement!.parentElement!
    const [parent, next] = [table.parentElement!, table.nextSibling]
    table.remove()
    await new Promise((done) => setTimeout(done, 300))
    parent.insertBefore(table, next)
  })
  await expect.poll(() => region.evaluate((el) => el.scrollTop)).toBe(3600)
  await frame(page)
  await expect.poll(() => place(page)).toEqual(before)
})

// Without the fixed clock of the other tests: its animation frames are timers, which run after the table
// has heard of its size.
own('a hidden table that the application scrolls to the top as it is shown stays there', async ({ page }) => {
  await page.goto('/screens/virtual-table')
  await scrolled(page, 36)
  const region = page.getByRole('region', { name: 'Runs, scrollable' })
  const box = await region.elementHandle()
  await box!.evaluate(async (el) => {
    const table = el.parentElement!.parentElement!
    table.style.display = 'none'
    await new Promise((done) => setTimeout(done, 300))
    table.style.display = ''
    // Before the table hears of its size, which is after the frame's callbacks.
    await new Promise<void>((done) => requestAnimationFrame(() => done(void (el.scrollTop = 0))))
  })
  await frame(page)
  await expect.poll(() => place(page)).toEqual({ row: 'run-0', covered: 0 })
  expect(await box!.evaluate((el) => el.scrollTop)).toBe(0)
})
