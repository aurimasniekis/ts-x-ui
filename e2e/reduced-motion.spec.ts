import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// Under reduced motion every element gets a transition of 1 ms, but body gets none:
// a transition of 1 ms there ends a frame late and moves centred content. Zero
// on every element would stop transitionend from firing, which libraries such as
// the floating query devtools wait for.
test('with reduced motion, elements keep a transition of 1 ms and body has none', async ({ page }) => {
  await page.goto('/screens/frame')
  const seen = await page.evaluate(() => {
    const probe = document.createElement('div')
    document.body.append(probe)
    const result = {
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      element: parseFloat(getComputedStyle(probe).transitionDuration),
      body: parseFloat(getComputedStyle(document.body).transitionDuration),
    }
    probe.remove()
    return result
  })
  expect(seen.reduced, 'reduced motion is on').toBe(true)
  expect(seen.element, 'an element other than body').toBeGreaterThan(0)
  expect(seen.body, 'body').toBe(0)
})

// What such a transition changes is not in effect when code reads it right after.
// The config asks for reduced motion in every test; these depend on it.

test('the arrow keys of a virtual table keep the focused row in view', async ({ page }) => {
  await page.goto('/screens/frame?show=rows')
  const box = page.getByRole('region', { name: 'Rows, scrollable' })
  await box.getByRole('checkbox', { name: 'Select row-1', exact: true }).focus()
  /** The row with the focus, and how far it is out of the box. */
  const focused = () =>
    box.evaluate((el) => {
      const row = document.activeElement!.closest('tr')!
      const [a, b] = [row.getBoundingClientRect(), el.getBoundingClientRect()]
      return { index: Number(row.dataset.index), out: Math.round(Math.max(0, b.top - a.top, a.bottom - b.bottom)) }
    })
  for (let i = 1; i <= 60; i++) {
    await page.keyboard.press('ArrowDown')
    await expect.poll(focused, `after ${i} steps down`).toEqual({ index: i, out: 0 })
  }
  for (let i = 59; i >= 30; i--) {
    await page.keyboard.press('ArrowUp')
    await expect.poll(focused, `back at row ${i}`).toEqual({ index: i, out: 0 })
  }
})

test('a terminal fits its font again when the number of columns changes', async ({ page }) => {
  await page.goto('/components/terminal-live')
  const canvas = page.getByRole('region', { name: 'Shell in web-1: screen' }).locator('canvas')
  await expect(page.getByRole('status').filter({ hasText: 'Live' })).toBeVisible()
  const width = async () => (await canvas.boundingBox())!.width
  const column = (await width()) / 80
  await canvas.click()
  await page.keyboard.type('stty cols 140')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await width()) > column * 80, 'the terminal is wider').toBe(true)
  await expect.poll(async () => (await width()) / 140, 'the width of a column').toBeLessThan(column)
})

/** Where the items of the list are: right after every change of its order, and in every animation frame, until it is stopped. */
const recordItems = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector('[aria-label="Order of sources"]')!
    const seen: string[] = []
    let on = true
    const read = () => seen.push([...list.querySelectorAll('li')].map((li) => `${li.textContent!.replace('Asked first', '').trim()} ${Math.round(li.getBoundingClientRect().top)}`).sort().join(', '))
    // Read as soon as the new order is in the page, as code that measures would.
    const changes = new MutationObserver(read)
    changes.observe(list, { childList: true })
    const frame = () => {
      read()
      if (on) requestAnimationFrame(frame)
    }
    frame()
    Object.assign(window, {
      stopRecording: () => {
        on = false
        changes.disconnect()
        return seen
      },
    })
  })

test('dropping an item of a sortable list moves nothing', async ({ page }) => {
  await page.goto('/components/sortable-list')
  const list = page.getByRole('list', { name: 'Order of sources' })
  await list.getByRole('button', { name: 'Move Met Office' }).focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Met Office is at position 1 of 4.')).toBeAttached()
  // The keyboard sensor listens a moment after the drag has started.
  await page.waitForTimeout(150)
  await page.keyboard.press('ArrowDown')
  await expect(page.getByText('Met Office is at position 2 of 4.')).toBeAttached()
  const top = async (name: string) => (await list.getByRole('listitem').filter({ hasText: name }).boundingBox())!.y
  await expect.poll(async () => (await top('Open-Meteo')) < (await top('Met Office'))).toBe(true)
  await recordItems(page)
  await page.keyboard.press('Space')
  await expect(list.getByRole('listitem').first()).toContainText('Open-Meteo')
  // A few frames after the new order is there.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  const seen = await page.evaluate(() => (window as unknown as { stopRecording(): string[] }).stopRecording())
  expect(seen.length, 'times looked').toBeGreaterThan(2)
  expect(seen.filter((s) => s !== seen[0]), 'times at which an item was elsewhere').toEqual([])
})
