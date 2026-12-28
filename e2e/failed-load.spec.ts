import { expect, noViolations, test } from './helpers'

// What goes away after a retry that worked holds the focus. Every engine runs
// this file: they differ in what happens to the focus of a button that goes.

for (const [name, search, button, message] of [
  ['the notice above the rows', '', 'Try again', 'It failed again.'],
  ['the error without rows', '?empty=1', 'Try again', undefined],
  ['"Load more"', '?more=1', 'Load more', 'More could not be loaded.'],
] as const)
  test(`${name} keeps the focus while it tries, and hands it on`, async ({ page }) => {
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
    // "Load more" hands it to the first new row.
    const to = button === 'Load more' ? page.locator('tbody tr[data-id="run-3"]') : page.getByRole('table', { name: 'Runs' })
    await expect(to).toBeFocused()
    await expect(retry).toHaveCount(0)
  })

// With the last page "Load more" goes away, after a normal load too. The focus
// goes to the first new row, from where Tab and Shift+Tab go on.
for (const [name, search, first, next, previous] of [
  ['in the table', '?last=3', 'run-3', 'run-4', 'run-2'],
  ['in a virtual table', '?last=30&virtual=1', 'run-60', 'run-61', 'run-59'],
  ['in cards', '?last=3&cards=1', 'run-3', 'run-4', 'run-2'],
  ['without new rows', '?last=0', 'run-2', 'After the table', 'run-1'],
] as const)
  test(`the last page gives the focus to a row: ${name}`, async ({ page }) => {
    await page.goto(`/screens/failed-load${search}`)
    const more = page.getByRole('button', { name: 'Load more' })
    await more.focus()
    const scrolled = () => page.evaluate(() => [window.scrollY, document.querySelector('[data-table-main]')!.parentElement!.scrollTop])
    const at = await scrolled()
    await more.press('Enter')
    await expect(more).toHaveCount(0)
    const row = page.locator(search.includes('cards') ? '[data-table-main] > li' : 'tbody tr[data-id]').filter({ has: page.getByRole('button', { name: first, exact: true }) })
    await expect(row).toBeFocused()
    expect(await scrolled()).toEqual(at)
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: first, exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(page.getByRole('button', { name: next, exact: true })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: previous, exact: true })).toBeFocused()
    await noViolations(page)
  })

test('cards keep the focus when a retry of the large error fails again', async ({ page }) => {
  await page.goto('/screens/failed-load?empty=1&cards=1')
  const retry = page.getByRole('button', { name: 'Try again' })
  await retry.focus()
  await retry.press('Enter')
  await expect(retry).toBeVisible()
  await expect(page.locator('[data-table-main]')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(retry).toBeFocused()
  await retry.press('Enter')
  await expect(page.getByRole('list', { name: 'Runs' })).toBeFocused()
})
