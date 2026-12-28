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

// The focus is in a wrong field. Pressing a button leaves it, and the message
// must not go then: the button would move from under the pointer.
for (const where of ['page', 'dialog'])
  test(`one press on a button after a refusal arrives: ${where}`, async ({ page }) => {
    // All of the form in view, so that no scrolling makes up for a move.
    await page.setViewportSize({ width: 800, height: 1800 })
    if (where === 'dialog') await page.getByRole('button', { name: 'In a dialog' }).click()
    const form = where === 'dialog' ? page.getByRole('dialog') : page.locator('main')
    const save = form.getByRole('button', { name: 'Save' })
    const name = form.getByLabel('Name')
    await save.click()
    await expect(name).toBeFocused()
    await save.click()
    await expect(form.getByText('Asked 2, cancelled 0')).toBeVisible()
    await expect(name).toBeFocused()
    await form.getByRole('button', { name: 'Cancel' }).click()
    await expect(form.getByText('Asked 2, cancelled 1')).toBeVisible()
    await expect(name).toHaveAccessibleDescription('Refused')
  })

// A second press while the first send runs is not the reader going on.
test('a double click on the send button still moves the focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Save' }).dblclick()
  await expect(page.getByLabel('Name')).toBeFocused()
})

// The messages stay while the server is asked again, or the button would move up
// and the second click of the two would hit the one below.
test('a double click on a second send still moves the focus', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1800 })
  const save = page.getByRole('button', { name: 'Save' })
  const name = page.getByLabel('Name')
  await save.click()
  await expect(name).toBeFocused()
  await save.dblclick()
  await expect(page.getByText('Asked 2, cancelled 0')).toBeVisible()
  await expect(name).toHaveAccessibleDescription('Refused')
  await expect(name).toBeFocused()
})

// Taken away and put back, it would move the buttons and be read out again.
test('the message above the form is the same element at the next send', async ({ page }) => {
  await page.getByRole('button', { name: 'Save' }).click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('plan: Refused')
  const first = (await alert.elementHandle())!
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Asked 2, cancelled 0')).toBeVisible()
  expect(await first.evaluate((e) => e.isConnected)).toBe(true)
  // The answer comes after a moment, and the button is busy until then.
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled()
  expect(await first.evaluate((e) => e.isConnected)).toBe(true)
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
