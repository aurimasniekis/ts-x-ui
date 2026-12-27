import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// Nothing moves sideways when a scrollbar comes or goes. These tests need
// scrollbars that take room, which headless browsers hide: see the projects in
// playwright.config.ts.

test.skip(({ browserName, headless }) => browserName === 'firefox' && headless && !process.env.CI, 'headless Firefox hides every scrollbar: use pnpm e2e:linux')

async function open(page: Page, address: string, browserName: string) {
  await page.goto(address)
  // WebKit on Linux has overlay scrollbars only, unless the page styles them.
  await expect(page.locator('#main')).toBeVisible()
  if (browserName === 'webkit') {
    await page.addStyleTag({ content: '* { scrollbar-width: auto; scrollbar-color: auto } ::-webkit-scrollbar { width: 10px } ::-webkit-scrollbar-thumb { background: gray }' })
    // WebKit keeps the scrollbar that the page has until it gets a new one.
    await page.evaluate(() => {
      const root = document.documentElement
      root.style.overflowY = 'hidden'
      void root.offsetWidth
      root.style.overflowY = ''
    })
  }
  await page.evaluate(() => document.fonts.ready)
}

/** With reduced motion every change still takes a transition of 1 ms, so it waits for those. */
const measure = (page: Page) =>
  page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => (a instanceof CSSTransition ? a.finished.catch(() => {}) : null)))
    const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
    return {
      sidebar: box('[data-part=sidebar]')?.width,
      title: box('h1')?.x,
      centred: box('[data-testid=centred]')?.x,
      main: box('#main')?.width,
      scrolled: window.scrollY,
    }
  })

/** The room that the scrollbar of the page takes. */
const room = (page: Page) => page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)

/** Opens each overlay and compares the page with what it was before. */
async function overlaysMoveNothing(page: Page) {
  const before = await measure(page)
  for (const [name, role] of [['Dialog', 'dialog'], ['Drawer', 'dialog'], ['Menu', 'menu']] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole(role)).toBeVisible()
    await expect(page.locator('body')).toHaveAttribute('data-scroll-locked')
    expect(await measure(page), `with the ${name.toLowerCase()} open`).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked')
    expect(await measure(page), `after the ${name.toLowerCase()} closed`).toEqual(before)
  }
}

for (const width of [1280, 2000, 2560]) {
  test.describe(`at ${width} px`, () => {
    test.use({ viewport: { width, height: 860 } })

    for (const dir of ['ltr', 'rtl']) {
      test(`short and long pages and their overlays move nothing, ${dir}`, async ({ page, browserName }) => {
        const seen = []
        for (const show of ['long', 'short']) {
          await open(page, `/screens/frame?show=${show}`, browserName)
          await page.evaluate((d) => (document.documentElement.dir = d), dir)
          if (show === 'long') expect(await room(page), 'the scrollbar takes room').toBeGreaterThan(0)
          seen.push(await measure(page))
          await overlaysMoveNothing(page)
        }
        expect(seen[1]).toEqual(seen[0])
      })
    }

    test('a page with only a full-height layout does not scroll and has no empty strip', async ({ page, browserName }) => {
      for (const address of ['split', 'split&header=1', 'workspace', 'workspace&header=1']) {
        await open(page, `/screens/frame?show=${address}`, browserName)
        const size = await page.evaluate(() => {
          const page = document.documentElement
          return { down: page.scrollHeight - page.clientHeight, strip: window.innerWidth - page.clientWidth, right: window.innerWidth - document.querySelector('[data-fill]')!.getBoundingClientRect().right }
        })
        expect(size, address).toEqual({ down: 0, strip: 0, right: 0 })
        await overlaysMoveNothing(page)
      }
      // The scrollbar is back on the next page, without loading anew.
      await page.getByRole('link', { name: 'Home', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Frame' })).toBeVisible()
      expect(await room(page)).toBeGreaterThan(0)
    })
  })
}

test('a locked page keeps its place, what is sticky and its toasts', async ({ page, browserName }) => {
  await open(page, '/screens/frame?show=long&header=1', browserName)
  await page.getByRole('button', { name: 'Toast' }).click()
  const toast = page.locator('[data-sonner-toast]')
  await expect(toast).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 400))
  const places = async () => [(await toast.boundingBox())!.x, (await page.locator('[data-shell] > [data-part=header]').boundingBox())!.y, (await page.locator('[data-part=sidebar]').boundingBox())!.y, await page.evaluate(() => window.scrollY)]
  // A toast slides in.
  await expect.poll(async () => (await toast.boundingBox())!.y).toBeLessThan(800)
  await page.waitForTimeout(500)
  const before = await places()
  await page.getByRole('button', { name: 'Dialog', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.mouse.move(400, 700)
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(200)
  expect(await places()).toEqual(before)
})

for (const width of [1280, 390]) {
  // A common line in applications.
  test(`with overflow-x hidden on body, the page scrolls and the sidebar or header stays, at ${width} px`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 860 })
    await open(page, '/screens/frame?show=long&header=1', browserName)
    await page.addStyleTag({ content: 'body { overflow-x: hidden }' })
    const stuck = page.locator(width > 390 ? '[data-part=sidebar]' : '[data-shell] > [data-part=header]')
    await page.evaluate(() => window.scrollTo(0, 400))
    // The wheel does nothing in the test's WebKit, with or without the line.
    if (browserName !== 'webkit') {
      await page.mouse.move(width / 2, 400)
      await page.mouse.wheel(0, 200)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600)
    }
    expect((await stuck.boundingBox())!.y).toBe(0)
  })
}

test('an application that keeps body from scrolling gets no empty track', async ({ page, browserName }) => {
  await open(page, '/screens/frame', browserName)
  expect(await room(page)).toBeGreaterThan(0)
  await page.addStyleTag({ content: 'body { overflow: hidden }' })
  await expect.poll(() => room(page)).toBe(0)
})

test('on a phone, a full-height layout does not scroll the page', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 760 })
  for (const address of ['workspace', 'workspace&header=1', 'editor', 'editor&header=1']) {
    await open(page, `/screens/frame?show=${address}`, browserName)
    await expect(page.locator('[data-fill]')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight), address).toBe(0)
  }
})

test('pages without the shell have the same scrollbar', async ({ page, browserName }) => {
  await open(page, '/screens/frame?show=long', browserName)
  const taken = await room(page)
  await open(page, '/screens/login', browserName)
  expect(await room(page)).toBe(taken)
})

test('an application can turn it off', async ({ page, browserName }) => {
  await open(page, '/screens/frame', browserName)
  expect(await room(page)).toBeGreaterThan(0)
  await page.evaluate(() => document.documentElement.setAttribute('data-scrollbar', 'auto'))
  expect(await room(page)).toBe(0)
  // Also the way out for an application that has to set overflow on html.
  await open(page, '/screens/frame?show=long&header=1', browserName)
  await page.evaluate(() => document.documentElement.setAttribute('data-scrollbar', 'auto'))
  await page.addStyleTag({ content: 'html { overflow-x: hidden }' })
  await page.evaluate(() => window.scrollTo(0, 400))
  expect((await page.locator('[data-part=sidebar]').boundingBox())!.y).toBe(0)
})

/** Starts recording where the centred content is, in every animation frame, until it is stopped. */
const recordFrames = (page: Page) =>
  page.evaluate(() => {
    const xs: number[] = []
    let on = true
    const frame = () => {
      xs.push(document.querySelector('[data-testid=centred]')?.getBoundingClientRect().x ?? NaN)
      if (on) requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
    Object.assign(window, {
      stopRecording: () => {
        on = false
        return xs
      },
    })
  })

const stopRecording = (page: Page) => page.evaluate(() => (window as unknown as { stopRecording(): number[] }).stopRecording())

test('with reduced motion, centred content keeps its place in every frame while a dialog opens and closes', async ({ page, browserName }) => {
  // Chromium is where a scrollbar that takes room lost its place for a frame.
  test.skip(browserName !== 'chromium', 'measured in Chromium, where the shift was seen')
  for (const show of ['short', 'long']) {
    await open(page, `/screens/frame?show=${show}`, browserName)
    expect(await room(page), 'the scrollbar takes room').toBeGreaterThan(0)
    await recordFrames(page)
    await page.getByRole('button', { name: 'Dialog', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('body')).toHaveAttribute('data-scroll-locked')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked')
    // A few frames after the dialog has gone.
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    const xs = await stopRecording(page)
    expect(xs.length, 'frames recorded').toBeGreaterThan(5)
    expect(xs.filter((x) => x !== xs[0]), `frames in which the centred content of the ${show} page moved`).toEqual([])
  }
})

test('with reduced motion, every overlay opens, closes and leaves the page as it was', async ({ page, browserName }) => {
  await open(page, '/screens/frame?show=long', browserName)
  const before = await measure(page)
  for (const [name, role] of [['Dialog', 'dialog'], ['Drawer', 'dialog'], ['Menu', 'menu']] as const) {
    await page.getByRole('button', { name, exact: true }).click()
    await expect(page.getByRole(role)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole(role)).toBeHidden()
  }
  await page.getByRole('button', { name: 'Tooltip', exact: true }).hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
  await page.getByRole('button', { name: 'Toast', exact: true }).click()
  const toast = page.locator('[data-sonner-toast]')
  await expect(toast).toBeVisible()
  await toast.locator('[data-close-button]').click()
  await expect(toast).toBeHidden()
  await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked')
  expect(await room(page), 'the scrollbar is back').toBeGreaterThan(0)
  expect(await measure(page)).toEqual(before)
})
