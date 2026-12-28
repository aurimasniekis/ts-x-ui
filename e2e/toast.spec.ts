import type { Locator, Page } from '@playwright/test'
import { expect, noViolations, setMode, test } from './helpers'

// A toast comes while a dialog, a drawer, a popover or the palette is open: it
// is above it, can be used, and what is open stays. The other engines run this
// file too: they tell about focus and presses differently.

const sizes = [
  { name: 'desktop', viewport: { width: 1280, height: 860 } },
  { name: 'phone', viewport: { width: 390, height: 844 } },
]

const toastOf = (page: Page) => page.locator('[data-sonner-toast]').filter({ hasText: 'Note not saved' })

/** Opens one of the overlays and lets a toast come while it is open. */
async function open(page: Page, what: 'dialog' | 'drawer' | 'popover'): Promise<Locator> {
  await page.getByRole('button', { name: `Open a ${what}` }).click()
  const surface = page.getByRole('dialog')
  await surface.getByRole('button', { name: 'Show a toast' }).click()
  await atRest(toastOf(page))
  return surface
}

/** Waits for a toast to have slid in. */
async function atRest(toast: Locator) {
  await expect(toast).toHaveAttribute('data-mounted', 'true')
  await toast.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
}

/** Whether a press in the middle of the element would reach it. */
const onTop = (el: Locator) =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect()
    return node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })

const focusIn = (el: Locator) => el.evaluate((node) => node.contains(document.activeElement))

async function swipeAway(page: Page, toast: Locator) {
  // A drag that selects text is no swipe for Sonner, and where one selects differs by engine.
  await toast.evaluate((el: HTMLElement) => {
    el.style.userSelect = 'none'
    el.style.setProperty('-webkit-user-select', 'none')
    window.getSelection()?.removeAllRanges()
  })
  const box = (await toast.boundingBox())!
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + 6)
  await page.mouse.down()
  // Past the threshold, and still inside the window: on a desktop the toast is near its edge.
  await page.mouse.move(x, box.y + 66, { steps: 8 })
  await page.mouse.up()
}

for (const { name, viewport } of sizes) {
  test.describe(name, () => {
    test.use({ viewport })
    test.beforeEach(({ page }) => page.goto('/screens/toast'))

    for (const what of ['dialog', 'drawer', 'popover'] as const) {
      test(`a toast is above an open ${what}, and using it leaves it open`, async ({ page }) => {
        const surface = await open(page, what)
        const toast = toastOf(page)
        await expect.poll(() => onTop(toast)).toBe(true)

        await toast.getByText('Check, then try it again.').click()
        await expect(surface).toBeVisible()

        await toast.getByRole('button', { name: 'Try again' }).click()
        await expect(toast).toHaveCount(0)
        await expect(surface).toBeVisible()
        await expect(surface.getByText('Tried again: 1')).toBeVisible()

        await surface.getByRole('button', { name: 'Show a toast' }).click()
        await atRest(toast)
        await toast.getByRole('button', { name: 'Close toast' }).click()
        await expect(toast).toHaveCount(0)
        await expect(surface).toBeVisible()

        await surface.getByRole('button', { name: 'Show a toast' }).click()
        await atRest(toast)
        await swipeAway(page, toast)
        await expect(toast).toHaveCount(0)
        await expect(surface).toBeVisible()

        await page.keyboard.press('Escape')
        await expect(surface).toHaveCount(0)
      })
    }

    test('a toast is above the command palette, and using it leaves it open', async ({ page }) => {
      await page.getByRole('button', { name: 'Show a toast', exact: true }).click()
      await page.getByRole('button', { name: 'Open the palette' }).click()
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      const toast = toastOf(page)
      await atRest(toast)
      await expect.poll(() => onTop(toast)).toBe(true)
      await toast.getByRole('button', { name: 'Try again' }).click()
      await expect(toast).toHaveCount(0)
      await expect(palette).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(palette).toHaveCount(0)
    })

    for (const what of ['dialog', 'drawer'] as const) {
      test(`the keyboard reaches a toast over an open ${what}, and comes back`, async ({ page, browserName }) => {
        const surface = await open(page, what)
        const toast = toastOf(page)
        const title = surface.getByLabel('Title')
        // A second one, so that the toaster stays when the first goes.
        // By the keyboard: on a phone the first one is over the button.
        await surface.getByRole('button', { name: 'Show a toast' }).press('Enter')
        await expect(toast).toHaveCount(2)
        await title.focus()

        await page.keyboard.press('Alt+KeyT')
        const action = toast.first().getByRole('button', { name: 'Try again' })
        // Safari does not Tab to buttons unless asked to, so there the focus is put on it.
        if (browserName === 'webkit') await action.focus()
        else for (let i = 0; i < 6 && !(await focusIn(action)); i++) await page.keyboard.press('Tab')
        await expect(action).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(toast).toHaveCount(1)
        await expect(surface.getByText('Tried again: 1')).toBeVisible()
        await expect(title).toBeFocused()

        // The trap holds.
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab')
          expect(await focusIn(surface)).toBe(true)
        }

        // Out of the toasts, in either direction, the focus is never on the page behind.
        for (const key of ['Tab', 'Shift+Tab']) {
          await title.focus()
          await page.keyboard.press('Alt+KeyT')
          for (let i = 0; i < 6; i++) {
            await page.keyboard.press(key)
            expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog], [data-txu-toasts]'))).toBe(true)
          }
        }

        // With the focus on a toast, Escape still closes what is open.
        await atRest(toast)
        await toast.focus()
        await expect(toast).toBeFocused()
        await page.keyboard.press('Escape')
        await expect(surface).toHaveCount(0)
      })
    }

    test('a toast over a modal dialog is not hidden from screen readers, and is said once', async ({ page }) => {
      const surface = await open(page, 'dialog')
      // The page behind the dialog is hidden, the toasts are not.
      await expect(page.locator('#root')).toHaveAttribute('aria-hidden', 'true')
      await expect(page.getByRole('region', { name: /^Notifications/ }).getByText('Note not saved')).toBeVisible()
      const said = await page.evaluate(() =>
        [...document.querySelectorAll('[aria-live], [role=status], [role=alert]')]
          .filter((el) => el.textContent?.includes('Note not saved'))
          .map((el) => ({ live: el.getAttribute('aria-live'), hidden: !!el.closest('[aria-hidden=true], [inert]') })),
      )
      expect(said).toEqual([{ live: 'polite', hidden: false }])
      await expect(surface).toBeVisible()
      await noViolations(page)
    })

    test('nothing moves sideways, and what was covered is free when the toast has gone', async ({ page }) => {
      await page.getByRole('button', { name: 'Show a toast', exact: true }).click()
      const toast = toastOf(page)
      await atRest(toast)
      const before = (await toast.boundingBox())!
      await page.getByRole('button', { name: 'Open a drawer' }).click()
      const drawer = page.getByRole('dialog')
      await expect(drawer).toBeVisible()
      expect((await toast.boundingBox())!.x).toBeCloseTo(before.x, 0)
      expect(before.y + before.height).toBeLessThan(viewport.height)

      await toast.getByRole('button', { name: 'Close toast' }).click()
      await expect(toast).toHaveCount(0)
      expect(await onTop(drawer.getByRole('button', { name: 'Save' }))).toBe(true)
      expect(await onTop(drawer.getByRole('heading', { name: 'Note' }))).toBe(true)
    })

    for (const mode of ['light', 'dark'] as const) {
      test(`picture: a toast over ${name === 'phone' ? 'a bottom sheet' : 'a dialog'}, ${mode}`, async ({ page, browserName }) => {
        test.skip(browserName !== 'chromium', 'pictures are of Chromium')
        await setMode(page, mode)
        await page.reload()
        const surface = await open(page, name === 'phone' ? 'drawer' : 'dialog')
        await surface.getByLabel('Title').focus()
        await expect(page).toHaveScreenshot(`toast-over-dialog-${name}-${mode}.png`)
      })
    }
  })
}

test.describe('touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('a toast over a bottom sheet is swiped away with a finger', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can be told to swipe')
    await page.goto('/screens/toast')
    const sheet = await open(page, 'drawer')
    const toast = toastOf(page)
    const box = (await toast.boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const at = (y: number) => [{ x: box.x + 30, y }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(box.y + 12) })
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(box.y + 12 + i * 15) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(toast).toHaveCount(0)
    await expect(sheet).toBeVisible()
  })
})
