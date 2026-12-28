import type { Locator, Page } from '@playwright/test'
import { expect, test } from './helpers'

// Where the focus goes from a toast, and with Escape from what is open. Every
// engine runs this file: they differ in what a press and Tab focus.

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

for (const under of ['the page', 'a dialog'] as const) {
  test(`Escape in the footer of a combobox on ${under} gives the focus to its field`, async ({ page }) => {
    const surface = under === 'a dialog' ? await openDialog(page) : page
    const field = surface.getByRole('combobox', { name: under === 'a dialog' ? 'With a footer' : 'Footer on the page' })
    await field.click()
    const manage = page.getByRole('button', { name: 'Manage' })
    await manage.focus()
    await expect(manage).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(manage).toHaveCount(0)
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-expanded', 'false')
    if (under === 'a dialog') await expect(surface as Locator).toBeVisible()
  })
}

for (const under of ['the page', 'a dialog'] as const) {
  for (const name of ['Done', 'Close and ask'] as const) {
    test(`a combobox on ${under} closed by "${name}" in its footer gives the focus to its field`, async ({ page }) => {
      const surface = under === 'a dialog' ? await openDialog(page) : page
      const field = surface.getByRole('combobox', { name: under === 'a dialog' ? 'With a footer' : 'Footer on the page' })
      await field.click()
      await page.getByRole('button', { name, exact: true }).click()
      // A confirm hides the field from the roles, so it is closed first.
      if (name === 'Close and ask') {
        const confirm = page.getByRole('alertdialog')
        await expect(confirm).toBeVisible()
        await page.keyboard.press('Escape')
        await expect(confirm).toHaveCount(0)
      }
      await expect(field).toHaveAttribute('aria-expanded', 'false')
      await expect(field).toBeFocused()
    })
  }
}

test('a toast that is entered from nowhere does not give the focus to where an earlier one was', async ({ page }) => {
  await show(page, page)
  const search = page.getByLabel('Search')
  const action = toastOf(page).getByRole('button', { name: 'Ask' })
  await search.focus()
  // Into the toast from a field, then out of it by a press on nothing.
  await page.keyboard.press('Alt+KeyT')
  await action.focus()
  await page.mouse.click(1100, 600)
  await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
  // In again from nowhere, and the toast goes.
  await page.keyboard.press('Alt+KeyT')
  await toastOf(page).getByRole('button', { name: 'Close toast' }).press('Enter')
  await expect(toastOf(page)).toHaveCount(0)
  await expect(search).not.toBeFocused()
})

test('a press on a toast after a Tab that went nowhere lets the button move the focus', async ({ page }) => {
  await show(page, page, 'Show a toast that jumps')
  await page.getByLabel('Search').focus()
  const action = toastOf(page).getByRole('button', { name: 'Go to it' })
  await action.focus()
  // As content of a toast that takes Tab for itself.
  await page.evaluate(() => document.addEventListener('keydown', (e) => e.key === 'Tab' && e.preventDefault(), true))
  await page.keyboard.press('Tab')
  await expect(action).toBeFocused()
  await action.click()
  await expect(toastOf(page)).toHaveCount(0)
  await expect(page.getByLabel('Name on the page')).toBeFocused()
})
