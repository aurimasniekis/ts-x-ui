import type { Locator, Page } from '@playwright/test'
import { expect, noViolations, setMode, test } from './helpers'

const HEAD = 176
const HEADER = 52
const rooms = (page: Page) => page.getByRole('region', { name: 'Rooms' })
const machines = (page: Page) => page.getByRole('region', { name: 'Machines' })

test('heads, hours and the title of a long event stay in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 })
  await page.goto('/components/timeline')
  const grid = rooms(page)
  await grid.evaluate((el) => void (el.style.maxHeight = '180px'))
  await expect.poll(async () => (await grid.boundingBox())!.height).toBe(180)
  await grid.evaluate((el) => el.scrollTo(900, 90))
  const box = (await grid.boundingBox())!
  const head = (await grid.getByText('Dock hall').boundingBox())!
  expect(head.x).toBeGreaterThan(box.x)
  expect(head.x - box.x).toBeLessThan(HEAD)
  const title = grid.getByRole('link', { name: /^Trade fair/ }).getByText('Trade fair')
  await expect(title).toBeVisible()
  const at = (await title.boundingBox())!.x - box.x
  expect(at).toBeGreaterThanOrEqual(HEAD)
  expect(at).toBeLessThan(HEAD + 16)
  expect((await grid.getByText('EET', { exact: true }).boundingBox())!.y - box.y).toBeLessThan(HEADER)
  // Nothing lies over them.
  const top = await grid.evaluate((el) => {
    const b = el.getBoundingClientRect()
    return [
      [90, 30],
      [90, 120],
      [400, 40],
    ].map(([x, y]) => document.elementFromPoint(b.x + x!, b.y + y!)!.closest('[data-part=header], [data-part=rowHead]')?.getAttribute('data-part'))
  })
  expect(top).toEqual(['header', 'rowHead', 'header'])
  // The heads touch, or the line for now shows between them when it is below.
  const gaps = await grid.locator('[data-part=rowHead]').evaluateAll((heads) => heads.slice(1).map((h, i) => h.getBoundingClientRect().top - heads[i]!.getBoundingClientRect().bottom))
  expect(gaps.length).toBeGreaterThan(2)
  expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(0.1)
  await noViolations(page)
})

test('a fast scroll shows no gaps, in both directions', async ({ page }) => {
  await page.goto('/components/timeline-many')
  const gaps = await machines(page).evaluate(async (el, { HEAD, HEADER }) => {
    const out: string[] = []
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const check = (what: string) => {
      const b = el.getBoundingClientRect()
      const rows = [...el.querySelectorAll('[data-part=row]')].map((r) => ({ r, box: r.getBoundingClientRect() })).filter(({ box }) => box.bottom > b.top + HEADER && box.top < b.bottom)
      const high = rows.reduce((sum, { box }) => sum + Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top + HEADER), 0)
      if (high < el.clientHeight - HEADER - 2) out.push(`${what}: rows ${high}`)
      for (const { r, box } of rows) {
        // Runs begin every 144 px and are at least 40 px long; the first can begin 118 px after the start.
        const runs = [...r.querySelectorAll('[data-part=event]')].map((e) => e.getBoundingClientRect())
        const edges = [b.left + HEAD, ...runs.flatMap((e) => [e.left, e.right]).filter((x) => x > b.left + HEAD && x < b.right), b.right]
        const wide = Math.max(...edges.slice(1).map((x, i) => (runs.some((e) => e.left <= edges[i]! + 1 && e.right >= x - 1) ? 0 : x - edges[i]!)))
        if (wide > 120) out.push(`${what}: ${wide} px in the row at ${box.top}`)
      }
    }
    el.scrollTo(0, 0)
    await frame()
    // First within what is drawn around the view, then further. The browser can tell about a scroll a frame late.
    for (const by of [90, 180, 390, 1100, -1100, -390, -180, -90])
      for (let n = 0; n < 8; n++) {
        el.scrollBy(n % 3 ? by : 0, n % 3 === 1 ? 0 : by)
        await frame()
        if (Math.abs(by) > 200) await frame()
        check(`by ${by}, step ${n}`)
      }
    return out
  }, { HEAD, HEADER })
  expect(gaps).toEqual([])
})

/** How far events of a lane reach over the next one of it, in px, at its worst. */
const overlaps = (grid: Locator) =>
  grid.evaluate((el) => {
    let worst = 0
    let pairs = 0
    for (const row of el.querySelectorAll('[data-part=row]')) {
      const lanes = new Map<number, DOMRect[]>()
      for (const box of [...row.querySelectorAll('[data-part=event]')].map((e) => e.getBoundingClientRect())) lanes.set(Math.round(box.top), [...(lanes.get(Math.round(box.top)) ?? []), box])
      for (const boxes of lanes.values()) {
        boxes.sort((a, b) => a.left - b.left)
        for (let n = 1; n < boxes.length; n++, pairs++) worst = Math.max(worst, boxes[n - 1]!.right - boxes[n]!.left)
      }
    }
    return { worst, pairs }
  })

for (const [name, width, touch] of [['wide', 1280, false], ['narrow', 360, true]] as const) {
  test.describe(`${name}, short events`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: touch, isMobile: touch })
    test('that follow each other share a lane and cover nothing', async ({ page }) => {
      await page.goto('/components/timeline')
      const grid = rooms(page)
      // The morning with the short ones, by day and then zoomed out to a week.
      for (const [mode, hourWidth] of [['Day', 120], ['Week', 40]] as const) {
        await page.getByRole('radio', { name: mode }).click()
        const keys = grid.getByRole('link', { name: /^Keys,/ }).first()
        await grid.evaluate((el) => el.scrollTo(0, 0))
        await expect(async () => {
          await grid.evaluate((el, step) => el.scrollBy(step, 0), hourWidth * 3)
          await expect(keys).toBeInViewport({ timeout: 100 })
        }).toPass()
        const lane = await Promise.all([/^Keys,/, /^Door check,/, /^Briefing,/].map((n) => grid.getByRole('link', { name: n }).first().boundingBox()))
        expect(new Set(lane.map((b) => b!.y)).size, mode).toBe(1)
        const { worst, pairs } = await overlaps(grid)
        expect(pairs, mode).toBeGreaterThan(1)
        expect(worst, mode).toBeLessThan(0.1)
      }
    })
  })
}

test('the keyboard gets the text of an event, also after a scroll, and a pointer none of it', async ({ page }) => {
  await page.goto('/components/timeline-many')
  const grid = machines(page)
  const tip = page.locator('[data-radix-popper-content-wrapper]')
  await grid.focus()
  await page.keyboard.press('Tab')
  const name = () => page.evaluate(() => document.activeElement!.getAttribute('aria-label')!)
  await expect(tip).toContainText(await name())
  await expect(tip).toBeVisible()
  // Not left in the view while its event is scrolled out of it.
  await grid.evaluate((el) => el.scrollBy(3000, 0))
  await expect(tip).toBeHidden()
  await grid.evaluate((el) => el.scrollBy(-3000, 0))
  await expect(tip).toBeVisible()
  // The view scrolls to a row far below, and the text goes with it.
  await page.keyboard.press('Control+End')
  await expect(tip).toContainText(await name())
  await expect(tip).toBeVisible()
  await noViolations(page)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await expect(grid.locator('[data-part=event]:focus')).toHaveCount(1)
  await page.keyboard.press('ArrowLeft')
  await expect(tip).toBeVisible()
  await grid.locator('[data-part=event]:focus').click()
  await grid.focus()
  await expect(tip).toHaveCount(0)
  await grid.locator('[data-part=event]').first().click()
  await expect(tip).toHaveCount(0)
})

for (const [pointer, touch] of [['the mouse', false], ['touch', true]] as const) {
  test.describe(`a row that opens as time passes, with ${pointer}`, () => {
    test.use({ hasTouch: touch, isMobile: touch })
    for (const [what, title] of [['a row below', 'Lunch'], ['the opened row', 'Supplier call']] as const) {
      test(`keeps a click on an event of ${what}`, async ({ page }) => {
        await page.goto('/components/timeline')
        await page.getByRole('switch', { name: 'fixed' }).click()
        const grid = rooms(page)
        const press = (target: Locator) => (touch ? target.tap() : target.click())
        const event = (name: string) => grid.getByRole('link', { name: new RegExp(`^${name},`) })
        const toast = (name: string) => page.locator('[data-sonner-toast]').filter({ hasText: name })
        const less = grid.getByRole('button', { name: /^Less of/ })
        await press(event('Interview'))
        await expect(toast('Interview')).toBeVisible()
        await expect(less).toHaveCount(0)
        // Now only another one of the row is on, which takes the one lane that is shown.
        await page.clock.setFixedTime('2026-01-06T12:10:00Z')
        await page.clock.runFor(30_000)
        await expect(less).toBeVisible()
        await press(event(title))
        await expect(toast(title)).toBeVisible()
        await expect(less).toBeVisible()
        await press(less)
        await expect(less).toHaveCount(0)
      })
    }
  })
}

test('an event opens in a new tab with a middle click, and here with a plain one', async ({ page, context }) => {
  await page.goto('/components/timeline')
  const event = rooms(page).getByRole('link', { name: /^Lunch/ })
  await expect(event).toHaveAttribute('href', '/components/timeline?booking=galley-12')
  const opened = context.waitForEvent('page')
  await event.click({ button: 'middle' })
  await expect(await opened).toHaveURL(/\?booking=galley-12$/)
  await event.click()
  await expect(page.getByText('Lunch', { exact: true })).toHaveCount(2)
  await expect(page).toHaveURL(/\/timeline$/)

  await page.goto('/components/timeline-many')
  await machines(page).getByRole('link', { name: /^Run 11,/ }).first().click()
  await expect(page).toHaveURL(/\?run=m1-11$/)
  // Every event leads to this page, and none of them is the page.
  await expect(machines(page).locator('[data-part=event][aria-current]')).toHaveCount(0)
})

test('the keyboard reaches the last of 120 rows and comes back', async ({ page }) => {
  await page.goto('/components/timeline-many')
  const grid = machines(page)
  await grid.focus()
  await page.keyboard.press('Tab')
  /** The event with the focus is in view and nothing covers it. */
  const free = () =>
    grid.evaluate((el, [HEAD, HEADER]) => {
      const [a, b] = [document.activeElement!.getBoundingClientRect(), el.getBoundingClientRect()]
      return a.left >= b.left + HEAD! && a.top >= b.top + HEADER! && a.right <= b.right && a.bottom <= b.bottom
    }, [HEAD, HEADER])
  await page.keyboard.press('Control+End')
  await expect(grid.getByRole('group', { name: 'Machine 120, 40 events' }).getByRole('link', { name: /^Run 40,/ })).toBeFocused()
  expect(await free()).toBe(true)
  for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'Home', 'ArrowUp', 'End']) {
    await page.keyboard.press(key)
    expect(await free(), key).toBe(true)
  }
  await noViolations(page)
  await page.keyboard.press('Control+Home')
  await expect(grid.getByRole('group', { name: 'Machine 1, 40 events' }).getByRole('link', { name: /^Run 1,/ })).toBeFocused()
  expect(await free()).toBe(true)
})

test('Tab goes between two controls in the head of a row that is scrolled away', async ({ page }) => {
  await page.goto('/components/timeline-many')
  const grid = machines(page)
  const row = grid.locator('[data-part=row][aria-posinset="3"]')
  // Two controls of an application, as renderRowHead or a "+N" button add them.
  await row.locator('[data-part=rowHead]').evaluate((head) => {
    for (const name of ['First', 'Second']) head.append(Object.assign(document.createElement('button'), { textContent: name }))
  })
  const [first, second] = ['First', 'Second'].map((name) => grid.getByRole('button', { name, exact: true }))
  await first!.focus()
  for (let n = 0; n < 3; n++) await page.keyboard.press('PageDown')
  await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(800)
  await page.keyboard.press('Tab')
  await expect(second!).toBeFocused()
  await expect(second!).toBeInViewport()
  for (let n = 0; n < 3; n++) await page.keyboard.press('PageDown')
  await expect.poll(() => grid.evaluate((el) => el.scrollTop)).toBeGreaterThan(800)
  await page.keyboard.press('Shift+Tab')
  await expect(first!).toBeFocused()
})

test('the hour that comes twice is there twice, and a shift in it says which', async ({ page }) => {
  await page.goto('/components/timeline-week')
  const grid = page.getByRole('region', { name: 'Shifts' })
  await expect(grid.getByText('03:00 EEST', { exact: true })).toBeVisible()
  await expect(grid.getByText('03:00 EET', { exact: true })).toBeVisible()
  await expect(grid.getByText('Laid up for the winter')).toBeVisible()
  const back = grid.getByRole('link', { name: /^Return, 03:30 EET/ })
  await back.click()
  await expect(page).toHaveURL(/\?shift=back$/)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true })
  test('events are easy to hit, and only the timeline scrolls sideways', async ({ page }) => {
    await setMode(page, 'light')
    await page.goto('/components/timeline')
    await page.evaluate(() => document.fonts.ready)
    const events = await rooms(page).getByRole('link').all()
    expect(events.length).toBeGreaterThan(3)
    const boxes = await Promise.all(events.map(async (event) => (await event.boundingBox())!))
    for (const box of boxes) {
      expect(box.height).toBeGreaterThanOrEqual(44)
      // Narrower only where the next one of its lane begins.
      if (!boxes.some((next) => next.y === box.y && Math.abs(next.x - box.x - box.width) < 0.1)) expect(box.width).toBeGreaterThanOrEqual(44)
    }
    expect((await rooms(page).locator('[data-part=corner]').boundingBox())!.width).toBe(96)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await noViolations(page)
    // Taller, so that the tabs of the shell do not lie over the picture.
    await page.setViewportSize({ width: 360, height: 1000 })
    await expect(page.getByTestId('stage')).toHaveScreenshot('timeline-phone.png')
  })
})
