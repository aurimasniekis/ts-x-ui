import type { Locator, Page } from '@playwright/test'
import { expect, test } from './helpers'

// Where the focus goes from a toast. Every engine runs this file: they differ
// in what a press and Tab focus.

const toastOf = (page: Page) => page.locator('[data-sonner-toast]')
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'New note' })

/** Uses a button of the toast. Safari does not Tab to buttons unless asked to, so the focus is put on it. */
async function use(button: Locator, how: 'mouse' | 'keyboard') {
  if (how === 'mouse') return button.click()
  await button.focus()
  await button.press('Enter')
}

/** Opens the dialog with the keyboard, which leaves the focus on its button in every engine. */
async function openDialog(page: Page, by: 'trigger' | 'state' = 'trigger') {
  await page.getByRole('button', { name: `Open by ${by}` }).press('Enter')
  await expect(dialogOf(page)).toBeVisible()
  return dialogOf(page)
}

async function show(page: Page, surface: Page | Locator, name = 'Show a toast') {
  await surface.getByRole('button', { name, exact: true }).press('Enter')
  await expect(toastOf(page)).toHaveAttribute('data-mounted', 'true')
}

test.beforeEach(({ page }) => page.goto('/screens/toast-focus'))

for (const how of ['mouse', 'keyboard'] as const) {
  for (const under of ['the page', 'a dialog'] as const) {
    test(`a confirm opened from a toast over ${under} has the focus, and gives it back: ${how}`, async ({ page, browserName }) => {
      const surface = under === 'a dialog' ? await openDialog(page) : page
      const field = surface.getByLabel(under === 'a dialog' ? 'Title' : 'Search')
      await show(page, surface)
      await field.focus()

      await use(toastOf(page).getByRole('button', { name: 'Ask' }), how)
      const confirm = page.getByRole('alertdialog')
      await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
      // Also when the toast has gone.
      await expect(toastOf(page)).toHaveCount(0)
      await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused()
      if (browserName !== 'webkit')
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('Tab')
          expect(await confirm.evaluate((el) => el.contains(document.activeElement))).toBe(true)
        }

      await page.keyboard.press('Escape')
      await expect(confirm).toHaveCount(0)
      await expect(field).toBeFocused()
      if (under === 'a dialog') await expect(surface as Locator).toBeVisible()
    })

    test(`focus that a toast's button moves in ${under} stays there: ${how}`, async ({ page }) => {
      const surface = under === 'a dialog' ? await openDialog(page) : page
      await show(page, surface, 'Show a toast that jumps')
      await surface.getByLabel(under === 'a dialog' ? 'Title' : 'Search').focus()
      await use(toastOf(page).getByRole('button', { name: 'Go to it' }), how)
      const name = surface.getByLabel(under === 'a dialog' ? 'Name' : 'Name on the page')
      await expect(name).toBeFocused()
      await expect(toastOf(page)).toHaveCount(0)
      await expect(name).toBeFocused()
    })
  }

  for (const popup of ['popover', 'menu', 'select', 'combobox'] as const)
    test(`with a ${popup} open in a dialog, Escape on a toast closes only that: ${how}`, async ({ page }) => {
      const dialog = await openDialog(page)
      await show(page, dialog)
      const opener = popup === 'select' || popup === 'combobox' ? dialog.getByRole('combobox', { name: new RegExp(popup, 'i') }) : dialog.getByRole('button', { name: new RegExp(`^${popup}$`, 'i') })
      await opener.press(popup === 'popover' ? 'Enter' : 'ArrowDown')
      const open = popup === 'popover' ? page.getByLabel('In the popover') : popup === 'menu' ? page.getByRole('menuitem') : page.getByRole('option').first()
      await expect(open).toBeVisible()

      if (how === 'mouse') await toastOf(page).getByText('Note deleted').click()
      else await toastOf(page).focus()
      await expect(toastOf(page)).toBeFocused()
      await expect(open).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(open).toHaveCount(0)
      await expect(page.locator('[role=dialog][data-state=open]')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(page.locator('[role=dialog]')).toHaveCount(0)
    })
}

for (const by of ['trigger', 'state'] as const)
  for (const end of ['goes', 'is left'] as const)
    test(`a dialog opened by ${by} and closed from a toast: the focus is back at its button when the toast ${end}`, async ({ page }) => {
      const dialog = await openDialog(page, by)
      await show(page, dialog)
      await dialog.getByLabel('Title').focus()
      await toastOf(page).getByText('Note deleted').click()
      await expect(toastOf(page)).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(toastOf(page)).toBeFocused()

      if (end === 'goes') await toastOf(page).getByRole('button', { name: 'Close toast' }).press('Enter')
      // Firefox and Safari go on from where the press was, so to the buttons first.
      else for (let i = 0; i < 4 && (await toastOf(page).evaluate((el) => el.contains(document.activeElement))); i++) await page.keyboard.press('Shift+Tab')
      await expect(page.getByRole('button', { name: `Open by ${by}` })).toBeFocused()
      await expect(toastOf(page)).toHaveCount(end === 'goes' ? 0 : 1)
    })

test('a press beside everything lets go of the focus for good', async ({ page }) => {
  await show(page, page)
  await page.getByLabel('Search').focus()
  await toastOf(page).getByText('Note deleted').click()
  await expect(toastOf(page)).toBeFocused()
  await page.mouse.click(900, 300)
  await toastOf(page).getByRole('button', { name: 'Close toast' }).dispatchEvent('click')
  await expect(toastOf(page)).toHaveCount(0)
  await expect(page.getByLabel('Search')).not.toBeFocused()
})
