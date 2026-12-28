import { expect, test } from './helpers'

// A send that is refused takes the reader to the first wrong field.

test.beforeEach(async ({ page }) => {
  await page.goto('/screens/refused')
})

for (const where of ['page', 'dialog'])
  test(`the focus goes to the first wrong field, which is shown: ${where}`, async ({ page }) => {
    if (where === 'dialog') await page.getByRole('button', { name: 'In a dialog' }).click()
    const form = where === 'dialog' ? page.getByRole('dialog') : page.locator('main')
    await form.getByRole('button', { name: 'Save' }).click()
    // Not the one in the closed section, which comes before it.
    const name = form.getByLabel('Name')
    await expect(name).toBeFocused()
    await expect(name).toBeInViewport()
    await expect(name).toHaveAccessibleDescription('Refused')
  })

test('the focus stays with a reader who went on during the check', async ({ page }) => {
  await page.getByRole('button', { name: 'Save' }).click()
  const note = page.getByLabel('Note')
  await note.click()
  await expect(page.getByLabel('Name')).toHaveAttribute('aria-invalid', 'true')
  // The move would be in the next frame.
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)))
  await expect(note).toBeFocused()
})
