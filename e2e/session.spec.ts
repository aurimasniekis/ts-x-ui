import type { Page } from '@playwright/test'
import { expect, noViolations, test } from './helpers'

test('keeps what was typed, and no error, after signing in again', async ({ page }) => {
  await page.goto('/screens/session')
  const title = page.getByLabel('Title')
  await title.fill('Groceries')
  await page.getByRole('button', { name: 'End the session' }).click()
  await page.getByRole('button', { name: 'Save' }).click()

  const dialog = page.getByRole('dialog', { name: 'Your session has ended' })
  await expect(dialog).toBeVisible()
  const refused = page.getByText('sign in or send an API token')
  await expect(refused).toHaveCount(0)
  await noViolations(page)

  await dialog.getByLabel('Username').fill('ada')
  await dialog.getByLabel('Password', { exact: true }).fill('secret')
  await dialog.getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(title).toHaveValue('Groceries')
  await expect(refused).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText('Your last action may not have been carried out. Check, then try it again.')).toHaveCount(1)
})

test.describe('with a second factor, on a phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })

  const tall = (name: string, page: Page) => expect.poll(async () => (await page.getByRole('button', { name }).boundingBox())?.height, { message: name }).toBeGreaterThanOrEqual(44)

  test('asks for the code over the page, and gives the focus back', async ({ page }) => {
    await page.goto('/screens/session?2fa')
    const title = page.getByLabel('Title')
    await title.fill('Groceries')
    await page.getByRole('button', { name: 'End the session' }).click()
    const save = page.getByRole('button', { name: 'Save' })
    await save.click()

    const dialog = page.getByRole('dialog', { name: 'Your session has ended' })
    const username = dialog.getByLabel('Username')
    await expect(username).toBeFocused()
    await tall('Sign out instead', page)
    // Beside the dialog, on what is behind it.
    await page.mouse.click(100, 40)
    await expect(username).toBeFocused()
    await username.fill('ada')
    await dialog.getByLabel('Password', { exact: true }).fill('secret')
    await dialog.getByRole('button', { name: 'Sign in' }).click()

    const code = dialog.getByLabel('Authentication code')
    await expect(code).toBeFocused()
    await tall('Start over', page)
    await tall('Use a recovery code', page)
    await noViolations(page)
    await code.fill('000000')
    await code.press('Enter')
    await expect(dialog.getByRole('alert')).toHaveText('that code did not work')
    await code.fill('123456')
    await code.press('Enter')

    await expect(dialog).toHaveCount(0)
    await expect(title).toHaveValue('Groceries')
    await expect(save).toBeFocused()
  })

  test('has tall enough buttons on the sign-in page', async ({ page }) => {
    await page.goto('/screens/login?2fa')
    await expect(page.getByLabel('Authentication code')).toBeVisible()
    await tall('Start over', page)
    await tall('Use a recovery code', page)
  })
})
