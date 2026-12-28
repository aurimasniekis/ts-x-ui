import { expect, test } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('a tap at the end of a long text does not press the button after it', async ({ page }) => {
  await page.goto('/screens/field-ends')
  const password = page.getByLabel('Password', { exact: true })
  const search = page.getByRole('searchbox', { name: 'Search' })
  const choice = page.getByRole('combobox', { name: 'Choice' })
  for (const field of [password, search, choice]) {
    const value = await field.inputValue()
    // The last pixel in which the text is drawn.
    const end = await field.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return { x: box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) - 1, y: box.y + box.height / 2 }
    })
    await page.touchscreen.tap(end.x, end.y)
    await expect(field).toBeFocused()
    // The choice opens its list on a tap, and shows what was chosen again once that is closed.
    if (field === choice) await page.keyboard.press('Escape')
    await expect(field).toHaveValue(value)
    if (field === password) await expect(field).toHaveAttribute('type', 'password')
  }
})
