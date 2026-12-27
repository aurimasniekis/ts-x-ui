import { expect, noViolations, test } from './helpers'

for (const width of [320, 1280]) {
  test(`the clear button of date fields at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/components/date-fields')
    const stage = page.getByTestId('stage')
    const names = { Day: 'Clear date', Time: 'Clear time', Starts: 'Clear date and time', From: 'Clear from date', To: 'Clear to date' }
    for (const [label, clear] of Object.entries(names)) {
      const field = stage.getByLabel(label, { exact: true })
      const button = stage.getByRole('button', { name: clear, exact: true })
      await field.scrollIntoViewIfNeeded()
      const [a, b] = [(await field.boundingBox())!, (await button.boundingBox())!]
      // Inside the field, and right of the room that the browser draws in, its calendar button too.
      expect(b.x + b.width).toBeLessThanOrEqual(a.x + a.width)
      const room = await field.evaluate((el) => el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight))
      expect(b.x).toBeGreaterThanOrEqual(room)
    }
    await noViolations(page)
  })
}

test('date fields are emptied by the button and by their default value', async ({ page, browserName }) => {
  await page.goto('/components/date-fields')
  const stage = page.getByTestId('stage')
  const starts = stage.getByLabel('Starts', { exact: true })
  await stage.getByRole('button', { name: 'Clear date and time' }).click()
  await expect(starts).toHaveValue('')
  await expect(starts).toBeFocused()
  await expect(starts).toHaveAccessibleDescription('Kept: nothing')
  // As "Reset" in the picker of an iPhone does it: the browser sets the value, past React's own setter.
  const plain = stage.getByLabel('Without the button')
  await plain.evaluate((el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, el.defaultValue)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await expect(plain).toHaveValue('')
  await expect(plain).toHaveAccessibleDescription('Kept: nothing')
  expect(await plain.getAttribute('value')).toBeNull()
  // Only Chromium can be typed into part by part here.
  if (browserName !== 'chromium') return
  // A date typed part by part arrives after it.
  await plain.focus()
  // Month first and a clock of 12 hours, as the system of the test browser is set.
  await page.keyboard.type('11152026')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.type('0930A')
  await expect(plain).toHaveValue('2026-11-15T09:30')
  expect(await plain.getAttribute('value')).toBeNull()
})

test('a tap on the clear button does not focus the field', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, hasTouch: true, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await page.goto('/components/date-fields')
  const day = page.getByTestId('stage').getByLabel('Day', { exact: true })
  // As the picker of an iPhone does when it opens on an empty field.
  await day.evaluate((el: HTMLInputElement) =>
    el.addEventListener('focus', () => {
      if (el.value) return
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, '2026-01-06')
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }),
  )
  await page.getByRole('button', { name: 'Clear date', exact: true }).tap()
  await expect(day).toHaveAccessibleDescription('Kept: nothing')
  await expect(day).not.toBeFocused()
  await expect(day).toHaveValue('')
  await context.close()
})
