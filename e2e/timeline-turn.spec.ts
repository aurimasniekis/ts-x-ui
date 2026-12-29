import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// Runs in every engine: they cut and round positions differently.
const UPRIGHT = { width: 390, height: 844 }
const SIDEWAYS = { width: 844, height: 390 }

test.use({ viewport: UPRIGHT })

const grid = (page: Page) => page.getByRole('region', { name: 'Departures' })
const position = (page: Page) => grid(page).evaluate((el) => el.scrollLeft)
/** Two frames: the browser has told about a size and a scroll, and the view has drawn. */
const settled = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
/** The hours from the start of the range to an eighth of what is beside the heads. */
const eighth = (page: Page, hour: number) =>
  grid(page).evaluate((el, hour) => (el.scrollLeft + (el.clientWidth - el.querySelector<HTMLElement>('[data-part=rowHead]')!.offsetWidth) / 8) / hour, hour)
/** Where the view is once a scroll of the browser, smooth in some, has ended. */
async function rest(page: Page) {
  let last = NaN
  await expect.poll(async () => last === (last = await position(page)), { intervals: [200] }).toBe(true)
  return last
}
/** As a panel beside it that opens or closes. */
const narrow = (page: Page, width: number) => grid(page).evaluate((el, width) => void (el.style.width = `${width}px`), width)
async function open(page: Page) {
  await page.goto('/screens/timeline-turn')
  await expect.poll(() => position(page)).toBeGreaterThan(0)
}
async function put(page: Page, left: number) {
  await grid(page).evaluate((el, left) => void (el.scrollLeft = left), left)
  // Longer than a scroll of the browser counts as going on.
  await page.clock.runFor(1000)
  await settled(page)
}
/** `first` says which of the two changes comes first. In both at once the screen zooms by itself. */
async function turn(page: Page, to: typeof UPRIGHT, hour: number, first: string) {
  const zoom = async () => {
    if (first !== 'both at once') await page.getByRole('button', { name: `${hour} px` }).click()
  }
  if (first === 'hourWidth') await zoom()
  if (first !== 'both at once') await settled(page)
  await page.setViewportSize(to)
  await settled(page)
  if (first === 'the width') await zoom()
  await settled(page)
}

for (const first of ['the width', 'hourWidth', 'both at once'])
  test(`the same time comes back after turns, with ${first} first`, async ({ page }) => {
    await page.goto('/screens/timeline-turn')
    await expect.poll(() => position(page)).toBeGreaterThan(0)
    // A zoom that was chosen stays when the screen turns.
    if (first !== 'both at once') await page.getByRole('button', { name: '180 px' }).click()
    await grid(page).evaluate((el) => void (el.scrollLeft = 1500))
    await settled(page)
    const at = await eighth(page, 180)
    for (let n = 0; n < 3; n++) {
      await turn(page, SIDEWAYS, 240, first)
      await expect.poll(async () => Math.abs((await eighth(page, 240)) - at) * 240).toBeLessThanOrEqual(2)
      await turn(page, UPRIGHT, 180, first)
      await expect.poll(async () => Math.abs((await position(page)) - 1500)).toBeLessThanOrEqual(1)
    }
  })

for (const first of ['the width', 'hourWidth'])
  test(`the very end of the range comes back, with ${first} first`, async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: '180 px' }).click()
    await put(page, 100_000)
    const end = await position(page)
    for (let n = 0; n < 3; n++) {
      await turn(page, SIDEWAYS, 240, first)
      await turn(page, UPRIGHT, 180, first)
      await expect.poll(async () => Math.abs((await position(page)) - end)).toBeLessThanOrEqual(1)
    }
  })

test.describe('following late in the evening', () => {
  const following = (page: Page) => page.getByLabel('Following')
  const fromEnd = (page: Page) => grid(page).evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)
  async function lying(page: Page) {
    // At 240 px an hour, now is past the last position there is.
    await page.clock.setFixedTime('2026-01-06T22:30:00Z')
    await page.setViewportSize(SIDEWAYS)
    await page.goto('/screens/timeline-turn?follow')
    await expect.poll(() => fromEnd(page)).toBeLessThan(1)
  }
  /**
   * After the next resize and once the view has drawn, it is as wide as before the turn for a moment.
   * One turn is enough for that when an application changes a side inset in its resize handler.
   */
  const passingWidth = (page: Page) =>
    grid(page).evaluate((el) => {
      const resized = () =>
        requestAnimationFrame(() => {
          el.style.width = '820px'
          void el.scrollLeft
          el.style.width = ''
        })
      window.addEventListener('resize', resized, { once: true })
    })

  test('goes on when the browser cuts the position at a size that has passed', async ({ page }) => {
    await lying(page)
    await passingWidth(page)
    await page.setViewportSize(UPRIGHT)
    // Upright, 22:30 has room again: an eighth from the left, at 180 px an hour.
    const at = async (hours: number) => expect.poll(async () => Math.abs((await eighth(page, 180)) - hours) * 180).toBeLessThanOrEqual(2)
    await at(22.5)
    await expect(following(page)).toHaveText('yes')
    await page.clock.setFixedTime('2026-01-06T22:50:00Z')
    await page.clock.runFor(60_000)
    await at(22 + 5 / 6)
  })

  test('ends when the reader goes to an earlier event by key right after a resize', async ({ page }) => {
    await lying(page)
    // All at once, so that the key comes right after the resize.
    await grid(page).evaluate((el) => {
      const event = el.querySelector<HTMLElement>('[aria-label^="First,"]')!
      event.focus({ preventScroll: true })
      window.dispatchEvent(new Event('resize'))
      event.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    await expect(following(page)).toHaveText('no')
    await expect(grid(page).getByRole('button', { name: /^First,/ })).toBeInViewport()
  })

  test('ends when the reader moves it right after a turn', async ({ page }) => {
    await lying(page)
    await page.setViewportSize(UPRIGHT)
    await settled(page)
    const box = (await grid(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(-200, 0)
    await expect(following(page)).toHaveText('no')
  })
})

test('a wheel moves it as far while it gets narrower', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await open(page)
  const box = (await grid(page).boundingBox())!
  await page.mouse.move(box.x + 300, box.y + box.height / 2)
  const wheels = async (during?: (n: number) => Promise<void>) => {
    await put(page, 1000)
    for (let n = 0; n < 10; n++) {
      await page.mouse.wheel(80, 0)
      await during?.(n)
      await settled(page)
    }
    return rest(page)
  }
  const alone = await wheels()
  expect(alone).toBeGreaterThan(1200)
  const meanwhile = await wheels((n) => narrow(page, 1100 - 30 * n))
  expect(Math.abs(meanwhile - alone)).toBeLessThanOrEqual(2)
})

test('a smooth scroll of the application goes on while it gets narrower', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await open(page)
  await put(page, 500)
  await grid(page).evaluate((el) => el.scrollTo({ left: 2500, behavior: 'smooth' }))
  await expect.poll(() => position(page), { intervals: [10] }).toBeGreaterThan(600)
  for (const width of [900, 860, 820, 780]) {
    await narrow(page, width)
    await settled(page)
  }
  // A change after the scroll has ended keeps the time: up to an eighth of it further.
  expect(Math.abs((await rest(page)) - 2500)).toBeLessThanOrEqual(120 / 8 + 1)
})

test('a position set as it gets narrower stays', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 })
  await open(page)
  await put(page, 1000)
  await grid(page).evaluate((el) => {
    el.style.width = '700px'
    el.scrollLeft = 2200
  })
  await settled(page)
  expect(await rest(page)).toBeCloseTo(2200, 0)
})

test('a hidden view whose range changes keeps its time', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '180 px' }).click()
  await put(page, 2500)
  // By its attribute: a hidden element has no role.
  const hidden = page.locator('[aria-label=Departures]')
  await hidden.evaluate((el) => void (el.style.display = 'none'))
  await settled(page)
  await page.getByRole('button', { name: 'Two hours later' }).click()
  await hidden.evaluate((el) => void (el.style.display = ''))
  await settled(page)
  await expect.poll(async () => Math.abs((await position(page)) - (2500 - 2 * 180))).toBeLessThanOrEqual(1)
})

test('a tolerated overlap keeps one lane and draws the earlier event shorter', async ({ page }) => {
  await page.goto('/screens/timeline-turn')
  const event = (name: string) => grid(page).getByRole('button', { name: new RegExp(`^${name},`) })
  const more = grid(page).getByRole('button', { name: '+1 more in Line 1' })
  await expect(more).toBeVisible()
  await expect(event('Second')).toHaveCount(0)
  await page.getByRole('button', { name: 'Tolerate a minute' }).click()
  await expect(more).toHaveCount(0)
  await expect(event('First')).toHaveAccessibleName('First, 09:00 – 10:00')
  const [first, second] = [(await event('First').boundingBox())!, (await event('Second').boundingBox())!]
  expect(second.y).toBeCloseTo(first.y, 0)
  expect(first.x + first.width).toBeLessThanOrEqual(second.x + 0.5)
  // An hour is 180 px: what is left of the first without its last minute.
  expect(first.width).toBeCloseTo(177, 0)
})
