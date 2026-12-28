import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// Runs in every engine: positions, scroll events and focus differ between them.
const HEAD = 176
const NARROW_HEAD = 96
const HOUR = 120
/** Time on the clock of the tests, in hours. */
const NOW = 9.5

const grid = (page: Page) => page.getByRole('region', { name: 'Departures' })
const state = (page: Page) => page.getByLabel('Following')
const position = (page: Page) => grid(page).evaluate((el) => el.scrollLeft)
/** Where the view opens for a time of its day: an eighth of what is beside the heads before it. */
const opens = async (page: Page, hours: number, head = HEAD, hour = HOUR) => hours * hour - ((await grid(page).evaluate((el) => el.clientWidth)) - head) / 8
/** Browsers round positions to their pixels. */
const at = async (page: Page, expected: number) => {
  await expect.poll(async () => Math.abs((await position(page)) - expected)).toBeLessThanOrEqual(1)
}
/** Two frames: the browser has told about a scroll, and the view has drawn. */
const settled = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
/** Where the view is once a scroll of the browser, smooth in some, has ended. */
async function rest(page: Page) {
  let last = NaN
  await expect.poll(async () => last === (last = await position(page)), { intervals: [200] }).toBe(true)
  return last
}
/** The clock goes on, and the view draws again. */
async function later(page: Page, time: string) {
  await page.clock.setFixedTime(time)
  await page.clock.runFor(30_000)
  await settled(page)
}
async function wheel(page: Page, x: number, y: number) {
  const box = (await grid(page).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(x, y)
}
async function open(page: Page) {
  await page.goto('/screens/timeline')
  await at(page, await opens(page, NOW))
}

test('opens where it starts with a field in a row that takes the focus', async ({ page, browserName }) => {
  // WebKit scrolls back for such a field on its own, also when the rows are there before the view has its position.
  test.skip(browserName === 'webkit')
  await page.goto('/screens/timeline?field')
  await expect(page.getByRole('textbox', { name: 'Find a line' })).toBeFocused()
  await at(page, await opens(page, NOW))
  await expect(state(page)).toHaveText('yes, 0 changes')
})

test('keeps now as the clock goes on, and up and down is no move', async ({ page }) => {
  await open(page)
  await later(page, '2026-01-06T10:30:00Z')
  await at(page, await opens(page, 10.5))
  await wheel(page, 0, 300)
  await expect.poll(() => grid(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  await later(page, '2026-01-06T11:30:00Z')
  await at(page, await opens(page, 11.5))
  await expect(state(page)).toHaveText('yes, 0 changes')
})

test('stops once when the wheel moves it sideways, and follows again', async ({ page }) => {
  await open(page)
  const before = await position(page)
  for (let n = 0; n < 4; n++) await wheel(page, 150, 0)
  await expect.poll(() => position(page)).toBeGreaterThan(before + 100)
  await expect(state(page)).toHaveText('no, 1 changes')
  const moved = await rest(page)
  await later(page, '2026-01-06T11:30:00Z')
  await at(page, moved)
  // Neither another time nor another range takes it away: the time at the left edge stays.
  await page.getByRole('button', { name: 'Only the range and time' }).click()
  await at(page, 0)
  await expect(state(page)).toHaveText('no, 1 changes')
  await page.getByRole('button', { name: 'Now' }).click()
  await at(page, await opens(page, 11.5))
  await expect(state(page)).toHaveText('yes, 1 changes')
})

for (const key of ['ArrowRight', 'ArrowLeft']) {
  test(`stops when the key ${key} scrolls it`, async ({ page }) => {
    await open(page)
    await grid(page).focus()
    await page.keyboard.press(key)
    await expect(state(page)).toHaveText('no, 1 changes')
  })
}

test('stops when the keyboard goes to an event that is out of view', async ({ page }) => {
  await open(page)
  await grid(page).focus()
  await page.keyboard.press('Tab')
  await expect(state(page)).toHaveText('yes, 0 changes')
  await page.keyboard.press('End')
  await expect(state(page)).toHaveText('no, 1 changes')
})

test('stops when a script moves it elsewhere, not to the same place', async ({ page }) => {
  await open(page)
  await grid(page).evaluate((el) => el.scrollTo(el.scrollLeft, el.scrollTop))
  await settled(page)
  await expect(state(page)).toHaveText('yes, 0 changes')
  await grid(page).evaluate((el) => el.scrollTo(200, 0))
  await expect(state(page)).toHaveText('no, 1 changes')
})

test('a slightly slanted wheel goes on following, a slanted one does not', async ({ page }) => {
  await open(page)
  const top = () => grid(page).evaluate((el) => el.scrollTop)
  for (let n = 0; n < 12; n++) await wheel(page, 1, 30)
  await expect.poll(top).toBeGreaterThan(200)
  await rest(page)
  await expect(state(page)).toHaveText('yes, 0 changes')
  await later(page, '2026-01-06T10:30:00Z')
  await at(page, await opens(page, 10.5))
  for (let n = 0; n < 12; n++) await wheel(page, 20, 20)
  await expect(state(page)).toHaveText('no, 1 changes')
})

test('takes a script that moves it far down and a little sideways for a move', async ({ page }) => {
  await open(page)
  await grid(page).evaluate((el) => el.scrollTo(el.scrollLeft - 40, 400))
  await expect(state(page)).toHaveText('no, 1 changes')
})

test('takes another day with its time at once, and keeps it', async ({ page }) => {
  await open(page)
  const tomorrow = page.getByRole('button', { name: 'Tomorrow at 8' })
  await tomorrow.click()
  await at(page, await opens(page, 8))
  await grid(page).evaluate((el) => el.scrollTo(1500, 0))
  await expect(state(page)).toHaveText('no, 1 changes')
  await page.getByRole('button', { name: 'Now' }).click()
  await at(page, await opens(page, NOW))
  await tomorrow.click()
  await at(page, await opens(page, 8))
  await later(page, '2026-01-06T11:30:00Z')
  await at(page, await opens(page, 8))
  await expect(state(page)).toHaveText('yes, 1 changes')
})

test('a zoom and another width are no move, also where the browser cuts the position', async ({ page }) => {
  await page.clock.setFixedTime('2026-01-06T23:30:00Z')
  await page.setViewportSize({ width: 600, height: 800 })
  await page.goto('/screens/timeline')
  const end = () => grid(page).evaluate((el) => el.scrollWidth - el.clientWidth)
  await expect.poll(async () => (await end()) - (await position(page))).toBeLessThan(1)
  // Wider heads and a wider view, then back, and the hours narrower and wider again.
  for (const width of [1280, 400, 900]) {
    await page.setViewportSize({ width, height: 800 })
    await settled(page)
    await expect.poll(async () => (await end()) - (await position(page))).toBeLessThan(1)
  }
  for (let n = 0; n < 2; n++) {
    await page.getByRole('button', { name: 'Zoom' }).click()
    await settled(page)
  }
  await settled(page)
  await expect(state(page)).toHaveText('yes, 0 changes')
})

// With reduced motion every element had a transition of 1 ms on every property,
// so a new width was not there yet when the view set and read its position.
test.describe('with reduced motion', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 600, height: 800 })
  })

  test('keeps the end when the window gets wider and the heads with it', async ({ page }) => {
    await page.clock.setFixedTime('2026-01-06T23:30:00Z')
    await page.goto('/screens/timeline')
    const short = () => grid(page).evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft)
    await expect.poll(short).toBeLessThan(1)
    for (const width of [1280, 400, 900]) {
      await page.setViewportSize({ width, height: 800 })
      await settled(page)
      await expect.poll(short, `at ${width}`).toBeLessThan(1)
    }
    await expect(state(page)).toHaveText('yes, 0 changes')
  })
})

test('hiding it and showing it again is no move', async ({ page }) => {
  await open(page)
  // Hidden, it has no role to be found by.
  const view = page.locator('[aria-label=Departures]')
  await view.evaluate((el) => void (el.style.display = 'none'))
  await later(page, '2026-01-06T10:30:00Z')
  await view.evaluate((el) => void (el.style.display = ''))
  await at(page, await opens(page, 10.5))
  await expect(state(page)).toHaveText('yes, 0 changes')
})

test.describe('on a phone', () => {
  // Firefox cannot be a mobile.
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: async ({ browserName }, use) => use(browserName === 'chromium') })

  test('opens where it comes back to', async ({ page }) => {
    await page.goto('/screens/timeline')
    await at(page, await opens(page, NOW, NARROW_HEAD))
    await page.getByRole('button', { name: 'Tomorrow at 8' }).click()
    await page.getByRole('button', { name: 'Now' }).click()
    await at(page, await opens(page, NOW, NARROW_HEAD))
  })

  test('stops when a finger moves it sideways', async ({ page, browserName }) => {
    // Only Chromium can be given a swipe.
    test.skip(browserName !== 'chromium')
    await page.goto('/screens/timeline')
    await at(page, await opens(page, NOW, NARROW_HEAD))
    const cdp = await page.context().newCDPSession(page)
    const box = (await grid(page).boundingBox())!
    const swipe = async (dx: number, dy: number) => {
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', step = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 250 + (dx * step) / 10, y: box.y + 250 + (dy * step) / 10 }] })
      await touch('touchStart')
      for (let step = 1; step <= 10; step++) await touch('touchMove', step)
      await touch('touchEnd')
    }
    await swipe(0, -150)
    await expect.poll(() => grid(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
    await expect(state(page)).toHaveText('yes, 0 changes')
    await swipe(-150, 0)
    await expect(state(page)).toHaveText('no, 1 changes')
  })
})

for (const [name, width, row, size] of [['on a phone', 360, 1, 6], ['on a desktop', 1280, 2, 8]] as const) {
  test.describe(`the last, very thin event ${name}`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('shows its text to the keyboard, and not once it is scrolled away', async ({ page }) => {
      await page.goto('/screens/timeline')
      const line = grid(page).getByRole('group', { name: new RegExp(`^Line ${row},`) })
      const tip = page.locator('[data-radix-popper-content-wrapper]')
      await grid(page).focus()
      await page.keyboard.press('Tab')
      for (let n = 1; n < row; n++) await page.keyboard.press('ArrowDown')
      await page.keyboard.press('End')
      const last = line.getByRole('button', { name: /^Last,/ })
      await expect(last).toBeFocused()
      expect((await last.boundingBox())!.width).toBeCloseTo(size, 0)
      await expect(tip).toContainText('Last')
      await expect(tip).toBeVisible()
      // Just out of the view, and further.
      for (const by of [size, 1000]) {
        const from = await position(page)
        await grid(page).evaluate((el, by) => el.scrollBy(-by, 0), by)
        await expect(tip, `by ${by}`).toBeHidden()
        await grid(page).evaluate((el, x) => el.scrollTo(x, el.scrollTop), from)
        await expect(tip).toBeVisible()
      }
    })
  })
}
