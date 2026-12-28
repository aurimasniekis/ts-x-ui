import { expect, noViolations, test } from './helpers'

// What goes away after a retry that worked holds the focus. Every engine runs
// this file: they differ in what happens to the focus of a button that goes.

for (const [name, search, button, message] of [
  ['the notice above the rows', '', 'Try again', 'It failed again.'],
  ['the error without rows', '?empty=1', 'Try again', undefined],
  ['"Load more"', '?more=1', 'Load more', 'More could not be loaded.'],
] as const)
  test(`${name} keeps the focus while it tries, and gives it to the table`, async ({ page }) => {
    await page.goto(`/screens/failed-load${search}`)
    const retry = page.getByRole('button', { name: button })
    await retry.focus()
    await retry.press('Enter')
    if (message) {
      await expect(page.locator('[aria-disabled=true]')).toBeFocused()
      await expect(page.getByText(message)).toBeVisible()
      await expect(retry).toBeFocused()
      await noViolations(page)
    } else {
      await expect(retry).toBeFocused()
    }
    await retry.press('Enter')
    await expect(page.getByRole('table', { name: 'Runs' })).toBeFocused()
    await expect(retry).toHaveCount(0)
  })
