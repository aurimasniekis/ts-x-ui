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

/** The toast is on the screen, above what a keyboard takes of it. */
async function inView(toast: Locator, height: number) {
  const box = (await toast.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(height)
  await expect.poll(() => onTop(toast)).toBe(true)
}

/** No button is under the toast, not even in part, once the surface has come in. */
async function uncovered(surface: Locator, toast: Locator, names: string[]) {
  await surface.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const over = (await toast.boundingBox())!
  for (const name of names) {
    const button = surface.getByRole('button', { name, exact: true })
    expect(await onTop(button), name).toBe(true)
    const box = (await button.boundingBox())!
    const apart = box.y >= over.y + over.height || over.y >= box.y + box.height || box.x >= over.x + over.width || over.x >= box.x + box.width
    expect(apart, name).toBe(true)
  }
}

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
  // Towards the edge it came from.
  const up = (await toast.getAttribute('data-y-position')) === 'top'
  const from = up ? box.y + box.height - 6 : box.y + 6
  await page.mouse.move(x, from)
  await page.mouse.down()
  // Past the threshold, and still inside the window: the toast is near its edge.
  await page.mouse.move(x, up ? from - 60 : from + 60, { steps: 8 })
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

    for (const what of ['dialog', 'drawer', 'confirm'] as const) {
      test(`a toast covers no button at the bottom of a ${what}`, async ({ page }) => {
        await page.getByRole('button', { name: `Open a ${what}` }).click()
        const surface = page.getByRole(what === 'confirm' ? 'alertdialog' : 'dialog')
        await surface.getByRole('button', { name: 'Show a toast' }).click()
        await atRest(toastOf(page))
        await inView(toastOf(page), viewport.height)
        await uncovered(surface, toastOf(page), ['Cancel', what === 'confirm' ? 'Confirm' : 'Save'])
      })
    }

    test('a toast that was there before keeps its place, and the next one is at the top', async ({ page }) => {
      const toast = toastOf(page)
      await page.getByRole('button', { name: 'Show a toast', exact: true }).click()
      await atRest(toast)
      await expect(toast).toHaveAttribute('data-y-position', 'bottom')
      await page.getByRole('button', { name: 'Open a dialog' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await expect(toast).toHaveAttribute('data-y-position', 'bottom')
      await toast.getByRole('button', { name: 'Close toast' }).click()
      await expect(toast).toHaveCount(0)
      await page.getByRole('dialog').getByRole('button', { name: 'Show a toast' }).click()
      await expect(toast).toHaveAttribute('data-y-position', 'top')
    })

    test('a toast over the command palette stays at the bottom', async ({ page }) => {
      await page.getByRole('button', { name: 'Open the palette' }).click()
      await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible()
      // A toast keeps its place while it is shown, so this one comes when the palette is open.
      await page.evaluate(() => window.dispatchEvent(new Event('say')))
      await atRest(toastOf(page))
      await expect(toastOf(page)).toHaveAttribute('data-y-position', 'bottom')
      // Ran from the palette's own field, which the toast must not hide.
      expect(await onTop(page.getByRole('combobox'))).toBe(true)
    })

    for (const mode of ['light', 'dark'] as const) {
      for (const what of name === 'phone' ? (['drawer'] as const) : (['dialog', 'drawer'] as const)) {
        const surfaceName = name === 'phone' ? 'sheet' : what
        test(`picture: a toast over a ${surfaceName}, ${name}, ${mode}`, async ({ page, browserName }) => {
          test.skip(browserName !== 'chromium', 'pictures are of Chromium')
          await setMode(page, mode)
          await page.reload()
          const surface = await open(page, what)
          await surface.getByLabel('Title').focus()
          await expect(page).toHaveScreenshot(`toast-over-${name === 'phone' ? 'dialog' : what}-${name}-${mode}.png`)
        })
      }
    }
  })
}

test('with the keyboard open on a phone, a toast is in view and covers no button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/screens/toast')
  for (const what of ['dialog', 'drawer'] as const) {
    await page.getByRole('button', { name: `Open a ${what}` }).click()
    const surface = page.getByRole('dialog')
    await surface.getByLabel('Title').focus()
    // What the library sets from the visual viewport, for a keyboard of 300 px.
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--keyboard-inset', '300px')
      document.documentElement.style.setProperty('--visual-height', '544px')
    })
    await surface.getByRole('button', { name: 'Show a toast' }).press('Enter')
    await atRest(toastOf(page))
    await inView(toastOf(page), 544)
    await expect.poll(async () => (await surface.boundingBox())!.y + (await surface.boundingBox())!.height).toBeLessThanOrEqual(545)
    await uncovered(surface, toastOf(page), ['Cancel', 'Save'])
    await toastOf(page).getByRole('button', { name: 'Close toast' }).click()
    await expect(toastOf(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(surface).toHaveCount(0)
  }
})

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
    const from = box.y + box.height - 8
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
    // Up, where it came from, and not past the edge of the screen.
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from - i * 8) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(toast).toHaveCount(0)
    await expect(sheet).toBeVisible()
  })
})

for (const by of ['a press', 'Enter'] as const) {
  for (const [command, field] of [
    ['Go to the name', 'Name on the page'],
    ['Write a new name', 'New name'],
  ] as const) {
    test(`a command of the palette keeps the focus it moves: ${command}, chosen with ${by}`, async ({ page }) => {
      await page.goto('/screens/toast')
      const search = page.getByLabel('Search')
      await search.focus()
      await page.evaluate(() => window.dispatchEvent(new Event('palette')))
      const palette = page.getByRole('dialog', { name: 'Command palette' })
      await expect(palette.getByRole('combobox')).toBeFocused()
      if (by === 'Enter') {
        await palette.getByRole('combobox').fill(command)
        await page.keyboard.press('Enter')
      } else await palette.getByRole('option', { name: command }).click()
      await expect(palette).toHaveCount(0)
      await expect(page.getByLabel(field)).toBeFocused()
      await page.keyboard.type('abc')
      await expect(page.getByLabel(field)).toHaveValue('abc')
      await expect(search).toHaveValue('')
    })
  }
}

test('a command palette closed by Escape on a page gives the focus back', async ({ page }) => {
  await page.goto('/screens/toast')
  const search = page.getByLabel('Search')
  await search.focus()
  await page.evaluate(() => window.dispatchEvent(new Event('palette')))
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  await expect(palette.getByRole('combobox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  await expect(search).toBeFocused()
})

for (const by of ['Escape', 'Cancel on a phone'] as const) {
  test(`a command palette over a dialog gives the focus back into it: ${by}`, async ({ page }) => {
    if (by !== 'Escape') await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/screens/toast')
    await page.getByRole('button', { name: 'Open a dialog' }).click()
    const dialog = page.getByRole('dialog', { name: 'New note' })
    const title = dialog.getByLabel('Title')
    await title.focus()
    await page.evaluate(() => window.dispatchEvent(new Event('palette')))
    const palette = page.getByRole('dialog', { name: 'Command palette' })
    await expect(palette.getByRole('combobox')).toBeFocused()
    if (by === 'Escape') await page.keyboard.press('Escape')
    else await palette.getByRole('button', { name: 'Cancel' }).click()
    await expect(palette).toHaveCount(0)
    await expect(title).toBeFocused()
    await expect(dialog).toBeVisible()
  })
}
