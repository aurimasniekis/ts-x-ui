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
