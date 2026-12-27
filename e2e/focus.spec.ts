import type { Page } from '@playwright/test'
import { expect, test } from './helpers'

// The focus comes back after a dialog that was opened from a menu.

const actions = (page: Page, name: string) => page.getByRole('button', { name: `Actions for ${name}` })

/** Opens the dialog of a row's action with the keyboard alone. */
async function ask(page: Page, name: string, action: string) {
  await page.goto('/screens/users')
  await actions(page, name).press('Enter')
  await page.getByRole('menuitem', { name: action }).press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
}

/** Keeps every name the dialog has from now until it is gone. */
const watchName = (page: Page) =>
  page.evaluate(() => {
    const names: string[] = []
    Object.assign(window, { dialogNames: names })
    const read = () => {
      const dialog = document.querySelector('[role=alertdialog]')
      const id = dialog?.getAttribute('aria-labelledby')
      if (id) names.push(document.getElementById(id)?.textContent ?? '')
    }
    read()
    new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
  })
const names = (page: Page) => page.evaluate(() => [...new Set((window as unknown as { dialogNames: string[] }).dialogNames)])

for (const how of ['Escape', 'Cancel'] as const)
  test(`${how} returns the focus to the button of the menu`, async ({ page }) => {
    await ask(page, 'Bob', 'Delete')
    // The fade takes time only without reduced motion.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await watchName(page)
    if (how === 'Escape') await page.keyboard.press('Escape')
    else await page.getByRole('button', { name: 'Cancel' }).press('Enter')
    await expect(page.getByRole('alertdialog')).toHaveCount(0)
    await expect(actions(page, 'Bob')).toBeFocused()
    expect(await names(page)).toEqual(['Delete Bob?'])
  })

test('an action that keeps the row returns to its button', async ({ page }) => {
  await ask(page, 'Bob', 'Disable')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await watchName(page)
  await page.getByRole('button', { name: 'Disable' }).press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(actions(page, 'Bob')).toBeFocused()
  expect(await names(page)).toEqual(['Disable Bob?'])
})

test('when the row is gone the focus moves to the next one', async ({ page }) => {
  await ask(page, 'Bob', 'Delete')
  await page.getByRole('button', { name: 'Delete user' }).press('Enter')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(actions(page, 'Bob')).toHaveCount(0)
  await expect(actions(page, 'Carol')).toBeFocused()
})

test('when the last row is gone the focus moves to the one before', async ({ page }) => {
  await ask(page, 'Carol', 'Delete')
  await page.getByRole('button', { name: 'Delete user' }).press('Enter')
  await expect(actions(page, 'Carol')).toHaveCount(0)
  await expect(actions(page, 'Bob')).toBeFocused()
})

test('it works on a phone, where rows are cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await ask(page, 'Bob', 'Delete')
  await page.getByRole('button', { name: 'Delete user' }).press('Enter')
  await expect(actions(page, 'Bob')).toHaveCount(0)
  await expect(actions(page, 'Carol')).toBeFocused()
})

const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const scrolled = (page: Page) => page.evaluate(() => window.scrollY + document.body.scrollTop + document.documentElement.scrollTop)

test('an action that opens another page leaves the focus and the scroll alone', async ({ page }) => {
  await page.goto('/screens/focus/list')
  await item(page, 'Archive Item 30').press('Enter')
  await page.getByRole('button', { name: 'Confirm' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  // Radix gives the focus back a moment after the dialog is gone.
  await page.waitForTimeout(300)
  await expect(page.locator('body')).toBeFocused()
})

test('a row that goes later does not pull back somebody who has scrolled away', async ({ page }) => {
  await page.goto('/screens/focus/list')
  await item(page, 'Keep Item 2').press('Enter')
  await page.getByRole('button', { name: 'Confirm' }).press('Enter')
  await expect(item(page, 'Keep Item 2')).toBeFocused()
  await page.mouse.wheel(0, 2000)
  await expect.poll(() => scrolled(page)).toBeGreaterThan(500)
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('live-remove', { detail: 'Item 2' })))
  await expect(item(page, 'Keep Item 2')).toHaveCount(0)
  await expect(page.locator('body')).toBeFocused()
  expect(await scrolled(page)).toBeGreaterThan(500)
})

test('the next item on the same page component gets no focus from the last one', async ({ page }) => {
  await page.goto('/screens/focus/list')
  await item(page, 'Next Item 30').press('Enter')
  await page.getByRole('button', { name: 'Confirm' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Next items' })).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await page.waitForTimeout(300)
  await expect(page.locator('body')).toBeFocused()
})

test('signing in again leaves the scroll where it is', async ({ page }) => {
  await page.goto('/screens/focus/session')
  const note = page.getByRole('textbox', { name: 'Note' })
  await note.click()
  await page.mouse.wheel(0, 3000)
  await expect.poll(() => scrolled(page)).toBeGreaterThan(500)
  await page.waitForTimeout(300)
  const at = await scrolled(page)
  await page.evaluate(() => window.dispatchEvent(new Event('session-ends')))
  const dialog = page.getByRole('dialog', { name: 'Your session has ended' })
  await dialog.getByLabel('Username').fill('me')
  await dialog.getByLabel('Password', { exact: true }).fill('secret')
  await dialog.getByLabel('Password', { exact: true }).press('Enter')
  await expect(dialog).toHaveCount(0)
  await expect(note).toBeFocused()
  expect(await scrolled(page)).toBe(at)
})
